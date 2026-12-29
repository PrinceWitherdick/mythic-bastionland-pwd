import { describe, expect, it } from "vitest";
import { changesRoster, companyRoster } from "../../module/rules/company-roster.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const knight = (name, system = {}) => ({ uuid: `Actor.${name}`, name, system });
const squire = (name, system = {}) => knight(name, { isSquire: true, ...system });

/** The bands of a Company, by uuid. A Knight's Squire is whoever their sheet names, of the Company or not. */
const bandsOf = (company) => companyRoster(company, (lead) => (lead.system.squire ? { uuid: lead.system.squire } : null))
	.map(({ lead, squire: serving }) => ({ lead: lead.uuid, squire: serving?.uuid ?? null }));

describe("who the Company page lists", () => {
	it("gives each living Knight a band, in name order", () => {
		expect(bandsOf([knight("Osric"), knight("Eve"), knight("Wren")])).toEqual([
			{ lead: "Actor.Eve", squire: null },
			{ lead: "Actor.Osric", squire: null },
			{ lead: "Actor.Wren", squire: null }
		]);
	});

	it("keeps two of one name in a steady order", () => {
		const twins = [{ uuid: "Actor.b", name: "Eve", system: {} }, { uuid: "Actor.a", name: "Eve", system: {} }];
		expect(bandsOf(twins).map((band) => band.lead)).toEqual(["Actor.a", "Actor.b"]);
	});

	it("puts a Knight's Squire in their band, not in one of their own", () => {
		const bands = bandsOf([knight("Eve", { squire: "Actor.Tam" }), squire("Tam")]);
		expect(bands).toEqual([{ lead: "Actor.Eve", squire: "Actor.Tam" }]);
	});

	// A Squire the Referee plays is no player's, so isn't among the rows, but is their Knight's all the same.
	it("names a Squire who isn't one of the Company's own in their Knight's band", () => {
		expect(bandsOf([knight("Eve", { squire: "Actor.Tam" })])).toEqual([{ lead: "Actor.Eve", squire: "Actor.Tam" }]);
	});

	it("leaves a Slain Knight off, as the Company is counted when mustered", () => {
		expect(bandsOf([knight("Eve", { slain: true }), knight("Osric")])).toEqual([{ lead: "Actor.Osric", squire: null }]);
	});

	it("keeps a Slain Squire with the Knight they served", () => {
		const bands = bandsOf([knight("Eve", { squire: "Actor.Tam" }), squire("Tam", { slain: true })]);
		expect(bands).toEqual([{ lead: "Actor.Eve", squire: "Actor.Tam" }]);
	});

	it("gives a Squire with no Knight on the page a band of their own, after the Knights", () => {
		const bands = bandsOf([squire("Aldith"), knight("Wren"), squire("Tam"), knight("Eve", { squire: "Actor.Tam" })]);
		expect(bands).toEqual([
			{ lead: "Actor.Eve", squire: "Actor.Tam" },
			{ lead: "Actor.Wren", squire: null },
			{ lead: "Actor.Aldith", squire: null }
		]);
	});

	it("gives the Squire of a fallen Knight their own band, and a Slain Squire with no Knight none", () => {
		const bands = bandsOf([knight("Eve", { slain: true, squire: "Actor.Tam" }), squire("Tam"), squire("Aldith", { slain: true })]);
		expect(bands).toEqual([{ lead: "Actor.Tam", squire: null }]);
	});

	it("copes with no Company at all", () => {
		expect(bandsOf([])).toEqual([]);
	});
});

describe("what changes the Company page", () => {
	it("is a name, a picture or who plays them", () => {
		for (const key of ["name", "img", "ownership"]) expect(changesRoster({ [key]: "x" })).toBe(true);
	});

	it("is their Glory, their death, and whom they serve", () => {
		for (const key of ["glory", "slain", "squire", "serves", "isSquire", "knightType"]) expect(changesRoster({ system: { [key]: 1 } })).toBe(true);
	});

	it("is a flag the page reads, set or unset", () => {
		expect(changesRoster({ flags: { [SYSTEM_ID]: { companionOf: "abc" } } }, ["companionOf"])).toBe(true);
		expect(changesRoster({ flags: { [SYSTEM_ID]: { "-=companionOf": null } } }, ["companionOf"])).toBe(true);
		expect(changesRoster({ flags: { [SYSTEM_ID]: { goodsPicture: "x" } } }, ["companionOf"])).toBe(false);
	});

	it("isn't anything else written on them", () => {
		expect(changesRoster({ system: { notes: "x", ledger: [] } })).toBe(false);
		expect(changesRoster({})).toBe(false);
	});
});
