import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BOOK_PRINTS } from "../../module/rules/book-prints.js";
import { CARD_MS, FIRST_CARD_MS, LONGEST_MS, PAUSE_CARDS, cardFor, firstTurn, nextTurn, turnAt, untilNextTurn, wordsKey } from "../../module/rules/pause-rules.js";

const lang = JSON.parse(readFileSync(new URL("../../languages/en.json", import.meta.url), "utf8")).bastionland;

/** A time of day at the very start of a turn. */
const START = 60_000_000 * CARD_MS;

describe("the cards", () => {
	it("each has a heading of the system's own and words to be read from the Basic Rules page", () => {
		expect(Object.keys(lang.pauseRules.cards)).toEqual([...PAUSE_CARDS]);
		for (const id of PAUSE_CARDS) {
			expect(lang.pauseRules.cards[id].title, id).toBeTruthy();
			expect(BOOK_PRINTS[wordsKey(id)]?.[0], id).toBe(8);
		}
	});
});

describe("cardFor", () => {
	it("deals every card once before any comes round again", () => {
		for (const deck of [0, 1, 4_600_000]) {
			const dealt = PAUSE_CARDS.map((_id, index) => cardFor((deck * PAUSE_CARDS.length) + index));
			expect([...dealt].sort()).toEqual([...PAUSE_CARDS].sort());
		}
	});

	it("shuffles each deck afresh", () => {
		const deck = (number) => PAUSE_CARDS.map((_id, index) => cardFor((number * PAUSE_CARDS.length) + index)).join();
		expect(new Set([1, 2, 3, 4, 5].map(deck)).size).toBe(5);
	});

	it("never shows the same card twice running, from one deck to the next either", () => {
		for (const cards of [PAUSE_CARDS, PAUSE_CARDS.slice(0, 3)]) {
			for (let turn = 1; turn < 3000; turn++) expect(cardFor(turn, cards)).not.toBe(cardFor(turn - 1, cards));
		}
	});

	it("has none to show when no words were read", () => {
		expect(cardFor(5, [])).toBeNull();
	});
});

describe("the turns", () => {
	it("last as long as each other", () => {
		expect(turnAt(START)).toBe(60_000_000);
		expect(turnAt(START + CARD_MS - 1)).toBe(60_000_000);
		expect(turnAt(START + CARD_MS)).toBe(60_000_001);
		expect(untilNextTurn(60_000_000, START + 1000)).toBe(CARD_MS - 1000);
	});

	it("hold a card tapped ahead for no longer than the table takes to catch up a card", () => {
		expect(untilNextTurn(60_000_001, START + 1000)).toBe((2 * CARD_MS) - 1000);
		expect(untilNextTurn(60_000_009, START)).toBe(LONGEST_MS);
	});

	it("follow on with a different card, however long the last was up", () => {
		for (const cards of [PAUSE_CARDS, PAUSE_CARDS.slice(0, 3)]) {
			for (let later = 0; later < 200; later++) {
				const next = nextTurn(60_000_000, START + (later * CARD_MS), cards);
				expect(cardFor(next, cards)).not.toBe(cardFor(60_000_000, cards));
				expect(next - Math.max(60_000_001, 60_000_000 + later)).toBeLessThanOrEqual(1);
			}
		}
	});

	it("open a pause on a card with time left to read it", () => {
		for (let into = 0; into < CARD_MS; into += 500) {
			const now = START + into;
			const left = untilNextTurn(firstTurn(now), now);
			expect(left).toBeGreaterThanOrEqual(FIRST_CARD_MS);
			expect(left).toBeLessThanOrEqual(CARD_MS + FIRST_CARD_MS);
		}
	});
});
