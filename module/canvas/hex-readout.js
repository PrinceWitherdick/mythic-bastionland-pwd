import { hexName } from "../actions/hex-names.js";
import { getHexSharedRecord } from "../actions/hex-shared.js";
import { getHexVisits } from "../actions/journey.js";
import { getRealm, hexHiddenByHand, isRealmScene, sceneGeometry } from "../actions/realm.js";
import { hexFoggedForMe, realmFogHoldingsShow } from "../actions/realm-fog.js";
import { sightedMarkAt } from "../actions/sighted.js";
import { realmKnown } from "../actions/solo.js";
import { t } from "../chat/cards.js";
import { hexSummary } from "../rules/realm.js";
import { knownToPlayers } from "../rules/travels.js";
import { hexAt, hexKey } from "../rules/realm-geometry.js";
import { clipText } from "../rules/text.js";
import { read } from "../client-settings.js";
import { followMap, hotbarFloor, mapOnScreen, panelScreen } from "../apps/map-screen.js";
import { SYSTEM_ID } from "../system-id.js";
import { landmarkLabelKey } from "../rules/landmarks.js";
import { hexNumbering, hexPointWords } from "../rules/hex-numbers.js";

/** World setting: whether the readout leads with the hex's column and row, for everyone at the table. */
const COORDINATES_SETTING = "hexCoordinates";

/** Client setting: whether this browser shows the readout at all. Everyone else at the table keeps their own choice. */
const SHOWN_SETTING = "hexReadoutShown";

/** @type {HTMLElement|null} */
let chip = null;

/** What the chip last showed, so moving within a hex doesn't redraw it. */
let shown = null;

/** Whether the pointer is over the canvas, where there may be a hex to name. */
let pointer = false;

/** The chip's size, measured when its words change, so following the map doesn't lay the page out every frame. */
let size = null;

/** Stops the chip following the map as it's panned and zoomed. */
let unfollow = null;

/** Whether this browser names the hex under the pointer, kept here so a pointer move doesn't read the setting. */
let readoutShown = true;

/** The most of a telling or the Company's note the readout shows, in characters, so one can't fill all its rows alone. */
const NOTE_LENGTH = 140;

/** How far below the map's foot the chip stands, and how far it keeps from the hotbar. */
const GAP = 12;

const onPointerMove = () => {
	pointer = true;
	updateHexReadout();
};

/** Off the map, such as onto the sidebar or a window, there's no hex to name. */
const onPointerLeave = () => {
	pointer = false;
	updateHexReadout();
};

/**
 * Where the readout stands: centred under the map's foot, or under Finish
 * where that stands there, while a Realm is drawn. Kept above the hotbar, where
 * it goes over Finish instead of onto it, and inside the room the interface
 * leaves at the sides.
 * @param {{left: number, top: number, right: number, bottom: number}} map Where the map is on screen.
 * @param {object} options
 * @param {number} options.width The chip's width.
 * @param {number} options.height The chip's height.
 * @param {{left: number, top: number, right: number, bottom: number}} options.screen The room the interface leaves.
 * @param {number} [options.floor] The top of the hotbar.
 * @param {{top: number, bottom: number}|null} [options.under] Finish, where it stands under the map.
 * @param {number} [options.gap]
 * @returns {{left: number, top: number}}
 */
export function readoutPlacement(map, { width, height, screen, floor = Infinity, under = null, gap = GAP }) {
	const left = Math.min(Math.max(screen.left, ((map.left + map.right) / 2) - (width / 2)), Math.max(screen.left, screen.right - width));
	const lowest = floor - gap - height;
	let top = Math.min((under ? under.bottom : map.bottom) + gap, lowest);
	if (under && top + height + gap > under.top && top < under.bottom + gap) top = under.top - gap - height;
	return { left: Math.round(left), top: Math.round(Math.max(screen.top, top)) };
}

/** @returns {{top: number, bottom: number}|null} Finish, where it stands under the map rather than beside Place the Company over it. */
function finishUnder(map) {
	const rect = document.getElementById("bastionland-realm-drawing-finish")?.getBoundingClientRect();
	return rect?.height && rect.top > (map.top + map.bottom) / 2 ? rect : null;
}

/** Stand the chip under the map's foot. */
function placeChip() {
	if (!chip || chip.hidden) return;
	const map = mapOnScreen();
	if (!map) return;
	size ??= chip.getBoundingClientRect();
	const { left, top } = readoutPlacement(map, { width: size.width, height: size.height, screen: panelScreen(), floor: hotbarFloor(), under: finishUnder(map) });
	chip.style.transform = `translate(${left}px, ${top}px)`;
}

/** Register the readout's setting. Called during init. */
export function registerHexReadoutSetting() {
	game.settings.register(SYSTEM_ID, COORDINATES_SETTING, {
		name: "bastionland.realm.readout.settings.coordinates.name",
		hint: "bastionland.realm.readout.settings.coordinates.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: true,
		onChange: () => updateHexReadout({ force: true })
	});
	game.settings.register(SYSTEM_ID, SHOWN_SETTING, {
		name: "bastionland.settings.hexReadoutShown.name",
		hint: "bastionland.settings.hexReadoutShown.hint",
		scope: "client",
		config: true,
		type: Boolean,
		default: true,
		onChange: (value) => {
			readoutShown = value !== false;
			updateHexReadout({ force: true });
		}
	});
}

/** @returns {boolean} */
const showsCoordinates = () => game.settings.get(SYSTEM_ID, COORDINATES_SETTING) === true;

/**
 * What the readout tells of a hex the Fog of War hides: where it is, and its
 * Holding while the Realm's Holdings show through the fog.
 * @param {ReturnType<typeof hexSummary>} summary
 * @param {boolean} holdingsShow Whether the Realm's Holdings show through its fog.
 * @returns {ReturnType<typeof hexSummary>}
 */
export const foggedSummary = (summary, holdingsShow) => ({ hex: summary.hex, holding: holdingsShow ? summary.holding : null });

/**
 * @param {ReturnType<typeof hexSummary>} summary
 * @param {object} [options]
 * @param {boolean} [options.coordinates] Lead with the hex's column and row.
 * @param {string} [options.name] The name the GM gave the hex, which leads before them.
 * @param {{note: string}|null} [options.sighted] Something seen standing there from afar and not yet reached (p197).
 * @param {boolean} [options.visited] The Company has been there.
 * @param {boolean} [options.unexplored] The Fog of War hides it.
 * @returns {[string, string]} The readout's line, parted where the ring of what was seen from afar stands: what comes
 *   before it, and from its words on. The second is empty where nothing was seen.
 */
export function hexLine(summary, { coordinates = false, name = "", sighted = null, visited = false, unexplored = false, numbering = null } = {}) {
	const parts = [];
	if (unexplored) parts.push(t("realmFog.readout.unexplored"));
	// Only a GM is told of what's hidden, so only a GM sees it marked.
	const marked = (text, revealed) => (revealed === false ? t("realm.readout.hidden", { name: text }) : text);
	if (summary.terrain) parts.push(marked(t(`realm.terrain.${summary.terrain}`), summary.terrainRevealed));
	if (summary.holding) {
		const name = summary.holding.name || t(`realm.holdings.${summary.holding.style}`);
		parts.push(marked(summary.holding.seat ? t("realm.readout.seat", { name }) : name, summary.holding.revealed));
	}
	if (summary.myth) parts.push(t(summary.myth.revealed ? "realm.readout.myth" : "realm.readout.hiddenMyth", { number: summary.myth.number }));
	if (summary.landmark) {
		const type = t(landmarkLabelKey(summary.landmark));
		const named = summary.landmark.name ? `${type}: ${summary.landmark.name}` : type;
		parts.push(summary.landmark.revealed ? named : t("realm.readout.hidden", { name: named }));
	}
	const seen = [];
	// Everybody sees that something stands there, in the Referee's words, but not what it is.
	if (sighted) seen.push(sighted.note ? t("seenFromAfar.readoutNote", { note: sighted.note }) : t("seenFromAfar.readout"));
	(sighted ? seen : parts).push(...(visited ? [t("realm.readout.visited")] : []));
	const where = coordinates ? hexPointWords(summary.hex, numbering, t) : "";
	const lead = [name, where].filter(Boolean).join(" ");
	const [text, after] = [parts.join(" · "), seen.join(" · ")];
	// A name is set off from what's there; a column and row alone lead straight into it.
	const gap = name ? " · " : " ";
	const before = [lead, text].filter(Boolean).join(gap);
	if (!before || !after) return [before, after];
	return [before + (text ? " · " : gap), after];
}

/**
 * @param {Parameters<typeof hexLine>} args As hexLine takes them.
 * @returns {string} e.g. "(5, 7) Forest · Castle, Seat of Power · visited", or "The Weeping Fen (5, 7) · Bog"
 *   for a hex with a name. Empty where the hex holds nothing worth naming.
 */
export const describeHex = (...args) => hexLine(...args).join("");

/** @returns {HTMLElement} The ring with a question in it that marks the hex on the map (sighted-marks.js), for the words that say what it is. */
function sightedRing() {
	const ring = document.createElement("span");
	ring.className = "bastionland-hex-readout__ring";
	ring.setAttribute("aria-hidden", "true");
	ring.textContent = "?";
	return ring;
}

/**
 * What the players were told of a hex, and what they wrote of it, each cut
 * short to fit, for the readout's second line. Everyone sees it: both are the
 * players' already.
 * @param {object} notes
 * @param {string} [notes.told] The latest thing the Referee told the players of it.
 * @param {string} [notes.party] The Company's own note on it.
 * @returns {string} Empty where there is neither.
 */
export function describeHexNotes({ told = "", party = "" } = {}) {
	return [
		told && t("realm.readout.told", { note: clipText(told, NOTE_LENGTH) }),
		party && t("realm.readout.party", { note: clipText(party, NOTE_LENGTH) })
	].filter(Boolean).join(" · ");
}

/** Show the hex under the pointer on a Realm Scene. Called when the canvas is ready. */
export function attachHexReadout() {
	detachHexReadout();
	if (!isRealmScene(canvas.scene)) return;
	readoutShown = read(SHOWN_SETTING, true) !== false;
	chip = document.createElement("div");
	chip.className = "bastionland-hex-readout";
	chip.hidden = true;
	document.body.append(chip);
	canvas.stage.on("pointermove", onPointerMove);
	canvas.app?.view?.addEventListener("pointerleave", onPointerLeave);
	unfollow = followMap(placeChip);
}

/** Take the readout down, as the canvas goes. */
export function detachHexReadout() {
	canvas?.stage?.off("pointermove", onPointerMove);
	canvas?.app?.view?.removeEventListener("pointerleave", onPointerLeave);
	unfollow?.();
	unfollow = null;
	chip?.remove();
	chip = null;
	shown = null;
	pointer = false;
	size = null;
}

/**
 * Update the readout for where the pointer is.
 * @param {object} [options]
 * @param {boolean} [options.force] Redraw even if the pointer hasn't left the hex, such as after the Realm changed.
 */
export function updateHexReadout({ force = false } = {}) {
	if (!chip) return;
	const scene = canvas.scene;
	const entry = getRealm(scene);
	const g = entry && sceneGeometry(scene);
	const hex = g && pointer && readoutShown ? hexAt(g, canvas.mousePosition) : null;
	if (!hex) {
		// Every pointer move off the hexes comes here: hiding it again would style it again.
		if (!chip.hidden) chip.hidden = true;
		shown = null;
		return;
	}
	// Within the hex already shown, the chip stays where it stands: following the map moves it.
	if (!force && shown === hexKey(hex)) return;
	shown = hexKey(hex);
	const handHidden = hexHiddenByHand(scene, hex);
	// In solo play the Referee reads it as the Company knows it.
	const known = hexSummary(realmKnown(entry.realm, scene), g, hex, { showHidden: game.user.isGM, hiddenByHand: handHidden });
	// Under the Fog of War, nothing of the hex but where it is, and its Holding where those show through.
	const unexplored = hexFoggedForMe(scene, hex);
	const summary = unexplored ? foggedSummary(known, realmFogHoldingsShow(scene)) : known;
	// A mark stands only while something there is still hidden.
	const sighted = sightedMarkAt(scene, entry.realm, hex, () => handHidden);
	const visited = !unexplored && Boolean(getHexVisits(scene, hex));
	const record = getHexSharedRecord(scene, hex);
	// The players see a hex's name once it's one of their places, so naming a hex ahead of them gives nothing away.
	const named = hexName(scene, hex);
	const name = named && (game.user.isGM || knownToPlayers({ visits: visited, record, mark: sighted })) ? named : "";
	const [before, seen] = hexLine(summary, { coordinates: showsCoordinates(), name, sighted, visited, unexplored, numbering: hexNumbering(scene) });
	const notes = describeHexNotes({ told: record?.told?.at(-1)?.note, party: record?.party?.text });
	const line = seen ? [before, sightedRing(), seen] : [before];
	const rows = [line, [notes]].filter((row) => row.some(Boolean));
	chip.replaceChildren(...rows.map((row, index) => {
		const span = document.createElement("span");
		span.className = index ? "bastionland-hex-readout__notes" : "bastionland-hex-readout__line";
		span.append(...row);
		return span;
	}));
	chip.hidden = !rows.length;
	size = null;
	placeChip();
}
