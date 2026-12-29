import { describe, expect, it } from "vitest";
import {
	addPicture,
	captionPicture,
	emptyLore,
	forgetRecord,
	loreAt,
	normaliseHexLore,
	removePicture,
	setNote,
	setSecret
} from "../../module/rules/hex-lore.js";
import { MAX_HEX_PICTURES, MAX_PICTURE_CAPTION, cleanCaption, normalisePicture, normalisePictures } from "../../module/rules/pictures.js";
import { emptyShared, forgetShared, hidePicture, normaliseShared, recordTold, sharedAt, showPicture } from "../../module/rules/hex-shared.js";
import { emptyJourney } from "../../module/rules/journey.js";
import { emptyRealm } from "../../module/rules/realm.js";
import { realmGeometry } from "../../module/rules/realm-geometry.js";
import { shiftHexStore, shiftShared } from "../../module/rules/realm-growth.js";
import { playerHexView, travelsList } from "../../module/rules/travels.js";

const hex = (col, row) => ({ col, row });
const at = hex(3, 4);

// Invented paths, as a FilePicker would hand them over.
const castle = { id: "p1", src: "worlds/vale/castle.webp" };
const hall = { id: "p2", src: "worlds/vale/great hall.webp" };

describe("one picture, as a hex keeps it", () => {
	it("is nothing without a path", () => {
		for (const raw of [undefined, null, "", 7, [], {}, { src: "   " }, { id: "a" }, { src: "x".repeat(1001) }]) {
			expect(normalisePicture(raw, 0)).toBeNull();
		}
	});

	it("keeps its id, path and caption, the caption one line cut to length", () => {
		expect(normalisePicture({ id: " p1 ", src: " a.webp ", caption: "  The gate\n at   dusk " }, 0)).toEqual({ id: "p1", src: "a.webp", caption: "The gate at dusk" });
		expect(normalisePicture({ src: "a.webp" }, 3)).toEqual({ id: "3", src: "a.webp" });
		expect(cleanCaption("x".repeat(400))).toHaveLength(MAX_PICTURE_CAPTION);
	});

	it("keeps each id once, and the newest past the cap", () => {
		expect(normalisePictures([castle, { ...hall, id: "p1" }, null, "no"])).toEqual([castle]);
		const many = Array.from({ length: MAX_HEX_PICTURES + 3 }, (_unused, index) => ({ id: `p${index}`, src: `${index}.webp` }));
		const kept = normalisePictures(many);
		expect(kept).toHaveLength(MAX_HEX_PICTURES);
		expect(kept.at(-1).id).toBe(`p${MAX_HEX_PICTURES + 2}`);
		expect(normalisePictures("no")).toEqual([]);
	});
});

describe("the Referee's pictures of a hex", () => {
	const one = addPicture(emptyLore(), at, castle);
	const two = addPicture(one, at, hall);

	it("keeps them oldest first, in a hex that kept nothing else", () => {
		expect(loreAt(one, at)).toEqual({ note: "", sparks: [], pictures: [castle] });
		expect(loreAt(two, at).pictures).toEqual([castle, hall]);
	});

	it("survives being read back from the Scene, and keeps the hex", () => {
		expect(normaliseHexLore(JSON.parse(JSON.stringify(two)))).toEqual(two);
		// A hex with no pictures keeps no empty list.
		expect(loreAt(normaliseHexLore({ hexes: { "3,4": { note: "A ford.", pictures: [] } } }), at)).toEqual({ note: "A ford.", sparks: [] });
	});

	it("adds no picture twice, none without a path, and none past what a hex keeps", () => {
		expect(addPicture(one, at, { id: "other", src: castle.src })).toBe(one);
		expect(addPicture(one, at, { id: castle.id, src: "elsewhere.webp" })).toBe(one);
		expect(addPicture(one, at, { id: "p9", src: "" })).toBe(one);
		let full = emptyLore();
		for (let index = 0; index < MAX_HEX_PICTURES; index += 1) full = addPicture(full, at, { id: `p${index}`, src: `${index}.webp` });
		expect(loreAt(full, at).pictures).toHaveLength(MAX_HEX_PICTURES);
		expect(addPicture(full, at, { id: "more", src: "more.webp" })).toBe(full);
	});

	it("writes a caption, and rubs it out", () => {
		const captioned = captionPicture(two, at, "p2", "  The great hall ");
		expect(loreAt(captioned, at).pictures).toEqual([castle, { ...hall, caption: "The great hall" }]);
		expect(captionPicture(captioned, at, "p2", "The great hall")).toBe(captioned);
		expect(loreAt(captionPicture(captioned, at, "p2", "  "), at).pictures).toEqual([castle, hall]);
		expect(captionPicture(two, at, "nobody", "words")).toBe(two);
		expect(captionPicture(two, hex(9, 9), "p1", "words")).toBe(two);
	});

	it("takes one away, and the hex with the last where nothing else is kept", () => {
		expect(loreAt(removePicture(two, at, "p1"), at).pictures).toEqual([hall]);
		expect(removePicture(one, at, "p1")).toEqual(emptyLore());
		expect(removePicture(one, at, "nobody")).toBe(one);
		expect(loreAt(removePicture(setNote(one, at, "A ford."), at, "p1"), at)).toEqual({ note: "A ford.", sparks: [] });
	});

	it("rides along as the hex's note and secrets change", () => {
		const written = setSecret(setNote(two, at, "A ford."), at, "It's dry.");
		expect(loreAt(written, at).pictures).toEqual([castle, hall]);
		// Rubbing out all the writing leaves the hex its pictures.
		expect(loreAt(setSecret(setNote(written, at, ""), at, ""), at)).toEqual({ note: "", sparks: [], pictures: [castle, hall] });
	});

	it("is forgotten with the rest, or kept where the pictures aren't named", () => {
		const noted = setNote(two, at, "A ford.");
		expect(forgetRecord(noted, at)).toEqual(emptyLore());
		expect(loreAt(forgetRecord(noted, at, { pictures: false }), at)).toEqual({ note: "", sparks: [], pictures: [castle, hall] });
		expect(loreAt(forgetRecord(noted, at, { note: false, secret: false, sparks: false, mood: false }), at)).toEqual({ note: "A ford.", sparks: [] });
		expect(forgetRecord(two, at, { pictures: false })).toBe(two);
	});
});

describe("the pictures of a hex the players were shown", () => {
	const shown = showPicture(emptyShared(), at, { ...castle, caption: "The gate" });

	it("keeps a copy, which opens the hex to them", () => {
		expect(sharedAt(shown, at)).toEqual({ told: [], pictures: [{ ...castle, caption: "The gate" }] });
		expect(normaliseShared(JSON.parse(JSON.stringify(shown)))).toEqual(shown);
		expect(showPicture(emptyShared(), at, { id: "p", src: "" })).toEqual(emptyShared());
	});

	it("shows one twice only once, taking on a new caption where it stands", () => {
		expect(showPicture(shown, at, { ...castle, caption: "The gate" })).toBe(shown);
		const reworded = showPicture(showPicture(shown, at, hall), at, { ...castle, caption: "The gate at dusk" });
		expect(sharedAt(reworded, at).pictures).toEqual([{ ...castle, caption: "The gate at dusk" }, hall]);
		const bare = showPicture(shown, at, castle);
		expect(sharedAt(bare, at).pictures).toEqual([castle]);
	});

	it("takes one back, and the hex with the last where nothing else is held", () => {
		const both = showPicture(shown, at, hall);
		expect(sharedAt(hidePicture(both, at, "p1"), at).pictures.map(({ id }) => id)).toEqual(["p2"]);
		expect(hidePicture(shown, at, "p1")).toEqual(emptyShared());
		expect(hidePicture(shown, at, "nobody")).toBe(shown);
		expect(hidePicture(shown, hex(9, 9), "p1")).toBe(shown);
	});

	it("stays as the players are told of the hex, and is forgotten by its own part", () => {
		const told = recordTold(shown, at, { id: "t1", note: "A ford.", at: 7 });
		expect(sharedAt(told, at).pictures).toHaveLength(1);
		expect(forgetShared(told, at)).toEqual(emptyShared());
		const kept = sharedAt(forgetShared(told, at, { pictures: false }), at);
		expect(kept).toEqual({ told: [], pictures: [expect.objectContaining({ id: "p1" })] });
		const untold = sharedAt(forgetShared(told, at, { told: false, met: false, party: false }), at);
		expect(untold).toEqual({ told: [expect.objectContaining({ id: "t1" })] });
		expect(forgetShared(shown, at, { pictures: false })).toBe(shown);
	});
});

describe("what a player sees of a hex's pictures", () => {
	const g = realmGeometry({ cols: 8, rows: 8 });
	const sources = (shared) => ({ realm: emptyRealm(g), g, journey: emptyJourney(), shared, marks: [], handHidden: () => ({}), companyHex: null });

	it("is only what was shown, the latest first, and a hex shown this way is theirs to open", () => {
		let shared = showPicture(emptyShared(), at, { ...castle, caption: "The gate" });
		shared = showPicture(shared, at, hall);
		const view = playerHexView(sources(shared), at);
		expect(view.openable).toBe(true);
		expect(view.pictures).toEqual([{ id: "p2", src: hall.src, caption: "" }, { id: "p1", src: castle.src, caption: "The gate" }]);
		expect(playerHexView(sources(emptyShared()), at)).toMatchObject({ openable: false, pictures: [] });
	});

	it("never reads the Referee's own, which travel in another record altogether", () => {
		// The players' record is built from the journey and what was shared alone: hex lore isn't among its sources.
		const lore = addPicture(emptyLore(), at, { id: "secret", src: "worlds/vale/the-traitor.webp" });
		const list = travelsList(sources(emptyShared()));
		expect(JSON.stringify(list)).not.toContain("the-traitor");
		expect(loreAt(lore, at).pictures).toHaveLength(1);
	});
});

describe("a Realm whose map grows", () => {
	const offset = { cols: 2, rows: 1 };

	it("moves a hex's pictures with it, the Referee's and the players'", () => {
		const lore = addPicture(emptyLore(), at, castle);
		expect(shiftHexStore(lore, offset).hexes).toEqual({ "5,5": { note: "", sparks: [], pictures: [castle] } });
		const shared = showPicture(emptyShared(), at, castle);
		expect(shiftShared(shared, offset).hexes).toEqual({ "5,5": { told: [], pictures: [castle] } });
	});
});
