import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

// Only what reaches past the Damage itself is stubbed: the dialogs, the chat,
// Morale, Scars and the effects on the map.
vi.mock("../../module/apps/ui.js", () => ({ inputDialog: vi.fn(async () => null) }));
vi.mock("../../module/chat/cards.js", async (importOriginal) => ({
	...(await importOriginal()),
	postCard: vi.fn(async () => ({ id: "message-1" }))
}));
vi.mock("../../module/chat/morale-card.js", () => ({ moralePrompt: () => null, promptGroupMorale: vi.fn(async () => {}) }));
vi.mock("../../module/chat/gambit-marks.js", () => ({ SCANNED_MESSAGES: 200, marksOn: vi.fn(() => []) }));
vi.mock("../../module/actions/attack-fx.js", () => ({ chatIsPublic: () => true, playDamageFx: vi.fn() }));
vi.mock("../../module/actions/fallen.js", () => ({ announceFallenKnight: vi.fn(async () => null) }));
vi.mock("../../module/actions/scars.js", () => ({ offerRevenge: vi.fn(async () => {}), rollScar: vi.fn(async () => {}) }));
vi.mock("../../module/actions/calendar.js", () => ({ getCalendar: () => ({}), calendarLabel: () => "" }));
vi.mock("../../module/actions/items.js", () => ({ armourConditionText: () => "" }));
vi.mock("../../module/actions/actor-updates.js", () => import("../mocks/actor-updates.js"));
vi.mock("../../module/actions/timeline-events.js", () => ({ timelineMortalWound: vi.fn(async () => null), timelineWarded: vi.fn(async () => null) }));
vi.mock("../../module/actions/lasting-dice.js", async (importOriginal) => ({ ...(await importOriginal()), temperWeapon: vi.fn(async () => true) }));

const { inputDialog } = await import("../../module/apps/ui.js");
const timeline = await import("../../module/actions/timeline-events.js");
const { postCard } = await import("../../module/chat/cards.js");
const { marksOn } = await import("../../module/chat/gambit-marks.js");
const { hornBlownFor } = await import("../../module/actions/stances.js");
const { landMirrors, makersWith, rallied, sitsOn, takeAttack, takeDamage } = await import("../../module/actions/damage.js");
const { rollScar } = await import("../../module/actions/scars.js");
const { announceFallenKnight } = await import("../../module/actions/fallen.js");
const { temperWeapon } = await import("../../module/actions/lasting-dice.js");

/** Somebody with Virtues, GD and Armour, whose updates land on them. */
function character({ uuid = "Actor.boar", name = "Boar", type = "npc", vig = 12, spi = 10, guard = 3, armour = 1, items = [] } = {}) {
	const actor = {
		uuid,
		name,
		type,
		isOwner: true,
		// An array that also reads as a Collection's contents.
		items: Object.assign([...items], { contents: items }),
		getActiveTokens: () => [],
		system: {
			armour,
			armourNote: "",
			scale: "individual",
			structure: false,
			immunity: "",
			conditions: { exposed: false },
			guard: { value: guard, max: guard },
			virtues: { vig: { value: vig, max: vig }, cla: { value: 10, max: 10 }, spi: { value: spi, max: spi } },
			afflictions: []
		}
	};
	actor.update = vi.fn(async (changes) => {
		for (const [path, value] of Object.entries(changes)) {
			const keys = path.split(".").slice(1);
			const last = keys.pop();
			keys.reduce((node, key) => (node[key] ??= {}), actor.system)[last] = value;
		}
	});
	return actor;
}

/** The Damage card's context, as last posted. */
const damageCard = () => postCard.mock.calls.filter((call) => call[1] === "damage").at(-1)[2];

let actors;

beforeEach(() => {
	actors = {};
	// Answers queued for one test never reach the next.
	inputDialog.mockReset();
	inputDialog.mockResolvedValue(null);
	globalThis.fromUuidSync = (uuid) => actors[uuid] ?? null;
	globalThis.game = {
		actors: { contents: [] },
		user: { isGM: true },
		i18n: { localize: (key) => key, format: (key) => key }
	};
	globalThis.foundry = { utils: { randomID: () => "affliction-1" } };
	globalThis.canvas = { ready: false };
});

afterEach(() => {
	for (const key of ["fromUuidSync", "game", "foundry", "canvas"]) delete globalThis[key];
	vi.clearAllMocks();
});

describe("Damage to SPI (p68)", () => {
	it("comes off SPI past GD, leaving them broken but not dying", async () => {
		const boar = character();
		inputDialog.mockResolvedValue({ damage: "9", armour: "1" });
		const result = await takeDamage(boar, { damage: 9, virtue: "spi" });
		expect(result.outcome).toBe("broken");
		expect(boar.system.virtues.spi.value).toBe(5);
		expect(boar.system.virtues.vig.value).toBe(12);
		expect(boar.system.mortalWound).toBeUndefined();
		expect(boar.system.wounded).toBeUndefined();
		expect(damageCard()).toMatchObject({ vigourLine: "bastionland.damage.spiritLine", outcome: "bastionland.damage.outcomes.broken" });
	});

	it("never Wounds them, short of half their SPI either", async () => {
		const boar = character({ guard: 3, armour: 0 });
		inputDialog.mockResolvedValue({ damage: "6", armour: "0" });
		expect((await takeDamage(boar, { damage: 6, virtue: "spi" })).outcome).toBe("wounded");
		expect(boar.system.virtues.spi.value).toBe(7);
		expect(boar.system.wounded).toBeUndefined();
		expect(damageCard().outcome).toBe("bastionland.damage.spiritHurt");
	});
});

describe("Damage taken without asking", () => {
	it("weighs their Armour unless it's ignored, and says what dealt it", async () => {
		const boar = character({ guard: 3, armour: 2 });
		await takeDamage(boar, { damage: 4, auto: true, cause: "Lye burns" });
		expect(inputDialog).not.toHaveBeenCalled();
		expect(boar.system.guard.value).toBe(1);
		await takeDamage(boar, { damage: 4, auto: true, ignoreArmour: true });
		expect(boar.system.guard.value).toBe(0);
		expect(boar.system.virtues.vig.value).toBe(9);
		expect(postCard.mock.calls.filter((call) => call[1] === "damage")[0][2].cause).toBe("Lye burns");
	});
});

describe("an ally's Mortal Wound taken in their place (p66)", () => {
	function warden(name = "Ser Ward") {
		const knight = character({ uuid: `Actor.${name}`, name, type: "knight", items: [{ type: "ability", system: { deathWard: true } }] });
		game.actors.contents.push(knight);
		return knight;
	}

	it("asks, and when a Knight takes it, spares the victim's VIG and marks the Knight", async () => {
		const ward = warden();
		const kay = character({ uuid: "Actor.kay", name: "Ser Kay", type: "knight", vig: 8, guard: 2 });
		inputDialog.mockResolvedValueOnce({ damage: "9", armour: "0" }).mockResolvedValueOnce({ warden: ward.uuid });
		const result = await takeDamage(kay, { damage: 9 });
		expect(inputDialog.mock.calls[1][0].template).toBe("death-ward");
		expect(result.outcome).toBe("warded");
		expect(kay.system.virtues.vig.value).toBe(8);
		expect(kay.system.guard.value).toBe(0);
		expect(ward.system).toMatchObject({ mortalWound: true, wounded: true });
		expect(damageCard().outcome).toBe("bastionland.damage.outcomes.warded");
	});

	it("lets it land when nobody takes it, and asks nobody for a blow that only Wounds", async () => {
		warden();
		const kay = character({ uuid: "Actor.kay", name: "Ser Kay", type: "knight", vig: 8, guard: 2 });
		inputDialog.mockResolvedValueOnce({ damage: "9", armour: "0" }).mockResolvedValueOnce({ warden: "" });
		expect((await takeDamage(kay, { damage: 9 })).outcome).toBe("mortal");
		expect(kay.system.mortalWound).toBe(true);
		inputDialog.mockClear();
		const ned = character({ uuid: "Actor.ned", name: "Ned", vig: 12, guard: 2 });
		inputDialog.mockResolvedValueOnce({ damage: "4", armour: "0" });
		expect((await takeDamage(ned, { damage: 4 })).outcome).toBe("wounded");
		expect(inputDialog).toHaveBeenCalledOnce();
	});

	it("asks nobody for a foe off the map, and only the foe's own side on it", async () => {
		const ward = warden();
		const foe = character({ uuid: "Actor.foe", name: "Brigand", vig: 6, guard: 1 });
		inputDialog.mockResolvedValueOnce({ damage: "9", armour: "0" });
		await takeDamage(foe, { damage: 9 });
		expect(inputDialog).toHaveBeenCalledOnce();

		inputDialog.mockClear();
		globalThis.canvas = { ready: true, scene: { id: "scene" } };
		// Token documents only: the shieldwall's look at the map's placed Tokens finds none.
		const placed = (actor, disposition) => {
			actor.getActiveTokens = (_linked, documents) => (documents ? [{ parent: canvas.scene, disposition }] : []);
			return actor;
		};
		placed(ward, 1);
		const ally = placed(character({ uuid: "Actor.ally", name: "Guide", vig: 6, guard: 1 }), 1);
		placed(foe, -1);
		inputDialog.mockResolvedValueOnce({ damage: "9", armour: "0" });
		await takeDamage(foe, { damage: 9 });
		expect(inputDialog).toHaveBeenCalledOnce();
		inputDialog.mockResolvedValueOnce({ damage: "9", armour: "0" }).mockResolvedValueOnce({ warden: "" });
		await takeDamage(ally, { damage: 9 });
		expect(inputDialog.mock.calls.at(-1)[0].template).toBe("death-ward");
	});

	it("takes an NPC Knight's Squire for an ally only on the warden's side of the map", async () => {
		const ward = warden();
		const squire = character({ uuid: "Actor.ned", name: "Ned", type: "knight", vig: 6, guard: 1 });
		Object.assign(squire.system, { isSquire: true, serves: "Actor.lord" });
		actors["Actor.lord"] = character({ uuid: "Actor.lord", name: "Lord", type: "npcKnight" });
		const stand = (actor, disposition) => {
			actor.getActiveTokens = (_linked, documents) => (documents ? [{ parent: canvas.scene, disposition }] : []);
		};
		globalThis.canvas = { ready: true, scene: { id: "scene" } };
		stand(ward, 1);
		stand(squire, -1);
		inputDialog.mockResolvedValueOnce({ damage: "9", armour: "0" });
		await takeDamage(squire, { damage: 9 });
		expect(inputDialog).toHaveBeenCalledOnce();

		const beside = character({ uuid: "Actor.wil", name: "Wil", type: "knight", vig: 6, guard: 1 });
		Object.assign(beside.system, { isSquire: true, serves: "Actor.lord" });
		stand(beside, 1);
		inputDialog.mockResolvedValueOnce({ damage: "9", armour: "0" }).mockResolvedValueOnce({ warden: "" });
		await takeDamage(beside, { damage: 9 });
		expect(inputDialog.mock.calls.at(-1)[0].template).toBe("death-ward");
	});

	it("offers nobody a death already died, nor tells of it again", async () => {
		warden();
		const kay = character({ uuid: "Actor.kay", name: "Ser Kay", type: "knight", vig: 8, guard: 0 });
		Object.assign(kay.system, { slain: true });
		kay.system.virtues.vig.value = 0;
		inputDialog.mockResolvedValueOnce({ damage: "3", armour: "0" });
		expect((await takeDamage(kay, { damage: 3 })).outcome).toBe("slain");
		expect(inputDialog).toHaveBeenCalledOnce();
		expect(announceFallenKnight).not.toHaveBeenCalled();
	});

	it("looks for a victim on another Scene than the one viewed, and asks only who's there", async () => {
		const far = warden("Ser Far");
		far.id = "far";
		const kay = character({ uuid: "Actor.kay", name: "Ser Kay", type: "knight", vig: 8, guard: 1 });
		kay.id = "kay";
		const tokens = [{ actorLink: true, actorId: "kay", disposition: 1 }];
		const elsewhere = { id: "elsewhere", tokens };
		tokens.forEach((token) => Object.assign(token, { parent: elsewhere }));
		globalThis.canvas = { ready: true, scene: { id: "viewed", tokens: [] } };
		game.scenes = { contents: [canvas.scene, elsewhere] };
		// 4 past GD of 8 VIG: a Mortal Wound.
		inputDialog.mockResolvedValueOnce({ damage: "5", armour: "0" });
		expect((await takeDamage(kay, { damage: 5 })).outcome).toBe("mortal");
		expect(inputDialog).toHaveBeenCalledOnce();

		inputDialog.mockClear();
		await kay.update({ "system.mortalWound": false, "system.virtues.vig.value": 8, "system.guard.value": 1 });
		tokens.push({ actorLink: true, actorId: "far", disposition: 1, parent: elsewhere });
		inputDialog.mockResolvedValueOnce({ damage: "5", armour: "0" }).mockResolvedValueOnce({ warden: "" });
		await takeDamage(kay, { damage: 5 });
		expect(inputDialog.mock.calls.at(-1)[0].template).toBe("death-ward");
	});

	it("offers no Knight who is down, or the victim themself", async () => {
		const down = warden("Ser Down");
		down.system.mortalWound = true;
		const self = warden("Ser Self");
		inputDialog.mockResolvedValueOnce({ damage: "20", armour: "0" });
		await takeDamage(self, { damage: 20 });
		expect(inputDialog).toHaveBeenCalledOnce();
	});
});

describe("a Passion for an ally's Mortal Wound (p66)", () => {
	const witness = ({ name, spi = 10, now = 4, trigger = "allyMortalWound" }) => {
		const knight = character({ uuid: `Actor.${name}`, name, type: "knight", spi, items: [{ type: "passion", name: "Vigil", system: { trigger } }] });
		knight.system.virtues.spi.value = now;
		knight.hasPlayerOwner = true;
		game.actors.contents.push(knight);
		return knight;
	};
	/** Who was offered SPI, as the cards posted keep it. */
	const offered = () => postCard.mock.calls.map((call) => call[3]?.flags?.[SYSTEM_ID]?.passionOffer).filter(Boolean);

	it("offers the SPI to each who holds one and has some to get back, never to the one struck down", async () => {
		witness({ name: "Ada" });
		witness({ name: "Full", now: 10 });
		witness({ name: "Other", trigger: "mythHex" });
		const kay = witness({ name: "Kay" });
		inputDialog.mockResolvedValueOnce({ damage: "11", armour: "0" });
		expect((await takeDamage(kay, { damage: 11 })).outcome).toBe("mortal");
		expect(offered()).toEqual(["Actor.Ada"]);
	});

	it("offers it for whoever took the Mortal Wound in an ally's place, but not to them", async () => {
		witness({ name: "Ada" });
		const ward = witness({ name: "Ward" });
		ward.items.push({ type: "ability", system: { deathWard: true } });
		ward.items.contents.push({ type: "ability", system: { deathWard: true } });
		const kay = character({ uuid: "Actor.kay", name: "Kay", type: "knight", vig: 8, guard: 2 });
		kay.hasPlayerOwner = true;
		inputDialog.mockResolvedValueOnce({ damage: "9", armour: "0" }).mockResolvedValueOnce({ warden: ward.uuid });
		expect((await takeDamage(kay, { damage: 9 })).outcome).toBe("warded");
		expect(offered()).toEqual(["Actor.Ada"]);
	});

	it("offers it to an NPC Knight on a card only the Referee sees, and never from a player's own blow", async () => {
		const brand = witness({ name: "Brand" });
		Object.assign(brand, { type: "npcKnight", hasPlayerOwner: false });
		const kay = witness({ name: "Kay" });
		game.user = { ...game.user, isGM: true };
		inputDialog.mockResolvedValueOnce({ damage: "11", armour: "0" });
		await takeDamage(kay, { damage: 11 });
		expect(offered()).toEqual(["Actor.Brand"]);
		expect(postCard.mock.calls.find((call) => call[3]?.flags?.[SYSTEM_ID]?.passionOffer)[3].mode).toBe("gm");

		postCard.mockClear();
		game.user.isGM = false;
		const moss = witness({ name: "Moss" });
		inputDialog.mockResolvedValueOnce({ damage: "11", armour: "0" });
		await takeDamage(moss, { damage: 11 });
		expect(offered()).toEqual([]);
	});

	it("offers nothing for a blow that only Wounds", async () => {
		witness({ name: "Ada" });
		const kay = witness({ name: "Kay" });
		inputDialog.mockResolvedValueOnce({ damage: "5", armour: "0" });
		expect((await takeDamage(kay, { damage: 5 })).outcome).toBe("wounded");
		expect(offered()).toEqual([]);
	});
});

describe("an Attack card's Abilities as the Damage lands", () => {
	const card = (extra = {}) => ({
		attacker: "Actor.tal",
		targets: [],
		dice: [{ faces: 8, result: 8, label: "Bite", deniedBy: null }],
		melee: true,
		gambits: [],
		feats: [],
		appliedTo: [],
		...extra
	});

	it("gives the biter back the VIG the Wound cost, up to their most (p166)", async () => {
		const tal = character({ uuid: "Actor.tal", name: "Tal", type: "knight", vig: 12 });
		tal.system.virtues.vig.value = 4;
		actors["Actor.tal"] = tal;
		const boar = character({ guard: 2, armour: 0 });
		inputDialog.mockResolvedValue({ damage: "8", armour: "0" });
		await takeAttack(boar, card({ drain: true }));
		expect(boar.system.virtues.vig.value).toBe(6);
		expect(tal.system.virtues.vig.value).toBe(10);
	});

	it("says nothing of VIG taken back by a biter already at their most", async () => {
		actors["Actor.tal"] = character({ uuid: "Actor.tal", name: "Tal", type: "knight", vig: 12 });
		inputDialog.mockResolvedValue({ damage: "8", armour: "0" });
		await takeAttack(character({ guard: 2, armour: 0 }), card({ drain: true }));
		expect(postCard.mock.calls.filter((call) => call[1] === "note")).toEqual([]);
	});

	it("says a bite's sleep or memory lands once it Wounds, and not when it doesn't (p166)", async () => {
		const boar = character({ guard: 2, armour: 0 });
		inputDialog.mockResolvedValue({ damage: "8", armour: "0" });
		await takeAttack(boar, card({ onWound: ["sleep"] }));
		expect(postCard.mock.calls.filter((call) => call[1] === "note").map((call) => call[2].text)).toEqual(["bastionland.damage.onWound.sleep"]);

		postCard.mockClear();
		const fox = character({ uuid: "Actor.fox", name: "Fox", guard: 10, armour: 0 });
		await takeAttack(fox, card({ onWound: ["memory"] }));
		expect(postCard.mock.calls.filter((call) => call[1] === "note")).toEqual([]);
	});

	it("says what memory a Wound may rob, more with a Mortal Wound, of anybody with a mind (p118)", async () => {
		const robber = character({ uuid: "Actor.tal", name: "Tal", type: "knight", items: [{ type: "ability", name: "Odd Gift", system: { robsMemory: true } }] });
		actors["Actor.tal"] = robber;
		const said = () => postCard.mock.calls.filter((call) => call[1] === "note").map((call) => [call[0].name, call[2].text]);
		inputDialog.mockResolvedValue({ damage: "6", armour: "0" });
		await takeAttack(character({ guard: 2, armour: 0 }), card());
		expect(said()).toEqual([["Tal", "bastionland.damage.robsMemory.wound"]]);

		postCard.mockClear();
		inputDialog.mockResolvedValue({ damage: "12", armour: "0" });
		await takeAttack(character({ vig: 12, guard: 2, armour: 0 }), card());
		expect(said()).toEqual([["Tal", "bastionland.damage.robsMemory.mortal"]]);

		postCard.mockClear();
		inputDialog.mockResolvedValue({ damage: "2", armour: "0" });
		await takeAttack(character({ guard: 9, armour: 0 }), card());
		expect(said()).toEqual([]);
	});

	it("robs only one memory with a blow that leaves them down but not dying", async () => {
		actors["Actor.tal"] = character({ uuid: "Actor.tal", name: "Tal", type: "knight", items: [{ type: "ability", name: "Odd Gift", system: { robsMemory: true } }] });
		inputDialog.mockResolvedValue({ damage: "12", armour: "0", nonLethal: true });
		await takeAttack(character({ vig: 12, guard: 2, armour: 0 }), card({ nonLethal: true }));
		expect(postCard.mock.calls.filter((call) => call[1] === "note").map((call) => call[2].text)).toEqual(["bastionland.damage.robsMemory.wound"]);
	});

	it("snares only whoever a snaring weapon's own die Wounds (p102)", async () => {
		const die = (result, item, actor) => ({ faces: 8, result, label: item, deniedBy: null, item, actor });
		const said = async (dice) => {
			postCard.mockClear();
			inputDialog.mockResolvedValue({ damage: "8", armour: "0" });
			await takeAttack(character({ guard: 2, armour: 0 }), card({ snares: ["noose"], joined: [{ actor: "Actor.moss", snares: [] }], dice }));
			return postCard.mock.calls.filter((call) => call[1] === "note").map((call) => call[2].text);
		};
		expect(await said([die(8, "noose", "Actor.tal"), die(2, "sword", "Actor.moss")])).toEqual(["bastionland.damage.onWound.snared"]);
		expect(await said([die(8, "sword", "Actor.moss"), die(2, "noose", "Actor.tal")])).toEqual([]);
	});

	it("tempers the weapon a Wound was dealt with, and nothing for a blow GD stops (p98)", async () => {
		const tal = character({ uuid: "Actor.tal", name: "Tal", type: "knight" });
		actors["Actor.tal"] = tal;
		const tempers = { label: "Tempering", faces: 8, weapons: [{ id: "guisarme", name: "Bolt-guisarme" }] };
		const blow = card({ tempers, dice: [{ faces: 10, result: 8, label: "Bolt-guisarme", deniedBy: null, item: "guisarme" }] });
		inputDialog.mockResolvedValue({ damage: "8", armour: "0" });
		await takeAttack(character({ guard: 2, armour: 0 }), blow);
		expect(temperWeapon).toHaveBeenCalledWith(tal, "guisarme", expect.objectContaining({ uuid: "Actor.boar" }));

		temperWeapon.mockClear();
		await takeAttack(character({ uuid: "Actor.fox", name: "Fox", guard: 10, armour: 0 }), blow);
		expect(temperWeapon).not.toHaveBeenCalled();
		await takeAttack(character({ guard: 2, armour: 0 }), card({ dice: blow.dice }));
		expect(temperWeapon).not.toHaveBeenCalled();
	});

	it("takes SPI rather than VIG for a blow that harms SPI", async () => {
		const boar = character({ guard: 2, armour: 0 });
		inputDialog.mockResolvedValue({ damage: "8", armour: "0" });
		await takeAttack(boar, card({ spirit: true }));
		expect(boar.system.virtues).toMatchObject({ vig: { value: 12 }, spi: { value: 4 } });
	});

	it("leaves what burns on with whoever it reached past GD (p173)", async () => {
		const boar = character({ guard: 2, armour: 0 });
		inputDialog.mockResolvedValue({ damage: "8", armour: "0" });
		await takeAttack(boar, card({ lingers: [{ name: "Lye", damage: "d6", when: "round", ignoresArmour: true }] }));
		expect(boar.system.afflictions).toEqual([{ id: "affliction-1", name: "Lye", loss: "1d6", virtue: "vig", when: "round", damage: true, ignoresArmour: true }]);

		const dodger = character({ uuid: "Actor.fox", name: "Fox", guard: 10, armour: 0 });
		await takeAttack(dodger, card({ lingers: [{ name: "Lye", damage: "d6", when: "round" }] }));
		expect(dodger.system.afflictions).toEqual([]);
	});

	it("writes a blow that Wounds, unhorses, marks and burns in one update, and says each on its card", async () => {
		const boar = character({ guard: 2, armour: 0 });
		Object.assign(boar.system, { notes: "<p>Old.</p>", mounted: true });
		inputDialog.mockResolvedValue({ damage: "8", armour: "0" });
		await takeAttack(boar, card({
			smiteMark: true,
			attackerName: "Tal",
			gambits: [{ key: "dismount" }],
			lingers: [{ name: "Lye", damage: "d6", when: "round" }, { name: "Lye", damage: "d6", when: "round" }]
		}));
		expect(boar.update).toHaveBeenCalledTimes(1);
		expect(boar.system).toMatchObject({ mounted: false, wounded: true, notes: expect.stringContaining("bastionland.damage.lastingMark") });
		// The same burn twice is taken once.
		expect(boar.system.afflictions).toHaveLength(1);
		expect(postCard.mock.calls.filter((call) => call[1] === "note").map((call) => call[2].icon)).toEqual(["fa-solid fa-eye-slash", "fa-solid fa-fire"]);
	});
});

describe("a shield and a two-handed blow (p12)", () => {
	const shielded = () => {
		const guard = character({ uuid: "Actor.guard", name: "Guard" });
		guard.system.armourNote = "mail, shield";
		return guard;
	};
	const attackBy = (attacker, twoHanded, combat = "c1") => ({ flags: { [SYSTEM_ID]: { attack: { attacker, twoHanded, place: { combat, round: 1, turn: 0 } } } } });

	it("leaves the shield out while their last blow in this fight was two-handed", async () => {
		game.combat = { id: "c1", started: true };
		game.messages = { contents: [attackBy("Actor.guard", true)] };
		await takeDamage(shielded(), { damage: 3 });
		expect(inputDialog.mock.calls[0][0].context.trap).toMatchObject({ label: "bastionland.damage.twoHanded", shielded: true });
	});

	it("keeps it once they last struck one-handed, or outside the fight it was in", async () => {
		game.combat = { id: "c1", started: true };
		game.messages = { contents: [attackBy("Actor.guard", true), attackBy("Actor.guard", false)] };
		await takeDamage(shielded(), { damage: 3 });
		game.messages = { contents: [attackBy("Actor.guard", true, "c0")] };
		await takeDamage(shielded(), { damage: 3 });
		expect(inputDialog.mock.calls.map(([options]) => options.context.trap)).toEqual([null, null]);
	});

	it("goes by their own share of an Attack they joined", async () => {
		game.combat = { id: "c1", started: true };
		const joinedBy = (twoHanded) => {
			const message = attackBy("Actor.knight", false);
			message.flags[SYSTEM_ID].attack.joined = [{ actor: "Actor.guard", twoHanded }];
			return message;
		};
		game.messages = { contents: [joinedBy(true)] };
		await takeDamage(shielded(), { damage: 3 });
		// A one-handed join after a two-handed blow of their own puts the shield back.
		game.messages = { contents: [attackBy("Actor.guard", true), joinedBy(false)] };
		await takeDamage(shielded(), { damage: 3 });
		expect(inputDialog.mock.calls.map(([options]) => options.context.trap?.label ?? null)).toEqual(["bastionland.damage.twoHanded", null]);
	});

	it("leaves the shield out of the very blow whose Trap Gambit holds it, as every Gambit lands before the Damage (p8)", async () => {
		marksOn.mockReturnValueOnce([{ key: "trap", by: "Tal", messageId: "m1" }]);
		await takeDamage(shielded(), { damage: 3, except: ["m1"] });
		const { context } = inputDialog.mock.calls[0][0];
		expect(context.trap).toMatchObject({ label: "bastionland.damage.trapped", shielded: true });
		// Their mail alone, without the shield's point.
		expect(context.armour).toBe(0);
	});

	it("goes by how they stood when the blow being applied was rolled, not by an Attack of theirs since", async () => {
		game.combat = { id: "c1", started: true };
		const blow = { id: "m1", ...attackBy("Actor.boar", false) };
		game.messages = { contents: [blow, { id: "m2", ...attackBy("Actor.guard", true) }] };
		await takeDamage(shielded(), { damage: 3, except: ["m1"] });
		game.messages = { contents: [{ id: "m0", ...attackBy("Actor.guard", true) }, blow, { id: "m2", ...attackBy("Actor.guard", false) }] };
		await takeDamage(shielded(), { damage: 3, except: ["m1"] });
		expect(inputDialog.mock.calls.map(([options]) => options.context.trap?.label ?? null)).toEqual([null, "bastionland.damage.twoHanded"]);
	});
});

describe("a steed brought down (p10)", () => {
	it("throws its rider, off it and offered the d6 of the fall", async () => {
		const horse = character({ uuid: "Actor.horse", name: "Bayard", vig: 4, guard: 0, armour: 0 });
		const rider = character({ uuid: "Actor.kay", name: "Ser Kay", type: "knight" });
		Object.assign(rider.system, { steed: "Actor.horse", mounted: true });
		game.actors.contents.push(rider);
		inputDialog.mockResolvedValue({ damage: "20", armour: "0" });
		await takeDamage(horse, { damage: 20 });
		expect(rider.update.mock.calls.at(-1)[0]).toEqual({ "system.mounted": false });
		const thrown = postCard.mock.calls.find(([actor, template]) => actor === rider && template === "note");
		expect(thrown[2].action.data).toBe("unhorsed");
		expect(Object.values(thrown[3].flags)[0].unhorsed).toBe("Actor.kay");
	});

	it("shows a player's rider their button however the Referee rolls, and keeps an unowned rider's to the roll's own mode", async () => {
		inputDialog.mockResolvedValue({ damage: "20", armour: "0" });
		const modeFor = async (hasPlayerOwner) => {
			const horse = character({ uuid: "Actor.horse", name: "Bayard", vig: 4, guard: 0, armour: 0 });
			const rider = character({ uuid: "Actor.kay", name: "Ser Kay", type: "knight" });
			Object.assign(rider, { hasPlayerOwner });
			Object.assign(rider.system, { steed: "Actor.horse", mounted: true });
			game.actors.contents.splice(0, Infinity, rider);
			postCard.mockClear();
			await takeDamage(horse, { damage: 20 });
			return postCard.mock.calls.find(([actor, template]) => actor === rider && template === "note")[3].mode;
		};
		expect(await modeFor(true)).toBe("public");
		expect(await modeFor(false)).toBeUndefined();
	});

	it("leaves a rider on foot, or a steed only hurt, alone", async () => {
		const horse = character({ uuid: "Actor.horse", name: "Bayard", vig: 12, guard: 0, armour: 0 });
		const rider = character({ uuid: "Actor.kay", name: "Ser Kay", type: "knight" });
		Object.assign(rider.system, { steed: "Actor.horse", mounted: true });
		game.actors.contents.push(rider);
		inputDialog.mockResolvedValue({ damage: "2", armour: "0" });
		await takeDamage(horse, { damage: 2 });
		expect(rider.update).not.toHaveBeenCalled();
	});

	it("keeps the fall dealt for whoever owns the rider, and nobody else who asks", async () => {
		const { registerUnhorsed } = await import("../../module/actions/damage.js");
		const hooks = {};
		globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
		globalThis.CONFIG = { queries: {} };
		globalThis.DOMParser = class {
			parseFromString(html) {
				return { querySelectorAll: () => Array.from({ length: html.split("data-unhorsed").length - 1 }, () => ({ dataset: {} })) };
			}
		};
		try {
			registerUnhorsed();
			actors["Actor.kay"] = { testUserPermission: (user, level) => level === "OWNER" && user.id === "kay-player" };
			const card = { id: "m1", isOwner: true, content: "<button data-unhorsed></button>", flags: { [SYSTEM_ID]: { unhorsed: "Actor.kay" } }, setFlag: vi.fn(async () => {}) };
			game.messages = new Map([["m1", card]]);
			const ask = (id) => CONFIG.queries[`${SYSTEM_ID}.spendButton`]({ messageId: "m1", keys: ["[data-unhorsed]#0"] }, { user: { id } });
			expect(await ask("another-player")).toBe(false);
			expect(card.setFlag).not.toHaveBeenCalled();
			expect(await ask("kay-player")).toBe(true);
			expect(card.setFlag).toHaveBeenCalledWith(SYSTEM_ID, "spentButtons", ["[data-unhorsed]#0"]);
		} finally {
			for (const key of ["Hooks", "CONFIG", "DOMParser"]) delete globalThis[key];
		}
	});
});

describe("the backlash and rally cards (players' audit)", () => {
	/** The cards' wiring, and what drawing one shows this user. */
	const drawn = async (selector, author) => {
		const { registerAbilityBlows } = await import("../../module/actions/damage.js");
		const { registerKnightPowers } = await import("../../module/actions/knight-powers.js");
		const hooks = [];
		globalThis.Hooks = { on: (name, fn) => hooks.push(fn) };
		globalThis.CONFIG = { queries: {} };
		registerAbilityBlows();
		registerKnightPowers();
		const button = { dataset: {}, removed: false, remove() { this.removed = true; }, closest: () => null };
		const html = { querySelector: (wanted) => (wanted === selector ? button : null), querySelectorAll: (wanted) => (wanted === selector ? [button] : []), addEventListener: () => {} };
		for (const hook of hooks) hook({ id: "m1", isOwner: true, author, flags: {} }, html);
		return button;
	};

	afterEach(() => {
		for (const key of ["Hooks", "CONFIG"]) delete globalThis[key];
	});

	it("gives the rally to the Referee alone, even on a card a player posted", async () => {
		game.user = { isGM: false };
		expect((await drawn("[data-rally]", { isGM: false })).removed).toBe(true);
		game.user = { isGM: true };
		expect((await drawn("[data-rally]", { isGM: false })).removed).toBe(false);
	});

	it("posts a backlash for all to see, however the poster rolls", async () => {
		const amber = character({ uuid: "Actor.amber", name: "Amber", type: "knight" });
		actors["Actor.amber"] = amber;
		const boar = character({ guard: 0, vig: 12, armour: 0 });
		inputDialog.mockResolvedValue({ damage: "2", armour: "0" });
		postCard.mockClear();
		await takeAttack(boar, { attacker: "Actor.amber", backlash: true, dice: [{ faces: 6, result: 2 }], gambits: [], feats: [], targets: [], appliedTo: [] });
		const offered = postCard.mock.calls.find(([, , context]) => context.action?.data === "backlash");
		expect(offered?.[3]).toMatchObject({ mode: "public" });
	});
});

describe("the Timeline", () => {
	const kay = () => character({ uuid: "Actor.kay", name: "Ser Kay", type: "knight", vig: 8, guard: 2 });

	it("writes a Mortal Wound, naming who dealt it", async () => {
		actors["Actor.wolf"] = { name: "The Wolf" };
		inputDialog.mockResolvedValueOnce({ damage: "9", armour: "0" });
		await takeDamage(kay(), { damage: 9, by: "Actor.wolf" });
		expect(timeline.timelineMortalWound).toHaveBeenCalledWith(expect.objectContaining({ name: "Ser Kay" }), expect.stringContaining("timeline.auto.scarBy"));
	});

	it("writes nothing of a death, a sparring bout's blow, or Damage that never Slays", async () => {
		inputDialog.mockResolvedValue({ damage: "20", armour: "0" });
		expect((await takeDamage(kay(), { damage: 20 })).outcome).toBe("slain");
		inputDialog.mockResolvedValue({ damage: "9", armour: "0" });
		await takeDamage(kay(), { damage: 9, sparring: true, nonLethal: true });
		await takeDamage(kay(), { damage: 9, nonLethal: true });
		expect(timeline.timelineMortalWound).not.toHaveBeenCalled();
	});

	it("writes a slain Knight's Ultimate fate, naming who slew them, unless one is written", async () => {
		actors["Actor.wolf"] = { name: "The Wolf" };
		inputDialog.mockResolvedValue({ damage: "20", armour: "0" });
		const victim = kay();
		victim.system.fate = "";
		await takeDamage(victim, { damage: 20, by: "Actor.wolf" });
		expect(victim.update.mock.calls[0][0]["system.fate"]).toBe("bastionland.fallen.fateSlainBy");
		// The words are kept beside it, for a return from death to know them.
		expect(victim.update.mock.calls[0][0][`flags.${SYSTEM_ID}.deathFate`]).toBe("bastionland.fallen.fateSlainBy");
		const written = kay();
		written.system.fate = "Lost at sea";
		await takeDamage(written, { damage: 20 });
		expect(written.update.mock.calls[0][0]).not.toHaveProperty("system.fate");
		expect(written.update.mock.calls[0][0]).not.toHaveProperty(`flags.${SYSTEM_ID}.deathFate`);
	});

	describe("a return from death (p158)", () => {
		const fallen = (fate, flags = {}) => {
			const knight = kay();
			Object.assign(knight.system, { slain: true, fate });
			knight.isOwner = true;
			knight.items = { contents: [] };
			knight.getFlag = (scope, key) => (scope === SYSTEM_ID ? flags[key] : undefined);
			return knight;
		};
		const rise = async (knight) => {
			const { riseFromDeath } = await import("../../module/actions/knight-powers.js");
			await riseFromDeath(knight);
			return knight.update.mock.calls[0][0];
		};

		it("takes back the fate its death wrote, and forgets the words kept", async () => {
			const update = await rise(fallen("Slain by the Wolf", { deathFate: "Slain by the Wolf" }));
			expect(update["system.fate"]).toBe("");
			expect(update[`flags.${SYSTEM_ID}.-=deathFate`]).toBeNull();
		});

		it("keeps a fate written over the death's by hand, even one worded like it", async () => {
			const update = await rise(fallen("bastionland.fallen.fateSlain", { deathFate: "Slain by the Wolf" }));
			expect(update).not.toHaveProperty("system.fate");
			expect(update[`flags.${SYSTEM_ID}.-=deathFate`]).toBeNull();
		});

		it("goes by the words alone for a Knight slain before they were kept", async () => {
			expect((await rise(fallen("bastionland.fallen.fateSlain")))["system.fate"]).toBe("");
			const update = await rise(fallen("Wed a giant"));
			expect(update).not.toHaveProperty("system.fate");
			expect(Object.keys(update).some((key) => key.includes("deathFate"))).toBe(false);
		});
	});

	it("writes a ward in place of the Mortal Wound it spared", async () => {
		const ward = character({ uuid: "Actor.ward", name: "Ser Ward", type: "knight", items: [{ type: "ability", system: { deathWard: true } }] });
		game.actors.contents.push(ward);
		const victim = kay();
		inputDialog.mockResolvedValueOnce({ damage: "9", armour: "0" }).mockResolvedValueOnce({ warden: ward.uuid });
		await takeDamage(victim, { damage: 9 });
		expect(timeline.timelineWarded).toHaveBeenCalledWith(ward, victim, { doomed: false });
		expect(timeline.timelineMortalWound).not.toHaveBeenCalled();
	});
});

describe("combat audit of 2026-10-29", () => {
	const card = (extra = {}) => ({
		attacker: "Actor.tal",
		targets: [],
		dice: [{ faces: 8, result: 8, label: "Lance", deniedBy: null }],
		melee: true,
		gambits: [],
		feats: [],
		appliedTo: [],
		...extra
	});

	it("unhorses no Warband a blow can't harm, though a Dismount was spent (p11)", async () => {
		const riders = character({ uuid: "Actor.riders", name: "Riders", guard: 3, armour: 0 });
		Object.assign(riders.system, { scale: "warband", mounted: true });
		inputDialog.mockResolvedValue({ damage: "8", armour: "0" });
		const result = await takeAttack(riders, card({ gambits: [{ key: "dismount" }] }));
		expect(result.outcome).toBe("unharmed");
		expect(riders.system.mounted).toBe(true);
	});

	it("lets go of a Slain or dying leader rather than striking them again (p11)", async () => {
		const kay = character({ uuid: "Actor.kay", name: "Ser Kay", type: "knight" });
		kay.system.slain = true;
		actors["Actor.kay"] = kay;
		const militia = character({ uuid: "Actor.militia", name: "Militia", guard: 3, armour: 0 });
		Object.assign(militia.system, { scale: "warband", leader: "Actor.kay" });
		inputDialog.mockResolvedValue({ damage: "5", armour: "0", "harm-warband": true });
		await takeDamage(militia, { damage: 5 });
		expect(militia.system.leader).toBe("");
		expect(kay.update).not.toHaveBeenCalled();
	});

	it("throws an NPC rider whose Token sits on the fallen steed's (p10), on a Scene nobody is viewing", async () => {
		const horse = character({ uuid: "Actor.horse", name: "Destrier", vig: 4, guard: 0, armour: 0 });
		const rider = character({ uuid: "Actor.reeve", name: "Reeve" });
		const walker = character({ uuid: "Actor.walker", name: "Walker" });
		rider.system.mounted = true;
		walker.system.mounted = true;
		const scene = { grid: { size: 100 }, tokens: [] };
		const placed = { x: 0, y: 0, width: 1, height: 1, parent: scene, actor: horse };
		const riding = { x: 25, y: 25, width: 0.5, height: 0.5, parent: scene, actor: rider };
		const beside = { x: 100, y: 0, width: 1, height: 1, parent: scene, actor: walker };
		scene.tokens.push(placed, riding, beside);
		horse.getDependentTokens = () => [placed];
		inputDialog.mockResolvedValue({ damage: "20", armour: "0" });
		await takeDamage(horse, { damage: 20 });
		expect(rider.system.mounted).toBe(false);
		expect(walker.system.mounted).toBe(true);
		expect(postCard.mock.calls.some(([actor, , context]) => actor === rider && context.action?.data === "unhorsed")).toBe(true);
	});

	it("reads a rider's Token as sitting on a steed's by its centre", () => {
		expect(sitsOn({ x: 25, y: 25, w: 50, h: 50 }, { x: 0, y: 0, w: 100, h: 100 })).toBe(true);
		expect(sitsOn({ x: 100, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 100, h: 100 })).toBe(false);
	});

	it("ends a stance held for the fight's turns once its Knight goes down (p40)", async () => {
		const willow = { id: "willow", name: "Willow", type: "ability", system: { armourFloor: 4, onMove: true, lapses: "turn", inEffect: true } };
		const quest = { id: "quest", name: "Quest", type: "ability", system: { oath: true, inEffect: true } };
		const kay = character({ uuid: "Actor.kay", name: "Ser Kay", type: "knight", vig: 8, guard: 0, armour: 0, items: [willow, quest] });
		kay.updateEmbeddedDocuments = vi.fn(async () => []);
		inputDialog.mockResolvedValue({ damage: "5", armour: "0" });
		expect((await takeDamage(kay, { damage: 5 })).outcome).toBe("mortal");
		expect(kay.updateEmbeddedDocuments).toHaveBeenCalledWith("Item", [{ _id: "willow", "system.inEffect": false }], expect.anything());
	});

	it("rallies the maker's side in their Combat, never the maker, and the Company only for its own (p74)", () => {
		const knight = (uuid, type = "knight") => character({ uuid, name: uuid, type });
		const [tal, kay, foe, lord] = [knight("Actor.tal"), knight("Actor.kay"), knight("Actor.foe"), knight("Actor.lord", "npcKnight")];
		game.combats = [{ combatants: [
			{ actor: tal, token: { disposition: 1 } },
			{ actor: kay, token: { disposition: 1 } },
			{ actor: foe, token: { disposition: -1 } }
		] }];
		expect(rallied(tal)).toEqual([kay]);
		// A fight only set up on another Scene gives way to the one under way.
		const ban = knight("Actor.ban");
		game.combats = [
			{ started: false, combatants: [{ actor: tal, token: { disposition: 1 } }, { actor: ban, token: { disposition: 1 } }] },
			{ started: true, combatants: [{ actor: tal, token: { disposition: 1 } }, { actor: kay, token: { disposition: 1 } }] }
		];
		expect(rallied(tal)).toEqual([kay]);
		game.combats = [];
		game.actors.contents.push(tal, kay, lord);
		expect(rallied(tal)).toEqual([kay]);
		expect(rallied(lord)).toEqual([]);
		// An NPC Knight's Squire is theirs, not the Company's, unless they fight on its side.
		const squire = knight("Actor.squire");
		Object.assign(squire.system, { isSquire: true, serves: lord.uuid });
		actors[lord.uuid] = lord;
		game.actors.contents.push(squire);
		expect(rallied(tal)).toEqual([kay]);
		expect(rallied(squire)).toEqual([]);
		game.combats = [{ combatants: [{ actor: tal, token: { disposition: 1 } }, { actor: squire, token: { disposition: 1 } }] }];
		expect(rallied(tal)).toEqual([squire]);
	});

	it("gives a ship or structure that Scarred a Knight who mirrors nothing, not even a card (p116)", async () => {
		actors["Actor.tal"] = { uuid: "Actor.tal", name: "Wall", type: "structure", isOwner: true, system: { guard: { value: 5, max: 5 } } };
		const kay = character({ uuid: "Actor.kay", name: "Ser Kay", type: "knight", guard: 2, armour: 0, items: [{ type: "ability", system: { mirror: true } }] });
		rollScar.mockResolvedValueOnce({ apply: true, faces: 8 });
		inputDialog.mockResolvedValue({ damage: "2", armour: "0" });
		expect((await takeAttack(kay, card())).outcome).toBe("scar");
		expect(postCard.mock.calls.filter((call) => call[1] === "note")).toEqual([]);
	});

	it("keeps a Wound given back for later where asked, as a duel's two blows land together (p116)", async () => {
		const tal = character({ uuid: "Actor.tal", name: "Tal", type: "knight", vig: 12 });
		actors["Actor.tal"] = tal;
		const kay = character({ uuid: "Actor.kay", name: "Ser Kay", type: "knight", guard: 2, armour: 0, items: [{ type: "ability", system: { mirror: true } }] });
		inputDialog.mockResolvedValue({ damage: "5", armour: "0" });
		const mirrors = [];
		await takeAttack(kay, card(), { mirrors });
		expect(tal.system.virtues.vig.value).toBe(12);
		expect(mirrors).toHaveLength(1);
		await landMirrors(mirrors);
		expect(tal.system.virtues.vig.value).toBe(9);
	});
});

describe("makersWith", () => {
	it("offers a backlash or rally to whoever's own blow carries it, joiners included", () => {
		expect(makersWith({ attacker: "Actor.amber", backlash: true, dice: [] }, "backlash")).toEqual(["Actor.amber"]);
		const joint = { attacker: "Actor.moss", backlash: false, dice: [{ actor: "Actor.moss", backlash: false }, { actor: "Actor.amber", backlash: true }, { actor: "Actor.amber", backlash: true }] };
		expect(makersWith(joint, "backlash")).toEqual(["Actor.amber"]);
		expect(makersWith(joint, "rally")).toEqual([]);
	});
});

describe("hornBlownFor", () => {
	const knight = { uuid: "Actor.k" };
	const combat = (started, flagged, actor = knight) => ({
		started,
		combatants: [{ actor, getFlag: () => false }, { actor: { uuid: "Actor.horn" }, getFlag: (scope, key) => flagged && scope === SYSTEM_ID && key === "wildHorn" }]
	});

	it("counts a horn only in a battle that has begun and that they fight in (p72)", () => {
		game.combats = [combat(true, true)];
		expect(hornBlownFor(knight)).toBe(true);
		game.combats = [combat(false, true)];
		expect(hornBlownFor(knight)).toBe(false);
		game.combats = [combat(true, true, { uuid: "Actor.other" })];
		expect(hornBlownFor(knight)).toBe(false);
		game.combats = [combat(true, false)];
		expect(hornBlownFor(knight)).toBe(false);
	});
});
