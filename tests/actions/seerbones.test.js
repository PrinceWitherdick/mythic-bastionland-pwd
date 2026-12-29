import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Seerbones at the table: who may start a game and make each move, and that
 * what's in a closed hand is never put where a player could read it.
 */

let store;
let handlers;
let dialog;
let confirmed;
let asker;

vi.mock("../../module/apps/ui.js", () => ({ confirmDialog: vi.fn(async () => confirmed), inputDialog: vi.fn(async () => dialog) }));
vi.mock("../../module/ask-gm-warn.js", () => ({ askActiveGMOrWarn: vi.fn(async () => true) }));
vi.mock("../../module/canvas/selected.js", () => ({ selectedActors: () => [] }));
vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => ({})), registerCardButtons: vi.fn(), warn: vi.fn(), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/client-settings.js", () => ({ read: (key, fallback) => store[key] ?? fallback }));
vi.mock("../../module/compat.js", () => ({ queryAsker: () => asker }));
vi.mock("../../module/queries.js", () => ({ registerQuery: (name, handler) => { handlers[name] = handler; } }));
vi.mock("../../module/actions/knights.js", () => ({ companyKnights: () => [...game.actors.values()].filter((actor) => actor.type === "knight") }));

const { postCard, warn } = await import("../../module/chat/cards.js");
const { askActiveGMOrWarn } = await import("../../module/ask-gm-warn.js");
const { confirmDialog, inputDialog } = await import("../../module/apps/ui.js");
const { PONDER, SEERBONES_HOOK, getGame, holdForPlayers, leaveGame, onMoveQuery, openSeerbones, registerSeerbones, watchSeerbones } = await import("../../module/actions/seerbones.js");
const { refereeExtras } = await import("../../module/actions/referee-extras.js");
const { piecesOf } = await import("../../module/rules/seerbones.js");

const user = (id, more = {}) => ({ id, name: id, avatar: `${id}.png`, active: true, isGM: false, character: null, ...more });
const knight = (id, owner, more = {}) => ({ id, name: `Sir ${id}`, img: `${id}.webp`, type: "knight", system: {}, isOwner: true, documentName: "Actor", testUserPermission: (who) => who.isGM || who.id === owner, ...more });

let hooks;
const users = () => [game.users.get("gm"), game.users.get("ann"), game.users.get("bob"), game.users.get("cat")];
/** Somebody asks the active GM for a move, as their browser would. */
const ask = (id, data) => {
	asker = game.users.get(id);
	return onMoveQuery(data);
};
const board = (id, move, data = {}) => ask(id, { move, id: getGame().id, step: getGame().step, ...data });
const left = (...pieces) => ({ left: pieces, right: [] });

/** A hunter's game Ann has started with Bob, the acorn its killer. */
async function hunt() {
	await ask("ann", { move: "start", kind: "hunter", userIds: ["bob"] });
	await board("bob", "answer", { yes: true });
	await board("ann", "killer", { piece: "acorn" });
}

beforeEach(() => {
	store = { seerbones: true };
	handlers = {};
	hooks = {};
	dialog = null;
	confirmed = true;
	const people = new Map([["gm", user("gm", { isGM: true })], ["ann", user("ann")], ["bob", user("bob")], ["cat", user("cat")]]);
	const registered = {};
	globalThis.Hooks = { on: (name, handler) => { (hooks[name] ??= []).push(handler); }, callAll: (name, ...args) => { for (const handler of hooks[name] ?? []) handler(...args); } };
	globalThis.ui = { notifications: { info: vi.fn(), warn: vi.fn() } };
	globalThis.foundry = { utils: { randomID: () => "g1", escapeHTML: (text) => text } };
	globalThis.game = {
		user: people.get("gm"),
		users: Object.assign([...people.values()], { get: (id) => people.get(id), activeGM: { ...people.get("gm"), isSelf: true } }),
		actors: new Map([["a", knight("a", "ann")], ["b", knight("b", "bob")]]),
		settings: {
			register: (_scope, key, config) => { registered[key] = config; },
			set: vi.fn(async (_scope, key, value) => {
				store[key] = JSON.parse(JSON.stringify(value));
				registered[key]?.onChange?.(store[key]);
			})
		}
	};
	registerSeerbones();
	for (const mock of [postCard, warn, askActiveGMOrWarn, confirmDialog, inputDialog]) vi.mocked(mock).mockClear();
});

afterEach(() => {
	for (const key of ["game", "Hooks", "ui", "foundry", "canvas"]) delete globalThis[key];
});

describe("starting a game", () => {
	it("seats whoever asks first, each as their own Knight, and the Referee as nobody in particular", async () => {
		expect(await ask("ann", { move: "start", kind: "apprentice", userIds: ["bob", "gm", "cat", "ann", "nobody"] })).toBe(true);
		expect(getGame().seats.map(({ userId, name, ready }) => [userId, name, ready])).toEqual([
			["ann", "Sir a", true], ["bob", "Sir b", false], ["gm", "seerbones.referee", false], ["cat", "cat", false]
		]);
	});

	it("tells two Referees apart by their user names, in the list and at the table", async () => {
		const people = [...users(), user("gm2", { isGM: true })];
		game.users = Object.assign(people, { get: (id) => people.find((each) => each.id === id), activeGM: game.users.activeGM });
		game.user = users()[1];
		const namesOffered = async () => {
			vi.mocked(inputDialog).mockClear();
			await openSeerbones();
			return vi.mocked(inputDialog).mock.calls[0][0].context.players.filter(({ id }) => id.startsWith("gm")).map(({ name }) => name);
		};
		expect(await namesOffered()).toEqual(['seerbones.refereeNamed {"user":"gm"}', 'seerbones.refereeNamed {"user":"gm2"}']);
		await ask("ann", { move: "start", kind: "hunter", userIds: ["gm2"] });
		expect(getGame().seats[1].name).toBe('seerbones.refereeNamed {"user":"gm2"}');
		store = { seerbones: true };
		// One who isn't signed in is nobody to be mixed up with.
		people.at(-1).active = false;
		expect(await namesOffered()).toEqual(["seerbones.referee"]);
	});

	it("lets nobody play as somebody else's Knight", async () => {
		await ask("ann", { move: "start", kind: "hunter", as: [{ actorId: "b" }], userIds: ["bob"] });
		expect(getGame().seats[0].name).toBe("Sir a");
	});

	it("is refused with one under way, for too many, and while the setting is off", async () => {
		expect(await ask("ann", { move: "start", kind: "hunter", userIds: ["bob", "cat"] })).toBe(false);
		await hunt();
		expect(await ask("cat", { move: "start", kind: "hunter", userIds: ["gm"] })).toBe(false);
		store = {};
		expect(await ask("cat", { move: "start", kind: "hunter", userIds: ["gm"] })).toBe(false);
	});

	it("is only ever done by the active GM's browser", async () => {
		globalThis.game.users.activeGM.isSelf = false;
		expect(await ask("ann", { move: "start", kind: "hunter", userIds: ["bob"] })).toBe(false);
	});

	it("asks which game and who with, then the active GM to start it", async () => {
		game.user = users()[1];
		game.users.activeGM.isSelf = false;
		dialog = { kind: "hunter", "player-bob": true, "player-gm": false };
		expect(await openSeerbones()).toBe(true);
		expect(vi.mocked(askActiveGMOrWarn).mock.calls[0][1]).toEqual({ kind: "hunter", userIds: ["bob"], as: [{ actorId: null }], move: "start" });
	});

	it("says so where it's off, or nobody else is here", async () => {
		for (const each of users().slice(1)) each.active = false;
		await openSeerbones();
		expect(warn).toHaveBeenLastCalledWith("seerbones.nobody");
		store = {};
		await openSeerbones();
		expect(warn).toHaveBeenLastCalledWith("seerbones.off");
	});
});

describe("being asked", () => {
	it("asks each on their own screen, once, and takes their answer", async () => {
		game.user = users()[2];
		watchSeerbones();
		await ask("ann", { move: "start", kind: "apprentice", userIds: ["bob", "cat"] });
		await vi.waitFor(() => expect(confirmDialog).toHaveBeenCalledOnce());
		// Bob's answer goes through his own user, who is the one signed in here.
		await vi.waitFor(() => expect(getGame().seats[1].ready).toBe(true));
		expect(confirmDialog).toHaveBeenCalledOnce();
	});

	it("asks a Referee again whom they sit as where another took the seats meanwhile, and doesn't call it off", async () => {
		const people = users();
		const gm2 = user("gm2", { isGM: true });
		game.users = Object.assign([...people, gm2], { get: (id) => [...people, gm2].find((each) => each.id === id), activeGM: game.users.activeGM });
		const npcs = ["wat", "moll", "una"].map((id) => knight(id, null, { name: id, type: "npc" }));
		for (const npc of npcs) game.actors.set(npc.id, npc);
		globalThis.canvas = { tokens: { placeables: npcs.map((actor) => ({ actor })) } };
		watchSeerbones();
		const three = { "sitter-wat": true, "sitter-moll": true, "sitter-una": true, moves: "referee" };
		vi.mocked(inputDialog)
			// While this Referee chooses, the other sits down as three.
			.mockImplementationOnce(async () => {
				await ask("gm2", { move: "answer", id: "g1", yes: true, as: npcs.map(({ id }) => ({ actorId: id })) });
				return three;
			})
			.mockImplementationOnce(async () => ({ "sitter-wat": true, moves: "referee" }));
		await ask("ann", { move: "start", kind: "apprentice", userIds: ["gm", "gm2"] });
		await vi.waitFor(() => expect(getGame().phase).not.toBe("asked"));
		expect(vi.mocked(inputDialog).mock.calls.map(([{ context }]) => context.hint)).toEqual(['seerbones.cast.hint {"count":3}', 'seerbones.cast.hint {"count":1}']);
		expect(vi.mocked(warn).mock.calls).toEqual([["seerbones.cast.full"]]);
		expect(getGame().seats.map(({ userId }) => userId)).toEqual(["ann", "gm", "gm2", "gm2", "gm2"]);
	});

	it("tells whoever asked when it comes to nothing", async () => {
		game.user = users()[1];
		watchSeerbones();
		await ask("ann", { move: "start", kind: "hunter", userIds: ["bob"] });
		await board("bob", "answer", { yes: false });
		expect(getGame()).toBeNull();
		expect(ui.notifications.info).toHaveBeenCalledWith("seerbones.isOff");
	});
});

describe("playing", () => {
	it("keeps what's in a closed hand out of the world's data", async () => {
		await hunt();
		expect(await board("ann", "hide", { hands: left("acorn") })).toBe(true);
		const kept = getGame();
		expect(kept).toMatchObject({ phase: "pick", last: null });
		const closedOnBone = { ...kept };
		// Only the client setting, which is the active GM's own browser's, says what's in it.
		expect(store.seerbonesHands).toEqual({ id: "g1", step: kept.step, hands: left("acorn") });
		store = { seerbones: true };
		await hunt();
		await board("ann", "hide", { hands: { left: [], right: ["bone"] } });
		expect(getGame()).toEqual(closedOnBone);
	});

	it("takes each move only from whoever's turn it is, on the board as it stands", async () => {
		await hunt();
		expect(await board("bob", "hide", { hands: left("bone") })).toBe(false);
		expect(await board("cat", "hide", { hands: left("bone") })).toBe(false);
		// Not even from the Referee, who isn't playing.
		expect(await board("gm", "hide", { hands: left("bone") })).toBe(false);
		await board("ann", "hide", { hands: left("bone") });
		expect(await board("ann", "open", { choice: "left" })).toBe(false);
		expect(await board("bob", "open", { choice: "left", step: getGame().step - 1 })).toBe(false);
		expect(await board("bob", "open", { choice: "left" })).toBe(true);
		expect(piecesOf(getGame(), 1)).toEqual(["bone"]);
		expect(store.seerbonesHands).toEqual({});
	});

	it("has the hands closed again when nobody kept them", async () => {
		await hunt();
		await board("ann", "hide", { hands: left("bone") });
		store.seerbonesHands = {};
		await board("bob", "open", { choice: "left" });
		expect(getGame()).toMatchObject({ phase: "hide", turn: 0 });
	});

	it("tells the table who won, once", async () => {
		await hunt();
		await board("ann", "hide", { hands: left("acorn") });
		await board("bob", "open", { choice: "declare" });
		expect(postCard).toHaveBeenCalledOnce();
		const [actor, template, context, options] = vi.mocked(postCard).mock.calls[0];
		expect([actor.id, template, options]).toEqual(["b", "report", { mode: "public" }]);
		expect(context).toMatchObject({ result: { who: "Sir b", what: "seerbones.card.killer" }, entries: [{ name: 'seerbones.lost {"name":"Sir a"}' }] });
		expect(context.tagline).toBeUndefined();
	});

	it("lets anybody playing give up, and only a Referee stop it for everybody", async () => {
		await hunt();
		expect(await ask("cat", { move: "giveUp", id: "g1", actorId: "a" })).toBe(false);
		expect(await ask("ann", { move: "callOff", id: "g1" })).toBe(false);
		expect(await ask("ann", { move: "giveUp", id: "g1", actorId: "a" })).toBe(true);
		expect(getGame()).toMatchObject({ phase: "over", winner: 1 });
		store.seerbonesGame = {};
		await hunt();
		expect(await ask("gm", { move: "callOff", id: "g1" })).toBe(true);
		expect(getGame()).toBeNull();
	});
});

describe("a Referee's NPCs", () => {
	const npc = (id, cla) => knight(id, null, { name: id, type: "npc", system: { virtues: { cla: { value: cla } } } });
	const settle = () => vi.advanceTimersByTimeAsync(PONDER.opened);

	beforeEach(() => {
		for (const each of [npc("wat", 10), npc("moll", 19)]) game.actors.set(each.id, each);
		vi.useFakeTimers();
		watchSeerbones();
	});

	afterEach(() => {
		vi.clearAllTimers();
		vi.useRealTimers();
	});

	it("take seats of their own, beside the Referee's or without it", async () => {
		await ask("gm", { move: "start", kind: "apprentice", userIds: ["ann"], as: [{ actorId: "wat", auto: true }, { actorId: "moll", auto: true }, { actorId: "wat", auto: true }, { actorId: "nobody", auto: true }] });
		expect(getGame().seats.map(({ name, ready, auto }) => [name, ready, auto])).toEqual([["wat", true, true], ["moll", true, true], ["Sir a", false, false]]);
		store.seerbonesGame = {};
		await ask("gm", { move: "start", kind: "hunter", userIds: [], as: [{ auto: true }, { actorId: "wat" }] });
		// Nobody was asked, so it has begun; and the Referee makes both their moves, their own always.
		expect(getGame()).toMatchObject({ phase: "killer", seats: [{ name: "seerbones.referee", auto: false }, { name: "wat", auto: false }] });
	});

	it("are only a Referee's to bring, and nobody is seated unasked", async () => {
		await ask("ann", { move: "start", kind: "apprentice", userIds: ["bob"], as: [{ actorId: "wat", auto: true }] });
		expect(getGame().seats.map(({ name }) => name)).toEqual(["Sir a", "Sir b"]);
		store.seerbonesGame = {};
		expect(await ask("gm", { move: "start", kind: "hunter", userIds: ["ann", "bob"], as: [] })).toBe(false);
	});

	it("play for themselves after a pause, and nobody else can make their moves", async () => {
		// Somebody watching is signed in here, so the Referee answers only when this says so.
		game.user = users()[3];
		await ask("ann", { move: "start", kind: "hunter", userIds: ["gm"] });
		await board("gm", "answer", { yes: true, as: [{ actorId: "wat", auto: true }] });
		await board("ann", "killer", { piece: "acorn" });
		await board("ann", "hide", { hands: left("bone") });
		expect(await board("gm", "open", { choice: "left" })).toBe(false);
		expect(getGame().phase).toBe("pick");
		await vi.advanceTimersByTimeAsync(PONDER.move);
		expect(getGame()).toMatchObject({ phase: "hide", turn: 1, last: { picker: 1 } });
		// What the hands held stays up a while before they close their own.
		await vi.advanceTimersByTimeAsync(PONDER.move);
		expect(getGame().phase).toBe("hide");
		await settle();
		expect(getGame()).toMatchObject({ phase: "pick", turn: 1 });
		expect(JSON.stringify(getGame())).not.toContain('"hands":{"left":[],"right":[]}');
		expect(store.seerbonesHands).toMatchObject({ id: "g1", step: getGame().step });
	});

	it("give up the seat that was meant, though its place has changed since", async () => {
		// Somebody watching is signed in here, so the Referee answers only when this says so.
		game.user = users()[3];
		await ask("ann", { move: "start", kind: "apprentice", userIds: ["bob", "gm"] });
		await board("bob", "answer", { yes: true });
		await board("gm", "answer", { yes: true, as: [{ actorId: "wat" }, { actorId: "moll" }] });
		expect(getGame()).toMatchObject({ phase: "deal", seats: [{}, {}, { name: "wat" }, { name: "moll" }] });
		const shown = getGame();
		await board("bob", "giveUp", { actorId: "b" });
		game.user = users()[0];
		await leaveGame(shown, 2);
		expect(getGame().seats.map(({ name }) => name)).toEqual(["Sir a", "moll"]);
		expect(await board("gm", "giveUp", { actorId: "nobody" })).toBe(false);
	});

	it("play a game out among themselves", async () => {
		await ask("gm", { move: "start", kind: "apprentice", userIds: [], as: [{ actorId: "wat", auto: true }, { actorId: "moll", auto: true }] });
		for (let turn = 0; turn < 500 && getGame().phase !== "over"; turn++) await settle();
		expect(getGame().phase).toBe("over");
		expect(postCard).toHaveBeenCalledOnce();
	});

	it("are played by the active GM's browser alone, and by another once it takes over", async () => {
		await ask("gm", { move: "start", kind: "hunter", userIds: [], as: [{ actorId: "wat", auto: true }, { actorId: "moll", auto: true }] });
		game.users.activeGM.isSelf = false;
		await settle();
		expect(getGame().phase).toBe("killer");
		game.users.activeGM.isSelf = true;
		Hooks.callAll("userConnected");
		await settle();
		expect(getGame().phase).not.toBe("killer");
	});

	it("are offered to the Referee with the game, the one whose sheet it is ticked", async () => {
		dialog = { kind: "hunter", "player-ann": true, "sitter-wat": true, moves: "clarity" };
		await openSeerbones({ actor: game.actors.get("wat") });
		const { context } = vi.mocked(inputDialog).mock.calls[0][0];
		expect(context.cast).toMatchObject({ sitters: [{ id: "", checked: false }, { id: "wat", checked: true }] });
		expect(getGame().seats.map(({ name, auto }) => [name, auto])).toEqual([["wat", true], ["Sir a", false]]);
	});

	it("sit down with a Referee who is alone", async () => {
		for (const each of users().slice(1)) each.active = false;
		dialog = { kind: "hunter", "sitter-": true, "sitter-moll": true, moves: "clarity" };
		await openSeerbones({ actor: game.actors.get("moll") });
		expect(getGame()).toMatchObject({ phase: "killer", seats: [{ auto: false }, { name: "moll", auto: true }] });
		expect(ui.notifications.info).not.toHaveBeenCalledWith("seerbones.askedThem");
	});
});

describe("where it's offered", () => {
	const controlsFor = (document) => {
		const controls = [];
		for (const handler of hooks.getHeaderControlsApplicationV2) handler({ document }, controls);
		return controls.map(({ label }) => label);
	};

	it("is in the menu of a character's sheet, for whoever owns them, and among the Referee's rolls", () => {
		expect(controlsFor(knight("a", "ann"))).toEqual(["bastionland.seerbones.menu"]);
		expect(controlsFor(knight("a", "ann", { type: "npc" }))).toEqual(["bastionland.seerbones.menu"]);
		for (const more of [{ isOwner: false }, { type: "domain" }, { system: { slain: true } }]) expect(controlsFor(knight("a", "ann", more))).toEqual([]);
		expect(refereeExtras().map(({ key }) => key)).toContain("seerbones");
		store = {};
		expect(controlsFor(knight("a", "ann"))).toEqual([]);
		expect(refereeExtras().map(({ key }) => key)).not.toContain("seerbones");
	});

	it("shows a game again to somebody who looked away", async () => {
		await hunt();
		const seen = vi.fn();
		Hooks.on(SEERBONES_HOOK, seen);
		await openSeerbones();
		expect(seen).toHaveBeenCalledWith(getGame(), { again: true });
	});
});

describe("the start window", () => {
	/** Whether its button is grey, with so many players and so many of whoever it asks ticked. */
	const holding = (options) => {
		const now = {};
		let change;
		const button = {};
		const form = {
			querySelector: () => (now.kind ? { value: now.kind } : null),
			querySelectorAll: (selector) => ({ length: selector.includes("data-cast") ? now.cast : now.players }),
			addEventListener: (_type, handler) => { change = handler; }
		};
		holdForPlayers({ querySelector: (selector) => (selector === "form" ? form : button) }, options);
		return (kind, players, cast = 0) => {
			Object.assign(now, { kind, players, cast });
			change();
			return button.disabled;
		};
	};

	it("waits for as many as the game takes", () => {
		const held = holding();
		expect([0, 1, 2].map((players) => held("hunter", players))).toEqual([true, false, true]);
		expect([0, 1, 4, 5].map((players) => held("apprentice", players))).toEqual([true, false, false, true]);
	});

	it("counts a Referee by whom they sit as, and waits until that's somebody", () => {
		const held = holding({ casting: true });
		expect([1, 2, 5, 6].map((cast) => held("apprentice", 0, cast))).toEqual([true, false, false, true]);
		expect([held("apprentice", 2, 0), held("apprentice", 2, 1)]).toEqual([true, false]);
	});

	it("leaves a Referee who was asked the seats the others haven't taken", () => {
		const held = holding({ casting: true, others: 3, kind: "apprentice" });
		expect([0, 1, 2, 3].map((cast) => held(null, 0, cast))).toEqual([true, false, false, true]);
	});
});
