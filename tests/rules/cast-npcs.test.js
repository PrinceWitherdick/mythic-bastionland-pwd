import { describe, expect, it } from "vitest";
import { spreads } from "../../module/rules/book-art.js";
import { CITY_QUEST_PAGES } from "../../module/rules/city-quest.js";
import { fingerprint } from "../../module/rules/book-text.js";
import { BORROWED_ATTACKS, FIGHTS_ON_CAST, WARBAND_CAST, borrowedUpdates, castActor, castBlockData, castDetailUpdates, castEntryFor, castNotes, cityCastActors, countDocuments, documentsIn, eitherUpdates, fieldedAsWarband, fightsOnByBook, leaderLineUpdates, misreadUpdates, mythCastFolders, rangedUpdates, weaponNameUpdates, withBorrowedAttacks, withWholeCast } from "../../module/rules/cast-npcs.js";
import { CITY_CAST } from "../../module/rules/myth-cast.js";
import { SYSTEM_ID } from "../../module/system-id.js";

// Names here are invented so no book text lives in the repository.

const words = {
	folder: (d6) => `Group ${d6}`,
	unnamedMyth: (roll) => `Myth ${roll}`,
	cityQuest: "The City Quest",
	castOf: (myth, page) => `Of the Cast of ${myth} (p${page}).`,
	attackName: "Attack"
};

const pageOf = (roll) => spreads().find((spread) => spread.roll === roll).mythPage;

const heron = {
	roll: "1-03",
	name: "The Heron",
	path: "mythic-bastionland-art/myths/1-03-heron.webp",
	cast: [
		{ name: "Wade, the Grey Heron", stats: { vig: 12, cla: 14, spi: 9, guard: 4 }, lines: ["A1 (feathers)", "Beak (d8)", "Stands very still."] },
		{ name: "The Stilt Tower", stats: { vig: null, cla: null, spi: null, guard: 8 }, lines: ["A3, counts as a structure"] }
	]
};
const moth = { roll: "1-01", name: "The Moth", cast: [{ name: "Dusk, a Moth", stats: { vig: 5, cla: 16, spi: 7, guard: 1 }, lines: [] }] };
const bell = { roll: "4-12", name: "The Bell", path: "mythic-bastionland-art/myths/4-12-bell.webp", cast: [{ name: "Clapper", stats: null, lines: ["Rings when nobody pulls it."] }] };
const quiet = { roll: "2-02", name: "The Quiet", cast: [] };
const index = {
	myths: [bell, heron, quiet, moth],
	cityQuest: { cast: [{ name: "Ada, the Gatewarden", stats: { vig: 10, cla: 11, spi: 12, guard: 3 }, lines: [] }] }
};

describe("castActor", () => {
	const of = { key: "1-03", name: "The Heron", page: 32, img: heron.path };

	it("makes an NPC from the printed stat block, wearing the Myth's picture", () => {
		const actor = castActor(heron.cast[0], of, 100, words);
		expect(actor).toMatchObject({
			name: "Wade",
			type: "npc",
			img: heron.path,
			prototypeToken: { texture: { src: heron.path } },
			system: { epithet: "the Grey Heron", virtues: { vig: { value: 12, max: 12 } }, guard: { value: 4, max: 4 }, armour: 1 },
			sort: 100
		});
		expect(actor.items).toEqual([expect.objectContaining({ type: "weapon", name: "Beak" })]);
	});

	it("marks them as the Myth's, so dragged into the world they join its Cast", () => {
		expect(castActor(heron.cast[0], of, 100, words).flags).toEqual({ [SYSTEM_ID]: { cast: { myth: "1-03", from: "Wade, the Grey Heron" } } });
	});

	it("notes their traits, then the Cast they're in and its page", () => {
		expect(castActor(heron.cast[0], of, 100, words).system.notes).toBe("<p>Stands very still.</p><p>Of the Cast of the Heron (p32).</p>");
	});

	it("adds what the book says about the whole Cast after it", () => {
		expect(castActor(heron.cast[0], { ...of, note: "All of them fear frogs." }, 100, words).system.notes)
			.toBe("<p>Stands very still.</p><p>Of the Cast of the Heron (p32).</p><p>All of them fear frogs.</p>");
	});

	it("makes a Structure of one with only GD that counts as one", () => {
		expect(castActor(heron.cast[1], of, 200, words)).toMatchObject({ type: "structure", system: { guard: { value: 8, max: 8 }, armour: 3 } });
	});

	it("leaves the picture to the default without one", () => {
		const actor = castActor(moth.cast[0], { key: "1-01", name: "The Moth", page: 30 }, 100, words);
		expect(actor).not.toHaveProperty("img");
		expect(actor).not.toHaveProperty("prototypeToken");
	});
});

describe("fieldedAsWarband", () => {
	const list = { "1-03": [fingerprint("Reed Spears")] };

	it("knows one listed under their Myth, by the name before the comma", () => {
		expect(fieldedAsWarband("1-03", "Reed Spears", list)).toBe(true);
		expect(fieldedAsWarband("1-03", "Reed  Spears", list)).toBe(true);
	});

	it("leaves another name, the same name in another Cast, and Casts with none listed", () => {
		expect(fieldedAsWarband("1-03", "Reed Bows", list)).toBe(false);
		expect(fieldedAsWarband("1-04", "Reed Spears", list)).toBe(false);
		expect(fieldedAsWarband(CITY_CAST, "Reed Spears", list)).toBe(false);
	});

	it("lists one each in the Catacomb, the Mist, the Tree and the Rock", () => {
		expect(Object.keys(WARBAND_CAST)).toEqual(["5-04", "6-01", "6-06", "6-12"]);
		for (const prints of Object.values(WARBAND_CAST)) {
			expect(prints).toEqual([[expect.any(Number), expect.stringMatching(/^[0-9a-z]{12}$/)]]);
		}
	});

	it("leaves the rest of a listed Myth's Cast as they're printed", () => {
		const of = { key: "5-04", name: "The Marsh", page: pageOf("5-04") };
		expect(castActor({ name: "Reed Spears, of the Marsh", stats: null, lines: [] }, of, 100, words).system.scale).toBe("individual");
	});
});

describe("mythCastFolders", () => {
	it("puts each Myth with a Cast in a folder of its own, inside one per d6, in roll order", () => {
		const folders = mythCastFolders(index, words);
		expect(folders.map((folder) => folder.name)).toEqual(["Group 1", "Group 4"]);
		const [first, fourth] = folders;
		expect(first.documents).toEqual([]);
		expect(first.folders.map((folder) => [folder.name, folder.sort])).toEqual([["The Moth", 100], ["The Heron", 300]]);
		expect(first.folders[1].documents.map((actor) => actor.name)).toEqual(["Wade", "The Stilt Tower"]);
		expect(fourth.folders.map((folder) => folder.name)).toEqual(["The Bell"]);
	});

	it("notes each Myth's own page", () => {
		const [first] = mythCastFolders(index, words);
		expect(first.folders[1].documents[0].system.notes).toContain(`(p${pageOf("1-03")})`);
	});

	it("keeps a Cast entry printed without stats, as the GM Toolkit offers it", () => {
		const [, fourth] = mythCastFolders(index, words);
		expect(fourth.folders[0].documents[0]).toMatchObject({ name: "Clapper", type: "npc", img: bell.path });
	});

	it("names a Myth whose name wasn't read by its roll", () => {
		const [first] = mythCastFolders({ myths: [{ ...moth, name: "" }] }, words);
		expect(first.folders[0].name).toBe("Myth 1-01");
	});

	it("has nothing without an index", () => {
		expect(mythCastFolders(null, words)).toEqual([]);
		expect(mythCastFolders({ myths: [quiet] }, words)).toEqual([]);
	});
});

describe("cityCastActors", () => {
	it("makes the City Quest's Cast, marked as the City Quest's", () => {
		const city = cityCastActors(index, words);
		expect(city).toEqual([expect.objectContaining({ name: "Ada", flags: { [SYSTEM_ID]: { cast: { myth: CITY_CAST, from: "Ada, the Gatewarden" } } } })]);
		expect(city[0].system.notes).toContain(`Of the Cast of the City Quest (p${CITY_QUEST_PAGES.cast}).`);
		expect(cityCastActors(null, words)).toEqual([]);
	});
});

describe("countDocuments", () => {
	it("counts every actor, however deep", () => {
		expect(countDocuments(mythCastFolders(index, words))).toBe(4);
		expect(countDocuments([{ documents: [{}], folders: mythCastFolders(index, words) }])).toBe(5);
	});
});

describe("documentsIn", () => {
	it("gathers every actor, however deep", () => {
		const folders = [{ documents: [{ name: "a" }], folders: [{ documents: [{ name: "b" }], folders: [{ documents: [{ name: "c" }] }] }] }];
		expect(documentsIn(folders).map(({ name }) => name)).toEqual(["a", "b", "c"]);
	});
});

describe("castNotes", () => {
	it("keys each Cast's note as a Cast actor's flag names its Cast, leaving out Casts without one", () => {
		const notes = castNotes({ myths: [{ ...heron, castNote: "All of them fear frogs." }, moth], cityQuest: { cast: [], castNote: "Sworn to the gate." } });
		expect([...notes]).toEqual([["1-03", "All of them fear frogs."], [CITY_CAST, "Sworn to the gate."]]);
		expect(castNotes(null).size).toBe(0);
	});
});

describe("castDetailUpdates", () => {
	const npc = (scale, notes) => ({ type: "npc", system: { scale, notes } });
	const swarm = { system: { scale: "swarm" } };

	it("gives a swarm brought in before its scale, and the Cast's note at the foot of the notes", () => {
		expect(castDetailUpdates(npc("individual", "<p>Bites.</p>"), swarm, "Bats & more.")).toEqual({
			"system.scale": "swarm",
			"system.notes": "<p>Bites.</p><p>Bats &amp; more.</p>"
		});
	});

	it("gives a Warband brought in before the book's word on it was kept", () => {
		expect(castDetailUpdates(npc("individual", ""), { system: { scale: "warband" } }, null)).toEqual({ "system.scale": "warband" });
		expect(castDetailUpdates(npc("swarm", ""), { system: { scale: "warband" } }, null)).toBeNull();
	});

	it("gives one of the Cast that fights on through a Mortal Wound that mark, once", () => {
		const corpse = { type: "npc", system: { scale: "individual", notes: "", fightsOn: false } };
		expect(castDetailUpdates(corpse, { system: { scale: "individual", fightsOn: true } }, null)).toEqual({ "system.fightsOn": true });
		expect(castDetailUpdates({ ...corpse, system: { ...corpse.system, fightsOn: true } }, { system: { scale: "individual", fightsOn: true } }, null)).toBeNull();
	});

	it("leaves a scale the GM has set, a note already there, and a Cast with none", () => {
		expect(castDetailUpdates(npc("warband", "<p>Bats &amp; more.</p>"), swarm, "Bats & more.")).toBeNull();
		expect(castDetailUpdates(npc("individual", ""), { system: { scale: "individual" } }, null)).toBeNull();
		expect(castDetailUpdates({ type: "structure", system: { notes: "" } }, swarm, "")).toBeNull();
	});
});

describe("eitherUpdates", () => {
	const weapon = (name, either = "", id = name) => ({ id, type: "weapon", name, system: { either } });

	it("marks the attacks printed with \"or\" on a Cast member brought in before", () => {
		const items = [weapon("Pound", "", "p1"), weapon("Sweep", "", "s1"), weapon("Bite", "", "b1"), { id: "m1", type: "armour", name: "Pound", system: {} }];
		const printed = [weapon("Pound", "Pound"), weapon("Sweep", "Pound"), weapon("Bite")];
		expect(eitherUpdates(items, printed)).toEqual([
			{ _id: "p1", "system.either": "Pound" },
			{ _id: "s1", "system.either": "Pound" }
		]);
	});

	it("leaves weapons already marked, renamed or taken away", () => {
		const printed = [weapon("Pound", "Pound"), weapon("Sweep", "Pound")];
		expect(eitherUpdates([weapon("Pound", "Pound", "p1"), weapon("Great sweep", "", "s1")], printed)).toEqual([]);
	});
});

describe("fightsOnByBook", () => {
	const list = { "1-03": [fingerprint("Wade")] };

	it("knows one listed under their Myth, by the name before the comma, and nobody else", () => {
		expect(fightsOnByBook("1-03", "Wade", list)).toBe(true);
		expect(fightsOnByBook("1-03", "Reed Spears", list)).toBe(false);
		expect(fightsOnByBook("1-04", "Wade", list)).toBe(false);
	});

	it("lists the Rotting Corpse alone, by fingerprint", () => {
		expect(Object.keys(FIGHTS_ON_CAST)).toEqual(["1-10"]);
		expect(FIGHTS_ON_CAST["1-10"]).toEqual([[expect.any(Number), expect.stringMatching(/^[0-9a-z]{12}$/)]]);
	});

	it("marks only a listed one as fighting on", () => {
		const of = { key: "1-10", name: "The Corpse", page: pageOf("1-10") };
		expect(castActor({ name: "Somebody Else, of the Grave", stats: null, lines: [] }, of, 100, words).system.fightsOn).toBeUndefined();
	});
});

describe("castEntryFor", () => {
	it("finds the stat block a Cast member was made from, in a Myth's Cast or the City Quest's", () => {
		expect(castEntryFor(index, { myth: "1-03", from: "Wade, the Grey Heron" })).toBe(heron.cast[0]);
		expect(castEntryFor(index, { myth: CITY_CAST, from: "Ada, the Gatewarden" })).toBe(index.cityQuest.cast[0]);
	});

	it("finds nothing for a name or a Myth the index doesn't hold", () => {
		expect(castEntryFor(index, { myth: "1-03", from: "Nobody" })).toBeNull();
		expect(castEntryFor(index, { myth: "6-06", from: "Wade, the Grey Heron" })).toBeNull();
		expect(castEntryFor(index, null)).toBeNull();
	});
});

describe("rangedUpdates", () => {
	const weapon = (name, ranged, id = name) => ({ id, type: "weapon", name, system: { ranged } });

	it("marks the bows a Cast member brought in before has, and nothing else", () => {
		const items = [weapon("Shortbow", false, "b1"), weapon("Axe", false, "a1"), weapon("Sling", true, "s1")];
		const printed = [weapon("Shortbow", true), weapon("Axe", false), weapon("Sling", true)];
		expect(rangedUpdates(items, printed)).toEqual([{ _id: "b1", "system.ranged": true }]);
	});
});

describe("leaderLineUpdates", () => {
	const entry = {
		name: "Lantern Militia, led by Odrin",
		stats: { vig: 10, cla: 10, spi: 7, guard: 3 },
		lines: ["Spear (d8 long)", "Ordin has a crossbow (2d8) and a grudge against the reeve."]
	};
	const printed = castActor(entry, { key: "6-01", name: "The Fog", page: pageOf("6-01") }, 100, words);
	const weapon = (name, damage, id) => ({ id, type: "weapon", name, system: { damage } });
	/** The Militia as the stat block was read before its leader's line was the leader's. */
	const before = (notes = "<p>a grudge against the reeve.</p><p>Of the Cast of the Fog (p1).</p>", items = [weapon("Spear", "d8", "s1"), weapon("Ordin has a crossbow", "2d8", "c1")]) =>
		({ type: "npc", system: { notes }, items });

	it("takes away the weapon read off the leader's line and keeps the line whole in its place", () => {
		expect(leaderLineUpdates(before(), entry, printed, { attackName: "Attack" })).toEqual({
			remove: ["c1"],
			update: { "system.notes": "<p>Ordin has a crossbow (2d8) and a grudge against the reeve.</p><p>Of the Cast of the Fog (p1).</p>" }
		});
	});

	it("adds the line where what was left of it is gone, and keeps a weapon the Referee changed", () => {
		const changed = before("<p>My own notes.</p>", [weapon("Ordin has a crossbow", "d10", "c1")]);
		expect(leaderLineUpdates(changed, entry, printed)).toEqual({
			remove: [],
			update: { "system.notes": "<p>My own notes.</p><p>Ordin has a crossbow (2d8) and a grudge against the reeve.</p>" }
		});
	});

	it("owes nothing once mended, nor to a group with no leader's line", () => {
		expect(leaderLineUpdates(before(printed.system.notes, [weapon("Spear", "d8", "s1")]), entry, printed)).toBeNull();
		expect(leaderLineUpdates(before(), { ...entry, name: "Lantern Militia" }, printed)).toBeNull();
		expect(leaderLineUpdates(before(), null, printed)).toBeNull();
	});
});

describe("leaderLineUpdates, a Feat of theirs", () => {
	it("takes a Feat read off the line with its weapon, and leaves one the group has", () => {
		const entry = { name: "Lanterns, Brina, Odo", stats: { vig: 10, cla: 10, spi: 7, guard: 3 }, lines: ["Knife (d6), can Smite", "Brina has a buckler (d4, A1), can Focus."] };
		const printed = castActor(entry, { key: "6-01", name: "The Fog", page: pageOf("6-01") }, 100, words);
		const made = (items) => ({ type: "npc", system: { notes: printed.system.notes, feats: { smite: true, focus: true, deny: false } }, items });
		const buckler = { id: "b1", type: "weapon", name: "Brina has a buckler", system: { damage: "d4" } };
		expect(leaderLineUpdates(made([buckler]), entry, printed)).toEqual({ remove: ["b1"], update: { "system.feats.focus": false } });
		// With the weapon gone already, a Feat is the Referee's own choice.
		expect(leaderLineUpdates(made([]), entry, printed)).toBeNull();
	});
});

describe("withWholeCast", () => {
	const knight = { name: "Tin Knight", stats: { vig: 13, cla: 5, spi: 6, guard: 4 }, lines: ["A3 (tin plate)", "Bow (d6), shield (d4)", "Creaks."] };
	const champion = { name: "Tin Champion", stats: null, lines: ["As above, but can Smite, has a tall longbow (d8)"] };

	it("gives one printed as above the scores, Armour and other attacks of the one before", () => {
		const index = { myths: [bell, { roll: "1-05", name: "The Tin", cast: [knight, champion] }] };
		const whole = withWholeCast(index);
		expect(whole.myths[1].cast).toEqual([knight, { ...champion, stats: knight.stats, lines: ["A3 (tin plate)", "Shield (d4)", ...champion.lines], asAbove: true }]);
		expect(whole.myths[0]).toBe(bell);
		expect(champion.stats).toBeNull();
		// Read a second time, there's nothing left to give.
		expect(withWholeCast(whole)).toBe(whole);
	});

	it("joins a line an older index has in two, in a Myth's Cast and the City Quest's", () => {
		const cut = { name: "Ox", stats: knight.stats, lines: ["Hook (d8)", "or stamp (d6 blast)", "Wants tea."] };
		const whole = withWholeCast({ myths: [{ roll: "1-05", cast: [cut] }], cityQuest: { cast: [cut], omens: ["One."] } });
		expect(whole.myths[0].cast[0].lines).toEqual(["Hook (d8) or stamp (d6 blast)", "Wants tea."]);
		expect(whole.cityQuest).toEqual({ cast: [{ ...cut, lines: ["Hook (d8) or stamp (d6 blast)", "Wants tea."] }], omens: ["One."] });
	});

	it("leaves an index with nothing to mend as it is", () => {
		expect(withWholeCast(index)).toBe(index);
		expect(withWholeCast(null)).toBeNull();
		const first = { myths: [{ roll: "1-05", cast: [champion] }] };
		expect(withWholeCast(first)).toBe(first);
	});
});

describe("withWholeCast, one printed as above", () => {
	const stats = { vig: 12, cla: 9, spi: 8, guard: 5 };
	const filled = (above, own) => withWholeCast({ myths: [{ roll: "1-05", cast: [{ name: "Tin Knight", stats, lines: above }, { name: "Tin Champion", stats: null, lines: own }] }] }).myths[0].cast[1];
	const linesOf = (above, own) => filled(above, own).lines.slice(0, -own.length);

	it("keeps attacks printed as one or the other that way", () => {
		const champion = filled(["Stamp (2d10) or swipe (d10 blast)"], ["As above, but can Smite"]);
		expect(champion.lines[0]).toBe("Stamp (2d10) or swipe (d10 blast)");
		expect(castBlockData(champion, "1-05").items.map(({ system }) => system.either)).toEqual(["Stamp", "Stamp"]);
		// One of a choice replaced leaves the other an attack like any other.
		expect(linesOf(["Bite (d6), stamp (2d10) or swipe (d10 blast)"], ["As above, but has a stamp (3d10)"])).toEqual(["Bite (d6), swipe (d10 blast)"]);
	});

	it("wears its own Armour, in its sentence or on a line of its own", () => {
		const champion = filled(["A3 (tin)", "Bow (d6)"], ["As above, but has A4 (gold) and can Smite"]);
		expect(champion.lines.slice(0, 2)).toEqual(["A4 (gold)", "Bow (d6)"]);
		expect(castBlockData(champion, "1-05").system).toMatchObject({ armour: 4, armourNote: "gold" });
		expect(linesOf(["A3 (tin)", "Bow (d6)"], ["As above, but slower.", "A4 (gold)"])).toEqual(["Bow (d6)"]);
		// Armour it only speaks of isn't worn.
		expect(linesOf(["A3 (tin)"], ["As above, but ignores A2"])).toEqual(["A3 (tin)"]);
	});

	it("shares an attack with no name, still read as one", () => {
		const champion = filled(["Shield (d4)", "d8 slow"], ["As above, but has axe (d10)"]);
		expect(champion.lines.slice(0, 2)).toEqual(["Shield (d4)", "D8 slow"]);
		expect(castBlockData(champion, "1-05", { attackName: "Attack" }).items.map(({ name }) => name)).toEqual(["Shield", "Attack", "Axe"]);
	});
});

describe("misreadUpdates", () => {
	const of = { key: "1-05", name: "The Tin", page: pageOf("1-05") };
	const foot = `<p>Of the Cast of the Tin (p${of.page}).</p>`;
	const track = (value) => ({ value, max: value });
	const stats = { vig: 12, cla: 9, spi: 8, guard: 5 };
	const plain = { armour: 0, armourNote: "", virtues: { vig: track(12), cla: track(9), spi: track(8) }, guard: track(5), feats: { smite: false, focus: false, deny: false }, immunity: "" };
	const owed = (entry, system, items = [], type = "npc") => misreadUpdates({ type, system: { ...plain, ...system }, items }, entry, castActor(entry, of, 100, words));

	it("takes Armour printed in words out of the notes", () => {
		const entry = { name: "Reef Hunter", stats, lines: ["Armour 1-3 (whatever the tide left)", "Net (d6)"] };
		const notes = `<p>Armour 1-3 (whatever the tide left)</p>${foot}`;
		expect(owed(entry, { notes }, [{ type: "weapon", name: "Net" }])).toEqual({ create: [], update: { "system.armour": 1, "system.armourNote": "Armour 1-3 (whatever the tide left)", "system.notes": foot } });
		// Armour the Referee has set stays, and so does the line.
		expect(owed(entry, { notes, armour: 3 }, [{ type: "weapon", name: "Net" }])).toBeNull();
	});

	it("makes an attack of dice left in the notes, on a Structure too", () => {
		const cart = { name: "The Siege Cart", stats: { vig: null, cla: null, spi: null, guard: 4 }, lines: ["A1 (structure)", "d12 trample, never tires"] };
		const before = { notes: `<p>d12 trample, never tires</p>${foot}`, armour: 1 };
		expect(owed(cart, before, [], "structure")).toEqual({
			create: [expect.objectContaining({ type: "weapon", name: "Trample" })],
			update: { "system.notes": `<p>Never tires</p>${foot}` }
		});
		// Mended once, or with the line rewritten, nothing is owed: a weapon deleted since stays deleted.
		expect(owed(cart, { ...before, notes: `<p>Never tires</p>${foot}` }, [], "structure")).toBeNull();
	});

	const names = (items) => items.map(({ name }) => name);
	const weapon = (name) => ({ type: "weapon", name });

	it("makes only the attacks each line left in the notes is owed, once", () => {
		const beast = { name: "Beast", stats, lines: ["Bite (d6)", "d8 trample", "2d6 blast", "d10 slow"] };
		const notes = `<p>d8 trample</p><p>2d6 blast</p><p>d10 slow</p>${foot}`;
		const mended = owed(beast, { notes }, [weapon("Bite")]);
		expect(names(mended.create)).toEqual(["Trample", "Attack", "Attack"]);
		expect(mended.create.map(({ system }) => system.damage)).toEqual(["d8", "2d6", "d10"]);
		expect(mended.update).toEqual({ "system.notes": foot });
		// One the Referee made by hand isn't made again, and its line stays as they left it.
		expect(names(owed(beast, { notes }, [weapon("Bite"), weapon("Trample")]).create)).toEqual(["Attack", "Attack"]);
		expect(owed(beast, { notes: `<p>d8 trample</p>${foot}` }, [weapon("Bite"), weapon("Trample")])).toBeNull();
	});

	it("takes both Armour and an attack from one line, or the attack alone where its Armour was read", () => {
		const beast = { name: "Beast", stats, lines: ["Armour 3 (tin), d8 trample, never tires"] };
		const whole = `<p>Armour 3 (tin), d8 trample, never tires</p>${foot}`;
		const mended = owed(beast, { notes: whole });
		expect(names(mended.create)).toEqual(["Trample"]);
		expect(mended.update).toEqual({ "system.armour": 3, "system.armourNote": "tin", "system.notes": `<p>never tires</p>${foot}` });
		const after = owed(beast, { notes: `<p>d8 trample, never tires</p>${foot}`, armour: 3, armourNote: "tin" });
		expect(names(after.create)).toEqual(["Trample"]);
		expect(after.update).toEqual({ "system.notes": `<p>never tires</p>${foot}` });
		expect(owed(beast, { notes: whole, armour: 5 })).toBeNull();
	});

	it("gives one printed as above no weapon twice", () => {
		const cast = [{ name: "Tin Knight", stats, lines: ["Bow (d6)"] }, { name: "Tin Champion", stats: null, lines: ["As above, but slower.", "d8 trample"] }];
		const entry = withWholeCast({ myths: [{ roll: "1-05", cast }] }).myths[0].cast[1];
		const made = { virtues: { vig: track(10), cla: track(10), spi: track(10) }, guard: track(3), notes: `<p>As above, but slower.</p><p>d8 trample</p>${foot}` };
		expect(names(owed(entry, made).create)).toEqual(["Trample", "Bow"]);
	});

	it("scores one printed as above, unless the Referee has", () => {
		const cast = [{ name: "Tin Knight", stats, lines: ["A3 (tin plate)", "Bow (d6), shield (d4)"] }, { name: "Tin Champion", stats: null, lines: ["As above, has a tall longbow (d8)"] }];
		const entry = withWholeCast({ myths: [{ roll: "1-05", cast }] }).myths[0].cast[1];
		const made = { virtues: { vig: track(10), cla: track(10), spi: track(10) }, guard: track(3), notes: `<p>As above, has a tall longbow</p>${foot}` };
		const longbow = { type: "weapon", name: "Tall longbow" };
		expect(owed(entry, made, [longbow])).toEqual({
			create: [expect.objectContaining({ name: "Shield" })],
			update: {
				"system.virtues.vig": track(12), "system.virtues.cla": track(9), "system.virtues.spi": track(8),
				"system.guard": track(5), "system.armour": 3, "system.armourNote": "tin plate"
			}
		});
		expect(owed(entry, { ...made, virtues: { ...made.virtues, vig: track(15) } }, [longbow])).toBeNull();
	});

	it("ticks every Feat for one who knows them all, unless any is ticked", () => {
		const entry = { name: "Pale Rider", stats, lines: ["Knows all Feats. Wants tea."] };
		const notes = `<p>Knows all Feats. Wants tea.</p>${foot}`;
		expect(owed(entry, { notes })).toEqual({ create: [], update: { "system.feats.smite": true, "system.feats.focus": true, "system.feats.deny": true } });
		expect(owed(entry, { notes, feats: { smite: true, focus: false, deny: false } })).toBeNull();
	});

	it("cuts an immunity down to its own note, keeping the Referee's words or their blank", () => {
		const entry = { name: "Fog", stats, lines: ["cannot be harmed", "Smells of rain. Wants tea."] };
		const notes = `<p>cannot be harmed</p><p>Smells of rain. Wants tea.</p>${foot}`;
		expect(owed(entry, { notes, immunity: "cannot be harmed Smells of rain." })).toEqual({ create: [], update: { "system.immunity": "cannot be harmed" } });
		expect(owed(entry, { notes, immunity: "Only iron harms it." })).toBeNull();
		expect(owed(entry, { notes })).toBeNull();
		// One never read before is given, as nobody can have cleared it.
		const steed = { name: "Mist Mare", stats, lines: ["Made of fog, ignores physical harm."] };
		expect(owed(steed, { notes: `<p>Made of fog, ignores physical harm.</p>${foot}` })).toEqual({ create: [], update: { "system.immunity": "Made of fog, ignores physical harm." } });
	});

	it("makes a sentence cut in two one again", () => {
		const entry = { name: "Herald", stats, lines: ["Hums (see below) whenever it rains."] };
		expect(owed(entry, { notes: `<p>Mine.</p><p>Hums (see below)</p><p>whenever it rains.</p>${foot}` })).toEqual({ create: [], update: { "system.notes": `<p>Mine.</p><p>Hums (see below) whenever it rains.</p>${foot}` } });
	});

	it("owes nothing without a stat block, or to one made into something else", () => {
		const entry = { name: "Reef Hunter", stats, lines: ["Armour 1-3 (tide)"] };
		expect(misreadUpdates({ type: "npc", system: plain, items: [] }, null, castActor(entry, of, 100, words))).toBeNull();
		expect(owed(entry, { notes: "<p>Armour 1-3 (tide)</p>" }, [], "structure")).toBeNull();
	});
});

describe("weaponNameUpdates", () => {
	const entry = {
		name: "The Heron, Keeper of Hours, Wade",
		stats: { vig: 12, cla: 14, spi: 9, guard: 4 },
		lines: ["Stands very still.", "At dusk: VIG 17 and longspear (2d6 long)", "Beak (d8), but can lift anything including his iron mallet (2d6), hums"]
	};
	const weapon = (id, name) => ({ id, type: "weapon", name, system: { damage: "2d6" } });
	const actor = (notes, ...items) => ({ type: "npc", system: { notes }, items });

	it("gives each its own name, and puts the sentence in the notes", () => {
		const before = actor("<p>Stands very still.</p><p>hums</p><p>Mine.</p>", weapon("d", "At dusk: VIG 17 and longspear"), weapon("b", "Beak"), weapon("m", "But can lift anything including his iron mallet"));
		expect(weaponNameUpdates(before, entry)).toEqual({
			items: [{ _id: "d", name: "Longspear" }, { _id: "m", name: "Iron mallet" }],
			update: { "system.notes": "<p>Stands very still.</p><p>but can lift anything including his iron mallet, hums</p><p>Mine.</p><p>At dusk: VIG 17 and longspear</p>" }
		});
	});

	it("owes nothing once mended, to a weapon the Referee renamed, or without a stat block", () => {
		expect(weaponNameUpdates(actor("", weapon("d", "Longspear"), weapon("m", "Iron mallet")), entry)).toBeNull();
		expect(weaponNameUpdates(actor("", weapon("d", "Dusk")), entry)).toBeNull();
		expect(weaponNameUpdates(actor("", weapon("d", "At dusk: VIG 17 and longspear")), null)).toBeNull();
	});
});

describe("withBorrowedAttacks", () => {
	const dawn = { name: "The Heron at Dawn, First of Three", stats: { vig: 5, cla: 16, spi: 5, guard: 5 }, lines: ["A2 (grey feathers)", "Beak (2d8), cannot be seen in mist"] };
	const dusk = { name: "The Heron at Dusk", stats: { vig: 15, cla: 16, spi: 5, guard: 7 }, lines: ["A2 (grey feathers)", "Blows against it in fog are Impaired."] };
	const list = { "1-03": [{ lacks: fingerprint("The Heron at Dusk"), from: fingerprint("The Heron at Dawn") }] };
	const herons = { myths: [bell, { roll: "1-03", name: "The Heron", cast: [dawn, dusk] }] };
	const says = { borrowed: ({ name, from }) => `${name} has none in the book, so takes that of ${from}.` };
	const line = "Beak (2d8). The Heron at Dusk has none in the book, so takes that of the Heron at Dawn.";

	it("lends whoever is printed with no attack the attacks of the one listed, after their Armour, and says so", () => {
		const mended = withBorrowedAttacks(herons, says, list);
		expect(mended.myths[1].cast[1]).toEqual({ ...dusk, lines: ["A2 (grey feathers)", line, "Blows against it in fog are Impaired."], borrowed: [line] });
		// The index it was given, and everybody else in it, stay as they were.
		expect(herons.myths[1].cast[1]).toBe(dusk);
		expect(mended.myths[0]).toBe(bell);
		expect(mended.myths[1].cast[0]).toBe(dawn);
	});

	it("arms whoever is made of them, with the words in their notes", () => {
		const [, entry] = withBorrowedAttacks(herons, says, list).myths[1].cast;
		const actor = castActor(entry, { key: "1-03", name: "The Heron", page: 32 }, 200, words);
		expect(actor.items).toMatchObject([{ type: "weapon", name: "Beak", system: { damage: "2d8" } }]);
		expect(actor.system.notes).toBe("<p>The Heron at Dusk has none in the book, so takes that of the Heron at Dawn.</p><p>Blows against it in fog are Impaired.</p><p>Of the Cast of the Heron (p32).</p>");
		expect(actor.system.feats).toEqual({ smite: false, focus: false, deny: false });
		expect(actor.system.immunity).toBeUndefined();
		expect(actor.system.inflicts).toBeUndefined();
	});

	it("lends the attack alone where it's given no words, and at the head of a block with no Armour", () => {
		const bare = { ...dusk, lines: ["Blows against it in fog are Impaired."] };
		const mended = withBorrowedAttacks({ myths: [{ roll: "1-03", cast: [dawn, bare] }] }, {}, list);
		expect(mended.myths[0].cast[1].lines).toEqual(["Beak (2d8)", "Blows against it in fog are Impaired."]);
	});

	it("keeps attacks printed as one or the other that way", () => {
		const either = { ...dawn, lines: ["A2 (grey feathers), Stamp (2d10) or swipe (d10 blast), slow to turn, spear (d8 long)"] };
		const mended = withBorrowedAttacks({ myths: [{ roll: "1-03", cast: [either, dusk] }] }, {}, list);
		expect(mended.myths[0].cast[1].borrowed).toEqual(["Stamp (2d10) or swipe (d10 blast), spear (d8 long)"]);
	});

	it("gives back the same index once mended, and where the book prints the attack itself", () => {
		const mended = withBorrowedAttacks(herons, says, list);
		expect(withBorrowedAttacks(mended, says, list)).toBe(mended);
		const printed = { myths: [{ roll: "1-03", cast: [dawn, { ...dusk, lines: ["A2 (grey feathers), Claws (d10)"] }] }] };
		expect(withBorrowedAttacks(printed, says, list)).toBe(printed);
	});

	it("leaves a Cast missing either of them, another Myth's Cast, and an index with no Myths", () => {
		const alone = { myths: [{ roll: "1-03", cast: [dusk] }] };
		expect(withBorrowedAttacks(alone, says, list)).toBe(alone);
		const elsewhere = { myths: [{ roll: "1-04", cast: [dawn, dusk] }] };
		expect(withBorrowedAttacks(elsewhere, says, list)).toBe(elsewhere);
		const unarmed = { myths: [{ roll: "1-03", cast: [{ ...dawn, lines: ["A2 (grey feathers)"] }, dusk] }] };
		expect(withBorrowedAttacks(unarmed, says, list)).toBe(unarmed);
		expect(withBorrowedAttacks(null, says, list)).toBeNull();
		expect(withBorrowedAttacks({ seers: [] }, says, list)).toEqual({ seers: [] });
	});

	it("lists one in the Hound's Cast, by fingerprint", () => {
		expect(Object.keys(BORROWED_ATTACKS)).toEqual(["5-05"]);
		const print = [expect.any(Number), expect.stringMatching(/^[0-9a-z]{12}$/)];
		expect(BORROWED_ATTACKS["5-05"]).toEqual([{ lacks: print, from: print }]);
		expect(withBorrowedAttacks(herons, says)).toBe(herons);
	});
});

describe("borrowedUpdates", () => {
	const line = "Beak (2d8). The Heron at Dusk has none in the book.";
	const entry = { name: "The Heron at Dusk", lines: ["A2 (grey feathers)", line], borrowed: [line] };
	const npc = (notes = "", items = []) => ({ type: "npc", system: { notes }, items });

	it("arms one made before the attack was lent, and adds the words to their notes", () => {
		expect(borrowedUpdates(npc("<p>Hates frogs.</p>"), entry, { attackName: "Attack" })).toEqual({
			create: [expect.objectContaining({ type: "weapon", name: "Beak", system: expect.objectContaining({ damage: "2d8" }) })],
			update: { "system.notes": "<p>Hates frogs.</p><p>The Heron at Dusk has none in the book.</p>" }
		});
	});

	it("says nothing twice", () => {
		expect(borrowedUpdates(npc("<p>The Heron at Dusk has none in the book.</p>"), entry).update).toBeNull();
	});

	it("leaves one the Referee armed, one lent nothing, and a structure", () => {
		expect(borrowedUpdates(npc("", [{ type: "weapon", name: "Talons" }]), entry)).toBeNull();
		expect(borrowedUpdates(npc(), { ...entry, borrowed: undefined })).toBeNull();
		expect(borrowedUpdates(npc(), null)).toBeNull();
		expect(borrowedUpdates({ type: "structure", system: { notes: "" }, items: [] }, entry)).toBeNull();
	});
});

describe("castBlockData", () => {
	const lists = { warbands: { "1-03": [fingerprint("Reed Spears")] }, fightsOn: { "1-03": [fingerprint("Wade")] } };
	const spears = { name: "Reed Spears, of the Marsh", stats: { vig: 10, cla: 10, spi: 10, guard: 3 }, lines: ["Spear (d8 long)"] };

	it("reads a stat block as an actor, with the marks the book gives them away from it", () => {
		expect(castBlockData(spears, "1-03", { attackName: "Attack" }, lists)).toMatchObject({ type: "npc", name: "Reed Spears", system: { scale: "warband" }, items: [{ name: "Spear" }] });
		expect(castBlockData(heron.cast[0], "1-03", {}, lists).system).toMatchObject({ scale: "individual", fightsOn: true });
	});

	it("marks nobody in another Cast, in a Myth of the Referee's own, or who is a structure", () => {
		expect(castBlockData(spears, "1-04", {}, lists).system.scale).toBe("individual");
		expect(castBlockData(spears, "own:abc", {}, lists).system.scale).toBe("individual");
		const tower = castBlockData(heron.cast[1], "1-03", {}, { warbands: { "1-03": [fingerprint("The Stilt Tower")] }, fightsOn: { "1-03": [fingerprint("The Stilt Tower")] } });
		expect(tower).toMatchObject({ type: "structure" });
		expect(tower.system.scale).toBeUndefined();
		expect(tower.system.fightsOn).toBeUndefined();
	});

	it("goes by the book's own lists unless given others", () => {
		expect(castBlockData(spears, "1-03").system.scale).toBe("individual");
	});
});
