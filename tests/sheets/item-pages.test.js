import { readFileSync } from "node:fs";
import { join } from "node:path";
import Handlebars from "handlebars";
import { describe, expect, it } from "vitest";
import { itemPages } from "../../module/rules/item-pages.js";

const root = join(import.meta.dirname, "../..");
const read = (path) => readFileSync(join(root, path), "utf8");
const names = JSON.parse(read("languages/en.json")).bastionland.item.pages;
const sheet = read("module/sheets/BastionlandItemSheet.js");

const hbs = Handlebars.create();
hbs.registerHelper({
	localize: (key) => key,
	checked: (value) => (value ? "checked" : ""),
	selectOptions: () => "",
	or: (...args) => args.slice(0, -1).some(Boolean)
});
hbs.registerPartial("bastionland.item-stock", read("templates/item/parts/stock.hbs"));
const template = hbs.compile(read("templates/item/item-sheet.hbs"));

/** An item's window, drawn on one of its pages. */
function draw(type, page = null) {
	const pages = itemPages(type, page);
	return template({
		item: { name: "Test", uuid: "Item.test" },
		system: {},
		editable: true,
		pages,
		shown: Object.fromEntries(pages.map(({ key, active }) => [key, active])),
		isWeapon: type === "weapon",
		isArmour: type === "armour",
		isGear: type === "gear",
		isAbility: type === "ability",
		isScar: type === "scar",
		isPossession: ["weapon", "armour", "gear"].includes(type),
		abilityGrants: [{ key: "blast", label: "Blast" }],
		abilityPowers: [{ key: "deathWard", label: "Ward" }],
		abilityWeaponOptions: {},
		alternateQualities: ["weapon", "armour"].includes(type) ? [{ key: "hefty", label: "Hefty" }] : [],
		insteadOf: type === "weapon" ? { options: {} } : null
	});
}

const sections = (html) => [...html.matchAll(/<section class="bastionland-rail-dialog__page" data-rail-page="(\w+)"( hidden)?>/g)];

describe("an item's window, split into pages on a rail", () => {
	it.each(["weapon", "armour", "gear", "ability"])("draws a page for every tab of its type (%s), named and with one shown", (type) => {
		const pages = itemPages(type);
		const html = draw(type);
		const drawn = sections(html);

		expect(drawn.map(([, key]) => key)).toEqual(pages.map(({ key }) => key));
		expect(drawn.filter(([, , hidden]) => !hidden).map(([, key]) => key)).toEqual([pages[0].key]);
		expect([...html.matchAll(/data-rail-tab="(\w+)"/g)].map(([, key]) => key)).toEqual(pages.map(({ key }) => key));
		for (const { key, icon } of pages) {
			expect(names[key], key).toBeTruthy();
			expect(icon, key).toMatch(/^fa-/);
		}
	});

	it("shows the page last chosen when a change draws the window again", () => {
		expect(sections(draw("weapon", "stock")).filter(([, , hidden]) => !hidden).map(([, key]) => key)).toEqual(["stock"]);
		expect(sheet).toMatch(/wireDialogRail\(this\.element, \{\s*onShow: \(key\) => \{[^}]*this\.#page = key;/);
	});

	it("opens on the first page where the one asked for isn't the type's", () => {
		expect(itemPages("gear", "armour").find(({ active }) => active).key).toBe("use");
	});

	it.each(["weapon", "armour", "gear", "ability"])("has each field once for type %s, so none is sent twice", (type) => {
		const fields = [...draw(type).matchAll(/ name="([^"]+)"/g)].map(([, name]) => name);

		expect(new Set(fields).size).toBe(fields.length);
		expect(fields).toContain("system.description");
		expect(fields.includes("system.rarity")).toBe(type !== "ability");
	});

	it.each(["passion", "scar"])("leaves an item of type %s on one page", (type) => {
		const html = draw(type);

		expect(itemPages(type)).toEqual([]);
		expect(html).not.toContain("data-rail");
		expect(html).not.toContain("bastionland-page--railed");
		expect(html).toContain('name="system.description"');
	});

	it("lets someone who can only view the item turn its pages", () => {
		expect(draw("gear")).toMatch(/data-rail-tab="stock"[^>]* data-viewable>/);
		expect(sheet).toContain("extends ViewableMixin(");
	});
});
