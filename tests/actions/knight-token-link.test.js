import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { linkExistingFollowerTokens, linkExistingKnightTokens, linkExistingSteedTokens, registerCompanionTokenLink, registerKnightTokenLink } from "../../module/actions/knight-token-link.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** An Actor as far as the link looks at one, whose updateSource writes to it as Foundry's does. */
function fakeActor(type, id = type, actorLink = false) {
	const actor = { id, type, prototypeToken: { actorLink } };
	actor.updateSource = vi.fn((changes) => (actor.prototypeToken.actorLink = changes["prototypeToken.actorLink"]));
	return actor;
}

const getProperty = (object, path) => path.split(".").reduce((value, key) => value?.[key], object);

let hooks;
beforeEach(() => {
	hooks = {};
	globalThis.Hooks = { on: (name, fn) => (hooks[name] = fn) };
	globalThis.foundry = { utils: { getProperty } };
	globalThis.Actor = { implementation: { updateDocuments: vi.fn(async () => []) } };
	globalThis.ui = { notifications: { warn: vi.fn() } };
	registerKnightTokenLink();
});

afterEach(() => {
	for (const name of ["Hooks", "foundry", "Actor", "game", "ui", "fromUuidSync"]) delete globalThis[name];
});

describe("new Knights", () => {
	it("get Tokens linked to their sheet, the Referee's NPC Knights too", () => {
		const knight = fakeActor("knight");
		const rival = fakeActor("npcKnight");
		hooks.preCreateActor(knight, {});
		hooks.preCreateActor(rival, {});
		expect(knight.prototypeToken.actorLink).toBe(true);
		expect(rival.prototypeToken.actorLink).toBe(true);
	});

	it("are linked though copied, imported or taken from a compendium, whose data always says unlinked", () => {
		const knight = fakeActor("knight");
		hooks.preCreateActor(knight, { prototypeToken: { actorLink: false } });
		expect(knight.prototypeToken.actorLink).toBe(true);
	});

	it("need nothing written where the copy is linked already", () => {
		const knight = fakeActor("knight", "knight", true);
		hooks.preCreateActor(knight, { prototypeToken: { actorLink: true } });
		expect(knight.updateSource).not.toHaveBeenCalled();
	});

	it("leave other actors alone", () => {
		const foe = fakeActor("npc");
		hooks.preCreateActor(foe, {});
		expect(foe.updateSource).not.toHaveBeenCalled();
	});
});

describe("Knights already in the world", () => {
	/** A world of one unlinked Knight, one linked, and a sentry, each with a Token on one Scene. */
	function world(knightDelta = {}) {
		const knight = fakeActor("knight", "k");
		const linked = fakeActor("knight", "l", true);
		const foe = fakeActor("npc", "n");
		const scene = {
			tokens: [
				{ id: "t1", name: "Sir Corvin", actorId: "k", actorLink: false, delta: knightDelta },
				{ id: "t2", name: "Dame Isolde", actorId: "l", actorLink: true, delta: {} },
				{ id: "t3", name: "Sentry", actorId: "n", actorLink: false, delta: { system: { guard: { value: 0 } } } }
			],
			updateEmbeddedDocuments: vi.fn(async () => [])
		};
		const actors = [knight, linked, foe];
		actors.get = (id) => actors.find((actor) => actor.id === id);
		globalThis.game = { actors, scenes: [scene], i18n: { format: (key) => key, localize: (key) => key } };
		return scene;
	}

	it("have their prototype and their Tokens on Scenes linked, and nobody else's", async () => {
		const scene = world();
		expect(await linkExistingKnightTokens()).toEqual([]);
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith([{ _id: "k", "prototypeToken.actorLink": true }]);
		expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [{ _id: "t1", actorLink: true }]);
		expect(ui.notifications.warn).not.toHaveBeenCalled();
	});

	it("tell the Referee whose Token had gone its own way", async () => {
		const scene = world({ system: { virtues: { vig: { value: 0 } } }, items: [] });
		expect(await linkExistingKnightTokens()).toEqual(["Sir Corvin"]);
		expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [{ _id: "t1", actorLink: true }]);
		expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
	});
});

describe("steeds and followers", () => {
	const PLAYER = { id: "player", isSelf: false };
	const GM = { id: "gm", isSelf: true };

	/** Eve rides Bucephalus, her Squire a pony, and a spare horse stands by, with whatever Tokens are asked for. */
	function stable(tokens = []) {
		const steed = (id, owners = ["gm", "player"]) => Object.assign(fakeActor("npc", id), {
			uuid: `Actor.${id}`, documentName: "Actor", canUserModify: (user) => owners.includes(user.id)
		});
		const [horse, pony, spare] = [steed("horse"), steed("pony"), steed("spare", ["gm"])];
		const eve = Object.assign(fakeActor("knight", "eve", true), { system: { steed: "Actor.horse" } });
		const squire = Object.assign(fakeActor("knight", "squire", true), { system: { isSquire: true, steed: "Actor.pony" } });
		const actors = [eve, squire, horse, pony, spare];
		actors.get = (id) => actors.find((actor) => actor.id === id);
		const users = { activeGM: GM, get: (id) => [PLAYER, GM].find((user) => user.id === id) };
		const scene = { tokens: tokens.map((token) => ({ actorLink: false, delta: {}, name: token.id, ...token })), updateEmbeddedDocuments: vi.fn(async () => []) };
		globalThis.game = { actors, users, user: GM, scenes: [scene], i18n: { format: (key) => key, localize: (key) => key } };
		globalThis.fromUuidSync = (uuid) => actors.find((actor) => actor.uuid === uuid) ?? null;
		registerCompanionTokenLink();
		return { eve, squire, horse, spare, scene };
	}
	const linked = () => Actor.implementation.updateDocuments.mock.calls.flatMap(([updates]) => updates.map(({ _id }) => _id));

	it("already ridden, a Knight's and a Squire's, are linked with their Tokens, and no other NPC is", async () => {
		const { scene } = stable([{ id: "t1", actorId: "horse" }, { id: "t2", actorId: "pony", delta: { system: { guard: { value: 0 } } } }, { id: "t3", actorId: "spare" }]);
		expect(await linkExistingSteedTokens()).toEqual(["t2"]);
		expect(linked()).toEqual(["horse", "pony"]);
		expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [{ _id: "t1", actorLink: true }, { _id: "t2", actorLink: true }]);
		expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
	});

	it("leave a herd placed from one actor as it is", async () => {
		const { scene } = stable([{ id: "t1", actorId: "horse" }, { id: "t2", actorId: "horse" }]);
		await linkExistingSteedTokens();
		expect(linked()).toContain("horse");
		expect(scene.updateEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it("are linked as they're taken, whether the rider is changed or made with one", () => {
		const { eve, squire } = stable();
		hooks.updateActor(eve, { system: { steed: "Actor.spare" } }, {}, "gm");
		hooks.createActor(squire, {}, "gm");
		expect(linked()).toEqual(["spare", "pony"]);
	});

	it("are written once: by whoever took it where they may, else by the active GM", () => {
		const { eve } = stable();
		hooks.updateActor(eve, { system: { steed: "Actor.horse" } }, {}, "player");
		expect(linked()).toEqual([]);
		hooks.updateActor(eve, { system: { steed: "Actor.spare" } }, {}, "player");
		expect(linked()).toEqual(["spare"]);
	});

	it("need nothing where one is let go, linked already, or something else about the rider changed", () => {
		const { eve, horse } = stable();
		hooks.updateActor(eve, { system: { steed: "" } }, {}, "gm");
		hooks.updateActor(eve, { system: { fatigued: true } }, {}, "gm");
		horse.prototypeToken.actorLink = true;
		hooks.updateActor(eve, { system: { steed: "Actor.horse" } }, {}, "gm");
		expect(linked()).toEqual([]);
	});

	/** Mark an NPC as following somebody, as COMPANION_FLAG does. */
	const following = (npc, id) => Object.assign(npc, { flags: { [SYSTEM_ID]: { companionOf: id } }, getFlag: (scope, key) => npc.flags[scope]?.[key] });

	it("who follow a Knight still in the world are linked, and no other NPC is", async () => {
		const { horse, spare, scene } = stable([{ id: "t1", actorId: "spare" }, { id: "t2", actorId: "horse" }]);
		following(spare, "eve");
		following(horse, "gone");
		await linkExistingFollowerTokens();
		expect(linked()).toEqual(["spare"]);
		expect(scene.updateEmbeddedDocuments).toHaveBeenCalledWith("Token", [{ _id: "t1", actorLink: true }]);
	});

	it("are linked as they're taken on or made from a Knight's Property, and not as they're let go", () => {
		const { horse, spare } = stable();
		hooks.updateActor(spare, { flags: { [SYSTEM_ID]: { companionOf: "eve" } } }, {}, "gm");
		hooks.createActor(following(horse, "eve"), {}, "gm");
		expect(linked()).toEqual(["spare", "horse"]);
		hooks.updateActor(spare, { flags: { [SYSTEM_ID]: { "-=companionOf": null } } }, {}, "gm");
		expect(linked()).toHaveLength(2);
	});
});
