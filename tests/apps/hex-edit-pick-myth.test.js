import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyRealm, featureAt } from "../../module/rules/realm.js";
import { realmGeometry } from "../../module/rules/realm-geometry.js";
import { placeFeature } from "../../module/rules/realm-edits.js";

const g = realmGeometry();
const here = { col: 3, row: 4 };
const there = { col: 6, row: 2 };
const ruin = { col: 1, row: 1 };
const otherRuin = { col: 8, row: 8 };
const scene = { id: "realm" };
let realm;
let written;
let solo;
/** The numbers of the Myths the Company has resolved. */
let resolved;

vi.mock("../../module/actions/hex-names.js", () => ({ hexLabel: (at) => `${at.col}.${at.row}` }));
vi.mock("../../module/actions/realm.js", () => ({
	getRealm: () => ({ realm }),
	realmUndoState: () => ({ canUndo: false, canRedo: false }),
	editRealmByHand: async (_scene, edit) => {
		const next = edit(realm, g, {});
		const changed = next !== realm;
		realm = next;
		return changed;
	}
}));
vi.mock("../../module/actions/own-knights.js", () => ({ ownKnightIndexEntries: () => ({ knights: [], seers: [] }), ownSeerLookup: vi.fn() }));
vi.mock("../../module/actions/own-myths.js", () => ({
	ownMythEntries: () => written,
	ownMythLookup: ({ number, own }) => ({ roll: null, page: null, entry: null, name: written.find(({ id }) => id === own)?.name ?? `Myth ${number}` })
}));
vi.mock("../../module/actions/myth-notes.js", () => ({ liveRealm: (_scene, whole) => ({ ...whole, myths: whole.myths.filter(({ number }) => !resolved.includes(number)) }) }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (data ? `${key} ${Object.values(data).join(" ")}` : key) }));
vi.mock("../../module/actions/blog-landmarks.js", () => ({ offeredLandmarks: () => ["ruin"] }));
vi.mock("../../module/actions/omens.js", () => ({ markMythOmen: vi.fn() }));
vi.mock("../../module/actions/myth-numbers.js", () => ({ moveMythNumber: vi.fn() }));
vi.mock("../../module/actions/solo.js", () => ({ secretsKeptOn: () => solo }));
vi.mock("../../module/apps/MythChooser.js", () => ({ openMythChooser: vi.fn() }));
vi.mock("../../module/apps/ui.js", () => ({ inputDialog: vi.fn() }));

const { hexEditContext, writeHexField } = await import("../../module/apps/hex-edit.js");

const index = { myths: [{ roll: "1-05", name: "The Kiln" }, { roll: "2-02", name: "The Moth" }, { roll: "4-04", name: "The Weir" }] };
const context = (hex) => hexEditContext({ scene, realm, known: realm, g, hex, index });
const mythHere = () => featureAt(realm, here).myth;
const find = (choices, value) => choices.book.find((option) => option.value === value);

beforeEach(() => {
	written = [];
	resolved = [];
	solo = false;
	realm = emptyRealm(g, "myths");
	realm = placeFeature(realm, g, here, { kind: "myth", number: 2, d6: 1, d12: 5, omen: 3, revealed: true });
	realm = placeFeature(realm, g, there, { kind: "myth", number: 5, d6: 2, d12: 2 });
	realm = placeFeature(realm, g, ruin, { kind: "landmark", type: "ruin" });
	realm = placeFeature(realm, g, otherRuin, { kind: "landmark", type: "ruin", echo: { d6: 3, d12: 3 } });
});

describe("Edit this hex, picking its Myth by name", () => {
	it("lists every Myth, with the one here chosen and those the Realm has barred", () => {
		const { blank, book, own } = context(here).myth.choices;
		expect(blank).toBeNull();
		expect(book).toHaveLength(72);
		expect(own).toEqual([]);
		expect(book.filter((option) => option.selected)).toEqual([{ value: "1-05", label: "The Kiln", selected: true, disabled: false }]);
		expect(book.filter((option) => option.disabled)).toEqual([{ value: "2-02", label: "realm.panel.pickHeld The Moth mythChooser.takenBy 5", selected: false, disabled: true }]);
	});

	it("puts the Myth picked under the same number, revealed as it was, with no Omens met", async () => {
		await writeHexField(scene, here, "myth", "4-04");
		expect(mythHere()).toMatchObject({ number: 2, d6: 4, d12: 4, omen: 0, revealed: true });
	});

	it("picks a homebrew Myth, and one of the book's in its place", async () => {
		written = [{ id: "abc", name: "The Ferry" }];
		await writeHexField(scene, here, "myth", "own:abc");
		expect(mythHere()).toMatchObject({ own: "abc", d6: null, d12: null, omen: 0 });
		expect(context(here).myth.choices.own).toEqual([{ value: "own:abc", label: "The Ferry", selected: true, disabled: false }]);
		written = [];
		expect(context(here).myth.choices.own).toEqual([{ value: "own:abc", label: "Myth 2", selected: true, disabled: false }]);
		await writeHexField(scene, here, "myth", "4-04");
		expect(mythHere()).toMatchObject({ d6: 4, d12: 4 });
		expect(mythHere().own).toBeUndefined();
	});

	it("never gives the Realm a Myth twice, nor takes the Omens of the one already here", async () => {
		expect(await writeHexField(scene, here, "myth", "2-02")).toBe(false);
		expect(await writeHexField(scene, here, "myth", "1-05")).toBe(false);
		expect(await writeHexField(scene, here, "myth", "")).toBe(false);
		expect(mythHere().omen).toBe(3);
	});
});

describe("Edit this hex, picking the Myth a Ruin echoes", () => {
	it("offers those Echo a Myth could roll: none the Realm is playing out, nor another Ruin's", () => {
		const { echo } = context(ruin).landmark;
		expect(echo.blank).toEqual({ selected: true, disabled: false });
		expect(echo.reference).toBeNull();
		expect(echo.book).toHaveLength(69);
		for (const value of ["1-05", "2-02", "3-03"]) expect(find(echo, value)).toBeUndefined();
		// One the Company has resolved may come back.
		resolved = [5];
		expect(find(context(ruin).landmark.echo, "2-02").label).toBe("The Moth");
	});

	it("writes the Myth picked, shows it with its page, and lets it go again", async () => {
		await writeHexField(scene, ruin, "echo", "4-04");
		expect(featureAt(realm, ruin).landmark.echo).toEqual({ d6: 4, d12: 4 });
		expect(context(ruin).landmark.echo.reference).toContain("The Weir");
		await writeHexField(scene, ruin, "echo", "");
		expect(featureAt(realm, ruin).landmark.echo).toBeUndefined();
	});

	it("still shows the Myth it echoes once that has come into the Realm", async () => {
		await writeHexField(scene, ruin, "echo", "4-04");
		await writeHexField(scene, here, "myth", "4-04");
		expect(find(context(ruin).landmark.echo, "4-04").selected).toBe(true);
	});

	it("changes nothing where no Ruin stands", async () => {
		expect(await writeHexField(scene, here, "echo", "4-04")).toBe(false);
	});
});

describe("Edit this hex, played alone", () => {
	it("offers neither list, since what's left out would give the unfound Myths away", () => {
		solo = true;
		expect(context(here).myth.choices).toBeNull();
		expect(context(ruin).landmark.echo).toBeNull();
	});
});

describe("the lists to pick from by name", () => {
	it("each open with a search box", () => {
		const template = readFileSync(join(import.meta.dirname, "../../templates/apps/parts/hex-edit.hbs"), "utf8");
		expect(template).toContain('name="{{name}}" data-search="{{search}}" data-search-none="{{noMatch}}">');
		for (const [pick, name] of [["myth.choices", "myth"], ["landmark.seers", "seer"], ["landmark.echo", "echo"]]) expect(template).toContain(`{{> pickByName pick=${pick} name="${name}"`);
		// Kept out of the solo Referee's sight.
		expect(template).toMatch(/\{\{#unless solo\}\}(?:(?!\{\{\/unless\}\})[\s\S])*pickByName pick=myth\.choices/);
	});
});
