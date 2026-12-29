import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { keepDiceHidden, registerHiddenRolls } = await import("../../module/chat/hidden-rolls.js");
const { showRolls } = await import("../../module/actions/attack.js");

const USERS = { gm: { id: "gm", isGM: true }, gm2: { id: "gm2", isGM: true }, ann: { id: "ann", isGM: false }, bob: { id: "bob", isGM: false } };

/** As Foundry's own: a whispered roll is visible to everybody, its content masked. */
class CoreMessage {
	constructor({ author = "gm", whisper = [], blind = false, roll = true }) {
		Object.assign(this, { id: "message", author: USERS[author], whisper, blind, isRoll: roll });
	}

	get isAuthor() {
		return game.user === this.author;
	}

	get visible() {
		return !this.whisper.length || this.isRoll || this.isAuthor || this.whisper.includes(game.user.id);
	}

	get isContentVisible() {
		if (this.isAuthor) return !this.blind || game.user.isGM;
		return !this.whisper.length || this.whisper.includes(game.user.id);
	}
}

let hooks;

beforeEach(() => {
	hooks = {};
	globalThis.CONFIG = { ChatMessage: { documentClass: CoreMessage } };
	globalThis.Hooks = { on: (name, callback) => { hooks[name] = callback; } };
	globalThis.game = { user: USERS.gm, users: Object.values(USERS), messages: new Map(), settings: { get: () => "public" } };
	registerHiddenRolls();
});

afterEach(() => {
	for (const name of ["CONFIG", "Hooks", "game"]) delete globalThis[name];
});

/** @returns {string[]} Whoever's chat a message reaches. */
const readers = (data) => {
	const message = new CONFIG.ChatMessage.documentClass(data);
	return Object.values(USERS).filter((user) => {
		game.user = user;
		return message.visible;
	}).map(({ id }) => id);
};

describe("a hidden roll in chat", () => {
	it("reaches only the Referees when it's rolled to them", () => {
		expect(readers({ whisper: ["gm", "gm2"] })).toEqual(["gm", "gm2"]);
		expect(readers({ whisper: ["gm", "gm2"], blind: true })).toEqual(["gm", "gm2"]);
	});

	it("reaches the player who rolled it, and nobody else at the table", () => {
		expect(readers({ author: "ann", whisper: ["gm", "gm2"] })).toEqual(["gm", "gm2", "ann"]);
		expect(readers({ author: "ann", whisper: ["ann"] })).toEqual(["ann"]);
		expect(readers({ author: "ann", whisper: ["gm", "gm2"], blind: true })).toEqual(["gm", "gm2", "ann"]);
	});

	it("leaves a roll made in the open, and a whisper with no dice, as they were", () => {
		expect(readers({})).toEqual(["gm", "gm2", "ann", "bob"]);
		expect(readers({ whisper: ["bob"], roll: false })).toEqual(["gm", "bob"]);
	});
});

describe("a hidden roll's dice", () => {
	/** Whether Dice So Nice, set to throw them on every screen, still does on this user's. */
	const thrown = (data, user) => {
		game.user = USERS[user];
		game.messages.set("message", new CONFIG.ChatMessage.documentClass(data));
		return ["diceSoNiceMessagePreProcess", "diceSoNiceMessageProcessed"].map((hook) => {
			const interception = { willTrigger3DRoll: true };
			hooks[hook]("message", interception);
			return interception.willTrigger3DRoll;
		});
	};

	it("are thrown only for whoever may read the roll, whatever Dice So Nice is set to", () => {
		expect(thrown({ whisper: ["gm"] }, "gm")).toEqual([true, true]);
		expect(thrown({ whisper: ["gm"] }, "ann")).toEqual([false, false]);
		expect(thrown({ author: "ann", whisper: ["gm"], blind: true }, "ann")).toEqual([false, false]);
		expect(thrown({}, "ann")).toEqual([true, true]);
	});

	it("aren't thrown where Dice So Nice wasn't going to, nor stopped for a message it can't find", () => {
		const still = { willTrigger3DRoll: false };
		keepDiceHidden("message", still);
		expect(still.willTrigger3DRoll).toBe(false);
		const unknown = { willTrigger3DRoll: true };
		keepDiceHidden("gone", unknown);
		expect(unknown.willTrigger3DRoll).toBe(true);
	});
});

describe("dice rolled into a posted card", () => {
	const roll = {};

	/** @returns {string[]|null} Who the dice were shown to, null for the whole table. */
	const shownTo = (data, { mode = "public", user = "gm" } = {}) => {
		game.user = USERS[user];
		game.settings.get = () => mode;
		game.dice3d = { showForRoll: vi.fn() };
		showRolls([roll], new CONFIG.ChatMessage.documentClass(data));
		expect(game.dice3d.showForRoll).toHaveBeenCalledWith(roll, game.user, true, expect.toSatisfy(() => true));
		return game.dice3d.showForRoll.mock.calls[0][3];
	};

	it("are shown only to a hidden card's readers, though the roller's own chat is public", () => {
		expect(shownTo({ whisper: ["gm", "gm2"] })).toEqual(["gm", "gm2"]);
		expect(shownTo({ author: "ann", whisper: ["gm", "gm2"] })).toEqual(["gm", "gm2", "ann"]);
		expect(shownTo({ author: "ann", whisper: ["gm", "gm2"], blind: true })).toEqual(["gm", "gm2"]);
	});

	it("are shown to the table on an open card, or to the Referees where the roller's chat is private", () => {
		expect(shownTo({})).toBeNull();
		expect(shownTo({}, { mode: "gm" })).toEqual(["gm", "gm2"]);
	});
});
