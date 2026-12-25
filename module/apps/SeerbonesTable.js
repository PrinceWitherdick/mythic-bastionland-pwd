/**
 * Seerbones on the screen: while a game is played, a dark wash is laid over
 * everything and a parchment card stands in the middle with a pair of fists,
 * the five pieces, and whoever's playing. Whoever's turn it is puts pieces in
 * their hands and closes them, and the next picks one to open. Everybody else
 * watches. Anybody may look away, players too: the card lies over every window,
 * and a player may be sent a prompt, or be left with no Referee to answer them.
 *
 * Plain DOM on the body, as the Phase banner is, since it is no window and
 * can't be moved. Only whoever closed the hands sees what they put in them,
 * until they're opened.
 */
import { SEERBONES_HOOK, callOff, getGame, leaveGame, makeMove, ownSeats } from "../actions/seerbones.js";
import { t } from "../chat/cards.js";
import { HANDS, PIECES, hideable, inPlay, killerAlone, otherHand, piecesOf, spare, unclaimed, waitingOn } from "../rules/seerbones.js";
import { SYSTEM_PATH } from "../system-id.js";
import { confirmDialog } from "./ui.js";

/** Where the pictures are served from. */
const PICTURES = `${SYSTEM_PATH}/assets/seerbones`;

/** @type {HTMLElement|null} The wash and its card, while a game is shown. */
let root = null;

/** @type {HTMLElement|null} The card, drawn again as the game moves on. */
let card = null;

/** @type {import("../rules/seerbones.js").Game|null} The game as it is shown. */
let shown = null;

/** @type {string|null} A game this user has looked away from. */
let putAway = null;

/** Whether a move has been made and not yet answered. */
let waiting = false;

/** @type {{key: string, hands: import("../rules/seerbones.js").Hands, extras: number[]}|null} What this user has set out but not yet done. */
let draft = null;

/**
 * @param {string} tag A button is one Foundry leaves the keyboard to: the card
 *   is no form, so Space on it would pause the game instead of pressing it.
 * @param {string} className
 * @param {string|(Node|null)[]} [inside] Its words, or what stands in it.
 * @returns {HTMLElement}
 */
function el(tag, className, inside) {
	const node = document.createElement(tag);
	node.className = className;
	if (tag === "button") {
		node.type = "button";
		node.dataset.keyboardFocus = "true";
	}
	if (typeof inside === "string") node.textContent = inside;
	else if (inside) node.append(...inside.filter(Boolean));
	return node;
}

/** @returns {HTMLElement} */
function picture(src, className, alt = "") {
	const img = el("img", className);
	img.src = src;
	img.alt = alt;
	img.draggable = false;
	return img;
}

const pieceName = (piece) => t(`seerbones.pieces.${piece}`);
const pieceImage = (piece, className) => picture(`${PICTURES}/${piece}.webp`, className);

/** A coin's toss, so a piece put in a hand without a thought isn't always in the same one. */
const eitherHand = () => HANDS[Math.random() < 0.5 ? 0 : 1];

/**
 * What this user has set out on the board as it stands: started afresh with
 * every move. In the apprentice's game all their pieces begin in one hand or
 * the other.
 */
function draftFor(game) {
	const key = `${game.id}:${game.step}`;
	if (draft?.key === key) return draft;
	const hands = { left: [], right: [] };
	if (game.kind === "apprentice" && game.phase === "hide") for (const piece of hideable(game)) hands[eitherHand()].push(piece);
	draft = { key, hands, extras: [] };
	return draft;
}

/** Make a move, with everything on the card held still until it's answered. */
async function move(name, data) {
	if (waiting || !shown) return;
	waiting = true;
	root?.classList.add("is-waiting");
	try {
		await makeMove(shown, name, data);
	} finally {
		waiting = false;
		root?.classList.remove("is-waiting");
	}
}

/**
 * @param {string} label
 * @param {string} icon
 * @param {() => unknown} press
 * @param {boolean} [disabled]
 * @returns {HTMLElement}
 */
function button(label, icon, press, disabled = false) {
	const node = el("button", "bastionland-button");
	const glyph = el("i", icon);
	glyph.inert = true;
	node.append(glyph, el("span", "", label));
	node.disabled = disabled;
	node.dataset.key = `button:${icon}`;
	node.addEventListener("click", press);
	return node;
}

/**
 * One of the five pieces: something to press where a press does something.
 * @param {string} piece
 * @param {{press?: (() => void)|null, label?: string}} [options]
 * @returns {HTMLElement}
 */
function pieceNode(piece, { press = null, label = pieceName(piece) } = {}) {
	const node = el(press ? "button" : "span", "bastionland-seerbones__piece", [pieceImage(piece, "bastionland-seerbones__piece-img")]);
	node.dataset.tooltip = label;
	node.setAttribute("aria-label", label);
	if (!press) {
		node.setAttribute("role", "img");
		return node;
	}
	node.dataset.key = `piece:${piece}`;
	node.addEventListener("click", press);
	return node;
}

/** Draw the card again after this user changes what they've set out. */
const redraw = () => shown && paint(shown);

/** Put a piece in a hand: the only one there, in the hunter's game. */
function putIn(game, piece, hand) {
	const mine = draftFor(game);
	const others = (each) => (game.kind === "hunter" ? [] : mine.hands[each].filter((other) => other !== piece));
	mine.hands = { left: others("left"), right: others("right") };
	mine.hands[hand].push(piece);
	redraw();
}

/** Whether this user may do what the game waits on now. */
const isMine = (game) => ownSeats(game).includes(waitingOn(game));

/** The seat this user would give up: the one whose turn it is, or their only one. */
function seatToLeave(game) {
	const own = ownSeats(game);
	const seat = own.length === 1 ? own[0] : waitingOn(game);
	return own.includes(seat) ? seat : null;
}

/** What the game waits on, said to this user. */
function turnLine(game) {
	if (game.phase === "over") return t(`seerbones.won.${game.how}`, { name: game.seats[game.winner].name });
	const seat = waitingOn(game);
	const say = { name: game.seats[seat].name, other: game.seats[game.turn].name };
	const whose = isMine(game) ? "yours" : "theirs";
	// A Referee with several seats is told which of them it is.
	const told = (line) => (whose === "yours" && ownSeats(game).length > 1 ? t("seerbones.turn.as", { name: say.name, line }) : line);
	if (game.phase === "pick" && whose === "yours" && game.kind === "hunter" && killerAlone(game)) return told(t("seerbones.turn.pick.alone", say));
	const kind = ["hide", "pick"].includes(game.phase) && whose === "yours" ? `${whose}.${game.kind}` : whose;
	return told(t(`seerbones.turn.${game.phase}.${kind}`, { ...say, count: spare(game) }));
}

/** What the last turn came to, in words. */
function lastLine(game) {
	// Somebody giving up ends it with no hand opened, so the turn before says nothing of it.
	if (!game.last || game.how === "gaveUp") return "";
	const { hider, picker, choice, hands, outcome } = game.last;
	const inHands = choice === "declare" || game.kind === "hunter" ? HANDS.flatMap((hand) => hands[hand]) : hands[choice];
	return t(`seerbones.outcomes.${outcome}`, {
		hider: game.seats[hider]?.name ?? "",
		picker: game.seats[picker]?.name ?? "",
		pieces: inHands.map((piece) => t(`seerbones.thePieces.${piece}`)).join(", "),
		hand: choice === "declare" ? "" : t(`seerbones.handWords.${choice}`)
	});
}

/**
 * What stands over the fists: this user's own pieces as they hide them; else
 * the last hands opened, until the next are closed.
 * @returns {{hands: import("../rules/seerbones.js").Hands|null, opened: string|null}}
 */
function handsNow(game) {
	const mine = isMine(game) && game.phase === "hide" ? draftFor(game).hands : null;
	if (mine && HANDS.some((hand) => mine[hand].length)) return { hands: mine, opened: null };
	if (game.last && game.phase !== "pick") return { hands: game.last.hands, opened: game.last.choice };
	return { hands: null, opened: null };
}

/** The pair of fists, with whatever is in them to be seen. */
function fists(game) {
	const hiding = isMine(game) && game.phase === "hide";
	const picking = isMine(game) && game.phase === "pick";
	const { hands, opened } = handsNow(game);
	const own = hiding && hands === draftFor(game).hands;
	return el("div", "bastionland-seerbones__hands", HANDS.map((hand) => {
		const name = t(`seerbones.hands.${hand}`);
		const held = (hands?.[hand] ?? []).map((piece) => pieceNode(piece, own
			? { press: () => putIn(game, piece, otherHand(hand)), label: t("seerbones.otherHand", { piece: pieceName(piece) }) }
			: {}));
		const fist = el(picking ? "button" : "span", `bastionland-seerbones__fist is-${hand}`, [picture(`${PICTURES}/fist.webp`, "bastionland-seerbones__fist-img", picking ? "" : name)]);
		if (picking) {
			fist.dataset.key = `fist:${hand}`;
			fist.setAttribute("aria-label", t(`seerbones.pickHand.${hand}`));
			fist.addEventListener("click", () => move("open", { choice: hand }));
		}
		return el("div", `bastionland-seerbones__hand${opened === hand ? " is-picked" : ""}`, [
			el("div", "bastionland-seerbones__held", held),
			fist,
			el("span", `bastionland-pill bastionland-seerbones__label${opened === hand ? " is-active" : ""}`, name)
		]);
	}));
}

/** The hunter's game's pieces that are nobody's yet, the killer marked among them. */
function pouch(game) {
	if (game.kind !== "hunter" || game.phase === "over") return null;
	const mine = isMine(game);
	const inHand = mine && game.phase === "hide" ? HANDS.flatMap((hand) => draftFor(game).hands[hand]) : [];
	const pieces = (game.phase === "killer" ? PIECES : unclaimed(game)).map((piece) => {
		const killer = piece === game.killer;
		const label = killer ? t("seerbones.theKiller", { piece: pieceName(piece) }) : pieceName(piece);
		let press = null;
		if (mine && game.phase === "killer") press = () => move("killer", { piece });
		else if (mine && game.phase === "hide" && !inHand.includes(piece)) press = () => putIn(game, piece, eitherHand());
		const slot = el("div", `bastionland-seerbones__slot${inHand.includes(piece) ? " is-taken" : ""}`, [pieceNode(piece, { press, label })]);
		if (killer) slot.append(el("span", "bastionland-pill bastionland-seerbones__label is-killer", t("seerbones.killer")));
		return slot;
	});
	return el("div", "bastionland-seerbones__pouch", pieces);
}

/** Everybody playing, with what is theirs. */
function seats(game) {
	const waits = waitingOn(game);
	const dealing = isMine(game) && game.phase === "deal";
	return el("div", "bastionland-seerbones__seats", game.seats.map((seat, index) => {
		const extras = dealing ? draftFor(game).extras : [];
		const out = !inPlay(game, index) && game.phase !== "over";
		const state = `${index === waits || index === game.winner ? " is-turn" : ""}${out || seat.gone ? " is-out" : ""}`;
		const face = picture(seat.img, "bastionland-seerbones__face");
		const name = el("span", "bastionland-seerbones__name", seat.name);
		const own = piecesOf(game, index).map((piece) => pieceNode(piece));
		const node = el("div", `bastionland-seerbones__seat${state}`, [
			face,
			name,
			el("div", "bastionland-seerbones__own", own),
			out || seat.gone ? el("span", "bastionland-empty", t(seat.gone ? "seerbones.gaveUp" : "seerbones.isOut")) : null
		]);
		if (dealing) {
			const box = el("input", "");
			box.type = "checkbox";
			box.checked = extras.includes(index);
			// No more can be ticked than there are pieces over.
			box.disabled = !box.checked && extras.length >= spare(game);
			box.dataset.key = `extra:${index}`;
			box.addEventListener("change", () => {
				const mine = draftFor(game);
				mine.extras = box.checked ? [...mine.extras, index] : mine.extras.filter((each) => each !== index);
				redraw();
			});
			node.append(el("label", "bastionland-check", [box, el("span", "bastionland-check__label", t("seerbones.extra"))]));
		}
		return node;
	}));
}

/** Ask before giving up, since it can't be taken back. */
async function askToGiveUp(game, seat) {
	// The card would lie over the question, so it's laid aside while it's asked.
	root?.classList.add("is-aside");
	const sure = await confirmDialog({
		title: t("seerbones.title"),
		icon: "fa-solid fa-flag",
		message: ownSeats(game).length > 1 ? t("seerbones.giveUpAskAs", { name: foundry.utils.escapeHTML(game.seats[seat].name) }) : t("seerbones.giveUpAsk"),
		yes: { label: t("seerbones.giveUp"), icon: "fa-solid fa-flag" },
		no: { label: t("seerbones.playOn") }
	});
	root?.classList.remove("is-aside");
	if (sure) await leaveGame(game, seat);
}

/** Take the card off this screen alone. What this user has set out is kept, for when they look again. */
function lookAway(now) {
	const setOut = draft;
	putAway = now.id;
	closeSeerbones();
	draft = setOut;
}

/** What this user can do besides play with the pieces. */
function actions(now) {
	const mine = isMine(now);
	const leaving = now.phase === "over" ? null : seatToLeave(now);
	const all = [];
	if (mine && now.phase === "deal") {
		const { extras } = draftFor(now);
		all.push(button(t("seerbones.dealOut"), "fa-solid fa-hand-holding", () => move("deal", { extras }), extras.length !== spare(now)));
	}
	if (mine && now.phase === "hide") {
		const { hands } = draftFor(now);
		all.push(button(t("seerbones.closeHands"), "fa-solid fa-hand-back-fist", () => move("hide", { hands }), !HANDS.some((hand) => hands[hand].length)));
	}
	// With only the killer left there's nothing to declare: it counts as any other piece.
	if (mine && now.phase === "pick" && now.kind === "hunter" && !killerAlone(now)) {
		all.push(button(t("seerbones.declare"), "fa-solid fa-skull", () => move("open", { choice: "declare" })));
	}
	if (leaving !== null) all.push(button(t("seerbones.giveUp"), "fa-solid fa-flag", () => askToGiveUp(now, leaving)));
	all.push(button(t(now.phase === "over" ? "seerbones.putAway" : "seerbones.lookAway"), "fa-solid fa-xmark", () => lookAway(now)));
	if (game.user.isGM && now.phase !== "over") all.push(button(t("seerbones.callOff"), "fa-solid fa-ban", () => callOff(now)));
	return el("div", "bastionland-seerbones__actions", all);
}

/** Build the wash and the card, empty. */
function build() {
	root = el("div", "bastionland bastionland-seerbones");
	root.id = "bastionland-seerbones";
	root.setAttribute("role", "dialog");
	root.setAttribute("aria-modal", "true");
	root.setAttribute("aria-label", t("seerbones.title"));
	card = el("div", "bastionland-page bastionland-seerbones__card");
	root.append(card);
	document.body.append(root);
}

/**
 * Draw the card for a game as it stands.
 * @param {import("../rules/seerbones.js").Game} game
 */
function paint(game) {
	if (!root) build();
	shown = game;
	// Whatever the keyboard was on keeps it, if it's still there once drawn again.
	const focused = root.contains(document.activeElement) ? document.activeElement?.dataset?.key : null;
	root.classList.toggle("is-over", game.phase === "over");
	const turn = el("p", "bastionland-seerbones__turn", turnLine(game));
	turn.setAttribute("aria-live", "polite");
	card.replaceChildren(...[
		el("h2", "bastionland-title bastionland-seerbones__title", t("seerbones.title")),
		el("p", "bastionland-hint bastionland-seerbones__kind", t(`seerbones.games.${game.kind}.name`)),
		turn,
		el("p", "bastionland-seerbones__last", lastLine(game)),
		fists(game),
		pouch(game),
		seats(game),
		actions(game)
	].filter(Boolean));
	if (focused) [...card.querySelectorAll("[data-key]")].find((node) => node.dataset.key === focused)?.focus();
}

/** Take the card and its wash off the screen. */
export function closeSeerbones() {
	root?.remove();
	root = null;
	card = null;
	shown = null;
	draft = null;
	waiting = false;
}

/**
 * The game has changed, or this user asks to see it again.
 * @param {import("../rules/seerbones.js").Game|null} game
 * @param {{again?: boolean}} [options]
 */
function onGame(game, { again = false } = {}) {
	if (again) putAway = null;
	// One still being asked for is only its players' business.
	if (!game || game.phase === "asked" || putAway === game.id) {
		closeSeerbones();
		// Looked away from, it still waits on them, so they're told rather than have it come up over what they're doing.
		if (game && putAway === game.id && isMine(game)) ui.notifications.info(t("seerbones.yourTurn"));
		return;
	}
	paint(game);
}

/** Show a game whenever one is played, on this screen. Called once the game is ready. */
export function showSeerbones() {
	Hooks.on(SEERBONES_HOOK, onGame);
	const game = getGame();
	// One that ended before this browser loaded has been seen, or missed.
	if (game && game.phase !== "over") onGame(game);
}
