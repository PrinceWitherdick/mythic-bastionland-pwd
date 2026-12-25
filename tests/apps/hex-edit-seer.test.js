import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyRealm, featureAt } from "../../module/rules/realm.js";
import { realmGeometry } from "../../module/rules/realm-geometry.js";
import { placeFeature } from "../../module/rules/realm-edits.js";

const g = realmGeometry();
const here = { col: 3, row: 4 };
const there = { col: 6, row: 2 };
const scene = { id: "realm" };
let realm;
let ownSeers;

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
vi.mock("../../module/actions/own-knights.js", () => ({
	ownKnightIndexEntries: () => ({ knights: [], seers: ownSeers }),
	ownSeerLookup: ({ own }) => ({ roll: null, page: null, entry: null, name: ownSeers.find((seer) => seer.own === own)?.name ?? "gone" })
}));
vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (data ? `${key} ${Object.values(data).join(" ")}` : key) }));
vi.mock("../../module/actions/blog-landmarks.js", () => ({ offeredLandmarks: () => ["sanctum", "ruin"] }));
vi.mock("../../module/actions/myth-notes.js", () => ({ liveRealm: (_scene, whole) => whole }));
vi.mock("../../module/actions/own-myths.js", () => ({ ownMythEntries: () => [], ownMythLookup: vi.fn() }));
vi.mock("../../module/actions/omens.js", () => ({ markMythOmen: vi.fn() }));
vi.mock("../../module/actions/myth-numbers.js", () => ({ moveMythNumber: vi.fn() }));
vi.mock("../../module/actions/solo.js", () => ({ secretsKeptOn: () => false }));
vi.mock("../../module/apps/MythChooser.js", () => ({ openMythChooser: vi.fn() }));
vi.mock("../../module/apps/ui.js", () => ({ inputDialog: vi.fn() }));

const { hexEditContext, writeHexField } = await import("../../module/apps/hex-edit.js");

const index = { seers: [{ roll: "1-01", name: "The Reed Seer" }, { roll: "3-07", name: "The Loom Seer" }] };
const seers = (known = realm) => hexEditContext({ scene, realm, known, g, hex: here, index }).landmark.seers;
const seerHere = () => featureAt(realm, here).landmark.seer;

beforeEach(() => {
	ownSeers = [];
	realm = emptyRealm(g, "seers");
	realm = placeFeature(realm, g, here, { kind: "landmark", type: "sanctum", name: "Reedhouse", seer: { d6: 1, d12: 1 } });
	realm = placeFeature(realm, g, there, { kind: "landmark", type: "sanctum", seer: { d6: 3, d12: 7 } });
});

describe("Edit this hex, picking a Sanctum's Seer by name", () => {
	it("lists every Seer of the book by name, with the one here chosen", () => {
		const { blank, book, own } = seers();
		expect(blank).toBeNull();
		expect(book).toHaveLength(72);
		expect(own).toEqual([]);
		expect(book.filter((option) => option.selected)).toEqual([{ value: "1-01", label: "The Reed Seer", selected: true, disabled: false }]);
		const labels = book.map((option) => option.label);
		expect(labels.indexOf("The Reed Seer")).toBeGreaterThan(labels.findIndex((label) => label.includes("The Loom Seer")));
	});

	it("says where a Seer living at another Sanctum is, but not one still to be found", () => {
		const loom = (choices) => choices.book.find((option) => option.value === "3-07").label;
		expect(loom(seers())).toBe("realm.panel.pickHeld The Loom Seer realm.panel.pickAt 6.2");
		expect(loom(seers({ ...realm, landmarks: realm.landmarks.filter(({ hex }) => hex.col === here.col) }))).toBe("The Loom Seer");
	});

	it("writes the Seer picked, the book's or the Referee's, each in place of the other", async () => {
		ownSeers = [{ own: "abc", name: "The Ferry Seer" }];
		await writeHexField(scene, here, "seer", "own:abc");
		expect(seerHere()).toEqual({ own: "abc" });
		expect(seers().own).toEqual([{ value: "own:abc", label: "The Ferry Seer", selected: true, disabled: false }]);
		await writeHexField(scene, here, "seer", "3-07");
		expect(seerHere()).toEqual({ d6: 3, d12: 7 });
		expect(featureAt(realm, here).landmark.name).toBe("Reedhouse");
	});

	it("changes nothing for no Seer, or where no Sanctum stands", async () => {
		expect(await writeHexField(scene, here, "seer", "")).toBe(false);
		realm = placeFeature(realm, g, here, { kind: "landmark", type: "ruin" });
		expect(await writeHexField(scene, here, "seer", "3-07")).toBe(false);
	});

	it("keeps a written Seer whose Journal entry is gone in the list, and says when there's none", () => {
		realm = placeFeature(realm, g, here, { kind: "landmark", type: "sanctum", seer: { own: "lost" } });
		expect(seers().own).toEqual([{ value: "own:lost", label: "gone", selected: true, disabled: false }]);
		realm.landmarks.forEach((landmark) => { landmark.seer = null; });
		expect(seers().blank).toEqual({ selected: true, disabled: true });
	});
});
