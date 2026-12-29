import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { spreads } from "../../module/rules/book-art.js";
import { hexDistance, hexKey } from "../../module/rules/realm-geometry.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * The whole test world played out, with the system's writers swapped for
 * ones that keep what they're given, so each Season's code runs and the story
 * can be checked: the dates things happen on, Glory, Scars, the road.
 */
const world = vi.hoisted(() => ({}));

vi.mock("../../module/actions/calendar.js", () => ({
	getCalendar: () => ({ ...world.calendar }),
	setCalendar: vi.fn(async (calendar) => { world.calendar = { ...calendar }; }),
	calendarLabel: (calendar) => `Age ${calendar.age}, ${calendar.season}, day ${calendar.day}, ${calendar.phase}`
}));

vi.mock("../../module/actions/realm.js", async () => {
	const { generateRealm } = await import("../../module/rules/realm-generator.js");
	const { realmGeometry } = await import("../../module/rules/realm-geometry.js");
	return {
		createRealmScene: vi.fn(async ({ name, seed }) => {
			world.g = realmGeometry();
			world.realm = generateRealm({ seed, geometry: world.g });
			world.scene = new world.Document({ name, flags: {} });
			return world.scene;
		}),
		editRealm: vi.fn(async (scene, edit, operation = {}) => {
			const next = edit(world.realm, world.g);
			if (!next || next === world.realm) return false;
			const before = world.realm;
			world.realm = next;
			// Standing in for the Tile hooks in omens.js, which write a Myth's Omens met on the Timeline.
			const { OMENS_OPTION, timelineOmens } = await import("../../module/actions/timeline-events.js");
			for (const myth of next.myths) {
				const was = before.myths.find((candidate) => candidate.number === myth.number && candidate.d6 === myth.d6 && candidate.d12 === myth.d12);
				if (was && was.omen !== myth.omen) await timelineOmens(scene, myth, { from: was.omen, to: myth.omen, ...operation[OMENS_OPTION] });
			}
			return true;
		}),
		editRealmByHand: vi.fn(async (_scene, edit) => {
			const next = edit(world.realm, world.g);
			if (!next || next === world.realm) return false;
			world.realm = next;
			return true;
		}),
		getRealm: () => ({ realm: world.realm }),
		// Asked as a new Myth's card names its hex.
		isRealmScene: (scene) => Boolean(scene) && scene === world.scene,
		sceneGeometry: () => world.g
	};
});

vi.mock("../../module/actions/company.js", () => ({ setCompanyHex: vi.fn() }));

vi.mock("../../module/actions/city-quest.js", () => ({ rollCityOmen: vi.fn() }));

vi.mock("../../module/actions/council-tasks.js", () => ({
	settleTask: vi.fn(async (domain, id) => {
		delete domain.system.tasks[id];
		return "success";
	})
}));

vi.mock("../../module/actions/knight-tables.js", () => ({
	fillKnightFromBook: vi.fn(async (knight) => {
		if (world.index) knight.system.bookTable = { name: "Table", columns: ["A"], rows: [["1"], ["2"], ["3"], ["4"], ["5"], ["6"]], rolls: [] };
		return Boolean(world.index);
	}),
	rollKnightTable: vi.fn(async (knight) => ({
		card: Promise.resolve({}),
		save: async () => { knight.system.bookTable.rolls = [3]; }
	}))
}));

vi.mock("../../module/actions/landmarks.js", () => ({ echoRuin: vi.fn() }));

vi.mock("../../module/actions/myth-cast.js", () => ({ castKey: (_scene, myth) => `${myth.d6}-${myth.d12}` }));

vi.mock("../../module/actions/referee-rolls.js", () => ({
	rollRefereeTable: vi.fn(async () => ({ d6: 4, result: "worse" })),
	rollSpark: vi.fn(async () => ({ results: [{ roll: 1, entry: "One" }, { roll: 2, entry: "Two" }] }))
}));

vi.mock("../../module/actions/season-events.js", () => ({
	collectionEntry: (collection) => ({ name: collection.key, lines: [] }),
	markCollection: vi.fn(async (_key, season) => ({ key: { spring: "tax", harvest: "tithe", winter: "levy" }[season] })),
	markSeasonEvent: vi.fn(async (key) => ({ key }))
}));

vi.mock("../../module/actions/session-end.js", () => ({ endTheSession: vi.fn(async () => true) }));
// What's left open is kept by its own action: here it only answers with an id for each, in turn.
vi.mock("../../module/actions/threads.js", () => {
	let made = 0;
	return { addThread: vi.fn(async () => `thread${++made}`), keepThreadRoll: vi.fn(async () => true) };
});

vi.mock("../../module/actions/warbands.js", async (importOriginal) => ({ ...(await importOriginal()), wearWarbandDown: vi.fn() }));

vi.mock("../../module/actions/weather.js", () => ({
	drawWeather: vi.fn(),
	setWeather: vi.fn(async (sky) => { world.settings.weather = sky; })
}));

vi.mock("../../module/actions/dominion.js", () => ({
	linkKnightDomain: vi.fn(async (knight, domain) => {
		knight.system.domain = domain.uuid;
		domain.system.ruler ||= knight.name;
	}),
	settleDomains: vi.fn(async () => ({ entries: [], fell: [] })),
	dramaInCourt: vi.fn(async () => "intrigue"),
	resolveCrisis: vi.fn(async (domain, index) => {
		const key = domain.system.crises[index];
		domain.system.crises = domain.system.crises.toSpliced(index, 1);
		return key;
	}),
	worldDomains: () => world.actors.filter((actor) => actor.type === "domain")
}));

vi.mock("../../module/actions/glory.js", () => ({
	adjustGlory: vi.fn(async (actor, amount) => {
		actor.system.glory += amount;
		return [`Glory ${actor.system.glory}`];
	})
}));

vi.mock("../../module/actions/gm-toolkit.js", async (importOriginal) => {
	const original = await importOriginal();
	// Rolled as ever, unless a test says which new Myth comes up.
	return { ...original, openGmToolkit: vi.fn(), theGmToolkit: () => world.toolkit, rollFreeMyth: vi.fn(original.rollFreeMyth) };
});

vi.mock("../../module/actions/hex-lore.js", async () => {
	const { hexKey: key } = await import("../../module/rules/realm-geometry.js");
	return {
		keepTableRoll: vi.fn(),
		rollHexSparkSet: vi.fn(),
		// What's told is what the GM's note says then, as the real one tells it.
		tellPlayersAboutHex: vi.fn(async ({ hex }) => { world.told.push({ hex, note: world.notes[key(hex)], when: { ...world.calendar } }); }),
		writeHexNote: vi.fn(async (_scene, hex, note) => { world.notes[key(hex)] = note; }),
		writeHexSecret: vi.fn(async (_scene, hex, secret) => { (world.secrets[key(hex)] ??= []).push(secret); })
	};
});

vi.mock("../../module/actions/hex-shared.js", async () => {
	const { recordBarrierMet, setPartyNote } = await vi.importActual("../../module/rules/hex-shared.js");
	return {
		keepPartyNote: vi.fn(async (_scene, hex, text, user) => {
			world.shared = setPartyNote(world.shared, hex, { text, by: user.id, byName: user.name, when: { ...world.calendar }, at: Date.now() });
		}),
		recordBarriersMet: vi.fn(async (_scene, met, byName) => {
			for (const { hex, edges } of met) {
				for (const edge of edges) world.shared = recordBarrierMet(world.shared, hex, { edge, byName, when: { ...world.calendar }, at: Date.now() });
			}
		})
	};
});

vi.mock("../../module/actions/sighted.js", () => ({
	writeSightings: vi.fn(async (_scene, { set }) => { Object.assign(world.sighted, set); })
}));

vi.mock("../../module/actions/journey.js", () => ({
	recordHexVisits: vi.fn(async (_scene, hexes) => { world.visits.push(...hexes.map((hex) => ({ hex, when: { ...world.calendar } }))); })
}));

vi.mock("../../module/actions/myth-notes.js", async () => {
	const { mythRoll } = await import("../../module/rules/myth-notes.js");
	return {
		// Kept as the Realm keeps them, so a Myth marked resolved reads as resolved while its Glory is given.
		editMythNote: vi.fn(async (_scene, myth, changes) => {
			const key = String(myth.number);
			const kept = world.mythNotes[key]?.roll === mythRoll(myth) ? world.mythNotes[key] : {};
			world.mythNotes[key] = { ...kept, roll: mythRoll(myth), ...changes };
		}),
		getMythNotes: () => ({ version: 1, myths: world.mythNotes })
	};
});

vi.mock("../../module/actions/npc.js", () => {
	const actorData = (block) => ({ type: "npc", name: block.name, system: { notes: "" }, items: [] });
	return { actorData, castData: actorData };
});

vi.mock("../../module/actions/season-log.js", () => ({ recordMythCompleted: vi.fn(), recordSeasonTurn: vi.fn(), writeSeasonNotes: vi.fn() }));

vi.mock("../../module/actions/sites.js", () => ({ SITE_FLAG: "site", SITE_HEX_FLAG: "siteHex", SITE_SHEET_CLASS: "mythic-bastionland-pwd.SiteSheet", siteHexValue: (scene, { col, row }) => ({ scene: scene.id, hex: `${col},${row}` }) }));

vi.mock("../../module/actions/site-journals.js", () => ({ SITE_JOURNALS_SETTING: "siteJournals", deleteSiteJournals: vi.fn(), keepSiteJournal: vi.fn() }));

// Where a Landmark is seen is read from the players' Travels, which aren't kept here.
vi.mock("../../module/actions/timeline-events.js", async (importOriginal) => ({ ...(await importOriginal()), timelineLandmarkFound: vi.fn(), timelineMythCompleted: vi.fn() }));

// Each thread kept as a list of rows by its id, so the recorders and the story's own rows can be read back.
vi.mock("../../module/actions/timeline-store.js", () => ({
	ensureTimelineJournal: vi.fn(),
	findTimelineJournal: () => world.timelineJournal,
	timelinePages: (journal) => journal?.pages ?? [],
	trackFor: (target) => {
		if (target === "company") return { trackId: "company", kind: "company", name: "The Company" };
		return target?.id ? { trackId: target.id, kind: target.type ?? "realm", name: target.name } : null;
	},
	mutateTrack: vi.fn(async (track, write) => {
		const { applyTrackWrite } = await import("../../module/rules/timeline.js");
		const result = applyTrackWrite(world.timeline[track.trackId]?.entries ?? [], write, () => foundry.utils.randomID());
		world.timeline[track.trackId] = { kind: track.kind, name: track.name, entries: result.entries };
		return result;
	})
}));

vi.mock("../../module/actions/time.js", () => ({
	announcePhase: vi.fn(),
	closeSeason: vi.fn(),
	hardshipFor: vi.fn(async () => []),
	// The Season turn's own work is tested with it; here it gives the Glory a new Age brings.
	passTime: vi.fn(async (company, { newAge }) => ({
		rolls: [],
		entries: company.map(({ actor, pursuit }) => {
			if (newAge) actor.system.glory += 1;
			return { name: actor.name, actorId: actor.id, pursuit, lines: [] };
		})
	})),
	rollAging: vi.fn(async (actor, age) => { actor.system.age = age; })
}));

vi.mock("../../module/book-art/art-index.js", async () => {
	const { rollLabel: label } = await import("../../module/rules/book-art.js");
	const { SYSTEM_ID: id } = await import("../../module/system-id.js");
	const { t } = await import("../../module/chat/cards.js");
	const findByRoll = (list, roll) => list?.find((entry) => entry.roll === roll) ?? null;
	const lookup = (list, { d6, d12 }) => {
		const roll = label(d6, d12);
		const entry = findByRoll(list, roll);
		return { roll, page: 30, entry, name: entry?.name ?? `Unnamed ${roll}` };
	};
	// A Myth the Referee wrote is read from its Journal entry, as actions/own-myths.js reads it.
	const ownLookup = (myth) => {
		const entry = world.journal.find((document) => document.id === myth.own);
		const written = entry?.flags?.[id]?.ownMyth;
		return { roll: null, page: null, entry: written ? { ...written, path: written.img || null } : null, name: entry?.name ?? `Myth ${myth.number}` };
	};
	return {
		findByRoll,
		loadArtIndex: async () => world.index,
		mythEntry: (index, myth) => (myth?.own ? ownLookup(myth) : lookup(index?.myths, myth)),
		// The new Myth a resolved one leaves is rolled as the Season card's button rolls it, through myth-resolve.js.
		mythLookup: (index, myth) => (myth?.own ? ownLookup(myth) : lookup(index?.myths, myth)),
		// A Seer the Referee wrote is read from their Knight's Journal entry, as actions/own-knights.js reads one.
		seerEntry: (index, seer) => {
			if (!seer?.own) return lookup(index?.seers, seer);
			const written = world.journal.find((document) => document.id === seer.own)?.flags?.[id]?.ownKnight?.seer;
			return { roll: null, page: null, entry: written ? { ...written, path: written.img || null } : null, name: written?.name ?? "Gone" };
		},
		withPage: (name, page) => (page ? t("realm.panel.reference", { name, page }) : name),
		pageNote: (page) => (page ? t("realm.key.page", { page }) : null)
	};
});

vi.mock("../../module/chat/cards.js", () => ({
	postCard: vi.fn(async () => ({})),
	statLabels: () => ({ vig: "VIG", cla: "CLA", spi: "SPI", guard: "GD" }),
	t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key)
}));

const { populateTestWorld, BEFORE_FLAG, TEST_FLAG } = await import("../../module/test-world/populate.js");
const { recordMythCompleted, writeSeasonNotes } = await import("../../module/actions/season-log.js");
const { setCompanyHex } = await import("../../module/actions/company.js");
const { editMythNote } = await import("../../module/actions/myth-notes.js");
const { rollFreeMyth } = await import("../../module/actions/gm-toolkit.js");
const { closeSeason, hardshipFor, rollAging } = await import("../../module/actions/time.js");
const { timelineLandmarkFound, timelineMythCompleted } = await import("../../module/actions/timeline-events.js");
const { dramaInCourt, resolveCrisis } = await import("../../module/actions/dominion.js");
const { keepTableRoll, rollHexSparkSet, tellPlayersAboutHex } = await import("../../module/actions/hex-lore.js");
const { markCollection, markSeasonEvent } = await import("../../module/actions/season-events.js");
const { settleTask } = await import("../../module/actions/council-tasks.js");
const { wearWarbandDown } = await import("../../module/actions/warbands.js");
const { endTheSession } = await import("../../module/actions/session-end.js");
const { addThread, keepThreadRoll } = await import("../../module/actions/threads.js");
const { rollCityOmen } = await import("../../module/actions/city-quest.js");
const { echoRuin } = await import("../../module/actions/landmarks.js");
const { rollKnightTable } = await import("../../module/actions/knight-tables.js");

/** Set a value at a dotted path, making objects on the way. */
function setPath(target, path, value) {
	const keys = path.split(".");
	let node = target;
	for (const key of keys.slice(0, -1)) node = node[key] ??= {};
	const last = keys.at(-1);
	if (last.startsWith("-=")) delete node[last.slice(2)];
	else if (value instanceof (globalThis.foundry?.data.operators.ForcedDeletion ?? class {})) delete node[last];
	else node[last] = value;
}

/** @returns {object} Dotted keys made nested. */
function expandObject(flat) {
	const nested = {};
	for (const [path, value] of Object.entries(flat)) setPath(nested, path, value);
	return nested;
}

/** Rolls a formula such as "1d12 + 6" with Math.random. */
class FakeRoll {
	constructor(formula) {
		this.formula = formula;
	}

	async evaluate() {
		this.total = this.formula.split("+").reduce((sum, term) => {
			const dice = /(\d*)d(\d+)/.exec(term);
			if (!dice) return sum + Number(term.trim());
			let rolled = 0;
			for (let die = 0; die < (Number(dice[1]) || 1); die++) rolled += 1 + Math.floor(Math.random() * Number(dice[2]));
			return sum + rolled;
		}, 0);
		return this;
	}
}

let nextId = 0;

/** Just enough of a document: its data, dotted updates, embedded items and flags. */
class FakeDocument {
	constructor({ items = [], ...data }) {
		Object.assign(this, structuredClone(data));
		this.id = `doc${++nextId}`;
		this.uuid = `Actor.${this.id}`;
		this.system ??= {};
		this.flags ??= {};
		// What DomainModel starts a Domain with.
		if (this.type === "domain") this.system = { ruler: "", crises: [], crisisRolled: "", ...this.system };
		this.items = items.map((item) => structuredClone(item));
		this.sheet = { render: vi.fn() };
		this.isOwner = true;
	}

	async update(changes) {
		for (const [path, value] of Object.entries(changes)) setPath(this, path, value);
		return this;
	}

	async createEmbeddedDocuments(_type, items) {
		const made = items.map((item) => ({ ...structuredClone(item), id: `item${++nextId}`, update: FakeDocument.prototype.update }));
		this.items.push(...made);
		return made;
	}

	getFlag(scope, key) {
		return this.flags?.[scope]?.[key];
	}

	async setFlag(scope, key, value) {
		this.flags ??= {};
		(this.flags[scope] ??= {})[key] = value;
		return this;
	}

	async unsetFlag(scope, key) {
		delete this.flags?.[scope]?.[key];
		return this;
	}
}

/** @returns {object} A world collection over a list. */
const collection = (list) => ({ some: (test) => list.some(test), filter: (test) => list.filter(test), find: (test) => list.find(test) });

/** The book's Knights, Seers and Myths in the art index's shape, in words of the test's own. */
function fakeIndex() {
	// With its dice beside its roll, as Import PDF writes every entry.
	const every = (make) => spreads().map(({ d6, d12, roll }) => ({ d6, d12, ...make(roll) }));
	const knight = (roll, name, property) => ({
		roll, name, path: `art/${roll}.webp`, token: `art/${roll}-token.webp`, property,
		ability: { name: `${name} ability`, text: "Does a thing." }, passion: { name: `${name} passion`, text: "Restore SPI sometimes." }
	});
	return {
		knights: [
			knight("1-01", "The Test Knight", ["Rusty sword (d8 hefty), mail (A1)", "Round shield (d4, A1)", "Old steed (VIG 10, CLA 10, SPI 5, 3GD)"]),
			knight("1-10", "The Probe Knight", ["Short bow (d6 long), gambeson (A1)", "Lucky coin", "Grey horse (VIG 8, CLA 12, SPI 5, 2GD)"]),
			knight("4-07", "The Fixture Knight", ["Big axe (d10 long), plate (A1)", "Charger (VIG 14, CLA 6, SPI 5, 3GD, d6 trample)"]),
			// Nobody in the Company, so the Knights the Referee writes can borrow their pictures.
			knight("5-02", "The Spare Knight", ["Stick (d6)"]),
			knight("6-11", "The Other Spare Knight", ["Stone (d4)"])
		],
		seers: every((roll) => ({ roll, name: `The ${roll} Seer`, path: `art/seer-${roll}.webp`, stats: { vig: 8, cla: 10, spi: 14, guard: 3 }, lines: ["Watches."] })),
		myths: every((roll) => ({ roll, name: `The ${roll} Myth`, path: `art/myth-${roll}.webp`, omens: ["1", "2", "3", "4", "5", "6"], cast: [{ name: `Cast of ${roll}`, stats: { vig: 10, cla: 10, spi: 10, guard: 3 }, lines: [] }] })),
		spark: ["nature", "civilisation", "people", "combat"].map((key) => ({
			key,
			tables: Array.from({ length: 9 }, (_, index) => ({ name: `${key} ${index}`, columns: ["A", "B"], rows: [] }))
		}))
	};
}

const BEFORE = Object.freeze({ age: 3, season: "winter", day: 9, phase: "night" });

/** A fresh world, and the Foundry it runs in. */
function setUpWorld() {
	Object.assign(world, {
		calendar: { ...BEFORE },
		visits: [],
		notes: {},
		secrets: {},
		mythNotes: {},
		told: [],
		shared: { version: 1, hexes: {} },
		sighted: {},
		timeline: {},
		timelineJournal: null,
		actors: [],
		journal: [],
		folders: [],
		index: null,
		settings: { weather: "clear", cityQuest: { seen: [4] }, sessionEnd: { promised: null }, siteJournals: false },
		Document: FakeDocument
	});
	world.toolkit = new FakeDocument({ type: "gmToolkit", system: { notes: "<p>Mine</p>", seasons: { "3-winter": { notes: "Mine" } } } });
	const documentClass = (list) => ({
		create: vi.fn(async (data) => {
			const document = new FakeDocument(data);
			list?.push(document);
			return document;
		}),
		deleteDocuments: vi.fn(async () => [])
	});
	world.classes = { Folder: documentClass(world.folders), JournalEntry: documentClass(world.journal), Actor: documentClass(world.actors), Scene: documentClass(), ChatMessage: documentClass() };
	globalThis.foundry = {
		utils: {
			expandObject,
			deepClone: (value) => structuredClone(value),
			isEmpty: (value) => !Object.keys(value ?? {}).length,
			escapeHTML: (value) => String(value),
			randomID: () => `id${++nextId}`,
			getRoute: (path) => `/${path}`,
			getDocumentClass: (name) => world.classes[name]
		},
		applications: { api: { DialogV2: { confirm: vi.fn(async () => true) } } },
		data: { operators: { ForcedReplacement: { create: (value) => ({ replaced: value }) }, ForcedDeletion: class {} } }
	};
	globalThis.Actor = { implementation: world.classes.Actor };
	globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 } };
	globalThis.Roll = FakeRoll;
	globalThis.Hooks = { on: vi.fn(() => 7), off: vi.fn() };
	globalThis.ui = { notifications: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } };
	globalThis.canvas = { scene: null };
	globalThis.game = {
		user: { isGM: true, id: "gm", name: "Gamemaster" },
		users: [{ isGM: true, id: "gm", name: "Gamemaster" }, { isGM: false, id: "alys", name: "Alys" }, { isGM: false, id: "bram", name: "Bram" }],
		settings: {
			get: (_scope, key) => world.settings[key],
			set: vi.fn(async (_scope, key, value) => { world.settings[key] = value; })
		},
		actors: collection(world.actors),
		scenes: collection([]),
		journal: collection(world.journal),
		folders: collection(world.folders),
		messages: collection([])
	};
	// No canvas in Node, so the Knights' arms can't be painted; the story goes on without them.
	vi.spyOn(console, "warn").mockImplementation(() => {});
	vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no server"));
	vi.clearAllMocks();
}

function tearDownWorld() {
	vi.restoreAllMocks();
	for (const key of ["foundry", "Actor", "CONST", "Roll", "Hooks", "ui", "canvas", "game"]) delete globalThis[key];
}

/** The Knights, by name. */
const knights = () => Object.fromEntries(world.actors.filter((actor) => actor.type === "knight" && !actor.system.isSquire).map((actor) => [actor.name, actor]));

describe.each([["with the book imported", true], ["without it", false]])("the test world, %s", (_label, imported) => {
	describe("played once, then read", () => {
		// Played once for every test here, since each only reads what the story left behind.
		beforeAll(async () => {
			setUpWorld();
			if (imported) world.index = fakeIndex();
			await populateTestWorld();
		});
		afterAll(tearDownWorld);

		it("plays five Seasons to the Afternoon of Harvest in Age 2, and says it's done", async () => {
			expect(ui.notifications.error).not.toHaveBeenCalled();
			expect(world.calendar).toEqual({ age: 2, year: expect.any(Number), ageYear: expect.any(Number), season: "harvest", day: expect.any(Number), phase: "afternoon" });
			expect(ui.notifications.info).toHaveBeenLastCalledWith(expect.stringContaining("The test world is ready"));
			expect(world.toolkit.sheet.render).toHaveBeenCalledWith({ force: true, tab: "places" });
		});

		it("keeps what it changes on the GM Toolkit, to put back", async () => {
			expect(world.toolkit.flags[SYSTEM_ID][BEFORE_FLAG]).toEqual({
				calendar: BEFORE,
				notes: "<p>Mine</p>",
				seasons: { "3-winter": { notes: "Mine" } },
				threads: {},
				settings: { weather: "clear", cityQuest: { seen: [4] }, sessionEnd: { promised: null }, siteJournals: false },
				// No Timeline yet, so removing the test world removes the one it made.
				timeline: null
			});
			expect(world.toolkit.system.notes).toContain("<h2>Where we left off</h2>");
		});

		it("flags everything it makes", async () => {
			for (const document of [...world.actors, ...world.journal, ...world.folders, world.scene]) {
				expect(document.flags[SYSTEM_ID][TEST_FLAG]).toBe(true);
			}
			expect(Hooks.on).toHaveBeenCalledWith("preCreateChatMessage", expect.any(Function));
			expect(Hooks.off).toHaveBeenCalledWith("preCreateChatMessage", 7);
		});

		it("gives the Knights the Glory, Ranks and Ages the story says", async () => {
			const company = knights();
			expect(Object.keys(company)).toEqual(["Dame Isolde Marrow", "Sir Corvin Ashby", "Sir Oswin Hale"]);
			const { "Dame Isolde Marrow": isolde, "Sir Corvin Ashby": corvin, "Sir Oswin Hale": oswin } = company;
			expect([isolde.system.glory, corvin.system.glory, oswin.system.glory]).toEqual([7, 5, 6]);
			expect([isolde.system.age, corvin.system.age, oswin.system.age]).toEqual(["old", "mature", "mature"]);
			expect(rollAging).toHaveBeenCalledWith(isolde, "old");
			expect(corvin.system.successor).toBe(oswin.uuid);
			expect(corvin.system.fatigued).toBe(true);
			for (const knight of [isolde, corvin, oswin]) {
				expect(knight.system.steed).toMatch(/^Actor\./);
				expect(knight.system.notes).toMatch(/^<ul>/);
				expect(knight.system.notes).not.toContain("<h2>Chronicle</h2>");
				expect(knight.items.some((item) => item.type === "weapon")).toBe(true);
				expect(knight.items.some((item) => item.type === "armour")).toBe(true);
			}
		});

		it("records each Scar in the Season it was taken", async () => {
			const scars = Object.fromEntries(Object.entries(knights()).map(([name, actor]) => [name, actor.items.filter((item) => item.type === "scar").map((item) => [item.system.roll, item.system.season])]));
			expect(scars).toEqual({
				"Dame Isolde Marrow": [[10, "1-harvest"]],
				"Sir Corvin Ashby": [[6, "1-spring"], [11, "2-2-harvest"]],
				"Sir Oswin Hale": [[12, "2-2-spring"]]
			});
		});

		it("turns three Seasons and one Age, and writes about all five", async () => {
			expect(closeSeason.mock.calls.map(([, key, turn]) => [key, turn.kind])).toEqual([["1-spring", "season"], ["1-harvest", "season"], ["1-winter", "age"], ["2-2-spring", "season"]]);
			expect(writeSeasonNotes.mock.calls.map(([key]) => key)).toEqual(["1-spring", "1-harvest", "1-winter", "2-2-spring", "2-2-harvest"]);
			expect(recordMythCompleted).toHaveBeenCalledTimes(1);
			// The Myth goes on the Timeline too, with the Knights who took Glory for it.
			expect(timelineMythCompleted).toHaveBeenCalledTimes(1);
			expect(vi.mocked(timelineMythCompleted).mock.calls[0][0].knights).toHaveLength(3);
			const succession = closeSeason.mock.calls[2][2].knights.find((entry) => entry.name === "Sir Corvin Ashby");
			expect(succession.pursuit).toBe("time.pursuits.succession.label");
			expect(hardshipFor).toHaveBeenCalledWith(expect.objectContaining({ key: "winter" }), expect.any(Array));
		});

		it("walks one unbroken road from the Seat, a Phase a hex, and camps a hex further on", async () => {
			const seat = world.realm.holdings.find((holding) => holding.seat);
			expect(world.visits[0]).toEqual({ hex: seat.hex, when: { age: 1, season: "spring", day: 1, phase: "morning" } });
			for (let index = 1; index < world.visits.length; index++) {
				expect(hexDistance(world.g, world.visits[index - 1].hex, world.visits[index].hex)).toBe(1);
			}
			const order = (when) => [when.age, ["spring", "harvest", "winter"].indexOf(when.season), when.day, ["morning", "afternoon", "night"].indexOf(when.phase)];
			const sorted = world.visits.map(({ when }) => order(when));
			for (let index = 1; index < sorted.length; index++) expect(sorted[index].join() >= sorted[index - 1].join()).toBe(true);
			// The Company's Token counts the camp as it's put there, so this Season's travel doesn't.
			const [[, camp]] = setCompanyHex.mock.calls;
			expect(hexDistance(world.g, world.visits.at(-1).hex, camp)).toBe(1);
			const thisSeason = world.visits.filter(({ when }) => when.age === 2 && when.season === "harvest");
			expect(thisSeason.some(({ hex }) => hexKey(hex) === hexKey(camp))).toBe(false);
		});

		it("writes up open country along the road as well as the places, and tells the players some of it", async () => {
			const walked = new Set(world.visits.map(({ hex }) => hexKey(hex)));
			const [[, camp]] = setCompanyHex.mock.calls;
			walked.add(hexKey(camp));
			const { isWilderness } = await import("../../module/test-world/plan.js");
			const noted = Object.keys(world.notes);
			const wild = noted.filter((key) => {
				const [col, row] = key.split(",").map(Number);
				return isWilderness(world.realm, { col, row });
			});
			expect(noted.length).toBeGreaterThanOrEqual(12);
			expect(wild.length).toBeGreaterThanOrEqual(4);
			// The GM only writes up the wilds the Company went through.
			for (const key of wild) expect(walked.has(key)).toBe(true);
			expect(world.told.length).toBeGreaterThanOrEqual(8);
			for (const { hex } of world.told) expect(walked.has(hexKey(hex))).toBe(true);
			// Told quietly, so a notification for each doesn't bury the build's own.
			for (const [options] of tellPlayersAboutHex.mock.calls) expect(options.quiet).toBe(true);
		});

		it("tells the players more of some wayside hexes in a later Season, and the Company rewrites its note", async () => {
			const byHex = Object.groupBy(world.told, ({ hex }) => hexKey(hex));
			const retold = Object.entries(byHex).filter(([, told]) => new Set(told.map(({ note }) => note)).size > 1);
			expect(retold.length).toBeGreaterThanOrEqual(3);
			for (const [key, told] of retold) {
				expect(told.at(-1).note).toBe(world.notes[key]);
				expect(world.shared.hexes[key]?.party?.text).toBeTruthy();
			}
			// A Company's note can run to more than one line.
			expect(Object.values(world.shared.hexes).some((record) => record.party?.text.includes("\n"))).toBe(true);
		});

		it("keeps secrets on hexes told of, not told of and with nothing to tell, and one that came out gives way to another", () => {
			const toldHexes = new Set(world.told.map(({ hex }) => hexKey(hex)));
			const keys = Object.keys(world.secrets);
			expect(keys.some((key) => toldHexes.has(key))).toBe(true);
			expect(keys.some((key) => world.notes[key] && !toldHexes.has(key))).toBe(true);
			expect(keys.some((key) => !world.notes[key])).toBe(true);
			expect(Object.values(world.secrets).some((secrets) => secrets.length > 1)).toBe(true);
			// A secret is written as one, and never in the words the players are told.
			for (const secret of Object.values(world.secrets).flat()) {
				expect(secret).toBeTruthy();
				for (const { note } of world.told) expect(note).not.toContain(secret);
			}
		});

		it("keeps the hidden Barriers the Company ran into, each with who found it", async () => {
			const { recordBarriersMet } = await import("../../module/actions/hex-shared.js");
			const walked = new Set(world.visits.map(({ hex }) => hexKey(hex)));
			expect(recordBarriersMet).toHaveBeenCalled();
			for (const [, met, byName] of recordBarriersMet.mock.calls) {
				expect(byName).toBeTruthy();
				for (const { hex, edges } of met) {
					expect(walked.has(hexKey(hex))).toBe(true);
					for (const edge of edges) expect(edge.split("|")).toContain(hexKey(hex));
				}
			}
			const revealed = world.realm.barriers.filter((barrier) => barrier.revealed).map((barrier) => barrier.edge);
			for (const [, met] of recordBarriersMet.mock.calls) for (const { edges } of met) for (const edge of edges) expect(revealed).toContain(edge);
		});

		it("marks only hidden things beside the end of the road as seen from afar", async () => {
			const { neighbours } = await import("../../module/rules/realm-geometry.js");
			const { hiddenThere } = await import("../../module/rules/sighted.js");
			const [[, camp]] = setCompanyHex.mock.calls;
			const near = new Set([camp, ...world.visits.slice(-4).map(({ hex }) => hex)]
				.flatMap((hex) => neighbours(world.g, hex).map(({ hex: next }) => hexKey(next))));
			expect(Object.keys(world.sighted).length).toBeGreaterThan(0);
			for (const [key, mark] of Object.entries(world.sighted)) {
				const [col, row] = key.split(",").map(Number);
				expect(near.has(key)).toBe(true);
				expect(hiddenThere(world.realm, { col, row }, () => ({}))).not.toBeNull();
				expect(mark.note).toBeTruthy();
			}
		});

		it("tells the players of a place heard of at Court before the Company goes there", async () => {
			const dwelling = world.told.find(({ note }) => note?.includes("Said at Court"));
			expect(dwelling?.when).toMatchObject({ age: 1, season: "spring" });
		});

		it("keeps what the players were told of the Seat as it was, though the GM's note has moved on", async () => {
			const seat = world.realm.holdings.find((holding) => holding.seat);
			const told = world.told.find(({ hex }) => hexKey(hex) === hexKey(seat.hex));
			expect(told.when).toMatchObject({ age: 1, season: "spring" });
			expect(told.note).not.toContain("candlesticks");
			expect(world.notes[hexKey(seat.hex)]).toContain("candlesticks");
		});

		it("has the players take turns writing the Company's notes on places they've been", async () => {
			const notes = Object.entries(world.shared.hexes).filter(([, record]) => record.party).map(([key, record]) => [key, record.party]);
			expect(notes.length).toBeGreaterThanOrEqual(8);
			expect(new Set(notes.map(([, party]) => party.byName))).toEqual(new Set(["Alys", "Bram"]));
			for (const [, party] of notes) expect(party).toMatchObject({ text: expect.any(String), when: expect.objectContaining({ age: expect.any(Number) }) });
		});

		it("resolves the first Myth and replaces it, and leaves two more part met", async () => {
			const { editRealm } = await import("../../module/actions/realm.js");
			const resolved = editMythNote.mock.calls.find(([, , changes]) => changes.resolved === true);
			expect(resolved).toBeTruthy();
			const [, first] = resolved;
			const now = world.realm.myths.find((myth) => myth.number === first.number);
			expect(now.omen).toBe(0);
			expect([now.d6, now.d12]).not.toEqual([first.d6, first.d12]);
			const omens = world.realm.myths.map((myth) => myth.omen).sort();
			expect(omens).toEqual([0, 0, 0, 0, 1, 3]);
			expect(editRealm).toHaveBeenCalled();
		});

		it("grants a Domain facing one Crisis from its Spring roll, resolved by Harvest, and makes two Sites", async () => {
			const [domain] = world.actors.filter((actor) => actor.type === "domain");
			expect(resolveCrisis).toHaveBeenCalledTimes(1);
			expect(domain.system.crises).toEqual([]);
			expect(domain.system.crisisRolled).toBe("2-2-spring");
			// Oswin first, and one of the neighbours by Harvest of Age 2.
			expect(domain.system.council.circle).toEqual([knights()["Sir Oswin Hale"].id, expect.any(String)]);
			expect(knights()["Dame Isolde Marrow"].system.domain).toBe(domain.uuid);
			const sites = world.journal.filter((entry) => entry.flags.core.sheetClass === "mythic-bastionland-pwd.SiteSheet");
			expect(sites).toHaveLength(2);
			expect(sites[0].flags[SYSTEM_ID].site.points).toBeTruthy();
			// The chapel stands in its ruin's hex, and the barrow in none yet.
			expect(sites[0].flags[SYSTEM_ID].siteHex.hex).toMatch(/^\d+,\d+$/);
			expect(sites[1].flags[SYSTEM_ID].siteHex).toBeUndefined();
		});

		it("writes a Myth of the Referee's own and makes it the third of the Realm's, met once", async () => {
			const written = world.journal.filter((entry) => entry.flags.core.sheetClass === "mythic-bastionland-pwd.OwnMythSheet");
			expect(written).toHaveLength(1);
			const [entry] = written;
			expect(entry.name).toBe("The Bell Under the Mere");
			expect(entry.flags[SYSTEM_ID].testWorld).toBe(true);
			// Filed with the Referee's own Myths, in the folder New Myth uses, made for it and so removed with the test world.
			const folder = world.folders.find((candidate) => candidate.id === entry.folder);
			expect(folder.flags[SYSTEM_ID]).toEqual({ ownMythsFolder: true, testWorld: true });
			const myth = entry.flags[SYSTEM_ID].ownMyth;
			expect(myth.omens.filter(Boolean)).toHaveLength(6);
			expect(myth.table.rows.every((row) => row.every(Boolean))).toBe(true);
			// Its picture is one of the book's, borrowed from a Myth the Realm doesn't hold, and there's none without the book.
			const held = world.realm.myths.filter((candidate) => !candidate.own).map(({ d6, d12 }) => `art/myth-${d6}-${String(d12).padStart(2, "0")}.webp`);
			if (imported) {
				expect(myth.img).toMatch(/^art\/myth-/);
				expect(held).not.toContain(myth.img);
			} else {
				expect(myth.img).toBe("");
			}
			const inRealm = world.realm.myths.filter((candidate) => candidate.own === entry.id);
			expect(world.folders.filter((candidate) => candidate.flags?.[SYSTEM_ID]?.ownMythsFolder)).toHaveLength(1);
			expect(inRealm).toHaveLength(1);
			expect(inRealm[0]).toMatchObject({ d6: null, d12: null, omen: 1 });
		});

		it("writes two Knights of the Referee's own, ready to choose: one left free, one a neighbour whose Seer keeps the Sanctum", async () => {
			const { OWN_KNIGHT_SHEET_CLASS } = await import("../../module/actions/own-knights.js");
			const { normaliseOwnKnight } = await import("../../module/rules/own-knights.js");
			const written = world.journal.filter((entry) => entry.flags.core.sheetClass === OWN_KNIGHT_SHEET_CLASS);
			expect(written.map((entry) => entry.name)).toEqual(["The Lamplighter Knight", "The Bell Knight"]);
			const [lamplighter, bell] = written;
			const folder = world.folders.find((candidate) => candidate.id === lamplighter.folder);
			expect(folder.flags[SYSTEM_ID]).toEqual({ ownKnightsFolder: true, testWorld: true });
			for (const entry of written) {
				expect(entry.folder).toBe(folder.id);
				expect(entry.ownership).toEqual({ default: 2 });
				expect(entry.flags[SYSTEM_ID].testWorld).toBe(true);
				// Kept as the sheet keeps them, and whole: property, Ability, Passion, a table with sentences, and a Seer with scores.
				const data = entry.flags[SYSTEM_ID].ownKnight;
				expect(normaliseOwnKnight(data)).toEqual(data);
				expect(data.knight).toMatchObject({ ability: { name: expect.any(String) }, passion: { name: expect.any(String) }, worksLike: expect.any(Number) });
				expect(data.knight.table.rows.every((row) => row.every(Boolean))).toBe(true);
				expect(data.knight.table.sentences.every((sentence) => sentence.includes("{entry}"))).toBe(true);
				expect(Object.values(data.seer.stats).every(Number.isInteger)).toBe(true);
				// Pictures borrowed from the book where it's imported, from Knights and Seers the Company aren't.
				if (imported) {
					expect(data.knight.img).toMatch(/^art\//);
					expect(data.seer.img).toMatch(/^art\/seer-/);
					expect(["art/1-01.webp", "art/1-10.webp", "art/4-07.webp"]).not.toContain(data.knight.img);
				} else {
					expect([data.knight.img, data.seer.img]).toEqual(["", ""]);
				}
			}
			// Nobody is the Lamplighter Knight, so a player can choose them.
			expect(world.actors.filter((actor) => actor.system.knightType === "Lamplighter")).toEqual([]);
			// Sir Gaspard is the Bell Knight, with what Choose a Knight gives.
			const gaspard = world.actors.find((actor) => actor.name === "Sir Gaspard Lusk");
			expect(gaspard.system).toMatchObject({ knightType: "Bell", seer: "The Tolling Seer" });
			expect(gaspard.items.filter((item) => ["ability", "passion"].includes(item.type)).map((item) => item.name)).toEqual(["The Tolling", "The Answering Bell"]);
			expect(gaspard.items.some((item) => item.type === "weapon" && item.name === "Bell-hammer")).toBe(true);
			// The Sanctum's Seer is the Bell Knight's, and the Company met them there.
			const sanctum = world.realm.landmarks.find((landmark) => landmark.seer?.own);
			expect(sanctum).toMatchObject({ type: "sanctum", seer: { own: bell.id } });
			expect(Object.values(world.notes).some((note) => note.includes("where The Tolling Seer keeps their vigil"))).toBe(true);
		});

		it("gives the Domain an heir, a Court, Council tasks and a Warband it feeds too little", async () => {
			const [domain] = world.actors.filter((actor) => actor.type === "domain");
			expect(domain.system.successor).toBe("Sir Oswin Hale");
			// The petitioner has left by Harvest of Age 2, and a courtier come.
			expect(Object.values(domain.system.court).map((member) => member.role)).toEqual(["retainer", "retainer", "retainer", "retainer", "retainer", "courtier", "courtier", "seer", "courtier"]);
			expect(Object.values(domain.system.designs)).toEqual([expect.objectContaining({ scale: "works", what: "Rebuild the burnt palisade in stone" })]);
			// Each of the four great seats is held by one of those Retainers.
			const seated = ["steward", "marshal", "sheriff", "envoy"].map((seat) => domain.system.court[domain.system.council[seat]]);
			expect(seated.map((member) => member?.role)).toEqual(["retainer", "retainer", "retainer", "retainer"]);
			expect(Object.values(domain.system.court).every((member) => member.name)).toBe(true);
			// The Circle's week is settled; the steward's Season and the envoy's are still in hand.
			expect(settleTask).toHaveBeenCalledTimes(1);
			expect(Object.values(domain.system.tasks).map((task) => [task.seat, task.scope, task.started.season])).toEqual([["steward", "season", "spring"], ["envoy", "season", "harvest"]]);
			const [warband, sellswords] = world.actors.filter((actor) => actor.system.scale === "warband");
			expect(warband.flags[SYSTEM_ID]).toMatchObject({ musteredBy: domain.id, warbandOrigin: "vassals", [TEST_FLAG]: true });
			// The sellswords are let go, though their sheet stays.
			expect(sellswords.flags[SYSTEM_ID]).toEqual({ warbandOrigin: "mercenaries", [TEST_FLAG]: true });
			expect(wearWarbandDown).toHaveBeenCalledWith(warband, "poorlyFed");
		});

		it("has an NPC Knight with arms of their own ruling each Holding but Isolde's, so every Holding flies arms", async () => {
			const { holdingRulers } = await import("../../module/rules/dominion.js");
			const { "Dame Isolde Marrow": isolde } = knights();
			const domains = world.actors.filter((actor) => actor.type === "domain");
			const realms = [{ sceneId: world.scene.id, holdings: world.realm.holdings.map((holding, index) => ({ ...holding, id: `tile${index}` })) }];
			const rulers = realms[0].holdings.map((holding) => holdingRulers(realms, domains, world.scene.id, holding.id));
			expect(rulers.every((ruling) => ruling.length === 1)).toBe(true);
			const neighbours = world.actors.filter((actor) => actor.type === "npcKnight");
			expect(neighbours.map((knight) => knight.name)).toEqual(["Lord Aldric Vane", "Dame Mirela Thorne", "Sir Gaspard Lusk"]);
			for (const knight of neighbours) {
				const domain = domains.find((each) => each.uuid === knight.system.domain);
				expect(domain.system.ruler).toBe(knight.name);
				// Done for this Season, so the Referee isn't told they're owed.
				expect(domain.system).toMatchObject({ crisisRolled: "2-2-harvest", dramaRolled: "2-2-harvest" });
				expect(world.folders.find((folder) => folder.id === knight.folder)?.name).toBe("Neighbours");
			}
			// The Seat of Power is ruled as one.
			const seat = rulers[world.realm.holdings.findIndex((holding) => holding.seat)][0];
			expect(seat.system.seat).toBe(true);
			expect(isolde.system.domain).toBe(domains[0].uuid);
		});

		it("seats some of the Knights on Councils, not all: Corvin as envoy at the Seat, a neighbour as its marshal, another in Isolde's Circle", async () => {
			const { knightPosts } = await import("../../module/rules/court.js");
			const { "Dame Isolde Marrow": isolde, "Sir Corvin Ashby": corvin, "Sir Oswin Hale": oswin } = knights();
			const domains = world.actors.filter((actor) => actor.type === "domain");
			const [isoldes] = domains;
			const seat = domains.find((domain) => domain.system.seat);
			const neighbours = world.actors.filter((actor) => actor.type === "npcKnight");
			const ruler = neighbours.find((knight) => knight.system.domain === seat.uuid);
			const [marshal, circle] = neighbours.filter((knight) => knight !== ruler);
			const holder = (domain, chair) => domain.system.court[domain.system.council[chair]];
			// Seated as Take a Seat seats them: each in the Court as a Retainer, known by id.
			expect(holder(seat, "envoy")).toMatchObject({ role: "retainer", name: corvin.name, knight: corvin.id });
			expect(holder(seat, "marshal")).toMatchObject({ role: "retainer", name: marshal.name, knight: marshal.id });
			expect(isoldes.system.council.circle).toEqual([oswin.id, circle.id]);
			// Each listed on their own sheet's Posts; the rulers hold no seat on anybody's Council.
			const everyone = world.actors.filter((actor) => ["knight", "npcKnight"].includes(actor.type) && !actor.system.isSquire);
			const seats = (knight) => domains.flatMap((domain) => knightPosts(domain, knight, everyone)).map((post) => post.post).filter((post) => post !== "ruler");
			expect([seats(corvin), seats(marshal), seats(circle), seats(oswin)]).toEqual([["envoy"], ["marshal"], ["circle"], ["circle"]]);
			expect([seats(isolde), seats(ruler)]).toEqual([[], []]);
			// A neighbour new to their Rank holds it unproven (p6).
			expect(knightPosts(seat, marshal, everyone)[0]).toMatchObject({ post: "marshal", rank: "gallant", proven: false });
		});

		it("gives Dame Isolde a Squire on a pony, and each Knight a folder of their own", async () => {
			const { "Dame Isolde Marrow": isolde } = knights();
			const squire = world.actors.find((actor) => actor.system.isSquire);
			expect(squire.system.serves).toBe(isolde.uuid);
			expect(isolde.system.squire).toBe(squire.uuid);
			expect(world.actors.find((actor) => actor.uuid === squire.system.steed)?.type).toBe("npc");
			for (const knight of Object.values(knights())) {
				const folder = world.folders.find((candidate) => candidate.id === knight.folder);
				expect(folder.flags[SYSTEM_ID].knight).toBe(knight.id);
			}
		});

		it("makes the mere's ferry and pike with their sheets filled in", async () => {
			const ferry = world.actors.find((actor) => actor.name === "The Grey Heron");
			expect(ferry).toMatchObject({ type: "structure", system: { kind: "ship", armour: 1, guard: { value: 3, max: 6 } } });
			expect(ferry.system.carries).not.toBe("");
			expect(ferry.items.map((item) => item.type)).toEqual(["weapon", "weapon", "gear", "gear", "gear"]);
			const pike = world.actors.find((actor) => actor.name === "Old Gullet");
			expect(pike).toMatchObject({ type: "npc", system: { age: "old", wields: "free", weakness: { known: true }, feats: { deny: true } } });
			expect(pike.system.inflicts).toHaveLength(1);
			expect(pike.flags[SYSTEM_ID][TEST_FLAG]).toBe(true);
		});

		it("marks each Season's feasts and masses, and its collection as it turns", async () => {
			expect(markSeasonEvent.mock.calls.map(([key]) => key)).toEqual([
				"feastOfTheSun", "sceptremass", "feastOfTheStars", "eldermass", "feastOfTheMoon", "kindlemass", "feastOfTheSun", "sceptremass", "feastOfTheStars"
			]);
			expect(markCollection.mock.calls.map(([key]) => key)).toEqual(["1-spring", "1-harvest", "1-winter", "2-2-spring"]);
			expect(closeSeason.mock.calls[0][2].collection.name).toBe("tax");
		});

		it("leaves it raining, with two City Omens met, a Ruin's echo and the session ended", async () => {
			expect(world.settings.weather).toBe("rain");
			expect(rollCityOmen).toHaveBeenCalledTimes(2);
			expect(echoRuin).toHaveBeenCalledTimes(1);
			expect(endTheSession).toHaveBeenCalledWith(expect.objectContaining({ step: "none", situations: [expect.objectContaining({ d6: 4 }), expect.objectContaining({ d6: 4 })] }));
			// What the game left open is on the Toolkit's list: two situations, each named and rolled for, a favour and a contact.
			expect(addThread.mock.calls.map(([thread]) => thread.kind)).toEqual(["situation", "situation", "favour", "contact"]);
			expect(endTheSession.mock.calls.at(-1)[0].situations.map(({ name }) => name)).toEqual(["The smoke to the north", "The steward's missing grain"]);
			expect(keepThreadRoll).toHaveBeenCalledTimes(2);
		});

		it(imported ? "rolls each Knight's table from the book" : "leaves the Knights' tables empty", async () => {
			// The Company's, and Sir Gaspard's as the Bell Knight.
			expect(rollKnightTable).toHaveBeenCalledTimes(imported ? 4 : 0);
			if (imported) for (const knight of Object.values(knights())) expect(knight.system.bookTable.rolls).toEqual([3]);
		});

		it(imported ? "rolls Spark Tables and makes the Seer and a Myth's Cast from the book" : "leaves the book's Spark Tables and people out", async () => {
			const npcs = world.actors.filter((actor) => actor.type === "npc").map((actor) => actor.name);
			if (imported) {
				expect(keepTableRoll.mock.calls.length).toBeGreaterThanOrEqual(10);
				expect(new Set(keepTableRoll.mock.calls.map(([{ page }]) => page.key))).toEqual(new Set(["nature", "civilisation", "people", "combat"]));
				// The Wilderness tables are rolled for a hex once, however often the story passes it.
				const wilds = rollHexSparkSet.mock.calls.map(([{ hex }]) => hexKey(hex));
				expect(wilds.length).toBeGreaterThanOrEqual(4);
				expect(new Set(wilds).size).toBe(wilds.length);
				expect(npcs.some((name) => / Seer$/.test(name))).toBe(true);
				const cast = world.actors.find((actor) => /^Cast of /.test(actor.name));
				expect(cast.flags[SYSTEM_ID].cast).toEqual({ myth: expect.any(String), from: cast.name });
				expect(world.folders.find((folder) => folder.id === cast.folder).flags[SYSTEM_ID].cast).toBe(cast.flags[SYSTEM_ID].cast.myth);
			} else {
				expect(keepTableRoll).not.toHaveBeenCalled();
				expect(rollHexSparkSet).not.toHaveBeenCalled();
				// Three steeds, the Squire's pony, the Domain's levy and sellswords, the mere's pike, and the Seer the Referee wrote.
				expect(npcs).toHaveLength(8);
				expect(npcs).toContain("The Tolling Seer");
			}
		});
	});

	describe("played in a world set up first", () => {
		beforeEach(() => {
			setUpWorld();
			if (imported) world.index = fakeIndex();
		});
		afterEach(tearDownWorld);

		it("writes the Timeline as the story goes: every thread, by hand and by itself, each row in its Season", async () => {
			// A Timeline the GM owns, so the story's Rumours tag has somewhere to go.
			world.timelineJournal = new FakeDocument({ pages: [] });
			await populateTestWorld();
			const { "Dame Isolde Marrow": isolde, "Sir Corvin Ashby": corvin, "Sir Oswin Hale": oswin } = knights();
			const squire = world.actors.find((actor) => actor.system.isSquire);
			const domain = world.actors.find((actor) => actor.type === "domain");
			const rows = (target) => world.timeline[target]?.entries ?? [];
			const titled = (target) => rows(target).map((row) => [row.season, row.source, row.title]);
			// Every thread has rows written by hand, and the Company's begins at Court.
			for (const thread of ["company", isolde.id, corvin.id, oswin.id, squire.id, domain.id, world.scene.id]) {
				expect(rows(thread).some((row) => row.source === "hand")).toBe(true);
			}
			// The Company's begins with the three Knights joining it, then at Court.
			expect(titled("company").slice(0, 4)).toEqual([
				...["Dame Isolde Marrow", "Sir Corvin Ashby", "Sir Oswin Hale"].map((name) => ["1-spring", "joined", `timeline.auto.joinedCompany ${JSON.stringify({ name })}`]),
				["1-spring", "hand", "Presented at Court"]
			]);
			for (const knight of [isolde, corvin, oswin]) expect(titled(knight.id)[0]).toEqual(["1-spring", "joined", "timeline.auto.joined"]);
			expect(titled(isolde.id)).toContainEqual(["2-2-spring", "hand", "Grey at the temples"]);
			// Glory for the tourney and the battle, the Squire taken, the Levy mustered and the Omens met.
			expect(rows(isolde.id).filter((row) => row.source === "award").map((row) => row.title)).toEqual(["glory.awards.tournament.label", "glory.awards.battle.label"]);
			expect(rows(oswin.id).some((row) => row.source === "award")).toBe(true);
			expect(rows("company").filter((row) => row.source === "award")).toHaveLength(2);
			expect(rows(isolde.id).some((row) => row.source === "squire")).toBe(true);
			expect(rows(squire.id).some((row) => row.source === "squire")).toBe(true);
			expect(rows(domain.id).some((row) => row.source === "warband")).toBe(true);
			const omens = rows("company").filter((row) => row.source === "omen");
			expect(omens.length).toBeGreaterThan(0);
			expect(rows(world.scene.id).filter((row) => row.source === "omen")).toHaveLength(omens.length);
			// What the game writes by itself, though the story makes it by hand: Scars, the Domain's founding and its Crisis Roll.
			expect(rows(corvin.id).filter((row) => row.source === "scar").map((row) => row.season)).toEqual(["1-spring", "2-2-harvest"]);
			expect(corvin.items.find((item) => item.type === "scar" && item.system.roll === 6).system.resolved).toBe(true);
			expect(rows(isolde.id).filter((row) => row.source === "scar").map((row) => row.season)).toEqual(["1-harvest"]);
			expect(rows(domain.id).map((row) => row.source)).toEqual(expect.arrayContaining(["founded", "crisis", "hand"]));
			expect(rows(world.scene.id).some((row) => row.source === "founded")).toBe(true);
			// Knights' lives: the joust at the tourney, the Mortal Wounds, the Gouge stitched, and the heir Isolde named; Corvin's is in the Age's own row.
			const sources = (target, source) => rows(target).filter((row) => row.source === source).map((row) => row.season);
			expect(sources(isolde.id, "duel")).toEqual(["1-harvest"]);
			expect(rows(corvin.id).find((row) => row.source === "duel").title).toContain("timeline.auto.duelLost");
			expect([sources(corvin.id, "mortal"), sources(isolde.id, "mortal"), sources(oswin.id, "mortal")]).toEqual([["1-spring"], ["1-harvest"], ["2-2-spring"]]);
			expect(sources(corvin.id, "settled")).toEqual(["1-spring"]);
			expect(sources(isolde.id, "heir")).toEqual(["2-2-harvest"]);
			expect(sources(corvin.id, "heir")).toEqual([]);
			// The Domain's: Oswin seated in its Circle, and a neighbour beside him by Harvest, two Warbands mustered and one let go,
			// the Court's comings and goings, and the walls begun.
			expect(sources(domain.id, "circle")).toEqual(["2-2-spring", "2-2-harvest"]);
			expect(sources(oswin.id, "circle")).toEqual(["2-2-spring"]);
			expect(rows(domain.id).filter((row) => row.source === "warband").map((row) => row.title.split(" ")[0])).toEqual(["timeline.auto.mustered", "timeline.auto.mustered", "timeline.auto.dismissed"]);
			expect(rows(domain.id).filter((row) => row.source === "court").map((row) => row.title)).toEqual([
				`timeline.auto.courtLeft ${JSON.stringify({ name: "Goodwife Anne of the Mill" })}`,
				`timeline.auto.courtJoined ${JSON.stringify({ name: "Master Quill" })}`
			]);
			expect(sources(domain.id, "design")).toEqual(["2-2-harvest"]);
			expect(dramaInCourt).toHaveBeenCalledWith(domain);
			expect(resolveCrisis).toHaveBeenCalledWith(domain, 0);
			expect(timelineLandmarkFound).toHaveBeenCalledWith(world.scene, expect.objectContaining({ col: expect.any(Number) }));
			// Hand rows at the Domain link to it, and the hearsay wears the GM's own tag.
			expect(rows(oswin.id).find((row) => row.title === "Courting the envoy").placeUuid).toBe(domain.uuid);
			const [tag] = Object.values(world.timelineJournal.flags[SYSTEM_ID].timelineTags);
			expect(tag).toMatchObject({ name: "Rumours" });
			expect(rows("company").filter((row) => row.tag === tag.id).map((row) => row.title)).toEqual(["A pilgrim's tale", "Smoke to the north"]);
			// Every Knight, the Squire and the Domain are seen by the players, so none of their threads is kept from them.
			for (const actor of [isolde, corvin, oswin, squire, domain]) expect(actor.ownership).toEqual({ default: 2 });
			// The recap goes on the Timeline, as the Ending a Session window's tickbox has it.
			expect(endTheSession).toHaveBeenCalledWith(expect.objectContaining({ shareRecap: true }));
		});

		it("signs the Company's notes as the GM in a world with no players", async () => {
			game.users = [game.user];
			await populateTestWorld();
			const names = Object.values(world.shared.hexes).filter((record) => record.party).map((record) => record.party.byName);
			expect(names.length).toBeGreaterThan(0);
			expect(new Set(names)).toEqual(new Set(["Gamemaster"]));
		});

		it("files the written Myth in a Your Myths folder the world has already, and leaves that folder be", async () => {
			const mine = new FakeDocument({ name: "Your Myths", type: "JournalEntry", flags: { [SYSTEM_ID]: { ownMythsFolder: true } } });
			world.folders.push(mine);
			await populateTestWorld();
			const entry = world.journal.find((candidate) => candidate.flags[SYSTEM_ID].ownMyth);
			expect(entry.folder).toBe(mine.id);
			expect(mine.flags[SYSTEM_ID].testWorld).toBeUndefined();
		});

		it.runIf(imported)("borrows another picture for the written Myth when the new Myth rolled is the one that lent it", async () => {
			// The last of the book's Myths lends its picture, as the Realm doesn't hold it until now.
			rollFreeMyth.mockResolvedValueOnce({ d6: 6, d12: 12, rolls: [] });
			await populateTestWorld();
			expect(world.realm.myths.filter(({ d6, d12 }) => d6 === 6 && d12 === 12)).toHaveLength(1);
			const entry = world.journal.find((candidate) => candidate.flags[SYSTEM_ID].ownMyth);
			expect(entry.flags[SYSTEM_ID].ownMyth.img).toBe("art/myth-6-11.webp");
		});

		it("files the written Knights in a Your Knights folder the world has already, and leaves that folder be", async () => {
			const mine = new FakeDocument({ name: "Your Knights", type: "JournalEntry", flags: { [SYSTEM_ID]: { ownKnightsFolder: true } } });
			world.folders.push(mine);
			await populateTestWorld();
			const entries = world.journal.filter((candidate) => candidate.flags[SYSTEM_ID].ownKnight);
			expect(entries.map((entry) => entry.folder)).toEqual([mine.id, mine.id]);
			expect(mine.flags[SYSTEM_ID].testWorld).toBeUndefined();
		});

		it("turns Site journals on and makes each Site's at once, and removing it deletes them", async () => {
			const { deleteSiteJournals, keepSiteJournal } = await import("../../module/actions/site-journals.js");
			await populateTestWorld();
			expect(world.settings.siteJournals).toBe(true);
			expect(keepSiteJournal.mock.calls.map(([entry]) => entry)).toEqual(world.journal.filter((entry) => entry.flags[SYSTEM_ID].site));

			await populateTestWorld();
			expect(deleteSiteJournals).toHaveBeenCalledWith(world.journal.map((entry) => entry.id));
			expect(world.settings.siteJournals).toBe(false);
		});
	});
});

describe("the test world's Knights", () => {
	beforeEach(setUpWorld);
	afterEach(tearDownWorld);

	it("draws arms at random, the charge in a tincture over each of the field's groups", async () => {
		const { randomKnightArms } = await import("../../module/test-world/populate.js");
		for (let index = 0; index < 50; index++) {
			const arms = randomKnightArms();
			expect(arms.field.length).toBeGreaterThan(0);
			if (arms.charge) expect(arms.charge.tinctures).toHaveLength(arms.field.length);
		}
	});
});

describe("running it again", () => {
	beforeEach(setUpWorld);
	afterEach(tearDownWorld);

	it("deletes what it made and puts the calendar and the GM Toolkit back", async () => {
		const flagged = (id) => ({ id, flags: { [SYSTEM_ID]: { [TEST_FLAG]: true } } });
		const plain = { id: "mine", flags: {} };
		world.toolkit.flags = { [SYSTEM_ID]: { [BEFORE_FLAG]: { calendar: BEFORE, notes: "<p>Mine</p>", seasons: { "3-winter": { notes: "Mine" } } } } };
		world.toolkit.update = vi.fn();
		game.actors = collection([plain, flagged("knight")]);
		game.messages = collection([flagged("card")]);
		const { setCalendar } = await import("../../module/actions/calendar.js");

		await populateTestWorld();
		expect(world.classes.Actor.deleteDocuments).toHaveBeenCalledWith(["knight"]);
		expect(world.classes.ChatMessage.deleteDocuments).toHaveBeenCalledWith(["card"]);
		expect(world.classes.Scene.deleteDocuments).not.toHaveBeenCalled();
		expect(setCalendar).toHaveBeenCalledWith(BEFORE);
		expect(world.toolkit.update).toHaveBeenCalledWith({
			"system.notes": "<p>Mine</p>",
			"system.seasons": { replaced: { "3-winter": { notes: "Mine" } } },
			"system.threads": { replaced: {} },
			[`flags.${SYSTEM_ID}.${BEFORE_FLAG}`]: expect.any(foundry.data.operators.ForcedDeletion)
		});
		expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringContaining("Removed the test world"));
		// A test world made before the settings were kept leaves them alone.
		expect(game.settings.set).not.toHaveBeenCalled();
	});

	it("puts back the weather, the City Quest and the session's memory it kept", async () => {
		const kept = { weather: "fog", cityQuest: { seen: [] }, sessionEnd: { promised: "season" }, siteJournals: false };
		world.toolkit.flags = { [SYSTEM_ID]: { [BEFORE_FLAG]: { calendar: BEFORE, notes: "", seasons: {}, settings: kept } } };
		world.toolkit.update = vi.fn();
		const { drawWeather } = await import("../../module/actions/weather.js");

		await populateTestWorld();
		expect(world.settings).toEqual(kept);
		expect(drawWeather).toHaveBeenCalled();
	});

	it("takes back what it wrote on the Timeline, leaving what was there before", async () => {
		const page = (id, entries) => ({ id, system: { entries } });
		const company = page("company-page", { a: { title: "Mine" }, b: { title: "The story's" } });
		const isolde = page("isolde-page", { c: { title: "The story's" } });
		world.timelineJournal = {
			pages: [company, isolde],
			getFlag: (scope, key) => (scope === SYSTEM_ID && key === "timelineTags" ? { "tag-mine": {}, "tag-story": {} } : undefined),
			update: vi.fn(),
			delete: vi.fn(),
			updateEmbeddedDocuments: vi.fn(),
			deleteEmbeddedDocuments: vi.fn(async (_type, ids) => { world.timelineJournal.pages = world.timelineJournal.pages.filter((each) => !ids.includes(each.id)); })
		};
		world.toolkit.flags = { [SYSTEM_ID]: { [BEFORE_FLAG]: { calendar: BEFORE, notes: "", seasons: {}, timeline: { pages: { "company-page": ["a"] }, tags: ["tag-mine"] } } } };
		world.toolkit.update = vi.fn();

		await populateTestWorld();
		expect(world.timelineJournal.deleteEmbeddedDocuments).toHaveBeenCalledWith("JournalEntryPage", ["isolde-page"]);
		expect(world.timelineJournal.updateEmbeddedDocuments).toHaveBeenCalledWith("JournalEntryPage", [{ _id: "company-page", "system.entries.b": expect.any(foundry.data.operators.ForcedDeletion) }]);
		expect(world.timelineJournal.update).toHaveBeenCalledWith({ [`flags.${SYSTEM_ID}.timelineTags.tag-story`]: expect.any(foundry.data.operators.ForcedDeletion) });
		expect(world.timelineJournal.delete).not.toHaveBeenCalled();
	});

	it("leaves the Timeline's tags be when the test world was made before they were kept", async () => {
		world.timelineJournal = { pages: [], getFlag: () => ({ "tag-mine": {} }), update: vi.fn(), delete: vi.fn(), updateEmbeddedDocuments: vi.fn(), deleteEmbeddedDocuments: vi.fn() };
		world.toolkit.flags = { [SYSTEM_ID]: { [BEFORE_FLAG]: { calendar: BEFORE, notes: "", seasons: {}, timeline: { pages: {} } } } };
		world.toolkit.update = vi.fn();

		await populateTestWorld();
		expect(world.timelineJournal.update).not.toHaveBeenCalled();
	});

	it("deletes the Timeline it made", async () => {
		world.timelineJournal = { pages: [], delete: vi.fn(), deleteEmbeddedDocuments: vi.fn() };
		world.toolkit.flags = { [SYSTEM_ID]: { [BEFORE_FLAG]: { calendar: BEFORE, notes: "", seasons: {}, timeline: null } } };
		world.toolkit.update = vi.fn();

		await populateTestWorld();
		expect(world.timelineJournal.delete).toHaveBeenCalled();
	});

	it("does nothing unless the GM confirms", async () => {
		foundry.applications.api.DialogV2.confirm.mockResolvedValue(false);
		game.actors = collection([{ id: "knight", flags: { [SYSTEM_ID]: { [TEST_FLAG]: true } } }]);
		await populateTestWorld();
		expect(world.classes.Actor.deleteDocuments).not.toHaveBeenCalled();
	});
});
