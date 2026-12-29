/**
 * Holding Threads at the table (rules/holding-threads.js): the world setting
 * that brings them in, each Holding's Thread kept on its Realm's Scene, the
 * window the Referee writes one in, and the Thread Roll and Progress Roll.
 * Off by default, as they aren't the book's: they follow a post on the blog
 * of Chris McDowall, who made Mythic Bastionland.
 */
import { inputDialog } from "../apps/ui.js";
import { postCard, t } from "../chat/cards.js";
import { hexTarget } from "../chat/hex-target.js";
import { blogRuleOn, registerBlogRule } from "../blog-setting.js";
import { deletionEntry, replacementEntry } from "../compat.js";
import {
	HOLDING_THREADS_VERSION, MAX_THREAD_NAME, MAX_THREAD_OMEN, THREAD_OMENS, comingOmens, normaliseHoldingThreads,
	omensLeft, progressDue, readProgressRoll, readThreadRoll, rehomedThreads, steppedThread, strandedThreads, threadHexKey, threadOf, withThread
} from "../rules/holding-threads.js";
import { serialWrites } from "../rules/queue.js";
import { featureAt } from "../rules/realm.js";
import { hexKey } from "../rules/realm-geometry.js";
import { sameDay, samePhase } from "../rules/time.js";
import { SYSTEM_ID } from "../system-id.js";
import { getCalendar } from "./calendar.js";
import { hexLabel } from "./hex-names.js";
import { getRealm, isRealmScene } from "./realm.js";
import { timelineThreadOmens } from "./timeline-events.js";

/** The world setting that brings Holding Threads in. */
export const HOLDING_THREADS_SETTING = "holdingThreads";

/** The Scene flag holding a Realm's Threads, by Holding. */
export const HOLDING_THREADS_FLAG = "holdingThreads";

/** @returns {boolean} Whether Holding Threads are in use. */
export const holdingThreadsOn = () => blogRuleOn(HOLDING_THREADS_SETTING);

/** The windows that show a Holding's Thread, drawn again when the setting changes. */
const THREAD_WINDOWS = Object.freeze(["bastionland-travels-window", "bastionland-gm-toolkit"]);

/** Register the setting. Called during init. */
export const registerHoldingThreads = () => registerBlogRule(HOLDING_THREADS_SETTING, "holdingThreads.setting", { windows: THREAD_WINDOWS });

/**
 * @param {Scene|null} scene
 * @returns {import("../rules/holding-threads.js").HoldingThreads} As kept on the Scene: empty for one that isn't a Realm.
 */
const keptThreads = (scene) => normaliseHoldingThreads(isRealmScene(scene) ? scene.getFlag(SYSTEM_ID, HOLDING_THREADS_FLAG) : null);

/**
 * A Realm's Threads, by the Holdings that stand in it now: one placed again
 * where a Holding with a Thread was taken off the map takes that Thread up.
 * @param {Scene|null} scene
 * @returns {import("../rules/holding-threads.js").HoldingThreads} Empty for a Scene that isn't a Realm.
 */
export function getHoldingThreads(scene) {
	const kept = keptThreads(scene);
	return isRealmScene(scene) ? rehomedThreads(kept, getRealm(scene)?.realm.holdings ?? []) : kept;
}

/**
 * The Holding in a hex, where it's on the map as a Tile and so has an id to keep a Thread under.
 * @param {Scene|null} scene
 * @param {{col: number, row: number}|null} hex
 * @returns {{id: string, hex: object, seat?: boolean}|null}
 */
export function holdingAt(scene, hex) {
	const realm = hex ? getRealm(scene)?.realm : null;
	const holding = realm ? featureAt(realm, hex).holding : null;
	return holding?.id ? holding : null;
}

/**
 * A Holding's Thread and the Seat of Power's, as a Thread Roll reads them.
 * @param {Scene} scene
 * @param {{id: string, seat?: boolean}} holding
 * @returns {{here: object|null, seat: object|null, atSeat: boolean, seatHolding: object|null}}
 */
function threadsFor(scene, holding) {
	const threads = getHoldingThreads(scene);
	const seatHolding = getRealm(scene)?.realm.holdings.find((each) => each.seat && each.id) ?? null;
	return { here: threadOf(threads, holding.id), seat: threadOf(threads, seatHolding?.id), atSeat: Boolean(holding.seat), seatHolding };
}

/** Thread writes, taken one at a time. */
const queueThreadWrite = serialWrites();

/** @returns {string} An update path into the flag. */
const flagPath = (...parts) => `flags.${SYSTEM_ID}.${HOLDING_THREADS_FLAG}.${parts.join(".")}`;

/**
 * Change the Threads of some of a Realm's Holdings in one write, each record
 * written over whole. GMs only.
 * @param {Scene} scene
 * @param {(threads: import("../rules/holding-threads.js").HoldingThreads) => Record<string, unknown>} change
 *   Each Holding's Thread as it should stand, by the Holding's id, worked out from the Threads as the write before left them.
 * @returns {Promise<boolean>} Whether anything was written.
 */
function editHoldingThreads(scene, change) {
	if (!game.user.isGM || !isRealmScene(scene)) return Promise.resolve(false);
	return queueThreadWrite(async () => {
		const before = getHoldingThreads(scene);
		let after = before;
		const written = [];
		for (const [id, thread] of Object.entries(change(before) ?? {})) {
			const next = withThread(after, id, thread);
			if (next !== after) written.push(id);
			after = next;
		}
		if (!written.length) return false;
		const holdings = getRealm(scene)?.realm.holdings ?? [];
		const stranded = strandedThreads(keptThreads(scene), holdings);
		const entries = written.flatMap((id) => {
			const kept = threadOf(after, id);
			const hex = threadHexKey(holdings.find((holding) => holding.id === id)?.hex);
			return [
				// Kept with where its Holding stands, so the Holding placed there again finds it.
				kept ? replacementEntry(flagPath("holdings", id), hex ? { ...kept, hex } : kept) : deletionEntry(flagPath("holdings", id)),
				// It's this Holding's now, so what a Holding gone from this hex left behind goes.
				...(stranded.get(hex) ?? []).map((gone) => deletionEntry(flagPath("holdings", gone)))
			];
		});
		await scene.update(Object.fromEntries([[flagPath("version"), HOLDING_THREADS_VERSION], ...entries]));
		// Each Omen come to pass, or taken back, is a row on the Timeline. Never what stops the write.
		for (const id of written) {
			const holding = holdings.find((each) => each.id === id);
			const from = threadOf(before, id)?.met ?? 0;
			const to = threadOf(after, id)?.met ?? 0;
			if (!holding || from === to) continue;
			try {
				await timelineThreadOmens(scene, holding, { from, to, count: threadOf(after, id)?.omens.length ?? to });
			} catch (error) {
				console.error(`${SYSTEM_ID} | Couldn't write a Thread's Omen on the Timeline`, error);
			}
		}
		return true;
	});
}

/**
 * Write the Thread of the Holding in a hex, or change it: its name and its
 * Omens, each kept as written. Left with neither, the Holding has no Thread. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @returns {Promise<boolean>} Whether anything changed.
 */
export async function writeHoldingThread(scene, hex) {
	const holding = holdingAt(scene, hex);
	if (!game.user.isGM || !holding) return false;
	const kept = threadOf(getHoldingThreads(scene), holding.id);
	const data = await inputDialog({
		title: t("holdingThreads.write.title", { hex: hexLabel(holding.hex, scene) }),
		icon: "fa-solid fa-scroll",
		template: "holding-thread",
		context: {
			name: kept?.name ?? "",
			nameMax: MAX_THREAD_NAME,
			omenMax: MAX_THREAD_OMEN,
			omens: Array.from({ length: THREAD_OMENS }, (_omen, index) => ({ number: index + 1, text: kept?.omens[index] ?? "" }))
		},
		ok: { label: t("holdingThreads.write.keep"), icon: "fa-solid fa-check" },
		position: { width: 520 }
	});
	if (!data) return false;
	const omens = Array.from({ length: THREAD_OMENS }, (_omen, index) => data[`omen-${index + 1}`]);
	// Onto the Thread as it stands now: Omens may have come to pass while the window was open.
	return editHoldingThreads(scene, (threads) => {
		const now = threadOf(threads, holding.id);
		// A blank is left out and the Omens after it move up, so one that had come to pass is counted out too.
		const met = omens.slice(0, now?.met ?? 0).filter((omen) => String(omen ?? "").trim()).length;
		return { [holding.id]: { ...now, name: data.name, omens, met } };
	});
}

/**
 * Write a Holding's Thread outright, with no window, as something that sets a
 * world up does. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}|null|undefined} hex
 * @param {{name?: string, omens?: string[], met?: number}} thread As normaliseThread takes it.
 * @returns {Promise<boolean>} Whether anything changed: never where no Holding stands there as a Tile.
 */
export function setHoldingThread(scene, hex, thread) {
	const holding = holdingAt(scene, hex);
	if (!holding) return Promise.resolve(false);
	return editHoldingThreads(scene, (threads) => ({ [holding.id]: { ...threadOf(threads, holding.id), ...thread } }));
}

/**
 * One more of a Holding's Omens come to pass, or one taken back, by hand. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {number} step
 * @returns {Promise<boolean>}
 */
export function stepHoldingThread(scene, hex, step) {
	const holding = holdingAt(scene, hex);
	if (!holding) return Promise.resolve(false);
	return editHoldingThreads(scene, (threads) => {
		const thread = threadOf(threads, holding.id);
		return thread ? { [holding.id]: steppedThread(thread, step) } : {};
	});
}

/**
 * @param {{number: number, text: string}[]} omens
 * @returns {string} The Omens as a card tells them, each by its number.
 */
const omensSaid = (omens) => omens.map(({ number, text }) => t("holdingThreads.card.omen", { number, text })).join(" ");

/**
 * Post a roll's card to the Referees, who tell the table what it brings.
 * @param {string} key "roll" or "progress".
 * @param {Roll} roll
 * @param {{target: ReturnType<typeof hexTarget>, result: string, thread?: string|null}} said `target` the Holding's hex;
 *   `thread` the name of the Thread that moved on, where one did.
 * @returns {Promise<ChatMessage>}
 */
const postThreadCard = (key, roll, { target, result, thread = null }) => postCard(null, "referee-roll", {
	name: t(`holdingThreads.${key}.name`),
	page: null,
	target,
	d6: roll.total,
	lead: thread,
	hint: t(`holdingThreads.${key}.at`),
	result
}, { rolls: [roll], mode: "gm" });

/**
 * Make the Thread Roll in a Holding, as a Morning ends there: the next Omen of
 * its Thread or of the Seat of Power's comes to pass, or court is quiet. The
 * Company is noted as there. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {import("../rules/time.js").Calendar} [when] The Phase it's made in.
 * @returns {Promise<{d6: number, result: string, moves: string|null}|null>} Null where no Holding stands there.
 */
export async function threadRoll(scene, hex, when = getCalendar()) {
	const holding = holdingAt(scene, hex);
	if (!game.user.isGM || !holding) return null;
	const roll = await new Roll("1d6").evaluate();
	const { here, seat, atSeat, seatHolding } = threadsFor(scene, holding);
	const read = readThreadRoll(roll.total, { here, seat, atSeat });
	// Whose Omen comes to pass, where one does.
	const moved = read.moves === "seat" ? { holding: seatHolding, thread: seat } : { holding, thread: here };
	await editHoldingThreads(scene, (threads) => {
		const mine = threadOf(threads, holding.id);
		const changes = mine ? { [holding.id]: { ...mine, seen: { ...when } } } : {};
		if (read.moves) {
			const thread = changes[moved.holding.id] ?? threadOf(threads, moved.holding.id);
			if (thread) changes[moved.holding.id] = steppedThread(thread, 1);
		}
		return changes;
	});
	await postThreadCard("roll", roll, {
		target: hexTarget(holding.hex, scene),
		thread: read.moves ? moved.thread.name || null : null,
		result: [t(`holdingThreads.roll.results.${read.outcome}`, { seat: seatHolding ? hexLabel(seatHolding.hex, scene) : "" }), omensSaid(read.omens)].filter(Boolean).join(" ")
	});
	return { d6: roll.total, result: read.result, moves: read.moves };
}

/**
 * Make the Progress Roll for a Holding the Company has come back to: how many
 * of its Thread's Omens came to pass while it was away. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @param {import("../rules/time.js").Calendar} [when]
 * @returns {Promise<{d6: number, count: number}|null>} Null where the Holding there has no Thread.
 */
export async function progressRoll(scene, hex, when = getCalendar()) {
	const holding = holdingAt(scene, hex);
	const thread = holding ? threadOf(getHoldingThreads(scene), holding.id) : null;
	if (!game.user.isGM || !thread) return null;
	const roll = await new Roll("1d6").evaluate();
	const read = readProgressRoll(roll.total, thread);
	await editHoldingThreads(scene, (threads) => {
		const mine = threadOf(threads, holding.id);
		return mine ? { [holding.id]: { ...steppedThread(mine, read.omens.length), seen: { ...when } } } : {};
	});
	await postThreadCard("progress", roll, {
		target: hexTarget(holding.hex, scene),
		thread: thread.name || null,
		result: [t(`holdingThreads.progress.results.${read.outcome}`), omensSaid(read.omens)].filter(Boolean).join(" ")
	});
	return { d6: roll.total, count: read.omens.length };
}

/**
 * Whether the Phase's end window offers the Thread Roll: Holding Threads are
 * in use, a Morning is ending with the Company in a Holding, and that
 * Holding's Thread or the Seat of Power's still has an Omen to come.
 * @param {Scene|null} scene
 * @param {{col: number, row: number}|null} hex Where the Company stands.
 * @param {import("../rules/time.js").Calendar} ending The Phase ending.
 * @returns {{col: number, row: number}|null} The Holding's hex, or null where no roll is called for.
 */
export function threadRollOffer(scene, hex, ending) {
	if (!holdingThreadsOn() || ending?.phase !== "morning") return null;
	const holding = holdingAt(scene, hex);
	if (!holding) return null;
	const { here, seat } = threadsFor(scene, holding);
	return omensLeft(here) > 0 || omensLeft(seat) > 0 ? holding.hex : null;
}

/**
 * Note that the Company is at a Holding with a Thread, as a Phase ends there
 * with no Thread Roll made, so its days away are counted from when it leaves.
 * Written once a day at most. GMs only.
 * @param {Scene|null} scene
 * @param {{col: number, row: number}|null} hex
 * @param {import("../rules/time.js").Calendar} when
 * @returns {Promise<boolean>}
 */
export function seenAtHolding(scene, hex, when) {
	const holding = holdingThreadsOn() ? holdingAt(scene, hex) : null;
	if (!holding) return Promise.resolve(false);
	return editHoldingThreads(scene, (threads) => {
		const thread = threadOf(threads, holding.id);
		return thread && !sameDay(thread.seen, when) ? { [holding.id]: { ...thread, seen: { ...when } } } : {};
	});
}

/**
 * @typedef {object} ThreadNoted What a Thread was before the Company's arrival was noted on it.
 * @property {string} id The Holding's.
 * @property {import("../rules/time.js").Calendar|null} seen When the Company was last known to be there.
 * @property {number} met How many of its Omens had come to pass.
 * @property {import("../rules/time.js").Calendar} when The Phase the arrival was noted in.
 */

/**
 * Take back that the Company was at a Holding, as its move there is undone, so
 * its days away are counted from when it was really last there. Left as it is
 * once an Omen has come to pass or been taken back since, or the Company has
 * been noted there in a later Phase. GMs only.
 * @param {Scene} scene
 * @param {ThreadNoted} noted
 * @returns {Promise<boolean>}
 */
export const forgetSeenAtHolding = (scene, { id, seen, met, when }) => editHoldingThreads(scene, (threads) => {
	const thread = threadOf(threads, id);
	return thread && thread.met === met && samePhase(thread.seen, when) ? { [id]: { ...thread, seen } } : {};
});

/**
 * What the Referee is told as the Company comes into a Holding whose Thread
 * may have moved on while it was away, with the button that makes the
 * Progress Roll. The Company is noted as there from now. GMs only.
 * @param {Scene} scene
 * @param {{col: number, row: number}|null} here Where the Company stopped.
 * @param {import("../rules/time.js").Calendar} now
 * @returns {Promise<{lines: string[], actions: object[], noted: ThreadNoted|null}|null>} Null where no Thread is.
 *   With no lines where nothing is called for, and `noted` null where it was known to be there today already.
 */
export async function threadArrivalNotes(scene, here, now) {
	const holding = holdingThreadsOn() ? holdingAt(scene, here) : null;
	const thread = holding ? threadOf(getHoldingThreads(scene), holding.id) : null;
	if (!thread) return null;
	const due = progressDue(thread, now);
	const noted = (await seenAtHolding(scene, here, now)) ? { id: holding.id, seen: thread.seen, met: thread.met, when: { ...now } } : null;
	if (!due) return { lines: [], actions: [], noted };
	return {
		noted,
		lines: [t("holdingThreads.arrival.away", { hex: hexLabel(here, scene) })],
		actions: [{ key: "progress", hex: hexKey(here), icon: "fa-solid fa-hourglass-half", label: t("holdingThreads.progress.name") }]
	};
}

/**
 * The Threads of a Realm that are under way: begun, with Omens still to come.
 * @param {Scene|null} scene
 * @returns {{name: string, met: number, count: number, hex: string}[]} Each with its Holding's hex as a card
 *   calls it. None while Holding Threads aren't in use.
 */
export function threadsUnderWay(scene) {
	if (!holdingThreadsOn() || !isRealmScene(scene)) return [];
	const threads = getHoldingThreads(scene);
	return (getRealm(scene)?.realm.holdings ?? []).flatMap((holding) => {
		const thread = threadOf(threads, holding.id);
		if (!thread || thread.met <= 0 || omensLeft(thread) <= 0) return [];
		return [{ name: thread.name || t("holdingThreads.unnamed"), met: thread.met, count: thread.omens.length, hex: hexLabel(holding.hex, scene) }];
	});
}

/**
 * A Holding's Thread as the Lay of the Land shows it: its name, how many of
 * its Omens have come to pass, and the one playing out and the one to come.
 * @param {Scene} scene
 * @param {{id: string|null}} holding
 * @returns {object|null} Null while Holding Threads aren't in use, or for a Holding with no id to keep one under.
 */
export function holdingThreadView(scene, holding) {
	if (!holdingThreadsOn() || !holding?.id) return null;
	const thread = threadOf(getHoldingThreads(scene), holding.id);
	if (!thread) return { written: false, write: t("holdingThreads.write.new") };
	const count = thread.omens.length;
	const labelled = (label, omens) => omens.map(({ text }) => ({ label: t(`gmToolkit.myths.${label}`), text }));
	return {
		written: true,
		name: thread.name || t("holdingThreads.unnamed"),
		write: t("holdingThreads.write.change"),
		seen: t("holdingThreads.omensMet", { met: thread.met, count }),
		none: thread.met <= 0,
		all: thread.met >= count,
		omens: [
			...(thread.met > 0 ? labelled("current", [{ text: thread.omens[thread.met - 1] }]) : []),
			...labelled("next", comingOmens(thread))
		],
		// Offered once the Company has seen it begin, while it has more to give.
		progress: thread.met > 0 && omensLeft(thread) > 0
	};
}
