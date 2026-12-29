import { describe, expect, it } from "vitest";
import { createRandom } from "../../module/rules/random.js";
import { PIECES, closeHands, deal, nameKiller, newGame, openHands, piecesOf, readHands, waitingOn } from "../../module/rules/seerbones.js";
import { HUNTER_ODDS, favouredHand, habitsOf, npcMove } from "../../module/rules/seerbones-npc.js";

/** How an NPC plays Seerbones by their Clarity. */

const seat = (name) => ({ userId: "gm", actorId: name, name, img: "", auto: true });
const table = (kind, count) => newGame(["a", "b", "c", "d", "e"].slice(0, count).map(seat), { id: "g", kind });
const hunt = (held = {}) => ({ ...nameKiller(table("hunter", 2), "acorn"), held: { ...Object.fromEntries(PIECES.map((piece) => [piece, null])), ...held } });
const left = (...pieces) => ({ left: pieces, right: [] });

/** The same tosses every run. */
const tosses = (seed) => createRandom(seed).float;

/** Make a move as actions/seerbones.js does. */
function make(game, { move, ...data }, hands) {
	if (move === "killer") return nameKiller(game, data.piece);
	if (move === "deal") return deal(game, data.extras);
	return move === "hide" ? closeHands(game, data.hands) : openHands(game, hands, data.choice);
}

/** Play a game out between NPCs of these Clarities. */
function playOut(kind, clarities, random) {
	let game = table(kind, clarities.length);
	let hands = null;
	for (let moves = 0; moves < 2000 && game.phase !== "over"; moves++) {
		const move = npcMove(game, { clarity: clarities[waitingOn(game)], hands: game.phase === "pick" ? hands : null, random });
		if (move.move === "hide") hands = readHands(game, move.hands);
		game = make(game, move, hands);
		// Thrown, not expected: an expect for each of thousands of moves takes longer than playing them.
		if (!game) throw new Error(`Not a move the rules allow: ${JSON.stringify(move)}`);
	}
	return game;
}

const share = (count, test) => Array.from({ length: count }, (_each, index) => test(index)).filter(Boolean).length / count;

describe("what Clarity does", () => {
	it("plays an even game at 10, reads hands above it, and falls into habits below", () => {
		expect(habitsOf(10)).toMatchObject({ reads: 0, favours: 0 });
		expect(habitsOf(19)).toMatchObject({ reads: 0.45, favours: 0 });
		expect(habitsOf(2)).toMatchObject({ reads: 0, favours: 0.8 });
		// Whatever it's raised or lost to, they're odds, and the lot is always risked sometimes.
		for (const clarity of [0, 5, 10, 19, 40]) {
			for (const odds of Object.values(habitsOf(clarity))) expect(odds >= 0 && odds <= 1).toBe(true);
			expect(habitsOf(clarity).gambles).toBeGreaterThanOrEqual(0.15);
		}
	});

	it("favours the same hand in every game", () => {
		expect(favouredHand({ actorId: "wat", name: "Wat" })).toBe(favouredHand({ actorId: "wat", name: "Old Wat" }));
		const random = tosses(1);
		const hand = favouredHand(seat("a"));
		for (let turn = 0; turn < 20; turn++) expect(npcMove(hunt(), { clarity: 0, random }).hands[hand]).toHaveLength(1);
	});

	it("declares a killer it sees, and picks the fuller hand", () => {
		const seen = { clarity: 30, random: () => 0 };
		const closed = closeHands(hunt(), left("acorn"));
		expect(npcMove(closed, { ...seen, hands: left("acorn") })).toEqual({ move: "open", choice: "declare" });
		expect(npcMove(closed, { ...seen, hands: { left: [], right: ["bone"] } })).toEqual({ move: "open", choice: "right" });
		// The killer counts as any other piece once it's alone.
		const alone = closeHands(hunt({ bone: 0, shell: 0, ring: 1, die: 1 }), left("acorn"));
		expect(npcMove(alone, { ...seen, hands: { left: [], right: ["acorn"] } })).toEqual({ move: "open", choice: "right" });
	});

	it("knows nothing of a closed hand at 10 or less", () => {
		const closed = closeHands(hunt(), left("bone"));
		for (const clarity of [2, 10]) {
			const pick = (hands) => Array.from({ length: 50 }, (_each, index) => npcMove(closed, { clarity, hands, random: tosses(index) }));
			expect(pick(left("bone"))).toEqual(pick({ left: [], right: ["acorn"] }));
		}
	});
});

describe("the odds of the hunter's game", () => {
	it("leave nobody anything to gain by playing otherwise", () => {
		const at = (own, other) => `${own},${other}`;
		const worth = Object.fromEntries([...Object.keys(HUNTER_ODDS), "4,0", "3,1", "2,2", "1,3", "0,4"].map((key) => [key, 0.5]));
		const most = (own, other) => (own > other ? 1 : 0);
		const outcomes = (own, other) => {
			const kept = 1 - worth[at(other, own + 1)];
			return { guessed: (1 - worth[at(other + 1, own)] + kept) / 2, kept, killer: 0.5 + (1 - worth[at(other, own)]) / 2 };
		};
		// How often whoever hides wins with both playing these odds, settled by going round until it holds still.
		for (let round = 0; round < 300; round++) {
			for (const key of Object.keys(worth)) {
				const [own, other] = key.split(",").map(Number);
				if (!HUNTER_ODDS[key]) worth[key] = (most(own + 1, other) + most(own, other + 1)) / 2;
				else {
					const [hide, declare] = HUNTER_ODDS[key];
					const { guessed, kept, killer } = outcomes(own, other);
					worth[key] = (1 - hide) * ((1 - declare) * guessed + declare * kept) + hide * (1 - declare) * killer;
				}
			}
		}
		for (const [key, [hide, declare]] of Object.entries(HUNTER_ODDS)) {
			const [own, other] = key.split(",").map(Number);
			const { guessed, kept, killer } = outcomes(own, other);
			// Neither hiding one thing always, nor guessing or declaring always, does better by more than a hundredth.
			expect(Math.max((1 - declare) * guessed + declare * kept, (1 - declare) * killer)).toBeLessThan(worth[key] + 0.01);
			expect(Math.min((1 - hide) * guessed + hide * killer, (1 - hide) * kept)).toBeGreaterThan(worth[key] - 0.01);
		}
	});
});

describe("games between NPCs", () => {
	it("are played by the rules to an end, whoever and however many sit down", () => {
		const random = tosses(7);
		for (let game = 0; game < 40; game++) {
			for (const [kind, clarities] of [["hunter", [2, 19]], ["apprentice", [19, 19]], ["apprentice", [2, 10, 19]], ["apprentice", [0, 5, 10, 15, 19]]]) {
				const over = playOut(kind, clarities, random);
				expect(over.phase).toBe("over");
				if (kind === "apprentice") expect(piecesOf(over, over.winner)).toEqual(PIECES);
			}
		}
	});

	it("go more often to whoever has the higher Clarity", () => {
		const random = tosses(11);
		for (const kind of ["hunter", "apprentice"]) {
			// By turns first and second, since going first is worth something.
			const wins = share(600, (index) => playOut(kind, index % 2 ? [19, 10] : [10, 19], random).winner === (index % 2 ? 0 : 1));
			expect(wins).toBeGreaterThan(0.6);
			expect(wins).toBeLessThan(0.9);
		}
	});
});
