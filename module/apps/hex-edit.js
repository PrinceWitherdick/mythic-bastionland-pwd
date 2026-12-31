import { drawOne } from "../actions/draw-one.js";
import { hexLabel } from "../actions/hex-names.js";
import { editRealmByHand, getRealm, realmUndoState } from "../actions/realm.js";
import { loadArtIndex, mythEntry, mythLookup, seerEntry, withPage } from "../book-art/art-index.js";
import { t } from "../chat/cards.js";
import { freshRandom } from "../rules/random.js";
import { oncePerKey } from "../rules/queue.js";
import { offeredLandmarks } from "../actions/blog-landmarks.js";
import { liveRealm } from "../actions/myth-notes.js";
import { askRevealMyth } from "../actions/myth-reveal.js";
import { ownKnightIndexEntries } from "../actions/own-knights.js";
import { ownMythEntries } from "../actions/own-myths.js";
import { spreads } from "../rules/book-art.js";
import { isOwnRecord, recordOfRef, recordRef } from "../rules/knight-refs.js";
import {
	HOLDING_STYLES,
	LANDMARK_VARIANTS,
	OMEN_COUNT,
	PAIRED_LANDMARK,
	TERRAIN,
	barriersAround,
	featureAt,
	terrainAt,
	validateRealm
} from "../rules/realm.js";
import {
	FEATURE_KINDS,
	editFeature,
	knownPondPartner,
	pairPonds,
	paintTerrain,
	placeFeature,
	placeMyth,
	placeSeer,
	pondPartner,
	setRevealed,
	unusedMythNumbers
} from "../rules/realm-edits.js";
import { mythSlots, mythsNotEchoed, rollFreeMyth, rollFreeSeer } from "../rules/realm-myths.js";
import { landmarkLabelKey } from "../rules/landmarks.js";
import { hexKey, parseHexKey, sameHex } from "../rules/realm-geometry.js";
import { markMythOmen } from "../actions/omens.js";
import { moveMythNumber } from "../actions/myth-numbers.js";
import { secretsKeptOn } from "../actions/solo.js";
import { openMythChooser } from "./MythChooser.js";
import { inputDialog } from "./ui.js";

/**
 * Edit this hex, the GM's window opened from Edit hex in the title bar of Places
 * (HexEditor.js): the hex's terrain, the Holding, Myth or Landmark in it, and its Barriers. The paint palette lays
 * most of a Realm; this is where a Myth is placed and rolled or picked, a Holding named,
 * a Sanctum's Seer rolled or picked, a Ruin's Myth picked, and a Myth or Landmark hidden or revealed.
 */

/** @returns {string} The kind of feature in a hex, or "none". */
const kindHere = ({ holding, myth, landmark }) => (holding ? "holding" : myth ? "myth" : landmark ? "landmark" : "none");

/** @returns {number|undefined} A whole number from a form value, or undefined when there isn't one. */
const whole = (value) => (value === "" || value === null || !Number.isFinite(Number(value)) ? undefined : Math.trunc(Number(value)));

/** The Leads To choice for a Pond whose pair is still to be found, played alone: picking it changes nothing. */
const UNFOUND_PAIR = "unfound";

/**
 * @param {object} realm The whole Realm.
 * @param {{col: number, row: number}} hex
 * @returns {boolean} Whether the hex holds a Pond whose partner is still to be found.
 */
const hidesPartner = (realm, hex) => {
	const partner = pondPartner(realm, featureAt(realm, hex).landmark);
	return Boolean(partner && !partner.revealed);
};

/** The fields of the window, each written on its own as it changes. */
export const HEX_EDIT_FIELDS = Object.freeze(["terrain", "kind", "seat", "disputed", "number", "myth", "d6", "d12", "seer", "echo", "seerD6", "seerD12", "style", "type", "variant", "pair", "holdingName"]);

/**
 * A list to pick from by name: everything on one of the book's d6-then-d12
 * tables, then what the Referee wrote.
 * @param {object} data
 * @param {object|null|undefined} data.now What the Realm records now: a roll, or one the Referee wrote.
 * @param {object[]} [data.own] Those the Referee wrote.
 * @param {(record: object) => {name: string}} data.look
 * @param {Map<string|null, string>} [data.held] Where each one already in use is, by ref, to say beside its name.
 * @param {boolean} [data.heldBarred] Whether one in use can't be picked.
 * @param {boolean} [data.optional] Whether none at all can be picked.
 * @returns {{blank: {selected: boolean, disabled: boolean}|null, book: object[], own: object[]}} `blank` is the row for none.
 */
function pickList({ now, own = [], look, held = new Map(), heldBarred = false, optional = false }) {
	const current = recordRef(now);
	const choices = (records) => records
		.map((record) => ({ ref: recordRef(record), name: look(record).name }))
		.sort((a, b) => a.name.localeCompare(b.name))
		.map(({ ref, name }) => ({
			value: ref,
			label: held.has(ref) ? t("realm.panel.pickHeld", { name, where: held.get(ref) }) : name,
			selected: ref === current,
			disabled: heldBarred && held.has(ref)
		}));
	// One whose Journal entry has been deleted is still here, and the box says so.
	const gone = isOwnRecord(now) && !own.some((record) => record.own === now.own);
	return {
		blank: optional || !current ? { selected: !current, disabled: !optional } : null,
		book: choices(spreads()),
		own: choices(gone ? [...own, now] : own)
	};
}

/**
 * The Seers to pick from for a Sanctum. One living at another Sanctum says
 * where, since no two of a rolled Realm's share a Seer (p26), but can still be picked.
 * @param {object} landmark The Sanctum.
 * @param {object} data
 * @param {Scene} data.scene
 * @param {object} data.known The Realm as the Company knows it, so an unfound Sanctum isn't given away.
 * @param {object|null} data.index The art index.
 * @returns {ReturnType<typeof pickList>}
 */
const seerChoices = (landmark, { scene, known, index }) => pickList({
	now: landmark.seer,
	own: ownKnightIndexEntries().seers.map(({ own }) => ({ own })),
	look: (seer) => seerEntry(index, seer),
	held: new Map(known.landmarks
		.filter((other) => other.type === "sanctum" && !sameHex(other.hex, landmark.hex))
		.map((other) => [recordRef(other.seer), t("realm.panel.pickAt", { hex: hexLabel(other.hex, scene) })]))
});

/**
 * The Myths to pick from for a hex's Myth. A Realm never holds the same Myth
 * twice (p27), so one it already has says its number and can't be picked.
 * @param {object} myth The Myth in the hex.
 * @param {object} realm
 * @param {object|null} index The art index.
 * @returns {ReturnType<typeof pickList>}
 */
const mythChoices = (myth, realm, index) => pickList({
	now: myth,
	own: ownMythEntries().map(({ id }) => ({ own: id })),
	// The number is for one the Referee wrote and has since deleted, which goes by it.
	look: (record) => mythEntry(index, { number: myth.number, ...record }),
	held: new Map(realm.myths
		.filter((other) => other.number !== myth.number)
		.map((other) => [recordRef(other), t("mythChooser.takenBy", { number: other.number })])),
	heldBarred: true
});

/**
 * The Myths to pick from for a Ruin to echo: those Echo a Myth could roll for
 * it, and the one it echoes now, though that has since come into the Realm.
 * @param {object} realm The whole Realm.
 * @param {{col: number, row: number}} hex The Ruin's.
 * @param {object} data
 * @param {Scene} data.scene
 * @param {object|null} data.index The art index.
 * @returns {ReturnType<typeof pickList> & {reference: string|null}}
 */
function echoChoices(realm, hex, { scene, index }) {
	const ruin = featureAt(realm, hex).landmark;
	const now = recordRef(ruin.echo);
	const passed = new Set(mythsNotEchoed(realm, liveRealm(scene, realm), ruin).map(recordRef));
	const choices = pickList({ now: ruin.echo, look: (roll) => mythEntry(index, roll), optional: true });
	const { name, page } = now ? mythEntry(index, ruin.echo) : {};
	return {
		...choices,
		book: choices.book.filter(({ value }) => value === now || !passed.has(value)),
		reference: now ? withPage(name, page) : null
	};
}

/**
 * What the window shows for one hex.
 * @param {object} data
 * @param {Scene} data.scene
 * @param {object} data.realm The whole Realm.
 * @param {object} data.known The Realm as the Company knows it (realmKnown).
 * @param {object} data.g The Scene's geometry.
 * @param {{col: number, row: number}} data.hex
 * @param {object|null} data.index The art index, for the Myth's and Seer's names and pages.
 * @returns {object|null} Null without a hex.
 */
export function hexEditContext({ scene, realm, known, g, hex, index }) {
	if (!realm || !hex) return null;
	const { canUndo, canRedo } = realmUndoState(scene);
	// Played alone, the hex is shown as the Company knows it, and what stands in it isn't changed here,
	// since a hex that looks empty may still hold what's to be found.
	const solo = secretsKeptOn(scene);
	const here = featureAt(known, hex);
	const terrain = terrainAt(realm, g, hex);
	const option = (value, label, selected) => ({ value, label, selected });

	let myth = null;
	if (here.myth) {
		const { name, page } = mythEntry(index, here.myth);
		myth = {
			// Any of the Realm's numbers: one another Myth has, that Myth takes this one's (myth-numbers.js).
			numbers: Array.from({ length: mythSlots(realm) }, (_, index) => index + 1).map((number) => option(number, number, number === here.myth.number)),
			// Played alone, the Myths not offered would give away the unfound.
			choices: solo ? null : mythChoices(here.myth, realm, index),
			d6: here.myth.d6,
			d12: here.myth.d12,
			// A Myth the Referee wrote has no roll or page: typing a roll makes it one of the book's.
			reference: withPage(name, page),
			omens: t("realm.panel.omensSeen", { omen: here.myth.omen, count: OMEN_COUNT }),
			revealed: here.myth.revealed
		};
	}

	// The Landmark's name is the Lay of the Land's own box, so it isn't asked for twice.
	let landmark = null;
	if (here.landmark) {
		const { seer, type: kind, variant } = here.landmark;
		const reference = seer && seerEntry(index, seer);
		// The kinds offered, and this one's own even where its setting is now off.
		const offered = offeredLandmarks();
		const types = offered.includes(kind) ? offered : [...offered, kind];
		// Played alone, a pair still to be found is kept, and not named.
		const { partner, unfound } = knownPondPartner(realm, known, here.landmark);
		landmark = {
			types: types.map((type) => option(type, t(`realm.landmarks.${type}`), type === kind)),
			// Which Grotto, Fountain or Willow it is.
			variants: LANDMARK_VARIANTS[kind]?.map((value) => option(value, t(landmarkLabelKey({ type: kind, variant: value })), value === variant)) ?? null,
			// The Pond it leads to: any other Pond the Referee can see, or none, so it leads out of the Realm.
			// Played alone, not one whose own partner is still to be found, since pairing it would unpair that one.
			pairs: kind === PAIRED_LANDMARK
				? [
					option("", t("realm.landmarks.pairNone"), !partner && !unfound),
					...(unfound ? [option(UNFOUND_PAIR, t("realm.landmarks.pairHidden"), true)] : []),
					...known.landmarks
						.filter((other) => other.type === PAIRED_LANDMARK && !sameHex(other.hex, hex))
						.filter((other) => !solo || !knownPondPartner(realm, known, other).unfound)
						.map((other) => option(hexKey(other.hex), hexLabel(other.hex, scene), Boolean(partner) && sameHex(partner.hex, other.hex)))
				]
				: null,
			// Its pair, and its type, can't be changed without unpairing the one not yet found.
			pairLocked: unfound,
			seers: kind === "sanctum" ? seerChoices(here.landmark, { scene, known, index }) : null,
			echo: kind === "ruin" && !solo ? echoChoices(realm, hex, { scene, index }) : null,
			seer,
			reference: reference ? withPage(reference.name, reference.page) : null,
			revealed: here.landmark.revealed
		};
	}

	return {
		solo,
		undoDisabled: !canUndo,
		redoDisabled: !canRedo,
		terrains: TERRAIN.map((key, number) => ({ value: number + 1, label: t(`realm.terrain.${key}`), active: number + 1 === terrain })),
		kinds: ["none", ...FEATURE_KINDS].map((value) => option(value, t(`realm.panel.kinds.${value}`), value === kindHere(here))),
		holding: here.holding && {
			styles: HOLDING_STYLES.map((style) => option(style, t(`realm.holdings.${style}`), style === here.holding.style)),
			name: here.holding.name,
			seat: here.holding.seat,
			// Another Holding may claim the Seat too (p202).
			disputed: Boolean(here.holding.disputed)
		},
		myth,
		landmark,
		// One line of the edges that are barred, rather than a chip per edge:
		// they are laid with the brush on the map, so the window only reports them.
		barriers: barriersAround(known, g, hex, { showHidden: true }).map(({ direction, revealed }) => {
			const state = revealed ? "revealed" : "hidden";
			return { label: t(`realm.directions.${direction}`), state, stateLabel: t(`realm.panel.barrier.${state}`) };
		}),
		noBarriers: t("realm.panel.barrier.none"),
		problems: solo ? [] : validateRealm(realm, g).filter((problem) => problem.key === hexKey(hex)).map((problem) => t(`realm.problems.${problem.reason}`))
	};
}

/**
 * Write the field that changed, and only that field: writing the whole form
 * could put back what an earlier change, still being saved, had changed.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {string} field One of HEX_EDIT_FIELDS.
 * @param {unknown} value
 * @returns {Promise<boolean>}
 */
export function writeHexField(scene, hex, field, value) {
	// A new number trades with the Myth that has it, and takes the Myth's notes and records with it.
	if (field === "number") return moveMythNumber(scene, (realm) => featureAt(realm, hex).myth?.number, whole(value)).then(Boolean);
	// What's placed new is rolled, a Myth on the Myths table and a Sanctum's Seer on the Knights table, as a rolled Realm's are.
	return editRealmByHand(scene, (realm, g, byHand) => {
		switch (field) {
			case "terrain":
				return paintTerrain(realm, g, [hex], whole(value), { step: true });
			case "kind":
				if (value === kindHere(featureAt(realm, hex))) return realm;
				return placeFeature(realm, g, hex, value === "none" ? null : { kind: value }, byHand);
			case "seat":
				return editFeature(realm, g, hex, { seat: Boolean(value) });
			case "disputed":
				return editFeature(realm, g, hex, { disputed: Boolean(value) });
			case "myth": {
				const { myth } = featureAt(realm, hex);
				const picked = recordOfRef(value);
				// Never one the Realm has, this hex's own included, which keeps its Omens.
				if (!myth || !picked || realm.myths.some((other) => recordRef(other) === value)) return realm;
				return placeMyth(realm, g, { number: myth.number, hex, ...picked });
			}
			case "echo":
				return featureAt(realm, hex).landmark?.type === "ruin" ? editFeature(realm, g, hex, { echo: recordOfRef(value) }) : realm;
			case "d6":
			case "d12":
				return editFeature(realm, g, hex, { [field]: whole(value) });
			case "seer":
				return placeSeer(realm, g, hex, recordOfRef(value));
			case "seerD6":
				return editFeature(realm, g, hex, { seer: { d6: whole(value) } });
			case "seerD12":
				return editFeature(realm, g, hex, { seer: { d12: whole(value) } });
			case "type":
				// Played alone, a Pond whose partner is still to be found stays a Pond, so that one keeps its pair.
				if (value !== PAIRED_LANDMARK && secretsKeptOn(scene) && hidesPartner(realm, hex)) return realm;
				return editFeature(realm, g, hex, { type: value }, byHand);
			case "style":
			case "variant":
				return editFeature(realm, g, hex, { [field]: value });
			case "pair":
				// Played alone, a Pond not yet found is never unpaired from here, as a found one's choice is changed.
				return value === UNFOUND_PAIR ? realm : pairPonds(realm, hex, parseHexKey(value), { keepHidden: secretsKeptOn(scene) });
			case "holdingName":
				return editFeature(realm, g, hex, { name: value });
			default:
				return realm;
		}
	});
}

/**
 * Write one field of the window as it's changed.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {HTMLInputElement|HTMLSelectElement} field
 * @returns {Promise<boolean>|undefined} Undefined for a field that isn't the window's, or a player.
 */
export function writeHexEditField(scene, hex, field) {
	const { name } = field;
	if (!HEX_EDIT_FIELDS.includes(name) || !game.user.isGM) return;
	// Played alone, what stands in a hex isn't changed here: the Myths to move would give away the unfound.
	if (name === "kind" && secretsKeptOn(scene)) return;
	const value = field.type === "checkbox" ? field.checked : field.value;
	return name === "kind" ? setHexKind(scene, hex, value) : writeHexField(scene, hex, name, value);
}

/**
 * Choose what stands in the hex. A Realm has six Myths, so once all six stand
 * on the map, choosing a Myth moves one here from another hex: the GM is
 * asked which, and it keeps its roll and the Omens seen.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {string} kind "none" or one of FEATURE_KINDS.
 * @returns {Promise<boolean>} Whether the hex changed, which it doesn't if the GM shuts the list.
 */
async function setHexKind(scene, hex, kind) {
	// Played alone, the Myths to move would give away the unfound.
	if (secretsKeptOn(scene)) return false;
	const realm = getRealm(scene)?.realm;
	if (kind !== "myth" || !realm || featureAt(realm, hex).myth || unusedMythNumbers(realm).length) return writeHexField(scene, hex, "kind", kind);
	const number = await pickMythToMove(scene, hex, realm);
	if (!number) return false;
	return editRealmByHand(scene, (realm, g) => placeFeature(realm, g, hex, { kind: "myth", number }));
}

/**
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex Where the Myth is to go.
 * @param {object} realm
 * @returns {Promise<number|undefined>} The number of the Myth to move, or undefined if the list is shut.
 */
async function pickMythToMove(scene, hex, realm) {
	const index = await loadArtIndex();
	const data = await inputDialog({
		title: t("realm.panel.moveMyth.title"),
		icon: "fa-solid fa-dragon",
		template: "move-myth",
		context: {
			intro: t("realm.panel.moveMyth.intro", { hex: hexLabel(hex, scene) }),
			myths: realm.myths.map((myth) => ({
				id: myth.number,
				name: mythLookup(index, myth).name,
				detail: t("realm.panel.moveMyth.from", { number: myth.number, hex: hexLabel(myth.hex, scene) })
			}))
		},
		ok: { label: t("realm.panel.moveMyth.ok"), icon: "fa-solid fa-dragon" }
	});
	return whole(data?.myth);
}

/**
 * Roll the Myth's d6 and d12 on the Myths table (p27). A Realm never holds
 * the same Myth twice, so a Myth it already has, the one in this hex
 * included, is rolled again. The new Myth's Omens start unmet, as in the
 * Realm's Myths window: they belong to the Myth, not to the place. The d6 and
 * d12 fields beside the die still set any roll by hand, as a correction, so
 * they keep the Omens met.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 */
export async function rollHexMyth(scene, hex) {
	const roll = rollFreeMyth(freshRandom(), getRealm(scene)?.realm?.myths);
	if (!roll) return;
	await editRealmByHand(scene, (realm, g) => {
		const { myth } = featureAt(realm, hex);
		return myth ? placeMyth(realm, g, { number: myth.number, hex, d6: roll.d6, d12: roll.d12 }) : realm;
	});
}

/**
 * Open the Realm's Myths on the one in this hex, to roll it again against
 * the Myths the Realm already holds, or to choose another for it by hand.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 */
export function chooseHexMyth(scene, hex) {
	const realm = scene ? getRealm(scene)?.realm : null;
	const myth = realm && hex ? featureAt(realm, hex).myth : null;
	if (myth) openMythChooser({ scene, number: myth.number });
}

/** The Sanctums whose Seer is being rolled, by Scene and hex, so a second click doesn't roll twice. */
const seersRolling = oncePerKey();

/**
 * Roll which Seer lives at a Sanctum, on the Knights table (p26). As in a
 * rolled Realm, no two Sanctums share a Seer, so one another Sanctum has, or
 * this one's own, is rolled again.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 */
export async function rollHexSeer(scene, hex) {
	await seersRolling(`${scene.id}:${hexKey(hex)}`, () => editRealmByHand(scene, (realm, g) => {
		const { landmark } = featureAt(realm, hex);
		const seer = landmark ? rollFreeSeer(freshRandom(), realm.landmarks) : null;
		return seer ? placeFeature(realm, g, hex, { kind: "landmark", type: landmark.type, seer }) : realm;
	}));
}

/**
 * Make the Grotto, Fountain or Willow here one of its sorts at random.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 */
export async function rollHexVariant(scene, hex) {
	const realm = getRealm(scene)?.realm;
	const variants = realm ? LANDMARK_VARIANTS[featureAt(realm, hex).landmark?.type] : null;
	if (!variants) return;
	const { picked: variant } = await drawOne(variants);
	await editRealmByHand(scene, (current, g) => editFeature(current, g, hex, { variant }));
}

/**
 * One more Omen of the Myth in this hex seen, or one fewer.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {string|number} step
 */
export async function stepHexOmen(scene, hex, step) {
	const by = whole(step) ?? 0;
	const realm = getRealm(scene)?.realm;
	const myth = realm ? featureAt(realm, hex).myth : null;
	if (myth) await markMythOmen(scene, myth.number, (now) => now.omen + by, { byHand: true });
}

/**
 * Reveal the Myth or Landmark in this hex to the players, or hide it again. A
 * Myth is asked about first, as in the Toolkit.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 */
export async function toggleHexReveal(scene, hex) {
	const realm = getRealm(scene)?.realm;
	const myth = realm ? featureAt(realm, hex).myth : null;
	if (myth) {
		await askRevealMyth(scene, myth, mythLookup(await loadArtIndex(), myth).name);
		return;
	}
	await editRealmByHand(scene, (current) => {
		const { landmark } = featureAt(current, hex);
		return landmark ? setRevealed(current, hex, !landmark.revealed) : current;
	});
}

/**
 * The Myth and Landmark buttons Edit this hex and the Lay of the Land share,
 * each handed the hex shown and the button pressed.
 * @type {Record<string, (at: {scene: Scene, hex: {col: number, row: number}}, target: HTMLElement) => unknown>}
 */
export const HEX_FEATURE_ACTIONS = Object.freeze({
	// Which Seer lives at the Sanctum here (p26).
	rollSeer: ({ scene, hex }) => rollHexSeer(scene, hex),
	// Which Grotto, Fountain or Willow this is, at random.
	rollVariant: ({ scene, hex }) => rollHexVariant(scene, hex),
	// One more Omen of the Myth here met, or one fewer (p18).
	omenStep: ({ scene, hex }, target) => stepHexOmen(scene, hex, target.dataset.step),
	toggleReveal: ({ scene, hex }) => toggleHexReveal(scene, hex)
});
