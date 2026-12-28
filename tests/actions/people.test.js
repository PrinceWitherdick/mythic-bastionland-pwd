import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyLore, loreAt } from "../../module/rules/hex-lore.js";
import { KNIGHT_NAMES } from "../../module/rules/knight-names.js";
import { realmGeometry } from "../../module/rules/realm-geometry.js";

// Invented, so no book text lives in the repository.
const table = (name) => ({
	name,
	columns: ["Left", "Right"],
	rows: Array.from({ length: 12 }, (_, row) => [`${name}-a${row + 1}`, `${name}-b${row + 1}`])
});
const tables = (prefix, count) => Array.from({ length: count }, (_, index) => table(`${prefix}${index}`));
const index = {
	spark: [
		{ key: "nature", name: "Nature", page: 22, tables: tables("N", 9) },
		{ key: "civilisation", name: "Civilisation", page: 23, tables: tables("C", 9) },
		{ key: "people", name: "People", page: 24, tables: tables("P", 9) }
	]
};

const when = { age: 1, season: "spring", day: 1, phase: "morning" };
const hex = { col: 4, row: 5 };
let artIndex;
let realm;
let lore;
/** What each die thrown lands on, in the order they're thrown. */
let thrown;

vi.mock("../../module/chat/cards.js", () => ({
	postCard: vi.fn(),
	t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key),
	warn: vi.fn()
}));
vi.mock("../../module/book-art/art-index.js", () => ({
	loadArtIndex: async () => artIndex,
	sparkPageOf: (index, key) => index?.spark?.find((page) => page.key === key) ?? null,
	sparkTablesOf: (index, key) => {
		const page = index?.spark?.find((each) => each.key === key);
		return page?.tables?.length ? page : null;
	},
	mythEntry: (_index, myth) => ({ name: `The Myth ${myth.number}`, page: 27 + myth.number * 2 })
}));
vi.mock("../../module/actions/calendar.js", () => ({ getCalendar: () => when }));
vi.mock("../../module/actions/hex-lore.js", () => ({
	getHexRecord: (_scene, at) => lore.hexes[`${at.col},${at.row}`] ?? null,
	keepHexSparkRecords: vi.fn(async (_scene, hex, sparks) => {
		const { recordSpark } = await import("../../module/rules/hex-lore.js");
		lore = sparks.reduce((next, spark) => recordSpark(next, hex, spark), lore);
		return true;
	})
}));
vi.mock("../../module/actions/realm.js", () => ({
	getRealm: () => ({ realm }),
	isRealmScene: (scene) => Boolean(scene?.realm),
	sceneGeometry: () => realmGeometry({ cols: 12, rows: 12 })
}));
// A Myth marked resolved here is one the Realm no longer plays out.
vi.mock("../../module/actions/myth-notes.js", () => ({
	liveRealm: (_scene, held) => ({ ...held, myths: held.myths.filter((myth) => !myth.resolved) })
}));
/** Whether the Referee plays alone. */
let solo = false;
vi.mock("../../module/actions/solo.js", async () => {
	const { mythKnown } = await import("../../module/rules/solo.js");
	return { keptFromMe: () => solo, mythKeptFromMe: (myth) => Boolean(myth) && solo && !mythKnown(myth) };
});
// Putting a place into words is told-where.js's; here only whether its way or its very place is told, and how far.
vi.mock("../../module/actions/told-where.js", () => ({
	wayItLies: (_g, known) => `way ${known.distance}`,
	whereItLies: (_g, known) => `at ${known.distance}`
}));
// Marking the map is exploration.js's; here only what's found.
vi.mock("../../module/actions/exploration.js", () => ({ markOnPlayersMap: vi.fn(async (_scene, ids) => ids.length) }));

const { keepHexPerson, namesForHex, peopleTables, postPerson, rollPersonTables, rollUpHolding, saveHexPerson } = await import("../../module/actions/people.js");
const { postCard, warn } = await import("../../module/chat/cards.js");
const { keepHexSparkRecords } = await import("../../module/actions/hex-lore.js");
const { markOnPlayersMap } = await import("../../module/actions/exploration.js");

/** Just enough of Foundry's Roll: each die takes the next number thrown. */
class FakeRoll {
	constructor(formula) {
		this.formula = formula;
	}

	async evaluate() {
		const terms = this.formula.split(" + ");
		this.dice = terms.filter((term) => term.includes("d")).map((term) => ({ faces: Number(term.split("d")[1]), total: thrown.shift() }));
		const flat = terms.filter((term) => !term.includes("d")).reduce((sum, term) => sum + Number(term), 0);
		this.total = this.dice.reduce((sum, die) => sum + die.total, flat);
		return this;
	}
}

const scene = { id: "realm", realm: true };

beforeEach(() => {
	artIndex = structuredClone(index);
	realm = {
		holdings: [{ id: "h1", hex, style: "town", seat: true, name: "Oakwall" }],
		// Myths 2 and 5 lie two Hexes from the Holding, Myth 6 six.
		myths: [{ number: 2, hex: { col: 4, row: 7 } }, { number: 5, hex: { col: 6, row: 5 } }, { number: 6, hex: { col: 1, row: 1 } }],
		landmarks: []
	};
	lore = emptyLore();
	thrown = [];
	vi.mocked(postCard).mockClear();
	vi.mocked(warn).mockClear();
	vi.mocked(keepHexSparkRecords).mockClear();
	vi.mocked(markOnPlayersMap).mockClear();
	globalThis.Roll = FakeRoll;
	globalThis.foundry = { utils: { randomID: () => `id${Math.random()}` } };
	globalThis.game = { user: { isGM: true } };
});

/** Dice for one person: each of the nine tables' two columns lands on its table's number and the next. */
const personDice = () => Array.from({ length: 9 }, (_, index) => [index + 1, index + 2]).flat();

describe("rolling a person", () => {
	it("rolls every People table in one throw, a d12 to each column", async () => {
		thrown = personDice();
		const person = await rollPersonTables();
		expect(person.roll.formula.split(" + ")).toHaveLength(18);
		expect(person.traits).toHaveLength(9);
		expect(person.traits[0]).toMatchObject({ name: "P0", prompt: "P0-a1 P0-b2", rolls: [1, 2] });
		expect(person.traits[8]).toMatchObject({ name: "P8", prompt: "P8-a9 P8-b10" });
	});

	it("posts one card for them all", async () => {
		thrown = personDice();
		await postPerson(await rollPersonTables());
		expect(postCard).toHaveBeenCalledOnce();
		const [, template, context, options] = vi.mocked(postCard).mock.calls[0];
		expect(template).toBe("people");
		expect(context.people).toHaveLength(1);
		expect(context.people[0].keyed.map(({ label }) => label)).toEqual(["P0", "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"]);
		// Each table's words stay apart on the card, under the column each came from.
		expect(context.people[0].keyed[0]).toMatchObject({ label: "P0", text: "P0-a1 P0-b2", parts: [{ text: "P0-a1" }, { text: "P0-b2" }] });
		expect(context.people[0].keyed[0].parts.every(({ key }) => typeof key === "string" && key)).toBe(true);
		expect(options.rolls).toHaveLength(1);
		expect(options.mode).toBeUndefined();
	});

	it("says so, and rolls nothing, where Import PDF hasn't read the People page", async () => {
		artIndex.spark = artIndex.spark.filter((page) => page.key !== "people");
		expect(await rollPersonTables()).toBeNull();
		expect(warn).toHaveBeenCalledWith("people.missing");
		expect(postCard).not.toHaveBeenCalled();
	});
});

describe("saving a person chosen in Roll a Person", () => {
	/** A row taken in each column of each table: each table's number and the next, as personDice throws them. */
	const allTaken = () => Array.from({ length: 9 }, (_, index) => [index + 1, index + 2]);
	const save = async (taken = allTaken()) => saveHexPerson({ scene, hex, page: await peopleTables(), taken });

	it("keeps them there as one roll and whispers the GMs a card with no dice on it", async () => {
		await save();
		const [spark] = loreAt(lore, hex).sparks;
		expect(spark).toMatchObject({ page: "people", rolls: personDice(), when });
		expect(spark.entries).toHaveLength(9);
		expect(spark.prompt.startsWith("P0: P0-a1 P0-b2 · P1: P1-a2 P1-b3")).toBe(true);
		const [, , context, options] = vi.mocked(postCard).mock.calls[0];
		expect(options).toMatchObject({ mode: "gm", rolls: [] });
		expect(context.people[0].keyed).toHaveLength(9);
	});

	it("leaves out a column or a table with nothing taken", async () => {
		const taken = allTaken();
		taken[0] = [null, 4];
		taken[1] = [null, null];
		await save(taken);
		const [spark] = loreAt(lore, hex).sparks;
		expect(spark.entries).toHaveLength(8);
		expect(spark.entries[0]).toBe("P0: P0-b4");
		expect(spark.rolls.slice(0, 3)).toEqual([4, 3, 4]);
	});

	it("keeps nothing when nothing is taken", async () => {
		expect(await save(Array.from({ length: 9 }, () => [null, null]))).toBeNull();
		expect(keepHexSparkRecords).not.toHaveBeenCalled();
		expect(postCard).not.toHaveBeenCalled();
	});

	it("names them from the Knight names, on the card as well, never as somebody already there", async () => {
		const saved = await save();
		const [first] = loreAt(lore, hex).sparks;
		expect(first.person).toBe(true);
		expect(KNIGHT_NAMES).toContain(first.name);
		expect(saved.name).toBe(first.name);
		expect(vi.mocked(postCard).mock.calls[0][2].title).toBe(first.name);

		const random = vi.spyOn(Math, "random").mockReturnValue(0);
		try {
			lore = emptyLore();
			await save();
			await save();
			const names = loreAt(lore, hex).sparks.map(({ name }) => name);
			expect(names).toEqual([KNIGHT_NAMES[0], KNIGHT_NAMES[1]]);
		} finally {
			random.mockRestore();
		}
	});

	it("keeps the name they're given, trimmed, and rolls one where it's blank", async () => {
		const named = async (name) => (await saveHexPerson({ scene, hex, page: await peopleTables(), taken: allTaken(), name })).name;
		expect(await named("  Wren of the Ford ")).toBe("Wren of the Ford");
		expect(loreAt(lore, hex).sparks[0].name).toBe("Wren of the Ford");
		expect(vi.mocked(postCard).mock.calls[0][2].title).toBe("Wren of the Ford");
		expect(KNIGHT_NAMES).toContain(await named("   "));
	});

	it("keeps what they carry as traits after the tables', leaving out an empty one", async () => {
		const arms = [{ label: "Weapon", text: "  Cudgel (d6) " }, { label: "Armour", text: "  " }];
		const saved = await saveHexPerson({ scene, hex, page: await peopleTables(), taken: allTaken(), arms });
		expect(saved.traits).toHaveLength(10);
		const [spark] = loreAt(lore, hex).sparks;
		expect(spark.entries).toHaveLength(10);
		expect(spark.entries.at(-1)).toBe("Weapon: Cudgel (d6)");
		expect(spark.traitCount).toBe(10);
		expect(spark.rolls).toEqual(personDice());
		expect(vi.mocked(postCard).mock.calls[0][2].people[0].keyed.at(-1)).toMatchObject({ label: "Weapon", text: "Cudgel (d6)" });
	});

	it("keeps nobody for what they carry alone", async () => {
		const taken = allTaken().map((columns) => columns.map(() => null));
		expect(await saveHexPerson({ scene, hex, page: await peopleTables(), taken, arms: [{ label: "Weapon", text: "Cudgel (d6)" }] })).toBeNull();
		expect(keepHexSparkRecords).not.toHaveBeenCalled();
	});

	it("passes over the names it's told to, as well as those already there", async () => {
		await saveHexPerson({ scene, hex, page: await peopleTables(), taken: allTaken(), name: KNIGHT_NAMES[0] });
		const random = vi.spyOn(Math, "random").mockReturnValue(0);
		try {
			expect(namesForHex(scene, hex, 1, [KNIGHT_NAMES[1]])).toEqual([KNIGHT_NAMES[2]]);
		} finally {
			random.mockRestore();
		}
	});

	it("is the GM's alone", async () => {
		game.user.isGM = false;
		expect(await save()).toBeNull();
		expect(keepHexSparkRecords).not.toHaveBeenCalled();
	});
});

describe("keeping a person rolled elsewhere in a hex", () => {
	it("keeps them as the Lay of the Land does, with no card of its own", async () => {
		thrown = personDice();
		const person = await rollPersonTables();
		expect(await keepHexPerson(scene, hex, person, "Wren")).toBe(true);
		const [spark] = loreAt(lore, hex).sparks;
		expect(spark).toMatchObject({ page: "people", rolls: personDice(), when, name: "Wren" });
		expect(postCard).not.toHaveBeenCalled();
	});

	it("is the GM's alone, and only on a Realm", async () => {
		thrown = personDice();
		const person = await rollPersonTables();
		expect(await keepHexPerson({ id: "plain" }, hex, person, "Wren")).toBe(false);
		game.user.isGM = false;
		expect(await keepHexPerson(scene, hex, person, "Wren")).toBe(false);
		expect(keepHexSparkRecords).not.toHaveBeenCalled();
	});
});

describe("rolling up a Holding", () => {
	/** The count's d2, then the Holding's four tables, then each person, then each one's Myth. */
	const holdingDice = (d2, myths) => [d2, ...[1, 2, 3, 4, 5, 6, 7, 8], ...Array.from({ length: d2 + 1 }, personDice).flat(), ...myths];

	it("rolls the Holding, two or three people there, and the nearest Myth each has heard of, kept in one write", async () => {
		thrown = holdingDice(2, [2, 1, 2]);
		const made = await rollUpHolding({ scene, hex });
		expect(made.people).toHaveLength(3);
		expect(keepHexSparkRecords).toHaveBeenCalledOnce();

		const sparks = loreAt(lore, hex).sparks;
		expect(sparks.map(({ page, table }) => [page, table])).toEqual([
			["civilisation", "C0"],
			["civilisation", "C1"],
			["civilisation", "C2"],
			["civilisation", "C8"],
			["people", 'people.holding.kept {"number":1,"count":3}'],
			["people", 'people.holding.kept {"number":2,"count":3}'],
			["people", 'people.holding.kept {"number":3,"count":3}']
		]);
		expect(sparks[0].prompt).toBe("C0-a1 C0-b2");
		expect(sparks[3].prompt).toBe("C8-a7 C8-b8");
		expect(sparks[4].entries.at(-1)).toBe('people.heardOf {"name":"the Myth 5","where":"way 2"}');
		expect(sparks[5].entries.at(-1)).toBe('people.heardOf {"name":"the Myth 2","where":"way 2"}');
		expect(sparks[6].entries.at(-1)).toBe('people.heardOf {"name":"the Myth 5","where":"way 2"}');

		const [, template, context, options] = vi.mocked(postCard).mock.calls[0];
		expect(template).toBe("people");
		expect(context).toMatchObject({ title: "people.holding.title", lead: "Oakwall" });
		expect(context.sparks).toHaveLength(4);
		expect(context.people.map(({ heard }) => heard)).toEqual([
			'people.heardOfPage {"name":"the Myth 5","page":37,"where":"way 2"}',
			'people.heardOfPage {"name":"the Myth 2","page":31,"where":"way 2"}',
			'people.heardOfPage {"name":"the Myth 5","page":37,"where":"way 2"}'
		]);
		expect(context.note).toBeNull();
		expect(options).toMatchObject({ mode: "gm" });
		expect(options.rolls).toHaveLength(2);
		// The die is as big as the Myths nearest, not every Myth of the Realm.
		expect(options.rolls[1].dice.at(-1).faces).toBe(2);
	});

	it("has everybody hear of the one nearest Myth with no die for it, leaving resolved Myths out (p19)", async () => {
		realm.myths[0].resolved = true;
		thrown = holdingDice(1, []);
		const made = await rollUpHolding({ scene, hex });
		expect(made.people.map(({ heard }) => heard)).toEqual(['people.heardOf {"name":"the Myth 5","where":"way 2"}', 'people.heardOf {"name":"the Myth 5","where":"way 2"}']);
		const [, , , options] = vi.mocked(postCard).mock.calls[0];
		expect(options.rolls[1].dice.every(({ faces }) => faces === 12)).toBe(true);
		expect(thrown).toEqual([]);
	});

	it("says nobody has heard of a Myth where every Myth is resolved", async () => {
		for (const myth of realm.myths) myth.resolved = true;
		thrown = holdingDice(1, []);
		const made = await rollUpHolding({ scene, hex });
		expect(made.people.every(({ heard }) => heard === null)).toBe(true);
		expect(vi.mocked(postCard).mock.calls[0][2].note).toBe("people.holding.noMyths");
	});

	it("has a person speak of a Myth not yet met by its number and its way, played alone (p19)", async () => {
		solo = true;
		realm.myths = [{ number: 2, hex: { col: 9, row: 9 }, omen: 1 }, { number: 5, hex: { col: 1, row: 1 }, omen: 0, revealed: false }];
		try {
			thrown = holdingDice(1, [1, 2]);
			await rollUpHolding({ scene, hex });
			const [, , context] = vi.mocked(postCard).mock.calls.at(-1);
			expect(context.people.map(({ heard }) => heard)).toEqual([
				'people.heardOfPage {"name":"the Myth 2","page":31,"where":"way 6"}',
				'people.heardOfUnmet {"number":5,"where":"way 6"}'
			]);
			expect(loreAt(lore, hex).sparks.at(-1).entries.at(-1)).toBe('people.heardOfUnmet {"number":5,"where":"way 6"}');
			expect(markOnPlayersMap).not.toHaveBeenCalled();
		} finally {
			solo = false;
		}
	});

	it("tells only which way the nearest Myth lies, never how far, and just where only when it borders the Holding (p19)", async () => {
		realm.myths = [{ id: "m3", number: 3, hex: { col: 4, row: 4 } }, { id: "m6", number: 6, hex: { col: 1, row: 1 } }];
		thrown = holdingDice(1, []);
		const made = await rollUpHolding({ scene, hex });
		expect(made.people.map(({ heard }) => heard)).toEqual([
			'people.heardOf {"name":"the Myth 3","where":"at 1"}',
			'people.heardOf {"name":"the Myth 3","where":"at 1"}'
		]);
		// With others at the table, marking it on the players' map is the Referee's to do.
		expect(markOnPlayersMap).not.toHaveBeenCalled();
	});

	it("names a Myth not yet met that borders the Holding, played alone, and finds it, as Gathering Folklore does (p19)", async () => {
		solo = true;
		realm.myths = [{ id: "m3", number: 3, hex: { col: 4, row: 4 }, omen: 0, revealed: false }, { id: "m6", number: 6, hex: { col: 1, row: 1 }, omen: 0 }];
		try {
			thrown = holdingDice(1, []);
			const made = await rollUpHolding({ scene, hex });
			expect(made.people.map(({ heard }) => heard)).toEqual([
				'people.heardOf {"name":"the Myth 3","where":"at 1"}',
				'people.heardOf {"name":"the Myth 3","where":"at 1"}'
			]);
			expect(markOnPlayersMap).toHaveBeenCalledWith(scene, ["m3"]);
		} finally {
			solo = false;
		}
	});

	it("throws the dice between Myths as near as each other apart from the card's, played alone", async () => {
		solo = true;
		try {
			// The two people's tie dice come after the card's whole throw.
			thrown = holdingDice(1, []).concat([2, 1]);
			const made = await rollUpHolding({ scene, hex });
			const [, , , options] = vi.mocked(postCard).mock.calls.at(-1);
			expect(options.rolls[1].dice.every(({ faces }) => faces === 12)).toBe(true);
			expect(made.people.map(({ heard }) => heard)).toEqual([
				'people.heardOfUnmet {"number":5,"where":"way 2"}',
				'people.heardOfUnmet {"number":2,"where":"way 2"}'
			]);
			expect(thrown).toEqual([]);
		} finally {
			solo = false;
		}
	});

	it("gives each person there a name of their own, on the card as well", async () => {
		thrown = holdingDice(2, [2, 1, 2]);
		await rollUpHolding({ scene, hex });
		const names = loreAt(lore, hex).sparks.filter(({ person }) => person).map(({ name }) => name);
		expect(names).toHaveLength(3);
		expect(new Set(names).size).toBe(3);
		for (const name of names) expect(KNIGHT_NAMES).toContain(name);
		expect(vi.mocked(postCard).mock.calls[0][2].people[0].label).toBe(`people.holding.personNamed ${JSON.stringify({ name: names[0], number: 1, count: 3 })}`);
	});

	it("rolls two people on a d2 of 1", async () => {
		thrown = holdingDice(1, [1, 1]);
		expect((await rollUpHolding({ scene, hex })).people).toHaveLength(2);
		expect(loreAt(lore, hex).sparks).toHaveLength(6);
	});

	it("says nobody has heard of a Myth where the Realm has none", async () => {
		realm.myths = [];
		thrown = holdingDice(1, []);
		const made = await rollUpHolding({ scene, hex });
		expect(made.people.every(({ heard }) => heard === null)).toBe(true);
		expect(vi.mocked(postCard).mock.calls[0][2].note).toBe("people.holding.noMyths");
		expect(loreAt(lore, hex).sparks.at(-1).entries).toHaveLength(9);
	});

	it("rolls nothing in a hex without a Holding, or before the tables are imported", async () => {
		expect(await rollUpHolding({ scene, hex: { col: 1, row: 1 } })).toBeNull();
		expect(warn).toHaveBeenCalledWith("people.holding.none");
		artIndex.spark = artIndex.spark.filter((page) => page.key !== "civilisation");
		expect(await rollUpHolding({ scene, hex })).toBeNull();
		expect(warn).toHaveBeenCalledWith("people.holding.missing");
		expect(keepHexSparkRecords).not.toHaveBeenCalled();
		expect(postCard).not.toHaveBeenCalled();
	});
});
