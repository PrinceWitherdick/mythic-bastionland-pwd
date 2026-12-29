/**
 * The campaign's Timeline, as plain data. Borrowed from the Stonetop
 * system's timeline: each thread of the tale (the Company, a Knight, a
 * Domain, a Realm) is one journal page holding dated entries, keyed by id.
 * An entry is dated by the Season it falls in (seasonKey, "2-harvest"), or
 * by nothing at all for what came before the tale; within a Season the table
 * says which came first. Pure, so it can be tested without Foundry; the
 * store writes it (actions/timeline-store.js).
 *
 * Every change below returns `{entries, ...}` with a null for "nothing
 * moved", so a caller can skip a write that would redraw every open sheet to
 * no effect.
 */
import { hexKey } from "./realm-geometry.js";
import { SEASON_TURNS } from "./season-log.js";
import { SEASONS, parseSeasonKey, seasonKey } from "./time.js";

/** The journal page type each thread is kept on. */
export const TIMELINE_PAGE_TYPE = "timeline";

/** The flag that marks the Timeline's Journal entry, found by it whatever it's renamed to. */
export const TIMELINE_JOURNAL_FLAG = "timelineJournal";

/** Each kind of thread, in the order the full Timeline lays them out. */
export const TRACK_KINDS = Object.freeze(["company", "knight", "domain", "realm"]);

/**
 * Where the Referee has the Timeline, as Stonetop's switch has it: everywhere;
 * everywhere but the Knight, Squire and Domain sheets (the Referee Toolkit's
 * page, the window, the macro and the journal stay); or off.
 */
export const TIMELINE_REACH = Object.freeze(["all", "noSheets", "off"]);

/**
 * @param {unknown} value A stored `showTimeline`. Before 2026-11-05 it was a
 *   Boolean, which a String setting hands back as "true" or "false".
 * @returns {string} One of TIMELINE_REACH: the old off reads as "off", anything else unknown as "all".
 */
export function timelineReachOf(value) {
	const text = String(value);
	if (TIMELINE_REACH.includes(text)) return text;
	return text === "false" ? "off" : "all";
}

/** The Company's own thread. A Knight's or Domain's is its actor's id, a Realm's realmTrackId. */
export const COMPANY_TRACK = "company";

/** Where entries with no Season are gathered: what came before the tale. */
const UNDATED = "";

/**
 * The Filter menu's lines, each the sources it shows or hides, in the menu's
 * order. `hand` was typed by someone, every other is a milestone the game
 * wrote as it happened. An entry from a source missing here is read as typed,
 * so a new kind must be added here first.
 */
export const KIND_GROUPS = Object.freeze({
	hand: Object.freeze(["hand"]),
	time: Object.freeze(["season", "age", "distant", "session", "aged", "thread"]),
	myth: Object.freeze(["myth", "omen"]),
	glory: Object.freeze(["rank", "duel", "award"]),
	wounds: Object.freeze(["scar", "death", "mortal", "ward", "settled", "revenge"]),
	lineage: Object.freeze(["knighted", "succeeded", "tookUp", "joined", "squire", "heir"]),
	dominion: Object.freeze(["founded", "crisis", "seized", "passed", "rules", "granted", "resolved", "drama", "task", "design", "court", "circle", "warband"]),
	travels: Object.freeze(["visit", "note", "found"])
});

/** What wrote each entry, every KIND_GROUPS line's sources in turn. */
export const TIMELINE_SOURCES = Object.freeze(Object.values(KIND_GROUPS).flat());

const GROUP_OF = new Map(Object.entries(KIND_GROUPS).flatMap(([group, sources]) => sources.map((source) => [source, group])));

/**
 * @param {string} source One of TIMELINE_SOURCES.
 * @returns {string} The KIND_GROUPS line it's filtered under.
 */
export const sourceGroup = (source) => GROUP_OF.get(source) ?? "hand";

const REALM_PREFIX = "realm:";

/**
 * @param {string} sceneId
 * @returns {string} The Realm's thread.
 */
export const realmTrackId = (sceneId) => `${REALM_PREFIX}${String(sceneId ?? "").trim()}`;

/**
 * @param {string} trackId A Realm's thread.
 * @returns {string} Its Scene's id.
 */
export const realmSceneId = (trackId) => String(trackId ?? "").slice(REALM_PREFIX.length);

/**
 * @param {"visit"|"note"} kind
 * @param {string} sceneId
 * @param {string} key The hex's key, or "gone" for one a Realm no longer has.
 * @returns {string} The key of a Timeline row recording something of one hex of a Realm.
 */
const hexRowKey = (kind, sceneId, key) => `${kind}:${sceneId}:${key}`;

/** The keys hexRowKey writes for a hex still on the map. */
const HEX_ROW_KEY = /^(visit|note):([^:]+):(\d+,\d+)$/;

/**
 * @param {string} key A Timeline row's key.
 * @returns {{kind: "visit"|"note", sceneId: string, hex: string}|null} The hex of a Realm it records, if any.
 */
export function readHexRowKey(key) {
	const match = HEX_ROW_KEY.exec(String(key ?? ""));
	return match ? { kind: /** @type {"visit"|"note"} */ (match[1]), sceneId: match[2], hex: match[3] } : null;
}

/**
 * A hex row's key once its hex has moved, as a Realm's growth moves it.
 * @param {{kind: "visit"|"note", sceneId: string}} row From readHexRowKey.
 * @param {string|null} hex The hex's key now; null for one that's gone, so the row neither lands on
 *   another hex nor is lost.
 * @returns {string}
 */
export const movedHexRowKey = ({ kind, sceneId }, hex) => hexRowKey(kind, sceneId, hex ?? "gone");

/**
 * What each milestone is, so the same thing recorded twice finds the row it
 * already wrote (upsertByKey). Kept here so each is spelled once. One that is
 * a row of its own each time it happens (a Crisis Roll, a wound, a seat in a
 * Circle) is keyed by its Season and moment, by eachTime in timeline-events.js.
 */
export const timelineKeys = Object.freeze({
	turn: (ended) => `turn:${ended}`,
	myth: (completedId) => `myth:${completedId}`,
	session: (played, at) => `session:${played}:${at}`,
	rank: (rank) => `rank:${rank}`,
	scar: (itemId) => `scar:${itemId}`,
	death: (actorId = "") => (actorId ? `death:${actorId}` : "death"),
	knighted: () => "knighted",
	succeeded: () => "succeeded",
	tookUp: (fallenId) => `tookUp:${fallenId}`,
	founded: (domainId = "") => (domainId ? `founded:${domainId}` : "founded"),
	domain: (domainId) => `domain:${domainId}`,
	// A Holding granted again, in another Season or to another Knight, is a row of its own.
	holding: (sceneId, holdingId, season, knightId) => `holding:${sceneId}:${holdingId}:${season}:${knightId}`,
	visit: (sceneId, hex) => hexRowKey("visit", sceneId, hexKey(hex)),
	note: (sceneId, hex) => hexRowKey("note", sceneId, hexKey(hex)),
	duel: (messageId) => `duel:${messageId}`,
	// A thread settled.
	thread: (threadId) => `thread:${threadId}`,
	// A Scar settles once, by revenge or otherwise.
	settled: (itemId) => `settled:${itemId}`,
	joined: (knightId = "") => (knightId ? `joined:${knightId}` : "joined"),
	squire: (squireId) => `squire:${squireId}`,
	serves: (knightId) => `serves:${knightId}`,
	aged: (age) => `aged:${age}`,
	// The Myth's id is completedMythId's, so the Myth that replaces it counts its Omens afresh.
	omen: (mythId, omen) => `omen:${mythId}:${omen}`,
	// An Omen of a Holding's Thread (rules/holding-threads.js), by the Holding's id.
	threadOmen: (sceneId, holdingId, omen) => `threadOmen:${sceneId}:${holdingId}:${omen}`,
	task: (taskId) => `task:${taskId}`,
	design: (designId) => `design:${designId}`,
	court: (memberId) => `court:${memberId}`,
	courtLeft: (memberId) => `courtLeft:${memberId}`,
	warband: (actorId) => `warband:${actorId}`,
	warbandGone: (actorId) => `warbandGone:${actorId}`
});

/**
 * @param {unknown} raw
 * @returns {string} A Season's key as seasonKey writes it, or UNDATED for anything else.
 */
export function entrySeason(raw) {
	const parsed = parseSeasonKey(raw);
	return parsed ? seasonKey(parsed) : UNDATED;
}

const slot = (value) => {
	const n = Math.trunc(Number(value));
	return Number.isFinite(n) && n > 0 ? n : 0;
};

const text = (value) => String(value ?? "").trim();

/**
 * A document's UUID, or "" for anything else: it is written into a link's
 * brackets, so a bracket, a space or markup in it would break out of them.
 * @param {unknown} value
 * @returns {string}
 */
export const documentUuid = (value) => {
	const uuid = text(value);
	return /^[\w.-]+$/.test(uuid) ? uuid : "";
};

/**
 * @typedef {object} TimelineEntry
 * @property {string} id        Never holding a dot, since it is a key in the page's data.
 * @property {string} season    The Season it falls in, or UNDATED.
 * @property {number} order     Where it stands among the others of its Season.
 * @property {string} title
 * @property {string} place
 * @property {string} placeUuid The document the place is, when one was dropped on it; "" for a name typed.
 * @property {string} body      Plain lines; links written @UUID[...] still work.
 * @property {string} tag       On a typed entry, a kind it reads as (a KIND_GROUPS line) or a custom tag's id; "" for none.
 * @property {string} source    One of TIMELINE_SOURCES.
 * @property {string} key       What a milestone is (timelineKeys); "" on a typed entry.
 * @property {number} createdAt In milliseconds; the last word on order.
 * @property {string} authorId  The user who wrote it.
 */

/**
 * One stored entry, made whole. A page can be edited by hand or reached
 * before its model is, so nothing is trusted.
 * @param {object} raw
 * @param {number} [index]
 * @returns {TimelineEntry}
 */
export function normalizeEntry(raw, index = 0) {
	return {
		id: String(raw?.id ?? "").replace(/\./g, "").trim() || `entry-${index}`,
		season: entrySeason(raw?.season),
		order: slot(raw?.order),
		title: text(raw?.title),
		place: text(raw?.place),
		placeUuid: documentUuid(raw?.placeUuid),
		body: String(raw?.body ?? "").trim(),
		tag: text(raw?.tag),
		source: TIMELINE_SOURCES.includes(raw?.source) ? raw.source : "hand",
		key: text(raw?.key),
		createdAt: Number(raw?.createdAt) || 0,
		authorId: text(raw?.authorId)
	};
}

const sameEntry = (a, b) => Object.keys(a).every((field) => a[field] === b[field]);

/**
 * A row stored with no id is what a field's write leaves behind when it lands
 * after someone else deleted the row: the row was deleted, so it stays gone.
 * @param {unknown} entry
 * @returns {boolean}
 */
export const isLeftover = (entry) => !text(/** @type {any} */ (entry)?.id);

/**
 * @param {unknown} raw A page's entries, kept by id.
 * @returns {TimelineEntry[]} Each one made whole, leftovers dropped.
 */
export function readEntries(raw) {
	if (Array.isArray(raw)) return raw.map(normalizeEntry);
	if (!raw || typeof raw !== "object") return [];
	return Object.entries(raw)
		.filter(([, entry]) => !isLeftover(entry))
		.map(([id, entry], index) => normalizeEntry({ ...entry, id: entry?.id || id }, index));
}

/**
 * What turns one list of entries into another, entry by entry, so a write
 * touches only what changed and two people writing one thread at once each
 * keep their own work.
 * @param {unknown} stored
 * @param {unknown} next
 * @returns {{added: Record<string, TimelineEntry>, changed: Record<string, Partial<TimelineEntry>>, removed: string[]}|null} Null when they're the same.
 */
export function entriesDiff(stored, next) {
	const was = new Map(readEntries(stored).map((entry) => [entry.id, entry]));
	const added = {};
	const changed = {};
	for (const entry of readEntries(next)) {
		const old = was.get(entry.id);
		was.delete(entry.id);
		if (!old) {
			added[entry.id] = entry;
			continue;
		}
		const fields = Object.keys(entry).filter((field) => old[field] !== entry[field]);
		if (fields.length) changed[entry.id] = Object.fromEntries(fields.map((field) => [field, entry[field]]));
	}
	const removed = [...was.keys()];
	if (!Object.keys(added).length && !Object.keys(changed).length && !removed.length) return null;
	return { added, changed, removed };
}

/**
 * Where a Season stands in the tale: by Age, then the year, then the Season.
 * What came before the tale stands ahead of everything.
 * @param {string} season A seasonKey, or UNDATED.
 * @returns {number}
 */
export function periodRank(season) {
	const parsed = parseSeasonKey(season);
	if (!parsed) return -Infinity;
	return (parsed.age * 10000 + parsed.year) * SEASONS.length + SEASONS.indexOf(parsed.season);
}

/** @returns {boolean} Whether it's a Season's turn, which is written into its Season's heading rather than as a card. */
export const isSeasonTurn = (entry) => SEASON_TURNS.includes(entry?.source);

const closing = (entry) => (isSeasonTurn(entry) ? 1 : 0);

const withinPeriod = (a, b) => closing(a) - closing(b) || a.order - b.order || a.createdAt - b.createdAt || a.id.localeCompare(b.id);

/**
 * @param {TimelineEntry[]} entries Already read.
 * @returns {TimelineEntry[]} As sortEntries orders them.
 */
export function inOrder(entries) {
	const rank = new Map(entries.map((entry) => [entry, periodRank(entry.season)]));
	return [...entries].sort((a, b) => rank.get(a) - rank.get(b) || withinPeriod(a, b));
}

/**
 * @param {unknown} entries
 * @returns {TimelineEntry[]} The oldest Season first, and within each in the table's order, the Season's turn last.
 */
export const sortEntries = (entries) => inOrder(readEntries(entries));

/**
 * The Seasons a thread has anything in, oldest first. A Season with nothing
 * in it isn't filled in.
 * @param {unknown} entries
 * @returns {{season: string, entries: TimelineEntry[]}[]}
 */
export function groupByPeriod(entries) {
	const periods = new Map();
	for (const entry of sortEntries(entries)) {
		if (!periods.has(entry.season)) periods.set(entry.season, { season: entry.season, entries: [] });
		periods.get(entry.season).entries.push(entry);
	}
	return [...periods.values()];
}

const periodMembers = (entries, season) => inOrder(entries.filter((entry) => entry.season === season));

/** Number one Season's entries 0, 1, 2… again, leaving the rest as they were. */
function renumber(entries, season) {
	let next = 0;
	const order = new Map(periodMembers(entries, season).map((entry) => [entry.id, next++]));
	return entries.map((entry) => (order.has(entry.id) ? { ...entry, order: order.get(entry.id) } : entry));
}

/**
 * Add an entry at the end of its Season.
 * @param {unknown} list
 * @param {Partial<TimelineEntry>} entry
 * @param {() => string} [makeId] Foundry's randomID, passed in so this stays pure.
 * @returns {{entries: TimelineEntry[], added: TimelineEntry|null}}
 */
export function addEntry(list, entry, makeId = () => "") {
	const entries = readEntries(list);
	const taken = new Set(entries.map((e) => e.id));
	let index = entries.length;
	while (taken.has(`entry-${index}`)) index++;
	const next = normalizeEntry({ ...entry, id: entry?.id || makeId() }, index);
	if (taken.has(next.id)) return { entries, added: null };
	const last = periodMembers(entries, next.season).at(-1);
	const placed = { ...next, order: last ? last.order + 1 : 0 };
	return { entries: renumber([...entries, placed], next.season), added: placed };
}

/**
 * @param {unknown} list
 * @param {string} id
 * @returns {{entries: TimelineEntry[], removed: TimelineEntry|null}}
 */
export function removeEntry(list, id) {
	const entries = readEntries(list);
	const at = entries.findIndex((e) => e.id === id);
	if (at < 0) return { entries, removed: null };
	const removed = entries[at];
	return { entries: renumber(entries.filter((_, i) => i !== at), removed.season), removed };
}

/**
 * Every row a milestone wrote, taken out: a Myth unresolved takes its rows with it.
 * @param {unknown} list
 * @param {string} key
 * @param {string|null} [source] Only a row from this source, where one is given.
 * @returns {{entries: TimelineEntry[], removed: TimelineEntry[]|null}}
 */
export function removeByKey(list, key, source = null) {
	const entries = readEntries(list);
	const wanted = text(key);
	const removed = wanted ? entries.filter((e) => e.key === wanted && (!source || e.source === source)) : [];
	if (!removed.length) return { entries, removed: null };
	const rest = entries.filter((e) => !removed.includes(e));
	return { entries: [...new Set(removed.map((e) => e.season))].reduce(renumber, rest), removed };
}

/**
 * Change an entry's fields. One moved to another Season goes to the end of it.
 * @param {unknown} list
 * @param {string} id
 * @param {Partial<TimelineEntry>} changes
 * @returns {{entries: TimelineEntry[], changed: TimelineEntry|null}} Null when nothing changed.
 */
export function patchEntry(list, id, changes) {
	const entries = readEntries(list);
	const at = entries.findIndex((e) => e.id === id);
	if (at < 0) return { entries, changed: null };
	const before = entries[at];
	const merged = normalizeEntry({ ...before, ...changes, id: before.id }, at);
	if (sameEntry(merged, before)) return { entries, changed: null };
	if (merged.season === before.season) {
		const patched = entries.map((e, i) => (i === at ? { ...merged, order: before.order } : e));
		return { entries: renumber(patched, merged.season), changed: merged };
	}
	const last = periodMembers(entries.filter((_, i) => i !== at), merged.season).at(-1);
	const moved = { ...merged, order: last ? last.order + 1 : 0 };
	const patched = entries.map((e, i) => (i === at ? moved : e));
	return { entries: renumber(renumber(patched, before.season), merged.season), changed: moved };
}

/**
 * Move an entry one place earlier (-1) or later (+1) within its Season.
 * Moving it to another Season is a change of date (patchEntry).
 * @param {unknown} list
 * @param {string} id
 * @param {number} delta
 * @returns {{entries: TimelineEntry[], moved: TimelineEntry|null}} Null at either end.
 */
export function moveEntry(list, id, delta) {
	const entries = readEntries(list);
	const target = entries.find((e) => e.id === id);
	if (!target) return { entries, moved: null };
	const members = periodMembers(entries, target.season);
	const at = members.findIndex((e) => e.id === id);
	const to = at + (Number(delta) < 0 ? -1 : 1);
	if (to < 0 || to >= members.length || closing(members[to]) !== closing(target)) return { entries, moved: null };
	const swap = new Map([[members[at].id, members[to].order], [members[to].id, members[at].order]]);
	const next = entries.map((e) => (swap.has(e.id) ? { ...e, order: swap.get(e.id) } : e));
	return { entries: renumber(next, target.season), moved: target };
}

/**
 * Whether an entry can move earlier or later within its Season.
 * @param {TimelineEntry[]} members One Season's entries, in order.
 * @param {number} at
 * @returns {{earlier: boolean, later: boolean}}
 */
export function canMove(members, at) {
	const here = members[at];
	const fits = (other) => Boolean(other) && closing(other) === closing(here);
	return { earlier: fits(members[at - 1]), later: fits(members[at + 1]) };
}

/**
 * Write a milestone once: added if no row has its key, otherwise only the
 * fields in `refresh` change, so a row someone re-dated or retitled stays so.
 * @param {unknown} list
 * @param {Partial<TimelineEntry>} entry
 * @param {{refresh?: string[], makeId?: () => string}} [options]
 * @returns {{entries: TimelineEntry[], added: TimelineEntry|null, changed: TimelineEntry|null}}
 */
export function upsertByKey(list, entry, { refresh = [], makeId = () => "" } = {}) {
	const key = text(entry?.key);
	const entries = readEntries(list);
	const found = key ? entries.find((e) => e.key === key) : null;
	if (!found) {
		const { entries: next, added } = addEntry(entries, entry, makeId);
		return { entries: next, added, changed: null };
	}
	const changes = Object.fromEntries(refresh.filter((field) => field in (entry ?? {})).map((field) => [field, entry[field]]));
	if (!Object.keys(changes).length) return { entries, added: null, changed: null };
	const { entries: next, changed } = patchEntry(entries, found.id, changes);
	return { entries: next, added: null, changed };
}

/**
 * @typedef {object} TrackWrite What a write to a thread is, in words: the same
 *   whether this browser writes it or the active Referee's is asked to.
 * @property {(string|{key: string, source: string})[]} [forget] The keys of rows taken off, first; with a source, only a row from it.
 * @property {{entry: object, refresh?: string[]}[]} [rows] Rows written once each by their key, as upsertByKey writes them; a row with no key is added.
 * @property {TrackEdit[]} [edits] Changes to rows by id, as the Timeline's own buttons make them. Never asked of the Referee.
 * @property {(key: string) => string} [rekey] What each row's key becomes, as when two Myths trade numbers.
 *   Never asked of the Referee.
 */

/**
 * @typedef {{op: "patch", id: string, changes: Partial<TimelineEntry>}
 *   | {op: "move", id: string, delta: number}
 *   | {op: "remove", id: string}} TrackEdit
 */

/** @type {Record<string, (entries: TimelineEntry[], edit: any) => {entries: TimelineEntry[]}>} */
const EDITS = {
	patch: (entries, { id, changes }) => patchEntry(entries, id, changes ?? {}),
	move: (entries, { id, delta }) => moveEntry(entries, id, delta),
	remove: (entries, { id }) => removeEntry(entries, id)
};

/**
 * What becomes of the keys of the rows a Myth wrote, resolved (timelineKeys.myth)
 * or an Omen of its met (timelineKeys.omen), as its id changes. Every other
 * row's key is left as it is.
 * @param {(id: string) => string} swap What a Myth's id becomes, going by how it begins (mythIdSwap).
 * @returns {(key: string) => string}
 */
export const mythRowRekey = (swap) => (key) => key.replace(/^(myth|omen):(.+)$/s, (_key, kind, id) => `${kind}:${swap(id)}`);

/**
 * @param {unknown} list
 * @param {(key: string) => string} rekey What each row's key becomes. A row with none is left without.
 * @returns {{entries: TimelineEntry[]}}
 */
export function rekeyEntries(list, rekey) {
	return { entries: readEntries(list).map((entry) => (entry.key ? { ...entry, key: rekey(entry.key) } : entry)) };
}

/**
 * A write's rows, keys and edits, run over a thread's entries in that order:
 * rekey, forget, then rows, then edits.
 * @param {unknown} list
 * @param {TrackWrite|null|undefined} write
 * @param {() => string} [makeId] Foundry's randomID, passed in so this stays pure.
 * @returns {{entries: TimelineEntry[]}}
 */
export function applyTrackWrite(list, { forget = [], rows = [], edits = [], rekey = null } = {}, makeId = () => "") {
	let entries = rekey ? rekeyEntries(list, rekey).entries : readEntries(list);
	for (const each of forget) entries = (typeof each === "string" ? removeByKey(entries, each) : removeByKey(entries, each?.key, each?.source)).entries;
	for (const { entry, refresh = [] } of rows) entries = upsertByKey(entries, entry, { refresh, makeId }).entries;
	for (const edit of edits) entries = EDITS[edit?.op]?.(entries, edit).entries ?? entries;
	return { entries };
}
