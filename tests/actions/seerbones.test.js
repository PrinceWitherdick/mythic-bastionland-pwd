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
vi.mock("../../module/apps/actor-pick.js", () => ({ chooseOne: vi.fn(async (items) => items[0]) }));
vi.mock("../../module/ask-gm-warn.js", () => ({ askActiveGMOrWarn: vi.fn(async () => true) }));
vi.mock("../../module/canvas/selected.js", () => ({ selectedActors: () => [] }));
vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => ({})), registerCardButtons: vi.fn(), warn: vi.fn(), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/client-settings.js", () => ({ read: (key, fallback) => store[key] ?? fallback }));
vi.mock("../../module/compat.js", () => ({ queryAsker: () => asker }));
vi.mock("../../module/queries.js", () => ({ registerQuery: (name, handler) => { handlers[name] = handler; } }));
vi.mock("../../module/actions/knights.js", () => ({ companyKnights: () => [...game.actors.values()].filter((actor) => actor.type === "knight") }));

const { postCard, warn } = await import("../../module/chat/cards.js");
const { askActiveGMOrWarn } = await import("../../module/ask-gm-warn.js");
const { confirmDialog } = await import("../../module/apps/ui.js");
const { SEERBONES_HOOK, getGame, holdForPlayers, onMoveQuery, openSeerbones, registerSeerbones, watchSeerbones } = await import("../../module/actions/seerbones.js");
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
	for (const mock of [postCard, warn, askActiveGMOrWarn, confirmDialog]) vi.mocked(mock).mockClear();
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

	it("lets nobody play as somebody else's Knight", async () => {
		await ask("ann", { move: "start", kind: "hunter", actorId: "b", userIds: ["bob"] });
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
		expect(vi.mocked(askActiveGMOrWarn).mock.calls[0][1]).toEqual({ kind: "hunter", userIds: ["bob"], actorId: null, move: "start" });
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
		expect(context).toMatchObject({ tagline: 'seerbones.won.killer {"name":"Sir b"}', entries: [{ name: 'seerbones.lost {"name":"Sir a"}' }] });
	});

	it("lets anybody playing give up, and only a Referee stop it for everybody", async () => {
		await hunt();
		expect(await ask("cat", { move: "giveUp", id: "g1" })).toBe(false);
		expect(await ask("ann", { move: "callOff", id: "g1" })).toBe(false);
		expect(await ask("ann", { move: "giveUp", id: "g1" })).toBe(true);
		expect(getGame()).toMatchObject({ phase: "over", winner: 1 });
		store.seerbonesGame = {};
		await hunt();
		expect(await ask("gm", { move: "callOff", id: "g1" })).toBe(true);
		expect(getGame()).toBeNull();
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
	it("waits for as many as the game takes", () => {
		let kind = "hunter";
		let ticked = 0;
		let change;
		const button = {};
		const form = {
			querySelector: () => ({ value: kind }),
			querySelectorAll: () => ({ length: ticked }),
			addEventListener: (_type, handler) => { change = handler; }
		};
		holdForPlayers({ querySelector: (selector) => (selector === "form" ? form : button) });
		const disabled = (game, count) => {
			[kind, ticked] = [game, count];
			change();
			return button.disabled;
		};
		expect([0, 1, 2].map((count) => disabled("hunter", count))).toEqual([true, false, true]);
		expect([0, 1, 4, 5].map((count) => disabled("apprentice", count))).toEqual([true, false, false, true]);
	});
});
