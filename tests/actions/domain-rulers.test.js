import { beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * A Domain's rulers, heirs and Seasons (p17, p20–21): who may take it, how the
 * Knights' links follow a new ruler, what the Referee is told of a ruler who
 * dies or is deleted, the leverage only the Referee hears, and the rolls made
 * once a Season.
 */

/** What the windows answer, and what the active GM answers when asked. */
let formData;
let confirmed;
let answered;
/** The d6s the next rolls give, in order. */
let rolled;

vi.mock("../../module/apps/ui.js", () => ({
	chooseDialog: vi.fn(),
	confirmDialog: vi.fn(async () => confirmed),
	inputDialog: vi.fn(async () => formData)
}));
// Like the real one, with no GM there is nobody to answer.
vi.mock("../../module/ask-gm.js", () => ({ askActiveGM: vi.fn(async () => (globalThis.game?.users?.activeGM ? answered : false)) }));
vi.mock("../../module/compat.js", () => ({ queryAsker: (context) => context?.user ?? null }));
/** The art index Import PDF wrote, or null before it. */
let artIndex = null;
vi.mock("../../module/book-art/art-index.js", () => ({ loadArtIndex: async () => artIndex }));
vi.mock("../../module/chat/cards.js", () => ({
	postCard: vi.fn(async (_actor, _template, context, options) => ({ context, options })),
	registerCardButtons: vi.fn(),
	t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key),
	warn: vi.fn()
}));
vi.mock("../../module/actions/calendar.js", () => ({ getCalendar: () => ({ age: 1, year: 1, season: "spring", day: 1, phase: "morning" }) }));
vi.mock("../../module/actions/court.js", () => ({
	knightsBesidesRuler: (domain) => game.actors.filter((actor) => ["knight", "npcKnight"].includes(actor.type)
		&& !actor.system.slain && !actor.system.isSquire && actor.name !== domain.system.ruler),
	seatCircle: vi.fn(async () => true)
}));
vi.mock("../../module/actions/referee-rolls.js", () => ({ rollSpark: vi.fn(async () => ({ roll: {}, prompt: "Rivalry Letters" })) }));
vi.mock("../../module/actions/succession.js", () => ({
	namedHeirOf: (knight) => game.actors.find((actor) => actor.uuid === knight.system.successor) ?? null
}));
vi.mock("../../module/actions/knights.js", () => ({
	worldKnights: (keep = () => true) => game.actors.filter((actor) => ["knight", "npcKnight"].includes(actor.type) && keep(actor)),
	seenOrChosen: (chosen) => (knight) => Boolean(knight.visible) || Boolean(chosen(knight))
}));
vi.mock("../../module/actions/timeline-events.js", () => ({
	timelineCollections: vi.fn(),
	timelineCrisisResolved: vi.fn(),
	timelineCrisisRoll: vi.fn(),
	timelineDrama: vi.fn(),
	timelineNewRuler: vi.fn()
}));

const dominion = await import("../../module/actions/dominion.js");
const { postCard, warn } = await import("../../module/chat/cards.js");
const { confirmDialog, inputDialog } = await import("../../module/apps/ui.js");
const { askActiveGM } = await import("../../module/ask-gm.js");
const { seatCircle } = await import("../../module/actions/court.js");
const { timelineCollections, timelineDrama } = await import("../../module/actions/timeline-events.js");

/** Every Actor update made, in order. */
let updated;

/** @returns {object} An Actor that writes what it's given into its system, as Foundry does. */
function makeActor({ id, type, name, system = {}, isOwner = true, visible = true }) {
	const actor = {
		id,
		uuid: `Actor.${id}`,
		documentName: "Actor",
		type,
		name,
		isOwner,
		visible,
		system,
		testUserPermission: (user) => user?.owns?.includes(id) ?? false,
		update: vi.fn(async (changes) => {
			updated.push({ _id: id, ...changes });
			for (const [path, value] of Object.entries(changes)) {
				const keys = path.replace(/^system\./, "").split(".");
				const last = keys.pop();
				keys.reduce((node, key) => (node[key] ??= {}), actor.system)[last] = value;
			}
		})
	};
	return actor;
}

const knight = (id, name, system = {}, more = {}) => makeActor({ id, type: "knight", name, system: { domain: "", successor: "", slain: false, isSquire: false, ...system }, ...more });
const domain = (id, name, system = {}, more = {}) => makeActor({
	id,
	type: "domain",
	name,
	system: { ruler: "", successor: "", crises: [], council: { steward: "", circle: [] }, court: {}, ...system },
	...more
});

/** Put the Actors in the world, looked up by id or uuid as Foundry's collection and fromUuidSync do. */
function world(...actors) {
	game.actors = Object.assign(actors, { get: (id) => actors.find((actor) => actor.id === id) });
	globalThis.fromUuidSync = (uuid) => actors.find((actor) => actor.uuid === uuid) ?? null;
}

beforeEach(() => {
	vi.clearAllMocks();
	artIndex = null;
	formData = null;
	confirmed = true;
	answered = true;
	rolled = [];
	updated = [];
	globalThis.game = { user: { isGM: true }, users: { activeGM: { isSelf: true }, get: (id) => ({ tal: { isGM: false }, wren: { isGM: false }, gm: { isGM: true } })[id] }, actors: [] };
	globalThis.CONFIG = { queries: {} };
	globalThis.Roll = class {
		async evaluate() {
			this.total = rolled.shift() ?? 4;
			return this;
		}
	};
	globalThis.Actor = {
		implementation: {
			updateDocuments: vi.fn(async (updates) => {
				for (const { _id, ...changes } of updates) {
					const actor = game.actors.get(_id);
					updated.push({ _id, ...changes });
					if (actor && "system.domain" in changes) actor.system.domain = changes["system.domain"];
				}
			})
		}
	};
	globalThis.foundry = {
		utils: {
			getProperty: (object, path) => path.split(".").reduce((node, key) => node?.[key], object),
			isEmpty: (value) => !Object.keys(value ?? {}).length
		}
	};
});

describe("who may take a Domain (p7, p21)", () => {
	it("offers no Squire or Slain Knight as the new ruler", async () => {
		world(knight("k1", "Tal"), knight("k2", "Moss", { slain: true }), knight("s1", "Pip", { isSquire: true }), domain("d1", "Ashford"));
		await dominion.seizeDomain(game.actors.get("d1"));
		expect(inputDialog.mock.calls[0][0].context.knights.map(({ name }) => name)).toEqual(["Tal"]);
	});

	it("says a named successor who is Slain leaves no living heir, and doesn't write them in", async () => {
		const moss = knight("k2", "Moss", { slain: true });
		const tal = knight("k1", "Tal", { domain: "Actor.d1", successor: moss.uuid });
		world(tal, moss, domain("d1", "Ashford", { ruler: "Tal" }));
		expect(dominion.domainSuccessor(game.actors.get("d1"))).toEqual({ name: "", fallen: "Moss" });
		expect(dominion.namedSuccessor(game.actors.get("d1"))).toBe("");
		await dominion.passOnDomain(game.actors.get("d1"));
		const { name, hint } = inputDialog.mock.calls[0][0].context;
		expect(name).toBe("");
		expect(hint).toContain("domain.passOn.heirFell");
	});

	it("reads a successor written on the Domain as fallen only when every Knight of that name is Slain", () => {
		world(knight("k2", "Moss", { slain: true }), domain("d1", "Ashford", { ruler: "Tal", successor: "Moss" }), domain("d2", "Bree", { successor: "Lord Quill" }));
		expect(dominion.domainSuccessor(game.actors.get("d1"))).toEqual({ name: "", fallen: "Moss" });
		expect(dominion.domainSuccessor(game.actors.get("d2"))).toEqual({ name: "Lord Quill", fallen: "" });
	});
});

describe("a Knight dropped on a Domain (p20)", () => {
	it("lets a player make their Knight the ruler only of a Domain they own or that names them already", async () => {
		game.user = { isGM: false };
		const tal = knight("k1", "Tal");
		const theirs = domain("d1", "Ashford", { ruler: "Moss" }, { isOwner: false });
		const named = domain("d2", "Bree", { ruler: "Tal" }, { isOwner: false });
		const mine = domain("d3", "Carn");
		world(tal, theirs, named, mine);
		expect(await dominion.linkKnightDomain(tal, theirs)).toBe(false);
		expect(tal.update).not.toHaveBeenCalled();
		expect(warn).toHaveBeenCalledWith("domain.notYoursToRule", { knight: "Tal", domain: "Ashford" });
		expect(await dominion.linkKnightDomain(tal, named)).toBe(true);
		expect(tal.system.domain).toBe("Actor.d2");
		expect(await dominion.linkKnightDomain(tal, mine)).toBe(true);
		expect(tal.system.domain).toBe("Actor.d3");
		expect(mine.system.ruler).toBe("Tal");
	});

	it("lets the Referee link any Knight to any Domain", async () => {
		const tal = knight("k1", "Tal");
		const theirs = domain("d1", "Ashford", { ruler: "Moss" }, { isOwner: false });
		world(tal, theirs);
		expect(await dominion.linkKnightDomain(tal, theirs)).toBe(true);
		expect(tal.system.domain).toBe("Actor.d1");
	});
});

describe("a new ruler (p20–21)", () => {
	it("moves the Knights' links, and takes the new ruler out of the Circle", async () => {
		const tal = knight("k1", "Tal", { domain: "Actor.d1" });
		const moss = knight("k2", "Moss");
		const ashford = domain("d1", "Ashford", { ruler: "Tal", council: { steward: "", circle: ["k2", "k3"] } });
		world(tal, moss, ashford);
		formData = { knight: moss.uuid, name: "" };
		await dominion.passOnDomain(ashford);
		expect(ashford.update).toHaveBeenCalledWith({ "system.ruler": "Moss", "system.council.circle": ["k3"], "system.successor": "" });
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith([{ _id: "k1", "system.domain": "" }, { _id: "k2", "system.domain": "Actor.d1" }]);
	});

	it("asks the active GM to move the links of Knights a player doesn't own, as joinCompany does", async () => {
		game.user = { isGM: false };
		const tal = knight("k1", "Tal", { domain: "Actor.d1" }, { isOwner: false });
		const moss = knight("k2", "Moss");
		const ashford = domain("d1", "Ashford", { ruler: "Tal" });
		world(tal, moss, ashford);
		formData = { knight: moss.uuid, name: "" };
		await dominion.seizeDomain(ashford);
		expect(askActiveGM).toHaveBeenCalledWith(`${SYSTEM_ID}.domainRuler`, { domainId: "d1", knightId: "k2" }, expect.any(String));
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
	});

	it("moves only this player's own Knights, and says so, with no Referee to ask", async () => {
		game.user = { isGM: false };
		game.users.activeGM = null;
		const tal = knight("k1", "Tal", { domain: "Actor.d1" }, { isOwner: false });
		const moss = knight("k2", "Moss");
		const ashford = domain("d1", "Ashford", { ruler: "Tal" });
		world(tal, moss, ashford);
		formData = { knight: moss.uuid, name: "" };
		await dominion.seizeDomain(ashford);
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith([{ _id: "k2", "system.domain": "Actor.d1" }]);
		expect(warn).toHaveBeenCalledWith("domain.rulerLinksNeedReferee", { name: "Ashford" });
	});

	it("answers a player's ask only for a Domain they own, and only for the ruler it names", async () => {
		const tal = knight("k1", "Tal", { domain: "Actor.d1" });
		const moss = knight("k2", "Moss");
		const ashford = domain("d1", "Ashford", { ruler: "Moss" });
		world(tal, moss, ashford);
		expect(await dominion.onRulerQuery({ domainId: "d1", knightId: "k2" }, { user: { owns: [] } })).toBe(false);
		expect(await dominion.onRulerQuery({ domainId: "d1", knightId: "k1" }, { user: { owns: ["d1"] } })).toBe(false);
		expect(await dominion.onRulerQuery({ domainId: "d1", knightId: "k2" }, { user: { owns: ["d1"] } })).toBe(true);
		expect([tal.system.domain, moss.system.domain]).toEqual(["", "Actor.d1"]);
	});

	/** An NPC a Domain mustered, or one it didn't. */
	const warband = (id, name, by, ownership) => ({ ...makeActor({ id, type: "npc", name }), ownership, getFlag: (_scope, key) => (key === "musteredBy" ? by : undefined) });
	/** Ash, its Militia, another Domain's Riders, and Eve, whom Wren plays and everyone can look at. */
	const passing = () => {
		const ash = Object.assign(domain("d1", "Ash", { ruler: "Eve" }), { ownership: { default: 0, tal: 3 } });
		const eve = Object.assign(knight("k2", "Eve"), { ownership: { default: 2, wren: 3 } });
		world(ash, eve, warband("w1", "Militia", "d1", { default: 0, tal: 3 }), warband("w2", "Riders", "d9", { default: 0 }));
		return { ash, eve };
	};
	const raised = { default: 2, tal: 3, wren: 3 };

	it("shares the Domain and the Warbands it raised with whoever plays its new ruler, and takes them from nobody", async () => {
		const { ash, eve } = passing();
		await dominion.changeRuler(ash, { name: "Eve", knight: eve });
		expect(updated.filter((changes) => "ownership" in changes)).toEqual([{ _id: "d1", ownership: raised }, { _id: "w1", ownership: raised }]);
	});

	it("shares nothing with a Knight only the Referee sees, or a name written in", async () => {
		const { ash, eve } = passing();
		eve.ownership = { default: 0, gm: 0 };
		await dominion.changeRuler(ash, { name: "Eve", knight: eve });
		await dominion.changeRuler(ash, { name: "Old Hal", knight: null });
		expect(updated.some((changes) => "ownership" in changes)).toBe(false);
	});

	it("has the Referee's client share them when a player passes it on, even one who owns every Knight", async () => {
		const { ash, eve } = passing();
		game.user.isGM = false;
		await dominion.changeRuler(ash, { name: "Eve", knight: eve });
		expect(updated.some((changes) => "ownership" in changes)).toBe(false);
		expect(askActiveGM).toHaveBeenCalledWith(`${SYSTEM_ID}.domainRuler`, { domainId: "d1", knightId: "k2" }, expect.any(String));
		game.user.isGM = true;
		updated = [];
		expect(await dominion.onRulerQuery({ domainId: "d1", knightId: "k2" }, { user: { owns: ["d1"] } })).toBe(true);
		expect(updated).toEqual([{ _id: "k2", "system.domain": "Actor.d1" }, { _id: "d1", ownership: raised }, { _id: "w1", ownership: raised }]);
	});

	it("still links a player's own Knight with no Referee to ask, and says what's left to share", async () => {
		const { ash, eve } = passing();
		game.user.isGM = false;
		game.users.activeGM = null;
		await dominion.changeRuler(ash, { name: "Eve", knight: eve });
		expect(eve.system.domain).toBe("Actor.d1");
		expect(warn).toHaveBeenCalledWith("domain.rulerShareNeedsReferee", { name: "Ash", names: "Ash, Militia" });
	});

	it("says nothing is left to share where only a Referee, or a user since deleted, goes without", async () => {
		const { ash, eve } = passing();
		game.user.isGM = false;
		game.users.activeGM = null;
		eve.ownership = { default: 0, tal: 3, gm: 3, gone: 3 };
		await dominion.changeRuler(ash, { name: "Eve", knight: eve });
		expect(eve.system.domain).toBe("Actor.d1");
		expect(askActiveGM).not.toHaveBeenCalled();
		expect(warn).not.toHaveBeenCalled();
	});

	it("warns when the new ruler already rules another Domain, whose link their sheet gives up", async () => {
		const moss = knight("k2", "Moss", { domain: "Actor.d2" });
		const bree = domain("d2", "Bree", { ruler: "Moss" });
		const ashford = domain("d1", "Ashford", { ruler: "Tal" });
		world(moss, bree, ashford);
		formData = { knight: moss.uuid, name: "" };
		await dominion.seizeDomain(ashford);
		expect(warn).toHaveBeenCalledWith("domain.rulesAnother", { name: "Moss", other: "Bree", domain: "Ashford" });
	});
});

describe("a ruler who dies or leaves the world (p21)", () => {
	it("tells the Referee of every Domain a Slain Knight ruled, not just the one their sheet links", async () => {
		const tal = knight("k1", "Tal", { domain: "Actor.d1", slain: true });
		world(tal, domain("d1", "Ashford", { ruler: "Tal" }), domain("d2", "Bree", { ruler: "Tal" }), domain("d3", "Cole", { ruler: "Moss" }));
		const cards = await dominion.noticeRulerSlain(tal, { system: { slain: true } });
		expect(cards.map(({ options }) => options.flags[SYSTEM_ID].passOn)).toEqual(["Actor.d1", "Actor.d2"]);
	});

	it("leaves out a Domain another Knight of the same name rules", async () => {
		const tal = knight("k1", "Tal", { domain: "Actor.d1", slain: true });
		const other = knight("k9", "Tal", { domain: "Actor.d2" });
		world(tal, other, domain("d1", "Ashford", { ruler: "Tal" }), domain("d2", "Bree", { ruler: "Tal" }));
		const cards = await dominion.noticeRulerSlain(tal, { system: { slain: true } });
		expect(cards).toHaveLength(1);
	});

	it("says there's no living heir when the successor is Slain too", async () => {
		const moss = knight("k2", "Moss", { slain: true });
		const tal = knight("k1", "Tal", { domain: "Actor.d1", successor: moss.uuid, slain: true });
		world(tal, moss, domain("d1", "Ashford", { ruler: "Tal" }));
		const [card] = await dominion.noticeRulerSlain(tal, { system: { slain: true } });
		expect(card.context.text).toContain("domain.rulerSlainBare");
		expect(card.context.text).toContain("domain.noLivingHeir");
	});

	it("tells of a ruler deleted from the world, but not one told of already as Slain", async () => {
		const tal = knight("k1", "Tal", { domain: "Actor.d1" });
		world(domain("d1", "Ashford", { ruler: "Tal" }));
		const [card] = await dominion.noticeRulerDeleted(tal);
		expect(card.context.text).toContain("domain.rulerGone");
		expect(await dominion.noticeRulerDeleted(knight("k2", "Tal", { domain: "Actor.d1", slain: true }))).toEqual([]);
		game.users.activeGM.isSelf = false;
		expect(await dominion.noticeRulerDeleted(tal)).toEqual([]);
	});
});

describe("Drama in Court's leverage (p21)", () => {
	it("keeps the Drama table's prompt on the Timeline beside what came of it", async () => {
		artIndex = { spark: [{ key: "civilisation", tables: [{ name: "Drama" }] }] };
		rolled = [4];
		await dominion.dramaInCourt(domain("d1", "Ashford"));
		expect(timelineDrama.mock.calls[0][1].prompt).toContain("domain.dramaPrompt");
	});

	it("keeps no prompt before the Spark Tables are imported", async () => {
		rolled = [4];
		await dominion.dramaInCourt(domain("d1", "Ashford"));
		expect(timelineDrama.mock.calls[0][1].prompt).toBeNull();
	});

	const court = { c1: { role: "courtier", name: "Wren", leverage: "Letters", note: "Wants a seat", at: 1 } };

	it("says who the Court has where the drama falls to nobody: no one at all, or only the Company's own Knights", async () => {
		const hinted = () => postCard.mock.calls.findLast(([, template]) => template === "report")[2].hint;
		rolled = [4];
		await dominion.dramaInCourt(domain("d1", "Ashford"));
		expect(hinted()).toContain("domain.court.emptyHint");
		const tal = knight("k1", "Tal");
		const ashford = domain("d1", "Ashford", { court: { c1: { role: "courtier", name: "Tal", knight: "k1", at: 1 } } });
		world(tal, ashford);
		rolled = [4];
		await dominion.dramaInCourt(ashford);
		expect(hinted()).toContain("domain.court.companyHint");
	});

	it("posts the courtier without their leverage, and whispers that to the Referee", async () => {
		rolled = [4, 1];
		const ashford = domain("d1", "Ashford", { court });
		world(ashford);
		await dominion.dramaInCourt(ashford);
		const [report, whisper] = [postCard.mock.calls.find(([, template]) => template === "report"), postCard.mock.calls.find(([, template]) => template === "note")];
		expect(report[2].entries[0].lines).toEqual(["Wants a seat"]);
		expect(JSON.stringify(report[2])).not.toContain("Letters");
		expect(whisper[2].text).toContain("Letters");
		expect(whisper[3].mode).toBe("gm");
	});

	it("has a player ask the active GM to whisper it, rather than whisper it themselves", async () => {
		rolled = [4, 1];
		game.user = { isGM: false };
		const ashford = domain("d1", "Ashford", { court });
		world(ashford);
		await dominion.dramaInCourt(ashford);
		expect(askActiveGM).toHaveBeenCalledWith(`${SYSTEM_ID}.courtLeverage`, { domainId: "d1", memberId: "c1" }, expect.any(String));
		expect(postCard.mock.calls.some(([, template]) => template === "note")).toBe(false);
	});

	it("tells a player the Referee wasn't told, with nobody to ask or a refusal", async () => {
		game.user = { isGM: false };
		const ashford = domain("d1", "Ashford", { court });
		world(ashford);
		game.users.activeGM = null;
		expect(await dominion.tellLeverage(ashford, "c1")).toBeNull();
		expect(warn).toHaveBeenLastCalledWith("domain.court.leverageNeedsReferee", { name: "Ashford" });
		game.users.activeGM = { isSelf: false };
		answered = false;
		expect(await dominion.tellLeverage(ashford, "c1")).toBeNull();
		expect(warn).toHaveBeenLastCalledWith("domain.court.leverageRefused", { name: "Ashford" });
		answered = true;
		warn.mockClear();
		expect(await dominion.tellLeverage(ashford, "c1")).toBe(true);
		expect(warn).not.toHaveBeenCalled();
	});

	it("whispers for a player only of a Domain they own", async () => {
		const ashford = domain("d1", "Ashford", { court });
		world(ashford);
		expect(await dominion.onLeverageQuery({ domainId: "d1", memberId: "c1" }, { user: { owns: [] } })).toBe(false);
		expect(await dominion.onLeverageQuery({ domainId: "d1", memberId: "c1" }, { user: { owns: ["d1"] } })).toBe(true);
	});
});

describe("Increased Collections (p20–21)", () => {
	it("asks who of the Circle rides away in a misrule it brings, and says how that misrule ends", async () => {
		rolled = [1];
		const ashford = domain("d1", "Ashford", { council: { steward: "r1", circle: ["k2"] } });
		await dominion.increasedCollections(ashford);
		expect(seatCircle).toHaveBeenCalledWith(ashford, { intro: expect.stringContaining("domain.misruleLeave") });
		expect(postCard.mock.calls[0][2].hint).toContain("domain.collectionsMisruleEnds");
	});

	it("says when no Steward sits on the Council", async () => {
		rolled = [5];
		await dominion.increasedCollections(domain("d1", "Ashford"));
		expect(postCard.mock.calls[0][2].hint).toContain("domain.collectionsNoSteward");
	});

	it("offers to resolve Debt with the coffers filled, and resolves it when that's taken", async () => {
		rolled = [5];
		const ashford = domain("d1", "Ashford", { crises: ["chaos", "debt"], council: { steward: "r1", circle: [] } });
		await dominion.increasedCollections(ashford);
		expect(confirmDialog).toHaveBeenCalledTimes(1);
		expect(ashford.system.crises).toEqual(["chaos"]);
	});

	it("offers nothing for Debt in a misrule, or without Debt", async () => {
		rolled = [1];
		await dominion.increasedCollections(domain("d1", "Ashford", { crises: ["debt"] }));
		rolled = [5];
		await dominion.increasedCollections(domain("d2", "Bree", { crises: ["chaos"] }));
		expect(confirmDialog).not.toHaveBeenCalled();
	});

	it("keeps on the Timeline what came of it, with the Crisis it brought or the misrule", async () => {
		rolled = [2, 3];
		const ashford = domain("d1", "Ashford");
		await dominion.increasedCollections(ashford);
		expect(timelineCollections).toHaveBeenCalledWith(ashford, { result: "crisis", crises: ["domain.crises." + ashford.system.crises[0] + ".name"] });
		rolled = [1];
		await dominion.increasedCollections(ashford);
		expect(timelineCollections).toHaveBeenLastCalledWith(ashford, { result: "misrule", crises: [] });
	});
});

describe("once a Season (p20–21)", () => {
	it("confirms a second Crisis Roll this Season, and rolls nothing when refused", async () => {
		confirmed = false;
		const { seasonKey } = await import("../../module/rules/time.js");
		const ashford = domain("d1", "Ashford", { crisisRolled: seasonKey({ age: 1, year: 1, season: "spring", day: 1, phase: "morning" }) });
		expect(await dominion.crisisRollOnce(ashford)).toBeNull();
		expect(confirmDialog).toHaveBeenCalledTimes(1);
		expect(ashford.update).not.toHaveBeenCalled();
	});

	it("rolls the first without asking", async () => {
		const ashford = domain("d1", "Ashford");
		await dominion.crisisRollOnce(ashford);
		expect(confirmDialog).not.toHaveBeenCalled();
		expect(ashford.update).toHaveBeenCalled();
	});

	it("confirms a second Drama in Court this Season", async () => {
		confirmed = false;
		const { seasonKey } = await import("../../module/rules/time.js");
		const ashford = domain("d1", "Ashford", { dramaRolled: seasonKey({ age: 1, year: 1, season: "spring", day: 1, phase: "morning" }) });
		expect(await dominion.dramaOnce(ashford)).toBeNull();
		expect(confirmDialog).toHaveBeenCalledTimes(1);
	});
});
