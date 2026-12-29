import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FIELD_ROLES, isPractice, practiceFlags, practiceOf } from "../../module/rules/tutorial.js";
import { UNCHOSEN_FLAG } from "../../module/rules/unchosen-knight.js";
import { SYSTEM_ID } from "../../module/system-id.js";

vi.mock("../../module/chat/cards.js", () => ({
	postCard: vi.fn(async (...args) => args),
	registerCardButtons: vi.fn(),
	t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key),
	warn: vi.fn()
}));
vi.mock("../../module/actions/realm.js", () => ({
	createRealmScene: vi.fn(),
	getRealm: vi.fn(() => ({ realm: { holdings: [{ hex: { col: 2, row: 2 } }, { hex: { col: 5, row: 6 }, seat: true }] } }))
}));
vi.mock("../../module/actions/company.js", () => ({ setCompanyHex: vi.fn(async () => ({})) }));
vi.mock("../../module/actions/hex-journals.js", () => ({ deleteHexJournals: vi.fn(async () => 0) }));
vi.mock("../../module/ask-gm.js", () => ({ askActiveGM: vi.fn(async () => true) }));
vi.mock("../../module/gm-asker.js", () => ({ gmAsker: vi.fn((context) => context.user ?? null) }));
vi.mock("../../module/queries.js", () => ({ registerQuery: vi.fn() }));

const ground = await import("../../module/tutorial/ground.js");
const { createRealmScene } = await import("../../module/actions/realm.js");
const { setCompanyHex } = await import("../../module/actions/company.js");
const { deleteHexJournals } = await import("../../module/actions/hex-journals.js");
const { postCard, registerCardButtons, warn } = await import("../../module/chat/cards.js");
const { askActiveGM } = await import("../../module/ask-gm.js");
const { registerQuery } = await import("../../module/queries.js");

/** A world's collection, as far as the ground reaches into one. */
function collection() {
	const list = [];
	return Object.assign(list, { get: (id) => list.find((document) => document.id === id) ?? null });
}

let world;
let hooks;
let ids;

/** A document that keeps what it's made from and can be changed, flagged, and deleted from its collection. */
function document(kept, data) {
	const made = {
		id: `id${++ids}`,
		flags: {},
		...foundry.utils.deepClone(data),
		getFlag: (scope, key) => made.flags?.[scope]?.[key],
		// Merged into what's there, as Foundry merges an update, so flags set beside others keep them.
		update: vi.fn(async (changes) => {
			const merge = (into, from) => {
				for (const [key, value] of Object.entries(from)) {
					if (value && typeof value === "object" && !Array.isArray(value) && into[key] && typeof into[key] === "object") merge(into[key], value);
					else into[key] = value;
				}
			};
			for (const [key, value] of Object.entries(changes)) {
				if (key.includes(".")) foundry.utils.setProperty(made, key, value);
				else merge(made, { [key]: value });
			}
			return made;
		}),
		delete: vi.fn(async () => {
			kept.splice(kept.indexOf(made), 1);
		})
	};
	kept.push(made);
	return made;
}

/** A Scene, with Tokens that can be stood on it. */
function scene(data) {
	const tokens = collection();
	return Object.assign(document(world.scenes, data), {
		tokens,
		createEmbeddedDocuments: vi.fn(async (_name, list) => list.map((token) => document(tokens, token))),
		deleteEmbeddedDocuments: vi.fn(async (_name, gone) => { for (const id of gone) tokens.splice(tokens.findIndex((each) => each.id === id), 1); })
	});
}

/** An Actor, with items, whose Token is made at a spot. */
function actor(data) {
	const made = document(world.actors, data);
	return Object.assign(made, {
		isOwner: true,
		items: [...(data.items ?? [])],
		getTokenDocument: vi.fn(async (spot) => ({ toObject: () => ({ actorId: made.id, ...spot }) })),
		createEmbeddedDocuments: vi.fn(async (_name, items) => {
			made.items.push(...items);
			return items;
		})
	});
}

const user = (id, name, isGM = false) => ({ id, name, isGM });

beforeEach(() => {
	ids = 0;
	hooks = {};
	world = { scenes: collection(), actors: collection(), folders: collection(), messages: collection(), combats: collection() };
	const referee = user("gm", "Referee", true);
	const users = Object.assign([referee, user("u1", "Ana"), user("u2", "Bo")], { activeGM: referee });
	users.size = users.length;
	users.get = (id) => users.find((each) => each.id === id) ?? null;
	const set = (object, path, value) => {
		const keys = path.split(".");
		const last = keys.pop();
		const at = keys.reduce((node, key) => (node[key] ??= {}), object);
		at[last] = value;
	};
	globalThis.foundry = {
		utils: {
			deepClone: (value) => structuredClone(value),
			setProperty: set,
			getDocumentClass: (name) => ({
				create: async (data) => document(world.folders, data),
				deleteDocuments: async (gone) => {
					const kept = { ChatMessage: world.messages, Combat: world.combats, Scene: world.scenes, Actor: world.actors, Folder: world.folders }[name];
					for (const id of gone) kept.splice(kept.findIndex((each) => each.id === id), 1);
				}
			})
		}
	};
	globalThis.game = { user: referee, users, ...world };
	globalThis.CONFIG = { Scene: { documentClass: { create: async (data) => scene(data) } } };
	globalThis.Actor = { implementation: { createDocuments: vi.fn(async (list) => list.map(actor)) } };
	globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OBSERVER: 2, OWNER: 3 }, TOKEN_DISPOSITIONS: { FRIENDLY: 1, HOSTILE: -1 } };
	globalThis.Hooks = { on: vi.fn((name, fn) => { hooks[name] = fn; return 1; }), off: vi.fn() };
	globalThis.ui = { notifications: { info: vi.fn(), error: vi.fn(), warn: vi.fn() } };
	globalThis.canvas = { scene: null };
	createRealmScene.mockImplementation(async ({ name, more }) => scene({ name, ...more, flags: { [SYSTEM_ID]: { realm: { version: 1 }, ...more?.flags?.[SYSTEM_ID] } } }));
});

afterEach(() => {
	for (const key of ["foundry", "game", "CONFIG", "Actor", "CONST", "Hooks", "ui", "canvas"]) delete globalThis[key];
	vi.clearAllMocks();
});

describe("setting out the practice ground", () => {
	it("is a Referee's to do", async () => {
		game.user = game.users.get("u1");
		expect(await ground.setOutGround()).toBe(false);
		expect(ground.hasGround()).toBe(false);
	});

	it("makes a Realm with the Company at its Seat, a yard, and a Knight and a foe for everybody", async () => {
		expect(await ground.setOutGround()).toBe(true);
		expect(ground.hasGround()).toBe(true);

		const realm = ground.practiceScene("realm");
		expect(createRealmScene).toHaveBeenCalledWith(expect.objectContaining({ seed: ground.PRACTICE_SEED, companyLeftOff: true }));
		// Rolled with nothing asked, kept in the nav bar, and seen by every player without being sent there.
		expect(realm.navigation).toBe(true);
		expect(realm.ownership).toEqual({ default: 2 });
		// The Realm's own flag is kept beside the practice mark.
		expect(realm.flags[SYSTEM_ID].realm).toEqual({ version: 1 });
		expect(setCompanyHex).toHaveBeenCalledWith(realm, { col: 5, row: 6 }, expect.any(Object));

		const yard = ground.practiceScene("yard");
		expect(yard.tokenVision).toBe(false);
		expect(yard.ownership).toEqual({ default: 2 });

		for (const each of game.users) {
			const knight = ground.practiceActor("knight", each.id);
			const foe = ground.practiceActor("foe", each.id);
			expect(knight.type).toBe("knight");
			expect(foe.type).toBe("npc");
			// A player owns both, so they can apply a blow to either without the Referee.
			expect(knight.ownership).toEqual(each.isGM ? {} : { [each.id]: 3 });
			expect(foe.ownership).toEqual(knight.ownership);
			// Linked, so what's done to a Token is done to the sheet.
			expect(knight.prototypeToken.actorLink).toBe(true);
			expect(foe.items[0] ?? foe.items).toBeDefined();
		}
		// Everybody's made, and stood in the yard, at once.
		expect(Actor.implementation.createDocuments).toHaveBeenCalledOnce();
		expect(yard.createEmbeddedDocuments).toHaveBeenCalledOnce();
		// Each pair in a lane of its own, the Knight on the left.
		const lanes = new Set(yard.tokens.map((token) => token.y));
		expect(lanes.size).toBe(3);
		expect(yard.tokens).toHaveLength(6);
		for (const y of lanes) {
			const [left, right] = yard.tokens.filter((token) => token.y === y).sort((a, b) => a.x - b.x);
			expect(practiceOf(world.actors.get(left.actorId)).role).toBe("knight");
			expect(practiceOf(world.actors.get(right.actorId)).role).toBe("foe");
			expect(practiceOf(world.actors.get(left.actorId)).of).toBe(practiceOf(world.actors.get(right.actorId)).of);
		}
		// Everything it made is marked, and so found again.
		expect([...world.scenes, ...world.actors, ...world.folders].every(isPractice)).toBe(true);
	});

	it("leaves a practice Knight an empty page, with no system data to stop it being one", async () => {
		await ground.setOutGround();
		const knight = ground.practiceActor("knight", "u1");
		expect(knight.system).toBeUndefined();
		expect(knight.items).toEqual([]);
	});

	it("tells everybody, with a button that opens the Tutorial, and marks the cards posted meanwhile", async () => {
		await ground.setOutGround();
		const [, template, context, options] = postCard.mock.calls.at(-1);
		expect(template).toBe("note");
		expect(context.action.data).toBe("tutorial-open");
		expect(options).toEqual({ mode: "public" });
		// The hook that marked them is taken off again.
		expect(Hooks.on).toHaveBeenCalledWith("preCreateChatMessage", expect.any(Function));
		expect(Hooks.off).toHaveBeenCalledWith("preCreateChatMessage", 1);
		const message = { updateSource: vi.fn() };
		hooks.preCreateChatMessage(message, {}, {}, "gm");
		expect(message.updateSource).toHaveBeenCalledWith({ flags: practiceFlags("card") });
		hooks.preCreateChatMessage(message, {}, {}, "u1");
		expect(message.updateSource).toHaveBeenCalledTimes(1);
	});

	it("is set out once", async () => {
		await ground.setOutGround();
		await ground.setOutGround();
		expect(createRealmScene).toHaveBeenCalledTimes(1);
		expect(world.scenes).toHaveLength(3);
	});

	it("says so, and stops, if the Realm can't be made", async () => {
		createRealmScene.mockResolvedValueOnce(null);
		expect(await ground.setOutGround()).toBe(false);
		expect(ui.notifications.error).toHaveBeenCalled();
		expect(Hooks.off).toHaveBeenCalled();
	});
});

describe("somebody's practice Knight", () => {
	beforeEach(() => ground.setOutGround());

	it("is made for a player who comes later, in a lane of their own, and only once", async () => {
		const late = user("u3", "Cy");
		game.users.push(late);
		expect(await ground.makeKit(late)).toBe(true);
		const knight = ground.practiceActor("knight", "u3");
		const yard = ground.practiceScene("yard");
		expect(yard.tokens).toHaveLength(8);
		expect(new Set(yard.tokens.map((token) => token.y)).size).toBe(4);
		await ground.makeKit(late);
		expect(ground.practiceActor("knight", "u3")).toBe(knight);
		expect(yard.tokens).toHaveLength(8);
	});

	it("is made once though two calls ask at once, and leaves one Knight had blank twice over", async () => {
		const late = user("u3", "Cy");
		game.users.push(late);
		const theirs = (role) => world.actors.filter((each) => practiceOf(each)?.role === role && practiceOf(each)?.of === "u3");
		await Promise.all([ground.makeKit(late), ground.makeKit(late)]);
		expect([theirs("knight").length, theirs("foe").length]).toEqual([1, 1]);
		await Promise.all([ground.blankKnightAgain(late), ground.blankKnightAgain(late), ground.makeKit(late)]);
		expect([theirs("knight").length, theirs("foe").length]).toEqual([1, 1]);
		expect(ground.practiceScene("yard").tokens).toHaveLength(8);
	});

	it("knows whose a practice actor is from where the learner sits", () => {
		game.user = game.users.get("u1");
		expect(ground.practiceRole(ground.practiceActor("knight", "u1"))).toBe("knight");
		expect(ground.practiceRole(ground.practiceActor("foe", "u1"))).toBe("foe");
		// Another learner's Knight ticks nothing of theirs.
		expect(ground.practiceRole(ground.practiceActor("knight", "u2"))).toBeNull();
		expect(ground.practiceRole({ flags: {} })).toBeNull();
		expect(ground.practiceRole(null)).toBeNull();
	});

	it("is made ready with a Knight of the system's own, by whoever owns it", async () => {
		const knight = ground.practiceActor("knight", "u1");
		knight.flags[SYSTEM_ID][UNCHOSEN_FLAG] = true;
		expect(ground.isBlankKnight(knight)).toBe(true);
		expect(await ground.readyKnight(knight)).toBe(true);
		const [changes] = knight.update.mock.calls.at(-1);
		expect(changes[`flags.${SYSTEM_ID}.${UNCHOSEN_FLAG}`]).toBe(false);
		expect(changes["system.virtues.vig.value"]).toBe(12);
		expect(changes["system.guard.max"]).toBe(5);
		expect(changes["system.knightType"]).toBeTypeOf("string");
		// An Ability and a Passion to read, and the kit every Knight carries, the dagger among it.
		const types = knight.items.map((item) => item.type);
		expect(types).toEqual(expect.arrayContaining(["weapon", "ability", "passion", "gear"]));
		// Made already, they aren't made over.
		expect(await ground.readyKnight(knight)).toBe(false);
	});

	it("is not made ready for a Knight of the campaign's, nor by somebody who doesn't own it", async () => {
		const campaign = actor({ type: "knight", flags: { [SYSTEM_ID]: { [UNCHOSEN_FLAG]: true } } });
		expect(await ground.readyKnight(campaign)).toBe(false);
		const knight = ground.practiceActor("knight", "u1");
		knight.flags[SYSTEM_ID][UNCHOSEN_FLAG] = true;
		knight.isOwner = false;
		expect(await ground.readyKnight(knight)).toBe(false);
		expect(await ground.readyKnight(null)).toBe(false);
	});

	it("is had blank again in the lane its foe stands in", async () => {
		const yard = ground.practiceScene("yard");
		const old = ground.practiceActor("knight", "u1");
		const spot = yard.tokens.find((token) => token.actorId === old.id);
		const where = { x: spot.x, y: spot.y };
		const fresh = await ground.blankKnightAgain(game.users.get("u1"));
		expect(fresh).not.toBe(old);
		expect(world.actors).not.toContain(old);
		const token = yard.tokens.find((kept) => kept.actorId === fresh.id);
		expect({ x: token.x, y: token.y }).toEqual(where);
		expect(yard.tokens).toHaveLength(6);
	});

	it("is had blank again where its learner had moved the old one, made there and not moved after", async () => {
		const yard = ground.practiceScene("yard");
		const old = ground.practiceActor("knight", "u1");
		Object.assign(yard.tokens.find((token) => token.actorId === old.id), { x: 1200, y: 700 });
		const fresh = await ground.blankKnightAgain(game.users.get("u1"));
		const token = yard.tokens.find((kept) => kept.actorId === fresh.id);
		expect({ x: token.x, y: token.y }).toEqual({ x: 1200, y: 700 });
		expect(token.update).not.toHaveBeenCalled();
	});

	it("has a foe whose Token was taken off the yard stood in their lane again, not a new one", async () => {
		const yard = ground.practiceScene("yard");
		const find = () => yard.tokens.find((token) => token.actorId === ground.practiceActor("foe", "u1").id);
		const { id, x, y } = find();
		await yard.deleteEmbeddedDocuments("Token", [id]);
		await ground.makeKit(game.users.get("u1"));
		expect({ x: find().x, y: find().y }).toEqual({ x, y });
	});

	it("is asked of the active Referee by a player, who is told when there is none", async () => {
		game.user = game.users.get("u1");
		expect(await ground.askForKit("blank")).toBe(true);
		expect(askActiveGM).toHaveBeenCalledWith(expect.stringContaining("practiceKit"), { what: "blank" }, expect.any(String));
		game.users.activeGM = null;
		expect(await ground.askForKit()).toBe(false);
		expect(warn).toHaveBeenCalledWith("tutorial.ground.needsReferee", undefined);
	});

	it("is said to have come to nothing where the Referee's client couldn't make it", async () => {
		game.user = game.users.get("u1");
		askActiveGM.mockResolvedValueOnce(false);
		expect(await ground.askForKit()).toBe(false);
		expect(warn).toHaveBeenCalledWith("tutorial.ground.notGiven", undefined);
	});

	it("is made by the Referee's client for the player who asked, whoever the data names", async () => {
		const asker = game.users.get("u2");
		const old = ground.practiceActor("knight", "u2");
		expect(await ground.onKitQuery({ what: "blank", user: "u1" }, { user: asker })).toBe(true);
		expect(ground.practiceActor("knight", "u2")).not.toBe(old);
		// Nobody known asked: nothing is made.
		expect(await ground.onKitQuery({ what: "kit" }, {})).toBe(false);
	});
});

describe("a Referee's practice field", () => {
	const at = (token) => ({ x: token.x, y: token.y });
	const tokenOf = (role, userId = "gm") => {
		const id = ground.practiceActor(role, userId)?.id;
		return ground.practiceScene("field").tokens.find((token) => token.actorId === id) ?? null;
	};

	beforeEach(() => ground.setOutGround());

	it("has the Referee's Knight, two Warbands, a gate and a siege engine on it, and nobody else's", () => {
		const field = ground.practiceScene("field");
		expect(ground.hasField()).toBe(true);
		// The lesson is the Referee's: no player is shown the field.
		expect(field.ownership).toBeUndefined();
		expect(field.tokens).toHaveLength(FIELD_ROLES.length + 1);
		expect(tokenOf("knight")).not.toBeNull();
		for (const role of ["warband", "rival"]) {
			const { type, system, items } = ground.practiceActor(role);
			expect([type, system.scale]).toEqual(["npc", "warband"]);
			expect(items).toHaveLength(1);
		}
		const gate = ground.practiceActor("gate");
		expect([gate.type, gate.system.kind, gate.system.virtues]).toEqual(["structure", "structure", undefined]);
		const engine = ground.practiceActor("engine");
		expect([engine.type, engine.system.kind, engine.items[0].system.blast]).toEqual(["structure", "siege", true]);
		for (const role of FIELD_ROLES) expect(ground.practiceActor(role, "u1"), role).toBeNull();
		game.user = game.users.get("u1");
		expect(ground.hasField()).toBe(false);
	});

	it("stands them all on the map, none on another, with a stretch for each Referee", async () => {
		const second = user("gm2", "Second", true);
		game.users.push(second);
		await ground.makeKit(second);
		const field = ground.practiceScene("field");
		const boxes = field.tokens.map((token) => {
			const { width = 1, height = 1 } = world.actors.get(token.actorId).prototypeToken;
			return { ...at(token), right: token.x + width * 100, bottom: token.y + height * 100 };
		});
		expect(boxes).toHaveLength(10);
		for (const [index, box] of boxes.entries()) {
			expect(box.right).toBeLessThanOrEqual(field.width);
			expect(box.bottom).toBeLessThanOrEqual(field.height);
			for (const other of boxes.slice(index + 1)) {
				expect(box.right <= other.x || other.right <= box.x || box.bottom <= other.y || other.bottom <= box.y).toBe(true);
			}
		}
	});

	it("is added to a ground set out before there was one, leaving the rest as it is", async () => {
		const field = ground.practiceScene("field");
		for (const role of FIELD_ROLES) world.actors.splice(world.actors.indexOf(ground.practiceActor(role)), 1);
		world.scenes.splice(world.scenes.indexOf(field), 1);
		expect(ground.hasField()).toBe(false);
		const kept = [...world.actors];
		expect(await ground.askForKit("kit")).toBe(true);
		expect(ground.hasField()).toBe(true);
		expect(ground.practiceScene("field").tokens).toHaveLength(5);
		expect(world.actors.slice(0, kept.length)).toEqual(kept);
		expect(ground.practiceScene("yard").tokens).toHaveLength(6);
	});

	it("is had fresh where everything stood, with the Knight left as they are", async () => {
		const old = Object.fromEntries(FIELD_ROLES.map((role) => [role, { actor: ground.practiceActor(role), at: at(tokenOf(role)) }]));
		const knight = ground.practiceActor("knight");
		expect(await ground.freshField()).toBe(true);
		for (const role of FIELD_ROLES) {
			expect(world.actors, role).not.toContain(old[role].actor);
			expect(at(tokenOf(role)), role).toEqual(old[role].at);
		}
		expect(ground.practiceActor("knight")).toBe(knight);
		expect(ground.practiceScene("field").tokens).toHaveLength(5);
		game.user = game.users.get("u1");
		expect(await ground.freshField()).toBe(false);
	});

	it("has a blank Knight where the old one stood, and no Token of the old one", async () => {
		const where = at(tokenOf("knight"));
		const fresh = await ground.blankKnightAgain(game.users.get("gm"));
		expect(ground.practiceActor("knight")).toBe(fresh);
		expect(at(tokenOf("knight"))).toEqual(where);
		expect(ground.practiceScene("field").tokens).toHaveLength(5);
	});

	it("goes when the ground is put away", async () => {
		await ground.putAwayGround();
		expect(ground.practiceScene("field")).toBeNull();
		expect([...world.actors]).toEqual([]);
	});
});

describe("the ready-made Knight's Property", () => {
	it("is read from its words as a sword, mail and a shield to fight with", async () => {
		const { readFileSync } = await import("node:fs");
		const { propertyItems } = await import("../../module/rules/property.js");
		const said = JSON.parse(readFileSync(new URL("../../languages/en.json", import.meta.url), "utf8")).bastionland.tutorial.knight.property;
		const { items, companions } = propertyItems(Object.values(said));
		expect(companions).toEqual([]);
		const weapons = items.filter((item) => item.type === "weapon");
		const armour = items.filter((item) => item.type === "armour");
		expect(weapons.map((item) => item.system.damage)).toEqual(["d8"]);
		// The shield is armour that can strike, as a Knight's Property has one.
		expect(armour.map((item) => [item.system.kind, item.system.armour, item.system.damage])).toEqual([["coat", 1, ""], ["shield", 1, "d4"]]);
		expect(items.some((item) => item.type === "gear")).toBe(true);
	});
});

describe("putting the practice ground away", () => {
	it("deletes all it made and the cards played on it, and nothing of the campaign's", async () => {
		const campaign = actor({ type: "knight", name: "Dame Real" });
		const realScene = scene({ name: "The Realm" });
		await ground.setOutGround();
		const yard = ground.practiceScene("yard");
		const realm = ground.practiceScene("realm");
		document(world.messages, { flags: practiceFlags("card") });
		const kept = document(world.messages, { flags: {} });
		world.combats.push({ id: "c1", scene: yard });
		const fight = { id: "c2", scene: realScene };
		world.combats.push(fight);

		expect(await ground.putAwayGround()).toBe(true);
		expect([...world.actors]).toEqual([campaign]);
		expect([...world.scenes]).toEqual([realScene]);
		expect([...world.folders]).toEqual([]);
		expect([...world.messages]).toEqual([kept]);
		expect([...world.combats]).toEqual([fight]);
		expect(deleteHexJournals).toHaveBeenCalledWith(expect.arrayContaining([yard.id, realm.id]));
		expect(ground.hasGround()).toBe(false);
	});

	it("is a Referee's to do", async () => {
		await ground.setOutGround();
		game.user = game.users.get("u1");
		expect(await ground.putAwayGround()).toBe(false);
		expect(ground.hasGround()).toBe(true);
	});
});

describe("whoever is made for a practice Knight", () => {
	/** Made as a steed or Squire is: in their Knight's folder, past the hook every client keeps. */
	const make = (data, userId = "gm") => {
		const made = actor({ type: "npc", ...data });
		made.uuid = `Actor.${made.id}`;
		made.documentName = "Actor";
		made._source = { folder: data.folder ?? null };
		made.updateSource = vi.fn((changes) => Object.assign((made.flags[SYSTEM_ID] ??= {}), changes.flags[SYSTEM_ID]));
		hooks.preCreateActor(made, data, {}, userId);
		return made;
	};
	let folder;
	let knight;
	let party;
	let campaign;

	beforeEach(async () => {
		await ground.setOutGround();
		ground.registerPracticeGround(vi.fn());
		globalThis.fromUuidSync = (uuid) => world.actors.find((each) => each.uuid === uuid) ?? null;
		folder = world.folders.find((each) => each.type === "Actor").id;
		knight = ground.practiceActor("knight", "u1");
		const pony = make({ name: "Pony", folder });
		const squire = make({ name: "Ned", folder, system: { isSquire: true, steed: pony.uuid } });
		const hound = make({ name: "Hound", folder, flags: { [SYSTEM_ID]: { companionOf: squire.id } } });
		const steed = make({ name: "Bayard", folder });
		const follower = make({ name: "Guide", folder, flags: { [SYSTEM_ID]: { companionOf: knight.id } } });
		party = [pony, squire, hound, steed, follower];
		knight.system = { squire: squire.uuid, steed: steed.uuid };
		// The campaign's own, taken on as a follower for the lesson.
		campaign = make({ name: "Old Tam", flags: { [SYSTEM_ID]: { companionOf: knight.id } } });
	});

	afterEach(() => {
		delete globalThis.fromUuidSync;
	});

	it("is marked as the practice ground's by whoever's browser makes them, and nobody made elsewhere is", () => {
		expect(party.map((each) => practiceOf(each)?.role)).toEqual(Array(5).fill("companion"));
		// What they were made with is kept beside the mark.
		expect(party[2].flags[SYSTEM_ID].companionOf).toBe(party[1].id);
		expect(isPractice(campaign)).toBe(false);
		expect(isPractice(make({ name: "Another", folder }, "u1"))).toBe(false);
	});

	it("goes when the ground is put away, and one of the campaign's who followed them stays", async () => {
		expect(await ground.putAwayGround()).toBe(true);
		expect([...world.actors]).toEqual([campaign]);
	});

	it("goes with a Knight had blank again, with their Tokens, and nobody else's does", async () => {
		const theirs = make({ name: "Bo's steed", folder });
		const yard = ground.practiceScene("yard");
		document(yard.tokens, { actorId: party[3].id, x: 0, y: 0 });
		await ground.blankKnightAgain(game.users.get("u1"));
		for (const each of party) expect(world.actors).not.toContain(each);
		expect(world.actors).toContain(theirs);
		expect(world.actors).toContain(campaign);
		expect(yard.tokens).toHaveLength(6);
	});
});

describe("a card of the practice ground", () => {
	beforeEach(() => ground.setOutGround());

	it("is one a practice actor speaks, one about a practice Scene, or one posted from the ground", () => {
		const knight = ground.practiceActor("knight", "u1");
		const realm = ground.practiceScene("realm");
		expect(ground.isPracticeCard({ speaker: { actor: knight.id } })).toBe(true);
		expect(ground.isPracticeCard({ speaker: {}, flags: { [SYSTEM_ID]: { arrival: realm.id } } })).toBe(true);
		expect(ground.isPracticeCard({ speaker: {}, flags: { [SYSTEM_ID]: { askReferee: { scene: realm.id } } } })).toBe(true);
		expect(ground.isPracticeCard({ speaker: {}, content: "<section class=\"bastionland-card\">" })).toBe(false);
		canvas.scene = realm;
		expect(ground.isPracticeCard({ speaker: {}, content: "<section class=\"bastionland-card\">" })).toBe(true);
		// What a player types there is their own.
		expect(ground.isPracticeCard({ speaker: {}, content: "hello" })).toBe(false);
	});

	it("is marked as it's posted, on the client that posts it, while the ground is out", () => {
		ground.registerPracticeGround(vi.fn());
		expect(registerQuery).toHaveBeenCalledWith(expect.stringContaining("practiceKit"), ground.onKitQuery);
		expect(registerCardButtons).toHaveBeenCalledTimes(2);
		const knight = ground.practiceActor("knight", "gm");
		const message = { speaker: { actor: knight.id }, flags: {}, updateSource: vi.fn() };
		hooks.preCreateChatMessage(message, {}, {}, "u1");
		expect(message.updateSource).not.toHaveBeenCalled();
		hooks.preCreateChatMessage(message, {}, {}, "gm");
		expect(message.updateSource).toHaveBeenCalledWith({ flags: practiceFlags("card") });
	});

	it("isn't set out from a card left behind once the world has no Tutorial, which says so instead", async () => {
		const openTutorial = vi.fn();
		registerCardButtons.mockClear();
		ground.registerPracticeGround(openTutorial);
		const { handler } = registerCardButtons.mock.calls.map(([button]) => button).find((button) => button.gmOnly);
		await ground.putAwayGround();
		game.settings = { get: () => false };
		await handler();
		expect(openTutorial).toHaveBeenCalledTimes(1);
		expect(ground.practiceScene("yard")).toBeNull();
		game.settings = { get: () => true };
		await handler();
		expect(openTutorial).toHaveBeenCalledTimes(1);
		expect(ground.practiceScene("yard")).not.toBeNull();
	});

	it("asks the Referee for the ground with a whisper carrying the button, when there is a Referee", async () => {
		await ground.askForGround();
		const [, , context, options] = postCard.mock.calls.at(-1);
		expect(context.action.data).toBe("tutorial-ground");
		expect(options).toEqual({ mode: "gm" });
		game.users.activeGM = null;
		expect(await ground.askForGround()).toBeNull();
		expect(warn).toHaveBeenCalledWith("tutorial.ground.needsReferee");
	});

	it("gives a player who signs in later their Knight, from the active Referee's client", async () => {
		ground.registerPracticeGround(vi.fn());
		game.users.activeGM.isSelf = true;
		game.settings = { get: () => true };
		const late = user("u9", "Di");
		hooks.userConnected(late, true);
		await vi.waitFor(() => expect(ground.practiceActor("knight", "u9")).not.toBeNull());
		const made = world.actors.length;
		hooks.userConnected(late, false);
		hooks.userConnected(late, true);
		await Promise.resolve();
		expect(world.actors).toHaveLength(made);
	});

	it("gives nobody who signs in a Knight on a ground left out in a world without the Tutorial", async () => {
		ground.registerPracticeGround(vi.fn());
		game.users.activeGM.isSelf = true;
		game.settings = { get: () => false };
		const made = world.actors.length;
		hooks.userConnected(user("u10", "Eli"), true);
		await new Promise((resolve) => { setTimeout(resolve); });
		expect(world.actors).toHaveLength(made);
		expect(ground.practiceActor("knight", "u10")).toBeNull();
	});
});
