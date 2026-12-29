import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PIECES, answer, closeHands, deal, nameKiller, newGame, openHands, piecesOf, seatsOf } from "../../module/rules/seerbones.js";
import { fileFor } from "../repo-files.js";

/**
 * Seerbones on the screen: what each at the table can press, and that nobody
 * but whoever closed the hands is shown what's in them.
 */

let kept = null;
let confirmed = true;
const makeMove = vi.fn(async () => true);
const leaveGame = vi.fn(async () => true);
const callOff = vi.fn(async () => true);
vi.mock("../../module/actions/seerbones.js", () => ({
	SEERBONES_HOOK: "seerbones",
	getGame: () => kept,
	ownSeats: (now) => seatsOf(now, game.user.id),
	makeMove: (...args) => makeMove(...args),
	leaveGame: (...args) => leaveGame(...args),
	callOff: (...args) => callOff(...args)
}));
vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/apps/ui.js", () => ({ confirmDialog: vi.fn(async () => confirmed) }));

const { closeSeerbones, showSeerbones } = await import("../../module/apps/SeerbonesTable.js");

/** Just enough of an element for the card to be built, found and pressed. */
function fakeElement(tag) {
	const classes = () => node.className.split(/\s+/).filter(Boolean);
	const node = {
		tag, id: "", className: "", textContent: "", dataset: {}, attributes: {}, children: [], listeners: {}, parent: null, disabled: false,
		classList: {
			contains: (name) => classes().includes(name),
			add: (name) => { if (!classes().includes(name)) node.className = [...classes(), name].join(" "); },
			remove: (name) => { node.className = classes().filter((each) => each !== name).join(" "); },
			toggle: (name, on = !classes().includes(name)) => node.classList[on ? "add" : "remove"](name)
		},
		append: (...kids) => { for (const kid of kids) kid.parent = node; node.children.push(...kids); },
		replaceChildren: (...kids) => { node.children = []; node.append(...kids); },
		remove: () => { if (node.parent) node.parent.children = node.parent.children.filter((kid) => kid !== node); },
		contains: () => false,
		setAttribute: (key, value) => { node.attributes[key] = value; },
		addEventListener: (type, handler) => { node.listeners[type] = handler; },
		every: () => node.children.flatMap((kid) => [kid, ...kid.every()]),
		all: (name) => node.every().filter((kid) => kid.classList.contains(name)),
		one: (name) => node.all(name)[0] ?? null
	};
	return node;
}

let hooks;
let body;

const seat = (userId) => ({ userId, actorId: null, name: userId, img: `${userId}.webp` });
const start = (kind, ids) => ids.slice(1).reduce((now, _id, index) => answer(now, index + 1), newGame(ids.map(seat), { id: "g", kind }));
/** An NPC the Referee has brought. */
const npc = (name, more = {}) => ({ userId: "gm", actorId: name, name, img: "", ...more });
const hunt = () => nameKiller(start("hunter", ["ann", "bob"]), "acorn");
const left = (...pieces) => ({ left: pieces, right: [] });

/** The table as one of its users sees it. */
function see(now, id = "ann", { isGM = false } = {}) {
	globalThis.game = { user: { id, isGM } };
	hooks.seerbones(now);
	return body.children[0] ?? null;
}

const pressable = (root, name) => root.all(name).filter(({ tag }) => tag === "button");
const pictured = (root) => root.every().filter(({ tag, src }) => tag === "img" && src?.includes("/assets/seerbones/")).map(({ src }) => src.split("/").at(-1).replace(".webp", "")).filter((name) => name !== "fist");
const buttons = (root) => root.one("bastionland-seerbones__actions").children;
const button = (root, label) => buttons(root).find((node) => node.children[1].textContent === label);
const press = (node) => node.listeners.click();

beforeEach(() => {
	kept = null;
	confirmed = true;
	hooks = {};
	body = fakeElement("body");
	globalThis.document = { createElement: fakeElement, body, activeElement: null };
	globalThis.Hooks = { on: (name, handler) => { hooks[name] = handler; } };
	globalThis.game = { user: { id: "ann", isGM: false } };
	globalThis.ui = { notifications: { info: vi.fn() } };
	globalThis.foundry = { utils: { escapeHTML: (text) => text } };
	for (const mock of [makeMove, leaveGame, callOff]) mock.mockClear();
	showSeerbones();
});

afterEach(() => {
	// Every game here has the one id, so one looked away from is let back for the next test.
	hooks.seerbones(null, { again: true });
	closeSeerbones();
	for (const key of ["document", "Hooks", "game", "ui", "foundry"]) delete globalThis[key];
});

describe("the table", () => {
	it("comes up once a game is played, not while it's asked for, and goes when it's called off", () => {
		expect(see(newGame(["ann", "bob"].map(seat), { id: "g", kind: "hunter" }))).toBeNull();
		const root = see(hunt());
		expect(root.classList.contains("bastionland")).toBe(true);
		expect(root.attributes).toMatchObject({ role: "dialog", "aria-modal": "true" });
		expect(root.one("bastionland-seerbones__card").classList.contains("bastionland-page")).toBe(true);
		expect(see(null)).toBeNull();
	});

	it("comes up for a browser that loads part-way through a game, but not for one that has ended", () => {
		kept = hunt();
		showSeerbones();
		expect(body.children).toHaveLength(1);
		hooks.seerbones(null);
		kept = { ...hunt(), phase: "over", winner: 0, how: "gaveUp" };
		showSeerbones();
		expect(body.children).toHaveLength(0);
	});

	it("ships a picture for each piece, and the fist, all credited", () => {
		const credits = readFileSync(join(fileFor("systems/mythic-bastionland-pwd/assets/seerbones"), "CREDITS.md"), "utf8");
		for (const name of [...PIECES, "fist"]) {
			expect(readFileSync(fileFor(`systems/mythic-bastionland-pwd/assets/seerbones/${name}.webp`)).length).toBeGreaterThan(1000);
			expect(credits).toContain(`\`${name}.webp\``);
		}
	});
});

describe("the hunter's game", () => {
	it("has whoever's set it is press the killer, and nobody else", () => {
		const now = start("hunter", ["ann", "bob"]);
		const root = see(now);
		expect(pressable(root, "bastionland-seerbones__piece")).toHaveLength(5);
		press(pressable(root, "bastionland-seerbones__piece")[2]);
		expect(makeMove).toHaveBeenCalledWith(now, "killer", { piece: "acorn" });
		expect(pressable(see(now, "bob"), "bastionland-seerbones__piece")).toHaveLength(0);
	});

	it("takes a piece in a fist, changes hands with another press, and closes them", async () => {
		const now = hunt();
		const root = see(now);
		expect(button(root, "seerbones.closeHands").disabled).toBe(true);
		press(pressable(root, "bastionland-seerbones__piece")[0]);
		const inHand = () => body.children[0].all("bastionland-seerbones__held").map((held) => held.children.length);
		const first = inHand();
		expect(first[0] + first[1]).toBe(1);
		press(body.children[0].all("bastionland-seerbones__held").flatMap((held) => held.children)[0]);
		expect(inHand()).toEqual([first[1], first[0]]);
		// Another piece takes the place of the first.
		press(body.children[0].one("bastionland-seerbones__pouch").all("bastionland-seerbones__piece").find(({ tag, dataset }) => tag === "button" && dataset.key === "piece:ring"));
		expect(inHand().reduce((sum, count) => sum + count)).toBe(1);
		press(button(body.children[0], "seerbones.closeHands"));
		const [, move, { hands }] = makeMove.mock.calls[0];
		expect([move, [...hands.left, ...hands.right]]).toEqual(["hide", ["ring"]]);
	});

	it("shows nobody what's in a closed hand: not whoever picks, the Referee, nor anybody watching", () => {
		const closed = closeHands(hunt(), left("bone"));
		for (const [id, isGM] of [["bob", false], ["gm", true], ["cat", false], ["ann", false]]) {
			const root = see(closed, id, { isGM });
			expect(root.all("bastionland-seerbones__held").flatMap((held) => held.children)).toEqual([]);
			// Every piece still unclaimed lies in the pouch alike.
			expect(pictured(root)).toEqual(PIECES);
			expect(root.all("is-taken")).toEqual([]);
		}
	});

	it("lets only whoever picks press a fist, or declare the killer", () => {
		const closed = closeHands(hunt(), left("bone"));
		expect(pressable(see(closed, "ann"), "bastionland-seerbones__fist")).toHaveLength(0);
		expect(pressable(see(closed, "cat"), "bastionland-seerbones__fist")).toHaveLength(0);
		const root = see(closed, "bob");
		press(pressable(root, "bastionland-seerbones__fist")[1]);
		expect(makeMove).toHaveBeenLastCalledWith(closed, "open", { choice: "right" });
	});

	it("declares the killer, but not once it's the only piece left", async () => {
		const closed = closeHands(hunt(), left("bone"));
		press(button(see(closed, "bob"), "seerbones.declare"));
		expect(makeMove).toHaveBeenLastCalledWith(closed, "open", { choice: "declare" });
		const alone = closeHands({ ...hunt(), held: { bone: 0, shell: 0, ring: 1, die: 1, acorn: null } }, left("acorn"));
		expect(button(see(alone, "bob"), "seerbones.declare")).toBeUndefined();
	});

	it("opens both hands on every screen, and says what came of it", () => {
		const opened = openHands(closeHands(hunt(), left("bone")), left("bone"), "right");
		const root = see(opened, "cat");
		expect(root.all("bastionland-seerbones__held").map((held) => held.children.length)).toEqual([1, 0]);
		expect(root.one("bastionland-seerbones__last").textContent).toContain("seerbones.outcomes.missed");
		expect(root.all("is-picked")).toHaveLength(1);
	});
});

describe("the apprentice's game", () => {
	it("holds the deal until each piece over has somebody to go to", () => {
		const now = start("apprentice", ["ann", "bob", "cat"]);
		see(now);
		const boxes = () => body.children[0].every().filter(({ tag }) => tag === "input");
		expect(boxes()).toHaveLength(3);
		for (const index of [0, 2]) {
			boxes()[index].checked = true;
			boxes()[index].listeners.change();
		}
		expect(boxes().map(({ checked, disabled }) => [checked, disabled])).toEqual([[true, false], [false, true], [true, false]]);
		press(button(body.children[0], "seerbones.dealOut"));
		expect(makeMove).toHaveBeenCalledWith(now, "deal", { extras: [0, 2] });
		expect(see(now, "bob").every().filter(({ tag }) => tag === "input")).toHaveLength(0);
	});

	it("starts with every piece in one hand or the other", () => {
		const now = deal(start("apprentice", ["ann", "bob"]), [0]);
		const root = see(now);
		const held = root.all("bastionland-seerbones__held").flatMap((hand) => hand.children);
		expect(held).toHaveLength(3);
		press(button(root, "seerbones.closeHands"));
		const { hands } = makeMove.mock.calls[0][2];
		expect([...hands.left, ...hands.right].sort()).toEqual(piecesOf(now, 0).sort());
		// The other's screen shows whose the pieces are, and no hand holding any.
		expect(see(now, "bob").all("bastionland-seerbones__held").flatMap((hand) => hand.children)).toEqual([]);
	});
});

describe("the keyboard", () => {
	it("is left to every button of the card, so Space presses it and doesn't pause the game", () => {
		const closed = closeHands(hunt(), left("bone"));
		for (const [now, id] of [[start("hunter", ["ann", "bob"]), "ann"], [hunt(), "ann"], [closed, "bob"], [closed, "cat"]]) {
			const all = see(now, id, { isGM: true }).every().filter(({ tag }) => tag === "button");
			expect(all.length).toBeGreaterThan(1);
			for (const node of all) expect([node.type, node.dataset.keyboardFocus]).toEqual(["button", "true"]);
		}
	});
});

describe("leaving", () => {
	it("asks before giving up", async () => {
		confirmed = false;
		await press(button(see(hunt()), "seerbones.giveUp"));
		expect(leaveGame).not.toHaveBeenCalled();
		confirmed = true;
		await press(button(body.children[0], "seerbones.giveUp"));
		expect(leaveGame).toHaveBeenCalledExactlyOnceWith(expect.anything(), 0);
	});

	it("tells a Referee with several seats which is playing, and gives up that one", async () => {
		const now = nameKiller(newGame([npc("wat"), npc("moll")], { id: "g", kind: "hunter" }), "acorn");
		const root = see({ ...now, turn: 1 }, "gm", { isGM: true });
		expect(root.one("bastionland-seerbones__turn").textContent).toContain('seerbones.turn.as {"name":"moll"');
		await press(button(root, "seerbones.giveUp"));
		expect(leaveGame).toHaveBeenCalledExactlyOnceWith(expect.anything(), 1);
	});

	it("gives the Referee nothing to press for an NPC who plays for themselves", () => {
		const now = nameKiller(answer(newGame([npc("wat", { auto: true }), seat("ann")], { id: "g", kind: "hunter" }), 1), "acorn");
		const root = see(now, "gm", { isGM: true });
		expect(pressable(root, "bastionland-seerbones__piece")).toHaveLength(0);
		expect(button(root, "seerbones.closeHands")).toBeUndefined();
		expect(button(root, "seerbones.giveUp")).toBeUndefined();
		expect(button(root, "seerbones.callOff")).toBeDefined();
	});

	it("lets somebody watching look away, for that game alone, and see it again", () => {
		const now = hunt();
		press(button(see(now, "cat"), "seerbones.lookAway"));
		expect(body.children).toHaveLength(0);
		expect(see(closeHands(now, left("bone")), "cat")).toBeNull();
		hooks.seerbones(now, { again: true });
		expect(body.children).toHaveLength(1);
		expect(see({ ...now, id: "next" }, "cat")).not.toBeNull();
	});

	it("lets a player look away without giving up, tells them when it's their turn, and keeps what they'd set out", () => {
		const now = hunt();
		press(pressable(see(now), "bastionland-seerbones__piece")[0]);
		const held = () => body.children[0].all("bastionland-seerbones__held").map((hand) => pictured(hand));
		const before = held();
		press(button(body.children[0], "seerbones.lookAway"));
		expect(body.children).toHaveLength(0);
		expect(leaveGame).not.toHaveBeenCalled();
		expect(ui.notifications.info).not.toHaveBeenCalled();
		hooks.seerbones(now, { again: true });
		expect(held()).toEqual(before);

		// Whoever picks next has looked away too: the card stays off their screen, and they're told.
		press(button(see(now, "bob"), "seerbones.lookAway"));
		expect(see(closeHands(now, left("bone")), "bob")).toBeNull();
		expect(ui.notifications.info).toHaveBeenCalledExactlyOnceWith("seerbones.yourTurn");
	});

	it("tells nobody it's their turn who is only watching, or whose turn it isn't", () => {
		const now = hunt();
		for (const id of ["cat", "ann"]) {
			hooks.seerbones(now, { again: true });
			press(button(see(now, id), "seerbones.lookAway"));
			see(closeHands(now, left("bone")), id);
		}
		expect(ui.notifications.info).not.toHaveBeenCalled();
	});

	it("gives only a Referee the way to call it off", () => {
		expect(button(see(hunt(), "cat"), "seerbones.callOff")).toBeUndefined();
		press(button(see(hunt(), "gm", { isGM: true }), "seerbones.callOff"));
		expect(callOff).toHaveBeenCalledOnce();
	});
});
