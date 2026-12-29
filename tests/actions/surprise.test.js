import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

vi.mock("../../module/apps/ui.js", () => ({ inputDialog: vi.fn(async () => null) }));
vi.mock("../../module/chat/cards.js", async (importOriginal) => ({
	...(await importOriginal()),
	postCard: vi.fn(async () => ({ id: "message-1" }))
}));
vi.mock("../../module/actions/saves.js", () => ({
	evaluateSave: vi.fn(async () => ({ passed: false, roll: {} })),
	saveContext: () => ({})
}));

const { inputDialog } = await import("../../module/apps/ui.js");
const { rollSurprise } = await import("../../module/actions/surprise.js");

/** A Combat whose Combatants keep the flags written to them. */
function fight({ started, round, turnOf }) {
	const combatants = ["Moss", "Bandit"].map((name) => {
		const flags = {};
		return {
			id: name,
			name,
			actor: { uuid: `Actor.${name}`, system: { virtues: {} } },
			flags,
			getFlag: (scope, key) => flags[scope]?.[key]
		};
	});
	return {
		started,
		round,
		combatants,
		get combatant() {
			return combatants.find(({ name }) => name === turnOf) ?? null;
		},
		nextTurn: vi.fn(async () => {}),
		updateEmbeddedDocuments: vi.fn(async (_type, updates) => {
			for (const update of updates) {
				const combatant = combatants.find(({ id }) => id === update._id);
				for (const [key, value] of Object.entries(update)) {
					if (!key.startsWith("flags.")) continue;
					const [, scope, flag] = key.split(".");
					(combatant.flags[scope] ??= {})[flag] = value;
				}
			}
		})
	};
}

beforeEach(() => {
	globalThis.game = {
		user: { isGM: true },
		users: { activeGM: { isSelf: true } },
		i18n: { localize: (key) => key, format: (key) => key }
	};
	globalThis.ui = { notifications: { warn: vi.fn(), info: vi.fn() } };
});

afterEach(() => {
	for (const key of ["game", "ui"]) delete globalThis[key];
	vi.clearAllMocks();
});

describe("Surprise rolled once the fight is under way (p8)", () => {
	it("skips a surprised Combatant whose first turn it already is", async () => {
		const combat = fight({ started: true, round: 1, turnOf: "Bandit" });
		inputDialog.mockResolvedValue({ "unready-1": true });
		await rollSurprise(combat);
		expect(combat.combatants[1].flags[SYSTEM_ID].surprised).toBe(true);
		expect(combat.nextTurn).toHaveBeenCalledTimes(1);
	});

	it("skips it for a Referee who isn't the active one, who rolled; and as a turn comes round, only the active one does", async () => {
		const { registerSurpriseHooks } = await import("../../module/actions/surprise.js");
		const hooks = {};
		globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
		registerSurpriseHooks();
		delete globalThis.Hooks;
		game.users.activeGM.isSelf = false;
		const combat = fight({ started: true, round: 1, turnOf: "Bandit" });
		inputDialog.mockResolvedValue({ "unready-1": true });
		await rollSurprise(combat);
		expect(combat.nextTurn).toHaveBeenCalledTimes(1);
		await hooks.combatTurnChange(combat);
		expect(combat.nextTurn).toHaveBeenCalledTimes(1);
		game.users.activeGM.isSelf = true;
		hooks.combatTurnChange(combat);
		await vi.waitFor(() => expect(combat.nextTurn).toHaveBeenCalledTimes(2));
	});

	it("leaves the turn alone when it's somebody else's, or past the first round", async () => {
		for (const setup of [{ started: true, round: 1, turnOf: "Moss" }, { started: true, round: 2, turnOf: "Bandit" }, { started: false, round: 0, turnOf: "Bandit" }]) {
			const combat = fight(setup);
			inputDialog.mockResolvedValue({ "unready-1": true });
			await rollSurprise(combat);
			expect(combat.nextTurn).not.toHaveBeenCalled();
		}
	});
});

describe("uncertain initiative, a lever from the author's blog", () => {
	it("ticks the players' own in the Surprise window, and opens it as a Combat begins, only where the world has it", async () => {
		const { registerSurpriseHooks } = await import("../../module/actions/surprise.js");
		const combat = fight({ started: false, round: 0, turnOf: null });
		combat.combatants[0].actor.hasPlayerOwner = true;
		const hooks = {};
		globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
		registerSurpriseHooks();
		const drawn = () => inputDialog.mock.calls.at(-1)[0].context;
		await rollSurprise(combat);
		expect(drawn()).toMatchObject({ uncertain: false, combatants: [{ name: "Moss", checked: false }, { name: "Bandit", checked: false }] });
		// Off, a Combat beginning opens nothing.
		inputDialog.mockClear();
		game.users = { activeGM: { isSelf: true } };
		hooks.combatStart(combat);
		expect(inputDialog).not.toHaveBeenCalled();
		game.settings = { get: (_scope, key) => key === "uncertainInitiative" };
		hooks.combatStart(combat);
		await Promise.resolve();
		expect(drawn()).toMatchObject({ uncertain: true, combatants: [{ name: "Moss", checked: true }, { name: "Bandit", checked: false }] });
		// A Referee who began it is shown it though another is the active one: Foundry tells their browser alone.
		inputDialog.mockClear();
		game.users = { activeGM: { isSelf: false } };
		hooks.combatStart(combat);
		expect(inputDialog).toHaveBeenCalledTimes(1);
		// Never a player.
		inputDialog.mockClear();
		game.user.isGM = false;
		hooks.combatStart(combat);
		expect(inputDialog).not.toHaveBeenCalled();
		delete globalThis.Hooks;
	});
});

describe("a Battlefield made with the Company caught unready", () => {
	const battlefield = (kept) => ({
		getFlag: (scope, key) => (scope === SYSTEM_ID && key === "battlefield" ? kept : undefined),
		update: vi.fn(async (changes) => { kept.unready = changes[`flags.${SYSTEM_ID}.battlefield.unready`]; })
	});

	it("opens the Surprise window as its fight begins, with the Company's side ticked", async () => {
		const { registerSurpriseHooks } = await import("../../module/actions/surprise.js");
		const hooks = {};
		globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
		registerSurpriseHooks();
		delete globalThis.Hooks;
		const combat = fight({ started: false, round: 0, turnOf: null });
		combat.combatants[0].actor.hasPlayerOwner = true;
		combat.scene = battlefield({ from: "realm", unready: true });
		hooks.combatStart(combat);
		await Promise.resolve();
		expect(inputDialog.mock.calls.at(-1)[0].context).toMatchObject({
			uncertain: false,
			combatants: [{ name: "Moss", checked: true }, { name: "Bandit", checked: false }]
		});
		// Kept for another fight, the page doesn't catch them unready twice.
		expect(combat.scene.update).toHaveBeenCalledOnce();
		inputDialog.mockClear();
		const second = fight({ started: false, round: 0, turnOf: null });
		second.scene = combat.scene;
		hooks.combatStart(second);
		expect(inputDialog).not.toHaveBeenCalled();
	});

	it("opens nothing for one made with the Company ready, nor for any other Scene", async () => {
		const { registerSurpriseHooks } = await import("../../module/actions/surprise.js");
		const hooks = {};
		globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
		registerSurpriseHooks();
		delete globalThis.Hooks;
		const combat = fight({ started: false, round: 0, turnOf: null });
		for (const scene of [battlefield({ from: "realm", unready: false }), battlefield(undefined), null]) {
			combat.scene = scene;
			hooks.combatStart(combat);
		}
		expect(inputDialog).not.toHaveBeenCalled();
	});
});
