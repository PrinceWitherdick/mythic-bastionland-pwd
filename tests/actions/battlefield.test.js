import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BATTLEFIELD_FLAG, BATTLEFIELD_FOLDER_FLAG, PAGE } from "../../module/rules/battlefield.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** What the window was opened with, and what it answers. */
let asked;
let answer;

vi.mock("../../module/apps/ui.js", () => ({
	inputDialog: vi.fn(async (options) => {
		asked = options;
		return typeof answer === "function" ? answer(options.context) : answer;
	}),
	confirmDelete: vi.fn(async () => true),
	viewport: () => ({ width: 1920, height: 1080 }),
	wireSearchBox: vi.fn()
}));
vi.mock("../../module/chat/cards.js", () => ({
	// A name or a count given is told after the key.
	t: (key, data) => (data?.name ? `${key}:${data.name}` : data?.total ? `${key}:${data.ticked}/${data.total}` : key),
	warn: vi.fn()
}));
vi.mock("../../module/book-art/goods-folders.js", () => ({ GOODS_PACKS: { actors: { name: "beasts" } } }));
vi.mock("../../module/book-art/npc-pack.js", () => ({ NPC_PACK: { name: "npcs" } }));
vi.mock("../../module/actions/knights.js", () => ({
	livingCompany: () => globalThis.game.actors.filter((actor) => actor.company && !actor.system?.slain),
	// One of the Company, a player's own, or whoever follows one of the living Company.
	fightsWithCompany: (actor) => {
		const leader = globalThis.game.actors.find(({ id }) => id === actor.getFlag?.(SYSTEM_ID, "companionOf"));
		return Boolean(actor.company || actor.ally || (leader?.company && !leader.system.slain));
	}
}));
vi.mock("../../module/actions/muster.js", async (original) => ({ ...(await original()), addCreateButton: vi.fn() }));
vi.mock("../../module/actions/myth-cast.js", () => ({ castFolder: vi.fn(async (key) => ({ id: `folder-${key}` })), castKey: (_scene, myth) => myth.roll }));
// The book as imported, and the Realm on show with its Myths, where a test has either.
let book;
let realmShown;
vi.mock("../../module/book-art/art-index.js", () => ({
	loadArtIndex: vi.fn(async () => book),
	findByRoll: (list, roll) => list?.find((entry) => entry.roll === roll) ?? null,
	mythLookup: (index, myth) => ({ name: index?.myths?.find((entry) => entry.roll === myth.roll)?.name ?? `Myth ${myth.number}` })
}));
vi.mock("../../module/actions/realm.js", () => ({ realmShown: () => realmShown, getRealm: (scene) => (scene?.myths ? { realm: { myths: scene.myths } } : null) }));
// Played alone, a Myth not yet met is given back unnamed.
vi.mock("../../module/actions/solo.js", () => ({
	realmKnown: (realm, scene) => (realm && scene.solo ? { ...realm, myths: realm.myths.map((myth) => (myth.omen ? myth : { number: myth.number, unknown: true })) } : realm)
}));
vi.mock("../../module/actions/belonging.js", () => ({
	COMPANION_FLAG: "companionOf",
	livingSteedOf: ({ system }) => globalThis.game.actors.find((actor) => actor.uuid === system?.steed && !actor.system.slain) ?? null
}));

const { confirmDelete, wireSearchBox } = await import("../../module/apps/ui.js");
const { warn } = await import("../../module/chat/cards.js");
const { addCreateButton } = await import("../../module/actions/muster.js");
const { castFolder } = await import("../../module/actions/myth-cast.js");
const { newBattlefield, plainInk, putAwayBattlefield, registerBattlefield, rememberWhence, wireFoeLists } = await import("../../module/actions/battlefield.js");

/** An actor as far as a Battlefield looks at one. Its Token is one grid space unless told otherwise. */
function actor(id, more = {}) {
	const { size = 1, ...rest } = more;
	return {
		id,
		uuid: `Actor.${id}`,
		name: id,
		type: "npc",
		system: {},
		prototypeToken: { name: id },
		getFlag: () => undefined,
		getTokenDocument: vi.fn(async () => ({ width: size, height: size, toObject: () => ({ name: id, actorId: id, actorLink: true }) })),
		...rest
	};
}

const knight = (id, more = {}) => actor(id, { type: "knight", company: true, ...more });

/** A Scene that knows it is a Battlefield once it's made as one. */
function sceneFrom(data) {
	const scene = {
		id: "field",
		...data,
		active: false,
		isView: false,
		tokens: [],
		getFlag: (scope, key) => scene.flags?.[scope]?.[key],
		createEmbeddedDocuments: vi.fn(async (_type, tokens) => {
			// In no order of Foundry's promising: the last made comes first.
			const made = tokens.map((token, index) => ({ hidden: false, ...token, id: `tok${index}` })).reverse();
			scene.tokens.push(...made);
			return made;
		}),
		activate: vi.fn(async () => { scene.active = true; }),
		view: vi.fn(async () => {}),
		delete: vi.fn(async () => {})
	};
	return scene;
}

let ids = 0;
let scene;
let combat;
let realm;

/** Every row of one of the window's lists, or of a fold: those standing open in it, then those under its folds, however deep. */
const listed = ({ rows, folds = [] }) => [...rows, ...folds.flatMap(listed)];

/** A fold as it is drawn: its heading with the names under it, and the folds under it where it has any. */
const foldDrawn = ({ name, rows, folds }) => [name, rows.map((row) => row.name), ...(folds.length ? [folds.map(foldDrawn)] : [])];

/** A list as it is drawn: its legend, the names standing open in it, and each of its folds. */
const drawn = ({ legend, rows, folds }) => [legend, rows.map(({ name }) => name), folds.map(foldDrawn)];

/** An actor's flags as `getFlag` reads them. */
const flagged = (flags) => ({ getFlag: (scope, key) => (scope === SYSTEM_ID ? flags[key] : undefined) });

/** The NPCs compendium holding these, each `[id, name, the Myth's roll, its folder]`, a folder to a Myth as Import PDF files them. */
function npcPack(entries, folders = {}) {
	return {
		collection: "world.npcs",
		title: "NPCs",
		folders: new Map(Object.entries(folders).map(([id, name]) => [id, { name, ancestors: [{ name: "One" }, { name: "Myths" }] }])),
		getUuid: (id) => `Compendium.world.npcs.Actor.${id}`,
		getIndex: vi.fn(async () => entries.map(([_id, name, myth, folder = null]) => ({ _id, name, type: "npc", folder, ...(myth ? { flags: { [SYSTEM_ID]: { cast: { myth, from: name } } } } : {}) })))
	};
}

/** Tick the whole Company, and whoever of the foes or of the Company's followers is named, with how many of each. */
const tick = (foes = {}, more = {}) => (context) => {
	const data = { name: context.name, steeds: true, go: true, ...more };
	for (const { id } of context.company) data[`who-${id}`] = true;
	for (const { name, index } of [...context.sections.flatMap(listed), ...context.company.filter(({ follower }) => follower)]) {
		if (!(name in foes)) continue;
		data[`foe-${index}`] = true;
		data[`count-${index}`] = foes[name];
	}
	return data;
};

beforeEach(() => {
	vi.clearAllMocks();
	asked = null;
	answer = null;
	book = null;
	realmShown = null;
	scene = null;
	combat = { createEmbeddedDocuments: vi.fn(async () => []) };
	realm = { id: "realm", name: "The Realm", active: true, getFlag: () => undefined, activate: vi.fn(async () => {}), view: vi.fn(async () => {}) };
	const actors = [];
	actors.fromCompendium = (source) => ({ ...source.data, _stats: { compendiumSource: source.uuid } });
	const folders = [];
	const scenes = { active: realm, get: (id) => (id === "realm" ? realm : null) };
	globalThis.game = { user: { id: "gm", isGM: true }, actors, folders, scenes, packs: { get: () => null }, combats: [] };
	globalThis.ui = { notifications: { info: vi.fn() } };
	globalThis.CONFIG = {
		Scene: { documentClass: { create: vi.fn(async (data) => (scene = sceneFrom(data))) } },
		Combat: { documentClass: { create: vi.fn(async () => combat) } }
	};
	globalThis.foundry = {
		utils: {
			randomID: () => `foe${++ids}`,
			getDocumentClass: () => ({
				create: vi.fn(async (data) => {
					const made = { id: "bf-folder", ...data, getFlag: (scope, key) => data.flags?.[scope]?.[key] };
					folders.push(made);
					return made;
				})
			}),
			getProperty: (object, path) => path.split(".").reduce((node, part) => node?.[part], object),
			setProperty: (object, path, value) => {
				const parts = path.split(".");
				const last = parts.pop();
				parts.reduce((node, part) => (node[part] ??= {}), object)[last] = value;
			}
		}
	};
	// In no order of Foundry's promising, each under the id it was given.
	globalThis.Actor = { implementation: { createDocuments: vi.fn(async (list, { keepId } = {}) => {
		const made = list.map(({ _id, ...data }) => actor(data.name, { ...data, ...(keepId ? { id: _id } : {}) }));
		game.actors.push(...made);
		return made.toReversed();
	}) } };
});

afterEach(() => {
	for (const key of ["game", "ui", "CONFIG", "foundry", "Actor", "Hooks"]) delete globalThis[key];
});

describe("the window that asks who fights", () => {
	it("lists NPC Knights and their steeds among the NPCs, not each under their own folder", async () => {
		const flagged = (name, key, folder = null) => ({ id: name, name, folder, getFlag: (_scope, asked) => (asked === key ? "k1" : undefined) });
		const npcs = flagged("NPCs", "npcFolder");
		const own = flagged("Maud", "knight", npcs);
		game.actors.push(actor("Maud", { type: "npcKnight", folder: own }), actor("Modest steed", { folder: own }), actor("Seer", { folder: npcs }));
		await newBattlefield();
		expect(asked.context.sections.map(drawn)).toEqual([["battlefield.world", [], [["NPCs", ["Maud", "Modest steed", "Seer"]]]]]);
	});

	it("lists the Company ticked, Squires under their Knight, and everybody else of the world to be fought", async () => {
		const alys = knight("Alys");
		const wat = knight("Wat", { system: { isSquire: true, serves: "Actor.Alys" } });
		const charger = actor("Charger");
		alys.system.steed = "Actor.Charger";
		game.actors.push(wat, alys, charger, actor("Wolf", { folder: { name: "Beasts" } }), actor("Rival", { type: "npcKnight" }), actor("Gate", { type: "structure" }),
			actor("Court", { type: "domain" }), actor("Dead", { system: { slain: true } }), knight("Fallen", { system: { slain: true } }),
			knight("Blank", { company: false, getFlag: (_scope, key) => key === "unchosen" }),
			actor("Dummy", { flags: { [SYSTEM_ID]: { practice: { role: "foe", of: "gm" } } }, getFlag: (scope, key) => (key === "practice" ? { role: "foe", of: "gm" } : undefined) }));
		await newBattlefield();
		expect(asked.template).toBe("battlefield");
		expect(asked.context.name).toBe("battlefield.name");
		expect(asked.context.company).toEqual([{ id: "Alys", name: "Alys", step: 0 }, { id: "Wat", name: "Wat", step: 1 }]);
		// Not the Company, their steeds, the Slain, a Domain, a blank Knight's page, nor anybody of the practice ground.
		// Each under the folder they are filed in, whoever is in none last, and nobody ticked.
		expect(asked.context.sections.map(drawn)).toEqual([["battlefield.world", [], [["Beasts", ["Wolf"]], ["battlefield.unfiled", ["Gate", "Rival"]]]]]);
		expect(asked.context.sections.flatMap(listed).some(({ checked }) => checked)).toBe(false);
		// Found by the folder's name as by their own, which is no longer written under each.
		const [wolf] = asked.context.sections[0].folds[0].rows;
		expect(wolf.search).toContain("beasts");
		expect(wolf.detail).toBeUndefined();
		// Closed without an answer, nothing is made.
		expect(CONFIG.Scene.documentClass.create).not.toHaveBeenCalled();
	});

	it("is as wide as two columns with a Company to stand on the left, and as one without", async () => {
		game.actors.push(actor("Wolf"));
		await newBattlefield();
		const alone = asked.position.width;
		game.actors.push(knight("Alys"));
		await newBattlefield();
		expect([alone, asked.position.width]).toEqual([480, 760]);
	});

	it("lists a Myth's Cast under its Myth, whoever of it is in the world with whoever is still in the compendium, and nobody twice", async () => {
		game.actors.push(actor("Wyvern", { _stats: { compendiumSource: "Compendium.world.npcs.Actor.w1" }, ...flagged({ cast: { myth: "11", from: "Wyvern" } }) }), actor("Wolf"));
		const npcs = npcPack([["w1", "Wyvern", "11", "f2"], ["w2", "Wyvern Cultist", "11", "f2"], ["s1", "Seer of the Well", null, "f3"]], { f2: "The Wyvern", f3: "Seers of One" });
		npcs.getIndex.mockResolvedValueOnce([...(await npcs.getIndex()), { _id: "t1", name: "A Table", type: "domain", folder: null }]);
		game.packs.get = (id) => (id === "world.npcs" ? npcs : null);
		await newBattlefield();
		expect(npcs.getIndex).toHaveBeenCalledWith({ fields: ["folder", `flags.${SYSTEM_ID}.cast`] });
		// The Myth goes by its folder's name where the book's isn't to hand. Anybody else of a compendium is under the
		// first folder they are filed in there, and whoever of the world is in none comes last.
		expect(asked.context.sections.map(drawn)).toEqual([
			["battlefield.myths", [], [["The Wyvern", ["Wyvern", "Wyvern Cultist"]]]],
			["battlefield.others", [], [["Myths", ["Seer of the Well"]], ["battlefield.unfiled", ["Wolf"]]]]
		]);
		// No row says where it is filed: its fold does, and it is found by that.
		const [wyvern, cultist] = asked.context.sections[0].folds[0].rows;
		expect([wyvern.detail, cultist.detail]).toEqual([undefined, undefined]);
		expect(cultist.search).toBe("wyvern cultist the wyvern");
		expect(asked.context.sections[0].folds[0].count).toBe(2);
	});

	it("puts the Myths of the Realm on show first, as the Realm numbers them, then any other with somebody made, and every other under one fold", async () => {
		book = { myths: [{ roll: "11", name: "The Wyvern" }, { roll: "12", name: "The Ogre" }, { roll: "13", name: "The Plague" }, { roll: "14", name: "The Child" }, { roll: "15", name: "The Giant" }] };
		realmShown = { id: "realm", myths: [{ number: 1, roll: "13", omen: 0 }, { number: 2, roll: "11", omen: 2 }] };
		// Made from a Myth of another Realm, and one filed in a Cast's folder by hand with no mark of their own.
		const ogres = { id: "f-ogre", name: "Ogres", ...flagged({ cast: "12" }) };
		game.actors.push(actor("Ogre", flagged({ cast: { myth: "12", from: "Ogre" } })), actor("Ogre\u2019s Cook", { folder: ogres }),
			// Taken out of a Cast, they are nobody's, whatever folder they are left in.
			actor("Deserter", { folder: ogres, ...flagged({ cast: { myth: null, from: null } }) }));
		game.packs.get = (id) => (id === "world.npcs" ? npcPack([["c1", "Cultist", "11"], ["r1", "Rat", "13"], ["k1", "Child", "14"], ["g1", "Giant", "15"], ["q1", "Guard", "city"]]) : null);
		await newBattlefield();
		expect(asked.context.sections.map(drawn)).toEqual([
			["battlefield.myths", [], [
				["The Plague", ["Rat"]],
				["The Wyvern", ["Cultist"]],
				["The Ogre", ["Ogre", "Ogre\u2019s Cook"]],
				["battlefield.otherMyths", [], [["cityQuest.title", ["Guard"]], ["The Child", ["Child"]], ["The Giant", ["Giant"]]]]
			]],
			["battlefield.others", [], [["Ogres", ["Deserter"]]]]
		]);
		// Every fold shut, and the one over the others says how many it holds in all.
		expect(asked.context.sections[0].folds.map(({ open, count }) => [Boolean(open), count])).toEqual([[false, 1], [false, 1], [false, 2], [false, 3]]);
		// Ticked under a fold in a fold, they are brought in all the same.
		expect(asked.context.sections.flatMap(listed).map(({ index }) => index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);

		// Played alone, a Myth not yet met is not told apart from the book's others.
		realmShown.solo = true;
		await newBattlefield();
		expect(asked.context.sections[0].folds.map(({ name }) => name)).toEqual(["The Wyvern", "The Ogre", "battlefield.otherMyths"]);
		expect(asked.context.sections[0].folds[2].folds.map(({ name }) => name)).toEqual(["cityQuest.title", "The Child", "The Giant", "The Plague"]);
	});

	it("lists whoever follows one of the Company under them, to be ticked, and not among the foes", async () => {
		const alys = knight("Alys");
		const wat = knight("Wat", { system: { isSquire: true, serves: "Actor.Alys" } });
		game.actors.push(alys, wat, actor("Hound", flagged({ companionOf: "Alys" })), actor("Mule", flagged({ companionOf: "Wat" })),
			// A player's own, following nobody, and one who follows a Knight not of the Company.
			actor("Hireling", { ally: true }), actor("Cur", flagged({ companionOf: "Rival" })), actor("Wolf"));
		answer = tick({ Wolf: 1 });
		await newBattlefield();
		expect(asked.context.company.map(({ name, step, follower }) => [name, step, Boolean(follower)])).toEqual([
			["Alys", 0, false], ["Hound", 1, true], ["Wat", 1, false], ["Mule", 2, true], ["Hireling", 0, true]
		]);
		expect(asked.context.sections.flatMap(listed).map(({ name }) => name)).toEqual(["Cur", "Wolf"]);
		// Numbered on from the foes, and left behind unless ticked.
		expect(asked.context.company.filter(({ follower }) => follower).map(({ index }) => index)).toEqual([2, 3, 4]);
		expect(scene.tokens.map(({ name }) => name).sort()).toEqual(["Alys", "Wat", "Wolf"]);

		// Ticked, they stand with the Company, several of one if asked for, though no player owns them.
		answer = (context) => ({ ...tick({ Wolf: 1 })(context), "foe-2": true, "count-2": 2 });
		await newBattlefield();
		const at = Object.fromEntries(scene.tokens.map(({ name, x }) => [name, x]));
		expect(Object.keys(at).sort()).toEqual(["Alys", "Hound 1", "Hound 2", "Wat", "Wolf"]);
		expect(at["Hound 1"]).toBeLessThan(PAGE.width / 2);
		expect(at.Wolf).toBeGreaterThan(PAGE.width / 2);
	});

	it("gathers everybody else under the folders of the Actors list, in the sidebar's order, a compendium's with the world's of the same name", async () => {
		const rogues = { id: "f-rogues", name: "Rogues", ancestors: [] };
		const bandits = { id: "f-bandits", name: "Bandits", ancestors: [rogues] };
		const beasts = { id: "f-beasts", name: "Beasts", ancestors: [] };
		// As the sidebar stands: Rogues with Bandits in it, then Beasts, whatever their letters.
		game.actors.tree = { children: [{ folder: rogues, children: [{ folder: bandits, children: [] }] }, { folder: beasts, children: [] }] };
		game.actors.push(actor("Wolf", { folder: beasts }), actor("Cutpurse", { folder: rogues }), actor("Robber", { folder: bandits }), actor("Bear", { folder: beasts }), actor("Gate", { type: "structure" }));
		await newBattlefield();
		// A folder goes by its own name, without those it is filed in.
		expect(asked.context.sections.map(drawn)).toEqual([["battlefield.world", [], [
			["Rogues", ["Cutpurse"]],
			["Bandits", ["Robber"]],
			["Beasts", ["Bear", "Wolf"]],
			["battlefield.unfiled", ["Gate"]]
		]]]);
		// Numbered as drawn, so the form's ticks find their rows.
		expect(asked.context.sections.flatMap(listed).map(({ index }) => index)).toEqual([0, 1, 2, 3, 4]);

		// A compendium's Beasts join the world's folder of that name; a kind the world has no folder for comes after.
		game.packs.get = (id) => (id === "world.beasts" ? {
			collection: "world.beasts",
			title: "Beasts & Hirelings",
			folders: new Map([["b", { name: "Beasts", ancestors: [] }], ["h", { name: "Hirelings", ancestors: [] }]]),
			getUuid: (uuid) => `Compendium.world.beasts.Actor.${uuid}`,
			getIndex: async () => [{ _id: "x1", name: "Boar", type: "npc", folder: "b" }, { _id: "x2", name: "Porter", type: "npc", folder: "h" }, { _id: "x3", name: "Stray", type: "npc", folder: null }]
		} : null);
		await newBattlefield();
		expect(asked.context.sections.map(drawn)).toEqual([["battlefield.world", [], [
			["Rogues", ["Cutpurse"]],
			["Bandits", ["Robber"]],
			["Beasts", ["Bear", "Boar", "Wolf"]],
			["Beasts & Hirelings", ["Stray"]],
			["Hirelings", ["Porter"]],
			["battlefield.unfiled", ["Gate"]]
		]]]);
	});

	it("knows whoever is in the world though the compendium was filled again or the Toolkit made them, and lists the Slain's entry anew", async () => {
		book = { myths: [{ roll: "11", name: "The Wyvern" }, { roll: "12", name: "The Ogre" }, { roll: "13", name: "The Plague" }] };
		const cast = (myth, from) => ({ [SYSTEM_ID]: { cast: { myth, from } } });
		const flagged = (id, flags, more = {}) => actor(id, { getFlag: (scope, key) => flags[scope]?.[key], ...more });
		game.actors.push(
			// Made by the Toolkit, renamed since, and with no compendium behind them.
			flagged("Old Tom", cast("11", "Cultist")),
			// Brought in before the compendium's ids changed.
			actor("Boar", { _stats: { compendiumSource: "Compendium.world.npcs.Actor.before" } }),
			flagged("Ogre", cast("12", "Ogre"), { system: { slain: true } })
		);
		const npcs = {
			collection: "world.npcs",
			title: "NPCs",
			folders: new Map(),
			getUuid: (id) => `Compendium.world.npcs.Actor.${id}`,
			getIndex: async () => [
				{ _id: "c1", name: "Cultist", type: "npc", folder: null, flags: cast("11", "Cultist") },
				// Another Cast's of the same name is somebody else.
				{ _id: "c2", name: "Cultist", type: "npc", folder: null, flags: cast("13", "Cultist") },
				{ _id: "b1", name: "Boar", type: "npc", folder: null },
				{ _id: "o1", name: "Ogre", type: "npc", folder: null, flags: cast("12", "Ogre") }
			]
		};
		game.packs.get = (id) => (id === "world.npcs" ? npcs : null);
		await newBattlefield();
		expect(asked.context.sections.map((section) => [section.legend, listed(section).map(({ name, id }) => id ?? name)])).toEqual([
			["battlefield.myths", ["Old Tom", "o1", "c2"]],
			["battlefield.others", ["Boar"]]
		]);
		// The Wyvern, with one of its Cast made, stands apart from the Myths nobody has been made of.
		expect(asked.context.sections[0].folds.map(foldDrawn)).toEqual([["The Wyvern", ["Old Tom"]], ["battlefield.otherMyths", [], [["The Ogre", ["Ogre"]], ["The Plague", ["Cultist"]]]]]);
	});

	it("still lists the kind of beast a Knight rides, a follower is or the practice ground holds, and brings in another to face", async () => {
		const from = (id) => ({ _stats: { compendiumSource: `Compendium.world.beasts.Actor.${id}` } });
		const practice = (_scope, key) => (key === "practice" ? { role: "foe", of: "gm" } : undefined);
		game.actors.push(
			knight("Alys", { system: { steed: "Actor.Griffin" } }),
			actor("Griffin", from("g1")),
			actor("Hound", { ally: true, ...from("h1") }),
			actor("Boar", { flags: { [SYSTEM_ID]: { practice: { role: "foe", of: "gm" } } }, getFlag: practice, ...from("b1") })
		);
		const sources = { g1: "Griffin", h1: "Hound", b1: "Boar" };
		const beasts = {
			collection: "world.beasts",
			title: "Beasts",
			folders: new Map(),
			getUuid: (id) => `Compendium.world.beasts.Actor.${id}`,
			getIndex: async () => Object.entries(sources).map(([_id, name]) => ({ _id, name, type: "npc", folder: null })),
			getDocument: async (id) => ({ uuid: `Compendium.world.beasts.Actor.${id}`, data: { id: "Another", name: sources[id], type: "npc" }, getFlag: () => undefined })
		};
		game.packs.get = (id) => (id === "world.beasts" ? beasts : null);
		answer = tick({ Griffin: 1 }, { steeds: false });
		await newBattlefield();
		// The follower is the Company's to tick, and no foe; another of each kind can still be brought to face them.
		expect(asked.context.company.map(({ name }) => name)).toEqual(["Alys", "Hound"]);
		expect(asked.context.sections.map(drawn)).toEqual([["battlefield.world", [], [["Beasts", ["Boar", "Griffin", "Hound"]]]]]);
		// Another of its kind is made: the Knight's own steed isn't stood among the foes.
		expect(Actor.implementation.createDocuments).toHaveBeenCalledOnce();
		expect(game.actors.at(-1).name).toBe("Griffin");
		expect(scene.tokens.find(({ x }) => x > PAGE.width / 2)).toBeDefined();
	});

	it("opened from a Cast, lists that Cast first and open, with whoever of it the world has ticked, and takes the Myth's name", async () => {
		const wyvern = actor("Wyvern");
		game.actors.push(wyvern, actor("Wolf"));
		const npcs = {
			collection: "world.npcs",
			title: "NPCs",
			folders: new Map(),
			getUuid: (id) => `Compendium.world.npcs.Actor.${id}`,
			getIndex: async () => [
				{ _id: "c1", name: "Cultist", type: "npc", folder: null, flags: { [SYSTEM_ID]: { cast: { myth: "11", from: "Cultist" } } } },
				{ _id: "o1", name: "Ogre", type: "npc", folder: null, flags: { [SYSTEM_ID]: { cast: { myth: "12", from: "Ogre" } } } }
			]
		};
		game.packs.get = (id) => (id === "world.npcs" ? npcs : null);
		await newBattlefield({ name: "The Wyvern", cast: { key: "11", name: "The Wyvern", actors: [wyvern] } });
		expect(asked.context.name).toBe("The Wyvern");
		// The Cast asked for is the first fold, the one that stands open; whoever of it the world has is its, though
		// only the Toolkit knew them for it.
		expect(asked.context.sections.map((section) => [section.legend, listed(section).map(({ name, checked }) => [name, Boolean(checked)])])).toEqual([
			["battlefield.myths", [["Cultist", false], ["Wyvern", true], ["Ogre", false]]],
			["battlefield.others", [["Wolf", false]]]
		]);
		expect(asked.context.sections[0].folds.map(({ name, open }) => [name, Boolean(open)])).toEqual([["The Wyvern", true], ["battlefield.otherMyths", false]]);
	});

	it("wants somebody ticked", async () => {
		game.actors.push(knight("Alys"), actor("Wolf"));
		answer = { name: "The Ford", go: true };
		expect(await newBattlefield()).toBeNull();
		expect(warn).toHaveBeenCalledWith("battlefield.nobody");
		expect(CONFIG.Scene.documentClass.create).not.toHaveBeenCalled();
	});

	it("is the Referee's alone", async () => {
		game.user.isGM = false;
		expect(await newBattlefield()).toBeNull();
		expect(asked).toBeNull();
	});
});

describe("setting a Battlefield out", () => {
	it("makes the page, the Company down its left and their foes down its right, and a Combat with all of them", async () => {
		game.actors.push(knight("Alys"), knight("Bors"), actor("Wolf"));
		answer = tick({ Wolf: 1 }, { name: "The Ford" });
		const made = await newBattlefield();
		expect(made).toBe(scene);
		expect(scene).toMatchObject({
			name: "The Ford",
			folder: "bf-folder",
			grid: { type: 0, size: PAGE.grid },
			width: PAGE.width,
			flags: { [SYSTEM_ID]: { [BATTLEFIELD_FLAG]: { from: "realm", unready: false } } }
		});
		// Kept in a folder of their own, made the first time and found by its mark after.
		expect(game.folders).toHaveLength(1);
		expect(game.folders[0]).toMatchObject({ name: "battlefield.folder", type: "Scene", flags: { [SYSTEM_ID]: { [BATTLEFIELD_FOLDER_FLAG]: true } } });

		const at = Object.fromEntries(scene.tokens.map(({ name, x, y }) => [name, { x, y }]));
		expect(Object.keys(at).sort()).toEqual(["Alys", "Bors", "Wolf"]);
		// Each Token's corner, half a space up and left of where its middle stands.
		expect(at.Alys.x).toBe(PAGE.companyFront - PAGE.grid / 2);
		expect(at.Bors.x).toBe(at.Alys.x);
		expect(at.Bors.y - at.Alys.y).toBe(PAGE.step);
		expect(at.Wolf.x).toBe(PAGE.foeFront - PAGE.grid / 2);
		// Made in the Scene, as a Token dragged onto it is.
		expect(game.actors[0].getTokenDocument).toHaveBeenCalledWith({}, { parent: scene });

		expect(CONFIG.Combat.documentClass.create).toHaveBeenCalledWith({ scene: "field", active: true });
		const joined = combat.createEmbeddedDocuments.mock.calls[0][1];
		expect(joined.map(({ actorId }) => actorId).sort()).toEqual(["Alys", "Bors", "Wolf"]);
		// Each Combatant is its own Token's, in whatever order the Tokens came back.
		for (const { tokenId, actorId, sceneId } of joined) {
			expect(scene.tokens.find(({ id }) => id === tokenId).actorId).toBe(actorId);
			expect(sceneId).toBe("field");
		}
		expect(scene.activate).toHaveBeenCalledOnce();

		// A second Battlefield goes in the same folder.
		await newBattlefield();
		expect(game.folders).toHaveLength(1);
	});

	it("stands only whoever of the Company stayed ticked", async () => {
		game.actors.push(knight("Alys"), knight("Bors"), actor("Wolf"));
		answer = (context) => ({ ...tick({ Wolf: 1 })(context), "who-Bors": false });
		await newBattlefield();
		expect(scene.tokens.map(({ name }) => name).sort()).toEqual(["Alys", "Wolf"]);
	});

	it("brings several of one foe as Tokens of their own, numbered", async () => {
		game.actors.push(knight("Alys"), actor("Wolf"));
		answer = tick({ Wolf: 3 });
		await newBattlefield();
		const wolves = scene.tokens.filter(({ actorId }) => actorId === "Wolf");
		expect(wolves.map(({ name }) => name).sort()).toEqual(["Wolf 1", "Wolf 2", "Wolf 3"]);
		expect(wolves.every(({ actorLink }) => actorLink === false)).toBe(true);
		expect(new Set(wolves.map(({ y }) => y)).size).toBe(3);
		// Joined as they were set out, though Foundry hands the Tokens back in another order.
		const nameOf = (tokenId) => scene.tokens.find(({ id }) => id === tokenId).name;
		expect(combat.createEmbeddedDocuments.mock.calls[0][1].map(({ tokenId }) => nameOf(tokenId))).toEqual(["Alys", "Wolf 1", "Wolf 2", "Wolf 3"]);
		// One alone keeps the Token it has: its name, and its link if it has one.
		expect(scene.tokens.find(({ actorId }) => actorId === "Alys")).toMatchObject({ name: "Alys", actorLink: true });
		expect(combat.createEmbeddedDocuments.mock.calls[0][1]).toHaveLength(4);
	});

	it("hides the foes to start where that is ticked, in the tracker too, and never the Company", async () => {
		game.actors.push(knight("Alys"), actor("Wolf"));
		answer = tick({ Wolf: 2 }, { hidden: true });
		await newBattlefield();
		expect(scene.tokens.filter(({ hidden }) => hidden).map(({ actorId }) => actorId)).toEqual(["Wolf", "Wolf"]);
		const joined = combat.createEmbeddedDocuments.mock.calls[0][1];
		expect(joined.filter(({ hidden }) => hidden).map(({ actorId }) => actorId)).toEqual(["Wolf", "Wolf"]);
		expect(joined.find(({ actorId }) => actorId === "Alys").hidden).toBe(false);
	});

	it("stands each rider's steed behind them, out of the turn order, unless told not to", async () => {
		const alys = knight("Alys", { system: { steed: "Actor.Charger" } });
		game.actors.push(alys, actor("Charger"), actor("Nag", { system: { slain: true } }), knight("Bors", { system: { steed: "Actor.Nag" } }), actor("Wolf"));
		answer = tick({ Wolf: 1 });
		await newBattlefield();
		const at = Object.fromEntries(scene.tokens.map(({ name, x, y }) => [name, { x, y }]));
		// A steed that lives stands a step behind; one that is Slain stays off the page.
		expect(Object.keys(at).sort()).toEqual(["Alys", "Bors", "Charger", "Wolf"]);
		expect(at.Charger).toEqual({ x: at.Alys.x - PAGE.step, y: at.Alys.y });
		expect(combat.createEmbeddedDocuments.mock.calls[0][1].map(({ actorId }) => actorId).sort()).toEqual(["Alys", "Bors", "Wolf"]);

		answer = tick({ Wolf: 1 }, { steeds: false });
		await newBattlefield();
		expect(scene.tokens.map(({ name }) => name).sort()).toEqual(["Alys", "Bors", "Wolf"]);
	});

	it("stands a Squire on the row under their Knight, and alone if their Knight stays behind", async () => {
		game.actors.push(knight("Alys"), knight("Wat", { system: { isSquire: true, serves: "Actor.Alys" } }));
		answer = tick();
		await newBattlefield();
		let at = Object.fromEntries(scene.tokens.map(({ name, x, y }) => [name, { x, y }]));
		expect(at.Wat).toEqual({ x: at.Alys.x - PAGE.step, y: at.Alys.y + PAGE.step });

		answer = (context) => ({ ...tick()(context), "who-Alys": false });
		await newBattlefield();
		at = Object.fromEntries(scene.tokens.map(({ name, x, y }) => [name, { x, y }]));
		expect(at).toEqual({ Wat: { x: PAGE.companyFront - PAGE.grid / 2, y: (PAGE.top + PAGE.bottom) / 2 - PAGE.grid / 2 } });
	});

	it("stands anybody ticked who is on the Company's side with the Company", async () => {
		game.actors.push(knight("Alys"), actor("Hound", { ally: true }), actor("Wolf"));
		answer = tick({ Hound: 1, Wolf: 1 });
		await newBattlefield();
		const at = Object.fromEntries(scene.tokens.map(({ name, x }) => [name, x]));
		expect(at.Hound).toBe(at.Alys);
		expect(at.Wolf).toBeGreaterThan(at.Hound);
	});

	it("brings several of one on the Company's side too, numbered, and never hidden", async () => {
		game.actors.push(knight("Alys"), actor("Hound", { ally: true }), actor("Wolf"));
		answer = tick({ Hound: 3, Wolf: 1 }, { hidden: true });
		await newBattlefield();
		const hounds = scene.tokens.filter(({ actorId }) => actorId === "Hound");
		expect(hounds.map(({ name }) => name).sort()).toEqual(["Hound 1", "Hound 2", "Hound 3"]);
		expect(hounds.every(({ actorLink, hidden }) => actorLink === false && !hidden)).toBe(true);
		expect(new Set(hounds.map(({ y }) => y)).size).toBe(3);
		expect(hounds.every(({ x }) => x < PAGE.width / 2)).toBe(true);
		expect(combat.createEmbeddedDocuments.mock.calls[0][1]).toHaveLength(5);
	});

	it("brings one of a compendium into the world to fight, filed with its Cast, and whoever was brought in before as they are", async () => {
		const source = {
			uuid: "Compendium.world.npcs.Actor.c1",
			data: { name: "Cultist", type: "npc" },
			getFlag: (_scope, key) => (key === "cast" ? { myth: "11", from: "Cultist" } : undefined)
		};
		const npcs = {
			collection: "world.npcs",
			title: "NPCs",
			folders: new Map([["f1", { name: "The Wyvern", ancestors: [] }]]),
			getUuid: (id) => `Compendium.world.npcs.Actor.${id}`,
			getIndex: async () => [{ _id: "c1", name: "Cultist", type: "npc", folder: "f1" }],
			getDocument: vi.fn(async () => source)
		};
		game.packs.get = (id) => (id === "world.npcs" || id === "world.world.npcs" ? npcs : null);
		game.actors.push(knight("Alys"));
		answer = tick({ Cultist: 2 });
		await newBattlefield();
		expect(npcs.getDocument).toHaveBeenCalledWith("c1");
		expect(castFolder).toHaveBeenCalledWith("11", "The Wyvern");
		expect(Actor.implementation.createDocuments).toHaveBeenCalledWith([{ _id: expect.any(String), name: "Cultist", type: "npc", folder: "folder-11", _stats: { compendiumSource: "Compendium.world.npcs.Actor.c1" } }], { keepId: true });
		expect(scene.tokens.filter(({ actorId }) => actorId === "Cultist").map(({ name }) => name).sort()).toEqual(["Cultist 1", "Cultist 2"]);

		// Next time they are the world's, listed once, and nobody is made twice.
		await newBattlefield();
		expect(asked.context.sections.map((section) => [section.legend, listed(section).map(({ name }) => name)])).toEqual([["battlefield.world", ["Cultist"]]]);
		expect(Actor.implementation.createDocuments).toHaveBeenCalledOnce();
	});

	it("set out ahead, waits in the Scenes list: nobody is taken there, and the fight in hand elsewhere stays the one in hand", async () => {
		game.actors.push(knight("Alys"), actor("Wolf"));
		answer = tick({ Wolf: 1 }, { go: false, unready: true });
		await newBattlefield();
		expect(scene.activate).not.toHaveBeenCalled();
		expect(CONFIG.Combat.documentClass.create).toHaveBeenCalledWith({ scene: "field", active: false });
		expect(ui.notifications.info).toHaveBeenCalledWith(`battlefield.waiting:${scene.name}`);
		expect(scene.flags[SYSTEM_ID][BATTLEFIELD_FLAG].unready).toBe(true);
	});

	it("made from one Battlefield, a second goes back to wherever the first would", async () => {
		game.actors.push(knight("Alys"));
		game.scenes.active = { id: "other-field", getFlag: (_scope, key) => (key === BATTLEFIELD_FLAG ? { from: "realm", unready: false } : undefined) };
		answer = tick();
		await newBattlefield();
		expect(scene.flags[SYSTEM_ID][BATTLEFIELD_FLAG].from).toBe("realm");
	});

	it("made with no Scene active, has nowhere to go back to", async () => {
		game.actors.push(knight("Alys"));
		game.scenes.active = null;
		answer = tick();
		await newBattlefield();
		expect(scene.flags[SYSTEM_ID][BATTLEFIELD_FLAG].from).toBeNull();
	});
});

describe("putting a Battlefield away", () => {
	const field = (more = {}) => sceneFrom({ name: "The Ford", flags: { [SYSTEM_ID]: { [BATTLEFIELD_FLAG]: { from: "realm", unready: false } } }, ...more });

	it("asks first, takes everybody back to the Scene they came from, and deletes the page", async () => {
		const page = field();
		page.active = true;
		expect(await putAwayBattlefield(page)).toBe(true);
		expect(confirmDelete).toHaveBeenCalledOnce();
		expect(confirmDelete.mock.calls[0][0].message).toEqual(["battlefield.putAway.ask:The Ford", "battlefield.putAway.back:The Realm"]);
		expect(realm.activate).toHaveBeenCalledOnce();
		expect(page.delete).toHaveBeenCalledOnce();
		// Back first: the page is gone only once everybody has somewhere to be.
		expect(realm.activate.mock.invocationCallOrder[0]).toBeLessThan(page.delete.mock.invocationCallOrder[0]);
	});

	it("leaves everything as it is on a no", async () => {
		confirmDelete.mockResolvedValueOnce(false);
		const page = field();
		page.active = true;
		expect(await putAwayBattlefield(page)).toBe(false);
		expect(realm.activate).not.toHaveBeenCalled();
		expect(page.delete).not.toHaveBeenCalled();
	});

	it("moves nobody from a page the players were never taken to, only the Referee looking at it", async () => {
		const page = field();
		page.isView = true;
		await putAwayBattlefield(page);
		expect(confirmDelete.mock.calls[0][0].message).toEqual(["battlefield.putAway.ask:The Ford"]);
		expect(realm.activate).not.toHaveBeenCalled();
		expect(realm.view).toHaveBeenCalledOnce();
		expect(page.delete).toHaveBeenCalledOnce();
	});

	it("is never asked of any other Scene, nor by a player", async () => {
		expect(await putAwayBattlefield(sceneFrom({ name: "A Map" }))).toBe(false);
		game.user.isGM = false;
		expect(await putAwayBattlefield(field())).toBe(false);
		expect(confirmDelete).not.toHaveBeenCalled();
	});

	it("names nobody's markup as its own", async () => {
		await putAwayBattlefield(field({ name: "<b>Ford</b>" }));
		expect(confirmDelete.mock.calls[0][0].message[0]).toBe("battlefield.putAway.ask:&lt;b&gt;Ford&lt;/b&gt;");
	});
});

describe("a Battlefield's hooks", () => {
	const hooks = {};
	beforeEach(() => {
		for (const key of Object.keys(hooks)) delete hooks[key];
		globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
		registerBattlefield();
	});
	const field = (more = {}) => sceneFrom({ name: "The Ford", flags: { [SYSTEM_ID]: { [BATTLEFIELD_FLAG]: { from: null, unready: false } } }, ...more });

	it("adds its button beside the Combat tracker's Create Combat, which opens the window", async () => {
		hooks.renderCombatTracker({}, "tracker");
		expect(addCreateButton).toHaveBeenCalledWith("tracker", expect.objectContaining({ icon: "fa-solid fa-scroll", label: "battlefield.button" }));
		await addCreateButton.mock.calls[0][1].onClick();
		expect(asked.template).toBe("battlefield");
	});

	it("offers to put the page away once its fight is ended, to the Referee who ended it", async () => {
		const page = field();
		hooks.deleteCombat({ scene: page }, {}, "someone-else");
		hooks.deleteCombat({ scene: sceneFrom({ name: "A Map" }) }, {}, "gm");
		hooks.deleteCombat({ scene: null }, {}, "gm");
		expect(confirmDelete).not.toHaveBeenCalled();
		hooks.deleteCombat({ scene: page }, {}, "gm");
		await vi.waitFor(() => expect(page.delete).toHaveBeenCalledOnce());
	});

	it("remembers the Scene everybody is leaving as it is activated", () => {
		const changes = { active: true };
		hooks.preUpdateScene(field(), changes);
		expect(changes.flags[SYSTEM_ID][BATTLEFIELD_FLAG].from).toBe("realm");
		// Not for any other change, nor any other Scene.
		for (const [target, change] of [[field(), { name: "x" }], [sceneFrom({ name: "A Map" }), { active: true }]]) {
			rememberWhence(target, change);
			expect(change.flags).toBeUndefined();
		}
		game.scenes.active = field({ id: "other" });
		const again = { active: true };
		rememberWhence(field(), again);
		expect(again.flags).toBeUndefined();
		// From another Battlefield, it is wherever that one would go back to.
		game.scenes.active = field({ id: "other", flags: { [SYSTEM_ID]: { [BATTLEFIELD_FLAG]: { from: "realm", unready: false } } } });
		const onward = { active: true };
		rememberWhence(field(), onward);
		expect(onward.flags[SYSTEM_ID][BATTLEFIELD_FLAG].from).toBe("realm");
	});

	it("makes a fight set out ahead the one in hand once everybody is taken there", () => {
		const page = field();
		const waiting = { scene: { id: "field" }, active: false, activate: vi.fn(async () => {}) };
		const elsewhere = { scene: { id: "realm" }, active: false, activate: vi.fn(async () => {}) };
		game.combats.push(elsewhere, waiting);
		hooks.updateScene(page, { active: true }, {}, "someone-else");
		hooks.updateScene(page, { name: "x" }, {}, "gm");
		expect(waiting.activate).not.toHaveBeenCalled();
		hooks.updateScene(page, { active: true }, {}, "gm");
		expect(waiting.activate).toHaveBeenCalledOnce();
		expect(elsewhere.activate).not.toHaveBeenCalled();
	});

	it("takes the stroke and the shadow off the words on a Battlefield, and no other Drawing's", () => {
		const drawing = (marked) => ({
			text: { style: { dropShadow: true, strokeThickness: 3 } },
			document: { getFlag: (scope, key) => (marked && scope === SYSTEM_ID && key === BATTLEFIELD_FLAG ? true : undefined) }
		});
		const title = drawing(true);
		hooks.refreshDrawing(title);
		expect(title.text.style).toEqual({ dropShadow: false, strokeThickness: 0 });
		const other = drawing(false);
		plainInk(other);
		expect(other.text.style).toEqual({ dropShadow: true, strokeThickness: 3 });
		// A Drawing with no words has nothing to change.
		expect(() => plainInk({ text: null, document: title.document })).not.toThrow();
	});
});

describe("the window's search", () => {
	/** The real one, which the rest of these tests do without. */
	let shared;
	beforeEach(async () => {
		shared = await vi.importActual("../../module/apps/ui.js");
		vi.mocked(wireSearchBox).mockImplementation(shared.wireSearchBox);
	});

	/** A row of the lists, as far as the search looks at one. */
	const row = (search, checked) => ({ hidden: false, dataset: { search }, querySelector: () => ({ checked }) });

	/** A fold of the lists with rows under it: shut or open, and its heading's count. */
	function folded(rows, open = false) {
		const count = { dataset: { foldCount: String(rows.length) }, textContent: String(rows.length) };
		const classes = new Set();
		return {
			tagName: "DETAILS",
			open,
			dataset: {},
			count,
			classes,
			classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
			querySelector: () => count,
			querySelectorAll: () => rows
		};
	}

	/** The window with one list of rows in it, under folds or not, and what typing in its search and ticking in it do. */
	function searched(rows, folds = []) {
		const section = { hidden: false, querySelector: () => rows.find(({ hidden }) => !hidden) ?? null };
		const none = { hidden: true };
		const heard = { input: [], keydown: [], change: [] };
		const hear = (name, fn) => heard[name].push(fn);
		const box = { value: "", addEventListener: hear };
		const lists = {
			addEventListener: hear,
			querySelectorAll: (selector) => (selector === "[data-search]" ? rows : selector === "[data-fold]" ? folds : [section, ...folds]),
			querySelector: () => none
		};
		wireFoeLists({ querySelector: (selector) => (selector.includes("search") ? box : lists) });
		return {
			section,
			none,
			type: (words) => { box.value = words; for (const fn of heard.input) fn(); },
			// A tick made in a fold, or in a list that has none.
			ticking: (fold) => { for (const fn of heard.change) fn({ target: { closest: () => fold } }); }
		};
	}

	it("never hides whoever is ticked, nor says nobody was found while one of them shows", () => {
		const rows = [row("wolf", true), row("bear", false)];
		const { section, none, type } = searched(rows);
		type("griffin");
		expect(rows.map(({ hidden }) => hidden)).toEqual([false, true]);
		expect(section.hidden).toBe(false);
		expect(none.hidden).toBe(true);
	});

	it("hides everybody it doesn't find where nobody is ticked, and says so", () => {
		const rows = [row("wolf", false), row("bear", false)];
		const { section, none, type } = searched(rows);
		type("griffin");
		expect(rows.every(({ hidden }) => hidden)).toBe(true);
		expect(section.hidden).toBe(true);
		expect(none.hidden).toBe(false);
	});

	it("opens every fold while searching, and puts each back as it was once the box is emptied", () => {
		// What it doesn't find somebody in is hidden whole (filterBySearch), so only the found are seen open.
		const rows = [row("wolf beasts", false), row("bandit rogues", false)];
		const shut = folded([rows[0]]);
		const opened = folded([rows[1]], true);
		const { type } = searched(rows, [shut, opened]);
		type("wolf");
		expect([shut.open, opened.open]).toEqual([true, true]);
		// Typing on doesn't forget how they stood before the search began.
		type("wol");
		type("  ");
		expect([shut.open, opened.open]).toEqual([false, true]);
		expect(shut.dataset.was).toBeUndefined();
		// Emptied with no search before it, nothing is touched.
		opened.open = false;
		type("");
		expect(opened.open).toBe(false);
	});

	it("says on a fold's heading how many in it are ticked, so nobody chosen is lost in one that is shut", () => {
		const wolf = { hidden: false, dataset: { search: "wolf" }, checked: false, querySelector: () => ({ checked: wolf.checked }) };
		const rows = [wolf, row("bear", false), row("boar", false)];
		const fold = folded(rows);
		const { ticking } = searched(rows, [fold]);
		wolf.checked = true;
		ticking(fold);
		expect(fold.count.textContent).toBe("battlefield.chosen:1/3");
		expect(fold.classes.has("is-chosen")).toBe(true);
		wolf.checked = false;
		ticking(fold);
		expect(fold.count.textContent).toBe("3");
		expect(fold.classes.has("is-chosen")).toBe(false);
		// Ticked in a fold that is under another, both say so.
		const over = folded(rows);
		fold.parentElement = { closest: () => over };
		wolf.checked = true;
		ticking(fold);
		expect([fold.count.textContent, over.count.textContent]).toEqual(["battlefield.chosen:1/3", "battlefield.chosen:1/3"]);
		expect(over.classes.has("is-chosen")).toBe(true);
		// A tick in a list with no folds, such as the Cast's, counts nothing.
		expect(() => ticking(null)).not.toThrow();
	});

	it("counts whoever comes ticked as the window opens, as a Cast asked for does", () => {
		const rows = [row("wyvern", true), row("cultist", false)];
		const fold = folded(rows, true);
		searched(rows, [fold]);
		expect(fold.count.textContent).toBe("battlefield.chosen:1/2");
		expect(fold.classes.has("is-chosen")).toBe(true);
	});

	it("does nothing in a window without one", () => {
		expect(() => wireFoeLists(null)).not.toThrow();
		expect(() => wireFoeLists({ querySelector: () => null })).not.toThrow();
	});
});
