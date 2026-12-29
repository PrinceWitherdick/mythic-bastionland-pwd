import { loadArtIndex } from "../book-art/art-index.js";
import { slugify } from "../rules/book-art.js";
import { titleKnightType } from "../rules/creation.js";
import { knightEntryByType } from "../rules/knight-tables.js";
import { SYSTEM_ID } from "../system-id.js";
import { ArtPopout } from "./ArtPopout.js";

/** As wide as the Knight sheet it's opened from, where the page's print reads at about the sheet's own size. */
const WIDTH = 860;

/** A page of the book, tall for its width. */
const PAGE_RATIO = 792 / 612;

/** What's left of the screen around the window, across and down. */
const MARGIN = Object.freeze({ across: 40, down: 80 });

/**
 * A Knight's page of the book, opened from their sheet: the picture Import PDF
 * drew of it. It fills the window's width and scrolls, since a page fitted
 * whole to the screen is too small to read, and grows as the window is widened.
 */
export class KnightPage extends ArtPopout {
	static DEFAULT_OPTIONS = {
		classes: ["bastionland-knight-page-window"]
	};

	/** @override */
	async _preFirstRender(context, options) {
		await super._preFirstRender(context, options);
		// ImagePopout has sized the window to show the picture whole.
		const width = Math.min(WIDTH, window.innerWidth - MARGIN.across);
		Object.assign(options.position, { width, height: Math.min(Math.round(width * PAGE_RATIO), window.innerHeight - MARGIN.down) });
	}
}

/**
 * The picture of a Knight's page, by the name they're known by. Import PDF
 * saves one set for every world on the server, so a world finds it there
 * whichever of them read the book.
 * @param {{isSquire?: boolean, knightType?: string}} knight The Knight's system data.
 * @returns {Promise<{src: string, title: string}|null>} Null for a Squire, a Knight the book doesn't have, or before Import PDF.
 */
export async function knightPageOf(knight) {
	const type = titleKnightType(knight);
	if (!type) return null;
	const entry = knightEntryByType(await loadArtIndex(), type);
	return entry?.pagePicture ? { src: entry.pagePicture, title: entry.name } : null;
}

/**
 * Open a Knight's page, or bring it forward if it's open already.
 * @param {{src: string, title: string}} picture From knightPageOf.
 * @returns {KnightPage}
 */
export function openKnightPage({ src, title }) {
	const id = `${SYSTEM_ID}-page-${slugify(src)}`;
	const page = foundry.applications.instances.get(id) ?? new KnightPage({ id, src, window: { title, icon: "fa-solid fa-book-open" } });
	page.render({ force: true });
	return page;
}
