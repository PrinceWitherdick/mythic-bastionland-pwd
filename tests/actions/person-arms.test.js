import { beforeEach, describe, expect, it, vi } from "vitest";

// What the Arms & Goods compendium holds. Invented, so no book text lives in the repository.
let pack = [];
vi.mock("../../module/book-art/goods-folders.js", () => ({
	GOODS_PACKS: { items: { name: "arms" }, actors: { name: "hirelings" } },
	goodsDocuments: vi.fn(async (_pack, { type }) => pack.filter((item) => item.type === type)),
	// A compendium's list has an id as `_id`, and only what's asked for of the rest.
	goodsIndex: vi.fn(async ({ name }, fields = []) => pack.filter((item) => (item.type === "npc") === (name === "hirelings")).map((item) => ({
		_id: item.id,
		type: item.type,
		name: item.name,
		system: Object.fromEntries(fields.map((field) => field.split(".")[1]).map((key) => [key, item.system[key]]))
	})))
}));
// A person of the book's with a Guard and no Virtues of their own, or with those given.
const folk = (name, guard, score = 10) => ({
	type: "npc",
	id: name.toLowerCase(),
	name,
	system: { scale: "individual", guard: { value: guard, max: guard }, virtues: Object.fromEntries(["vig", "cla", "spi"].map((key) => [key, { value: score, max: score }])) }
});
// The dice only the GMs see are hex-lore.js's; here only what they're asked for, and what's made of them.
vi.mock("../../module/actions/hex-lore.js", () => ({
	throwForGms: vi.fn(async (formula) => ({ formula, dice: [12, 6, 1, 1, 7, 3].map((total) => ({ total })) }))
}));
vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key.split(".")[1].toUpperCase() }));
// A thing's tags are items.js's; here only that its name isn't said twice.
vi.mock("../../module/actions/items.js", () => ({ itemTags: (item) => item.tags }));

const stored = new Map();
const registered = new Map();
globalThis.game = {
	settings: {
		register: (_system, key, config) => registered.set(key, config),
		get: (_system, key) => (stored.has(key) ? stored.get(key) : registered.get(key)?.default),
		set: async (_system, key, value) => stored.set(key, value)
	}
};

const { armsLimit, armsText, bookArms, bookHolds, carries, registerPersonArmsSettings, rollPersonVirtues, setArmsLimit, setCarries } = await import("../../module/actions/person-arms.js");
const { goodsDocuments } = await import("../../module/book-art/goods-folders.js");
const { throwForGms } = await import("../../module/actions/hex-lore.js");

beforeEach(() => {
	stored.clear();
	registered.clear();
	registerPersonArmsSettings();
	pack = [
		{ type: "weapon", name: "Greatblade", tags: ["2d10", "Long"], system: { rarity: "rare" } },
		{ type: "weapon", name: "Pike", tags: ["d10", "Long"], system: { rarity: "common" } },
		{ type: "weapon", name: "Cudgel", tags: ["d6"], system: { rarity: "common" } },
		{ type: "armour", name: "Targe", tags: ["Targe", "d4", "A1"], system: { rarity: "common" } },
		{ type: "gear", name: "Twine", tags: [], system: { rarity: "common" } },
		folk("Watchman", 3),
		folk("Porter", 2),
		folk("Goat", 1, 5)
	];
});

describe("what Roll a Person remembers of a person's arms", () => {
	it("is kept by each browser: no box ticked, and common things, until they say otherwise", async () => {
		expect([...registered.values()].every(({ scope, config }) => scope === "client" && config === false)).toBe(true);
		expect([carries("virtues"), carries("guard"), carries("weapon"), carries("armour"), armsLimit()]).toEqual([false, false, false, false, "common"]);
		await setCarries("armour", true);
		await setCarries("virtues", true);
		await setCarries("guard", true);
		await setArmsLimit("uncommon");
		expect([carries("virtues"), carries("guard"), carries("weapon"), carries("armour"), armsLimit()]).toEqual([true, true, false, true, "uncommon"]);
		await setArmsLimit("anything");
		expect(armsLimit()).toBe("common");
	});
});

describe("a person's Virtues", () => {
	it("are rolled on a d12 and a d6 each, where only the GMs see the dice, and come back in a few words", async () => {
		expect(await rollPersonVirtues()).toBe("VIG 18, CLA 2, SPI 10");
		expect(throwForGms).toHaveBeenCalledWith("1d12+1d6 + 1d12+1d6 + 1d12+1d6");
	});
});

describe("the book's weapons and armour in words", () => {
	it("names each with its tags after it, without one that only says its name again", () => {
		expect(armsText(pack[1])).toBe("Pike (d10, Long)");
		expect(armsText(pack[3])).toBe("Targe (d4, A1)");
		expect(armsText({ name: "Twine", tags: [] })).toBe("Twine");
	});

	it("lists those of one type, the commonest first, each with its rarity", async () => {
		expect(await bookArms("weapon")).toEqual([
			{ text: "Cudgel (d6)", rarity: "common" },
			{ text: "Pike (d10, Long)", rarity: "common" },
			{ text: "Greatblade (2d10, Long)", rarity: "rare" }
		]);
		expect(await bookArms("armour")).toEqual([{ text: "Targe (d4, A1)", rarity: "common" }]);
	});

	it("lists none before Import PDF has filled the compendium", async () => {
		pack = [];
		expect(await bookArms("weapon")).toEqual([]);
	});
});

describe("what the book's compendiums have for a person", () => {
	beforeEach(() => {
		vi.mocked(goodsDocuments).mockClear();
	});

	it("is told from their lists alone, with the hirelings' Guard, opening nothing in them", async () => {
		expect(await bookHolds()).toEqual({
			types: ["guard", "weapon", "armour"],
			guards: [{ key: "porter", name: "Porter", guard: 2 }, { key: "watchman", name: "Watchman", guard: 3 }]
		});
		expect(goodsDocuments).not.toHaveBeenCalled();
	});

	it("is only what they hold any of", async () => {
		pack = pack.filter(({ type }) => type !== "weapon" && type !== "npc");
		expect(await bookHolds()).toEqual({ types: ["armour"], guards: [] });
		pack = [];
		expect(await bookHolds()).toEqual({ types: [], guards: [] });
	});
});
