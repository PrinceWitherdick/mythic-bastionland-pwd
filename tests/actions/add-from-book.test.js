import { beforeEach, describe, expect, it, vi } from "vitest";

/** What the list was asked, and what's picked from it. */
let asked;
let answer;

vi.mock("../../module/apps/actor-pick.js", () => ({
	chooseOne: vi.fn(async (items, ask) => {
		asked = { items, ...ask };
		return answer(items);
	})
}));

const { addFromBook } = await import("../../module/actions/add-from-book.js");
const { PICK_BLANK } = await import("../../module/rules/pick-list.js");

const thing = (type, name, system = {}) => ({ type, name, system: { rarity: "", ...system } });
const goods = [
	thing("weapon", "Bombard", { damage: "d12" }),
	thing("weapon", "Zweihander", { damage: "2d10", long: true, rarity: "rare" }),
	thing("weapon", "Mallet", { damage: "d8", hefty: true, rarity: "common" }),
	thing("gear", "Venom", { poison: true, rarity: "common", description: "<p>Stings a bit.</p>" }),
	thing("gear", "Broth", { remedy: "vig", rarity: "uncommon" }),
	thing("gear", "Ladder", { rarity: "rare" }),
	thing("gear", "Bucket", { rarity: "common" })
];

let actor;
let pack;

beforeEach(() => {
	asked = null;
	answer = () => null;
	pack = { visible: true, getDocuments: async () => goods };
	actor = { createEmbeddedDocuments: vi.fn(async (_type, data) => data) };
	globalThis.game = {
		i18n: { localize: (key) => key, format: (key) => key },
		packs: { get: (id) => (id === "world.bastionland-arms-and-goods" ? pack : undefined) },
		items: { fromCompendium: vi.fn((item) => ({ copied: item.name })) }
	};
});

describe("adding one of the book's things from a + button", () => {
	it("lists only that type, the commonest first and what has no rarity last", async () => {
		await addFromBook(actor, "weapon");
		expect(asked.items.map(({ name }) => name)).toEqual(["Mallet", "Zweihander", "Bombard"]);
		expect(asked.items[0].detail).toMatch(/^d8, .*hefty · .*common$/);
		expect(asked.items[2].detail).toBe("d12");
		expect(asked.unchosen).toBe(true);
	});

	it("lists tools, then Remedies, then poisons, a poison by what it does", async () => {
		await addFromBook(actor, "gear");
		expect(asked.items.map(({ name }) => name)).toEqual(["Bucket", "Ladder", "Broth", "Venom"]);
		expect(asked.items[3].detail).toMatch(/^Stings a bit\. · .*common$/);
	});

	it("doesn't say a piece's name again under it", async () => {
		pack.getDocuments = async () => [thing("armour", "bastionland.item.kinds.helm", { kind: "helm", armour: 1 })];
		await addFromBook(actor, "armour");
		expect(asked.items[0].detail).toBe("A1");
	});

	it("puts a copy of what's picked on the actor", async () => {
		answer = (items) => items[1];
		expect(await addFromBook(actor, "weapon")).toEqual({ copied: "Zweihander" });
		expect(actor.createEmbeddedDocuments).toHaveBeenCalledWith("Item", [{ copied: "Zweihander" }]);
	});

	it("adds nothing when the list is closed, or they'd make their own", async () => {
		expect(await addFromBook(actor, "weapon")).toBeNull();
		answer = () => PICK_BLANK;
		expect(await addFromBook(actor, "weapon")).toBe(PICK_BLANK);
		expect(actor.createEmbeddedDocuments).not.toHaveBeenCalled();
	});

	it("answers null for one the actor is refused, such as a second Remedy", async () => {
		answer = (items) => items[2];
		actor.createEmbeddedDocuments.mockResolvedValue([]);
		expect(await addFromBook(actor, "gear")).toBeNull();
	});

	it("goes straight to their own with nothing of the book's to pick from", async () => {
		expect(await addFromBook(actor, "ability")).toBe(PICK_BLANK);
		expect(await addFromBook(actor, "armour")).toBe(PICK_BLANK);
		pack.visible = false;
		expect(await addFromBook(actor, "weapon")).toBe(PICK_BLANK);
		pack = undefined;
		expect(await addFromBook(actor, "weapon")).toBe(PICK_BLANK);
		expect(asked).toBeNull();
	});
});
