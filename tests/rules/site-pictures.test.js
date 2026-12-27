import { describe, expect, it } from "vitest";
import { MAX_HEX_PICTURES, MAX_PICTURE_CAPTION, normalisePictures } from "../../module/rules/pictures.js";
import {
	MAX_POINT_PICTURES,
	MAX_SITE_PICTURES,
	addSitePicture,
	applySiteForm,
	clearSite,
	emptySite,
	findSitePicture,
	isBlankSite,
	isUnwrittenSite,
	markPoint,
	normaliseSite,
	playerView,
	removeSitePicture,
	revealEverything,
	shownSitePictures,
	showSitePicture,
	siteChanges,
	sitePicturesAt
} from "../../module/rules/sites.js";

// Invented paths, as a FilePicker would hand them over.
const gate = { id: "p1", src: "worlds/vale/gate.webp" };
const hoard = { id: "p2", src: "worlds/vale/hoard.webp" };
const pit = { id: "p3", src: "worlds/vale/pit.webp" };

/** A Site with two points marked: a danger numbered 1 at the top, and a treasure numbered 2 at the centre. */
const drawn = () => markPoint(markPoint(emptySite(), "top", "danger"), "centre", "treasure");

/** Write the line under a picture, as the Site's form does. */
const captionSitePicture = (site, id, caption) => applySiteForm(site, { captions: { [id]: caption } });

/** Apply the change a write would send, the way Foundry lays dotted paths over what's stored. */
function written(before, after) {
	const stored = structuredClone(before);
	for (const [path, value] of Object.entries(siteChanges(before, after))) {
		const keys = path.split(".");
		const last = keys.pop();
		keys.reduce((at, key) => at[key], stored)[last] = structuredClone(value);
	}
	return normaliseSite(stored);
}

describe("a list of pictures", () => {
	it("is cut to a hex's cap unless another is given", () => {
		const many = Array.from({ length: 20 }, (_, index) => ({ id: `p${index}`, src: `worlds/vale/${index}.webp` }));
		expect(normalisePictures(many)).toHaveLength(MAX_HEX_PICTURES);
		expect(normalisePictures(many, undefined, 3).map(({ id }) => id)).toEqual(["p17", "p18", "p19"]);
	});
});

describe("a Site's pictures as stored", () => {
	it("has none on an empty Site, for the Site or any point", () => {
		const site = emptySite();
		expect(site.pictures).toEqual([]);
		expect(Object.values(site.points).every((point) => Array.isArray(point.pictures) && !point.pictures.length)).toBe(true);
	});

	it("reads each with every field there, and nothing without a path", () => {
		const site = normaliseSite({
			pictures: [gate, { id: "x" }, null, { ...hoard, caption: "  The   hoard ", shown: true }, { ...pit, shown: "yes" }]
		});
		expect(site.pictures).toEqual([
			{ id: "p1", src: gate.src, caption: "", shown: false },
			{ id: "p2", src: hoard.src, caption: "The hoard", shown: true },
			{ id: "p3", src: pit.src, caption: "", shown: false }
		]);
	});

	it("keeps a point's only while the point is marked, and each list to its own cap", () => {
		const many = Array.from({ length: 20 }, (_, index) => ({ id: `p${index}`, src: `worlds/vale/${index}.webp` }));
		const site = normaliseSite({
			pictures: many,
			points: { top: { kind: "danger", pictures: many }, bottom: { pictures: [gate] } }
		});
		expect(site.pictures).toHaveLength(MAX_SITE_PICTURES);
		expect(site.points.top.pictures).toHaveLength(MAX_POINT_PICTURES);
		expect(site.points.bottom.pictures).toEqual([]);
	});
});

describe("keeping a picture with a Site", () => {
	it("adds one to the Site or to a marked point, the Referee's alone", () => {
		let site = addSitePicture(drawn(), null, gate);
		site = addSitePicture(site, "centre", { ...hoard, shown: true });
		expect(site.pictures).toEqual([{ id: "p1", src: gate.src, caption: "", shown: false }]);
		expect(site.points.centre.pictures).toEqual([{ id: "p2", src: hoard.src, caption: "", shown: false }]);
		expect(sitePicturesAt(site, null)).toEqual({ list: site.pictures, max: MAX_SITE_PICTURES });
		expect(sitePicturesAt(site, "centre")).toEqual({ list: site.points.centre.pictures, max: MAX_POINT_PICTURES });
		expect(findSitePicture(site, "p2")).toBe(site.points.centre.pictures[0]);
		expect(findSitePicture(site, "nobody")).toBeNull();
	});

	it("leaves the Site it was given alone", () => {
		const before = drawn();
		addSitePicture(before, null, gate);
		expect(before.pictures).toEqual([]);
	});

	it("refuses an unmarked point, a picture already there, an id already used and a full list", () => {
		const site = addSitePicture(drawn(), "top", gate);
		expect(sitePicturesAt(site, "bottom")).toBeNull();
		expect(addSitePicture(site, "bottom", hoard)).toEqual(site);
		expect(addSitePicture(site, "top", { id: "other", src: gate.src })).toEqual(site);
		expect(addSitePicture(site, null, { id: "p1", src: hoard.src })).toEqual(site);
		// The same picture may stand for the Site as well as for one of its points.
		expect(addSitePicture(site, null, { id: "other", src: gate.src }).pictures).toHaveLength(1);

		let full = site;
		for (let index = 0; index < MAX_POINT_PICTURES + 3; index++) full = addSitePicture(full, "top", { id: `q${index}`, src: `worlds/vale/${index}.webp` });
		expect(full.points.top.pictures).toHaveLength(MAX_POINT_PICTURES);
		expect(full.points.top.pictures[0].id).toBe("p1");
	});

	it("captions one in a single line, cut to length, and rubs the line out again", () => {
		let site = addSitePicture(drawn(), "centre", hoard);
		site = captionSitePicture(site, "p2", "  Gold,\n to the  rafters ");
		expect(findSitePicture(site, "p2").caption).toBe("Gold, to the rafters");
		expect(findSitePicture(captionSitePicture(site, "p2", "x".repeat(500)), "p2").caption).toHaveLength(MAX_PICTURE_CAPTION);
		expect(findSitePicture(captionSitePicture(site, "p2", " "), "p2").caption).toBe("");
		expect(captionSitePicture(site, "nobody", "Lost")).toEqual(site);
	});

	it("takes captions from the form by each picture's id, and leaves those it didn't send", () => {
		let site = addSitePicture(addSitePicture(drawn(), null, gate), "centre", hoard);
		site = captionSitePicture(site, "p1", "The gate");
		const after = applySiteForm(site, { captions: { p2: " The hoard " }, notes: "A barrow" });
		expect(findSitePicture(after, "p1").caption).toBe("The gate");
		expect(findSitePicture(after, "p2").caption).toBe("The hoard");
		expect(after.notes).toBe("A barrow");
	});

	it("takes one away from wherever it's kept", () => {
		const site = addSitePicture(addSitePicture(drawn(), null, gate), "centre", hoard);
		expect(removeSitePicture(site, "p2").points.centre.pictures).toEqual([]);
		expect(removeSitePicture(site, "p1").pictures).toEqual([]);
		expect(removeSitePicture(site, "nobody")).toEqual(site);
	});

	it("loses a point's pictures with the point, and keeps the Site's own when it's cleared", () => {
		const site = addSitePicture(addSitePicture(drawn(), null, gate), "centre", hoard);
		const erased = markPoint(site, "centre", null);
		expect(erased.points.centre.pictures).toEqual([]);
		expect(erased.pictures).toHaveLength(1);
		const cleared = clearSite(site);
		expect(cleared.pictures).toEqual(site.pictures);
		expect(Object.values(cleared.points).every((point) => !point.pictures.length)).toBe(true);
	});

	it("isn't blank once it has a picture", () => {
		expect(isBlankSite(emptySite())).toBe(true);
		expect(isBlankSite(addSitePicture(emptySite(), null, gate))).toBe(false);
		// A picture is nothing a journal of the Site could tell, though.
		expect(isUnwrittenSite(addSitePicture(emptySite(), null, gate))).toBe(true);
		expect(isUnwrittenSite(drawn())).toBe(false);
	});
});

describe("showing the players a Site's pictures", () => {
	const kept = () => {
		let site = addSitePicture(drawn(), null, gate);
		site = addSitePicture(site, "centre", hoard);
		site = addSitePicture(site, "top", pit);
		return captionSitePicture(site, "p2", "The hoard");
	};

	it("shows them none until one is shown, then those alone: the Site's first, then each point's by number", () => {
		const site = kept();
		expect(shownSitePictures(site)).toEqual([]);
		const shown = showSitePicture(showSitePicture(showSitePicture(site, "p2", true), "p1", true), "p3", true);
		expect(shownSitePictures(shown)).toEqual([
			{ id: "p1", src: gate.src, caption: "" },
			{ id: "p3", src: pit.src, caption: "" },
			{ id: "p2", src: hoard.src, caption: "The hoard" }
		]);
		expect(shownSitePictures(showSitePicture(shown, "p3", false)).map(({ id }) => id)).toEqual(["p1", "p2"]);
		expect(showSitePicture(site, "nobody", true)).toEqual(site);
	});

	it("shows a picture of a point the players haven't found, and leaves their map as it was", () => {
		const site = showSitePicture(kept(), "p2", true);
		expect(site.points.centre.found).toBe(false);
		expect(playerView(site)).toEqual(playerView(drawn()));
		expect(playerView(site)).not.toHaveProperty("pictures");
	});

	it("leaves each as it is when everything on the map is revealed or hidden", () => {
		const site = showSitePicture(kept(), "p2", true);
		expect(shownSitePictures(revealEverything(site, true)).map(({ id }) => id)).toEqual(["p2"]);
		expect(shownSitePictures(revealEverything(site, false)).map(({ id }) => id)).toEqual(["p2"]);
	});
});

describe("writing a Site's pictures", () => {
	it("writes a changed list whole, by its own path, and nothing where none changed", () => {
		const before = drawn();
		const after = addSitePicture(addSitePicture(before, null, gate), "centre", hoard);
		expect(siteChanges(before, after)).toEqual({
			pictures: [{ id: "p1", src: gate.src, caption: "", shown: false }],
			"points.centre.pictures": [{ id: "p2", src: hoard.src, caption: "", shown: false }]
		});
		expect(siteChanges(after, normaliseSite(after))).toEqual({});
		expect(siteChanges(after, showSitePicture(after, "p2", true))).toEqual({
			"points.centre.pictures": [{ id: "p2", src: hoard.src, caption: "", shown: true }]
		});
	});

	it("sees a picture taken away, and one put back by Undo", () => {
		const before = addSitePicture(addSitePicture(drawn(), null, gate), null, hoard);
		const after = removeSitePicture(before, "p1");
		expect(siteChanges(before, after)).toEqual({ pictures: [{ id: "p2", src: hoard.src, caption: "", shown: false }] });
		expect(siteChanges(before, removeSitePicture(after, "p2"))).toEqual({ pictures: [] });
		expect(written(before, after)).toEqual(after);
		expect(written(after, before)).toEqual(before);
	});

	it("writes an erased point's pictures away with it", () => {
		const before = addSitePicture(drawn(), "centre", hoard);
		const after = markPoint(before, "centre", null);
		expect(siteChanges(before, after)["points.centre.pictures"]).toEqual([]);
		expect(written(before, after)).toEqual(after);
	});
});
