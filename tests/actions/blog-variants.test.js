import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * The Knightly Grind, Strange Knights and Raider Mode at the table: what each
 * takes off a sheet, and what it tells on its card.
 */

let on;
let picks;
let company;
let dice;
let hooks;
let fights;
let confirms;
let world;
let gmAnswers;
let spots;
let sanctums;
let now;
let writers;

vi.mock("../../module/apps/actor-pick.js", () => ({ chooseOne: vi.fn(async (items) => { const pick = picks.shift(); return pick === undefined ? null : items.find((item) => item.key === pick || item.feat?.key === pick) ?? items.at(-1); }) }));
vi.mock("../../module/apps/ui.js", () => ({ renderOpenWindows: vi.fn(), confirmDialog: vi.fn(async () => confirms) }));
vi.mock("../../module/actions/new-knight.js", async (importOriginal) => ({ ...(await importOriginal()), fillKnightByHand: vi.fn(async () => {}), isUnchosen: (actor) => Boolean(actor.blank) }));
vi.mock("../../module/chat/cards.js", async (importOriginal) => ({ ...(await importOriginal()), postCard: vi.fn(async () => ({})), statLabels: () => ({ vig: "VIG", cla: "CLA", spi: "SPI", guard: "GD" }), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key), warn: (key, data) => globalThis.ui.notifications.warn(data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/client-settings.js", () => ({ read: (_key, fallback) => (on ? true : fallback) }));
vi.mock("../../module/actions/ledger.js", () => ({ causedBy: (key) => ({ cause: key }) }));
vi.mock("../../module/actions/knights.js", () => ({ inCompany: () => true, worldKnights: (keep = () => true) => world.filter(keep) }));
vi.mock("../../module/ask-gm-warn.js", () => ({ askActiveGMOrWarn: vi.fn(async () => gmAnswers) }));
vi.mock("../../module/gm-asker.js", () => ({ gmAsker: (context) => context?.asker ?? null }));
vi.mock("../../module/queries.js", () => ({ registerQuery: vi.fn() }));
vi.mock("../../module/actions/lasting-dice.js", () => ({ keepLastingDice: vi.fn(async () => true), placesInCombat: () => fights }));
vi.mock("../../module/canvas/point-pick.js", () => ({ pickPoint: vi.fn(async (_message, allowed) => spots.find(allowed) ?? null) }));
vi.mock("../../module/actions/attack.js", () => ({ attack: vi.fn(async () => {}) }));
vi.mock("../../module/actions/seers.js", () => ({ knownSeers: vi.fn(async (actor) => [actor.system.seer, ...sanctums].filter(Boolean)) }));
vi.mock("../../module/actions/calendar.js", async (importOriginal) => ({ ...(await importOriginal()), getCalendar: () => now, onCalendarWrites: (fn) => writers.push(fn) }));
vi.mock("../../module/actions/duel.js", () => ({ challengeToDuel: vi.fn(async () => ({})) }));
vi.mock("../../module/actions/time.js", () => ({ chooseCompany: vi.fn(async () => company), virtueLoss: vi.fn(async () => [{ name: "x", lines: [] }]) }));

const { chooseOne } = await import("../../module/apps/actor-pick.js");
const { renderOpenWindows } = await import("../../module/apps/ui.js");
const { fillKnightByHand } = await import("../../module/actions/new-knight.js");
const { postCard } = await import("../../module/chat/cards.js");
const { chooseCompany, virtueLoss } = await import("../../module/actions/time.js");
const { askActiveGMOrWarn } = await import("../../module/ask-gm-warn.js");
const { registerQuery } = await import("../../module/queries.js");
const { callTheGrind, costlyAction, onRallyQuery, registerKnightlyGrind, sendDreams, takeLandmarkToll } = await import("../../module/actions/knightly-grind.js");
const { addedLandmarkOffers } = await import("../../module/actions/landmark-offers.js");
const { keepLastingDice } = await import("../../module/actions/lasting-dice.js");
const { attack } = await import("../../module/actions/attack.js");
const { STRANGE_ORDER_FLAG, chooseStrangeOrder, planStrangeFeat, registerStrangeKnights, strangeAttackOffer, strangeBlast, strangeFeatRows, strangeKnight, strangeOath, strangeOrderOf, useStrangeFeat } = await import("../../module/actions/strange-knights.js");
const { changeRaiderChoice, drawGrandCompany, launchLongship, makeRaider, raiderStanding, raiderTools, registerRaiders, unmakeRaider } = await import("../../module/actions/raiders.js");
const { STRANGE_ORDERS } = await import("../../module/rules/strange-knights.js");

const strangeFeat = (order, key) => STRANGE_ORDERS[order].feats.find((feat) => feat.key === key);

/** A Knight whose updates land on their flags, with whatever flags they're given. */
function knight({ vig = 10, cla = 10, spi = 10, guard = 3, guardMax = 6, flags = {}, fatigued = false, conditions = {} } = {}) {
	const actor = {
		name: "Isolde",
		type: "knight",
		documentName: "Actor",
		flags: { [SYSTEM_ID]: flags },
		isOwner: true,
		system: { fatigued, conditions, guard: { value: guard, max: guardMax }, virtues: { vig: { value: vig }, cla: { value: cla }, spi: { value: spi } } },
		getFlag: (scope, key) => (scope === SYSTEM_ID ? flags[key] : undefined),
		setFlag: vi.fn(async (_scope, key, value) => { flags[key] = value; }),
		unsetFlag: vi.fn(async (_scope, key) => { delete flags[key]; }),
		update: vi.fn(async (changes) => {
			for (const [path, value] of Object.entries(changes)) {
				const key = path.startsWith(`flags.${SYSTEM_ID}.`) ? path.split(".").at(-1) : null;
				if (key?.startsWith("-=")) delete flags[key.slice(2)];
				else if (key) flags[key] = value;
			}
		}),
		createEmbeddedDocuments: vi.fn(async () => [])
	};
	return actor;
}

const lastText = () => vi.mocked(postCard).mock.calls.at(-1)[2].text;

beforeEach(() => {
	on = true;
	picks = [];
	company = [];
	dice = [];
	hooks = {};
	fights = [];
	confirms = true;
	world = [];
	gmAnswers = true;
	spots = [];
	sanctums = [];
	writers = [];
	now = { age: 1, year: 1, season: "spring", day: 1, phase: "morning" };
	globalThis.CONFIG = { queries: {} };
	globalThis.game = { user: { isGM: true, can: () => true, targets: new Set() }, actors: [], settings: { register: vi.fn() } };
	globalThis.ui = { notifications: { warn: vi.fn(), info: vi.fn() } };
	globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
	globalThis.foundry = { utils: { deepClone: (value) => structuredClone(value), randomID: () => "paid-1" } };
	globalThis.Roll = class {
		constructor(formula) {
			this.formula = formula;
			this.total = dice.shift() ?? 3;
		}

		async evaluate() {
			return this;
		}
	};
	for (const mock of [chooseOne, postCard, chooseCompany, virtueLoss, fillKnightByHand, keepLastingDice, attack, askActiveGMOrWarn, registerQuery]) vi.mocked(mock).mockClear();
});

afterEach(() => {
	for (const key of ["game", "ui", "CONFIG", "fromUuidSync", "Hooks", "foundry", "Roll", "Actor"]) delete globalThis[key];
});

describe("the Knightly Grind", () => {
	it("takes a Burden's d6 from whoever the Referee says suffers it", async () => {
		const isolde = knight();
		picks = ["dread"];
		company = [{ actor: isolde }];
		await callTheGrind();
		expect(vi.mocked(chooseOne).mock.calls[0][0].map(({ key }) => key)).toEqual(["sorrow", "ache", "dread", "curse", "ruin"]);
		expect(virtueLoss).toHaveBeenCalledWith([isolde], "cla", { title: "knightlyGrind.burdens.dread.name" });
	});

	it("takes a Ruin's toll from SPI, and nothing with a window closed or from a player", async () => {
		picks = ["ruin"];
		company = [{ actor: knight() }];
		await callTheGrind();
		expect(vi.mocked(virtueLoss).mock.calls[0][1]).toBe("spi");
		picks = [];
		await expect(callTheGrind()).resolves.toBeNull();
		picks = ["ache"];
		company = null;
		await expect(callTheGrind()).resolves.toBeNull();
		game.user.isGM = false;
		await expect(callTheGrind()).resolves.toBeNull();
		expect(virtueLoss).toHaveBeenCalledTimes(1);
	});

	it("has a Knight pay a d6 for a costly action, which fails where that empties the Virtue", async () => {
		const isolde = knight({ vig: 4 });
		picks = ["exert"];
		dice = [3];
		await expect(costlyAction(isolde)).resolves.toEqual({ key: "exert", failed: false });
		// Exerted, they carry the mark that ticks Strong Gambits in their next Attack window.
		expect(isolde.update).toHaveBeenCalledWith({ "system.virtues.vig.value": 1, [`flags.${SYSTEM_ID}.exerted`]: "paid-1" }, { cause: "ability" });
		expect(lastText()).toContain("knightlyGrind.costly.kinds.exert.done");
		picks = ["exert"];
		dice = [6];
		await expect(costlyAction(isolde)).resolves.toEqual({ key: "exert", failed: true });
		expect(isolde.update).toHaveBeenLastCalledWith({ "system.virtues.vig.value": 0 }, { cause: "ability" });
		expect(lastText()).toContain("knightlyGrind.costly.fails");
	});

	it("draws an open Places page again as it's switched, so a Landmark's toll comes and goes with it", async () => {
		const register = vi.spyOn(game.settings, "register");
		registerKnightlyGrind();
		const [, , { onChange }] = register.mock.calls.find(([, key]) => key === "knightlyGrind");
		onChange(false);
		await vi.waitFor(() => expect(renderOpenWindows).toHaveBeenCalled());
		expect(vi.mocked(renderOpenWindows).mock.lastCall).toContain("bastionland-travels-window");
	});

	it("has a Curse and a Ruin offer their toll while it's in use, and no other Landmark", () => {
		registerKnightlyGrind();
		const offered = (type) => addedLandmarkOffers(type).map(({ key, label }) => [key, label(type)]);
		expect(offered("curse")).toEqual([["grindToll", "knightlyGrind.tolls.curse.name"]]);
		expect(offered("ruin")).toEqual([["grindToll", "knightlyGrind.tolls.ruin.name"]]);
		expect([offered("hazard"), offered(undefined)]).toEqual([[], []]);
		on = false;
		expect(offered("curse")).toEqual([]);
	});

	it("takes a Curse's or a Ruin's toll where it's found, asking only who suffers it", async () => {
		const isolde = knight();
		company = [{ actor: isolde }];
		await takeLandmarkToll("ruin");
		expect(chooseOne).not.toHaveBeenCalled();
		expect(virtueLoss).toHaveBeenCalledWith([isolde], "spi", { title: "knightlyGrind.tolls.ruin.name" });
		// A Landmark that takes none; a card that names no hex asks what weighs on them.
		await expect(takeLandmarkToll("monument")).resolves.toBeNull();
		picks = ["curse"];
		await takeLandmarkToll(null);
		expect(vi.mocked(virtueLoss).mock.calls.at(-1)[1]).toBe("cla");
		on = false;
		await expect(takeLandmarkToll("curse")).resolves.toBeNull();
		expect(virtueLoss).toHaveBeenCalledTimes(2);
	});

	it("names the Seer who knighted them in a Commune's dream", async () => {
		const isolde = knight();
		isolde.system.seer = "The Salt Seer";
		picks = ["commune"];
		await costlyAction(isolde);
		expect(lastText()).toContain('knightlyGrind.costly.communeSeer {"seer":"The Salt Seer"}');
		isolde.system.seer = "";
		picks = ["commune"];
		await costlyAction(isolde);
		expect(lastText()).toContain("knightlyGrind.costly.kinds.commune.done");
	});

	it("asks which Seer where they know more than one, and sends the dream once the Phase is over", async () => {
		const isolde = knight();
		isolde.system.seer = "The Salt Seer";
		sanctums = ["The Hollow Seer"];
		game.users = { activeGM: { isSelf: true } };
		picks = ["commune"];
		// A window closed over the Seers costs nothing.
		await expect(costlyAction(isolde)).resolves.toBeNull();
		expect(isolde.update).not.toHaveBeenCalled();
		picks = ["commune", "last of them"];
		await costlyAction(isolde);
		expect(isolde.getFlag(SYSTEM_ID, "communes")).toEqual({ seer: "The Hollow Seer", when: now });
		world = [isolde];
		await expect(sendDreams(now)).resolves.toEqual([]);
		await expect(sendDreams({ ...now, phase: "afternoon" })).resolves.toEqual(["Isolde"]);
		expect(lastText()).toBe('knightlyGrind.costly.dreamFrom {"name":"Isolde","seer":"The Hollow Seer"}');
		await expect(sendDreams({ ...now, phase: "night" })).resolves.toEqual([]);
		game.users.activeGM.isSelf = false;
		await expect(sendDreams({ ...now, phase: "night" })).resolves.toEqual([]);
	});

	it("sends the dream as one of the calendar's writes, waited on, so taking the time back undoes it", async () => {
		registerKnightlyGrind();
		game.users = { activeGM: { isSelf: true } };
		const isolde = knight({ flags: { communes: { seer: "", when: now } } });
		world = [isolde];
		expect(writers).toHaveLength(1);
		await expect(writers[0]({ ...now, phase: "afternoon" }, now, [])).resolves.toEqual(["Isolde"]);
		expect(isolde.unsetFlag).toHaveBeenCalledWith(SYSTEM_ID, "communes");
	});

	it("sends no dream to one whose CLA it emptied", async () => {
		const isolde = knight({ cla: 2 });
		picks = ["commune"];
		dice = [6];
		await costlyAction(isolde);
		expect(isolde.getFlag(SYSTEM_ID, "communes")).toBeUndefined();
	});

	it("lifts Fatigue from the ally a Rally names: their own at once, another's through the Referee", async () => {
		const isolde = Object.assign(knight(), { uuid: "Actor.isolde" });
		const tired = (name, isOwner) => Object.assign(knight({ fatigued: true }), { name, uuid: `Actor.${name}`, isOwner });
		const corvin = tired("Corvin", true);
		const oswin = tired("Oswin", false);
		// Nobody Fatigued: nothing is asked for or paid.
		world = [isolde, knight()];
		picks = ["rally"];
		await expect(costlyAction(isolde)).resolves.toBeNull();
		expect(isolde.update).not.toHaveBeenCalled();
		world = [isolde, corvin, oswin];
		picks = ["rally"];
		vi.mocked(chooseOne).mockImplementationOnce(async (items) => items.find((item) => item.key === "rally")).mockImplementationOnce(async (items) => items[0]);
		await expect(costlyAction(isolde)).resolves.toEqual({ key: "rally", failed: false });
		expect(corvin.update).toHaveBeenCalledWith({ "system.fatigued": false }, { cause: "ability" });
		expect(lastText()).toContain('knightlyGrind.costly.rallied {"name":"Corvin"}');
		vi.mocked(chooseOne).mockImplementationOnce(async (items) => items.find((item) => item.key === "rally")).mockImplementationOnce(async (items) => items[1]);
		await costlyAction(isolde);
		expect(askActiveGMOrWarn).toHaveBeenCalledWith(expect.any(String), { actorUuid: "Actor.isolde", allyUuid: "Actor.Oswin" }, expect.any(String), expect.any(Object));
		expect(oswin.update).not.toHaveBeenCalled();
		// With no Referee to do it, the card says whose player unticks it.
		gmAnswers = false;
		vi.mocked(chooseOne).mockImplementationOnce(async (items) => items.find((item) => item.key === "rally")).mockImplementationOnce(async (items) => items[1]);
		await costlyAction(isolde);
		expect(lastText()).toContain('knightlyGrind.costly.rallyTold {"name":"Oswin"}');
		// The window closed on who: nothing is paid.
		const paid = isolde.update.mock.calls.length;
		vi.mocked(chooseOne).mockImplementationOnce(async (items) => items.find((item) => item.key === "rally")).mockImplementationOnce(async () => null);
		await expect(costlyAction(isolde)).resolves.toBeNull();
		expect(isolde.update).toHaveBeenCalledTimes(paid);
	});

	it("answers a player's Rally as the Referee only for their own Knight and a Fatigued one of the Company", async () => {
		registerKnightlyGrind();
		expect(registerQuery).toHaveBeenCalledWith(`${SYSTEM_ID}.grindRally`, onRallyQuery);
		const asker = { id: "ada" };
		const isolde = Object.assign(knight(), { uuid: "Actor.isolde", testUserPermission: (user) => user === asker });
		const oswin = Object.assign(knight({ fatigued: true }), { uuid: "Actor.oswin" });
		const rested = Object.assign(knight(), { uuid: "Actor.rested" });
		world = [isolde, oswin, rested];
		globalThis.fromUuidSync = (uuid) => world.find((actor) => actor.uuid === uuid) ?? null;
		const ask = (data, context = { asker }) => onRallyQuery(data, context);
		await expect(ask({ actorUuid: "Actor.isolde", allyUuid: "Actor.rested" })).resolves.toBe(false);
		await expect(ask({ actorUuid: "Actor.isolde", allyUuid: "Actor.oswin" }, {})).resolves.toBe(false);
		await expect(ask({ actorUuid: "Actor.isolde", allyUuid: "Actor.oswin" }, { asker: { id: "bo" } })).resolves.toBe(false);
		await expect(ask({ actorUuid: "Actor.nobody", allyUuid: "Actor.oswin" })).resolves.toBe(false);
		expect(oswin.update).not.toHaveBeenCalled();
		await expect(ask({ actorUuid: "Actor.isolde", allyUuid: "Actor.oswin" })).resolves.toBe(true);
		expect(oswin.update).toHaveBeenCalledWith({ "system.fatigued": false }, { cause: "ability" });
		on = false;
		await expect(ask({ actorUuid: "Actor.isolde", allyUuid: "Actor.oswin" })).resolves.toBe(false);
		delete globalThis.fromUuidSync;
	});

	it("puts the costly actions in a Knight's own sheet menu, only while it's in use", () => {
		registerKnightlyGrind();
		const menu = (actor) => {
			const controls = [];
			hooks.getHeaderControlsApplicationV2({ document: actor }, controls);
			return controls.map(({ label }) => label);
		};
		expect(menu(knight())).toEqual(["bastionland.knightlyGrind.costly.menu"]);
		expect(menu({ ...knight(), isOwner: false })).toEqual([]);
		expect(menu({ ...knight(), type: "npc" })).toEqual([]);
		expect(menu({ documentName: "Item" })).toEqual([]);
		on = false;
		expect(menu(knight())).toEqual([]);
	});
});

describe("Strange Knights", () => {
	it("asks a Knight of no realm which they are of, and keeps it", async () => {
		const isolde = knight();
		picks = ["isles"];
		await strangeKnight(isolde);
		expect(isolde.update).toHaveBeenCalledWith({ [`flags.${SYSTEM_ID}.${STRANGE_ORDER_FLAG}`]: "isles" });
		expect(strangeOrderOf(isolde)).toBe("isles");
		// Their sheet menu asks again, where none makes them a Knight of the book again.
		registerStrangeKnights();
		const controls = [];
		hooks.getHeaderControlsApplicationV2({ document: isolde }, controls);
		expect(controls.map(({ label }) => label)).toEqual(["bastionland.strangeKnights.menu"]);
		picks = [null];
		await controls[0].onClick();
		expect(strangeOrderOf(isolde)).toBeNull();
		on = false;
		await expect(chooseStrangeOrder(isolde)).resolves.toBeUndefined();
	});

	it("takes the Oath written for one realm away as they become of another, and keeps it when they stay", async () => {
		const isolde = knight({ flags: { strangeOrder: "fens", strangeOath: { 0: "A line of the Fens" } } });
		picks = ["fens"];
		await chooseStrangeOrder(isolde);
		expect(strangeOath(isolde).lines[0].value).toBe("A line of the Fens");
		picks = ["tundra"];
		await chooseStrangeOrder(isolde);
		// Both in the one write.
		expect(isolde.update).toHaveBeenLastCalledWith({ [`flags.${SYSTEM_ID}.${STRANGE_ORDER_FLAG}`]: "tundra", [`flags.${SYSTEM_ID}.-=strangeOath`]: null });
		expect(strangeOath(isolde).lines.map(({ value }) => value)).toEqual(["", "", ""]);
	});

	it("lists their realm's Feats on the sheet, with an Oath to write in, only while Strange Knights are in use", () => {
		const isolde = knight({ flags: { strangeOrder: "tundra", strangeOath: { 1: "Second line" } } });
		expect(strangeFeatRows(isolde).map(({ name }) => name)).toEqual(["strangeKnights.feats.strike.name", "strangeKnights.feats.gust.name", "strangeKnights.feats.roar.name"]);
		expect(strangeFeatRows(isolde)[0].cost).toBe('strangeKnights.sheetCosts.gamble {"virtue":"virtues.vig.abbr"}');
		expect(strangeFeatRows(knight({ flags: { strangeOrder: "fens" } }))[2].cost).toContain("strangeKnights.barredWhen");
		expect(strangeOath(isolde)).toMatchObject({ label: "strangeKnights.orders.tundra.oath", lines: [{ value: "" }, { name: `flags.${SYSTEM_ID}.strangeOath.1`, value: "Second line" }, { value: "" }] });
		expect([strangeFeatRows(knight()), strangeOath(knight())]).toEqual([null, null]);
		on = false;
		expect([strangeFeatRows(isolde), strangeOath(isolde)]).toEqual([null, null]);
	});

	it("offers the sheet's Use a Feat only the Feats that aren't made in an Attack", async () => {
		const isolde = knight({ flags: { strangeOrder: "isles" } });
		picks = ["breathe"];
		await expect(strangeKnight(isolde)).resolves.toEqual({ used: true });
		expect(vi.mocked(chooseOne).mock.calls[0][0].map(({ feat }) => feat.key)).toEqual(["curse", "breathe"]);
		expect(vi.mocked(chooseOne).mock.calls[0][1].intro).toContain("strangeKnights.feats.rampage.name");
	});

	it("offers the Attack window their realm's Feat for a blow, barred as they stand, and makes Rampage's a Blast", () => {
		const isolde = knight({ flags: { strangeOrder: "isles" } });
		expect(strangeAttackOffer(isolde)).toMatchObject({ disabled: false, hint: 'strangeKnights.costs.fatigue {"virtue":"virtues.vig.abbr"}' });
		expect(strangeAttackOffer(isolde, { impaired: true }).disabled).toBe(true);
		expect(strangeAttackOffer(knight({ fatigued: true, flags: { strangeOrder: "isles" } }))).toMatchObject({ disabled: true });
		expect(strangeAttackOffer(knight())).toBeNull();
		expect([strangeBlast(isolde, { strange: true }), strangeBlast(isolde, {}), strangeBlast(knight({ flags: { strangeOrder: "fens" } }), { strange: true })]).toEqual([true, false, false]);
	});

	it("rolls an Attack Feat's cost as it's declared, and pays it only once the blow is made", async () => {
		const isolde = knight({ flags: { strangeOrder: "isles" } });
		const rampage = await planStrangeFeat(isolde);
		expect(rampage).toMatchObject({ name: "strangeKnights.feats.rampage.name", die: 12, blast: true, doubles: false });
		expect(isolde.update).not.toHaveBeenCalled();
		await rampage.pay();
		expect(isolde.update).toHaveBeenCalledWith({ "system.fatigued": true }, { cause: "feat" });
		expect(lastText()).toContain("strangeKnights.feats.rampage.detail");
	});

	it("keeps Strike for a charge, and loses it with nothing doubled on a 1", async () => {
		const isolde = knight({ flags: { strangeOrder: "tundra" } });
		await expect(planStrangeFeat(isolde, { charging: false })).resolves.toBeNull();
		expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
		dice = [5];
		await expect(planStrangeFeat(isolde, { charging: true })).resolves.toMatchObject({ name: "strangeKnights.feats.strike.name", doubles: true, die: null });
		dice = [1];
		await expect(planStrangeFeat(isolde, { charging: true })).resolves.toMatchObject({ die: null, blast: false, doubles: false });
		await expect(planStrangeFeat(knight(), { charging: true })).resolves.toBeNull();
		await expect(planStrangeFeat(knight({ fatigued: true, flags: { strangeOrder: "tundra" } }), { charging: true })).resolves.toBeNull();
	});

	it("keeps Hate's d12 for one blow at whoever they target, or whoever they name in their fight", async () => {
		const isolde = knight({ flags: { strangeOrder: "fens" } });
		isolde.uuid = "Actor.isolde";
		const wolf = { name: "Wolf", uuid: "Actor.wolf" };
		const boar = { name: "Boar", uuid: "Actor.boar" };
		game.user.targets = new Set([{ actor: wolf }]);
		await useStrangeFeat(isolde, "fens", strangeFeat("fens", "hate"));
		expect(keepLastingDice).toHaveBeenLastCalledWith(isolde, [{ faces: 12, label: "strangeKnights.hate.die", against: "Actor.wolf", againstName: "Wolf", once: true }]);
		expect(lastText()).toContain('strangeKnights.hate.kept {"faces":12,"name":"Wolf"}');
		// Nobody targeted: they say who, of the others in their fight.
		game.user.targets = new Set();
		fights = [{ combat: { combatants: [{ actor: isolde }, { actor: wolf }, { actor: boar }] } }];
		vi.mocked(chooseOne).mockImplementationOnce(async (items) => items[1]);
		await useStrangeFeat(isolde, "fens", strangeFeat("fens", "hate"));
		expect(vi.mocked(keepLastingDice).mock.calls.at(-1)[1][0].against).toBe("Actor.boar");
		// In no fight, with nobody targeted, there's nobody to keep it against.
		fights = [];
		await useStrangeFeat(isolde, "fens", strangeFeat("fens", "hate"));
		expect(keepLastingDice).toHaveBeenCalledTimes(2);
		expect(lastText()).not.toContain("strangeKnights.hate.kept");
		// So the card says to add it by hand, as it does for somebody targeted outside any Combat.
		expect(lastText()).toContain('strangeKnights.hate.byHand {"faces":12}');
		game.user.targets = new Set([{ actor: wolf }]);
		vi.mocked(keepLastingDice).mockResolvedValueOnce(false);
		await useStrangeFeat(isolde, "fens", strangeFeat("fens", "hate"));
		expect(lastText()).toContain('strangeKnights.hate.byHand {"faces":12}');
	});

	it("costs nothing where the window asking who Hate is for is closed", async () => {
		const isolde = knight({ flags: { strangeOrder: "fens" } });
		isolde.uuid = "Actor.isolde";
		fights = [{ combat: { combatants: [{ actor: isolde }, { actor: { name: "Wolf", uuid: "Actor.wolf" } }] } }];
		await expect(useStrangeFeat(isolde, "fens", strangeFeat("fens", "hate"))).resolves.toBeNull();
		expect(isolde.update).not.toHaveBeenCalled();
		expect(postCard).not.toHaveBeenCalled();
		expect(keepLastingDice).not.toHaveBeenCalled();
	});

	it("goes straight on to another Attack once Dominate is paid for", async () => {
		const isolde = knight({ flags: { strangeOrder: "fens" } });
		await useStrangeFeat(isolde, "fens", strangeFeat("fens", "dominate"));
		expect(attack).toHaveBeenCalledWith(isolde);
		await useStrangeFeat(isolde, "fens", strangeFeat("fens", "illuminate"));
		expect(attack).toHaveBeenCalledTimes(1);
	});

	it("takes a Fens Feat's d6 from its Virtue, and gives Hate's Guard back no higher than their most", async () => {
		const isolde = knight({ spi: 9, guard: 3, guardMax: 6 });
		dice = [4, 5];
		await expect(useStrangeFeat(isolde, "fens", strangeFeat("fens", "hate"))).resolves.toEqual({ used: true });
		expect(isolde.update).toHaveBeenCalledWith({ "system.virtues.spi.value": 5, "system.guard.value": 6 }, { cause: "feat" });
		expect(lastText()).toContain("strangeKnights.feats.hate.detail");
	});

	it("refuses a Feat to the Fatigued, and a Fens Feat under its own condition", async () => {
		await expect(useStrangeFeat(knight({ fatigued: true }), "isles", strangeFeat("isles", "rampage"))).resolves.toBeNull();
		await expect(useStrangeFeat(knight({ conditions: { exhausted: true } }), "fens", strangeFeat("fens", "dominate"))).resolves.toBeNull();
		expect(ui.notifications.warn).toHaveBeenCalledTimes(2);
		expect(postCard).not.toHaveBeenCalled();
	});

	it("leaves a Knight of the Isles Fatigued, their Guard restored in full by Breathe", async () => {
		const isolde = knight({ guard: 1, guardMax: 7 });
		await useStrangeFeat(isolde, "isles", strangeFeat("isles", "breathe"));
		expect(isolde.update).toHaveBeenCalledWith({ "system.fatigued": true, "system.guard.value": 7 }, { cause: "feat" });
	});

	it("gambles a Tundra Feat: lost with the Virtue at 0 on a 1, Fatigued on a 3, free on a 5", async () => {
		const strike = strangeFeat("tundra", "strike");
		const outcomes = [];
		for (const d6 of [1, 3, 5]) {
			const isolde = knight();
			dice = [d6];
			outcomes.push([await useStrangeFeat(isolde, "tundra", strike), isolde.update.mock.calls[0]?.[0] ?? null, lastText().includes("strangeKnights.feats.strike.detail")]);
		}
		expect(outcomes).toEqual([
			[{ used: false, cost: "ruin" }, { "system.fatigued": true, "system.virtues.vig.value": 0 }, false],
			[{ used: true, cost: "fatigue" }, { "system.fatigued": true }, true],
			[{ used: true, cost: "free" }, null, true]
		]);
	});
});

describe("Raider Mode", () => {
	it("makes a blank Knight a Raider: Virtues and Guard rolled, the Feats their choices gave, and what they carry", async () => {
		const brand = knight({ flags: { raider: { birth: "stone", childhood: "thorns", now: "sail" } } });
		brand.name = "Brand";
		const isolde = Object.assign(knight({ vig: 10, cla: 10, spi: 10 }), { blank: true });
		for (const virtue of ["vig", "cla", "spi"]) isolde.system.virtues[virtue].max = 10;
		game.actors = [brand, isolde, knight()];
		picks = ["stone", "thorns", "sail"];
		dice = [12, 9, 8, 4];
		await expect(makeRaider(isolde)).resolves.toBe(isolde);
		// Rolled as normal, so on 2d6 in this world, whose Young Knights are Rookies.
		expect(vi.mocked(postCard).mock.calls.at(-1)[3].rolls.map(({ formula }) => formula)).toEqual(["2d6", "2d6", "2d6", "1d6"]);
		expect(lastText()).toContain('"scores":"VIG 12, CLA 9, SPI 8, 4GD"');
		expect(isolde.update).toHaveBeenCalledWith({
			"system.knightType": "",
			[`flags.${SYSTEM_ID}.raider`]: { birth: "stone", childhood: "thorns", now: "sail", feats: ["focus"] },
			"system.virtues.vig.value": 12, "system.virtues.vig.max": 12,
			"system.virtues.cla.value": 9, "system.virtues.cla.max": 9,
			"system.virtues.spi.value": 8, "system.virtues.spi.max": 8,
			"system.guard.value": 4, "system.guard.max": 4
		});
		expect(isolde.createEmbeddedDocuments.mock.calls[0][1].map(({ type, name }) => `${type}:${name}`)).toEqual([
			"weapon:raiders.items.blade", "weapon:raiders.items.axe", "armour:raiders.items.shield", "weapon:raiders.items.javelins", "weapon:raiders.items.thorns",
			"ability:raiders.choices.stone.name", "ability:raiders.choices.thorns.name", "ability:raiders.choices.sail.name", "ability:raiders.gold.name"
		]);
		// Made blank, they show their whole sheet now; and another Raider who chose just the same is named, since the two must fight.
		expect(fillKnightByHand).toHaveBeenCalledWith(isolde);
		expect(lastText()).toContain('raiders.new.same {"names":"Brand"}');
		// The two are given a button each to fight, and one each for the loser.
		expect(vi.mocked(postCard).mock.calls.at(-1)[2].acts.map(({ data }) => data)).toEqual(["raider-fight", "raider-fight", "raider-loser", "raider-loser"]);
	});

	it("has the loser of two alike change one choice: what the old one gave goes, and the new one's comes", async () => {
		const flagged = (id, kind, key) => ({ id, getFlag: (_scope, flag) => ({ raiderGave: kind, raiderKey: key })[flag] });
		const isolde = Object.assign(knight({ flags: { raider: { birth: "ice", childhood: "toil", now: "sail", feats: ["deny"] } } }), {
			items: [flagged("axe", "kit", "axe"), flagged("furs", "kit", "furs"), flagged("ice", "knack", "ice"), flagged("toil", "knack", "toil"), { id: "own", getFlag: () => undefined }],
			deleteEmbeddedDocuments: vi.fn()
		});
		game.actors = [isolde];
		picks = ["birth", "stone"];
		await expect(changeRaiderChoice(isolde)).resolves.toBe(isolde);
		expect(isolde.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["furs", "ice"]);
		expect(isolde.getFlag(SYSTEM_ID, "raider")).toEqual({ birth: "stone", childhood: "toil", now: "sail", feats: ["focus", "deny"] });
		expect(isolde.createEmbeddedDocuments.mock.calls[0][1].map(({ name }) => name)).toEqual(["raiders.choices.stone.name"]);
		expect(vi.mocked(postCard).mock.calls.at(-1)[2].acts).toBeUndefined();
		picks = ["birth"];
		await expect(changeRaiderChoice(isolde)).resolves.toBeNull();
		await expect(changeRaiderChoice(knight())).resolves.toBeNull();
	});

	it("gives a Grand Company's Raider a pony in place of a ship, and no other", async () => {
		game.users = [{ id: "ada", isGM: false, getFlag: () => "raider" }];
		globalThis.Actor = { implementation: { create: vi.fn(async (data) => ({ ...data, uuid: "Actor.pony" })) } };
		globalThis.fromUuidSync = () => null;
		const isolde = Object.assign(knight(), { testUserPermission: (user) => user.id === "ada", ownership: { ada: 3 } });
		isolde.system.steed = "";
		picks = ["sea", "travel", "sail"];
		await makeRaider(isolde);
		expect(Actor.implementation.create).toHaveBeenCalledWith(expect.objectContaining({ type: "npc", ownership: { ada: 3 }, system: expect.objectContaining({ virtues: expect.any(Object) }) }));
		expect(isolde.update).toHaveBeenLastCalledWith({ "system.steed": "Actor.pony" });
		expect(lastText()).toContain("raiders.grand.pony");
		game.users[0].getFlag = () => "knight";
		picks = ["sea", "travel", "sail"];
		await makeRaider(Object.assign(knight(), { testUserPermission: () => true }));
		expect(Actor.implementation.create).toHaveBeenCalledTimes(1);
	});

	it("keeps the Virtues and Guard of a Knight who has rolled them", async () => {
		const isolde = knight({ vig: 14 });
		picks = ["sea", "travel", "sail"];
		await makeRaider(isolde);
		expect(Object.keys(isolde.update.mock.calls[0][0])).toEqual(["system.knightType", `flags.${SYSTEM_ID}.raider`]);
		expect(lastText()).toMatch(/^raiders\.new\.madeUnrolled /);
		expect(fillKnightByHand).not.toHaveBeenCalled();
	});

	it("gives somebody made a Raider again only what they don't carry still", async () => {
		const flagged = (kind, key) => ({ getFlag: (_scope, flag) => ({ raiderGave: kind, raiderKey: key })[flag] });
		const isolde = Object.assign(knight(), { items: [flagged("kit", "blade"), flagged("kit", "axe"), flagged("kit", "javelins"), flagged("kit", "furs"), { getFlag: () => undefined }] });
		picks = ["ice", "thorns", "sail"];
		await makeRaider(isolde);
		// The shield they've since lost comes again, and so do the thorns they never had.
		expect(isolde.createEmbeddedDocuments.mock.calls[0][1].map(({ name }) => name).filter((name) => name.startsWith("raiders.items."))).toEqual(["raiders.items.shield", "raiders.items.thorns"]);
	});

	it("makes nobody a Raider with a choice left unmade, twice over, or while it isn't in use", async () => {
		const isolde = knight();
		picks = ["ice", "toil"];
		await expect(makeRaider(isolde)).resolves.toBeNull();
		await expect(makeRaider(knight({ flags: { raider: { feats: [] } } }))).resolves.toBeNull();
		on = false;
		picks = ["ice", "toil", "sail"];
		await expect(makeRaider(isolde)).resolves.toBeNull();
		expect(isolde.update).not.toHaveBeenCalled();
	});

	it("offers it in the menu of a Knight's own sheet, never a Squire's, an NPC Knight's or a Raider's", () => {
		registerRaiders();
		const menu = (actor) => {
			const controls = [];
			hooks.getHeaderControlsApplicationV2({ document: actor }, controls);
			return controls.map(({ label }) => label);
		};
		expect(menu(knight())).toEqual(["bastionland.raiders.new.button"]);
		// Somebody a Raider already is offered the way back.
		expect(menu(knight({ flags: { raider: { feats: [] } } }))).toEqual(["bastionland.raiders.unmake.button"]);
		expect(menu({ ...knight(), type: "npcKnight" })).toEqual([]);
		const squire = knight();
		squire.system.isSquire = true;
		expect(menu(squire)).toEqual([]);
		on = false;
		expect(menu(knight())).toEqual([]);
		// The way back stays with the mode off.
		expect(menu(knight({ flags: { raider: { feats: [] } } }))).toEqual(["bastionland.raiders.unmake.button"]);
	});

	it("shows a Raider's Gold and standing where a Knight's sheet shows Glory and Rank", () => {
		const brand = knight({ flags: { raider: { feats: [] } } });
		brand.system.glory = 7;
		const standing = raiderStanding(brand);
		expect(standing).toMatchObject({ label: "raiders.gold.label", heading: "raiders.gold.standing", next: 'raiders.gold.toNext {"needed":2,"rank":"raiders.gold.ranks.bear"}' });
		expect(standing.ranks.map(({ key, glory, active }) => [key, glory, active])).toEqual([["worm", 0, false], ["crow", 3, false], ["wolf", 6, true], ["bear", 9, false], ["hawk", 12, false]]);
		brand.system.glory = 12;
		expect(raiderStanding(brand).next).toBe("raiders.gold.highest");
		expect(raiderStanding(knight())).toBeNull();
		// A Knight's sheet again while Raider Mode is off.
		on = false;
		expect(raiderStanding(brand)).toBeNull();
	});

	it("makes a Raider a Knight again once it's agreed to, taking only the knacks their choices gave", async () => {
		const brand = knight({ flags: { raider: { feats: [] } } });
		const item = (id, type, gave) => ({ id, type, getFlag: () => gave });
		brand.items = [item("axe", "weapon", "kit"), item("knack", "ability", "knack"), item("own", "ability", undefined)];
		brand.deleteEmbeddedDocuments = vi.fn(async () => []);
		confirms = false;
		await expect(unmakeRaider(brand)).resolves.toBeNull();
		expect(brand.unsetFlag).not.toHaveBeenCalled();
		confirms = true;
		await expect(unmakeRaider(brand)).resolves.toBe(brand);
		expect(brand.deleteEmbeddedDocuments).toHaveBeenCalledWith("Item", ["knack"]);
		expect(brand.unsetFlag).toHaveBeenCalledWith(SYSTEM_ID, "raider");
		await expect(unmakeRaider(knight())).resolves.toBeNull();
		// It works with the mode off too.
		on = false;
		const una = knight({ flags: { raider: { feats: [] } } });
		await expect(unmakeRaider(una)).resolves.toBe(una);
	});

	it("launches one Longship: a ship of 7GD, a Sea Wolf rolled, and the crew as a Warband, all armed", async () => {
		const made = [];
		globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OBSERVER: 2 } };
		globalThis.Actor = { implementation: { createDocuments: vi.fn(async (data) => { made.push(...data); return data; }) } };
		dice = [14, 9, 18, 7];
		await launchLongship();
		const [ship, wolf, crew] = made;
		expect(ship).toMatchObject({ type: "structure", ownership: { default: 2 }, system: { kind: "ship", guard: { value: 7, max: 7 }, armour: 1 } });
		expect(wolf).toMatchObject({ type: "npc", system: { armour: 1, virtues: { vig: { value: 14, max: 14 }, cla: { value: 9, max: 9 }, spi: { value: 18, max: 18 } }, guard: { value: 7, max: 7 } } });
		expect(crew).toMatchObject({ type: "npc", system: { scale: "warband", armour: 1, virtues: { vig: { value: 13 }, cla: { value: 10 }, spi: { value: 10 } }, guard: { value: 4, max: 4 } } });
		expect(wolf.items.map(({ system }) => system.damage)).toEqual(["d8", "d4", "d6", "d6"]);
		expect(wolf.items[0].system.hefty).toBe(true);
		expect(wolf.items[2].system.quantity).toEqual({ value: 3, max: 3 });
		expect(made.every((each) => each.flags[SYSTEM_ID].raiderShip)).toBe(true);
		// With one sailing, a second isn't launched over it.
		const sheet = { render: vi.fn() };
		game.actors = [{ name: "Longship", type: "structure", sheet, getFlag: () => true }];
		await launchLongship();
		expect(Actor.implementation.createDocuments).toHaveBeenCalledTimes(1);
		expect(sheet.render).toHaveBeenCalledWith(true);
		delete globalThis.CONST;
	});

	it("draws a Grand Company's lots for the players, one each, and tells the table", async () => {
		game.users = [{ name: "Referee", isGM: true }, ...["Ada", "Bo", "Cy"].map((name) => ({ name, isGM: false, setFlag: vi.fn() }))];
		const drawn = await drawGrandCompany();
		// Each lot is kept with its player, so a Raider made for them has a pony in place of a ship.
		expect(game.users.slice(1).map((user) => user.setFlag.mock.calls[0][2])).toEqual(drawn.map(({ kind }) => kind));
		expect(drawn.map(({ name }) => name)).toEqual(["Ada", "Bo", "Cy"]);
		expect(drawn.map(({ kind }) => kind).sort()).toEqual(["knight", "raider", "squire"]);
		expect(vi.mocked(postCard).mock.calls.at(-1)[2].entries).toHaveLength(3);
		game.users = [{ name: "Referee", isGM: true }];
		await expect(drawGrandCompany()).resolves.toBeNull();
		expect(ui.notifications.warn).toHaveBeenCalledWith("raiders.grand.nobody");
	});

	it("offers the Referee alone the Longship or the Grand Company, only while Raider Mode is in use", async () => {
		game.users = [{ name: "Ada", isGM: false, setFlag: vi.fn() }];
		picks = ["grand"];
		await expect(raiderTools()).resolves.toEqual([{ name: "Ada", kind: expect.any(String) }]);
		picks = [];
		await expect(raiderTools()).resolves.toBeNull();
		game.user.isGM = false;
		picks = ["grand"];
		await expect(raiderTools()).resolves.toBeNull();
		game.user.isGM = true;
		on = false;
		await expect(Promise.all([raiderTools(), launchLongship(), drawGrandCompany()])).resolves.toEqual([null, null, null]);
	});
});

describe("Curse, Roar and Gust", () => {
	const lastFlags = () => vi.mocked(postCard).mock.calls.at(-1)[3].flags?.[SYSTEM_ID]?.featMark;
	const inFight = (actor, ...others) => {
		const turns = [actor, ...others].map((each, index) => ({ id: `c${index}`, actor: each }));
		game.combat = { id: "fight", started: true, round: 2, turn: 0, turns, combatant: turns[0], combatants: turns };
		fights = [{ combat: game.combat }];
	};
	const named = (name) => Object.assign(knight(), { name, uuid: `Actor.${name}`, key: name });

	it("keep on their card what holds over the turns to come", async () => {
		const isolde = named("Isolde");
		const moss = named("Moss");
		inFight(isolde, moss);
		picks = ["Moss"];
		await useStrangeFeat(isolde, "isles", strangeFeat("isles", "curse"));
		expect(lastFlags()).toEqual({ key: "curse", by: "Actor.Isolde", byName: "Isolde", target: "Actor.Moss", place: { combat: "fight", round: 2, turn: 0, combatant: "c0" } });
		expect(lastText()).toContain("strangeKnights.curse.laid");
		dice = [6];
		await useStrangeFeat(isolde, "tundra", strangeFeat("tundra", "roar"));
		expect(lastFlags()).toMatchObject({ key: "roar", target: null });
	});

	it("cost nothing where nobody is chosen to Curse, and leave the counting to the table outside a fight", async () => {
		const isolde = named("Isolde");
		inFight(isolde, named("Moss"));
		await expect(useStrangeFeat(isolde, "isles", strangeFeat("isles", "curse"))).resolves.toBeNull();
		expect(isolde.update).not.toHaveBeenCalled();
		game.combat = null;
		fights = [];
		await useStrangeFeat(isolde, "isles", strangeFeat("isles", "curse"));
		expect(lastFlags()).toBeUndefined();
		expect(lastText()).toContain("strangeKnights.marks.byHand");
	});

	it("moves the Knight's Token only to a spot they can see, past whatever is between", async () => {
		const isolde = named("Isolde");
		const document = { elevation: 0, getSnappedPosition: ({ x, y }) => ({ x: Math.round(x / 100) * 100, y: Math.round(y / 100) * 100 }), move: vi.fn(async () => true) };
		isolde.getActiveTokens = () => [{ document, w: 100, h: 100 }];
		globalThis.canvas = { ready: true, scene: { tokenVision: true }, visibility: { testVisibility: ({ x }) => x < 500 } };
		spots = [{ x: 900, y: 100 }, { x: 440, y: 260 }];
		dice = [6];
		await useStrangeFeat(isolde, "tundra", strangeFeat("tundra", "gust"));
		expect(ui.notifications.warn).toHaveBeenCalledWith("strangeKnights.gust.unseen");
		expect(document.move).toHaveBeenCalledWith({ x: 400, y: 200, action: "blink" }, { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
		// Lost on its 1, it moves nobody.
		dice = [1];
		await useStrangeFeat(isolde, "tundra", strangeFeat("tundra", "gust"));
		expect(document.move).toHaveBeenCalledOnce();
		delete globalThis.canvas;
	});
});
