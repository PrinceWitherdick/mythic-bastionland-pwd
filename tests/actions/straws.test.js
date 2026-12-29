import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

const waitDialog = vi.fn();
const confirmDialog = vi.fn();
const askActiveGMOrWarn = vi.fn();
const postCard = vi.fn();
const warn = vi.fn();
const registerQuery = vi.fn();
let asker = null;
let company = [];
vi.mock("../../module/apps/ui.js", () => ({ confirmDialog: (...args) => confirmDialog(...args), waitDialog: (...args) => waitDialog(...args) }));
vi.mock("../../module/ask-gm-warn.js", () => ({ askActiveGMOrWarn: (...args) => askActiveGMOrWarn(...args) }));
vi.mock("../../module/chat/cards.js", () => ({
	postCard: (...args) => postCard(...args),
	t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key),
	warn: (...args) => warn(...args)
}));
vi.mock("../../module/compat.js", () => ({ queryAsker: () => asker }));
vi.mock("../../module/queries.js", () => ({ registerQuery: (...args) => registerQuery(...args) }));
vi.mock("../../module/actions/knights.js", () => ({ companyKnights: () => company }));

const { STRAWS_HOOK, STRAW_LIFT_HOOK, clearDraw, drawStraws, getDraw, onPullQuery, pullStraw, registerStrawDraw, sendLift } = await import("../../module/actions/straws.js");

const knight = (id, more = {}) => ({ id, name: `Sir ${id}`, img: `${id}.webp`, system: {}, isOwner: false, testUserPermission: (user) => user.owns?.includes(id) ?? false, ...more });

/** A world as Draw Straws sees it: its setting kept, and told of as Foundry tells of one. */
function installWorld({ isGM = true, activeGM = true, knights = [knight("a"), knight("b"), knight("c")] } = {}) {
	let kept = {};
	let onChange = null;
	const socket = { emit: vi.fn(), on: vi.fn() };
	company = knights;
	globalThis.Hooks = { callAll: vi.fn() };
	globalThis.foundry = { utils: { randomID: () => "draw1", escapeHTML: (text) => text } };
	globalThis.game = {
		user: { isGM },
		users: { activeGM: activeGM ? { isSelf: isGM } : null },
		actors: { get: (id) => knights.find((actor) => actor.id === id) },
		socket,
		settings: {
			register: vi.fn((_scope, _key, options) => { onChange = options.onChange; }),
			get: () => kept,
			set: vi.fn(async (_scope, _key, value) => {
				kept = value;
				onChange?.(value);
			})
		}
	};
	registerStrawDraw();
	return { socket, keep: (value) => { kept = value; } };
}

/** A draw among three, straight from the rules, whose first Knight called on is `a`. */
const threeDraw = () => ({
	id: "draw1",
	order: ["a", "b", "c"].map((id) => ({ actorId: id, name: `Sir ${id}`, img: `${id}.webp` })),
	turn: 0,
	straws: [null, null, null],
	ended: false
});

beforeEach(() => {
	for (const mock of [waitDialog, confirmDialog, askActiveGMOrWarn, postCard, warn, registerQuery]) mock.mockReset();
});

afterEach(() => {
	asker = null;
	company = [];
	for (const key of ["Hooks", "foundry", "game", "CONFIG"]) delete globalThis[key];
});

describe("registerStrawDraw", () => {
	it("keeps the draw in a world setting nobody sees in the settings window", () => {
		installWorld();
		expect(game.settings.register).toHaveBeenCalledWith(SYSTEM_ID, "strawDraw", expect.objectContaining({ scope: "world", config: false, default: {} }));
	});

	it("answers a player's pull, and listens on the system's socket", () => {
		const { socket } = installWorld();
		expect(registerQuery).toHaveBeenCalledWith(`${SYSTEM_ID}.pullStraw`, onPullQuery);
		expect(socket.on).toHaveBeenCalledWith(`system.${SYSTEM_ID}`, expect.any(Function));
	});

	it("tells every screen when the draw changes", async () => {
		const { keep } = installWorld();
		keep(threeDraw());
		await clearDraw();
		expect(Hooks.callAll).toHaveBeenCalledWith(STRAWS_HOOK, null);
	});
});

describe("drawStraws", () => {
	it("is the Referee's alone", async () => {
		installWorld({ isGM: false });
		expect(await drawStraws()).toBeNull();
		expect(warn).toHaveBeenCalledWith("straws.refereeOnly");
		expect(waitDialog).not.toHaveBeenCalled();
	});

	it("starts a draw among the Knights ticked", async () => {
		installWorld();
		waitDialog.mockResolvedValue(["a", "c"]);
		const draw = await drawStraws();
		expect(draw.order.map((drawer) => drawer.actorId).sort()).toEqual(["a", "c"]);
		expect(getDraw()).toEqual(draw);
		expect(Hooks.callAll).toHaveBeenCalledWith(STRAWS_HOOK, draw);
	});

	it("offers the living Knights of the Company, with Squires left unticked", async () => {
		installWorld({ knights: [knight("b"), knight("a"), knight("dead", { system: { slain: true } }), knight("squire", { system: { isSquire: true } })] });
		waitDialog.mockResolvedValue(null);
		await drawStraws();
		const { content } = waitDialog.mock.calls[0][0];
		expect(content).not.toContain("Sir dead");
		expect(content.indexOf("Sir a")).toBeLessThan(content.indexOf("Sir b"));
		expect(content).toMatch(/value="a" checked/);
		expect(content).toMatch(/value="squire" >/);
		expect(content).toContain('straws.start.squire {"name":"Sir squire"}');
	});

	it("starts nothing if the window is closed", async () => {
		installWorld();
		waitDialog.mockResolvedValue(null);
		expect(await drawStraws()).toBeNull();
		expect(game.settings.set).not.toHaveBeenCalled();
	});

	it("needs two Knights in the Company, and two ticked", async () => {
		installWorld({ knights: [knight("a")] });
		expect(await drawStraws()).toBeNull();
		expect(warn).toHaveBeenCalledWith("straws.tooFew");
		expect(waitDialog).not.toHaveBeenCalled();

		warn.mockReset();
		installWorld();
		waitDialog.mockResolvedValue(["a"]);
		expect(await drawStraws()).toBeNull();
		expect(warn).toHaveBeenCalledWith("straws.tooFew");
		expect(game.settings.set).not.toHaveBeenCalled();
	});

	it("asks before starting one over a draw under way, and leaves that draw be if told to", async () => {
		const { keep } = installWorld();
		const draw = threeDraw();
		keep(draw);
		confirmDialog.mockResolvedValue(false);
		expect(await drawStraws()).toBeNull();
		expect(confirmDialog).toHaveBeenCalledWith(expect.objectContaining({
			message: 'straws.underWay {"name":"Sir a"}',
			yes: expect.objectContaining({ label: "straws.callOff" }),
			no: expect.objectContaining({ label: "straws.leave" })
		}));
		expect(getDraw()).toBe(draw);
		expect(waitDialog).not.toHaveBeenCalled();
		expect(game.settings.set).not.toHaveBeenCalled();
	});

	// A draw nobody can finish, its player gone or its card unseen, must never stand in the way of the next.
	it("calls the draw under way off when told to, and goes on to ask who draws", async () => {
		const { keep } = installWorld();
		keep(threeDraw());
		confirmDialog.mockResolvedValue(true);
		waitDialog.mockResolvedValue(null);
		expect(await drawStraws()).toBeNull();
		expect(getDraw()).toBeNull();
		expect(Hooks.callAll).toHaveBeenCalledWith(STRAWS_HOOK, null);
		expect(waitDialog).toHaveBeenCalledTimes(1);

		keep(threeDraw());
		waitDialog.mockResolvedValue(["b", "c"]);
		const next = await drawStraws();
		expect(next.order.map((drawer) => drawer.actorId).sort()).toEqual(["b", "c"]);
		expect(getDraw()).toEqual(next);
	});

	it("starts one over a draw that has ended without asking", async () => {
		const { keep } = installWorld();
		keep({ ...threeDraw(), straws: [{ by: 0, short: true }, null, null], ended: true });
		waitDialog.mockResolvedValue(["a", "b"]);
		expect(await drawStraws()).not.toBeNull();
		expect(confirmDialog).not.toHaveBeenCalled();
	});

	it("asks in a window of the system's own", async () => {
		installWorld();
		waitDialog.mockResolvedValue(null);
		await drawStraws();
		const options = waitDialog.mock.calls[0][0];
		expect(options.window.title).toBe("straws.title");
		expect(options.buttons).toHaveLength(1);
		// The button gives back the Knights ticked.
		const form = { querySelectorAll: (selector) => (selector === 'input[name="knight"]:checked' ? [{ value: "a" }, { value: "b" }] : []) };
		expect(options.buttons[0].callback(null, { form })).toEqual(["a", "b"]);
	});
});

describe("pullStraw", () => {
	it("pulls at once for the Referee, whoever's turn it is", async () => {
		const { keep } = installWorld();
		keep(threeDraw());
		globalThis.CONFIG = { Dice: { randomUniform: () => 0.99 } };
		expect(await pullStraw(1)).toBe(true);
		expect(getDraw().straws).toEqual([null, { by: 0, short: false }, null]);
		expect(askActiveGMOrWarn).not.toHaveBeenCalled();
	});

	it("asks the active GM for a player on their own Knight's turn", async () => {
		const knights = [knight("a", { isOwner: true }), knight("b"), knight("c")];
		const { keep } = installWorld({ isGM: false, knights });
		keep(threeDraw());
		askActiveGMOrWarn.mockResolvedValue(true);
		expect(await pullStraw(2)).toBe(true);
		expect(askActiveGMOrWarn).toHaveBeenCalledWith(`${SYSTEM_ID}.pullStraw`, { id: "draw1", turn: 0, slot: 2 }, expect.any(String), { absent: "straws.noReferee", refused: "straws.refused" });
		expect(game.settings.set).not.toHaveBeenCalled();
	});

	it("asks nothing for a player out of turn", async () => {
		const knights = [knight("a"), knight("b", { isOwner: true }), knight("c")];
		const { keep } = installWorld({ isGM: false, knights });
		keep(threeDraw());
		expect(await pullStraw(0)).toBe(false);
		expect(askActiveGMOrWarn).not.toHaveBeenCalled();
	});

	it("does nothing with no draw, or one that has ended", async () => {
		const { keep } = installWorld();
		expect(await pullStraw(0)).toBe(false);
		keep({ ...threeDraw(), straws: [{ by: 0, short: true }, null, null], ended: true });
		expect(await pullStraw(1)).toBe(false);
		expect(game.settings.set).not.toHaveBeenCalled();
	});

	it("posts who drew the short straw, where everyone reads it", async () => {
		const { keep } = installWorld();
		keep({ ...threeDraw(), straws: [{ by: 0, short: false }, null, null], turn: 1 });
		globalThis.CONFIG = { Dice: { randomUniform: () => 0 } };
		expect(await pullStraw(2)).toBe(true);
		expect(getDraw().ended).toBe(true);
		expect(postCard).toHaveBeenCalledTimes(1);
		const [speaker, template, context, options] = postCard.mock.calls[0];
		expect(speaker.id).toBe("b");
		expect(template).toBe("report");
		expect(context.result).toEqual({ who: "Sir b", what: "straws.card.short" });
		expect(context.tagline).toBeUndefined();
		expect(context.hint).toBe('straws.card.long {"names":"Sir a"}');
		expect(options).toEqual({ mode: "public" });
	});

	it("posts nothing for a long straw", async () => {
		const { keep } = installWorld();
		keep(threeDraw());
		globalThis.CONFIG = { Dice: { randomUniform: () => 0.99 } };
		await pullStraw(0);
		expect(postCard).not.toHaveBeenCalled();
	});

	it("pulls one at a time, so a second pull finds the cup as the first left it", async () => {
		const { keep } = installWorld();
		keep(threeDraw());
		globalThis.CONFIG = { Dice: { randomUniform: () => 0.99 } };
		const [first, second] = await Promise.all([pullStraw(0), pullStraw(0)]);
		expect([first, second]).toEqual([true, false]);
		expect(getDraw().turn).toBe(1);
	});

	it("gives nobody a straw pulled for the Knight before them", async () => {
		const { keep } = installWorld();
		keep(threeDraw());
		globalThis.CONFIG = { Dice: { randomUniform: () => 0.99 } };
		asker = { isGM: false, owns: ["a", "b"] };
		// The Referee and the player pull at once, each for Sir a: the second isn't Sir b's.
		const pulls = await Promise.all([pullStraw(0), onPullQuery({ id: "draw1", turn: 0, slot: 1 }, {})]);
		expect(pulls).toEqual([true, false]);
		expect(getDraw().straws).toEqual([{ by: 0, short: false }, null, null]);
		// Nor is one asked for on a turn that's over by the time it's heard.
		expect(await onPullQuery({ id: "draw1", turn: 0, slot: 1 }, {})).toBe(false);
	});

	it("is asked of the active GM by another GM, so every pull waits in one queue", async () => {
		const { keep } = installWorld();
		keep(threeDraw());
		game.users.activeGM = { isSelf: false };
		askActiveGMOrWarn.mockResolvedValue(true);
		expect(await pullStraw(1)).toBe(true);
		expect(askActiveGMOrWarn).toHaveBeenCalledWith(`${SYSTEM_ID}.pullStraw`, { id: "draw1", turn: 0, slot: 1 }, expect.any(String), expect.anything());
		expect(game.settings.set).not.toHaveBeenCalled();
	});
});

describe("a player's pull, answered by the active GM", () => {
	const ask = (data, user) => {
		asker = user;
		return onPullQuery(data, {});
	};

	it("pulls for the player whose Knight's turn it is", async () => {
		const { keep } = installWorld();
		keep(threeDraw());
		globalThis.CONFIG = { Dice: { randomUniform: () => 0.99 } };
		expect(await ask({ id: "draw1", turn: 0, slot: 1 }, { isGM: false, owns: ["a"] })).toBe(true);
		expect(getDraw().straws[1]).toEqual({ by: 0, short: false });
	});

	it("refuses a player out of turn", async () => {
		const { keep } = installWorld();
		keep(threeDraw());
		expect(await ask({ id: "draw1", turn: 0, slot: 1 }, { isGM: false, owns: ["b"] })).toBe(false);
		expect(game.settings.set).not.toHaveBeenCalled();
	});

	it("refuses a pull made in an earlier draw", async () => {
		const { keep } = installWorld();
		keep(threeDraw());
		expect(await ask({ id: "old", turn: 0, slot: 1 }, { isGM: false, owns: ["a"] })).toBe(false);
		expect(await ask({ turn: 0, slot: 1 }, { isGM: false, owns: ["a"] })).toBe(false);
		expect(game.settings.set).not.toHaveBeenCalled();
	});

	it("refuses a straw already out, and one that isn't there", async () => {
		const { keep } = installWorld();
		keep({ ...threeDraw(), straws: [{ by: 0, short: false }, null, null], turn: 1 });
		const player = { isGM: false, owns: ["b"] };
		expect(await ask({ id: "draw1", turn: 1, slot: 0 }, player)).toBe(false);
		expect(await ask({ id: "draw1", turn: 1, slot: 7 }, player)).toBe(false);
		expect(await ask({ id: "draw1", turn: 1, slot: "x" }, player)).toBe(false);
		expect(await ask({ id: "draw1", turn: 1 }, player)).toBe(false);
		expect(game.settings.set).not.toHaveBeenCalled();
	});

	it("answers nobody it can't name, and only from the active GM's client", async () => {
		let world = installWorld();
		world.keep(threeDraw());
		expect(await ask({ id: "draw1", turn: 0, slot: 1 }, null)).toBe(false);

		world = installWorld({ activeGM: false });
		world.keep(threeDraw());
		expect(await ask({ id: "draw1", turn: 0, slot: 1 }, { isGM: false, owns: ["a"] })).toBe(false);
		expect(game.settings.set).not.toHaveBeenCalled();
	});
});

describe("clearDraw", () => {
	it("puts the cup away for the Referee", async () => {
		const { keep } = installWorld();
		keep(threeDraw());
		expect(await clearDraw()).toBe(true);
		expect(getDraw()).toBeNull();
	});

	it("is not a player's to do, and does nothing with no draw", async () => {
		installWorld({ isGM: false }).keep(threeDraw());
		expect(await clearDraw()).toBe(false);
		expect(getDraw()).not.toBeNull();

		installWorld();
		expect(await clearDraw()).toBe(false);
		expect(game.settings.set).not.toHaveBeenCalled();
	});
});

describe("a straw moving on another screen", () => {
	it("is sent over the system's socket", () => {
		const { socket } = installWorld();
		sendLift("draw1", 2, 0.1);
		expect(socket.emit).toHaveBeenCalledWith(`system.${SYSTEM_ID}`, { strawLift: { id: "draw1", slot: 2, lift: 0.1 } });
	});

	it("is passed on when heard, and anything else on the socket is let by", () => {
		const { socket } = installWorld();
		const [, heard] = socket.on.mock.calls[0];
		heard({ strawLift: { id: "draw1", slot: 2, lift: 0.1 } });
		expect(Hooks.callAll).toHaveBeenCalledWith(STRAW_LIFT_HOOK, { id: "draw1", slot: 2, lift: 0.1 });
		Hooks.callAll.mockClear();
		for (const other of [null, {}, { strawLift: { id: "draw1", slot: "2", lift: 0.1 } }, { strawLift: { id: 1, slot: 2, lift: 0.1 } }, { strawLift: { id: "draw1", slot: 2, lift: "up" } }]) heard(other);
		expect(Hooks.callAll).not.toHaveBeenCalled();
	});
});
