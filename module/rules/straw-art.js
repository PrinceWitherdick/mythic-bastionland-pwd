/**
 * The pictures Draw Straws is played with, and where things are in them. This
 * is the one place that knows either picture, so swapping one for another is
 * an edit here and to assets/straws/CREDITS.md. Pure, so it can be tested
 * without Foundry.
 */
import { SYSTEM_PATH } from "../system-id.js";

/** Where the pictures are served from. */
export const STRAW_ART_ROOT = `${SYSTEM_PATH}/assets/straws`;

/** The credits file saved beside the pictures. */
export const STRAW_ART_CREDITS_FILE = "CREDITS.md";

/**
 * The cup: a painted wooden noggin, cut out of its paper. It is saved twice,
 * whole and with its mouth cleared, so a straw drawn between the two stands in
 * it. `lip` is the front edge of the mouth, left to right, as shares of the
 * picture's width and height: a straw shows above that line and is hidden
 * under it. `mouth` is how far across the picture straws may stand.
 */
export const CUP = Object.freeze({
	back: `${STRAW_ART_ROOT}/cup-back.webp`,
	front: `${STRAW_ART_ROOT}/cup-front.webp`,
	width: 396,
	height: 900,
	lip: Object.freeze([[0.159, 0.228], [0.1805, 0.2387], [0.2092, 0.2469], [0.2951, 0.2582], [0.3954, 0.2626], [0.4957, 0.2645], [0.563, 0.2651]]),
	mouth: Object.freeze([0.24, 0.53])
});

/**
 * The straw: an ear of wheat on its stem, cut out of a botanical plate, turned
 * gold, and its stem drawn out. `ear` is the share of the picture's height the
 * ear takes, and `stemX` how far across the picture the stem runs. The ear nods
 * to the right of its stem.
 */
export const STRAW = Object.freeze({
	file: `${STRAW_ART_ROOT}/straw.webp`,
	width: 57,
	height: 1102,
	ear: 0.3359,
	stemX: 0.1675
});

/** Who made each picture, for the credits beside them and the tests that hold the two together. */
export const STRAW_ART_CREDITS = Object.freeze([
	Object.freeze({
		files: Object.freeze(["cup-back.webp", "cup-front.webp"]),
		title: "Wooden Noggin",
		artist: "Wilbur M Rice",
		byline: "a watercolour by Wilbur M Rice",
		date: "c. 1941",
		source: "National Gallery of Art, Index of American Design (NGA 27064), given to Wikimedia Commons by the Gallery under its Open Access Policy",
		url: "https://commons.wikimedia.org/wiki/File:Wilbur_M_Rice,_Wooden_Noggin,_c._1941,_NGA_27064.jpg",
		licence: "CC0 1.0",
		licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
		changes: "Cut out of its paper and made smaller. The second file has the mouth cleared, so straws stand in it."
	}),
	Object.freeze({
		files: Object.freeze(["straw.webp"]),
		title: "Triticum vulgare, a plate of Icones et descriptiones graminum austriacorum",
		artist: "Nikolaus Thomas Host",
		// Host wrote the book; the page that holds the scan doesn't say who drew its plates.
		byline: "from the book by Nikolaus Thomas Host",
		date: "1801 to 1809",
		source: "By way of Wikimedia Commons",
		url: "https://commons.wikimedia.org/wiki/File:Triticum_aestivum_illustration_(01).jpg",
		licence: "Public domain",
		licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
		changes: "One ear and its stem cut out of the plate, stood upright, turned from green to gold, and the stem drawn out and made stouter."
	})
]);

/**
 * @param {number} x How far across the cup's picture, as a share of its width.
 * @returns {number} How far down the picture the front of the mouth is there, as a share of its height.
 */
export function lipAt(x) {
	const { lip } = CUP;
	if (x <= lip[0][0]) return lip[0][1];
	for (let index = 1; index < lip.length; index++) {
		const [x0, y0] = lip[index - 1];
		const [x1, y1] = lip[index];
		if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
	}
	return lip.at(-1)[1];
}

/** @returns {string} The credits file, an entry for each picture. */
export function strawArtCredits() {
	const entries = STRAW_ART_CREDITS.flatMap(({ files, title, byline, date, source, url, licence, licenceUrl, changes }) => [
		`## ${files.map((file) => `\`${file}\``).join(", ")}`,
		"",
		`[${title}](${url}), ${byline}, ${date}. ${source}. [${licence}](${licenceUrl}).`,
		"",
		changes,
		""
	]);
	return ["# Draw Straws pictures", "", "The cup and the straw Draw Straws is played with. Neither is this system's own work. Both are free of copyright, so neither asks for a credit; they are credited here all the same, with what was changed in each.", "", ...entries].join("\n");
}
