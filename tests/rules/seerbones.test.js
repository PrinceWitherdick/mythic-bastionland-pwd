import { describe, expect, it } from "vitest";
import {
	GAMES, PIECES, answer, asGame, closeHands, deal, giveUp, hideAgain, hideable, inPlay, killerAlone, nameKiller, newGame, nextSeat, openHands, piecesOf,
	readHands, spare, unclaimed, waitingOn
} from "../../module/rules/seerbones.js";

/** Seerbones, from the author's blog: the hunter's game and the smith's apprentice's. */

const seat = (userId) => ({ userId, actorId: null, name: userId.toUpperCase(), img: "" });
const asked = (kind, count) => newGame(["a", "b", "c", "d", "e"].slice(0, count).map(seat), { id: "g", kind });
/** A game everybody has said yes to. */
const begun = (kind, count) => Array.from({ length: count - 1 }, (_each, index) => index + 1).reduce((game, index) => answer(game, index), asked(kind, count));
const left = (...pieces) => ({ left: pieces, right: [] });
/** A hunter's game with the acorn the killer. */
const hunt = () => nameKiller(begun("hunter", 2), "acorn");
/** One turn: the piece goes in the left hand. */
const turn = (game, piece, choice) => openHands(closeHands(game, left(piece)), left(piece), choice);
/** The apprentice's game between two, the first with three. */
const split = () => deal(begun("apprentice", 2), [0]);

describe("getting up a game", () => {
	it("takes two for the hunter's, and two to five for the apprentice's", () => {
		expect(GAMES).toEqual({ hunter: 2, apprentice: 5 });
		expect(asked("hunter", 1)).toBeNull();
		expect(asked("hunter", 3)).toBeNull();
		expect(asked("apprentice", 5).seats).toHaveLength(5);
		expect(asked("toString", 2)).toBeNull();
	});

	it("waits until everybody asked has answered", () => {
		const one = answer(asked("apprentice", 3), 1, [{ name: "Brand" }]);
		expect(one).toMatchObject({ phase: "asked", seats: [{ ready: true }, { ready: true, name: "Brand" }, { ready: false }] });
		expect(answer(one, 1)).toBeNull();
		// The one who won't play leaves the rest to it.
		const two = answer(one, 2, []);
		expect(two).toMatchObject({ phase: "deal" });
		expect(two.seats).toHaveLength(2);
	});

	it("begins at once with nobody to ask, and takes several for one asked, if there's room", () => {
		expect(newGame([seat("a"), { ...seat("a"), auto: true }], { id: "g", kind: "hunter" })).toMatchObject({ phase: "killer", seats: [{ auto: false }, { auto: true }] });
		const two = answer(asked("apprentice", 2), 1, [{ name: "Wat", auto: true }, { name: "Moll", auto: true }]);
		expect(two.phase).toBe("deal");
		expect(two.seats.map(({ name, userId, ready, auto }) => [name, userId, ready, auto])).toEqual([["A", "a", true, false], ["Wat", "b", true, true], ["Moll", "b", true, true]]);
		expect(answer(asked("hunter", 2), 1, [{}, {}])).toBeNull();
	});

	it("is off where nobody is left to play", () => {
		expect(answer(asked("hunter", 2), 1, [])).toBe("off");
		expect(giveUp(asked("apprentice", 3), 0)).toBe("off");
	});

	it("knows a game from anything else the world might hold", () => {
		expect(asGame({})).toBeNull();
		expect(asGame(null)).toBeNull();
		const game = hunt();
		expect(asGame(JSON.parse(JSON.stringify(game)))).toEqual(game);
	});
});

describe("the hunter's game", () => {
	it("has whoever's set it is name the killer, and hide first", () => {
		const game = begun("hunter", 2);
		expect([game.phase, waitingOn(game)]).toEqual(["killer", 0]);
		expect(nameKiller(game, "tooth")).toBeNull();
		expect(hunt()).toMatchObject({ phase: "hide", killer: "acorn", turn: 0 });
	});

	it("takes one unclaimed piece in a hand, and never says which", () => {
		const game = hunt();
		expect(readHands(game, left())).toBeNull();
		expect(readHands(game, left("bone", "shell"))).toBeNull();
		expect(readHands(game, left("tooth"))).toBeNull();
		expect(readHands(game, { left: ["bone"] })).toBeNull();
		const closed = closeHands(game, left("bone"));
		expect(waitingOn(closed)).toBe(1);
		// Closed on the bone or on the killer, the game every browser reads is the same.
		expect(closed).toEqual(closeHands(game, { left: [], right: ["acorn"] }));
	});

	it("gives a piece found to whoever guessed, and one missed to whoever hid it", () => {
		const found = turn(hunt(), "bone", "left");
		expect(found).toMatchObject({ phase: "hide", turn: 1, held: { bone: 1 }, last: { outcome: "found" } });
		const missed = turn(hunt(), "bone", "right");
		expect(missed).toMatchObject({ turn: 1, held: { bone: 0 }, last: { outcome: "missed" } });
	});

	it("puts the killer back when it's found, and ends with the hider winning when it's missed", () => {
		const found = turn(hunt(), "acorn", "left");
		expect(found).toMatchObject({ phase: "hide", last: { outcome: "foundKiller" } });
		expect(unclaimed(found)).toEqual(PIECES);
		expect(turn(hunt(), "acorn", "right")).toMatchObject({ phase: "over", winner: 0, how: "killer" });
	});

	it("ends with whoever declared the killer rightly winning, and costs them the piece when wrong", () => {
		expect(turn(hunt(), "acorn", "declare")).toMatchObject({ phase: "over", winner: 1, how: "killer", last: { outcome: "declaredKiller" } });
		expect(turn(hunt(), "ring", "declare")).toMatchObject({ phase: "hide", held: { ring: 0 }, last: { outcome: "declaredWrong" } });
	});

	it("counts the killer as any other piece once it's the last, and the most pieces win", () => {
		// The first finds two and loses none; the second finds two.
		let game = hunt();
		for (const piece of ["bone", "shell", "ring", "die"]) game = turn(game, piece, "left");
		expect(killerAlone(game)).toBe(true);
		expect(hideable(game)).toEqual(["acorn"]);
		const last = turn(game, "acorn", "right");
		expect(last).toMatchObject({ phase: "over", how: "most", winner: 0, held: { acorn: 0 }, last: { outcome: "missed" } });
		expect(turn(game, "acorn", "left")).toMatchObject({ how: "most", winner: 1 });
	});

	it("goes to the other when one gives up", () => {
		expect(giveUp(hunt(), 0)).toMatchObject({ phase: "over", winner: 1, how: "gaveUp" });
		expect(giveUp(begun("hunter", 2), 1)).toMatchObject({ phase: "over", winner: 0 });
	});
});

describe("the apprentice's game", () => {
	it("deals the pieces as evenly as they go, those over to whoever the set's owner says", () => {
		expect([2, 3, 4].map((count) => spare(begun("apprentice", count)))).toEqual([1, 2, 1]);
		const three = begun("apprentice", 3);
		expect(deal(three, [0])).toBeNull();
		expect(deal(three, [1, 1])).toBeNull();
		expect(deal(three, [0, 7])).toBeNull();
		const dealt = deal(three, [0, 2]);
		expect([0, 1, 2].map((index) => piecesOf(dealt, index).length)).toEqual([2, 1, 2]);
	});

	it("needs no dealing between five", () => {
		const five = begun("apprentice", 5);
		expect(five.phase).toBe("hide");
		expect([0, 1, 2, 3, 4].map((index) => piecesOf(five, index).length)).toEqual([1, 1, 1, 1, 1]);
	});

	it("has every piece of theirs split however they like, all in one hand among them", () => {
		const game = split();
		const [one, two, three] = piecesOf(game, 0);
		expect(readHands(game, left(one, two))).toBeNull();
		expect(readHands(game, { left: [one], right: [two, three] })).not.toBeNull();
		expect(readHands(game, left(one, two, three))).not.toBeNull();
		expect(readHands(game, left(one, two, three, piecesOf(game, 1)[0]))).toBeNull();
	});

	it("gives whoever picks a hand all that's in it, and the turn", () => {
		const game = split();
		const [one, two, three] = piecesOf(game, 0);
		const hands = { left: [one], right: [two, three] };
		const next = openHands(closeHands(game, hands), hands, "right");
		expect([0, 1].map((index) => piecesOf(next, index).length)).toEqual([1, 4]);
		expect(next).toMatchObject({ turn: 1, phase: "hide", last: { outcome: "took" } });
		const none = openHands(closeHands(game, left(one, two, three)), left(one, two, three), "right");
		expect(none).toMatchObject({ turn: 1, last: { outcome: "empty" } });
		expect(openHands(closeHands(game, hands), hands, "declare")).toBeNull();
	});

	it("passes over whoever has no pieces, and ends with the last who has any", () => {
		let game = begun("apprentice", 5);
		const all = (now) => left(...piecesOf(now, now.turn));
		const take = (now) => openHands(closeHands(now, all(now)), all(now), "left");
		game = take(game);
		expect(inPlay(game, 0)).toBe(false);
		expect(waitingOn(game)).toBe(1);
		game = take(take(take(game)));
		expect(game).toMatchObject({ phase: "over", how: "last", winner: 4 });
		expect(piecesOf(game, 4)).toEqual(PIECES);
	});

	it("passes the pieces of whoever gives up to the next, and has closed hands closed again", () => {
		const game = deal(begun("apprentice", 3), [0, 1]);
		const mine = left(...piecesOf(game, 0));
		const closed = closeHands(game, mine);
		const next = giveUp(closed, 2);
		expect(next).toMatchObject({ phase: "hide", turn: 0 });
		expect(piecesOf(next, 0)).toHaveLength(3);
		expect(nextSeat(next, 1)).toBe(0);
		// Whoever's hands they were gives up: the next hides.
		expect(giveUp(closed, 0)).toMatchObject({ phase: "hide", turn: 1 });
		expect(giveUp(giveUp(closed, 0), 1)).toMatchObject({ phase: "over", winner: 2, how: "gaveUp" });
	});

	it("leaves closed hands be when somebody already out leaves", () => {
		let game = begun("apprentice", 5);
		const all = left(...piecesOf(game, 0));
		game = openHands(closeHands(game, all), all, "left");
		const closed = closeHands(game, left(...piecesOf(game, 1)));
		expect(giveUp(closed, 0)).toMatchObject({ phase: "pick", step: closed.step });
	});

	it("is dealt among those who stay when one gives up before the deal", () => {
		const two = giveUp(begun("apprentice", 3), 2);
		expect([two.phase, two.seats.length, spare(two)]).toEqual(["deal", 2, 1]);
	});
});

describe("a move on an older board", () => {
	it("can be told by its step, which goes up with every change", () => {
		const game = hunt();
		const closed = closeHands(game, left("bone"));
		expect(closed.step).toBe(game.step + 1);
		expect(hideAgain(closed)).toMatchObject({ phase: "hide", step: closed.step + 1 });
		expect(closeHands(closed, left("bone"))).toBeNull();
		expect(openHands(game, left("bone"), "left")).toBeNull();
	});
});
