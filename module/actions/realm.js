import { isActiveGM } from "../active-gm.js";
import { hexLabel } from "./hex-names.js";
import { hexTarget } from "../chat/hex-target.js";
import { addDirectoryButton, confirmDialog, inputDialog, waitDialog } from "../apps/ui.js";
import { askToKeepRealm } from "../apps/keep-realm.js";
import { showRealmButtons } from "../apps/realm-tour.js";
import { loadArtIndex, mythEntry, seerEntry } from "../book-art/art-index.js";
import { companyPlacementDone, isPlacingCompany, startCompanyPlacement } from "../canvas/company-placement.js";
import { keyChoices, plural, postCard, t, warn } from "../chat/cards.js";
import { deletionEntry, replacementEntry, scenePaper, tileReading, tileSettling } from "../compat.js";
import { COMPANY_STARTS, COMPANY_START_FLAG } from "../rules/company.js";
import { COMPANY_IMAGE } from "../rules/company-icons.js";
import { companyPictureContext, companyStartContext, resolveCompanyPicture, wireCompanyPicture, wireCompanyStart } from "../apps/company-picture.js";
import { freshRandom, randomSeed } from "../rules/random.js";
import { escapeHTML } from "../rules/text.js";
import { blogLandmarksOn } from "./blog-landmarks.js";
import { BOOK_LANDMARK_TYPES, LANDMARKS_PER_TYPE, REALM_FLAG, holdingName, realmSeats, seersSanctums, validateRealm } from "../rules/realm.js";
import { parseHoldingRef } from "../rules/dominion.js";
import { REALM_DRAWING_FLAG, SECRET_DRAWING_STEPS, drawingShortfalls, secretRolls, walledOffHexes } from "../rules/realm-drawing.js";
import {
	GRID_ALPHA,
	LEVEL_ID,
	TILE_CORNERS_FLAG,
	hiddenByHand,
	isCampaignRealm,
	meshOnly,
	planChanges,
	planRealmSync,
	realmFlag,
	realmFlagChanges,
	realmFromDocuments,
	realmGridChanges,
	realmSceneData,
	realmTextures,
	relaidTileMoves,
	tilesSettled
} from "../rules/realm-documents.js";
import { defaultRealmLook, lookForNewRealms, normaliseRealmLook, realmPalette, refadedIcons } from "../rules/realm-skins.js";
import { realmSketch } from "../rules/realm-rolls.js";
import { laidMapRect, normaliseRealmPicture } from "../rules/realm-map.js";
import { mapPictureContext, measurePicture, readMapLayout, readMapPictures, wireMapPictureFields } from "./realm-map.js";
import { generateRealm, keepMythPicks } from "../rules/realm-generator.js";
import { mythRollKey, withFreeNumbers } from "../rules/realm-myths.js";
import { OWN_SIZE_LIMITS, OWN_SIZE_LIMITS_WORDS, SETUP_PARTS, normaliseRealmSetup } from "../rules/realm-setup.js";
import { barrierEdges, BOOK_LAYOUT, realmGeometry, sameHex } from "../rules/realm-geometry.js";
import {
	EXPANDING_FLAG,
	PLACEABLE_COLLECTIONS,
	REALM_BACKUP_FLAG,
	PLACEABLE_TYPES,
	REALM_GROWTH_FLAG,
	growRealm,
	growthOffset,
	growthProblem,
	growthSince,
	grownGeometry,
	loggedGrowth,
	normaliseGrowth,
	pixelShift,
	placeableShifts,
	putBackGrowth,
	reverseOffset,
	shiftHex,
	shiftedHexFlags
} from "../rules/realm-growth.js";
import { askAnotherTab, inAnotherTab, thisSession } from "../live-session.js";
import { learntWallNow } from "../server-now.js";
import { relayCutBack, relayRealm } from "../rules/realm-edits.js";
import { serialWrites } from "../rules/queue.js";
import { carryForward, emptyHistory, recordChange, rewriteHistory, stepChange } from "../rules/history.js";
import { SYSTEM_ID } from "../system-id.js";
import { hexNumbering } from "../rules/hex-numbers.js";
import { NOT_A_MOVE, NO_COMPANY_FLAG, companyTokenHex, findCompanyToken, lastCompanyHex, placeCompanyAtStart, restandCompany } from "./company.js";
import { oneSessionRealmsOn } from "./one-session-realms.js";
import { announceStart } from "./starts.js";
import { setupParts, setupStarts, wireSetupFields } from "../apps/realm-setup-fields.js";
import { wireMapSizeFields } from "../apps/map-size-fields.js";
import { closeMapSizeWindow, openMapSizeWindow } from "../apps/map-size-window.js";
import { wireDialogRail } from "../apps/dialog-rail.js";
import { LOCKED_BRUSHES, brushLockedOn, drawingSecrets, keptFromMe, realmKnown, revealMythsBeenTo, secretsKeptOn, secretsToSettle } from "./solo.js";
import { SOLO_SECRETS_FLAG, SOLO_SECRET_WAYS, settleOwnSecrets } from "../rules/solo.js";

/** The look new Realm Scenes start with: the one last applied. Each Realm Scene keeps its own in a flag. */
export const REALM_LOOK_SETTING = "realmLook";

/** The Scene flag holding a Realm Scene's own skin, colour set and pictures. */
export const REALM_LOOK_FLAG = "realmLook";

/** Called when what Undo and Redo can take back on a Realm changes, with the Scene's id. */
export const REALM_HISTORY_HOOK = `${SYSTEM_ID}.realmHistoryChanged`;

/** Called on every client when a Realm Scene's look changes, with the Scene's id, or null for the look new Realms start with. */
export const REALM_LOOK_HOOK = `${SYSTEM_ID}.realmLookChanged`;

/** Called on this client when a look is tried out on a Realm Scene, or the trying out ends, with the Scene's id. */
export const REALM_PREVIEW_HOOK = `${SYSTEM_ID}.realmLookPreviewed`;

/** Register the Realm look settings. Called during init. */
export function registerRealmSettings() {
	game.settings.register(SYSTEM_ID, REALM_LOOK_SETTING, {
		scope: "world",
		config: false,
		type: Object,
		default: defaultRealmLook(),
		// Only new Realms use it, so no Scene is redrawn.
		onChange: () => Hooks.callAll(REALM_LOOK_HOOK, null)
	});
}

/** @returns {import("../rules/realm-skins.js").RealmLook} The look new Realm Scenes start with. */
const defaultLook = () => normaliseRealmLook(game.settings.get(SYSTEM_ID, REALM_LOOK_SETTING));

/**
 * @param {Scene|null} [scene] Omit for the look new Realm Scenes start with.
 * @returns {import("../rules/realm-skins.js").RealmLook} The look a Realm Scene is drawn in.
 */
export function getRealmLook(scene) {
	const own = isRealmScene(scene) ? scene.getFlag(SYSTEM_ID, REALM_LOOK_FLAG) : null;
	return own ? normaliseRealmLook(own) : defaultLook();
}

/** @param {import("../rules/realm-skins.js").RealmLook} look */
const lookFlag = (look) => ({ [`flags.${SYSTEM_ID}.${REALM_LOOK_FLAG}`]: normaliseRealmLook(look) });

/**
 * Give a Realm Scene a look of its own and redraw it in that look. The look,
 * all but its fading, also becomes the one new Realm Scenes start with; no other
 * Scene changes. Icons whose fading changes are all drawn at the new strength,
 * even those a Referee faded by hand.
 * @param {Scene|null} scene A Realm Scene, or null to change only what new Realms start with.
 * @param {import("../rules/realm-skins.js").RealmLook} look
 * @param {object} [options]
 * @param {number} [options.gridAlpha] A strength for the Scene's hex lines, written with the look.
 * @returns {Promise<void>}
 */
export async function setRealmLook(scene, look, { gridAlpha } = {}) {
	if (!game.user.isGM) return;
	// Scenes still drawn in the old default keep it, rather than drifting to the new one as they're edited.
	await keepRealmLooks();
	if (isRealmScene(scene)) {
		const textures = realmTextures(look);
		const refade = refadedIcons(getRealmLook(scene), look);
		await queueRealmWrite(async () => {
			await writeRealm(scene, getRealm(scene).realm, sceneGeometry(scene), textures, { refade });
			// The flag rides with the colours, so the Scene is drawn again once.
			await paintRealmScene(scene, textures.colours, { ...lookFlag(look), ...gridAlphaChange(scene, gridAlpha) });
		});
	}
	await game.settings.set(SYSTEM_ID, REALM_LOOK_SETTING, lookForNewRealms(look));
}

/**
 * @param {Scene} scene
 * @returns {ReturnType<typeof realmTextures>} The pictures and colours a Realm Scene is drawn with.
 */
export const currentRealmTextures = (scene) => realmTextures(getRealmLook(scene));

/**
 * A world setup step: bring Realm Scenes made before the pictures last changed
 * up to date, such as when the Blank Realm's own became the default look. Give
 * the step a new key to run it again.
 */
export async function moveRealmPictures() {
	await refreshRealmScenes();
}

/**
 * Give each Realm Scene without a look of its own the look it's drawn in now.
 * A world setup step for Scenes made when one look served every Realm, and
 * run again before that look changes.
 * @returns {Promise<void>}
 */
export async function keepRealmLooks() {
	if (!game.user.isGM) return;
	const look = defaultLook();
	const updates = game.scenes
		.filter((scene) => isRealmScene(scene) && !scene.getFlag(SYSTEM_ID, REALM_LOOK_FLAG))
		.map((scene) => ({ _id: scene.id, ...lookFlag(look) }));
	if (updates.length) await CONFIG.Scene.documentClass.updateDocuments(updates);
}

/** Realms read from their Scenes, by Scene id, until one of their documents changes. */
const realms = new Map();

/** The Tiles hidden on each Realm read, for hexHiddenByHand: dropped with the reading when a document changes. */
const hiddenTiles = new WeakMap();

/**
 * @param {Scene|null|undefined} scene
 * @returns {boolean} Whether the Scene was built as a Realm.
 */
export function isRealmScene(scene) {
	return Boolean(realmFlag(scene));
}

/** @returns {Scene[]} Every Realm, the one on the canvas first. */
const realmsFromCanvas = () => [globalThis.canvas?.scene, ...(game.scenes ?? [])].filter((scene) => isRealmScene(scene));

/** @returns {Scene|null} The campaign's Realm on the canvas, or else its first: never the Tutorial's practice Realm. */
export const campaignRealm = () => realmsFromCanvas().find(isCampaignRealm) ?? null;

/**
 * @returns {Scene|null} The Realm on the canvas, the Tutorial's practice Realm too, or else the campaign's first.
 *   The practice Realm is shown from elsewhere only where there is no other.
 */
export const realmShown = () => {
	const [first = null] = realmsFromCanvas();
	return first && first === globalThis.canvas?.scene ? first : campaignRealm() ?? first;
};

/**
 * @param {Scene} scene A Realm Scene.
 * @returns {object} Its geometry, from realmGeometry.
 */
export function sceneGeometry(scene) {
	const { size, cols, rows, layout } = realmFlag(scene);
	return realmGeometry({ size, cols, rows, layout });
}

/**
 * The Realm a Scene holds, read from its documents.
 * @param {Scene} scene
 * @returns {{realm: object, problems: object[]}|null} Null for a Scene that isn't a Realm.
 */
export function getRealm(scene) {
	if (!isRealmScene(scene)) return null;
	let entry = realms.get(scene.id);
	if (!entry) {
		entry = realmFromDocuments({ flags: scene.flags, ...existingDocuments(scene) }, sceneGeometry(scene));
		realms.set(scene.id, entry);
	}
	return entry;
}

/**
 * @param {Scene} scene A Realm Scene.
 * @param {{col: number, row: number}} hex
 * @returns {{terrain: boolean, holding: boolean, seat: boolean}} What of the hex the GM has hidden by hand, for hexSummary.
 */
export function hexHiddenByHand(scene, hex) {
	// The hover readout asks at every hex crossed, so the hidden Tiles are gathered once per reading of the Realm.
	const entry = getRealm(scene);
	let hidden = entry && hiddenTiles.get(entry);
	if (!hidden) {
		hidden = centredTiles(scene).filter((tile) => tile.hidden);
		if (entry) hiddenTiles.set(entry, hidden);
	}
	return hiddenByHand(hidden, sceneGeometry(scene), hex);
}

/**
 * Read a Scene's Realm afresh next time it's asked for. The hooks in
 * realm-hooks.js call this as each of its documents changes, on every client,
 * before the write that changed it resolves.
 * @param {string} [sceneId] Omit to forget every Realm.
 */
export function forgetRealm(sceneId) {
	if (sceneId) {
		realms.delete(sceneId);
		settledScenes.delete(sceneId);
	} else {
		realms.clear();
		settledScenes.clear();
	}
}

/** @type {Map<string, boolean>} Whether each unflagged Realm's Tiles are settled, kept until its documents change. */
const settledScenes = new Map();

/**
 * @param {Scene|null|undefined} scene
 * @returns {boolean} Whether the Scene is flagged as having its Tiles placed by their corners (settleRealmTiles).
 */
const flaggedSettled = (scene) => Boolean(scene?.flags?.[SYSTEM_ID]?.[TILE_CORNERS_FLAG]);

/**
 * tilesSettled for a Scene, its Tiles read once until any of them changes
 * (forgetRealm), and not at all once the Scene is flagged settled.
 * @param {Scene|null|undefined} scene
 * @returns {boolean}
 */
export function realmTilesSettled(scene) {
	if (flaggedSettled(scene)) return true;
	if (!scene?.id) return tilesSettled(scene?.flags, scene?.tiles ?? []);
	let settled = settledScenes.get(scene.id);
	if (settled === undefined) settledScenes.set(scene.id, settled = tilesSettled(scene.flags, scene.tiles));
	return settled;
}

/**
 * @param {Scene} scene
 * @returns {{tiles: object[], drawings: object[], settled: boolean}} The source data planRealmSync compares against,
 *   each Tile centred, as the Realm's rules read every Tile, and whether its Tiles are settled (tilesSettled).
 */
function existingDocuments(scene) {
	return { tiles: centredTiles(scene), drawings: scene.drawings.map((drawing) => drawing._source), settled: realmTilesSettled(scene) };
}

/**
 * @param {Scene} scene
 * @returns {(tile: TileDocument) => object} A Tile's source data with its centre in x and y, read as the Scene's Tiles stand.
 */
export const tileCentreOn = (scene) => tileReading(realmTilesSettled(scene)).centred;

/**
 * @param {Scene} scene A Realm Scene.
 * @returns {object[]} Each of its Tiles' source data, with its `_id` and its centre in x and y, as the Realm's rules read a Tile.
 */
export const centredTiles = (scene) => scene.tiles.map(tileCentreOn(scene));

/**
 * Move each Tile of a Realm laid on v13 before Tiles were placed there by their
 * corners to where this Foundry places a Tile, once, so every write after places
 * them all alike: its corner on v13, its centre anchored there on v14.
 * A Realm laid on v14 before it was flagged has nothing to move, and is only
 * flagged, so its Tiles aren't searched again.
 * @param {Scene} scene
 */
async function settleRealmTiles(scene) {
	if (flaggedSettled(scene)) return;
	if (!realmTilesSettled(scene)) {
		const moves = scene.tiles.contents.filter((tile) => realmFlag(tile)).map((tile) => ({ _id: tile.id, ...tileSettling(tile) }));
		if (moves.length) await scene.updateEmbeddedDocuments("Tile", moves);
	}
	await scene.update({ [`flags.${SYSTEM_ID}.${TILE_CORNERS_FLAG}`]: true });
}

/**
 * @param {{set?: object, drop?: string[]}} changes Fields of a Scene's Realm flag to write, and fields to remove.
 * @returns {[string, unknown][]} Entries of a Scene update making them: each field set, then each removed.
 */
function realmFlagEntries({ set = {}, drop = [] }) {
	const path = (key) => `flags.${SYSTEM_ID}.${REALM_FLAG}.${key}`;
	return [...Object.entries(set).map(([key, value]) => [path(key), value]), ...drop.map((key) => deletionEntry(path(key)))];
}

/** Realm writes, taken one at a time. */
const queueRealmWrite = serialWrites();

/**
 * Bring a Scene in line with a Realm: first its flag, which holds what no
 * document does, then its documents, removals first, then changes, then
 * additions. Tiles and Drawings don't depend on each other, so each step
 * writes both at once. The river Tiles are drawn from the flag's rivers, so
 * should a write fail part way, syncRealmScene lays them again from the flag.
 * @param {Scene} scene
 * @param {object} realm
 * @param {object} g
 * @param {ReturnType<typeof realmTextures>} textures
 * @param {object} [options]
 * @param {boolean} [options.replacing] Passed to planRealmSync.
 * @param {string[]} [options.refade] Passed to planRealmSync.
 * @param {object} [options.operation] Passed with each write of the Scene's documents, such as where an Omen was met (omensMet).
 * @returns {Promise<boolean>} Whether anything was written.
 */
async function writeRealm(scene, realm, g, textures, { replacing = false, refade = [], operation = {} } = {}) {
	await settleRealmTiles(scene);
	const plan = planRealmSync(realm, g, textures, existingDocuments(scene), { replacing, refade });
	const flag = realmFlagChanges(realmFlag(scene), realm, g);
	if (!planChanges(plan) && !flag) return false;
	if (flag) await scene.update(Object.fromEntries(realmFlagEntries(flag)));
	for (const step of ["delete", "update", "create"]) {
		await Promise.all(Object.entries(plan)
			.filter(([, writes]) => writes[step].length)
			// A copy each, as Foundry writes into the options it's handed. Created Tiles keep any id planRealmSync gave them.
			.map(([type, writes]) => scene[`${step}EmbeddedDocuments`](type, writes[step], step === "create" ? { ...operation, keepId: true } : { ...operation })));
	}
	return true;
}

/** @returns {Promise<void>} Once every Realm write asked for so far on this client has landed. */
export const realmWritesSettled = () => queueRealmWrite.settled();

/**
 * Give a Realm Scene the paper and hex lines of its colour set.
 * @param {Scene} scene
 * @param {{paper: string, grid: string}} colours
 * @param {object} [extra] Other changes to write with them.
 * @returns {Promise<boolean>} Whether anything was written.
 */
async function paintRealmScene(scene, colours, extra = {}) {
	const { grid, paper, sheet } = sceneColourChanges(scene, colours);
	const changes = { ...extra };
	if (grid) changes["grid.color"] = grid;
	if (paper) Object.assign(changes, sheet.update(paper));
	if (foundry.utils.isEmpty(changes)) return false;
	// One write, so every client redraws the Scene once.
	await scene.update(changes);
	return true;
}

/**
 * How strongly Foundry's own hex lines are drawn over a Realm. A Realm traced
 * from a map drawn on paper already has hexes printed on it: the GM wants the
 * system's brighter while lining the picture up and fainter once it fits.
 * @param {Scene} scene
 * @param {number} alpha 0 to 1.
 * @returns {Promise<void>}
 */
export async function setRealmGridAlpha(scene, alpha) {
	if (!game.user.isGM || !isRealmScene(scene)) return;
	const change = gridAlphaChange(scene, alpha);
	if (!foundry.utils.isEmpty(change)) await scene.update(change);
}

/**
 * @param {Scene|null} scene
 * @returns {number|null} How strongly a Realm Scene's hex lines are drawn, 0 to 1, as saved; null with no Scene.
 */
export const realmGridAlpha = (scene) => (scene ? scene._source.grid?.alpha ?? GRID_ALPHA : null);

/** @returns {boolean} Whether two strengths of hex lines differ by more than a slider can tell. */
export const gridAlphaDiffers = (a, b) => a !== null && b !== null && Math.abs(a - b) > 0.005;

/**
 * @param {Scene} scene
 * @param {number|undefined} alpha
 * @returns {object} The change that draws the Scene's hex lines at that strength, or none where they already are.
 */
function gridAlphaChange(scene, alpha) {
	if (alpha === undefined) return {};
	const wanted = Math.min(1, Math.max(0, Number(alpha) || 0));
	return gridAlphaDiffers(realmGridAlpha(scene), wanted) ? { "grid.alpha": wanted } : {};
}

/**
 * @param {Scene} scene
 * @param {{paper: string, grid: string}} colours
 * @returns {{grid?: string, paper?: string, sheet?: object}} The colours the Scene doesn't have yet, and where its paper is kept (see scenePaper).
 */
function sceneColourChanges(scene, { paper, grid }) {
	const same = (a, b) => String(a ?? "").toLowerCase() === String(b).toLowerCase();
	const changes = {};
	if (!same(scene._source.grid?.color, grid)) changes.grid = grid;
	const sheet = scenePaper(scene, LEVEL_ID);
	if (sheet && !same(sheet.colour, paper)) Object.assign(changes, { paper, sheet });
	return changes;
}

/**
 * Bring every Realm Scene in the world up to date with its own look.
 * @returns {Promise<number>} How many Scenes changed.
 */
export async function refreshRealmScenes() {
	if (!game.user.isGM) return 0;
	return queueRealmWrite(async () => {
		let changed = 0;
		for (const scene of game.scenes.filter((candidate) => isRealmScene(candidate))) {
			const textures = currentRealmTextures(scene);
			const documents = await writeRealm(scene, getRealm(scene).realm, sceneGeometry(scene), textures);
			const colours = await paintRealmScene(scene, textures.colours);
			if (documents || colours) changed++;
		}
		return changed;
	});
}

/**
 * Roll a Realm, with the blog's Landmarks while their setting is on.
 * @param {Parameters<typeof generateRealm>[0]} options
 */
const rollRealm = (options) => generateRealm({ ...options, blogLandmarks: blogLandmarksOn() });

/** The look each Realm Scene is previewed in on this client, by Scene id: normalised, and as JSON to compare. */
const previews = new Map();

/**
 * Show a Realm look the GM is trying out on the Realm Scene they're viewing,
 * in this browser only. Its Tiles, Drawings and colours are changed where they
 * sit and never saved, so players see nothing, and a reload shows the saved look.
 * @param {import("../rules/realm-skins.js").RealmLook} look
 * @returns {Promise<void>}
 */
export function previewRealmLook(look) {
	const scene = canvas?.scene;
	if (!game.user.isGM || !isRealmScene(scene)) return Promise.resolve();
	const shown = normaliseRealmLook(look);
	const key = JSON.stringify(shown);
	if (key === (previews.get(scene.id)?.key ?? JSON.stringify(getRealmLook(scene)))) return Promise.resolve();
	previews.set(scene.id, { key, look: shown });
	return queueRealmWrite(async () => {
		await showRealmLook(scene, look, { redraw: true, preview: true });
		Hooks.callAll(REALM_PREVIEW_HOOK, scene.id);
	});
}

/**
 * @param {Scene} scene
 * @returns {import("../rules/realm-skins.js").RealmLook} The look a Realm Scene shows on this client: one being
 *   tried out on it, or else its own.
 */
export function realmLookShown(scene) {
	return (scene && previews.get(scene.id)?.look) || getRealmLook(scene);
}

/**
 * Put every previewed Realm Scene back to the saved look.
 * @param {object} [options]
 * @param {boolean} [options.redraw=true] False when the look is about to be saved, which redraws the Scene anyway.
 * @returns {Promise<void>}
 */
export function endRealmLookPreview({ redraw = true } = {}) {
	const scenes = [...previews.keys()].map((id) => game.scenes.get(id)).filter(Boolean);
	previews.clear();
	return queueRealmWrite(async () => {
		for (const scene of scenes) {
			await showRealmLook(scene, getRealmLook(scene), { redraw });
			Hooks.callAll(REALM_PREVIEW_HOOK, scene.id);
		}
	});
}

/** Tiles a look being tried out hides or fades on this client, by Scene id: each Tile's id, and the alpha it had. */
const previewAlpha = new Map();

/**
 * Change a Realm Scene's documents to a look in this client's memory only.
 * Some looks draw Tiles others don't, such as the sheet's lake shores: trying
 * a look out hides those it has no use for, and draws those it adds on the
 * canvas alone, with no document behind them. A look fading its icons
 * otherwise fades them all, those faded by hand too. Showing the saved look
 * takes all of it away again.
 * @param {Scene} scene
 * @param {import("../rules/realm-skins.js").RealmLook} look
 * @param {{redraw: boolean, preview?: boolean}} options `preview` for a look being tried out, rather than the saved one.
 */
async function showRealmLook(scene, look, { redraw, preview = false }) {
	const textures = realmTextures(look);
	const entry = getRealm(scene);
	if (!entry) return;
	const onCanvas = scene === canvas?.scene;
	// Each document changed, and whether only its strength or tint did, which Foundry shows without drawing the Tile again.
	const changed = new Map();
	const note = (document, mesh) => changed.set(document, (changed.get(document) ?? true) && mesh);
	// What the last look tried hid comes back first, so the plan is made against the Scene as it's saved.
	for (const [id, alpha] of previewAlpha.get(scene.id) ?? []) {
		const tile = scene.tiles.get(id);
		if (!tile) continue;
		tile.updateSource({ alpha });
		note(tile, true);
	}
	previewAlpha.delete(scene.id);
	if (onCanvas) canvas.realm?.clearLookTiles();

	// A look being tried out fades every icon it fades differently from the saved look; each alpha it had is kept to put back.
	const refade = preview ? refadedIcons(getRealmLook(scene), look) : [];
	const plan = planRealmSync(entry.realm, sceneGeometry(scene), textures, existingDocuments(scene), { refade });
	const was = new Map();
	for (const [type, writes] of Object.entries(plan)) {
		for (const { _id, ...changes } of writes.update) {
			const document = scene.getEmbeddedDocument(type, _id);
			if (!document) continue;
			if (preview && type === "Tile" && "alpha" in changes) was.set(_id, document._source.alpha);
			document.updateSource(changes);
			note(document, type === "Tile" && meshOnly(changes));
		}
	}
	if (preview) {
		for (const id of plan.Tile.delete) {
			const tile = scene.tiles.get(id);
			if (!tile) continue;
			if (!was.has(id)) was.set(id, tile._source.alpha);
			tile.updateSource({ alpha: 0 });
			note(tile, true);
		}
		if (was.size) previewAlpha.set(scene.id, was);
	}
	const { grid, paper, sheet } = sceneColourChanges(scene, textures.colours);
	if (grid) scene.updateSource({ "grid.color": grid });
	if (paper) sheet.updateSource(paper);

	if (!redraw || !onCanvas) return;
	// The paper and hex lines are only read as the Scene is drawn.
	if (grid || paper) await canvas.draw();
	else for (const [document, mesh] of changed) document.object?.renderFlags.set(mesh ? { refreshMesh: true } : { redraw: true });
	if (preview && plan.Tile.create.length) await canvas.realm?.showLookTiles(plan.Tile.create);
}

/**
 * Change a Realm Scene: read its Realm, apply an edit from realm-edits.js, and
 * write whatever that changed.
 * @param {Scene} scene
 * @param {(realm: object, g: object) => object} edit Returns the changed Realm.
 * @param {object} [options]
 * @param {object} [options.operation] Passed with each write of the Scene's documents, such as where an Omen was met (omensMet).
 * @param {boolean} [options.record] Kept for Undo.
 * @param {((snapshot: object) => object)|null} [options.rewrite] Once written, how to put each snapshot Undo already keeps.
 * @returns {Promise<boolean>} Whether anything was written.
 */
async function changeRealm(scene, edit, { operation = {}, record = false, rewrite = null } = {}) {
	// While an expansion is written, the Realm read from the Scene may be half moved.
	if (!game.user.isGM || !isRealmScene(scene) || expansionUnderWay(scene)) return false;
	return queueRealmWrite(async () => {
		const textures = currentRealmTextures(scene);
		const g = sceneGeometry(scene);
		const { realm } = getRealm(scene);
		const next = edit(realm, g);
		if (!next || next === realm) return false;
		const written = await writeRealm(scene, next, g, textures, { operation });
		// Read back once written, so what the edit made carries the ids its new documents were given.
		if (written && record) setHistory(scene.id, recordChange(realmHistory(scene.id), { before: realm, after: getRealm(scene)?.realm ?? next }));
		if (written && rewrite && histories.has(scene.id)) setHistory(scene.id, rewriteHistory(realmHistory(scene.id), rewrite));
		return written;
	});
}

/**
 * Change a Realm as play brings it about: a Myth found, an Omen met, a
 * Barrier come up against. Undo on the map doesn't take it back.
 * @param {Scene} scene
 * @param {(realm: object, g: object) => object} edit Returns the changed Realm.
 * @param {object} [operation] Passed with each write of the Scene's documents, such as where an Omen was met (omensMet).
 * @param {object} [options]
 * @param {((snapshot: object) => object)|null} [options.rewrite] How to put what Undo already keeps, as changeRealm's.
 * @returns {Promise<boolean>} Whether anything was written.
 */
export const editRealm = (scene, edit, operation = {}, { rewrite = null } = {}) => changeRealm(scene, edit, { operation, rewrite });

/**
 * Change a Realm by the Referee's hand: painting, Edit this hex, a Myth or
 * Seer chosen, a picture placed. Undo on the map can take it back.
 * @param {Scene} scene
 * @param {(realm: object, g: object, byHand: {random: object}) => object} edit Returns the changed Realm.
 *   `byHand` carries a fresh die for placeFeature and editFeature, so what's placed new is rolled as a
 *   rolled Realm's is: a Myth on the Myths table, a Sanctum's Seer on the Knights table.
 * @param {object} [operation] As editRealm's.
 * @returns {Promise<boolean>} Whether anything was written.
 */
export const editRealmByHand = (scene, edit, operation = {}) => changeRealm(scene, (realm, g) => edit(realm, g, { random: freshRandom() }), { operation, record: true });

/** Each Realm Scene's Undo and Redo, by Scene id. This GM's own, until the page reloads. */
const histories = new Map();

/**
 * @param {string} sceneId
 * @returns {import("../rules/history.js").History}
 */
const realmHistory = (sceneId) => histories.get(sceneId) ?? emptyHistory();

/**
 * @param {string} sceneId
 * @param {import("../rules/history.js").History|null} history Null to forget it.
 */
function setHistory(sceneId, history) {
	if (history) histories.set(sceneId, history);
	else histories.delete(sceneId);
	Hooks.callAll(REALM_HISTORY_HOOK, sceneId);
}

/**
 * @param {Scene|null|undefined} scene
 * @returns {{canUndo: boolean, canRedo: boolean}}
 */
export function realmUndoState(scene) {
	const { undo, redo } = realmHistory(scene?.id);
	return { canUndo: undo.length > 0, canRedo: redo.length > 0 };
}

/**
 * How the things of a Realm are matched between snapshots, as the documents
 * they're written to are: Tiles by id, Barriers by their edge.
 * @type {Record<string, (item: object) => string|null>}
 */
const REALM_LISTS = Object.freeze({
	myths: (myth) => myth.id ?? null,
	landmarks: (landmark) => landmark.id ?? null,
	holdings: (holding) => holding.id ?? null,
	barriers: (barrier) => barrier.edge ?? null
});

/**
 * Played alone, Undo and Redo leave as they are what the brush and Edit this
 * hex can't touch once the Realm's secrets are kept: a snapshot from before
 * they were hidden would lay them, or show them, again.
 * @param {Scene} scene
 * @param {object} target The snapshot being stepped to.
 * @param {object} current As things stand now.
 * @returns {object}
 */
function keepSecretsAsTheyAre(scene, target, current) {
	const kept = {
		...(secretsKeptOn(scene) ? { myths: current.myths } : {}),
		...Object.fromEntries(LOCKED_BRUSHES.filter((brush) => brushLockedOn(brush, scene)).map((brush) => [`${brush}s`, current[`${brush}s`]]))
	};
	return { ...target, ...kept };
}

/**
 * Take back the last Realm edit on a Scene, or put back the last one taken
 * back: painting, Barriers, and changes made in Edit this hex. What play has
 * brought about since, such as a Myth found or an Omen met, is kept, unless
 * the edit taken back is what set it.
 * @param {Scene} scene
 * @param {"undo"|"redo"} way
 * @returns {Promise<boolean>} Whether there was anything to take back or put back.
 */
export async function stepRealmHistory(scene, way) {
	if (!game.user.isGM || !isRealmScene(scene)) return false;
	return queueRealmWrite(async () => {
		const { realm } = getRealm(scene);
		const step = stepChange(realmHistory(scene.id), way);
		if (!step) return false;
		const { before, after } = step.change;
		const [to, from] = way === "undo" ? [before, after] : [after, before];
		const target = keepSecretsAsTheyAre(scene, withFreeNumbers(carryForward(to, from, realm, REALM_LISTS), realm), realm);
		await writeRealm(scene, target, sceneGeometry(scene), currentRealmTextures(scene));
		setHistory(scene.id, step.history);
		return true;
	});
}

/**
 * Forget a Scene's Undo and Redo, such as when its Realm is rerolled.
 * @param {string} sceneId
 */
export function forgetRealmHistory(sceneId) {
	if (histories.has(sceneId)) setHistory(sceneId, null);
}

/**
 * Put a Realm Scene back in order: snap its icons to the centres of their
 * hexes, lay the river and Barrier lines again, and clear duplicates. Nothing
 * is written unless something drifted, so it costs nothing on a Scene that is
 * already in order. Anything it can't put right is logged rather than changed.
 * Called as a Realm Scene is drawn. Only the one GM who keeps the world writes,
 * so two GMs opening the same drifted Realm don't lay its lines twice over.
 * @param {Scene} scene
 * @returns {Promise<{changed: boolean, problems: object[]}|null>}
 */
export async function syncRealmScene(scene) {
	if (!game.user.isGM || !isActiveGM() || !isRealmScene(scene) || expansionUnderWay(scene)) return null;
	const g = sceneGeometry(scene);
	const textures = currentRealmTextures(scene);
	const { realm, problems: readProblems, changed } = await queueRealmWrite(async () => {
		const read = getRealm(scene);
		return { ...read, changed: await writeRealm(scene, read.realm, g, textures) };
	});

	const problems = [...readProblems, ...validateRealm(realm, g)];
	// Edit this hex shows these hex by hex; the log is for a GM looking at the Realm as a whole.
	if (problems.length) console.warn(`${SYSTEM_ID} | Realm problems on ${scene.name}`, problems);
	return { changed, problems };
}

/**
 * @param {Scene|null} scene
 * @returns {boolean} Whether the Re-roll button over the map has anything to offer: a Referee's Realm with some
 *   part of it left to the dice, done being drawn by hand, and no Keep this Realm? window open over it already, here, in another tab or on another Referee's screen.
 */
export function canRerollRealm(scene) {
	if (!game.user?.isGM || !isRealmScene(scene) || isDrawingRealm(scene) || lookingOver.has(scene.id) || anotherLooksOver(scene)) return false;
	const roll = realmFlag(scene)?.setup?.roll;
	return SETUP_PARTS.some((part) => roll?.[part] !== false);
}

/**
 * @param {Scene} scene
 * @returns {boolean} Whether a Keep this Realm? window is open over it already, saying so where it's another
 *   Referee's, or in another of this one's tabs.
 */
function rerollBarred(scene) {
	if (lookingOver.has(scene.id)) return true;
	if (!anotherLooksOver(scene)) return false;
	warn(rerollPending(scene).by === game.user.id ? "realm.reroll.lookedOverInTab" : "realm.reroll.lookedOver");
	return true;
}

/**
 * Roll a new Realm onto an existing Realm Scene. Tokens and anything else on
 * the Scene stay; the terrain Tiles are reused.
 * @param {Scene} scene
 * @param {object} [options]
 * @param {boolean} [options.unasked] Go straight to the rolls where the Realm isn't in play yet, as the Re-roll
 *   button over the map does: with no Company ever stood in it and no Domain ruling a Holding there, nothing
 *   needs saying first, and the Realm it had heads the row to go back to. A Realm in play is asked of all the same.
 * @returns {Promise<Scene|null>}
 */
export async function rerollRealm(scene, { unasked = false } = {}) {
	if (!game.user.isGM || !isRealmScene(scene)) return null;
	await askAnotherTab(rerollPending(scene));
	// Nothing but the question is waited on from here until the Scene is marked as looked over, and this is asked again after it.
	if (rerollBarred(scene)) return null;
	const { setup } = getRealm(scene).realm;
	const kept = SETUP_PARTS.filter((part) => setup?.roll?.[part] === false);
	// Domains keep the Holdings they ruled, which the new roll replaces, so the Referee hears of them first.
	const domains = game.actors.filter((actor) => actor.type === "domain" && parseHoldingRef(actor.system?.holding)?.sceneId === scene.id).length;
	const message = [
		kept.length
			? t("realm.reroll.confirmCustom", { parts: kept.map((part) => t(`realm.setup.parts.${part}`)).join(", ") })
			: t("realm.reroll.confirm"),
		...(domains ? [plural("realm.reroll.domains", domains)] : []),
		t("realm.reroll.kept"),
		// A Courtier Company at the old Seat goes to the new one (moveWithSeat).
		...(realmStartOf(scene) === "courtier" && !kept.includes("holdings") ? [t("realm.reroll.courtiers")] : [])
	];
	const inPlay = domains > 0 || Boolean(findCompanyToken(scene) || lastCompanyHex(scene));
	if (!unasked || inPlay) {
		const confirmed = await confirmDialog({ title: t("realm.reroll.title"), icon: "fa-solid fa-dice", message });
		if (!confirmed) return null;
		// The Re-roll button over the map, or another Referee, may have opened the window meanwhile.
		if (rerollBarred(scene)) return null;
	}

	// One roll is seldom the one wanted, so the Referee rolls on until a Realm suits, with
	// the Realm they had at the head of those rolled to go back to.
	await lookOver(scene, async () => {
		// Read once the question is answered and every write waiting is done, so nothing changed meanwhile is lost by going back.
		const before = await queueRealmWrite(async () => getRealm(scene).realm);
		const seat = realmSeats(before)[0]?.hex ?? null;
		const turn = rerollTurns(scene, seat);
		const roll = async () => {
			const rolled = await rollRealmAgain(scene);
			await turn.toNew();
			return rolled;
		};
		await turn.begin();
		try {
			await askToKeepRealm({
				realm: await roll(),
				had: [before],
				// Played alone, no key is whispered.
				hint: keptFromMe() ? "" : t("realm.keep.hintReroll"),
				roll,
				show: async (kept, { had }) => {
					const laid = await layKeptRealm(scene, kept);
					await (had ? turn.back() : turn.toNew());
					return laid;
				},
				...onTheMap(scene)
			});
			if (!turn.isBack()) await finishReroll(scene, seat);
		} finally {
			// Back at the Realm they had, nothing has changed to tidy or to tell of.
			if (turn.isBack()) await turn.end();
		}
	});
	return scene;
}

/**
 * The Scene flag on a Realm rolled again whose Referee is still looking the
 * rolls over: who they are and in which tab, where the old Seat of Power stood,
 * and whether the Realm on the map is the one they had. It stands from before the first roll
 * until the window closes, so no other Referee rolls or expands the Realm under
 * them. What waits on the window closing is done from it where the window never
 * closed, as with a browser reloaded (resumeReroll).
 */
const REROLLING_FLAG = "rerolling";

/**
 * @param {Scene|null|undefined} scene
 * @returns {{by: string, session?: string, seat: {col: number, row: number}|null, back?: boolean}|null} A re-roll not yet done with, if there is one.
 */
const rerollPending = (scene) => scene?.flags?.[SYSTEM_ID]?.[REROLLING_FLAG] ?? null;

/**
 * @param {Scene} scene
 * @returns {boolean} Whether another Referee, still here, is looking over this Realm's rolls, or this one is in
 *   another tab, so far as is known still open (askAnotherTab finds out).
 */
function anotherLooksOver(scene) {
	const pending = rerollPending(scene);
	if (!pending) return false;
	return pending.by === game.user.id ? inAnotherTab(pending) : Boolean(game.users.get(pending.by)?.active);
}

/**
 * What follows on the players' map each time a re-roll lays another Realm: with
 * a new one, the marks and Barriers of the Realm they had are cleared at once,
 * since one could light up over something new and hidden; back at the Realm they
 * had, they're put back as they were.
 * @param {Scene} scene
 * @param {{col: number, row: number}|null} seat Where the Seat of Power stood in the Realm they had.
 * @returns {{begin: () => Promise<void>, toNew: () => Promise<void>, back: () => Promise<void>, end: () => Promise<void>, isBack: () => boolean}}
 *   `begin` and `end` put up and take down the word that the rolls are being looked over. None of it rejects:
 *   the Realm is laid whatever becomes of the marks.
 */
function rerollTurns(scene, seat) {
	let atOld = true;
	/** What the players' map showed of the Realm they had, while another stands in its place. */
	let marks = null;
	const quietly = async (work) => {
		try {
			await work();
		} catch (error) {
			console.error(`${SYSTEM_ID} | Couldn't bring the players' marks in line with the Realm on ${scene.name}`, error);
		}
	};
	const mark = (back) => scene.update({ [`flags.${SYSTEM_ID}.${REROLLING_FLAG}`]: { by: game.user.id, session: thisSession(), seat, back } });
	return {
		isBack: () => atOld,
		begin: () => quietly(() => mark(true)),
		end: () => quietly(() => scene.unsetFlag(SYSTEM_ID, REROLLING_FLAG)),
		toNew: () => {
			const leaving = atOld;
			atOld = false;
			return quietly(async () => {
				if (leaving) {
					marks = await readPlayersMarks(scene);
					await mark(false);
				}
				await clearPlayersMarks(scene);
			});
		},
		back: () => {
			if (atOld) return Promise.resolve();
			atOld = true;
			return quietly(async () => {
				await mark(true);
				if (marks) await restorePlayersMarks(scene, marks);
			});
		}
	};
}

/**
 * What waits until the Referee has done looking over a Realm rolled again: the
 * Company moved with the Seat, the Scene pictured, and the new Realm Key.
 * @param {Scene} scene
 * @param {{col: number, row: number}|null} seat Where the old Seat of Power stood.
 * @returns {Promise<void>}
 */
async function finishReroll(scene, seat) {
	await moveWithSeat(scene, seat);
	await refreshThumbnail(scene);
	await postRealmKey(scene);
	if (rerollPending(scene)) await scene.unsetFlag(SYSTEM_ID, REROLLING_FLAG);
}

/**
 * Finish a re-roll whose window was never closed, as when the Referee's
 * browser was reloaded over it: the Realm on the map is the one kept. Run as a
 * Realm Scene is drawn, by whoever rolled it, or the active GM once they've gone.
 * One still open in another of their tabs is left to that tab.
 * @param {Scene|null} scene
 * @returns {Promise<boolean>} Whether one was finished.
 */
export async function resumeReroll(scene) {
	if (!rerollPending(scene) || !game.user.isGM || !isRealmScene(scene)) return false;
	await askAnotherTab(rerollPending(scene));
	// Read again, as it may have been done with while the other tab was asked.
	const pending = rerollPending(scene);
	if (!pending || lookingOver.has(scene.id) || anotherLooksOver(scene)) return false;
	if (pending.by !== game.user.id && !isActiveGM()) return false;
	// Left at the Realm they had, there's nothing to finish but the flag itself.
	if (pending.back) {
		await scene.unsetFlag(SYSTEM_ID, REROLLING_FLAG);
		return false;
	}
	await lookOver(scene, () => finishReroll(scene, pending.seat ?? null));
	return true;
}

/** The Realm Scenes whose rolls a Referee is looking over, by id, so a second window isn't opened over the first. */
const lookingOver = new Set();

/** Called on this client as a Keep this Realm? window opens over a Realm Scene, and as it closes, with the Scene's id. */
export const REALM_REVIEW_HOOK = `${SYSTEM_ID}.realmLookedOver`;

/**
 * Do what has a Realm Scene's rolls looked over, with the Scene marked as such
 * until it's done with or fails. The Re-roll button over the map is told, and
 * stands down meanwhile.
 * @template T
 * @param {Scene} scene
 * @param {() => Promise<T>} work
 * @returns {Promise<T>}
 */
async function lookOver(scene, work) {
	lookingOver.add(scene.id);
	Hooks.callAll(REALM_REVIEW_HOOK, scene.id);
	try {
		return await work();
	} finally {
		lookingOver.delete(scene.id);
		Hooks.callAll(REALM_REVIEW_HOOK, scene.id);
	}
}

/**
 * @param {Scene} scene
 * @returns {{sketch: (realm: object) => string, current: () => object|null, changedHook: string}} How Keep this
 *   Realm? draws a Realm of that Scene small, and keeps up with the one on it, as the Myths window changes it.
 */
const onTheMap = (scene) => ({ sketch: realmSketcher(scene), current: () => getRealm(scene)?.realm ?? null, changedHook: REALM_HISTORY_HOOK });

/**
 * @param {Scene} scene
 * @returns {(realm: object) => string} Draws a Realm of that Scene small, in its own colour set (realmSketch).
 */
function realmSketcher(scene) {
	const g = sceneGeometry(scene);
	const palette = realmPalette(getRealmLook(scene).palette);
	// The row of them is drawn again with each roll, and an edited Realm is a new object, so each is drawn once.
	const drawn = new WeakMap();
	return (realm) => {
		if (!drawn.has(realm)) drawn.set(realm, realmSketch(realm, g, palette));
		return drawn.get(realm);
	};
}

/**
 * What the players' map shows of a Realm that one rolled in its place wouldn't fit.
 * @param {Scene} scene
 * @returns {Promise<{sighted: object, shared: object}>} The marks seen from afar, and the hexes' record with the Barriers met.
 */
async function readPlayersMarks(scene) {
	const [{ getSighted }, { getHexShared }] = await Promise.all([import("./sighted.js"), import("./hex-shared.js")]);
	return { sighted: getSighted(scene), shared: getHexShared(scene) };
}

/**
 * Put back what readPlayersMarks read, in place of whatever was marked since.
 * What was told of each hex, and noted there, stays as it is now.
 * @param {Scene} scene
 * @param {{sighted: object, shared: object}} marks
 * @returns {Promise<void>}
 */
async function restorePlayersMarks(scene, { sighted, shared }) {
	const [{ getSighted, writeSightings }, { restoreHexBarriersMet }] = await Promise.all([import("./sighted.js"), import("./hex-shared.js")]);
	const drop = Object.keys(getSighted(scene)).filter((key) => !(key in sighted));
	await Promise.all([writeSightings(scene, { set: sighted, drop }), restoreHexBarriersMet(scene, shared)]);
}

/**
 * Clear from the players' map what a Realm rolled again leaves behind that no
 * longer fits it. Marks of things seen from afar go, since what they marked has
 * gone and one could now light up over something new and hidden; so do Barriers
 * met that no longer stand. Visits and notes stay.
 * @param {Scene} scene
 * @returns {Promise<void>}
 */
async function clearPlayersMarks(scene) {
	const { realm } = getRealm(scene);
	const rolled = (part) => realm.setup?.roll?.[part] !== false;
	// Each writes something of its own, so they go together.
	const tidying = [];
	if (rolled("holdings") || rolled("landmarks")) {
		tidying.push(import("./sighted.js").then(({ getSighted, writeSightings }) => writeSightings(scene, { drop: Object.keys(getSighted(scene)) })));
	}
	if (rolled("barriers")) {
		const standing = barrierEdges(realm, { revealed: true });
		tidying.push(import("./hex-shared.js").then(({ keepHexBarriersMet }) => keepHexBarriersMet(scene, standing)));
	}
	await Promise.all(tidying);
}

/**
 * A Courtier Company still standing where the old Seat of Power was takes its place at the new one (p6).
 * @param {Scene} scene
 * @param {{col: number, row: number}|null} oldSeat
 * @returns {Promise<void>}
 */
async function moveWithSeat(scene, oldSeat) {
	const [newSeat] = realmSeats(getRealm(scene).realm);
	const companyAt = companyTokenHex(scene);
	if (realmStartOf(scene) !== "courtier" || !oldSeat || !newSeat || !companyAt) return;
	if (sameHex(companyAt, oldSeat) && !sameHex(companyAt, newSeat.hex)) await restandCompany(scene, newSeat.hex);
}

/**
 * @param {object|null|undefined} realm
 * @returns {string} Which Myth stands under each number, to tell whether the Referee has changed any.
 */
const mythPicksKey = (realm) => (realm?.myths ?? []).map((myth) => `${myth.number}:${myth.own ?? mythRollKey(myth)}`).sort().join();

/**
 * Lay a newly rolled Realm over the one a Scene holds, set up as it was, and
 * keeping whatever parts the GM draws by hand. Nothing is asked and nothing is
 * posted: the callers do that. Played alone, a Company already set down finds
 * the new Myth in its hex, as it does once a drawn Realm's secrets are settled.
 * @param {Scene} scene
 * @param {object} [options]
 * @param {boolean} [options.keepMyths] Keep the Myths the Scene holds, as the Referee settled them, in the new Realm.
 * @returns {Promise<object>} The Realm now on the Scene.
 */
async function rollRealmAgain(scene, { keepMyths = false } = {}) {
	const g = sceneGeometry(scene);
	const textures = currentRealmTextures(scene);
	const rolled = await queueRealmWrite(async () => {
		// Set up as it was first, keeping what the GM draws by hand.
		const { realm: current } = getRealm(scene);
		const realm = rollRealm({ seed: randomSeed(), setup: current.setup ?? null, geometry: g, base: current });
		if (keepMyths) realm.myths = keepMythPicks(freshRandom(), g, realm, current.myths);
		// The new seed and rivers go into the Scene's flag with the rest.
		await writeRealm(scene, realm, g, textures, { replacing: true });
		// Undo would lay the old Realm's pieces over the new one.
		forgetRealmHistory(scene.id);
		return realm;
	});
	if (secretsKeptOn(scene)) await revealMythsBeenTo(scene);
	return rolled;
}

/**
 * Lay a Realm rolled earlier back over the one a Scene holds, as it stood when
 * it was left: what it held, found or not, and the Tiles' own ids, so a Domain
 * still rules the Holding it did. Nothing is asked and nothing is posted.
 * @param {Scene} scene
 * @param {object} kept The Realm, as it was read from the Scene or rolled.
 * @param {object} [options]
 * @param {boolean} [options.keepMyths] Keep the Myths the Scene holds now, as rollRealmAgain does.
 * @returns {Promise<object>} The Realm now on the Scene. Rejects, writing nothing, where the map has changed size
 *   since, as its terrain is kept hex by hex and would land in the wrong ones.
 */
async function layKeptRealm(scene, kept, { keepMyths = false } = {}) {
	const laid = await queueRealmWrite(async () => {
		const g = sceneGeometry(scene);
		const textures = currentRealmTextures(scene);
		if (kept.terrain.length !== g.cols * g.rows) throw new Error("The Realm's map has changed size since that Realm was on it");
		const { realm: current } = getRealm(scene);
		const realm = keepMyths ? { ...kept, myths: keepMythPicks(freshRandom(), g, kept, current.myths) } : kept;
		await writeRealm(scene, realm, g, textures, { replacing: true });
		// Undo would lay the other Realm's pieces over this one.
		forgetRealmHistory(scene.id);
		// Read back once written, so it carries the ids its documents were given.
		return getRealm(scene)?.realm ?? realm;
	});
	if (secretsKeptOn(scene)) await revealMythsBeenTo(scene);
	return laid;
}

/**
 * Add a New Realm button to the Scenes directory, for GMs.
 * @param {HTMLElement} element The Scenes directory.
 */
export function addNewRealmButton(element) {
	if (!game.user.isGM) return;
	addDirectoryButton(element, {
		className: "bastionland-new-realm",
		icon: "fa-solid fa-map",
		label: t("realm.newRealm"),
		onClick: () => newRealm()
	});
}

/** The ways a new Realm can be made. */
const REALM_MAKINGS = Object.freeze(["roll", "draw", "picture"]);

/**
 * Ask whether the new Realm is rolled, drawn by hand, or traced from a map the
 * GM has already drawn on paper.
 * @returns {Promise<"roll"|"draw"|"picture"|null>}
 */
async function chooseRealmMaking() {
	const choice = await waitDialog({
		window: { title: t("realm.dialog.title"), icon: "fa-solid fa-map" },
		classes: ["realm-making-dialog"],
		// Left to size itself, the question's one long line stretches the window across the screen.
		position: { width: 560 },
		content: `<p>${t("realm.dialog.chooseMaking")}</p>`,
		buttons: [
			{ action: "roll", label: t("realm.dialog.making.roll"), icon: "fa-solid fa-dice", default: true },
			{ action: "draw", label: t("realm.dialog.making.draw"), icon: "fa-solid fa-paintbrush" },
			{ action: "picture", label: t("realm.dialog.making.picture"), icon: "fa-solid fa-image" }
		]
	});
	return REALM_MAKINGS.includes(choice) ? choice : null;
}

/**
 * Ask how the Realm is made — rolled, drawn by hand, or traced from a map the
 * GM has already drawn on paper — then for a name and a seed, and how the
 * Realm is set up, and make it on a new Scene. A Realm that isn't rolled rolls
 * nothing: its Scene starts blank, and a traced one starts with the picture
 * under it and every hex still to be marked.
 * @returns {Promise<Scene|null>}
 */
export async function newRealm() {
	if (!game.user.isGM) return null;
	const making = await chooseRealmMaking();
	if (!making) return null;
	const traced = making === "picture";
	// A traced Realm is a drawn one whose ground is the picture: nothing is rolled, and it's finished the same way.
	const draw = making === "draw" || traced;
	const defaultName = t("realm.dialog.defaultName");
	const [firstStart] = COMPANY_STARTS;
	const upload = foundry.utils.randomID();
	// A page to each part of the Realm on the rail down the dialog's left side.
	// Played alone, a Realm drawn by hand asks who places its secrets, and whether the Referee sees them.
	const askSecrets = draw && keptFromMe();
	const pages = [
		{ key: "realm", icon: "fa-map", label: t("realm.dialog.pages.realm") },
		...(traced ? [{ key: "picture", icon: "fa-image", label: t("realm.picture.title") }] : []),
		{ key: "setup", ...(draw ? { icon: "fa-ruler-combined", label: t("realm.setup.sizeTitle") } : { icon: "fa-sliders", label: t("realm.setup.title") }) },
		...(askSecrets ? [{ key: "secrets", icon: "fa-eye-slash", label: t("solo.secrets.title") }] : []),
		// Drawn by hand, the Company is chosen and placed from the last page of Creating a Realm, once there are hexes to stand in.
		...(draw ? [] : [{ key: "company", icon: "fa-flag", label: t("company.title") }])
	];
	const data = await inputDialog({
		title: t("realm.dialog.title"),
		icon: "fa-solid fa-map",
		template: "new-realm",
		// So the Import map page's layout drawings (SVG) aren't cleaned away.
		drawings: true,
		context: {
			draw,
			traced,
			pages,
			firstPage: pages[0],
			making: t(`realm.dialog.making.${making}`),
			name: defaultName,
			seed: randomSeed(),
			// Drawn by hand, only the map's size is left to set.
			setupParts: draw ? setupParts().filter((part) => !part.rollable) : setupParts(),
			// Only the blog's Realms for one session give the page anything but a typical Realm to start from.
			setupStarts: oneSessionRealmsOn() ? setupStarts() : null,
			...(traced ? mapPictureContext(null, { bareHint: t("realm.picture.bare.sizeNext") }) : {}),
			// How far a map of the GM's own may run, for the Map size page to say.
			sizeLimits: { side: Math.max(OWN_SIZE_LIMITS.cols.max, OWN_SIZE_LIMITS.rows.max), hexes: OWN_SIZE_LIMITS.hexes },
			...companyPictureContext(COMPANY_IMAGE),
			...companyStartContext(firstStart),
			soloSecrets: askSecrets ? keyChoices(SOLO_SECRET_WAYS, "solo.secrets.ways") : null
		},
		classes: ["bastionland-rail-dialog-window"],
		// Wide enough for the rail and the Custom Realm's rows beside it.
		position: { width: 660 },
		ok: traced
			? { label: t("realm.dialog.createTraced"), icon: "fa-solid fa-image" }
			: draw
				? { label: t("realm.dialog.createBlank"), icon: "fa-solid fa-paintbrush" }
				: { label: t("realm.dialog.create"), icon: "fa-solid fa-dice" },
		render: (_event, dialog) => {
			wireDialogRail(dialog.element);
			wireSetupFields(dialog.element);
			wireCompanyFields(dialog.element);
			if (traced) {
				wireMapPictureFields(dialog.element, { name: upload });
				holdForMapPicture(dialog.element);
				wireMapSizeFields(dialog.element, { enlarge: openMapSizeWindow });
				// The map seen larger goes with the dialog it sets the size of.
				dialog.addEventListener("close", closeMapSizeWindow, { once: true });
			}
		}
	});
	if (!data) return null;

	const picture = traced ? readMapPictures(data) : null;
	const layout = traced ? readMapLayout(data) : BOOK_LAYOUT;
	if (traced && !picture.players) {
		warn("realm.picture.needed");
		return null;
	}

	const setup = foundry.utils.expandObject(data).setup ?? {};
	if (draw) setup.roll = Object.fromEntries(SETUP_PARTS.map((part) => [part, false]));
	// A map of the GM's own takes as many hexes as they count on it, or its shape needs, which is no rule ignored.
	if (traced) setup.ownSize = true;
	const rules = normaliseRealmSetup(setup);
	// The Start is the whole opening situation (p6), kept whether or not the Company is put on the map now.
	// Drawn by hand, it's chosen on the last page of Creating a Realm, and begins as the first.
	const start = !draw && COMPANY_STARTS.includes(data.start) ? data.start : firstStart;
	const scene = await createRealmScene({
		name: String(data.name ?? "").trim() || defaultName,
		seed: String(data.seed ?? "").trim() || randomSeed(),
		setup: rules,
		drawing: draw,
		picture,
		layout,
		start,
		company: data.placeCompany ? { start, img: await resolveCompanyPicture(data) } : null,
		// A Realm drawn by hand places its Company from its own last page instead.
		companyLeftOff: !draw && !data.placeCompany,
		// Nothing to look over where nothing was rolled: a Realm drawn by hand, or one whose every part is left to the GM.
		review: SETUP_PARTS.some((part) => rules.roll[part]),
		soloSecrets: askSecrets ? (SOLO_SECRET_WAYS.includes(data.soloSecrets) ? data.soloSecrets : SOLO_SECRET_WAYS[0]) : null
	});
	if (scene && draw) {
		// Its buttons are shown once it's finished, not while it's still being painted.
		buttonsShownWhenFinished.add(scene.id);
		await openRealmPainter(scene);
	} else if (scene) showRealmButtonsOnceFree();
	return scene;
}

/** Realms drawn by hand on this client that show the GM their buttons when first finished, by id. */
const buttonsShownWhenFinished = new Set();

/**
 * Show the GM the buttons beside the sidebar, once the Company they may be
 * carrying is put down or given up: a Tour's overlay would take the click
 * that puts it in a hex.
 */
function showRealmButtonsOnceFree() {
	if (isPlacingCompany()) companyPlacementDone().then(showRealmButtons);
	else showRealmButtons();
}

/**
 * A traced Realm can't be made without the players' picture, and that field is
 * on a page of the rail the GM may never have opened. Create stops on that page
 * instead, rather than closing the dialog and losing all that was filled in.
 * @param {HTMLElement} element The New Realm dialog.
 */
function holdForMapPicture(element) {
	// Caught on the way down, before the dialog's own submit hears of it.
	element.addEventListener("click", (event) => {
		if (!event.target.closest?.('button[data-action="ok"]')) return;
		if (element.querySelector('[name="picture.players"]')?.value.trim()) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		warn("realm.picture.needed");
		element.querySelector('[data-rail-tab="picture"]')?.click();
		element.querySelector('[name="picture.players"]')?.focus();
	}, { capture: true });
}

/**
 * Pick up the Realm tools' terrain brush on a Realm drawn by hand, so the GM
 * can start painting straight away.
 * @param {Scene} scene
 * @returns {Promise<void>}
 */
async function openRealmPainter(scene) {
	if (canvas.scene?.id !== scene.id) return;
	// A new Realm starts on terrain, not the river.
	await canvas.realm?.useTool("terrain", { brush: "terrain" });
}

/**
 * The New Realm dialog's Company fields: the Start says where the Company
 * begins as it's chosen, and the picture is chosen the same way as anywhere
 * else the Company's picture is.
 * @param {HTMLElement} element The dialog.
 */
function wireCompanyFields(element) {
	wireCompanyStart(element, element.querySelector('[name="start"]'));
	wireCompanyPicture(element);
}

/**
 * Roll a Realm, build its Scene, show it, and whisper its key to the GMs.
 * @param {object} options
 * @param {string} options.name
 * @param {string} options.seed
 * @param {import("../rules/realm-setup.js").RealmSetup|null} [options.setup] Omit for the book's.
 * @param {boolean} [options.drawing] Drawn by hand: the Scene is marked as still being drawn, and its key waits until it's finished.
 * @param {object|null} [options.picture] The pictures a Realm traced from a map drawn on paper is drawn by.
 * @param {string} [options.layout] How its hexes are laid out, one of REALM_LAYOUTS: the book's unless a map of the GM's own says otherwise.
 * @param {string|null} [options.start] One of COMPANY_STARTS: the Company's Start (p6), remembered for Knights made later and
 *   announced once the Realm is ready, whether or not the Company is put on the map. Defaults to the Company's.
 * @param {{start: string, img: string}|null} [options.company] Where the Company begins, or null to leave it off the map.
 * @param {object} [options.more] Anything else of the Scene's own, such as its folder.
 * @param {boolean} [options.review] Show the Referee what was rolled and let them roll again before anything is settled on it.
 * @returns {Promise<Scene|null>}
 */
export async function createRealmScene({ name, seed, setup = null, drawing = false, picture = null, layout = BOOK_LAYOUT, start = null, company = null, companyLeftOff = false, review = false, soloSecrets = null, more = {} }) {
	const begins = COMPANY_STARTS.includes(start) ? start : company?.start ?? null;
	const { cols, rows } = normaliseRealmSetup(setup);
	const geometry = realmGeometry({ cols, rows, layout });
	const realm = rollRealm({ seed, setup, geometry });
	// The picture lies as large as fits on the map, unstretched, until the GM lines it up against the hexes.
	const pictures = await fitRealmPicture(normaliseRealmPicture(picture), geometry);
	if (pictures) realm.picture = pictures;
	const look = getRealmLook();
	const textures = realmTextures(look);
	const data = foundry.utils.mergeObject(
		realmSceneData({ name, realm, geometry, textures, units: t("realm.units") }),
		foundry.utils.expandObject({
			...lookFlag(look),
			...(drawing ? drawingFlag(true) : {}),
			// Played alone, who places the Realm's secrets as it's drawn.
			...(drawing && soloSecrets ? { [`flags.${SYSTEM_ID}.${SOLO_SECRETS_FLAG}`]: soloSecrets } : {}),
			...(begins ? startFlags(begins, drawing) : {}),
			// Left off by the Referee, so the map doesn't offer to place them.
			...(companyLeftOff ? { [`flags.${SYSTEM_ID}.${NO_COMPANY_FLAG}`]: true } : {})
		})
	);
	foundry.utils.mergeObject(data, more);

	// A Realm laid over a picture opens with the picture being lined up, and the rules that open with the
	// Scene wait for that. They're told before the Scene exists, since a world's first is drawn as it's made.
	const id = foundry.utils.randomID();
	if (pictures) (await import("../canvas/map-alignment.js")).awaitMapAlignment(id);
	const scene = await CONFIG.Scene.documentClass.create({ ...data, _id: id }, { keepId: true });
	if (!scene) return null;
	// A world's first Scene is made active as it's created, so Foundry is already drawing it and won't switch Scenes until it's done.
	if (canvas.loading) await new Promise((resolve) => Hooks.once("canvasReady", resolve));
	if (canvas.scene?.id !== scene.id) await scene.view();

	// A first roll is only an offer: the Referee looks the Realm over and rolls
	// again until one of them is theirs. Which six Myths it holds they can settle
	// on their own, apart from the roll. What they keep is the one pictured in
	// the Scenes directory, given the Company, and whispered as a Realm Key.
	if (review) {
		/** @type {(() => Promise<void>)|null} Puts the Myths window away again, once one has been opened. */
		let closeMyths = null;
		// Once the Referee has settled any of the Myths by hand, Roll again keeps all six as they are.
		let rolled = realm;
		let settled = false;
		const lay = async (put) => {
			settled ||= mythPicksKey(getRealm(scene)?.realm) !== mythPicksKey(rolled);
			rolled = await put({ keepMyths: settled });
			return rolled;
		};
		await lookOver(scene, () => askToKeepRealm({
			realm,
			roll: () => lay((options) => rollRealmAgain(scene, options)),
			// A Realm rolled earlier and gone back to takes the settled Myths with it, as a new roll does.
			show: (kept) => lay((options) => layKeptRealm(scene, kept, options)),
			...onTheMap(scene),
			// A window of its own, like the Knight chooser, loaded only when one is asked for.
			// Played alone, which six the Realm holds is left to the dice, unseen.
			myths: keptFromMe()
				? null
				: async () => {
					const { closeMythChooser, openMythChooser } = await import("../apps/MythChooser.js");
					closeMyths = closeMythChooser;
					openMythChooser({ scene });
				}
		}));
		await closeMyths?.();
	}

	// A picture only lies roughly in place until it's lined up, so the GM slides it
	// into place while the Realm is empty and there is nothing in the way.
	// Waited on, so the Company isn't handed over to take the same clicks.
	if (pictures) {
		const { startMapAlignment } = await import("../canvas/map-alignment.js");
		await startMapAlignment(scene, { role: "players" });
	}

	await refreshThumbnail(scene);

	// A Courtier's Company begins at the Seat of Power; for the other Starts the
	// Referee chooses, so the Company is put in their hand to carry to a hex (p6).
	if (company) {
		const placed = await placeCompanyAtStart(scene, company);
		if (placed) ui.notifications.info(t("company.begins", { hex: hexLabel(companyTokenHex(scene), scene) }));
		else if (!await startCompanyPlacement(scene, company)) ui.notifications.info(t("company.placing.later"));
	}

	// Drawn by hand, the Realm has nothing hidden in it yet.
	if (!drawing) await postRealmKey(scene);
	// What the Start sets going besides where the Company begins (p6).
	if (begins && !drawing) await announceStart(scene, begins);
	return scene;
}

/**
 * A Realm's pictures, each laid in the middle of the map without being
 * stretched, ready to be lined up: as large as fits on it, or for a map with
 * no hexes on it, just large enough to cover it.
 * @param {object|null} picture The pictures as chosen, each with a `src`, and `bare` for one with no hexes on it.
 * @param {object} g The Realm's geometry.
 * @returns {Promise<object|null>}
 */
async function fitRealmPicture(picture, g) {
	if (!picture) return null;
	const fitted = {};
	for (const [role, map] of Object.entries(picture)) {
		fitted[role] = { src: map.src, bare: map.bare, ...laidMapRect(g, await measurePicture(map.src), { bare: map.bare }) };
	}
	return normaliseRealmPicture(fitted);
}

/**
 * Lay a Realm's hexes out another way (REALM_LAYOUTS), to match a map of the
 * GM's own: flat tops or pointed, with either column or row set off. The
 * Scene takes the Foundry grid of that layout and the size it needs. Every hex
 * keeps what it holds and its Tiles move to where that hex now lies; the
 * Company stays in its hex; a river or Barrier is kept where its hexes still
 * meet. A picture lined up against the old hexes is laid out ready to line up
 * again, as a new one is. GMs only.
 * @param {Scene} scene
 * @param {string} layout One of REALM_LAYOUTS.
 * @returns {Promise<{relaid: boolean, trimmed: boolean}>} Whether the hexes changed, and whether any river or
 *   Barrier was cut back for no longer joining up: played alone, only a Barrier already found.
 */
export async function setRealmLayout(scene, layout) {
	const none = { relaid: false, trimmed: false };
	if (!game.user.isGM || !isRealmScene(scene)) return none;
	const from = sceneGeometry(scene);
	const to = realmGeometry({ size: from.size, cols: from.cols, rows: from.rows, layout });
	if (to.layout === from.layout) return none;
	const company = companyTokenHex(scene);

	const trimmed = await queueRealmWrite(async () => {
		const { realm } = getRealm(scene);
		const joined = relayRealm(realm, to);
		const picture = await fitRealmPicture(joined.picture, to);
		const next = picture ? { ...joined, picture } : joined;

		// The layout goes into the Scene's flag with its grid and size in one write,
		// so a Realm read from here on is read the new way, even by a sync the redraw sets off.
		await scene.update(Object.fromEntries([
			...Object.entries(foundry.utils.flattenObject(realmGridChanges(to))),
			...realmFlagEntries(to.layout === BOOK_LAYOUT ? { drop: ["layout"] } : { set: { layout: to.layout } })
		]));
		// Each of the Realm's Tiles moves with its hex, so the sync that follows finds each where the new layout looks for it.
		const centre = tileCentreOn(scene);
		const moves = relaidTileMoves(scene.tiles.contents.map((tile) => ({ source: tile._source, centre: centre(tile) })), from, to);
		if (moves.length) await scene.updateEmbeddedDocuments("Tile", moves);
		await writeRealm(scene, next, to, currentRealmTextures(scene));
		// Undo would lay pieces down where the old hexes were.
		forgetRealmHistory(scene.id);
		// Pictures picked again are no rivers or Barriers cut, and played alone a hidden Barrier lost says nothing.
		return relayCutBack(realm, joined, { foundOnly: secretsKeptOn(scene) });
	});
	await restandCompany(scene, company);
	return { relaid: true, trimmed };
}

/**
 * @param {Scene|null|undefined} scene
 * @returns {object|null} The expansion being written on a Realm Scene, if one is: while it is, nothing else
 *   reads or writes the Realm, since its Tiles and its flag may for a moment disagree.
 */
export const expansionUnderWay = (scene) => scene?.flags?.[SYSTEM_ID]?.[EXPANDING_FLAG] ?? null;

/**
 * Mark a Realm Scene with the expansion or put-back about to be written, so
 * nothing reads the Realm meanwhile and a browser closed part way finishes it
 * next time (resumeExpansion).
 * @param {Scene} scene
 * @param {object} plan
 * @returns {Promise<Scene>}
 */
const markExpansion = (scene, plan) => scene.update(Object.fromEntries([replacementEntry(`flags.${SYSTEM_ID}.${EXPANDING_FLAG}`, plan)]));

/** The update option an expansion's Scene write carries, with how far the hexes moved, so each client can follow. */
export const EXPANDED_OPTION = "realmExpanded";

/**
 * Work out a whole expansion as plain data before any of it is written: every
 * document's place, every flag re-keyed and the Realm as it'll stand. Every
 * value is the one to be written, so the plan can be written again from the
 * start should the first writing be cut short.
 * @param {Scene} scene
 * @param {import("../rules/realm-growth.js").Growth} growth
 * @param {object} options
 * @param {boolean} options.keepNumbers
 * @param {(grown: object, from: object, to: object) => object} [options.land] Fills the new land; blank if not given.
 * @returns {Promise<object>}
 */
async function expansionPlan(scene, growth, { keepNumbers, land = (grown) => grown }) {
	// Asked first, so the Scene is read as it stands once the stamp is had.
	const when = await learntWallNow();
	const from = sceneGeometry(scene);
	const to = grownGeometry(from, growth);
	const offset = growthOffset(growth);
	const shift = pixelShift(from, growth);
	const { realm } = getRealm(scene);
	const target = land(growRealm(realm, from, growth), from, to);

	const documents = Object.fromEntries(PLACEABLE_TYPES.map((type) => [type, scene[PLACEABLE_COLLECTIONS[type]]?.map((document) => document._source) ?? []]));
	const { Token: tokens = [], ...embedded } = placeableShifts(documents, from, growth, { systemId: SYSTEM_ID, realmFlag: REALM_FLAG });
	const flags = scene.flags?.[SYSTEM_ID] ?? {};
	const initial = scene._source.initial;
	const { outsideShifts } = await import("./realm-expand.js");
	return {
		version: 1,
		by: game.user.id,
		session: thisSession(),
		growth,
		from: { size: from.size, cols: from.cols, rows: from.rows, layout: from.layout },
		shift,
		embedded,
		tokens,
		company: shiftHex(companyTokenHex(scene), offset),
		scene: {
			grid: realmGridChanges(to),
			realm: realmFlagChanges(realmFlag(scene), target, to) ?? { set: {}, drop: [] },
			initial: Number.isFinite(initial?.x) && Number.isFinite(initial?.y) ? { x: Math.round(initial.x + shift.dx), y: Math.round(initial.y + shift.dy) } : null,
			growth: loggedGrowth(flags[REALM_GROWTH_FLAG], growth, { when, keepNumbers })
		},
		outside: outsideShifts(scene.id, offset),
		target
	};
}

/**
 * The Scene update an expansion's plan makes: its size and grid, the Realm's
 * flag, everything kept for each hex written whole under its new keys, where
 * it opens, and the growth logged. What's kept for each hex isn't in the plan,
 * as a long-played Realm's would make it hundreds of kilobytes: it's re-keyed
 * from the Scene as it stands, so it's made only once, as the mark on the Scene
 * says (sceneWritten).
 * @param {Scene} scene
 * @param {object} plan From expansionPlan.
 * @returns {object}
 */
function expansionSceneUpdate(scene, { scene: changes, growth }) {
	const flag = (key) => `flags.${SYSTEM_ID}.${key}`;
	const hexFlags = shiftedHexFlags(scene.flags?.[SYSTEM_ID] ?? {}, growthOffset(growth));
	// A plan kept from before its size and grid were kept together (realmGridChanges) had them loose.
	const grid = changes.grid ?? { grid: { type: changes.gridType }, width: changes.width, height: changes.height };
	return Object.fromEntries([
		[`${flag(EXPANDING_FLAG)}.sceneWritten`, true],
		...Object.entries(foundry.utils.flattenObject(grid)),
		...realmFlagEntries(changes.realm),
		...Object.entries(hexFlags).map(([key, value]) => (value === null || value === undefined ? deletionEntry(flag(key)) : replacementEntry(flag(key), value))),
		...(changes.initial ? [["initial.x", changes.initial.x], ["initial.y", changes.initial.y]] : []),
		replacementEntry(flag(REALM_GROWTH_FLAG), changes.growth)
	]);
}

/**
 * @param {string} type One of PLACEABLE_TYPES.
 * @param {{_id: string}[]} updates
 * @returns {object} The options a write moving a Realm's documents with its hexes takes: no animation, no
 *   move of the Company's, and Tokens moved straight to their place, not stopped by a wall or what moving costs.
 */
const quietMoves = (type, updates) => ({
	animate: false,
	[NOT_A_MOVE]: true,
	...(type === "Token" ? { movement: Object.fromEntries(updates.map(({ _id }) => [_id, { constrainOptions: { ignoreWalls: true, ignoreCost: true } }])) } : {})
});

/**
 * Write an expansion's plan, from the first write to the last. Every value is
 * written whole, so a plan cut short and written again lands where it would
 * have. Run inside queueRealmWrite, with the Scene marked (EXPANDING_FLAG).
 * @param {Scene} scene
 * @param {object} plan From expansionPlan.
 * @returns {Promise<void>}
 */
async function writeExpansion(scene, plan) {
	// Moved before the Scene changes size: that redraws the canvas, and documents written into a canvas being drawn go astray.
	// Each type is written at once, as none depends on another.
	await Promise.all(Object.entries(plan.embedded).map(([type, updates]) => {
		const standing = updates.filter(({ _id }) => scene.getEmbeddedDocument(type, _id));
		return standing.length ? scene.updateEmbeddedDocuments(type, standing, quietMoves(type, standing)) : null;
	}));
	const { writeOutsideShifts } = await import("./realm-expand.js");
	await writeOutsideShifts(plan.outside);
	// Written once, in one update with its mark: a plan written again after it landed never moves the hexes,
	// or has each client follow them, twice.
	if (!expansionUnderWay(scene)?.sceneWritten) {
		await scene.update(expansionSceneUpdate(scene, plan), { [SYSTEM_ID]: { [EXPANDED_OPTION]: { ...plan.shift, ...growthOffset(plan.growth) } } });
	}
	forgetRealm(scene.id);
	const { canvasRedrawn } = await import("./realm-map.js");
	await canvasRedrawn(scene);

	// Tokens are moved once the Scene is big enough to hold them, as Foundry keeps a Token on its Scene.
	const tokens = plan.tokens.filter(({ _id }) => scene.tokens.get(_id));
	if (tokens.length) await scene.updateEmbeddedDocuments("Token", tokens, quietMoves("Token", tokens));
	await writeRealm(scene, plan.target, sceneGeometry(scene), currentRealmTextures(scene));
}

/**
 * What an expansion clears once written, on this client and in the world:
 * Undo on the map and on the Phase cards, and what's held in memory for hexes
 * that have moved. The hexes' Journal entries are brought up to date once.
 * @param {Scene} scene
 * @param {{company: object|null}} plan Where the Company's Token stands again, if anywhere.
 * @returns {Promise<void>}
 */
async function settleExpansion(scene, plan) {
	await scene.unsetFlag(SYSTEM_ID, EXPANDING_FLAG);
	forgetRealmHistory(scene.id);
	const [{ writeAdvanceRecords }, { forgetHexArrivals }, { syncHexJournals }] = await Promise.all([
		import("./time-capture.js"),
		import("../canvas/hex-prompt.js"),
		import("./hex-journals.js")
	]);
	await writeAdvanceRecords([]);
	forgetHexArrivals(scene.id);
	if (plan.company) await restandCompany(scene, plan.company);
	await syncHexJournals(scene);
	await refreshThumbnail(scene);
}

/**
 * Why a Realm can't be expanded just now, if it can't: a GM only, on a Realm
 * Scene with no picture being lined up, no look being tried out, no rolls being
 * looked over, since those are laid back as the map was, and no other expansion
 * being written. Names live under `bastionland.realm.expand.refused`.
 * @param {Scene|null} scene
 * @returns {Promise<string|null>}
 */
async function expansionRefused(scene) {
	if (!game.user.isGM) return "gm";
	if (!isRealmScene(scene)) return "realm";
	if (expansionUnderWay(scene)) return "underWay";
	await askAnotherTab(rerollPending(scene));
	if (lookingOver.has(scene.id) || anotherLooksOver(scene)) return "lookingOver";
	if (previews.has(scene.id)) return "preview";
	const { liningUpMap } = await import("../canvas/map-alignment.js");
	if (liningUpMap(scene)) return "aligning";
	return null;
}

/**
 * @param {Scene|null} scene
 * @returns {Promise<boolean>} Whether a Realm can be expanded just now, saying why where it can't.
 */
export async function mayExpand(scene) {
	const refused = await expansionRefused(scene);
	if (refused) warn(`realm.expand.refused.${refused}`);
	return !refused;
}

/**
 * Make a standing Realm's map bigger: hexes added on any side, every hex
 * keeping what it holds, every Token, Tile, Drawing and the rest standing on
 * the land it stood on, and everything kept for a hex, here and elsewhere in
 * the world, kept for that hex still. Hexes added north or west move every old
 * hex along as stored; whether they keep the numbers they're shown by is the
 * Referee's choice. GMs only.
 * @param {Scene} scene
 * @param {unknown} asked The hexes to add on each side (normaliseGrowth).
 * @param {object} [options]
 * @param {boolean} [options.keepNumbers=true] Whether each hex keeps the number it's shown by.
 * @param {(grown: object, from: object, to: object) => object} [options.land] Fills the new land; left blank if not given.
 * @param {(scene: Scene, growth: object) => Promise<boolean>} [options.backup] Keeps a backup first; false to stop.
 * @returns {Promise<boolean>} Whether the map grew.
 */
export async function expandRealm(scene, asked, { keepNumbers = true, land, backup } = {}) {
	if (!(await mayExpand(scene))) return false;
	const growth = normaliseGrowth(asked);
	const problem = growthProblem(sceneGeometry(scene), growth);
	if (problem) {
		warn(`realm.expand.problems.${problem}`, OWN_SIZE_LIMITS_WORDS);
		return false;
	}
	return queueRealmWrite(async () => {
		await settleRealmTiles(scene);
		if (backup && !(await backup(scene, growth))) return false;
		// The backup may have waited on the server or the Referee: the plan is made from the Realm as it stands
		// once it's kept, with nothing awaited between making it and marking the Scene but the plan itself.
		if (expansionUnderWay(scene)) {
			warn("realm.expand.refused.underWay");
			return false;
		}
		if (lookingOver.has(scene.id) || anotherLooksOver(scene)) {
			warn("realm.expand.refused.lookingOver");
			return false;
		}
		// Another Referee's expansion, made in full while this one waited, may have left no room for it.
		const now = growthProblem(sceneGeometry(scene), growth);
		if (now) {
			warn(`realm.expand.problems.${now}`, OWN_SIZE_LIMITS_WORDS);
			return false;
		}
		const plan = await expansionPlan(scene, growth, { keepNumbers, land });
		await markExpansion(scene, plan);
		await writeExpansion(scene, plan);
		await settleExpansion(scene, plan);
		return true;
	});
}

/**
 * Finish an expansion cut short, such as by a browser closed part way: its
 * plan is kept on the Scene, and written again from the start. Run by the
 * active GM as a Realm Scene is drawn.
 * @param {Scene|null} scene
 * @returns {Promise<boolean>} Whether one was finished.
 */
export async function resumeExpansion(scene) {
	const plan = expansionUnderWay(scene);
	if (!plan || !game.user.isGM || !isActiveGM()) return false;
	// Still being written by the Referee who began it, in a browser still open.
	if (plan.by !== game.user.id && game.users.get(plan.by)?.active) return false;
	// Or in another of this Referee's tabs: the map growing redraws the canvas in each, part way through.
	if (await askAnotherTab(plan)) return false;
	return queueRealmWrite(async () => {
		if (!expansionUnderWay(scene)) return false;
		if (plan.restoring) return resumePutBack(scene, plan);
		await writeExpansion(scene, plan);
		await settleExpansion(scene, plan);
		ui.notifications.info(t("realm.expand.finished", { realm: scene.name }));
		return true;
	});
}

/**
 * Finish a put-back cut short, from the backup it was reading, or, where that
 * backup can no longer be read, take the mark off so the Realm can be used
 * again, the Referee told it may need putting right by hand.
 * @param {Scene} scene
 * @param {object} plan The put-back's plan, as putRealmBack marked the Scene with it.
 * @returns {Promise<boolean>} Whether it was finished.
 */
async function resumePutBack(scene, plan) {
	// Cut short after its Scene write: everything is put back but what settleExpansion clears.
	if (plan.sceneWritten) forgetRealm(scene.id);
	else {
		const { readRealmBackup } = await import("./realm-expand.js");
		const backup = plan.kept ? await readRealmBackup(scene, plan.kept) : null;
		if (!backup?.scene || !plan.outside || !plan.growth) {
			await scene.unsetFlag(SYSTEM_ID, EXPANDING_FLAG);
			forgetRealm(scene.id);
			warn("realm.expand.restore.unfinished", { realm: scene.name });
			return false;
		}
		await writePutBack(scene, backup.scene, plan);
	}
	await settleExpansion(scene, { company: null });
	ui.notifications.info(t("realm.expand.restore.finished", { realm: scene.name }));
	return true;
}

/**
 * Work out a put-back as plain data before any of it is written, as an
 * expansion's plan is, so one cut short is finished from it: every growth
 * logged since the backup was taken undone, what's kept for the Realm's hexes
 * elsewhere in the world moved back by it, the growth undone logged, and how far
 * each client's view and windows follow.
 * @param {Scene} scene
 * @param {{scene: object}} backup
 * @returns {Promise<object>}
 */
async function putBackPlan(scene, backup) {
	const when = await learntWallNow();
	const saved = backup.scene;
	const g = sceneGeometry(saved);
	const now = hexNumbering(scene);
	const was = hexNumbering(saved);
	const undone = growthSince(now, was);
	const offset = growthOffset(undone);
	const shift = pixelShift(g, undone);
	const { outsideShifts } = await import("./realm-expand.js");
	return {
		by: game.user.id,
		session: thisSession(),
		restoring: true,
		kept: scene.flags?.[SYSTEM_ID]?.[REALM_BACKUP_FLAG] ?? null,
		outside: outsideShifts(scene.id, reverseOffset(offset), g),
		growth: putBackGrowth(now, was, undone, { when }),
		follow: { dx: -shift.dx, dy: -shift.dy, ...reverseOffset(offset) }
	};
}

/**
 * Write a put-back's plan, from the first write to the last. Every value is
 * written whole, so a plan cut short and written again lands where it would have.
 * @param {Scene} scene
 * @param {object} saved The Scene as the backup holds it.
 * @param {object} plan From putBackPlan.
 * @returns {Promise<void>}
 */
async function writePutBack(scene, saved, plan) {
	// Each type is put back at once, as none depends on another; within one, deleted, then updated, then created.
	await Promise.all(PLACEABLE_TYPES.map(async (type) => {
		const collection = scene[PLACEABLE_COLLECTIONS[type]];
		if (!collection) return;
		const wanted = saved[PLACEABLE_COLLECTIONS[type]] ?? [];
		const ids = new Set(wanted.map((data) => data._id));
		const gone = collection.filter((document) => !ids.has(document.id)).map((document) => document.id);
		const standing = wanted.filter((data) => collection.get(data._id));
		const missing = wanted.filter((data) => !collection.get(data._id));
		const quiet = { animate: false, [NOT_A_MOVE]: true };
		if (gone.length) await scene.deleteEmbeddedDocuments(type, gone, quiet);
		// Flags written whole, so a mark the document gained since doesn't stay.
		if (standing.length) await scene.updateEmbeddedDocuments(type, standing.map(({ flags = {}, ...data }) => ({ ...data, ...Object.fromEntries([replacementEntry("flags", flags)]) })), quietMoves(type, standing));
		if (missing.length) await scene.createEmbeddedDocuments(type, missing, { ...quiet, keepId: true });
	}));
	const { writeOutsideShifts } = await import("./realm-expand.js");
	await writeOutsideShifts(plan.outside);
	// The backup is used up: put back once, what's kept outside the Scene has been moved back already.
	// The mark stays, saying this write is made, until settleExpansion has run: a put-back cut short
	// after this point is still finished next time, and not written twice.
	const flags = { ...saved.flags?.[SYSTEM_ID], [REALM_GROWTH_FLAG]: plan.growth, [EXPANDING_FLAG]: { ...plan, sceneWritten: true } };
	delete flags[REALM_BACKUP_FLAG];
	await scene.update(Object.fromEntries([
		["width", saved.width],
		["height", saved.height],
		["grid.type", saved.grid?.type],
		...(saved.initial ? [["initial", saved.initial]] : []),
		replacementEntry(`flags.${SYSTEM_ID}`, flags)
	]), { [SYSTEM_ID]: { [EXPANDED_OPTION]: plan.follow } });
	forgetRealm(scene.id);
	const { canvasRedrawn } = await import("./realm-map.js");
	await canvasRedrawn(scene);
}

/**
 * Put a Realm Scene back as a backup holds it: its size, grid and flags, and
 * every Tile, Drawing, Token and other placeable with the ids they had, since
 * Domains name their Holdings by their Tile's id. What's kept for its hexes
 * elsewhere in the world (their Journal entries, the Toolkit's threads, the
 * Timeline's rows, the Omen waiting) is moved back by every growth logged since
 * the backup was taken, so what was written since follows its hex back;
 * whatever was kept for a hex of the land added loses its hex rather than
 * landing on another. Everything else done on this Realm since is lost. The
 * backup is used up, so it can't be put back twice. GMs only.
 * @param {Scene} scene
 * @param {{scene: object}} backup As keepRealmBackup saved it.
 * @returns {Promise<boolean>} Whether it was put back.
 */
export async function putRealmBack(scene, backup) {
	if (!game.user.isGM || !isRealmScene(scene) || !backup?.scene || expansionUnderWay(scene)) return false;
	const saved = backup.scene;
	if (!isRealmScene(saved)) return false;
	return queueRealmWrite(async () => {
		if (expansionUnderWay(scene)) return false;
		const plan = await putBackPlan(scene, backup);
		await markExpansion(scene, plan);
		await writePutBack(scene, saved, plan);
		await settleExpansion(scene, { company: null });
		return true;
	});
}

/**
 * Picture a Realm Scene in the Scenes directory as it's drawn now.
 * @param {Scene} scene
 * @param {object} [changes] Other changes to the Scene, sent in the same update.
 * @returns {Promise<void>}
 */
async function refreshThumbnail(scene, changes = {}) {
	// A picture in the Scenes directory is a nicety; the Realm works without one.
	let thumb = null;
	try {
		({ thumb } = await scene.createThumbnail());
	} catch (error) {
		console.warn(`${SYSTEM_ID} | Couldn't make a thumbnail for ${scene.name}`, error);
	}
	if (thumb || !foundry.utils.isEmpty(changes)) await scene.update(thumb ? { ...changes, thumb } : changes);
}

/**
 * @param {boolean} drawing
 * @returns {object} The Scene update marking a Realm as being drawn by hand, or not.
 */
const drawingFlag = (drawing) => ({ [`flags.${SYSTEM_ID}.${REALM_DRAWING_FLAG}`]: drawing });

/** The Start a Realm drawn by hand announces when it's first finished, kept on its Scene until then. */
const START_DUE_FLAG = "startDue";

/**
 * Choose the Start of the Company on a Realm still being drawn (p6): Knights
 * made later roll by it, and it's announced when the Realm is first finished.
 * @param {Scene} scene
 * @param {string} start One of COMPANY_STARTS.
 * @returns {Promise<boolean>} Whether it was set.
 */
export async function setRealmStart(scene, start) {
	if (!game.user.isGM || !isRealmScene(scene) || !COMPANY_STARTS.includes(start)) return false;
	await scene.update(startFlags(start, isDrawingRealm(scene)));
	return true;
}

/**
 * The Start a Realm's Company took, remembered so a Knight made later opens the
 * chooser on it; and on a Realm drawn by hand, due to set going once it's finished.
 * @param {string} start
 * @param {boolean} drawing
 * @returns {object} Flag paths and their values.
 */
const startFlags = (start, drawing) => ({
	[`flags.${SYSTEM_ID}.${COMPANY_START_FLAG}`]: start,
	...(drawing ? { [`flags.${SYSTEM_ID}.${START_DUE_FLAG}`]: start } : {})
});

/**
 * @param {Scene} scene
 * @returns {string|null} The Start a Realm's Company took, if it remembers one.
 */
export const realmStartOf = (scene) => {
	const start = scene?.getFlag(SYSTEM_ID, COMPANY_START_FLAG);
	return COMPANY_STARTS.includes(start) ? start : null;
};

/**
 * @param {Scene|null|undefined} scene
 * @returns {boolean} Whether a Realm Scene is still being drawn by hand.
 */
export const isDrawingRealm = (scene) => isRealmScene(scene) && scene.getFlag(SYSTEM_ID, REALM_DRAWING_FLAG) === true;

/**
 * Go back into drawing a Realm drawn by hand and finished, as the GM picks up
 * the terrain brush: the Creating a Realm rules and the Finish button come back
 * in place of Travel and Exploration. A rolled Realm is painted without going
 * into drawing, so its players keep Travel and Exploration.
 * @param {Scene} scene
 * @returns {Promise<boolean>} Whether it went back into drawing.
 */
export async function startRealmDrawing(scene) {
	// Finishing leaves the flag false; a rolled Realm never had it.
	const finished = isRealmScene(scene) && scene.getFlag(SYSTEM_ID, REALM_DRAWING_FLAG) === false;
	if (!game.user.isGM || !finished) return false;
	await scene.update(drawingFlag(true));
	return true;
}

/** Realm Scenes being finished on this client, by id. */
const finishing = new Set();

/**
 * Played alone, as a Realm drawn by hand is first finished, its Myths,
 * Landmarks and Barriers are settled as the Referee chose: rolled by the
 * book's rules around what they drew, hidden from them; or those they placed
 * themselves, hidden or left in view. Not for Undo to take back. A Company
 * already set down finds the Myth in its hex, as it would have walking in.
 * Clearing the flag keeps the secrets, which puts away the Realm's Myths window (solo.js).
 * @param {Scene} scene
 * @param {string} way One of SOLO_SECRET_WAYS.
 * @returns {Promise<void>}
 */
async function settleSoloSecrets(scene, way) {
	await editRealm(scene, (realm, g) => {
		if (way !== "dice") return settleOwnSecrets(realm, way === "show");
		// As many as the drawing asked for: on a map of another size than the book's, scaled to it (p202).
		const rolled = rollRealm({ seed: randomSeed(), setup: { ...(realm.setup ?? {}), sizedTo: g, roll: secretRolls() }, geometry: g, base: realm });
		return { ...realm, myths: rolled.myths, landmarks: rolled.landmarks, barriers: rolled.barriers };
	});
	await scene.setFlag(SYSTEM_ID, SOLO_SECRETS_FLAG, null);
	await revealMythsBeenTo(scene);
}

/**
 * Finish drawing a Realm by hand: Travel and Exploration come back beside
 * the map, and the GMs get the Realm's key. Where the Realm falls short of
 * what the sheet asks for, the GM is told what's missing and may finish it
 * all the same, since the sheet is a guide (p14).
 * @param {Scene} scene
 * @returns {Promise<boolean>} Whether it was finished.
 */
export async function finishRealmDrawing(scene) {
	// A second click while the first is still asking or saving would post the key twice.
	if (!game.user.isGM || !isDrawingRealm(scene) || finishing.has(scene.id)) return false;
	finishing.add(scene.id);
	try {
		const secrets = secretsToSettle(scene);
		// What the dice will place isn't missing, and played alone what's hidden goes uncounted.
		const handed = drawingSecrets(scene).handed;
		const known = realmKnown(getRealm(scene).realm, scene);
		const short = drawingShortfalls(known, { leave: handed ? SECRET_DRAWING_STEPS : [] });
		// Barriers no one has placed yet wall nothing off; played alone, unseen ones aren't counted.
		const walled = handed ? 0 : walledOffHexes(known, sceneGeometry(scene));
		if (short.length || walled) {
			const items = short.map((entry) => `<li>${escapeHTML(drawingCountLabel(entry))}</li>`).join("");
			const confirmed = await confirmDialog({
				title: t("realmDrawing.finish.title"),
				icon: "fa-solid fa-scroll",
				message: [
					...(short.length ? [t("realmDrawing.finish.short"), `<ul>${items}</ul>`] : []),
					...(walled ? [plural("realmDrawing.finish.walled", walled)] : []),
					t("realmDrawing.finish.anyway")
				]
			});
			if (!confirmed) return false;
		}

		if (secrets) await settleSoloSecrets(scene, secrets);
		await refreshThumbnail(scene, drawingFlag(false));
	} finally {
		finishing.delete(scene.id);
	}
	if (canvas.scene?.id === scene.id) await ui.controls.activate({ control: "realm", tool: "inspect" });
	ui.notifications.info(t("realmDrawing.finish.done", { name: scene.name }));
	await postRealmKey(scene);
	// Only the first time: a Realm taken back into drawing and finished again has already begun.
	const start = scene.getFlag(SYSTEM_ID, START_DUE_FLAG);
	if (start) {
		await scene.unsetFlag(SYSTEM_ID, START_DUE_FLAG);
		await announceStart(scene, start);
	}
	if (buttonsShownWhenFinished.delete(scene.id)) showRealmButtonsOnceFree();
	return true;
}

/**
 * @param {import("../rules/realm-drawing.js").DrawingCount} entry
 * @returns {string} How far one part of a Realm's drawing has come, in words.
 */
export function drawingCountLabel({ key, count, target, max, rivers = 0, disputed = false }) {
	const base = `realmDrawing.tally.${key}`;
	if (BOOK_LANDMARK_TYPES.includes(key)) {
		const min = target ?? LANDMARKS_PER_TYPE.min;
		const most = Math.max(min, max ?? LANDMARKS_PER_TYPE.max);
		const type = t(`realmDrawing.sections.landmarks.lines.${key}.label`);
		return most > min ? t("realmDrawing.tally.landmark", { type, count, min, max: most }) : t("realmDrawing.tally.landmarkOne", { type, count, target: min });
	}
	if (key === "river") return !rivers ? t(`${base}None`) : t(rivers > 1 ? `${base}s` : base, { count, rivers });
	if (key === "seat") return t(count === 0 ? `${base}None` : count === 1 ? base : disputed ? `${base}Disputed` : `${base}Many`, { count });
	return t(base, { count, target });
}

/**
 * Whisper the GMs what's hidden in a Realm: its Myths with their pages, its
 * Holdings, and the Seer at each Sanctum. Names come from the GM's imported
 * book art where there is some.
 * @param {Scene} scene
 * @returns {Promise<ChatMessage|null>}
 */
async function postRealmKey(scene) {
	// Played alone, the Referee finds the Realm's Myths and Landmarks by travelling.
	if (keptFromMe()) return null;
	const entry = getRealm(scene);
	if (!entry) return null;
	const { realm } = entry;
	const index = await loadArtIndex();
	const where = ({ col, row }) => hexTarget({ col, row }, scene);

	return postCard(null, "realm-key", {
		name: scene.name,
		seed: realm.seed,
		custom: Boolean(realm.setup),
		myths: realm.myths.map((myth) => {
			const { name, page } = mythEntry(index, myth);
			return { number: myth.number, name, page, where: where(myth.hex) };
		}),
		holdings: realm.holdings.map((holding) => ({
			name: holdingName(holding, t),
			seat: holding.seat,
			where: where(holding.hex)
		})),
		sanctums: seersSanctums(realm).map((landmark) => {
			const { name, page } = seerEntry(index, landmark.seer);
			return { name, page, where: where(landmark.hex) };
		}),
		landmarks: realm.landmarks.length,
		barriers: realm.barriers.length
	}, { mode: "gm" });
}
