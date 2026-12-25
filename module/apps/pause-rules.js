import { BOOK_TEXT_HOOK } from "../book-art/book-text.js";
import { t } from "../chat/cards.js";
import { read, reducesMotion } from "../client-settings.js";
import { PAUSE_CARDS, cardFor, firstTurn, nextTurn, untilNextTurn, wordsKey } from "../rules/pause-rules.js";
import { withoutPageReferences } from "../rules/rulebook.js";
import { wallNow } from "../server-now.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * While the game is paused, the book's Basic Rules (p8) are shown under
 * Foundry's Game Paused banner, one at a time, changing slowly. The words are
 * the book's own, so a world that hasn't imported its rulebook shows none.
 *
 * The two share one dark band, drawn here behind the banner (the stylesheet
 * takes the banner's own away). The rule isn't put inside the banner, which is
 * emptied each time it's drawn. A tap on the card
 * brings the next, and the pointer resting on it keeps it up, each on this
 * screen alone.
 */

/** Each person's own setting for whether they see it (module/client-settings.js). */
const SETTING = "pauseRules";

/** How long a card takes to fade out, and the next to fade in. */
const FADE_MS = 1200;

/** How long it takes after a tap, which asked for the next one now. */
const TAPPED_FADE_MS = 200;

/** The least time a card stays once the pointer leaves it, so brushing off it doesn't take it away. */
const LET_GO_MS = 2000;

/** @type {HTMLElement|null} The panel while it's up. */
let panel = null;

/** @type {HTMLElement|null} The part of it that changes: the rule's heading and words. */
let rule = null;

/** The turn whose card is up. */
let turn = 0;

/** Whether the pointer rests on the card, which keeps it up. */
let held = false;

/** @type {ReturnType<typeof setTimeout>|undefined} The wait for the next card, or for the last to fade. */
let timer;

/** @param {string} id @returns {string} A card's words. A page can't be opened from here, so the book's references to one are left out. */
const wordsOf = (id) => withoutPageReferences(t(wordsKey(id)));

/** @returns {string[]} The cards whose words were read from the book. */
const readCards = () => PAUSE_CARDS.filter((id) => wordsOf(id));

/** @returns {boolean} Whether the rules belong on this screen now. A stream's page has no pause banner to go under. */
const wanted = () => Boolean(game.ready && game.paused) && (game.view ?? "game") === "game" && read(SETTING, true) !== false;

/** @returns {boolean} Whether the card up is on its way out, with the next to follow. */
const isLeaving = () => panel.classList.contains("is-fading");

/**
 * Set how long the card up takes to go, and the next to come. The stylesheet fades them by it.
 * @param {number} time In milliseconds.
 */
const fadeOver = (time) => panel.style.setProperty("--bastionland-pause-fade", `${time}ms`);

/**
 * Wait for the card's turn to be over, unless it's held.
 * @param {number} [least] The least time to wait, in milliseconds.
 */
function waitItsTurn(least = 0) {
	clearTimeout(timer);
	if (!held) timer = setTimeout(() => turnOver(), Math.max(least, untilNextTurn(turn, wallNow())));
}

/** Write the turn's card into the panel. */
function deal() {
	const id = cardFor(turn, readCards());
	if (!id) return takeDown();
	const heading = document.createElement("h3");
	heading.className = "bastionland-heading";
	heading.textContent = t(`pauseRules.cards.${id}.title`);
	const words = document.createElement("p");
	words.className = "bastionland-pause-rules__words";
	words.textContent = wordsOf(id);
	rule.replaceChildren(heading, words);
	panel.classList.remove("is-fading");
	waitItsTurn();
}

/**
 * Fade the card out, and deal the next.
 * @param {boolean} [tapped] Whether it was asked for, rather than its turn being over.
 */
function turnOver(tapped = false) {
	turn = nextTurn(turn, wallNow(), readCards());
	if (reducesMotion()) return deal();
	const time = tapped ? TAPPED_FADE_MS : FADE_MS;
	fadeOver(time);
	panel.classList.add("is-fading");
	timer = setTimeout(deal, time);
}

/** A tap on the card brings the next. One already on its way out is left to go. */
function onTap() {
	if (isLeaving()) return;
	clearTimeout(timer);
	turnOver(true);
}

/**
 * The pointer coming to rest on the card, or leaving it. One already on its way out goes, and the next is held.
 * @param {boolean} holding
 */
function hold(holding) {
	held = holding;
	if (!isLeaving()) waitItsTurn(LET_GO_MS);
}

/** Take the rules down. */
function takeDown() {
	clearTimeout(timer);
	panel?.remove();
	panel = null;
	rule = null;
	held = false;
}

/** Put the rules up while the game is paused, and take them down once it isn't. Safe to call at any time. */
export function showPauseRules() {
	if (!wanted() || !readCards().length) return takeDown();
	if (panel) return;
	panel = document.createElement("aside");
	panel.className = "bastionland bastionland-pause-rules is-fading";
	fadeOver(FADE_MS);
	const card = document.createElement("div");
	card.className = "bastionland-pause-rules__card";
	rule = document.createElement("div");
	rule.className = "bastionland-pause-rules__rule";
	const next = document.createElement("p");
	next.className = "bastionland-hint bastionland-pause-rules__next";
	next.textContent = t("pauseRules.next");
	card.append(rule, next);
	card.addEventListener("click", onTap);
	card.addEventListener("pointerenter", () => hold(true));
	card.addEventListener("pointerleave", () => hold(false));
	panel.append(card);
	// Ahead of the banner on the page, so the band is behind it.
	const banner = document.getElementById("pause");
	if (banner) banner.before(panel);
	else document.body.append(panel);
	turn = firstTurn(wallNow());
	// Drawn once unseen, so the first card fades in as the rest do.
	panel.getBoundingClientRect();
	deal();
}

/** Follow the pause, the book being read and the setting. Called during init. */
export function registerPauseRules() {
	Hooks.on("pauseGame", showPauseRules);
	Hooks.on(BOOK_TEXT_HOOK, showPauseRules);
	Hooks.on("clientSettingChanged", (key) => {
		if (key === `${SYSTEM_ID}.${SETTING}`) showPauseRules();
	});
}
