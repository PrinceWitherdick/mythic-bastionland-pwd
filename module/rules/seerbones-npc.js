/**
 * How an NPC plays Seerbones when the Referee leaves their moves to them.
 *
 * There is little to be clever about in either game: a closed hand is a toss of
 * a coin, and in the hunter's game the best anybody can do unaided is to be
 * hard to foresee, which wins half the time. What tells players apart is how
 * well they read each other, so that is what Clarity does here. With 10 an NPC
 * plays an even game. Above it, they sometimes see through a closed hand, as
 * shrewd eyes would. Below it, they fall into habits: they favour one hand,
 * always the same, which anybody watching can learn.
 *
 * In the apprentice's game, whoever never has everything in one hand can't be
 * put out, so a table of careful players would never be done. An NPC risks it
 * now and then whatever their Clarity, less often with more.
 *
 * Pure, so it can be tested without Foundry: `random` stands in for Math.random.
 */
import { shuffled } from "./random.js";
import { HANDS, PIECES, hideable, killerAlone, nextSeat, otherHand, piecesOf, spare, waitingOn } from "./seerbones.js";

/** @typedef {import("./seerbones.js").Game} Game */
/** @typedef {import("./seerbones.js").Hands} Hands */

/** The Clarity that plays an even game. */
const EVEN = 10;

/**
 * The hunter's game played so that nothing can be made of it, by the pieces
 * whoever hides has and those whoever picks has: how often to hide the killer,
 * and how often to declare it. Worked out by solving the game; the test does so again.
 */
export const HUNTER_ODDS = Object.freeze({
	"0,0": [0.158, 0.318],
	"0,1": [0.199, 0.402],
	"0,2": [0.167, 0.666],
	"0,3": [0, 1],
	"1,0": [0.162, 0.158],
	"1,1": [0.216, 0.324],
	"1,2": [0.288, 0.423],
	"2,0": [0.165, 0.075],
	"2,1": [0.233, 0.067],
	"3,0": [0, 0]
});

const clamp = (value, least, most) => Math.min(most, Math.max(least, value));

/**
 * @param {number} clarity
 * @returns {{reads: number, favours: number, gambles: number}} How often, from 0 to 1, they see
 *   through a closed hand; hide in the hand they favour without a thought; and have everything in
 *   one hand, in the apprentice's game.
 */
export function habitsOf(clarity) {
	return {
		reads: clamp((clarity - EVEN) / 20, 0, 0.5),
		favours: clamp((EVEN - clarity) / 10, 0, 1),
		gambles: clamp(0.5 - clarity * 0.02, 0.15, 0.5)
	};
}

/**
 * @param {Pick<import("./seerbones.js").Seat, "actorId"|"name">} seat
 * @returns {string} The hand they favour: the same in every game, so it can be learnt.
 */
export function favouredHand({ actorId, name }) {
	const sum = [...(actorId ?? name)].reduce((total, letter) => total + letter.codePointAt(0), 0);
	return HANDS[sum % HANDS.length];
}

/** @returns {[number, number]} How often to hide the killer, and to declare it, as the pieces stand. */
const hunterOdds = (game) => HUNTER_ODDS[`${piecesOf(game, game.turn).length},${piecesOf(game, nextSeat(game, game.turn)).length}`];

/**
 * What an NPC does when a game waits on them.
 * @param {Game} game
 * @param {object} options
 * @param {number} [options.clarity] An even match, for an NPC deleted since.
 * @param {Hands|null} [options.hands] What is in the hands they pick from, for when they read them.
 * @param {() => number} [options.random]
 * @returns {{move: string, piece?: string, extras?: number[], hands?: Hands, choice?: string}|null}
 *   A move as actions/seerbones.js takes it, or null where the game waits on nobody.
 */
export function npcMove(game, { clarity = EVEN, hands = null, random = Math.random }) {
	const seat = waitingOn(game);
	if (seat === null) return null;
	const { reads, favours, gambles } = habitsOf(clarity);
	const chance = (odds) => random() < odds;
	const oneOf = (list) => list[Math.floor(random() * list.length)];
	/** Some of a list, no two the same. */
	const some = (list, count) => shuffled(list, random).slice(0, count);

	if (game.phase === "killer") return { move: "killer", piece: oneOf(PIECES) };
	if (game.phase === "deal") return { move: "deal", extras: some([...game.seats.keys()], spare(game)) };

	if (game.phase === "hide") {
		const hand = chance(favours) ? favouredHand(game.seats[seat]) : oneOf(HANDS);
		const all = hideable(game);
		if (game.kind === "hunter") {
			const others = all.filter((piece) => piece !== game.killer);
			const piece = !others.length || chance(hunterOdds(game)[0]) ? game.killer : oneOf(others);
			return { move: "hide", hands: /** @type {Hands} */ ({ [hand]: [piece], [otherHand(hand)]: [] }) };
		}
		// Up to half of them in the other hand, unless they risk the lot, as anybody with one piece must.
		const few = all.length === 1 || chance(gambles) ? [] : some(all, 1 + Math.floor(random() * Math.floor(all.length / 2)));
		return { move: "hide", hands: /** @type {Hands} */ ({ [hand]: all.filter((piece) => !few.includes(piece)), [otherHand(hand)]: few }) };
	}

	const mayDeclare = game.kind === "hunter" && !killerAlone(game);
	if (hands && chance(reads)) {
		if (mayDeclare && HANDS.some((hand) => hands[hand].includes(game.killer))) return { move: "open", choice: "declare" };
		if (hands.left.length !== hands.right.length) return { move: "open", choice: hands.left.length > hands.right.length ? "left" : "right" };
	} else if (mayDeclare && chance(hunterOdds(game)[1])) return { move: "open", choice: "declare" };
	return { move: "open", choice: oneOf(HANDS) };
}
