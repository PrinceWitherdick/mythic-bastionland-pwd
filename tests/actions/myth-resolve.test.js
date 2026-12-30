import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../module/actions/myth-notes.js", () => ({ editMythNote: vi.fn(async () => {}), getMythNotes: vi.fn(() => ({ version: 1, myths: {} })) }));
vi.mock("../../module/actions/season-log.js", () => ({ recordMythCompleted: vi.fn(async () => {}), forgetMythCompleted: vi.fn(async () => {}) }));
vi.mock("../../module/actions/timeline-events.js", () => ({ timelineMythCompleted: vi.fn(async () => {}), timelineMythUndone: vi.fn(async () => {}) }));
vi.mock("../../module/ask-gm.js", () => ({ askActiveGM: vi.fn(async () => false) }));
vi.mock("../../module/gm-asker.js", () => ({ gmAsker: (context) => context?.user ?? null }));
vi.mock("../../module/actions/glory.js", () => ({ awardGloryTo: vi.fn(), takeBackGlory: vi.fn(async () => []) }));
vi.mock("../../module/actions/gm-toolkit.js", () => ({ rollFreeMyth: vi.fn() }));
vi.mock("../../module/actions/realm.js", () => ({ editRealm: vi.fn(async () => true), getRealm: vi.fn(), isRealmScene: vi.fn(() => true) }));
vi.mock("../../module/actions/solo.js", () => ({ keptFromMe: () => false }));
vi.mock("../../module/book-art/art-index.js", () => ({ loadArtIndex: async () => null, mythLookup: () => ({ name: "The Wyvern", page: 33, entry: null }), pageNote: () => null }));
vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => {}), registerCardButtons: vi.fn(), t: (key) => key, warn: vi.fn() }));
vi.mock("../../module/actions/hex-names.js", () => ({ hexLabel: () => "0304" }));
vi.mock("../../module/chat/hex-target.js", () => ({ hexTarget: () => ({ label: "0304" }) }));

const { awardMythGlory, registerMythClaims, registerReplaceMyth, resolveMyth, unresolveMyth } = await import("../../module/actions/myth-resolve.js");
const { editMythNote, getMythNotes } = await import("../../module/actions/myth-notes.js");
const { forgetMythCompleted, recordMythCompleted } = await import("../../module/actions/season-log.js");
const { timelineMythCompleted, timelineMythUndone } = await import("../../module/actions/timeline-events.js");
const { askActiveGM } = await import("../../module/ask-gm.js");
const { awardGloryTo, takeBackGlory } = await import("../../module/actions/glory.js");
const { rollFreeMyth } = await import("../../module/actions/gm-toolkit.js");
const { editRealm, getRealm } = await import("../../module/actions/realm.js");
const { postCard, registerCardButtons, warn } = await import("../../module/chat/cards.js");
const { emptyMythNotes, withMythNote } = await import("../../module/rules/myth-notes.js");
const { emptyRealm } = await import("../../module/rules/realm.js");
const { realmGeometry } = await import("../../module/rules/realm-geometry.js");

const scene = { id: "s1", name: "The Vale" };
const myth = { number: 3, d6: 2, d12: 7, hex: { col: 3, row: 4 } };
const calls = (fn) => vi.mocked(fn).mock.calls;

beforeEach(() => {
	vi.clearAllMocks();
	// Kept as the Realm keeps them, so a Myth marked resolved reads as resolved.
	let notes = emptyMythNotes();
	vi.mocked(getMythNotes).mockImplementation(() => notes);
	vi.mocked(editMythNote).mockImplementation(async (_scene, which, changes) => {
		notes = withMythNote(notes, which, changes);
	});
	globalThis.game = { user: { isGM: true }, actors: new Map(), scenes: new Map([["s1", scene]]) };
});

describe("a Myth resolved", () => {
	it("is marked, kept in the Season's record, and written on the Timeline with the Knights given Glory", async () => {
		const knight = { id: "k1" };
		expect(await resolveMyth(scene, myth, { name: "The Hollow Bell", note: "Ended at dusk.", award: async () => [knight] })).toBe(true);
		// Marked resolved before the Glory is asked about, then who gained it kept with it.
		expect(calls(editMythNote)).toEqual([[scene, myth, { note: "Ended at dusk.", resolved: true, glory: [] }], [scene, myth, { glory: ["k1"] }]]);
		expect(calls(recordMythCompleted)).toEqual([[{ id: "s1.3.2-7", name: "The Hollow Bell" }]]);
		expect(calls(timelineMythCompleted)).toEqual([[{ scene, completedId: "s1.3.2-7", name: "The Hollow Bell", knights: [knight] }]]);
	});

	it("leaves its note alone when none is given, and goes on the Timeline though nobody took Glory", async () => {
		await resolveMyth(scene, myth, { name: "The Hollow Bell", award: async () => null });
		expect(calls(editMythNote)).toEqual([[scene, myth, { resolved: true, glory: [] }]]);
		expect(calls(timelineMythCompleted)[0][0].knights).toEqual([]);
	});

	it("is marked resolved before anyone is asked who gains its Glory", async () => {
		let resolvedFirst = false;
		await resolveMyth(scene, myth, {
			name: "The Hollow Bell",
			award: async () => {
				resolvedFirst = calls(editMythNote).some(([, , changes]) => changes.resolved === true);
				return [];
			}
		});
		expect(resolvedFirst).toBe(true);
	});

	it("gives its Glory once, however often it's pressed while the window is open (p6)", async () => {
		let answer;
		const award = vi.fn(() => new Promise((resolve) => (answer = resolve)));
		const first = resolveMyth(scene, myth, { name: "The Hollow Bell", award });
		await vi.waitFor(() => expect(award).toHaveBeenCalledTimes(1));
		expect(await resolveMyth(scene, myth, { name: "The Hollow Bell", award })).toBe(false);
		expect(warn).toHaveBeenCalledWith("gmToolkit.myths.alreadyResolved");
		answer([{ id: "k1" }]);
		expect(await first).toBe(true);
		expect(award).toHaveBeenCalledTimes(1);
		expect(recordMythCompleted).toHaveBeenCalledTimes(1);
	});

	it("keeps nobody's name, and offers the Glory back, when it's unresolved while the window is open", async () => {
		const knight = { id: "k1" };
		const award = async () => {
			// Another Referee presses Unresolve meanwhile, with no Glory yet to take back.
			await unresolveMyth(scene, myth);
			return [knight];
		};
		await resolveMyth(scene, myth, { name: "The Hollow Bell", award });
		expect(calls(editMythNote).some(([, , changes]) => changes.glory?.length)).toBe(false);
		expect(calls(takeBackGlory)).toEqual([["myth", [knight]]]);
		expect(calls(timelineMythCompleted)[0][0].knights).toEqual([]);
	});

	it("asks nothing when another Referee has resolved it already", async () => {
		vi.mocked(getMythNotes).mockReturnValue(withMythNote(emptyMythNotes(), myth, { resolved: true }));
		const award = vi.fn(async () => []);
		expect(await resolveMyth(scene, myth, { name: "The Hollow Bell", award })).toBe(false);
		expect(award).not.toHaveBeenCalled();
		expect(editMythNote).not.toHaveBeenCalled();
		expect(timelineMythCompleted).not.toHaveBeenCalled();
	});
});

describe("a resolved Myth's Glory given afterwards", () => {
	it("is kept with the Myth, so Unresolve can take it back", async () => {
		vi.mocked(getMythNotes).mockReturnValue(withMythNote(emptyMythNotes(), myth, { resolved: true }));
		const knight = { id: "k1" };
		expect(await awardMythGlory(scene, myth, async () => [knight])).toEqual([knight]);
		expect(calls(editMythNote)).toEqual([[scene, myth, { glory: ["k1"] }]]);
		// Nothing else of resolving it is done again.
		expect(recordMythCompleted).not.toHaveBeenCalled();
		expect(timelineMythCompleted).not.toHaveBeenCalled();
	});

	it("gives none for a Myth not resolved, or one whose Glory was given", async () => {
		const award = vi.fn(async () => [{ id: "k1" }]);
		expect(await awardMythGlory(scene, myth, award)).toEqual([]);
		vi.mocked(getMythNotes).mockReturnValue(withMythNote(emptyMythNotes(), myth, { resolved: true, glory: ["k2"] }));
		expect(await awardMythGlory(scene, myth, award)).toEqual([]);
		expect(award).not.toHaveBeenCalled();
		expect(warn).toHaveBeenCalledWith("gmToolkit.myths.gloryGiven");
	});

	it("opens one window at a time, and is the Referee's alone", async () => {
		vi.mocked(getMythNotes).mockReturnValue(withMythNote(emptyMythNotes(), myth, { resolved: true }));
		let answer;
		const award = vi.fn(() => new Promise((resolve) => (answer = resolve)));
		const first = awardMythGlory(scene, myth, award);
		await vi.waitFor(() => expect(award).toHaveBeenCalledTimes(1));
		expect(await awardMythGlory(scene, myth, award)).toEqual([]);
		answer([]);
		expect(await first).toEqual([]);
		expect(editMythNote).not.toHaveBeenCalled();
		game.user.isGM = false;
		expect(await awardMythGlory(scene, myth, award)).toEqual([]);
		expect(award).toHaveBeenCalledTimes(1);
	});
});

describe("two Referees pressing at once (p6)", () => {
	const knight = { id: "k1" };
	const referee = { user: { isGM: true } };

	/** The query as the active GM's browser answers it. */
	const answers = () => {
		globalThis.CONFIG = { queries: {} };
		registerMythClaims();
		return Object.values(CONFIG.queries)[0];
	};

	beforeEach(() => {
		game.users = { activeGM: { isSelf: true } };
	});

	it("has the active GM's browser keep who resolved it, so only one is asked about its Glory", async () => {
		const answer = answers();
		const asked = { sceneId: "s1", myth: { number: 3, d6: 2, d12: 7 } };
		const award = vi.fn(async () => []);
		const [mine, theirs] = await Promise.all([resolveMyth(scene, myth, { name: "The Hollow Bell", award }), answer(asked, referee)]);
		expect([mine, theirs]).toEqual([true, "taken"]);
		expect(await answer(asked, { user: { isGM: false } })).toBe(false);
	});

	it("opens no window on another Referee's browser where the active GM's says it's taken", async () => {
		game.users.activeGM = { isSelf: false };
		vi.mocked(askActiveGM).mockResolvedValueOnce("taken");
		const award = vi.fn(async () => []);
		expect(await resolveMyth(scene, myth, { name: "The Hollow Bell", award })).toBe(false);
		expect(award).not.toHaveBeenCalled();
		expect(editMythNote).not.toHaveBeenCalled();
	});

	it("resolves it all the same when the active GM's browser never answers", async () => {
		game.users.activeGM = { isSelf: false };
		expect(await resolveMyth(scene, myth, { name: "The Hollow Bell", award: async () => [] })).toBe(true);
	});

	it("gives a resolved Myth's Glory once, though both have the window open", async () => {
		vi.mocked(getMythNotes)().myths[3] = withMythNote(emptyMythNotes(), myth, { resolved: true }).myths[3];
		const given = [];
		vi.mocked(awardGloryTo).mockImplementation(async (_key, { mayGive }) => {
			// The other Referee gives it while this window is open.
			expect(await answers()({ sceneId: "s1", myth, glory: ["k2"] }, referee)).toBe("yours");
			if (!(await mayGive([knight]))) return null;
			given.push(knight);
			return { knights: [knight] };
		});
		expect(await awardMythGlory(scene, myth)).toEqual([]);
		expect(given).toEqual([]);
		expect(warn).toHaveBeenCalledWith("gmToolkit.myths.gloryGiven");
	});
});

describe("a Myth unresolved", () => {
	it("comes out of the Season's record and off the Timeline", async () => {
		await unresolveMyth(scene, myth);
		expect(calls(editMythNote)).toEqual([[scene, myth, { resolved: false }]]);
		expect(calls(forgetMythCompleted)).toEqual([["s1.3.2-7"]]);
		expect(calls(timelineMythUndone)).toEqual([["s1.3.2-7"]]);
	});

	it("offers to take back the Glory it gave, from those still in the world", async () => {
		const knight = { id: "k1" };
		game.actors.set("k1", knight);
		vi.mocked(getMythNotes).mockReturnValue(withMythNote(emptyMythNotes(), myth, { resolved: true, glory: ["k1", "gone"] }));
		await unresolveMyth(scene, myth);
		expect(calls(takeBackGlory)).toEqual([["myth", [knight]]]);
	});

	it("asks nothing when nobody was given Glory for it", async () => {
		vi.mocked(getMythNotes).mockReturnValue(withMythNote(emptyMythNotes(), myth, { resolved: true }));
		await unresolveMyth(scene, myth);
		expect(takeBackGlory).not.toHaveBeenCalled();
	});
});

describe("the Season card's Replace button", () => {
	const handler = () => {
		registerReplaceMyth();
		return calls(registerCardButtons)[0][0].handler;
	};
	const button = { dataset: { replaceMyth: "3", replaceMythScene: "s1" } };

	it("rolls a new Myth in the resolved one's hex, under its number, with no Omens met", async () => {
		vi.mocked(getRealm).mockReturnValue({ realm: { myths: [{ ...myth, omen: 4 }] } });
		vi.mocked(getMythNotes).mockReturnValue(withMythNote(emptyMythNotes(), myth, { resolved: true }));
		vi.mocked(rollFreeMyth).mockResolvedValue({ d6: 5, d12: 9, rolls: [] });
		const placed = vi.fn((realm) => realm);
		vi.mocked(editRealm).mockImplementation(async (_scene, edit) => {
			const g = realmGeometry({ cols: 12, rows: 12 });
			placed(edit({ ...emptyRealm(g), myths: [{ ...myth, id: "t3", omen: 4, revealed: false }] }, g));
			return true;
		});
		expect(await handler()(button)).toBe(true);
		const after = placed.mock.calls[0][0];
		expect(after.myths).toEqual([expect.objectContaining({ number: 3, d6: 5, d12: 9, omen: 0, hex: myth.hex })]);
		expect(vi.mocked(postCard).mock.calls.at(-1)[2]).toMatchObject({ title: "gmToolkit.myths.newMythTitle", target: { label: "0304" }, tagline: "3. The Wyvern" });
	});

	it("finds the Myth by its Tile, whatever its number is now, and never one that has taken its number", async () => {
		const moved = { ...myth, id: "t3", number: 5 };
		const other = { ...myth, id: "t5", number: 3, d6: 6, d12: 1, hex: { col: 9, row: 9 } };
		const named = { dataset: { ...button.dataset, replaceMythId: "t3" } };
		vi.mocked(getRealm).mockReturnValue({ realm: { myths: [moved, other] } });
		// Both are resolved, so the number alone would replace the other.
		vi.mocked(getMythNotes).mockReturnValue(withMythNote(withMythNote(emptyMythNotes(), moved, { resolved: true }), other, { resolved: true }));
		vi.mocked(rollFreeMyth).mockResolvedValue({ d6: 5, d12: 9, rolls: [] });
		const placed = vi.fn();
		vi.mocked(editRealm).mockImplementation(async (_scene, edit) => {
			const g = realmGeometry({ cols: 12, rows: 12 });
			placed(edit({ ...emptyRealm(g), myths: [moved, other] }, g));
			return true;
		});
		expect(await handler()(named)).toBe(true);
		const after = placed.mock.calls[0][0].myths;
		expect(after.find((candidate) => candidate.number === 5)).toMatchObject({ d6: 5, d12: 9, hex: myth.hex });
		expect(after.find((candidate) => candidate.number === 3)).toMatchObject({ d6: 6, d12: 1 });
	});

	it("rolls nothing for a Myth no longer resolved, or already replaced", async () => {
		vi.mocked(getRealm).mockReturnValue({ realm: { myths: [{ ...myth, d6: 6, d12: 1 }] } });
		vi.mocked(getMythNotes).mockReturnValue(withMythNote(emptyMythNotes(), myth, { resolved: true }));
		expect(await handler()(button)).toBe(false);
		expect(warn).toHaveBeenCalledWith("time.due.mythGone");
		expect(rollFreeMyth).not.toHaveBeenCalled();
	});
});
