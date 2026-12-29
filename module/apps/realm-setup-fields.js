/**
 * The Custom Realm section of the New Realm dialog: its rows, and the way its
 * fields answer each other.
 */
import { t } from "../chat/cards.js";
import { barrierCount } from "../rules/realm.js";
import { BOOK_SETUP, ONE_SHOT_SETUPS, SETUP_LIMITS, SETUP_PARTS, oneShotSetup, setupBarriers, setupFieldValues, within } from "../rules/realm-setup.js";
import { BOOK_LANDMARK_TYPES } from "../rules/realm.js";

/**
 * The Custom Realm rows: the map's size, then each part the generator rolls,
 * with the book's numbers (p14) filled in.
 * @returns {{key: string, label: string, rollable: boolean, note: string|null,
 *   fields: {name: string, label: string|null, value: number, min: number, max: number, tight?: boolean, after?: string}[],
 *   more: object[], moreNote: string|null}[]} `more` are fields a part may fill in beyond its own, such as a count for one type of Landmark.
 *   A `tight` field's number runs straight on from its label, as d12 does; `after` is read on the same line after the number.
 */
export function setupParts() {
	const field = (key, value, name = key, label = null) => ({ name: `setup.${name}`, label, value, ...SETUP_LIMITS[key] });
	const labelled = (key, value) => field(key, value, key, t(`realm.setup.fields.${key}`));
	const fields = {
		terrain: [{ ...labelled("cluster", BOOK_SETUP.cluster), tight: true }, labelled("lakes", BOOK_SETUP.lakes)],
		rivers: [],
		holdings: [field("holdings", BOOK_SETUP.holdings)],
		myths: [field("myths", BOOK_SETUP.myths)],
		// "From 3 to 4 of each type", read as one line.
		landmarks: [
			field("landmarks", BOOK_SETUP.landmarks.min, "landmarks.min", t("realm.setup.fields.landmarksMin")),
			{ ...field("landmarks", BOOK_SETUP.landmarks.max, "landmarks.max", t("realm.setup.fields.landmarksMax")), after: t("realm.setup.notes.landmarks") }
		],
		barriers: [field("barriers", setupBarriers(BOOK_SETUP))]
	};
	const notes = ["rivers", "holdings", "myths", "barriers"];
	// Each type of Landmark may be given a count of its own (p202); left blank, it takes the range above.
	const more = {
		landmarks: BOOK_LANDMARK_TYPES.map((type) => ({ ...field("landmarks", "", `landmarks.types.${type}`, t(`realm.landmarks.${type}`)), placeholder: "—" }))
	};
	return [
		{ key: "map", label: t("realm.setup.parts.map"), rollable: false, note: null, fields: [labelled("cols", BOOK_SETUP.cols), labelled("rows", BOOK_SETUP.rows)] },
		...SETUP_PARTS.map((key) => ({
			key,
			label: t(`realm.setup.parts.${key}`),
			rollable: true,
			note: notes.includes(key) ? t(`realm.setup.notes.${key}`) : null,
			fields: fields[key],
			more: more[key] ?? [],
			moreNote: more[key] ? t(`realm.setup.more.${key}`) : null
		}))
	];
}

/**
 * What the Custom Realm page starts from: a typical Realm, the first, or one
 * of the Realms for a single session.
 * @returns {{key: string, label: string}[]} A typical Realm's key is blank.
 */
export const setupStarts = () => [
	{ key: "", label: t("realm.setup.starts.typical") },
	...Object.keys(ONE_SHOT_SETUPS).map((key) => ({ key, label: t(`realm.setup.starts.${key}`) }))
];

/**
 * Wire up the Custom Realm fields. The numbers are the book's, and locked,
 * until the GM ignores the rules; a part left to draw by hand has no numbers to
 * give. Until the GM sets the Barriers themselves, they stay at one sixth of
 * the map. Starting from a Realm for a single session ignores the rules and
 * fills in its numbers, with every part rolled; they can be changed from there.
 * @param {HTMLElement} element The dialog.
 */
export function wireSetupFields(element) {
	const ignore = element.querySelector("[data-setup-ignore]");
	if (!ignore) return;
	const numbers = [...element.querySelectorAll("[data-setup-number]")];
	const barriers = element.querySelector('[name="setup.barriers"]');
	const sides = ["cols", "rows"].map((key) => ({ key, input: element.querySelector(`[name="setup.${key}"]`) }));

	const refresh = () => {
		for (const part of element.querySelectorAll("[data-setup-part]")) {
			const off = part.querySelector("[data-setup-roll]")?.checked === false;
			part.classList.toggle("is-off", off);
			for (const input of part.querySelectorAll("[data-setup-number]")) input.disabled = !ignore.checked || off;
		}
		// A type of Landmark's own count is only asked for once the rules are ignored.
		for (const more of element.querySelectorAll("[data-setup-more]")) more.hidden = !ignore.checked;
	};
	const start = element.querySelector("[data-setup-start]");
	const toBook = () => {
		for (const input of numbers) input.value = input.dataset.book;
		delete barriers?.dataset.edited;
	};
	ignore.addEventListener("change", () => {
		if (!ignore.checked) {
			toBook();
			// The book's numbers are a typical Realm's again.
			if (start) start.value = "";
		}
		refresh();
	});
	start?.addEventListener("change", () => {
		const setup = oneShotSetup(start.value);
		toBook();
		ignore.checked = Boolean(setup);
		if (setup) {
			const values = setupFieldValues(setup);
			for (const input of numbers) if (input.name in values) input.value = values[input.name];
			for (const box of element.querySelectorAll("[data-setup-roll]")) box.checked = true;
		}
		refresh();
	});
	for (const box of element.querySelectorAll("[data-setup-roll]")) box.addEventListener("change", refresh);
	barriers?.addEventListener("input", () => { barriers.dataset.edited = "true"; });
	for (const { input } of sides) {
		input?.addEventListener("input", () => {
			if (!barriers || barriers.dataset.edited) return;
			const [cols, rows] = sides.map(({ key, input: side }) => within(side?.value, SETUP_LIMITS[key].min, SETUP_LIMITS[key]));
			barriers.value = barrierCount({ cols, rows });
		});
	}
	refresh();
}
