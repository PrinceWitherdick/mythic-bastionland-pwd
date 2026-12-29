import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";
import { hexKey, hexTopLeft, realmGeometry } from "../../module/rules/realm-geometry.js";
import { realmSeats } from "../../module/rules/realm.js";
import { generateRealm } from "../../module/rules/realm-generator.js";

/**
 * A Realm rolled again in play: what the players' map shows while the Referee
 * looks the rolls over, and what's finished where the window never closed.
 */

/** What the Referee does in the Keep this Realm? window, handed its options. */
let inWindow;
/** What stands on the Scene as the question before it is answered. */
let onConfirm;

vi.mock("../../module/apps/keep-realm.js", () => ({ askToKeepRealm: vi.fn(async (options) => inWindow(options)) }));
vi.mock("../../module/apps/ui.js", async (importOriginal) => ({ ...(await importOriginal()), confirmDialog: vi.fn(async () => {
	await onConfirm();
	return true;
}) }));
vi.mock("../../module/chat/cards.js", async (importOriginal) => ({ ...(await importOriginal()), t: (key) => key, plural: (key) => key, warn: vi.fn(), postCard: vi.fn(async () => null) }));
vi.mock("../../module/book-art/art-index.js", async (importOriginal) => ({ ...(await importOriginal()), loadArtIndex: async () => null }));

const { canRerollRealm, expandRealm, forgetRealm, getRealm, putRealmBack, rerollRealm, resumeReroll } = await import("../../module/actions/realm.js");
const { SESSION_WAIT, onSessionSocket } = await import("../../module/live-session.js");
const { fakeScene } = await import("../mocks/realm-scene.js");
const { postCard, warn } = await import("../../module/chat/cards.js");
const { confirmDialog } = await import("../../module/apps/ui.js");

const g = realmGeometry();
const settings = new Map();
let scene;
let users;

const flags = () => scene.flags[SYSTEM_ID];
const sighted = () => Object.keys(flags().sighted ?? {});
const met = () => Object.values(flags().hexShared?.hexes ?? {}).flatMap((record) => record.met ?? []).map(({ edge }) => edge);

beforeEach(() => {
	inWindow = async () => {};
	onConfirm = async () => {};
	settings.clear();
	scene = fakeScene({ realm: generateRealm({ seed: "reroll", geometry: g }), g });
	// Something seen from afar, and a Barrier run into that the new Realm won't have found.
	flags().sighted = { "2,2": { note: "A tower" } };
	flags().hexShared = { version: 1, hexes: { "3,3": { told: [], met: [{ edge: "3,3|3,4", byName: "Eve", when: null, at: 1 }] } } };
	flags().companyStart = "courtier";
	users = new Map([["gm", { active: true }], ["other", { active: true }]]);
	globalThis.game = {
		user: { id: "gm", isGM: true },
		users: Object.assign([], { activeGM: { isSelf: true }, get: (id) => users.get(id) }),
		actors: [],
		journal: [],
		scenes: [scene],
		settings: { get: (_scope, key) => settings.get(key), set: vi.fn() }
	};
	globalThis.canvas = { scene: null };
	globalThis.ui = { notifications: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } };
	globalThis.Hooks = { callAll: vi.fn(), once: vi.fn(), on: vi.fn(), off: vi.fn() };
	globalThis.foundry = { utils: { randomID: () => "this-tab", isEmpty: (value) => !value || Object.keys(value).length === 0, deepClone: (value) => structuredClone(value) } };
	forgetRealm();
	vi.mocked(postCard).mockClear();
	vi.mocked(warn).mockClear();
	vi.mocked(confirmDialog).mockClear();
});

afterEach(() => {
	for (const key of ["game", "canvas", "ui", "Hooks", "foundry"]) delete globalThis[key];
	vi.restoreAllMocks();
});

describe("while the rolls are looked over", () => {
	it("clears the old Realm's marks and Barriers met as the first is laid, before the window closes", async () => {
		let during;
		inWindow = async () => {
			during = { sighted: sighted(), met: met() };
		};
		await rerollRealm(scene);
		expect(during).toEqual({ sighted: [], met: [] });
		expect(postCard).toHaveBeenCalledTimes(1);
		expect(flags().rerolling).toBeUndefined();
	});

	it("puts them back with the Realm they had, whose key isn't posted again", async () => {
		const seed = getRealm(scene).realm.seed;
		inWindow = async ({ had, show }) => {
			// Marked on the new Realm, so it goes with it.
			flags().sighted = { "5,5": { note: "Smoke" } };
			await show(had[0], { had: true });
		};
		await rerollRealm(scene);
		expect(getRealm(scene).realm.seed).toBe(seed);
		expect(flags().sighted).toEqual({ "2,2": { note: "A tower" } });
		expect(met()).toEqual(["3,3|3,4"]);
		expect(flags().rerolling).toBeUndefined();
		expect(postCard).not.toHaveBeenCalled();
	});

	it("clears them again where the Referee rolls on from the Realm they had", async () => {
		inWindow = async ({ had, show, roll }) => {
			await show(had[0], { had: true });
			await roll();
		};
		await rerollRealm(scene);
		expect([sighted(), met()]).toEqual([[], []]);
		expect(postCard).toHaveBeenCalledTimes(1);
	});

	it("goes back to the Realm as it stood once the question was answered, not as it was asked", async () => {
		const landmark = getRealm(scene).realm.landmarks.find(({ revealed }) => !revealed);
		onConfirm = async () => {
			scene.tiles.get(landmark.id)._source.hidden = false;
			forgetRealm(scene.id);
		};
		let had;
		inWindow = async (options) => {
			[had] = options.had;
		};
		await rerollRealm(scene);
		expect(had.landmarks.find(({ id }) => id === landmark.id).revealed).toBe(true);
	});

	it("refuses to change the map's size, whose rolls are laid back as it was", async () => {
		const answers = [];
		inWindow = async () => {
			answers.push(await expandRealm(scene, { east: 1 }));
		};
		await rerollRealm(scene);
		expect(answers).toEqual([false]);
		expect(warn).toHaveBeenCalledWith("realm.expand.refused.lookingOver");
		// Another Referee's client goes by the Scene's flag, while whoever is rolling is still here.
		flags().rerolling = { by: "other", seat: null };
		expect(await expandRealm(scene, { east: 1 })).toBe(false);
		expect(await putRealmBack(scene, {})).toBe(false);
	});

	it("lays back no Realm of another size, leaving the map as it is", async () => {
		let failed;
		let tiles;
		inWindow = async ({ had, show }) => {
			tiles = JSON.stringify(scene.tiles.map((tile) => tile._source));
			failed = await show({ ...had[0], terrain: had[0].terrain.slice(1) }, { had: true }).catch((error) => error);
		};
		await rerollRealm(scene);
		expect(failed).toBeInstanceOf(Error);
		expect(JSON.stringify(scene.tiles.map((tile) => tile._source))).toBe(tiles);
	});
});

describe("with another Referee here", () => {
	const theirs = { by: "other", seat: null };

	it("refuses to roll a Realm they're still looking over, and says so", async () => {
		flags().rerolling = theirs;
		const { seed } = getRealm(scene).realm;
		expect(canRerollRealm(scene)).toBe(false);
		expect(await rerollRealm(scene, { unasked: true })).toBeNull();
		expect(warn).toHaveBeenCalledWith("realm.reroll.lookedOver");
		expect(getRealm(scene).realm.seed).toBe(seed);
		expect(flags().rerolling).toEqual(theirs);
	});

	it("refuses where they began one while the question was being answered", async () => {
		onConfirm = async () => {
			flags().rerolling = theirs;
		};
		const { seed } = getRealm(scene).realm;
		expect(await rerollRealm(scene)).toBeNull();
		expect(warn).toHaveBeenCalledWith("realm.reroll.lookedOver");
		expect(getRealm(scene).realm.seed).toBe(seed);
		expect(flags().rerolling).toEqual(theirs);
	});

	it("rolls once they've gone", async () => {
		flags().rerolling = theirs;
		users.get("other").active = false;
		expect(canRerollRealm(scene)).toBe(true);
		expect(await rerollRealm(scene)).toBe(scene);
	});

	it("tells them the Realm is being looked over from before the first roll until the window closes, back at the Realm they had too", async () => {
		const said = [];
		const update = scene.update.getMockImplementation();
		scene.update.mockImplementation(async (changes, options) => {
			await update(changes, options);
			said.push(flags().rerolling?.back);
		});
		let back;
		inWindow = async ({ had, show }) => {
			await show(had[0], { had: true });
			back = structuredClone(flags().rerolling);
		};
		await rerollRealm(scene);
		expect(said[0]).toBe(true);
		expect(said).not.toContain(undefined);
		expect(back).toMatchObject({ by: "gm", back: true });
		expect(flags().rerolling).toBeUndefined();
	});

	it("lets go of the Realm where the first roll fails", async () => {
		scene.updateEmbeddedDocuments.mockRejectedValueOnce(new Error("no server"));
		await expect(rerollRealm(scene)).rejects.toThrow("no server");
		expect(flags().rerolling).toBeUndefined();
	});
});

describe("a re-roll whose window never closed", () => {
	/** Reload the browser over the window: what the Scene holds as it opens. */
	async function reloaded() {
		let held;
		inWindow = async () => {
			held = structuredClone(flags().rerolling);
		};
		await rerollRealm(scene);
		flags().rerolling = held;
		vi.mocked(postCard).mockClear();
		return held;
	}

	it("is finished as the Scene is next drawn: the Company moved with its Seat, and the key posted", async () => {
		const [oldSeat] = realmSeats(getRealm(scene).realm);
		expect(await reloaded()).toEqual({ by: "gm", session: "this-tab", seat: oldSeat.hex, back: false });
		const company = scene.tokens.get("company")._source;
		const [newSeat] = realmSeats(getRealm(scene).realm);
		expect(hexKey(newSeat.hex)).not.toBe(hexKey(oldSeat.hex));
		Object.assign(company, { x: Math.round(hexTopLeft(g, oldSeat.hex).x), y: Math.round(hexTopLeft(g, oldSeat.hex).y) });
		expect(await resumeReroll(scene)).toBe(true);
		expect([company.x, company.y]).toEqual([Math.round(hexTopLeft(g, newSeat.hex).x), Math.round(hexTopLeft(g, newSeat.hex).y)]);
		expect(postCard).toHaveBeenCalledTimes(1);
		expect(flags().rerolling).toBeUndefined();
		expect(await resumeReroll(scene)).toBe(false);
	});

	it("is left to a Referee still looking it over, and finished by the active one once they've gone", async () => {
		await reloaded();
		flags().rerolling.by = "other";
		expect(await resumeReroll(scene)).toBe(false);
		users.get("other").active = false;
		game.users.activeGM.isSelf = false;
		expect(await resumeReroll(scene)).toBe(false);
		game.users.activeGM.isSelf = true;
		expect(await resumeReroll(scene)).toBe(true);
	});

	it("has nothing to finish where it was left at the Realm they had", async () => {
		flags().rerolling = { by: "gm", seat: null, back: true };
		expect(await resumeReroll(scene)).toBe(false);
		expect(flags().rerolling).toBeUndefined();
		expect(postCard).not.toHaveBeenCalled();
	});

	it("is left to another of the same Referee's tabs while that one is open, and barred to this one", async () => {
		// The other tab answers, as its socket listener would.
		const emit = vi.fn((_event, { sessionAsked }) => queueMicrotask(() => onSessionSocket({ sessionOpen: sessionAsked }, "gm")));
		game.socket = { emit };
		for (const back of [false, true]) {
			const theirs = { by: "gm", session: "other-tab", seat: null, back };
			flags().rerolling = theirs;
			expect(await resumeReroll(scene)).toBe(false);
			expect(flags().rerolling).toEqual(theirs);
		}
		expect(postCard).not.toHaveBeenCalled();
		expect(canRerollRealm(scene)).toBe(false);
		expect(await rerollRealm(scene, { unasked: true })).toBeNull();
		expect(warn).toHaveBeenCalledWith("realm.reroll.lookedOverInTab");
		expect(await expandRealm(scene, { east: 1 })).toBe(false);
		expect(warn).toHaveBeenCalledWith("realm.expand.refused.lookingOver");
	});

	it("is finished once the tab it was in is gone, as after a reload", async () => {
		await reloaded();
		flags().rerolling.session = "closed-tab";
		vi.useFakeTimers();
		try {
			game.socket = { emit: vi.fn() };
			const resumed = resumeReroll(scene);
			await vi.advanceTimersByTimeAsync(SESSION_WAIT);
			expect(await resumed).toBe(true);
		} finally {
			vi.useRealTimers();
		}
		expect(postCard).toHaveBeenCalledTimes(1);
		expect(flags().rerolling).toBeUndefined();
	});

	it("opens one window where Re-roll is pressed twice while the other tab is asked after", async () => {
		flags().rerolling = { by: "gm", session: "gone-tab", seat: null, back: true };
		// No Company in play, so neither press is asked anything first.
		scene.tokens.splice(0);
		let opened = 0;
		inWindow = async () => {
			opened += 1;
		};
		vi.useFakeTimers();
		try {
			game.socket = { emit: vi.fn() };
			const both = Promise.all([rerollRealm(scene, { unasked: true }), rerollRealm(scene, { unasked: true })]);
			await vi.advanceTimersByTimeAsync(SESSION_WAIT);
			await both;
		} finally {
			vi.useRealTimers();
		}
		expect(opened).toBe(1);
		expect(confirmDialog).not.toHaveBeenCalled();
	});

	it("isn't finished under a window still open here", async () => {
		let resumed;
		inWindow = async () => {
			resumed = await resumeReroll(scene);
		};
		await rerollRealm(scene);
		expect(resumed).toBe(false);
	});
});
