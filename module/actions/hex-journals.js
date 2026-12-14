import { t } from "../chat/cards.js";
import {
	HEX_JOURNALS_FOLDER_FLAG,
	HEX_JOURNAL_FLAG,
	HEX_LAYOUT,
	MIRROR_FLAG,
	dueHexKeys,
	journalPlan,
	knownMarkdown,
	noteMarkdown,
	noteWithPage
} from "../rules/hex-journal.js";
import { hexKey, parseHexKey } from "../rules/realm-geometry.js";
import { playerHexView, viewWords } from "../rules/travels.js";
import { serialWrites } from "../rules/queue.js";
import { SYSTEM_ID } from "../system-id.js";
import { read } from "../client-settings.js";
import { JOURNAL_FOLDER_COLOR, flaggedFolder } from "./folders.js";
import { afterBurst, entrySnapshot, openKeptJournal, pageByRole, pageMarkdown, withHtml, writePlannedPages } from "./kept-journals.js";
import { getHexLore, getHexRecord, writeHexNotes } from "./hex-lore.js";
import { partyNoteBy } from "./hex-shared.js";
import { expansionUnderWay, isDrawingRealm, isRealmScene, realmWritesSettled } from "./realm.js";
import { changedHexKeys, hexStoreFlags, realmSceneChanges } from "./scene-changes.js";
import { barrierMetLines, toldLines, travelsSources, visitsText } from "./travels.js";

/**
 * Each hex something is rolled, written or named for gets a Journal entry, and
 * any other the GM asks for one, kept up to date as the hex changes: a page of what the Company knows that players can
 * read once they could open the hex in their Places, and a page for the GM
 * alone copying the Referee's Notes on the hex. What was rolled there the GM reads in Places. The pages' words are made in
 * rules/hex-journal.js. The active GM's browser does the writing, so two GMs
 * don't each make an entry for the same hex.
 */

/** The world setting that turns hex entries on. */
export const HEX_JOURNALS_SETTING = "hexJournals";

/** @returns {boolean} Whether hexes get Journal entries in this world. */
export const hexJournalsOn = () => read(HEX_JOURNALS_SETTING, false) !== false;

/** @returns {boolean} Whether this browser is the one that writes them. */
const keepsJournals = () => Boolean(game.user?.isGM && game.users?.activeGM?.isSelf && hexJournalsOn());

/**
 * @param {JournalEntry} entry
 * @returns {{scene: string, hex: string, open?: boolean}|null} What hex the entry is for, if it's one.
 */
export const hexJournalFlag = (entry) => entry?.flags?.[SYSTEM_ID]?.[HEX_JOURNAL_FLAG] ?? null;

/**
 * @param {string} sceneId
 * @returns {Map<string, JournalEntry>} A Realm's hex entries, by hex key.
 */
function entriesOf(sceneId) {
	const entries = new Map();
	for (const entry of game.journal ?? []) {
		const flag = hexJournalFlag(entry);
		if (flag?.scene === sceneId && flag.hex && !entries.has(flag.hex)) entries.set(flag.hex, entry);
	}
	return entries;
}

/**
 * @param {Scene|null} scene
 * @param {{col: number, row: number}} hex
 * @returns {JournalEntry|null} The hex's entry, if it has one.
 */
export function hexJournalEntry(scene, hex) {
	if (!scene || !hex) return null;
	return entriesOf(scene.id).get(hexKey(hex)) ?? null;
}

/**
 * The Journal folder a Realm's hexes are filed in, made the first time it's wanted.
 * @param {Scene} scene
 * @returns {Promise<Folder|null>}
 */
const hexFolder = (scene) => flaggedFolder("JournalEntry", HEX_JOURNALS_FOLDER_FLAG, scene.id, {
	name: t("hexJournal.folder", { realm: scene.name }),
	color: JOURNAL_FOLDER_COLOR,
	sorting: "m"
});

/**
 * Everything a hex's entry should say.
 * @param {Scene} scene
 * @param {import("../rules/travels.js").TravelsSources} sources The Realm as the players know it.
 * @param {{col: number, row: number}} hex
 * @returns {import("../rules/hex-journal.js").WantedEntry}
 */
function wantedEntry(scene, sources, hex) {
	const view = playerHexView(sources, hex);
	const words = viewWords(view, t);
	const known = knownMarkdown({
		terrain: words.terrain,
		features: words.features,
		sighted: words.sighted,
		visits: visitsText(view.visits),
		told: toldLines(view.told),
		party: view.party ? { text: view.party.text, by: partyNoteBy(view.party) } : null,
		met: barrierMetLines(view.met),
		labels: { told: t("travels.told.heading"), party: t("travels.party.heading"), met: t("hexJournal.met") }
	});

	return {
		key: hexKey(hex),
		hex,
		name: words.title,
		open: view.openable,
		pages: {
			known: { name: t("hexJournal.pages.known"), markdown: known },
			notes: { name: t("hexJournal.pages.notes"), markdown: notesPage(getHexRecord(scene, hex)) }
		}
	};
}

/**
 * The GM's page of a hex's entry: the Referee's Notes, and the Secrets kept beside them.
 * @param {object|null} record The hex's lore record.
 * @returns {string} Markdown.
 */
const notesPage = (record) => noteMarkdown(record?.note, { secret: record?.secret, heading: t("hexLore.secret") });

/** The Realms whose older notes pages this browser has carried into their hexes' notes since it loaded. */
const carried = new WeakSet();

/**
 * Before a Realm's notes pages become copies of the Referee's Notes on its hexes, fold
 * what the GM wrote by hand on each older one into its hex's note, and mark the
 * page a copy. A page still called by an older name takes the new one; one the
 * GM renamed keeps theirs.
 * @param {Scene} scene
 * @param {Map<string, JournalEntry>} existing
 * @returns {Promise<void>}
 */
async function carryOldNotes(scene, existing) {
	const oldNames = new Set(["notesWas", "gmNotesWas", "hereWas"].map((key) => t(`hexJournal.pages.${key}`)));
	const notes = [];
	const marked = [];
	for (const [key, entry] of existing) {
		const hex = parseHexKey(key);
		const page = pageByRole(entry, "notes");
		if (!hex || !page || page.getFlag(SYSTEM_ID, MIRROR_FLAG)) continue;
		const note = noteWithPage(getHexRecord(scene, hex)?.note, pageMarkdown(page));
		if (note !== null) notes.push([hex, note]);
		marked.push(() => page.update({
			...(oldNames.has(page.name) ? { name: t("hexJournal.pages.notes") } : {}),
			[`flags.${SYSTEM_ID}.${MIRROR_FLAG}`]: true
		}));
	}
	// Every note in one write, so the Realm is drawn again once rather than once a hex.
	if (notes.length) await writeHexNotes(scene, notes);
	await Promise.all(marked.map((mark) => mark()));
	// Every page made since carries the mark, so the Realm needn't be looked over again.
	carried.add(scene);
}

/**
 * @param {JournalEntry} entry
 * @returns {import("../rules/hex-journal.js").EntrySnapshot}
 */
const snapshot = (entry) => entrySnapshot(entry, HEX_LAYOUT, Boolean(hexJournalFlag(entry)?.open));

/**
 * Bring a Realm's hex entries up to date: one for each hex something is kept
 * for or the GM named, and any made before, which are never deleted: their notes pages held
 * what GMs wrote by hand. Only what changed is written. The active GM's browser alone.
 * A Realm being drawn by hand is kept up to date too: a finished one goes back into
 * drawing as the GM picks up the paint tool, and a note written then is due its
 * entry. Its strokes alone are not (syncDue).
 * @param {Scene|null} scene
 * @param {object} [options]
 * @param {string[]} [options.also] The keys of hexes the GM asked an entry for, though nothing is kept for them.
 * @param {Set<string>|null} [options.only] The keys of the only hexes that changed, when that's known:
 *   each entry is made from its own hex alone, so the rest are as they were.
 * @returns {Promise<void>}
 */
export async function syncHexJournals(scene, { also = [], only = null } = {}) {
	// Nothing an entry shows changed, as when a hex was only tracked: the whole Realm's record needn't be read.
	if (!keepsJournals() || !isRealmScene(scene) || only?.size === 0) return;
	const sources = travelsSources(scene);
	if (!sources) return;
	const existing = entriesOf(scene.id);
	if (!carried.has(scene)) await carryOldNotes(scene, existing);
	const keys = dueHexKeys({ lore: getHexLore(scene).hexes, shared: sources.shared.hexes, names: sources.names.hexes, existing: existing.keys(), also });
	const hexes = [...keys].filter((key) => !only || only.has(key)).map(parseHexKey).filter(Boolean);
	if (!hexes.length) return;

	const made = [];
	const updates = [];
	const pageWrites = [];
	for (const hex of hexes) {
		const wanted = wantedEntry(scene, sources, hex);
		const document = existing.get(wanted.key);
		const plan = journalPlan(document ? snapshot(document) : null, wanted);
		if (plan.create) {
			made.push({ ...plan.create, pages: withHtml(plan.create.pages), flags: { [SYSTEM_ID]: { [HEX_JOURNAL_FLAG]: { scene: scene.id, hex: wanted.key, open: plan.open } } } });
			continue;
		}
		const update = { ...plan.update, ...(plan.open === null ? {} : { [`flags.${SYSTEM_ID}.${HEX_JOURNAL_FLAG}.open`]: plan.open }) };
		if (Object.keys(update).length) updates.push({ _id: document.id, ...update });
		if (plan.pages.create.length || plan.pages.update.length) pageWrites.push(() => writePlannedPages(document, plan.pages));
	}
	// The entries' own changes go in one write, and different entries' pages side by side.
	const JournalEntry = foundry.utils.getDocumentClass("JournalEntry");
	await Promise.all([
		updates.length ? JournalEntry.updateDocuments(updates) : null,
		...pageWrites.map((write) => write())
	]);
	if (made.length) {
		const folder = await hexFolder(scene);
		await JournalEntry.createDocuments(made.map((data) => ({ ...data, folder: folder?.id ?? null })));
	}
}

/** Syncs, taken one at a time, so a hex's entry is never made twice. */
const queueSync = serialWrites();

/**
 * Bring the Realms' entries up to date, one after another.
 * @param {string[]} ids
 */
function syncRealms(ids) {
	for (const id of ids) {
		const only = dueHexes.get(id) ?? null;
		dueHexes.delete(id);
		queueSync(() => syncHexJournals(game.scenes.get(id), { only })).catch((error) => console.error(`${SYSTEM_ID} | Couldn't bring the Journal entries of a Realm's hexes up to date`, error));
	}
}

/**
 * The hexes each Realm's waiting sync is for, by Scene id: a Set of their keys,
 * or null for every hex, as for a change to the Realm itself.
 * @type {Map<string, Set<string>|null>}
 */
const dueHexes = new Map();

/**
 * Bring a Realm's entries up to date once the writes in hand have landed. A
 * roll writes the Scene, then its Tiles, each with its own hook, and a first
 * arrival writes again a moment later, so the sync waits for them all.
 */
const syncLater = afterBurst(syncRealms, () => realmWritesSettled());

/**
 * @param {string|undefined} sceneId
 * @param {string[]|null} [keys] The hexes that changed, or null for any of them.
 */
function syncSoon(sceneId, keys = null) {
	if (!sceneId || !keepsJournals()) return;
	const due = dueHexes.has(sceneId) ? dueHexes.get(sceneId) : new Set();
	if (!keys || !due) dueHexes.set(sceneId, null);
	else dueHexes.set(sceneId, new Set([...due, ...keys]));
	syncLater(sceneId);
}

/**
 * @param {object} changes An updateScene's.
 * @returns {string[]|null} The hexes whose entries a write of what's kept for them changed, or null
 *   when the Realm itself changed, or a flag was written some way that doesn't say.
 */
function changedHexes(changes) {
	const { realm, hexFlags: written } = realmSceneChanges(changes);
	if (realm) return null;
	const keys = [];
	for (const flag of hexFlags()) {
		if (!written.has(flag)) continue;
		const changed = changedHexKeys(changes, flag);
		if (!changed) return null;
		keys.push(...changed);
	}
	return keys;
}

/** Every Realm's entries, as the world loads or the setting is turned on. */
export function syncEveryRealm() {
	for (const scene of game.scenes ?? []) if (isRealmScene(scene)) syncSoon(scene.id);
}

/**
 * Open a hex's entry, making it first if it's due one and hasn't got it yet.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @returns {Promise<JournalEntry|null>}
 */
export const openHexJournal = (scene, hex) => openKeptJournal({
	find: () => hexJournalEntry(scene, hex),
	on: hexJournalsOn,
	keeps: keepsJournals,
	// A hex with nothing kept gets its entry when the GM asks for it.
	make: () => queueSync(() => syncHexJournals(scene, { also: [hexKey(hex)] })),
	none: "hexJournal.none"
});

/**
 * Delete the hex entries, and their folders, of Realms that are going.
 * @param {string[]} sceneIds
 * @returns {Promise<number>} How many entries went.
 */
export async function deleteHexJournals(sceneIds) {
	const ids = new Set(sceneIds);
	const entries = (game.journal ?? []).filter((entry) => ids.has(hexJournalFlag(entry)?.scene)).map((entry) => entry.id);
	if (entries.length) await foundry.utils.getDocumentClass("JournalEntry").deleteDocuments(entries);
	const folders = game.folders.filter((folder) => folder.type === "JournalEntry" && ids.has(folder.getFlag(SYSTEM_ID, HEX_JOURNALS_FOLDER_FLAG))).map((folder) => folder.id);
	if (folders.length) await foundry.utils.getDocumentClass("Folder").deleteDocuments(folders);
	return entries.length;
}

/** The Scene's flags that hold what's kept for its hexes and their entries show, as against the Realm's own. */
const hexFlags = () => [...hexStoreFlags()].filter(([, { journal }]) => journal).map(([flag]) => flag);

/**
 * Whether a change to a Scene is due its hexes' entries brought up to date.
 * A Realm being drawn by hand writes itself, its Tiles and its Drawings with
 * every stroke: only a change to what's kept for a hex, such as a note written,
 * is due one then, and the rest waits for the drawing to be done.
 * @param {Scene|null} scene
 * @param {object|null} [changes] An updateScene's changes, or none for a Tile's or Drawing's.
 * @returns {boolean}
 */
export function syncDue(scene, changes = null) {
	// Brought up to date once the expansion is written, when every hex's entry has moved with it.
	if (expansionUnderWay(scene)) return false;
	const flags = changes?.flags?.[SYSTEM_ID];
	if (changes && !flags) return false;
	if (!isDrawingRealm(scene)) return true;
	const { hexFlags: written } = realmSceneChanges(changes);
	return hexFlags().some((key) => written.has(key));
}

/** Register the setting, and follow every Realm's changes. Called during init. */
export function registerHexJournals() {
	game.settings.register(SYSTEM_ID, HEX_JOURNALS_SETTING, {
		name: "bastionland.hexJournal.setting.name",
		hint: "bastionland.hexJournal.setting.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: true,
		onChange: (on) => on && syncEveryRealm()
	});

	// What's kept for a hex, its visits, what was told and the Company's note are all the Scene's flags.
	Hooks.on("updateScene", (scene, changes) => {
		if (syncDue(scene, changes)) syncSoon(scene.id, changedHexes(changes));
	});
	// A Realm is read from its Tiles and Drawings, so a Holding renamed or a Myth found changes its hex's entry.
	const onDocument = (document) => {
		if (syncDue(document.parent)) syncSoon(document.parent?.id);
	};
	for (const name of ["createTile", "updateTile", "deleteTile", "createDrawing", "updateDrawing", "deleteDrawing"]) {
		Hooks.on(name, onDocument);
	}
}
