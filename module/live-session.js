import { SYSTEM_ID } from "./system-id.js";

/**
 * Which browser tab began something, and whether it is still open. One user may
 * have the world open in two tabs or browsers at once, which Foundry counts as
 * one user, so work marked with its user alone can't tell a tab reloaded over
 * it from one still busy with it.
 */

const SOCKET = `system.${SYSTEM_ID}`;

/** How long a tab is given to answer before it's taken to be gone, in ms: long enough for one busy drawing a map. */
export const SESSION_WAIT = 3000;

/** This tab's own id, new with each load of the page. */
let own = null;

/** Tabs that didn't answer when last asked. */
const gone = new Set();

/** The questions out, by the tab asked after. @type {Map<string, {asked: Promise<boolean>, answer: (open: boolean) => void}>} */
const waiting = new Map();

/** @returns {string} This tab's id, to mark work it begins. */
export const thisSession = () => (own ??= foundry.utils.randomID());

/**
 * @param {{by?: string, session?: string}|null|undefined} mark What a piece of work is marked with.
 * @returns {boolean} Whether this user began it in another tab, so far as is known still open. Work marked
 *   with no tab, as by an older version, is never taken to be.
 */
export const inAnotherTab = (mark) => Boolean(mark?.session) && mark.by === game.user.id && mark.session !== thisSession() && !gone.has(mark.session);

/**
 * Ask whether the tab this user began a piece of work in is still open. What
 * it answers is what inAnotherTab goes by from then on.
 * @param {{by?: string, session?: string}|null|undefined} mark
 * @returns {Promise<boolean>} Whether it's another tab, and still open.
 */
export async function askAnotherTab(mark) {
	if (!mark?.session || mark.by !== game.user.id || mark.session === thisSession()) return false;
	const { session } = mark;
	if (!waiting.has(session)) {
		let answer;
		const asked = new Promise((resolve) => {
			const timer = setTimeout(() => answer(false), SESSION_WAIT);
			answer = (open) => {
				clearTimeout(timer);
				waiting.delete(session);
				if (open) gone.delete(session);
				else gone.add(session);
				resolve(open);
			};
		});
		waiting.set(session, { asked, answer });
		if (game.socket) game.socket.emit(SOCKET, { sessionAsked: session });
		else answer(false);
	}
	return waiting.get(session)?.asked ?? false;
}

/**
 * Answer another of this user's tabs asking after this one, or hear its answer.
 * @param {{sessionAsked?: unknown, sessionOpen?: unknown}} message
 * @param {string} userId Who sent it, as the server says.
 */
export function onSessionSocket(message, userId) {
	if (userId !== game.user?.id) return;
	if (message?.sessionAsked && message.sessionAsked === thisSession()) game.socket.emit(SOCKET, { sessionOpen: thisSession() });
	if (message?.sessionOpen) waiting.get(message.sessionOpen)?.answer(true);
}

/** Listen for this user's other tabs. Called during init. */
export function registerSessionSocket() {
	game.socket?.on(SOCKET, onSessionSocket);
}
