import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** What the window answers, and what it was asked. */
let answer;
let asked;

vi.mock("../../module/apps/ui.js", () => ({
	inputDialog: vi.fn(async (options) => {
		asked = options;
		return answer;
	})
}));
vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => null), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));

/** Each Knight's steed and followers, by the Knight's id. */
let riding = {};
vi.mock("../../module/actions/fallen.js", () => ({ announceFallenKnight: vi.fn(), companionsOf: (actor) => riding[actor.id] ?? [], worldCompanions: () => [] }));

const { chooseCompany } = await import("../../module/actions/time.js");
const { gainsGlory } = await import("../../module/actions/glory.js");
const { isKnight } = await import("../../module/rules/knight-types.js");

const knight = (id, name, age = "young") => ({ id, uuid: `Actor.${id}`, name, type: "knight", hasPlayerOwner: true, isOwner: true, system: { virtues: {}, age } });

beforeEach(() => {
	answer = null;
	asked = null;
	globalThis.game = { user: { isGM: true }, actors: [knight("tal", "Tal"), knight("moss", "Moss", "old")] };
	globalThis.canvas = { tokens: { controlled: [] } };
});

afterEach(() => {
	delete globalThis.game;
	delete globalThis.canvas;
});

describe("chooseCompany", () => {
	it("offers what each pursuit can make beside it, and keeps only what fits the pursuit picked (p17)", async () => {
		answer = {
			"include-0": true, "pursuit-0": "courtesy", "making-0": "court",
			"include-1": true, "pursuit-1": "service", "making-1": "favour"
		};
		const company = await chooseCompany({ title: "", icon: "", intro: "", ok: "", pursuits: ["service", "courtesy", "pilgrimage"] });
		expect(asked.context.members[0].makings.map(({ value }) => value)).toEqual(["dwelling", "other", "court", "contact", "favour", "myth", "landmark", "other"]);
		expect(asked.context.members[0].makings.map(({ pursuit }) => pursuit)).toEqual(["service", "service", "courtesy", "courtesy", "courtesy", "pilgrimage", "pilgrimage", "pilgrimage"]);
		expect(asked.render).toBeTypeOf("function");
		expect(company.map(({ actor, pursuit, making }) => [actor.name, pursuit, making])).toEqual([["Tal", "courtesy", "court"], ["Moss", "service", null]]);
	});

	it("never offers a Squire a place at Court, nor keeps one said for them (p7, p20)", async () => {
		game.actors[0].system.isSquire = true;
		answer = { "include-0": true, "pursuit-0": "courtesy", "making-0": "court", "include-1": true, "pursuit-1": "courtesy", "making-1": "court" };
		const company = await chooseCompany({ title: "", icon: "", intro: "", ok: "", pursuits: ["courtesy"] });
		expect(asked.context.members.map(({ makings }) => makings.map(({ value }) => value))).toEqual([["contact", "favour"], ["court", "contact", "favour"]]);
		expect(company.map(({ making }) => making)).toEqual([null, "court"]);
	});

	it("as an Age turns, ticks to grow older only those with a stage of life ahead", async () => {
		answer = { "include-0": true, "older-0": true, "include-1": true };
		const company = await chooseCompany({ title: "", icon: "", intro: "", ok: "", aging: true });
		expect(asked.context.members.map(({ older }) => older)).toEqual(['time.aging.grows {"age":"age.mature"}', null]);
		expect(company.map(({ older }) => older)).toEqual([true, false]);
	});

	it("lists the steed of a Knight left out, as one who needs no sleep has one that does (p18, p122)", async () => {
		const steed = { uuid: "Actor.dun", name: "Dun", type: "npc", isOwner: true, system: { virtues: {} } };
		riding = { tal: [steed] };
		answer = { "include-0": true, "include-1": true };
		try {
			const company = await chooseCompany({ title: "", icon: "", intro: "", ok: "", include: (actor) => actor.name !== "Tal", companions: true });
			expect(company.map(({ actor }) => actor.name)).toEqual(["Moss", "Dun"]);
			await chooseCompany({ title: "", icon: "", intro: "", ok: "", include: (actor) => actor.name !== "Tal" });
			expect(asked.context.members.map(({ name }) => name)).toEqual(["Moss"]);
		} finally {
			riding = {};
		}
	});

	it("lists only those given when the world's Knights and the selected Tokens aren't wanted", async () => {
		const boar = { uuid: "Actor.boar", name: "Boar", type: "npc", isOwner: true, system: { virtues: {} } };
		canvas.tokens.controlled = [{ actor: game.actors[0] }];
		answer = {};
		await chooseCompany({ title: "", icon: "", intro: "", ok: "", others: [boar], onlyGiven: true });
		expect(asked.context.members.map(({ name }) => name)).toEqual(["Boar"]);
		expect(asked.render).toBeUndefined();
	});

	it("leaves out NPCs and NPC Knights, even with their Tokens selected, but keeps a Knight no player holds yet", async () => {
		const boar = { uuid: "Actor.boar", name: "Boar", type: "npc", isOwner: true, system: { virtues: {} } };
		const brand = { ...knight("brand", "Sir Brand"), type: "npcKnight", hasPlayerOwner: false };
		const spare = { ...knight("spare", "Spare"), hasPlayerOwner: false };
		game.actors.push(brand, spare);
		canvas.tokens.controlled = [{ actor: boar }, { actor: brand }];
		answer = {};
		await chooseCompany({ title: "", icon: "", intro: "", ok: "" });
		expect(asked.context.members.map(({ name, included }) => [name, included])).toEqual([["Tal", true], ["Moss", true], ["Spare", false]]);
	});

	it("leaves out an NPC Knight's Squire too, even with their Token selected, but not a Company Knight's or a player's own", async () => {
		const squire = (id, name, serves) => ({ ...knight(id, name), system: { virtues: {}, age: "young", isSquire: true, serves } });
		const theirs = { ...squire("ned", "Ned", "Actor.brand"), hasPlayerOwner: false };
		const [ours, played] = [squire("wil", "Wil", "Actor.tal"), squire("tam", "Tam", "Actor.brand")];
		game.actors.push(theirs, ours, played);
		canvas.tokens.controlled = [{ actor: theirs }];
		globalThis.fromUuidSync = (uuid) => (uuid === "Actor.brand" ? { type: "npcKnight" } : { type: "knight" });
		answer = {};
		try {
			await chooseCompany({ title: "", icon: "", intro: "", ok: "" });
		} finally {
			delete globalThis.fromUuidSync;
		}
		expect(asked.context.members.map(({ name }) => name)).toEqual(["Tal", "Moss", "Wil", "Tam"]);
	});

	it("still lists whoever is named as present, and NPCs given to the Referee to tick", async () => {
		const carrier = { uuid: "Actor.carrier", name: "Carrier", type: "npc", isOwner: true, system: { virtues: {} } };
		const brand = { ...knight("brand", "Sir Brand"), type: "npcKnight", hasPlayerOwner: false };
		answer = {};
		await chooseCompany({ title: "", icon: "", intro: "", ok: "", present: [carrier], others: [brand] });
		expect(asked.context.members.map(({ name, included }) => [name, included])).toEqual([["Carrier", true], ["Sir Brand", false], ["Tal", true], ["Moss", true]]);
	});
});

describe("chooseCompany, Squires and companions", () => {
	afterEach(() => {
		riding = {};
	});

	it("offers a Squire no Succession or Legacy as the Age turns (p7, p17)", async () => {
		game.actors = [knight("tal", "Tal"), { ...knight("ned", "Ned"), system: { virtues: {}, age: "young", isSquire: true } }];
		answer = { "include-0": true, "pursuit-0": "legacy", "include-1": true, "pursuit-1": "legacy" };
		const company = await chooseCompany({ title: "", icon: "", intro: "", ok: "", pursuits: ["duty", "succession", "legacy"] });
		expect(asked.context.members.map(({ pursuits }) => pursuits.map(({ key }) => key))).toEqual([["duty", "succession", "legacy"], ["duty"]]);
		// A pursuit the Squire wasn't offered isn't taken, however the form came back.
		expect(company.map(({ pursuit }) => pursuit)).toEqual(["legacy", null]);
	});

	it("lists each Knight's steed and followers after the Knights, ticked as their Knight is", async () => {
		const steed = { uuid: "Actor.bayard", name: "Bayard", type: "npc", isOwner: true, system: { virtues: {} } };
		const guide = { uuid: "Actor.guide", name: "The Guide", type: "npc", isOwner: true, system: { virtues: {} } };
		riding = { tal: [steed, guide] };
		answer = {};
		await chooseCompany({ title: "", icon: "", intro: "", ok: "", companions: true });
		expect(asked.context.members.map(({ name, included }) => [name, included])).toEqual([["Tal", true], ["Moss", true], ["Bayard", true], ["The Guide", true]]);
	});

	it("shows a player only their own, unless the whole Company is wanted, and then not Knights who don't ride with it", async () => {
		game.user.isGM = false;
		const bram = { ...knight("bram", "Bram"), isOwner: false };
		const spare = { ...knight("spare", "Spare"), isOwner: false, hasPlayerOwner: false };
		const bayard = { uuid: "Actor.bayard", name: "Bayard", type: "npc", isOwner: false, system: { virtues: {} } };
		game.actors.push(bram, spare);
		riding = { bram: [bayard] };
		answer = {};
		await chooseCompany({ title: "", icon: "", intro: "", ok: "", companions: true });
		expect(asked.context.members.map(({ name }) => name)).toEqual(["Tal", "Moss"]);
		await chooseCompany({ title: "", icon: "", intro: "", ok: "", companions: true, wholeCompany: true });
		expect(asked.context.members.map(({ name }) => name)).toEqual(["Tal", "Moss", "Bram", "Bayard"]);
	});

	it("lists no companions unless asked", async () => {
		riding = { tal: [{ uuid: "Actor.bayard", name: "Bayard", type: "npc", isOwner: true, system: { virtues: {} } }] };
		answer = {};
		await chooseCompany({ title: "", icon: "", intro: "", ok: "" });
		expect(asked.context.members.map(({ name }) => name)).toEqual(["Tal", "Moss"]);
	});
});

describe("chooseCompany for Glory", () => {
	it("lists those given as later after the Company's Knights, unticked, and leaves out who can't gain Glory", async () => {
		const tam = { ...knight("tam", "Tam"), system: { virtues: {}, gainsGlory: false, isSquire: true } };
		const rival = { ...knight("rival", "Sir Rival"), type: "npcKnight", hasPlayerOwner: false, system: { virtues: {}, gainsGlory: true } };
		for (const actor of game.actors) actor.system.gainsGlory = true;
		game.actors.push(tam);
		answer = {};
		await chooseCompany({ title: "", icon: "", intro: "", ok: "", later: [rival], include: (actor) => isKnight(actor) && gainsGlory(actor) });
		expect(asked.context.members.map(({ name, included }) => [name, included])).toEqual([["Tal", true], ["Moss", true], ["Sir Rival", false]]);
	});
});

describe("chooseCompany, include", () => {
	afterEach(() => {
		riding = {};
	});

	const boar = { uuid: "Actor.boar", name: "Boar", type: "npc", isOwner: true, system: { virtues: {} } };
	const brand = () => ({ ...knight("brand", "Sir Brand"), type: "npcKnight", hasPlayerOwner: false });

	it("with isKnight, leaves out those given who aren't Knights, wherever they were given, but keeps NPC Knights given", async () => {
		const bayard = { uuid: "Actor.bayard", name: "Bayard", type: "npc", isOwner: true, system: { virtues: {} } };
		const carrier = { ...boar, uuid: "Actor.carrier", name: "Carrier" };
		const guide = { ...boar, uuid: "Actor.guide", name: "Guide" };
		riding = { tal: [bayard] };
		answer = {};
		await chooseCompany({ title: "", icon: "", intro: "", ok: "", present: [carrier, brand()], others: [boar], later: [guide], companions: true, include: isKnight });
		expect(asked.context.members.map(({ name, included }) => [name, included])).toEqual([["Sir Brand", true], ["Tal", true], ["Moss", true]]);
	});

	it("still lists only Company Knights from the selected Tokens and the world, whatever it lets through", async () => {
		const sel = brand();
		canvas.tokens.controlled = [{ actor: boar }, { actor: sel }];
		game.actors.push(brand());
		answer = {};
		await chooseCompany({ title: "", icon: "", intro: "", ok: "", include: () => true });
		expect(asked.context.members.map(({ name }) => name)).toEqual(["Tal", "Moss"]);
	});

	it("is asked of the selected Tokens and the world's Knights too, not only those given", async () => {
		canvas.tokens.controlled = [{ actor: game.actors[1] }];
		answer = {};
		await chooseCompany({ title: "", icon: "", intro: "", ok: "", others: [boar], include: (actor) => actor.name !== "Moss" && actor.name !== "Boar" });
		expect(asked.context.members.map(({ name }) => name)).toEqual(["Tal"]);
	});

	it("leaves out a Squire with gainsGlory, the Company's own or given (p7)", async () => {
		const ned = { ...knight("ned", "Ned"), system: { virtues: {}, gainsGlory: false, isSquire: true } };
		const tam = { ...knight("tam", "Tam"), system: { virtues: {}, gainsGlory: false, isSquire: true } };
		for (const actor of game.actors) actor.system.gainsGlory = true;
		game.actors.push(ned);
		answer = {};
		await chooseCompany({ title: "", icon: "", intro: "", ok: "", present: [tam], include: gainsGlory });
		expect(asked.context.members.map(({ name }) => name)).toEqual(["Tal", "Moss"]);
	});
});
