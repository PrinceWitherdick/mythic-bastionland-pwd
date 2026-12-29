/**
 * Seerbones: a pastime of the Realm's people, played with five small pieces,
 * no two alike. Everybody has their own version; the two played with pieces
 * hidden in the hands are here, since those are the ones a screen can hold.
 *
 * The hunter's game is for two. One piece is the killer. By turns, one hides
 * an unclaimed piece in a fist and the other guesses the hand, or declares
 * that it is the killer.
 *
 * The apprentice's game is for up to five. The pieces are dealt out, and by
 * turns each splits theirs between their hands for the next to pick one of,
 * and keep what's in it.
 *
 * What is in a closed hand is never part of a game: every player's browser can
 * read the game, so whoever keeps it (actions/seerbones.js) holds the hands
 * apart, and hands them over as they're opened. Pure, so it can be tested
 * without Foundry.
 */

/** The five pieces, in the order they lie. Each has a picture of its name in assets/seerbones. */
export const PIECES = Object.freeze(["bone", "shell", "acorn", "ring", "die"]);

/** The hands, as they're drawn from left to right. */
export const HANDS = Object.freeze(["left", "right"]);

/** @returns {string} The hand that isn't this one. */
export const otherHand = (hand) => HANDS.find((each) => each !== hand);

/** The most who can play each game. Each needs at least two. */
export const GAMES = Object.freeze({ hunter: 2, apprentice: PIECES.length });

/**
 * @typedef {object} Seat
 * @property {string} userId
 * @property {string|null} actorId
 * @property {string} name
 * @property {string} img
 * @property {boolean} ready Whether they've said they'll play. Whoever's set it is has.
 * @property {boolean} gone  Whether they gave up.
 * @property {boolean} auto  Whether they're an NPC who plays for themselves (rules/seerbones-npc.js),
 *   not somebody whose moves `userId` makes.
 */

/**
 * @typedef {{left: string[], right: string[]}} Hands The pieces in each hand.
 */

/**
 * @typedef {object} Turn What the last turn came to.
 * @property {number} hider
 * @property {number} picker
 * @property {string} choice  "left", "right" or "declare".
 * @property {Hands} hands    What was in them.
 * @property {string} outcome One of OUTCOMES.
 */

/**
 * @typedef {object} Game
 * @property {string} id     Tells one game from the next.
 * @property {number} step   Goes up with every change, so a move made on an older board is told apart.
 * @property {string} kind   One of GAMES.
 * @property {Seat[]} seats  In the order they take turns. The first is whoever's set it is.
 * @property {string} phase  "asked", "killer", "deal", "hide", "pick" or "over".
 * @property {number} turn   Whose hands the pieces go in, in `seats`.
 * @property {string|null} killer The hunter's game's killer.
 * @property {Record<string, number|null>} held Whose each piece is, in `seats`: null while nobody's.
 * @property {Turn|null} last
 * @property {number|null} winner
 * @property {string|null} how "killer", "most", "last" or "gaveUp".
 */

/** What a turn can come to, each with words of its own. */
export const OUTCOMES = Object.freeze(["declaredKiller", "declaredWrong", "foundKiller", "found", "missedKiller", "missed", "took", "empty"]);

/** @type {(game: Game, change: Partial<Game>) => Game} */
const moved = (game, change) => ({ ...game, step: game.step + 1, ...change });

/** @type {(game: Game, winner: number, how: string, change?: Partial<Game>) => Game} */
const won = (game, winner, how, change = {}) => moved(game, { ...change, phase: "over", winner, how });

/**
 * @param {Game} game
 * @param {number} seat
 * @returns {string[]} The pieces that are theirs.
 */
export const piecesOf = (game, seat) => PIECES.filter((piece) => game.held[piece] === seat);

/** @returns {string[]} The pieces that are nobody's yet. */
export const unclaimed = (game) => PIECES.filter((piece) => game.held[piece] === null);

/**
 * @param {Game} game
 * @param {number} seat
 * @returns {boolean} Whether they're still in it: in the apprentice's game, whoever has no piece is out.
 */
export function inPlay(game, seat) {
	if (!game.seats[seat] || game.seats[seat].gone) return false;
	return game.kind === "hunter" || game.phase === "asked" || game.phase === "deal" || piecesOf(game, seat).length > 0;
}

/**
 * @param {Game} game
 * @param {number} seat
 * @returns {number} The next seat still in play, round the table.
 */
export function nextSeat(game, seat) {
	for (let step = 1; step < game.seats.length; step++) {
		const next = (seat + step) % game.seats.length;
		if (inPlay(game, next)) return next;
	}
	return seat;
}

/** @returns {boolean} Whether the killer is the only piece left unclaimed, when it counts as any other. */
export function killerAlone(game) {
	const left = unclaimed(game);
	return game.kind === "hunter" && left.length === 1 && left[0] === game.killer;
}

/** @returns {string[]} The pieces whoever hides may put in their hands. */
export const hideable = (game) => (game.kind === "hunter" ? unclaimed(game) : piecesOf(game, game.turn));

/** @returns {number|null} The seat a game waits on, or null while it waits on nobody in particular. */
export function waitingOn(game) {
	if (game.phase === "killer" || game.phase === "deal") return 0;
	if (game.phase === "hide") return game.turn;
	return game.phase === "pick" ? nextSeat(game, game.turn) : null;
}

/**
 * @param {Game} game
 * @param {string} userId
 * @returns {number[]} The seats a user makes the moves of: not one they've given up, nor an NPC's who plays for themselves.
 */
export const seatsOf = (game, userId) => [...game.seats.keys()].filter((index) => {
	const seat = game.seats[index];
	return seat.userId === userId && !seat.gone && !seat.auto;
});

/** @returns {number} How many pieces are over once each has as many as the rest. */
export const spare = (game) => PIECES.length % game.seats.length;

/**
 * @param {(Pick<Seat, "userId"|"actorId"|"name"|"img"> & {auto?: boolean})[]} seats The first is whoever's set
 *   it is. They needn't be asked, for that seat or any other of theirs.
 * @param {object} options
 * @param {string} options.id
 * @param {string} options.kind
 * @returns {Game|null} A game its other players have been asked to, already begun if there's nobody to
 *   ask; or null with too few or too many.
 */
export function newGame(seats, { id, kind }) {
	if (!Object.hasOwn(GAMES, kind) || !Array.isArray(seats) || seats.length < 2 || seats.length > GAMES[kind]) return null;
	const game = {
		id,
		step: 0,
		kind,
		seats: seats.map(({ userId, actorId, name, img, auto }) => ({ userId, actorId: actorId ?? null, name, img, ready: userId === seats[0].userId, gone: false, auto: auto === true })),
		phase: "asked",
		turn: 0,
		killer: null,
		held: Object.fromEntries(PIECES.map((piece) => [piece, null])),
		last: null,
		winner: null,
		how: null
	};
	return game.seats.every(({ ready }) => ready) ? begin(game) : game;
}

/**
 * @param {unknown} value What the world keeps.
 * @returns {Game|null} It, if it is a game.
 */
export function asGame(value) {
	const game = /** @type {Game} */ (value);
	if (!game || typeof game.id !== "string" || !Number.isInteger(game.step) || !Object.hasOwn(GAMES, game.kind ?? "")) return null;
	if (!Array.isArray(game.seats) || game.seats.length < 2 || !game.held || typeof game.phase !== "string") return null;
	return game;
}

/** Everybody asked has answered: on to naming the killer, or to dealing the pieces out. */
function begin(game) {
	if (game.kind === "hunter") return moved(game, { phase: "killer" });
	return spare(game) ? moved(game, { phase: "deal" }) : deal({ ...game, phase: "deal" }, []);
}

/**
 * Somebody asked to play answers.
 * @param {Game} game
 * @param {number} seat
 * @param {Partial<Pick<Seat, "actorId"|"name"|"img"|"auto">>[]} [as] Whom they play as, if not whom they
 *   were asked as: a Referee may bring several to the table. Nobody, if they won't play.
 * @returns {Game|"off"|null} The game as that leaves it; "off" where too few are left to play it;
 *   or null if they weren't waited on, or bring more than there's room for.
 */
export function answer(game, seat, as = [{}]) {
	if (game.phase !== "asked" || !game.seats[seat] || game.seats[seat].ready) return null;
	const seats = game.seats.flatMap((each, index) => (index === seat ? as.map((who) => ({ ...each, ...who, ready: true })) : [each]));
	if (seats.length < 2) return "off";
	if (seats.length > GAMES[game.kind]) return null;
	const next = moved(game, { seats });
	return seats.every(({ ready }) => ready) ? begin(next) : next;
}

/**
 * Whoever's set it is names the killer, once the two have agreed on it.
 * @param {Game} game
 * @param {string} piece
 * @returns {Game|null}
 */
export function nameKiller(game, piece) {
	if (game.phase !== "killer" || !PIECES.includes(piece)) return null;
	return moved(game, { killer: piece, phase: "hide" });
}

/**
 * Whoever's set it is deals the pieces as evenly as they go, and says who has
 * those left over.
 * @param {Game} game
 * @param {number[]} extras The seats given one more than the rest.
 * @returns {Game|null} Null unless each piece left over goes to somebody of their own.
 */
export function deal(game, extras) {
	if (game.phase !== "deal" || !Array.isArray(extras)) return null;
	const lucky = new Set(extras);
	if (lucky.size !== extras.length || lucky.size !== spare(game) || extras.some((seat) => !game.seats[seat])) return null;
	const each = Math.floor(PIECES.length / game.seats.length);
	const owners = game.seats.flatMap((_seat, index) => new Array(each + (lucky.has(index) ? 1 : 0)).fill(index));
	return moved(game, { held: Object.fromEntries(PIECES.map((piece, index) => [piece, owners[index]])), phase: "hide" });
}

/**
 * @param {Game} game
 * @param {unknown} hands
 * @returns {Hands|null} The hands, if they hold what the game asks for: one unclaimed piece in the
 *   hunter's game, and in the apprentice's every piece they have, split however they like.
 */
export function readHands(game, hands) {
	if (!HANDS.every((hand) => Array.isArray(hands?.[hand]))) return null;
	const all = HANDS.flatMap((hand) => hands[hand]);
	const may = hideable(game);
	if (new Set(all).size !== all.length || !all.every((piece) => may.includes(piece))) return null;
	if (all.length !== (game.kind === "hunter" ? 1 : may.length)) return null;
	return { left: [...hands.left], right: [...hands.right] };
}

/**
 * Whoever's turn it is closes their hands.
 * @param {Game} game
 * @param {Hands} hands Only looked at to see that they'll do: the game doesn't keep them.
 * @returns {Game|null}
 */
export function closeHands(game, hands) {
	if (game.phase !== "hide" || !readHands(game, hands)) return null;
	return moved(game, { phase: "pick" });
}

/**
 * The hands closed can't be found, as when the Referee keeping them left: they're closed again.
 * @param {Game} game
 * @returns {Game}
 */
export const hideAgain = (game) => moved(game, { phase: "hide", last: null });

/** The hunter's game: the piece goes to somebody, or the killer ends it. */
function openHunter(game, hands, choice, picker) {
	const hider = game.turn;
	const [piece] = [...hands.left, ...hands.right];
	const killer = piece === game.killer && !killerAlone(game);
	const right = choice === "declare" ? killer : hands[choice].includes(piece);
	const outcome = choice === "declare" ? (right ? "declaredKiller" : "declaredWrong") : `${right ? "found" : "missed"}${killer ? "Killer" : ""}`;
	const last = { hider, picker, choice, hands, outcome };
	if (outcome === "declaredKiller") return won(game, picker, "killer", { last });
	if (outcome === "missedKiller") return won(game, hider, "killer", { last });
	// The killer found goes back among the unclaimed.
	const held = outcome === "foundKiller" ? game.held : { ...game.held, [piece]: outcome === "found" ? picker : hider };
	const next = moved(game, { held, last, turn: picker, phase: "hide" });
	if (unclaimed(next).length) return next;
	return { ...next, phase: "over", how: "most", winner: piecesOf(next, 0).length > piecesOf(next, 1).length ? 0 : 1 };
}

/** The apprentice's game: whoever picked has all that was in the hand. */
function openApprentice(game, hands, choice, picker) {
	if (choice === "declare") return null;
	const taken = hands[choice];
	const held = { ...game.held, ...Object.fromEntries(taken.map((piece) => [piece, picker])) };
	const last = { hider: game.turn, picker, choice, hands, outcome: taken.length ? "took" : "empty" };
	const next = moved(game, { held, last, turn: picker, phase: "hide" });
	return nextSeat(next, picker) === picker ? { ...next, phase: "over", how: "last", winner: picker } : next;
}

/**
 * The closed hands are opened, by whoever picks.
 * @param {Game} game
 * @param {Hands} hands What was in them.
 * @param {string} choice The hand picked; or, in the hunter's game, "declare" that it's the killer.
 * @returns {Game|null}
 */
export function openHands(game, hands, choice) {
	if (game.phase !== "pick" || !(HANDS.includes(choice) || choice === "declare")) return null;
	const read = readHands(game, hands);
	if (!read) return null;
	return (game.kind === "hunter" ? openHunter : openApprentice)(game, read, choice, nextSeat(game, game.turn));
}

/**
 * Somebody gives up. With one left in play, that's who wins. Otherwise
 * whatever pieces they had go to the next round the table, and hands closed
 * are opened and closed again, since they may no longer hold all they should.
 * @param {Game} game
 * @param {number} seat
 * @returns {Game|"off"|null} "off" where the game hadn't begun.
 */
export function giveUp(game, seat) {
	if (game.phase === "over" || !game.seats[seat] || game.seats[seat].gone) return null;
	if (game.phase === "asked") return seat === 0 ? "off" : answer({ ...game, seats: game.seats.map((each, index) => (index === seat ? { ...each, ready: false } : each)) }, seat, []);
	const seats = game.seats.map((each, index) => (index === seat ? { ...each, gone: true } : each));
	const without = { ...game, seats };
	const left = [...seats.keys()].filter((index) => inPlay(without, index));
	if (left.length === 1) return won(without, left[0], "gaveUp");
	// Nothing is dealt yet, so the pieces are dealt among those who stay.
	if (game.phase === "deal") return begin({ ...game, seats: game.seats.filter((_each, index) => index !== seat) });
	// Out already: their leaving changes nothing for the rest, so hands closed at this step are still good.
	if (!inPlay(game, seat)) return without;
	const heir = nextSeat(without, seat);
	const held = Object.fromEntries(PIECES.map((piece) => [piece, game.held[piece] === seat ? heir : game.held[piece]]));
	return moved(without, { held, turn: game.turn === seat ? heir : game.turn, phase: "hide" });
}
