import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	SQUIRE_EQUIPMENT,
	SQUIRE_IMAGE,
	armsBorne,
	changesGlance,
	companySize,
	glance,
	isPonyName,
	isPonyUnnamed,
	isSquireName,
	itemsGained,
	knightInSquireName,
	knightedChoice,
	knightedLooks,
	knightedVirtues,
	mayTakeSquires,
	outgrewSquires,
	ponySystem,
	squireEquipment,
	squireItems,
	squireSystem,
	squireTabs,
	squiresUnderKnights,
	stillServes
} from "../../module/rules/squires.js";

const names = { dagger: "Dagger", cudgel: "Cudgel", axe: "Axe", hatchet: "Hatchet", shortbow: "Shortbow", shield: "Shield", javelins: "Javelins" };

describe("companySize", () => {
	it("counts one Knight for each player", () => {
		expect(companySize([{ isSquire: false, players: ["a"] }, { isSquire: false, players: ["b"] }])).toBe(2);
	});

	it("counts a fallen Knight and their heir once, since one player owns both", () => {
		expect(companySize([{ isSquire: false, players: ["a"] }, { isSquire: false, players: ["a"] }, { isSquire: false, players: ["b"] }])).toBe(2);
	});

	it("leaves out Squires and Knights no player owns", () => {
		expect(companySize([{ isSquire: false, players: ["a"] }, { isSquire: true, players: ["a", "b"] }, { isSquire: false, players: [] }])).toBe(1);
	});

	it("counts a Knight shared by two players as two seats at the table", () => {
		expect(companySize([{ isSquire: false, players: ["a", "b"] }])).toBe(2);
	});
});

describe("mayTakeSquires", () => {
	it("allows Squires for a Company of 2 Knights or fewer", () => {
		expect(mayTakeSquires(1)).toBe(true);
		expect(mayTakeSquires(2)).toBe(true);
		expect(mayTakeSquires(3)).toBe(false);
	});
});

describe("outgrewSquires", () => {
	it("is true only when the Company grows past 2 Knights", () => {
		expect(outgrewSquires(2, 3)).toBe(true);
		expect(outgrewSquires(1, 4)).toBe(true);
		expect(outgrewSquires(1, 2)).toBe(false);
		expect(outgrewSquires(3, 4)).toBe(false);
		expect(outgrewSquires(3, 2)).toBe(false);
	});
});

describe("squireEquipment", () => {
	it("has one entry for each face of the d6", () => {
		expect(SQUIRE_EQUIPMENT).toHaveLength(6);
		expect(squireEquipment(4)).toMatchObject({ key: "shortbow", system: { damage: "d6", long: true, ranged: true, wooden: true } });
		expect(squireEquipment(7)).toBeNull();
	});

	it("makes the hatchet and javelins hefty, as the weapon list does", () => {
		expect(squireEquipment(3)).toMatchObject({ key: "hatchet", system: { damage: "d6", hefty: true } });
		expect(squireEquipment(6)).toMatchObject({ key: "javelins", system: { damage: "d6", hefty: true } });
	});
});

describe("squireItems", () => {
	it("gives every Squire a dagger and what they rolled, worn or wielded", () => {
		expect(squireItems(1, names)).toEqual([
			{ type: "weapon", name: "Dagger", system: { damage: "d6", equipped: true } },
			{ type: "weapon", name: "Cudgel", system: { damage: "d8", hefty: true, wooden: true, equipped: true } }
		]);
		expect(squireItems(5, names)[1]).toEqual({ type: "armour", name: "Shield", system: { kind: "shield", armour: 1, damage: "d4", wooden: true, equipped: true } });
		expect(squireItems(6, names)[1]).toEqual({ type: "weapon", name: "Javelins", system: { damage: "d6", hefty: true, quantity: { value: 3, max: 3 }, equipped: true } });
		expect(squireItems(4, names)[1].system.wooden).toBe(true);
	});

	it("hands out data Foundry can clean in place, nested parts included", () => {
		// Foundry writes into item data as it cleans it; the javelins' frozen quantity threw on Take a Squire.
		const javelins = squireItems(6, names)[1].system;
		expect(Object.isFrozen(javelins.quantity)).toBe(false);
		javelins.quantity.value = 2;
		expect(squireItems(6, names)[1].system.quantity.value).toBe(3);
	});
});

describe("squireSystem", () => {
	it("sets the rolled Virtues, 1GD, and no Glory", () => {
		expect(squireSystem({ vig: 7, cla: 12, spi: 2 })).toEqual({
			isSquire: true,
			virtues: { vig: { value: 7, max: 7 }, cla: { value: 12, max: 12 }, spi: { value: 2, max: 2 } },
			guard: { value: 1, max: 1 },
			glory: 0
		});
	});
});

describe("ponySystem", () => {
	it("is the pony the book gives Squires", () => {
		expect(ponySystem()).toEqual({
			virtues: { vig: { value: 7, max: 7 }, cla: { value: 7, max: 7 }, spi: { value: 2, max: 2 } },
			guard: { value: 2, max: 2 }
		});
	});
});

describe("knightedVirtues", () => {
	it("raises each Virtue by its d6, current and maximum, up to 19", () => {
		const virtues = { vig: { value: 4, max: 8 }, cla: { value: 12, max: 12 }, spi: { value: 16, max: 17 } };
		expect(knightedVirtues(virtues, { vig: 3, cla: 6, spi: 5 })).toEqual({
			vig: { value: 7, max: 11 },
			cla: { value: 18, max: 18 },
			spi: { value: 19, max: 19 }
		});
	});
});

describe("knightedLooks", () => {
	const blank = "icons/svg/mystery-man.svg";
	const looks = (img, token) => ({ img, prototypeToken: { texture: { src: token } } });

	it("takes the Squire's portrait off a new Knight, Token and all", () => {
		expect(knightedLooks(looks(SQUIRE_IMAGE, SQUIRE_IMAGE), blank)).toEqual({ img: blank, "prototypeToken.texture.src": blank });
	});

	it("keeps pictures the player chose", () => {
		expect(knightedLooks(looks("art/sir-hew.webp", "art/sir-hew-token.webp"), blank)).toEqual({});
		expect(knightedLooks(looks("art/sir-hew.webp", SQUIRE_IMAGE), blank)).toEqual({ "prototypeToken.texture.src": blank });
	});
});

describe("squireTabs", () => {
	const page = { id: "squire" };
	// The rail as the Knight sheet declares it: a page a Squire has no use for says so itself.
	const knightRail = [
		{ id: "knight", squire: false },
		{ id: "property", squire: false },
		{ id: "seer", squire: false },
		{ id: "chronicle" }
	];

	it("leads with the Squire's page and keeps the Chronicle", () => {
		expect(squireTabs(knightRail, page).map((tab) => tab.id)).toEqual(["squire", "chronicle"]);
	});

	it("drops the Knight's page, their Property page and their Seer", () => {
		const ids = squireTabs(knightRail, page).map((tab) => tab.id);
		for (const id of ["knight", "property", "seer"]) expect(ids).not.toContain(id);
	});

	// The fact lives on the tab table, so a page added to the rail is a Squire's
	// unless it says otherwise there.
	it("reads that off the Knight sheet's own rail", () => {
		const rail = readFileSync(join(import.meta.dirname, "../../module/sheets/KnightSheet.js"), "utf8");
		for (const id of ["knight", "property", "seer"]) {
			expect(rail, `the ${id} page is marked as no Squire's`).toMatch(new RegExp(`id: "${id}",[^\\n]*squire: false`));
		}
	});

	it("keeps a page the reader is shown, such as Settings, and leaves out one they aren't", () => {
		expect(squireTabs([...knightRail, { id: "settings" }], page).map((tab) => tab.id)).toEqual(["squire", "chronicle", "settings"]);
		expect(squireTabs(knightRail, page).map((tab) => tab.id)).not.toContain("settings");
	});
});

describe("isPonyName", () => {
	it("knows the name a pony was made with, whoever its Squire was then", () => {
		expect(isPonyName("Noel’s Pony", "{name}’s Pony")).toBe(true);
		expect(isPonyName("Squire to Thurstan’s Pony", "{name}’s Pony")).toBe(true);
	});

	it("leaves a name of its own alone", () => {
		expect(isPonyName("Bramble", "{name}’s Pony")).toBe(false);
		expect(isPonyName("’s Pony", "{name}’s Pony")).toBe(false);
	});
});

describe("isSquireName", () => {
	it("knows the name a Squire was given, whoever they served", () => {
		expect(isSquireName("Squire to Eve", "Squire to {knight}")).toBe(true);
		expect(isSquireName("  squire to Sir Bardolf ", "Squire to {knight}")).toBe(true);
	});

	it("leaves a name of their own alone", () => {
		expect(isSquireName("Wat", "Squire to {knight}")).toBe(false);
		expect(isSquireName("Squire to", "Squire to {knight}")).toBe(false);
		expect(isSquireName("Eve", "{knight}")).toBe(false);
	});

	it("reads a template with words after the Knight too", () => {
		expect(isSquireName("Eve's Squire", "{knight}'s Squire")).toBe(true);
	});
});

describe("knightedChoice", () => {
	const blank = "icons/svg/mystery-man.svg";
	const lantern = { roll: "1-01", name: "The Lantern Knight", path: "art/lantern.webp", token: "art/lantern-token.webp" };
	const seer = { name: "The Glass Seer", path: "art/glass.webp", lines: ["Sees through walls"] };

	it("names the Knight and the Seer who knighted them, and nothing about their scores", () => {
		const update = knightedChoice({ img: blank, tokenImg: blank }, lantern, seer, blank);
		expect(update["system.knightType"]).toBe("Lantern");
		expect(update["system.seer"]).toBe("The Glass Seer");
		expect(update["system.seerImg"]).toBe("art/glass.webp");
		expect(Object.keys(update).some((key) => /virtues|guard|glory|age/.test(key))).toBe(false);
	});

	it("takes the Knight's pictures only over a stand-in", () => {
		expect(knightedChoice({ img: blank, tokenImg: SQUIRE_IMAGE }, lantern, seer, blank)).toMatchObject({
			img: "art/lantern.webp",
			"prototypeToken.texture.src": "art/lantern-token.webp"
		});
		const own = knightedChoice({ img: "me.webp", tokenImg: "my-token.webp" }, lantern, seer, blank);
		expect(own).not.toHaveProperty("img");
		expect(own).not.toHaveProperty(["prototypeToken.texture.src"]);
	});

	it("changes nothing for a Knight the book hasn't been imported for", () => {
		expect(knightedChoice({ img: blank, tokenImg: blank }, null, null, blank)).toEqual({});
	});
});

describe("itemsGained", () => {
	const kit = ["Dagger", "Torches", "Rope", "Dry rations", "Camping gear"];
	const knight = [
		{ type: "weapon", name: "Longsword" },
		{ type: "armour", name: "Shield" },
		{ type: "ability", name: "Glow" },
		{ type: "weapon", name: "Dagger" },
		{ type: "gear", name: "Torches" },
		{ type: "gear", name: "Rope" }
	];

	it("adds the Knight's own things even where the Squire has one alike, and only the kit they lack", () => {
		const carried = [{ type: "weapon", name: "dagger" }, { type: "armour", name: "Shield" }, { type: "gear", name: "Rope" }];
		expect(itemsGained(knight, carried, kit).map((item) => item.name)).toEqual(["Longsword", "Shield", "Glow", "Torches"]);
	});
});

describe("stillServes", () => {
	it("holds while they're a living Squire serving this Knight, or nobody in particular", () => {
		expect(stillServes({ isSquire: true, serves: "Actor.k1" }, "Actor.k1")).toBe(true);
		expect(stillServes({ isSquire: true, serves: "" }, "Actor.k1")).toBe(true);
	});

	it("lets go of one Knighted since, or now serving another Knight", () => {
		expect(stillServes({ isSquire: false, serves: "" }, "Actor.k1")).toBe(false);
		expect(stillServes({ isSquire: true, serves: "Actor.k2" }, "Actor.k1")).toBe(false);
		expect(stillServes(null, "Actor.k1")).toBe(false);
	});

	it("lets go of the Slain, unless the dead are wanted too", () => {
		const dead = { isSquire: true, serves: "Actor.k1", slain: true };
		expect(stillServes(dead, "Actor.k1")).toBe(false);
		expect(stillServes(dead, "Actor.k1", { living: false })).toBe(true);
	});
});

describe("armsBorne", () => {
	const knight = { heraldry: "worlds/w/heraldry/knight.webp" };

	it("shows a Squire who has painted none the arms of the Knight they serve", () => {
		expect(armsBorne({ isSquire: true, heraldry: "" }, knight)).toEqual({ src: knight.heraldry, shape: "", inherited: true });
	});

	it("shows the arms on the shield of whoever's they are", () => {
		const kite = { ...knight, heraldryShape: "kite" };
		expect(armsBorne({ isSquire: true, heraldry: "", heraldryShape: "round" }, kite).shape).toBe("kite");
		expect(armsBorne({ isSquire: true, heraldry: "own.webp", heraldryShape: "round" }, kite).shape).toBe("round");
		expect(armsBorne({ isSquire: true, heraldry: "", heraldryShape: "round" }, { heraldry: "", heraldryShape: "kite" }).shape).toBe("round");
	});

	it("shows a Squire's own arms once painted", () => {
		expect(armsBorne({ isSquire: true, heraldry: "own.webp" }, knight)).toEqual({ src: "own.webp", shape: "", inherited: false });
	});

	it("leaves a Squire blank when their Knight has painted none, or they serve nobody", () => {
		expect(armsBorne({ isSquire: true, heraldry: "" }, { heraldry: "" })).toEqual({ src: "", shape: "", inherited: false });
		expect(armsBorne({ isSquire: true }, null)).toEqual({ src: "", shape: "", inherited: false });
	});

	it("never lends a Knight anyone's arms, so a Knighted Squire with none goes blank", () => {
		expect(armsBorne({ isSquire: false, heraldry: "" }, knight)).toEqual({ src: "", shape: "", inherited: false });
		expect(armsBorne({ heraldry: "own.webp" }, knight)).toEqual({ src: "own.webp", shape: "", inherited: false });
	});
});

describe("glance", () => {
	const pony = { ...ponySystem(), armour: 0, conditions: {} };

	it("gives each score as it stands, Virtues then GD, and their Armour", () => {
		expect(glance(pony)).toEqual({
			scores: [
				{ key: "vig", value: 7, max: 7 },
				{ key: "cla", value: 7, max: 7 },
				{ key: "spi", value: 2, max: 2 },
				{ key: "guard", value: 2, max: 2 }
			],
			armour: 0,
			conditions: []
		});
		expect(glance({ ...pony, armour: 1 }).armour).toBe(1);
	});

	it("keeps what a harmed score stands at apart from its full", () => {
		const harmed = { ...pony, virtues: { ...pony.virtues, vig: { value: 3, max: 7 } } };
		expect(glance(harmed).scores[0]).toEqual({ key: "vig", value: 3, max: 7 });
	});

	it("names only the conditions that are on, the marked ones first, as the sheet lists them", () => {
		const conditions = { impaired: true, exhausted: false, mounted: true, wounded: true, fatigued: false, slain: false };
		expect(glance({ ...pony, conditions }).conditions).toEqual(["wounded", "mounted", "impaired"]);
	});

	it("reads someone with nothing written as all noughts, rather than failing", () => {
		expect(glance(null)).toEqual({ scores: ["vig", "cla", "spi", "guard"].map((key) => ({ key, value: 0, max: 0 })), armour: 0, conditions: [] });
	});
});

describe("isPonyUnnamed", () => {
	const templates = { pony: "{name}’s Pony", squire: "Squire to {knight}" };
	const noels = ["Noel", "Noel"];

	it("knows a pony by the name the system gave it, whatever its Squire is called since", () => {
		expect(isPonyUnnamed("Noel’s Pony", "Noel’s Pony", ["Tam", "Tam"], templates)).toBe(true);
	});

	it("leaves a name somebody gave it, though it ends as a given one does", () => {
		expect(isPonyUnnamed("Old Tom’s Pony", "Noel’s Pony", noels, templates)).toBe(false);
		expect(isPonyUnnamed("Old Tom’s Pony", undefined, noels, templates)).toBe(false);
		expect(isPonyUnnamed("Biscuit", undefined, noels, templates)).toBe(false);
	});

	it("knows one from before the name given was kept by its Squire's name now, or the one every Squire was made with", () => {
		expect(isPonyUnnamed("Noel’s Pony", undefined, noels, templates)).toBe(true);
		expect(isPonyUnnamed("Squire to Eve’s Pony", undefined, noels, templates)).toBe(true);
		expect(isPonyUnnamed("Eve’s Squire’s Pony", undefined, ["Squire to Eve", "Eve’s Squire"], templates)).toBe(true);
	});
});

describe("knightInSquireName", () => {
	it("gives the Knight a Squire is still named for", () => {
		expect(knightInSquireName("Squire to Eve", "Squire to {knight}")).toBe("Eve");
		expect(knightInSquireName("  squire to Eve the Silk Knight ", "Squire to {knight}")).toBe("Eve the Silk Knight");
		expect(knightInSquireName("Écuyer de Eve, fidèle", "Écuyer de {knight}, fidèle")).toBe("Eve");
	});

	it("gives none for a Squire with a name of their own", () => {
		expect(knightInSquireName("Noel", "Squire to {knight}")).toBe("");
		expect(knightInSquireName("Squire to", "Squire to {knight}")).toBe("");
		expect(knightInSquireName("", "Squire to {knight}")).toBe("");
		// A name that only begins as the wording does.
		expect(knightInSquireName("Squire Tobias", "Squire to {knight}")).toBe("");
	});
});

describe("changesGlance", () => {
	it("is so for a score, the Armour, a marked condition, or the steed ridden", () => {
		for (const system of [{ virtues: { vig: { value: 3 } } }, { guard: { value: 0 } }, { armour: 1 }, { wounded: true }, { mounted: false }, { slain: true }, { steed: "Actor.pony" }]) {
			expect(changesGlance({ system }), JSON.stringify(system)).toBe(true);
		}
	});

	it("isn't for what a glance doesn't show", () => {
		expect(changesGlance({ system: { notes: "<p>Met a Seer</p>", glory: 2, age: "mature" } })).toBe(false);
		expect(changesGlance({ name: "Tam" })).toBe(false);
		expect(changesGlance({ flags: { core: {} } })).toBe(false);
		expect(changesGlance(undefined)).toBe(false);
	});
});

describe("squiresUnderKnights", () => {
	const knight = (uuid, squire = "") => ({ actor: { uuid, system: { isSquire: false, serves: "", squire } } });
	const squire = (uuid, serves) => ({ actor: { uuid, system: { isSquire: true, serves } } });

	it("puts each Squire under the Knight they serve, the Knights in the order they came", () => {
		const [a, b, sa, sb] = [knight("a"), knight("b"), squire("sa", "a"), squire("sb", "b")];
		expect(squiresUnderKnights([sb, a, sa, b])).toEqual([{ rider: a, squires: [sa] }, { rider: b, squires: [sb] }]);
	});

	it("puts a Squire only their Knight's sheet names under them too", () => {
		const [a, sa] = [knight("a", "sa"), squire("sa", "")];
		expect(squiresUnderKnights([a, sa])).toEqual([{ rider: a, squires: [sa] }]);
	});

	it("leaves a Squire alone whose Knight isn't riding, or who serves another Squire", () => {
		const [a, lone, odd] = [knight("a"), squire("lone", "gone"), squire("odd", "lone")];
		expect(squiresUnderKnights([lone, a, odd])).toEqual([
			{ rider: lone, squires: [] },
			{ rider: a, squires: [] },
			{ rider: odd, squires: [] }
		]);
	});
});
