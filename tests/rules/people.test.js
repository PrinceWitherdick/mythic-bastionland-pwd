import { describe, expect, it } from "vitest";
import { emptyLore, loreAt, recordSpark } from "../../module/rules/hex-lore.js";
import {
	CIVILISATION_PAGE,
	PEOPLE_PAGE,
	dealSparkDice,
	editedPerson,
	heardOfMyth,
	hexesWithPeople,
	holdingSparkSet,
	personLayout,
	personLine,
	personSpark,
	personTraits,
	personView,
	sparkDiceCount,
	traitParts
} from "../../module/rules/people.js";

// Invented, so no book text lives in the repository.
const table = (name, first = "Left", second = "Right") => ({
	name,
	columns: [first, second],
	rows: Array.from({ length: 12 }, (_, row) => [`${name}-a${row + 1}`, `${name}-b${row + 1}`])
});
const page = (count) => ({ tables: Array.from({ length: count }, (_, index) => table(`T${index}`)) });

describe("the pages", () => {
	it("rolls people from the People page and Holdings from the Civilisation page", () => {
		expect(PEOPLE_PAGE).toBe("people");
		expect(CIVILISATION_PAGE).toBe("civilisation");
	});
});

describe("holdingSparkSet", () => {
	it("takes the page's first row and its last table, by place rather than by name", () => {
		expect(holdingSparkSet(page(9)).map(({ index, table: { name } }) => [index, name])).toEqual([[0, "T0"], [1, "T1"], [2, "T2"], [8, "T8"]]);
	});

	it("takes nothing from a page not read whole, or never read", () => {
		expect(holdingSparkSet(page(5))).toEqual([]);
		expect(holdingSparkSet(page(8))).toEqual([]);
		expect(holdingSparkSet(null)).toEqual([]);
		expect(holdingSparkSet({ tables: [] })).toEqual([]);
	});
});

describe("dealSparkDice", () => {
	it("deals the dice out a column at a time, table after table", () => {
		const tables = [table("Look"), table("Voice")];
		expect(sparkDiceCount(tables)).toBe(4);
		const rolled = dealSparkDice(tables, [1, 12, 5, 6]);
		expect(rolled.map(({ prompt }) => prompt)).toEqual(["Look-a1 Look-b12", "Voice-a5 Voice-b6"]);
		expect(rolled[1].results).toEqual([
			{ column: "Left", roll: 5, entry: "Voice-a5" },
			{ column: "Right", roll: 6, entry: "Voice-b6" }
		]);
	});
});

describe("a person", () => {
	const rolled = dealSparkDice([table("Look"), table("Voice")], [2, 3, 4, 5]);
	const traits = personTraits(rolled);

	it("has a trait for each table, named by it, with its dice", () => {
		expect(traits.map(({ name, prompt, rolls }) => ({ name, prompt, rolls }))).toEqual([
			{ name: "Look", prompt: "Look-a2 Look-b3", rolls: [2, 3] },
			{ name: "Voice", prompt: "Voice-a4 Voice-b5", rolls: [4, 5] }
		]);
	});

	it("leaves out a table whose dice found nothing", () => {
		expect(personTraits(dealSparkDice([table("Look"), table("Voice")], [13, 13, 4, 5])).map(({ name }) => name)).toEqual(["Voice"]);
	});

	it("reads as one line, with the Myth they've heard of last", () => {
		expect(personLine(traits)).toBe("Look: Look-a2 Look-b3 · Voice: Voice-a4 Voice-b5");
		expect(personLine(traits, "Has heard of the Heron")).toBe("Look: Look-a2 Look-b3 · Voice: Voice-a4 Voice-b5 · Has heard of the Heron");
	});

	it("is kept in a hex as one entry among its rolls", () => {
		const when = { age: 1, season: "spring", day: 1, phase: "morning" };
		const spark = personSpark(traits, { id: "p1", table: "A person", heard: "Has heard of the Heron", when });
		expect(spark).toEqual({
			id: "p1",
			page: "people",
			person: true,
			table: "A person",
			rolls: [2, 3, 4, 5],
			entries: ["Look: Look-a2 Look-b3", "Voice: Voice-a4 Voice-b5", "Has heard of the Heron"],
			prompt: "Look: Look-a2 Look-b3 · Voice: Voice-a4 Voice-b5 · Has heard of the Heron",
			traitCount: 2,
			when
		});
		const hex = { col: 3, row: 4 };
		expect(loreAt(recordSpark(emptyLore(), hex, spark), hex).sparks).toEqual([spark]);
	});

	it("keeps their name in the hex", () => {
		const spark = personSpark(traits, { id: "p1", table: "A person", name: "Hamo" });
		expect(spark.name).toBe("Hamo");
		const hex = { col: 3, row: 4 };
		expect(loreAt(recordSpark(emptyLore(), hex, spark), hex).sparks[0].name).toBe("Hamo");
		expect(personSpark(traits, { id: "p2", table: "A person" })).not.toHaveProperty("name");
	});
});

describe("editedPerson", () => {
	const traits = personTraits(dealSparkDice([table("Look"), table("Voice")], [2, 3, 4, 5]));
	const hamo = () => personSpark(traits, { id: "p1", table: "A person", heard: "Has heard of the Heron", name: "Hamo" });

	it("rewrites their name, traits and what they've heard, and the line the hex reads", () => {
		const edited = editedPerson(hamo(), { name: " Odo ", traits: ["Tall and grey", "Soft"], heard: "Knows the Wyrm" });
		expect(personView(edited)).toEqual({
			name: "Odo",
			traits: [
				{ label: "Look", text: "Tall and grey" },
				{ label: "Voice", text: "Soft" }
			],
			heard: "Knows the Wyrm"
		});
		expect(edited.prompt).toBe("Look: Tall and grey · Voice: Soft · Knows the Wyrm");
		expect(edited.rolls).toEqual(hamo().rolls);
	});

	it("keeps what a trait or what they've heard said when its box is left empty, and leaves them unnamed without a name", () => {
		const edited = editedPerson(hamo(), { name: "", traits: ["", "Soft"], heard: " " });
		expect(edited).not.toHaveProperty("name");
		expect(personView(edited).traits[0]).toEqual({ label: "Look", text: "Look-a2 Look-b3" });
		expect(personView(edited).heard).toBe("Has heard of the Heron");
	});

	it("keeps what they've heard as heard when it reads like a trait", () => {
		const edited = editedPerson(hamo(), { heard: "Rumour: the Wyrm walks" });
		expect(personView(edited).traits).toHaveLength(2);
		expect(personView(edited).heard).toBe("Rumour: the Wyrm walks");
		const hex = { col: 3, row: 4 };
		expect(personView(loreAt(recordSpark(emptyLore(), hex, edited), hex).sparks[0]).heard).toBe("Rumour: the Wyrm walks");
	});

	it("marks a person kept before people were marked, and counts their traits, once edited", () => {
		const { person: _person, traitCount: _count, ...old } = hamo();
		const edited = editedPerson(old, { heard: "Rumour: the Wyrm walks" });
		expect(edited).toMatchObject({ person: true, traitCount: 2 });
		expect(personView(edited).heard).toBe("Rumour: the Wyrm walks");
	});

	it("gives back the person it was handed when nothing changes", () => {
		const spark = hamo();
		expect(editedPerson(spark, { name: "Hamo", traits: ["Look-a2 Look-b3", ""], heard: "" })).toBe(spark);
	});
});

describe("personView", () => {
	const traits = personTraits(dealSparkDice([table("Look"), table("Voice")], [2, 3, 4, 5]));

	it("reads a person back into their name, a row for each trait, and what they've heard of", () => {
		const spark = personSpark(traits, { id: "p1", table: "A person", heard: "Has heard of the Heron", name: "Hamo" });
		expect(personView(spark)).toEqual({
			name: "Hamo",
			traits: [
				{ label: "Look", text: "Look-a2 Look-b3" },
				{ label: "Voice", text: "Voice-a4 Voice-b5" }
			],
			heard: "Has heard of the Heron"
		});
	});

	it("gives an unnamed person an empty name and nothing heard", () => {
		expect(personView(personSpark(traits, { id: "p1", table: "A person" }))).toMatchObject({ name: "", heard: null });
	});

	it("knows a person kept before people were marked by their entries", () => {
		const { person: _person, ...old } = personSpark(traits, { id: "p1", table: "A person" });
		expect(personView(old)?.traits).toHaveLength(2);
	});

	it("leaves one People table rolled on its own, and other pages' rolls, as rolls", () => {
		expect(personView({ id: "a", page: PEOPLE_PAGE, table: "Look", entries: ["Look-a2", "Look-b3"] })).toBeNull();
		expect(personView({ id: "b", page: "nature", table: "Land", entries: ["Land: Wet", "Sky: Grey"] })).toBeNull();
	});
});

describe("hexesWithPeople", () => {
	it("finds the hexes with someone kept in them, not those with other rolls", () => {
		const person = { id: "p", page: PEOPLE_PAGE, table: "A person", person: true, entries: ["Look: Tall", "Voice: Low"] };
		const roll = { id: "r", page: "nature", table: "Land", entries: ["Wet"] };
		const lore = { hexes: { "1,2": { note: "", sparks: [roll, person] }, "3,4": { note: "", sparks: [roll] }, "5,6": { note: "Quiet", sparks: [] } } };
		expect([...hexesWithPeople(lore)]).toEqual(["1,2"]);
		expect(hexesWithPeople(emptyLore()).size).toBe(0);
		expect(hexesWithPeople(null).size).toBe(0);
	});

	it("passes over a hex whose rolls aren't a list", () => {
		expect(hexesWithPeople({ hexes: { "1,2": { sparks: {} }, "3,4": { sparks: "bad" }, "5,6": null } }).size).toBe(0);
	});
});

describe("heardOfMyth", () => {
	it("takes one of the nearest Myths by a die as big as how many there are, or the only one with no die", () => {
		const nearest = [{ number: 1 }, { number: 4 }];
		expect(heardOfMyth(nearest, 2)).toEqual({ number: 4 });
		expect(heardOfMyth(nearest)).toEqual({ number: 1 });
		expect(heardOfMyth([{ number: 6 }], undefined)).toEqual({ number: 6 });
		expect(heardOfMyth([], 1)).toBeNull();
	});
});

describe("personLayout", () => {
	// The tables' names are the Referee's book's; what they gave is invented.
	const named = (...labels) => labels.map((label) => ({ label, text: `${label} words` }));
	const arms = { virtues: "Virtues", guard: "Guard", weapon: "Weapon", armour: "Armour" };
	const labels = (traits) => traits.map(({ label }) => label);
	const all = ["Appearance", "Voice", "Personality", "Relationship", "Desire", "Task", "Background", "Ailment", "Heraldry"];

	it("sets the tables whose words are told apart first, how they look and sound leading, then those that read on as one", () => {
		const { keyed, phrases } = personLayout(named("Heraldry", "Task", "Voice", "Background", "Appearance", "Ailment", "Desire", "Relationship", "Personality"));
		expect(labels(keyed)).toEqual(["Appearance", "Voice", "Personality", "Desire", "Background"]);
		expect(labels(phrases)).toEqual(["Relationship", "Task", "Ailment", "Heraldry"]);
	});

	it("gives each a mark of its own, and marks the last looked for of each lot", () => {
		const { keyed, phrases } = personLayout(named(...all));
		const every = [...keyed, ...phrases];
		expect(new Set(every.map(({ icon }) => icon)).size).toBe(9);
		for (const { icon } of every) expect(icon).toMatch(/^fa-solid fa-[a-z-]+$/);
		expect(labels(every.filter(({ minor }) => minor))).toEqual(["Background", "Heraldry"]);
		expect(keyed.at(-1).label).toBe("Background");
		expect(phrases.at(-1).label).toBe("Heraldry");
		expect(keyed[0]).toEqual({ label: "Appearance", text: "Appearance words", parts: null, icon: "fa-solid fa-eye", minor: false });
	});

	it("knows a table however its name is cased", () => {
		expect(personLayout(named("VOICE", " appearance ")).keyed.map(({ icon }) => icon)).toEqual(["fa-solid fa-eye", "fa-solid fa-comment"]);
	});

	it("keeps a table it doesn't know under its own name, among those told apart and before the last looked for", () => {
		const { keyed, phrases } = personLayout(named("Background", "Manner", "Desire", "Heraldry"));
		expect(keyed).toEqual([
			{ label: "Desire", text: "Desire words", parts: null, icon: "fa-solid fa-heart", minor: false },
			{ label: "Manner", text: "Manner words", parts: null, icon: null, minor: false },
			{ label: "Background", text: "Background words", parts: null, icon: "fa-solid fa-scroll", minor: true }
		]);
		expect(phrases).toEqual([{ label: "Heraldry", text: "Heraldry words", parts: null, icon: "fa-solid fa-shield-halved", minor: true }]);
	});

	it("takes what they were rolled with out of the traits into one line, only the Guard under its name", () => {
		const traits = [
			...named("Voice"),
			{ label: "Armour", text: "Buckler (A1)" },
			{ label: "Guard", text: "3" },
			{ label: "Virtues", text: "VIG 12, CLA 9, SPI 14" },
			{ label: "Weapon", text: "Cudgel (d6)" }
		];
		const { keyed, phrases, stats } = personLayout(traits, arms);
		expect(labels(keyed)).toEqual(["Voice"]);
		expect(phrases).toEqual([]);
		expect(stats).toBe("VIG 12, CLA 9, SPI 14\u00a0· Guard 3\u00a0· Cudgel (d6)\u00a0· Buckler (A1)");
	});

	it("has no line of figures for somebody rolled with none, and reads arms as traits where nobody says what they're kept under", () => {
		expect(personLayout(named("Voice"), arms).stats).toBeNull();
		const { keyed, stats } = personLayout([{ label: "Guard", text: "3" }]);
		expect(stats).toBeNull();
		expect(keyed).toEqual([{ label: "Guard", text: "3", parts: null, icon: null, minor: false }]);
	});

	// Invented tables, their columns headed as a book might head them.
	const voice = { name: "Voice", columns: ["Pitch", "Pace"], rows: [["Low", "Slow"], ["Reedy", "Halting"]] };
	const look = { name: "Appearance", columns: ["Build", "Garb"], rows: [["Broad", "Patched"], ["Slight", "Fine"]] };

	it("tells a kept trait's words apart by its table, each under its column's heading", () => {
		const { keyed } = personLayout([{ label: "Voice", text: "Reedy Slow" }, { label: "appearance", text: "Broad Fine" }], arms, [voice, look]);
		expect(keyed.map(({ parts }) => parts)).toEqual([
			[{ key: "Build", text: "Broad" }, { key: "Garb", text: "Fine" }],
			[{ key: "Pitch", text: "Reedy" }, { key: "Pace", text: "Slow" }]
		]);
		expect(keyed[0].text).toBe("Broad Fine");
	});

	it("keeps the words of a roll just made apart as they came, table or none", () => {
		const parts = [{ key: "Pitch", text: "Low" }, { key: "Pace", text: "Halting" }];
		expect(personLayout([{ label: "Voice", text: "Low Halting", parts }]).keyed[0].parts).toEqual(parts);
		// What they were rolled with comes with no words apart, and is no trait.
		expect(personLayout([{ label: "Weapon", text: "Cudgel (d6)", parts: [] }], arms).stats).toBe("Cudgel (d6)");
	});

	it("keeps together the words of a table that reads on as one, whether they came apart or could be told apart", () => {
		// Invented tables under the names of the four whose columns read on, one describing the other or done to it.
		const reads = ["Relationship", "Task", "Ailment", "Heraldry"];
		const tables = reads.map((name) => ({ name, columns: ["First", "Second"], rows: [["Kind", "Thing"]] }));
		const given = [{ key: "First", text: "Kind" }, { key: "Second", text: "Thing" }];
		const { keyed, phrases } = personLayout([...reads.map((label) => ({ label, text: "Kind Thing", parts: given })), { label: "Voice", text: "Low Slow" }, { label: "Desire", text: "This That" }, { label: "Manner", text: "Curt" }], arms, [...tables, voice]);
		expect(labels(phrases)).toEqual(reads);
		for (const trait of phrases) expect(trait).toMatchObject({ text: "Kind Thing", parts: null });
		// The rest say two things, or aren't known.
		expect(labels(keyed)).toEqual(["Voice", "Desire", "Manner"]);
		expect(keyed[0].parts).toHaveLength(2);
	});

	it("leaves words that aren't the table's as they are, and a trait with no parts given and no table", () => {
		const { keyed } = personLayout([{ label: "Voice", text: "Like gravel in a bucket" }, { label: "Appearance", text: "Broad Fine", parts: [] }], arms, [voice]);
		expect(keyed.map(({ parts }) => parts)).toEqual([null, null]);
	});
});

describe("traitParts", () => {
	const table = { name: "Voice", columns: ["Pitch", "Pace"], rows: [["Low", "Slow"], ["Reedy", "Halting"], ["Low and soft", "Slow"]] };

	it("finds each column's entry among the words, however they're cased", () => {
		expect(traitParts(table, "Reedy Slow")).toEqual([{ key: "Pitch", text: "Reedy" }, { key: "Pace", text: "Slow" }]);
		expect(traitParts(table, "  low   HALTING ")).toEqual([{ key: "Pitch", text: "low" }, { key: "Pace", text: "HALTING" }]);
	});

	it("knows an entry of several words", () => {
		expect(traitParts(table, "Low and soft Halting")).toEqual([{ key: "Pitch", text: "Low and soft" }, { key: "Pace", text: "Halting" }]);
	});

	it("names the one column a lone word came from", () => {
		expect(traitParts(table, "Halting")).toEqual([{ key: "Pace", text: "Halting" }]);
		expect(traitParts(table, "Low")).toEqual([{ key: "Pitch", text: "Low" }]);
	});

	it("gives nothing for words the table doesn't hold, columns out of order, or no table", () => {
		expect(traitParts(table, "Reedy Booming")).toBeNull();
		expect(traitParts(table, "Slow Reedy")).toBeNull();
		expect(traitParts(table, "Lowly Slow")).toBeNull();
		expect(traitParts(table, "")).toBeNull();
		expect(traitParts(null, "Reedy Slow")).toBeNull();
	});
});
