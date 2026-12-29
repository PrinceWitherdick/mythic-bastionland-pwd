import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../module/chat/cards.js", () => {
	const t = (key, data) => `${key}:${data?.who ?? ""}:${data?.name ?? ""}`;
	return { t, warn: (key, data) => globalThis.ui.notifications.warn(t(key, data)) };
});
vi.mock("../../module/chat/gambit-marks.js", () => ({ marksOn: vi.fn(() => []) }));
vi.mock("../../module/actions/company.js", () => ({ wentSomewhere: (movement) => movement?.method !== "undo" }));

const { noticeStoppedMove } = await import("../../module/actions/stopped-move.js");
const { marksOn } = await import("../../module/chat/gambit-marks.js");

const me = { id: "me" };
const token = { uuid: "Token.moss", name: "Moss", actor: { uuid: "Actor.moss" } };
let moves = 0;
const move = (more = {}) => ({ id: `move-${++moves}`, method: "dragging", chain: [], ...more });

beforeEach(() => {
	marksOn.mockReturnValue([{ key: "stop", by: "Tal" }]);
	globalThis.game = { user: me, users: { activeGM: { isSelf: false } }, combat: { started: true, combatant: { token, actor: token.actor } } };
	globalThis.ui = { notifications: { warn: vi.fn() } };
});

afterEach(() => {
	delete globalThis.game;
	delete globalThis.ui;
});

describe("a Stopped foe's move (p10)", () => {
	it("is said to whoever makes it on their own turn, once for one drag", () => {
		const first = move();
		noticeStoppedMove(token, first, {}, me);
		noticeStoppedMove(token, first, {}, me);
		noticeStoppedMove(token, move({ chain: [first.id] }), {}, me);
		expect(ui.notifications.warn).toHaveBeenCalledExactlyOnceWith("gambits.marks.stopMoved:Moss:Tal");
	});

	it("is said to the Referee too, and to nobody else", () => {
		noticeStoppedMove(token, move(), {}, { id: "player" });
		expect(ui.notifications.warn).not.toHaveBeenCalled();
		game.users.activeGM.isSelf = true;
		noticeStoppedMove(token, move(), {}, { id: "player" });
		expect(ui.notifications.warn).toHaveBeenCalledOnce();
	});

	it("isn't said on somebody else's turn, outside a fight, of a move taken back, or without a Stop", () => {
		noticeStoppedMove(token, move({ method: "undo" }), {}, me);
		game.combat.combatant = { token: { uuid: "Token.tal" }, actor: { uuid: "Actor.tal" } };
		noticeStoppedMove(token, move(), {}, me);
		game.combat = null;
		noticeStoppedMove(token, move(), {}, me);
		game.combat = { started: true, combatant: { token, actor: token.actor } };
		marksOn.mockReturnValue([{ key: "trap", by: "Tal" }]);
		noticeStoppedMove(token, move(), {}, me);
		expect(ui.notifications.warn).not.toHaveBeenCalled();
	});
});
