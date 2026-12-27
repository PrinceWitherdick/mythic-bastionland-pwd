import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

// The Company page's own workings, run on a stood-in world: who it lists, what it says of each, and what redraws it.
let solo = false;
vi.mock("../../module/actions/solo.js", async (original) => ({ ...(await original()), isSolo: () => solo }));
vi.mock("../../module/actions/raiders.js", async (original) => ({ ...(await original()), raiderStanding: (actor) => actor.raider ?? null }));
vi.mock("../../module/actions/items.js", async (original) => ({ ...(await original()), itemTags: (item) => [item.system.damage] }));
vi.mock("../../module/actions/company-knights.js", async (original) => ({ ...(await original()), addToCompany: vi.fn(async (who) => who), removeFromCompany: vi.fn() }));
vi.mock("../../module/actions/myth-cast.js", async (original) => ({ ...(await original()), addToCast: vi.fn(async (who) => who) }));
vi.mock("../../module/apps/ui.js", async (original) => ({ ...(await original()), renderWhenIdle: vi.fn() }));
vi.mock("../../module/chat/cards.js", async (original) => ({
	...(await original()),
	// Words stand in as their key, with whatever fills them after.
	t: (key, data) => (data ? `${key}(${Object.values(data).join(",")})` : key),
	statLabels: () => ({})
}));
vi.mock("../../module/sheets/timeline-tab.js", () => ({ TimelineTabMixin: (Base) => class extends Base { _drawsTimelineOnly() { return false; } } }));

const { renderWhenIdle } = await import("../../module/apps/ui.js");
const { addToCompany, removeFromCompany } = await import("../../module/actions/company-knights.js");
const { addToCast } = await import("../../module/actions/myth-cast.js");

let GmToolkitSheet;
let hooks;
let world;

const track = (value, max = value) => ({ value, max });

/** An actor as the page reads one. */
function actor(id, { name = id, type = "knight", system = {}, owner = null, flags = {}, items = [], ...more } = {}) {
	return {
		id,
		uuid: `Actor.${id}`,
		documentName: "Actor",
		name,
		type,
		img: `${id}.webp`,
		system: { virtues: { vig: track(9, 12), cla: track(11), spi: track(7) }, guard: track(4, 6), armour: 0, conditions: {}, glory: 0, rank: "errant", ...system },
		ownership: owner ? { default: 0, [owner]: 3 } : { default: 0 },
		hasPlayerOwner: Boolean(owner),
		isOwner: true,
		flags: { [SYSTEM_ID]: flags },
		getFlag: (_scope, key) => flags[key],
		items,
		...more
	};
}

const weapon = (id, name, damage, system = {}) => ({ id, name, type: "weapon", system: { equipped: true, damage, ...system } });

/** Put actors in the world, as game.actors holds them. */
function people(...actors) {
	world.splice(0, world.length, ...actors);
}

/** A sheet as it is once opened, with the hooks it listens on. */
async function openSheet() {
	const sheet = new GmToolkitSheet();
	sheet.actor = { system: { notes: "" } };
	sheet.element = { addEventListener: () => {} };
	sheet.rendered = true;
	sheet.render = vi.fn();
	sheet.tabGroups = { primary: "company" };
	await sheet._onFirstRender({}, {});
	return sheet;
}

/** @returns {Promise<object>} The Company page as drawn now. */
const draw = (sheet) => sheet._preparePartContext("company", {}, { parts: ["company"] });

/** The names down each band's four columns, "" where nobody stands. */
const names = (page) => page.bands.map((band) => band.columns.map((column) => column.name ?? ""));

/** Let the sheet's wait for a burst of changes run out, and say which parts it then asked to redraw. */
async function redrawn() {
	await vi.advanceTimersByTimeAsync(100);
	return renderWhenIdle.mock.calls.flatMap(([, options]) => options.parts);
}

beforeAll(async () => {
	globalThis.foundry = {
		utils: { deepClone: structuredClone },
		applications: {
			api: { ApplicationV2: class {}, HandlebarsApplicationMixin: (Base) => class extends Base {}, DialogV2: {} },
			apps: { ImagePopout: class {} },
			sheets: {
				ActorSheetV2: class {
					async _prepareContext() { return {}; }
					async _preparePartContext(_partId, context) { return context; }
					async _onFirstRender() {}
					changeTab() {}
					_onClose() {}
				}
			}
		}
	};
	({ GmToolkitSheet } = await import("../../module/sheets/GmToolkitSheet.js"));
});

beforeEach(() => {
	vi.useFakeTimers();
	solo = false;
	hooks = new Map();
	let id = 0;
	globalThis.Hooks = {
		on: (name, fn) => {
			hooks.set(name, fn);
			return ++id;
		},
		off: () => {}
	};
	world = [];
	Object.defineProperty(world, "contents", { get: () => [...world] });
	const users = new Map([["anna", { name: "Anna", isGM: false }], ["ben", { name: "Ben", isGM: false }], ["ref", { name: "Referee", isGM: true }]]);
	globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } };
	globalThis.game = { actors: world, users, scenes: Object.assign([], { get: () => undefined }), journal: [], user: { isGM: true } };
	globalThis.canvas = { scene: null };
	globalThis.fromUuidSync = (uuid) => world.find((entry) => entry.uuid === uuid) ?? null;
});

afterEach(() => {
	vi.useRealTimers();
	vi.clearAllMocks();
	for (const key of ["game", "canvas", "Hooks", "CONST", "fromUuidSync"]) delete globalThis[key];
});

describe("who the Company page draws", () => {
	it("gives a Knight a band with their steed, their Squire and the Squire's steed in fixed columns", async () => {
		people(
			actor("eve", { name: "Eve", owner: "anna", system: { knightType: "The Silk Knight", steed: "Actor.bramble", squire: "Actor.tam", glory: 4 } }),
			actor("bramble", { name: "Bramble", type: "npc", flags: { breed: "Charger" } }),
			actor("tam", { name: "Tam", owner: "anna", system: { isSquire: true, serves: "Actor.eve", steed: "Actor.pony" } }),
			actor("pony", { name: "Dapple", type: "npc" })
		);
		const page = await draw(await openSheet());
		expect(page.bands).toHaveLength(1);
		expect(names(page)[0].slice(1)).toEqual(["Bramble", "Tam", "Dapple"]);
		expect(page.bands[0].short).toBe(false);
		// Each with their scores, to read only.
		for (const column of page.bands[0].columns) {
			expect(column.acts).toBe(false);
			expect(column.scores.map((score) => score.key)).toEqual(["vig", "cla", "spi", "guard"]);
			expect(column.scores.every((score) => !score.save)).toBe(true);
		}
		expect(page.bands[0].columns[0].scores[0]).toMatchObject({ value: 9, max: 12 });
	});

	it("titles a Knight as their sheet does, and says who plays them and how they stand", async () => {
		people(actor("eve", { name: "Eve", owner: "anna", system: { knightType: "The Silk Knight", glory: 4, rank: "gallant" } }));
		const [knight] = (await draw(await openSheet())).bands[0].columns;
		expect(knight.name).toBe("sheet.knightTitle(Eve,Silk)");
		expect(knight.tags).toEqual(["Anna", "rank.gallant", "gmToolkit.company.glory(4)"]);
	});

	it("counts a Raider's Gold, and stands them among Raiders", async () => {
		const raider = { ranks: [{ key: "worm", label: "Worm", active: false }, { key: "crow", label: "Crow", active: true }] };
		people(actor("ulf", { owner: "ben", raider, system: { glory: 3 } }));
		const [knight] = (await draw(await openSheet())).bands[0].columns;
		expect(knight.tags).toEqual(["Ben", "Crow", "gmToolkit.company.gold(3)"]);
	});

	it("lists what a Knight or Squire holds, but not what a steed tramples with", async () => {
		people(
			actor("eve", { owner: "anna", system: { steed: "Actor.bramble" }, items: [weapon("w1", "Longsword", "d8"), weapon("w2", "Spare axe", "d6", { equipped: false })] }),
			actor("bramble", { type: "npc", items: [weapon("t", "Trample", "d8", { trample: true })] })
		);
		const [knight, steed] = (await draw(await openSheet())).bands[0].columns;
		expect(knight.arms).toEqual([expect.objectContaining({ name: "Longsword", tags: "d8", attack: "" })]);
		expect(steed.arms).toBeUndefined();
		expect(steed.tags).toEqual(["Trample d8"]);
	});

	it("names a Knight's followers, apart from the steed they ride", async () => {
		people(
			actor("eve", { owner: "anna", system: { steed: "Actor.bramble" } }),
			actor("bramble", { type: "npc", flags: { companionOf: "eve" } }),
			actor("hawk", { name: "Hawk", type: "npc", flags: { companionOf: "eve" } }),
			actor("stray", { name: "Stray", type: "npc" })
		);
		const [knight] = (await draw(await openSheet())).bands[0].columns;
		expect(knight.followers).toEqual([{ uuid: "Actor.hawk", name: "Hawk" }]);
	});

	it("leaves a place bare where there's no steed or no Squire, and folds a band with no Squire", async () => {
		people(actor("eve", { name: "Eve", owner: "anna" }));
		const page = await draw(await openSheet());
		expect(page.bands[0].columns.slice(1)).toEqual([{}, {}, {}]);
		expect(page.bands[0].short).toBe(true);
	});

	it("leaves out NPC Knights, practice Knights, Knights no player owns and the Slain", async () => {
		people(
			actor("eve", { name: "Eve", owner: "anna" }),
			actor("ruler", { type: "npcKnight", owner: "anna" }),
			actor("spare", {}),
			actor("fallen", { owner: "ben", system: { slain: true } }),
			actor("learner", { owner: "ben", flags: { practice: { role: "knight" } } })
		);
		const page = await draw(await openSheet());
		expect(page.bands.map((band) => band.columns[0].uuid)).toEqual(["Actor.eve"]);
	});

	it("keeps a Squire the Referee plays in their Knight's band, and greys a Slain one", async () => {
		people(
			actor("eve", { owner: "anna", system: { squire: "Actor.tam" } }),
			actor("tam", { name: "Tam", system: { isSquire: true, serves: "Actor.eve", slain: true } })
		);
		const page = await draw(await openSheet());
		expect(page.bands).toHaveLength(1);
		expect(page.bands[0].columns[2]).toMatchObject({ name: "Tam", slain: true, tags: ["squire.label"] });
	});

	it("puts a Squire with their Knight whichever of their sheets says so", async () => {
		for (const [squire, serves] of [["Actor.tam", ""], ["", "Actor.eve"]]) {
			people(actor("eve", { name: "Eve", owner: "anna", system: { squire } }), actor("tam", { name: "Tam", owner: "anna", system: { isSquire: true, serves } }));
			const page = await draw(await openSheet());
			expect(page.bands).toHaveLength(1);
			expect(names(page)[0][2]).toBe("Tam");
		}
	});

	it("gives a Squire whose Knight has fallen a band of their own, with who plays them", async () => {
		people(
			actor("eve", { owner: "anna", system: { slain: true, squire: "Actor.tam" } }),
			actor("tam", { name: "Tam", owner: "ben", system: { isSquire: true, serves: "Actor.eve", steed: "Actor.pony" } }),
			actor("pony", { name: "Dapple", type: "npc" })
		);
		const page = await draw(await openSheet());
		expect(names(page)).toEqual([["Tam", "Dapple", "", ""]]);
		expect(page.bands[0].columns[0].tags).toEqual(["squire.label", "Ben"]);
		expect(page.bands[0].short).toBe(true);
	});

	it("says nobody rides with the Company yet, without speaking of players when played alone", async () => {
		const sheet = await openSheet();
		expect(await draw(sheet)).toMatchObject({ bands: [], empty: "gmToolkit.company.empty" });
		solo = true;
		expect(await draw(sheet)).toMatchObject({ bands: [], empty: "gmToolkit.company.emptySolo" });
	});

	it("lists every Knight of the Referee's own when played alone", async () => {
		solo = true;
		people(actor("eve", { name: "Eve" }), actor("ruler", { type: "npcKnight" }));
		expect(names(await draw(await openSheet()))).toEqual([["Eve", "", "", ""]]);
	});
});

describe("a Knight the Referee added", () => {
	const added = { companyKnight: true };
	/** Each band's Knight: whom, whether they can be taken out, and what's under their name first. */
	const leads = async () => (await draw(await openSheet())).bands.map(({ columns: [lead] }) => [lead.uuid, lead.leaves, lead.tags[0]]);

	it("has a band though no player owns them, says so, and can be taken out again", async () => {
		people(actor("eve", { owner: "anna" }), actor("spare", { flags: added }), actor("stray", {}));
		expect(await leads()).toEqual([["Actor.eve", false, "Anna"], ["Actor.spare", true, "gmToolkit.company.noPlayer"]]);
	});

	it("stays for as long as a player owns them, named for that player", async () => {
		people(actor("spare", { owner: "ben", flags: added }));
		expect(await leads()).toEqual([["Actor.spare", false, "Ben"]]);
	});

	it("can't be taken out when played alone, where every Knight rides", async () => {
		solo = true;
		people(actor("spare", { flags: added }));
		expect(await leads()).toEqual([["Actor.spare", false, "rank.errant"]]);
	});

	it("is taken out by the cross in their band", () => {
		const spare = actor("spare", { flags: added });
		people(spare);
		GmToolkitSheet.DEFAULT_OPTIONS.actions.leaveCompany.call({}, {}, { closest: () => ({ dataset: { uuid: "Actor.spare" } }) });
		expect(removeFromCompany).toHaveBeenCalledWith(spare);
	});

	it("is added by a drop anywhere on the Toolkit while this page is open, and by none on another page", async () => {
		globalThis.HTMLElement = class {
			closest() {
				return null;
			}
		};
		try {
			const sheet = await openSheet();
			Object.assign(sheet, { isEditable: true, actor: { uuid: "Actor.toolkit" } });
			const spare = actor("spare", {});
			const drop = () => sheet._onDropActor({ target: new HTMLElement() }, spare);
			expect(await drop()).toBe(spare);
			expect(addToCompany).toHaveBeenCalledWith(spare);
			sheet.tabGroups.primary = "myths";
			expect(await drop()).toBeNull();
			expect(addToCompany).toHaveBeenCalledTimes(1);
			expect(addToCast).not.toHaveBeenCalled();
		} finally {
			delete globalThis.HTMLElement;
		}
	});
});

describe("what redraws the Company page", () => {
	/** A world with a Knight, their steed and a stranger, drawn once so the page knows whom it shows. */
	async function drawn() {
		people(
			actor("eve", { owner: "anna", system: { steed: "Actor.bramble" } }),
			actor("bramble", { type: "npc" }),
			actor("stray", { type: "npc" })
		);
		const sheet = await openSheet();
		await draw(sheet);
		return sheet;
	}

	it("is a score, a condition or a name changing on somebody it shows", async () => {
		await drawn();
		hooks.get("updateActor")(world[1], { system: { virtues: { vig: { value: 3 } } } });
		expect(await redrawn()).toEqual(["company"]);
		renderWhenIdle.mockClear();
		hooks.get("updateActor")(world[0], { name: "Eve of the Ford" });
		expect(await redrawn()).toEqual(["company"]);
	});

	it("is a Knight given to a player, or one who falls, though the page didn't show them", async () => {
		await drawn();
		const spare = actor("spare", {});
		world.push(spare);
		hooks.get("updateActor")(spare, { ownership: { ben: 3 } });
		expect(await redrawn()).toContain("company");
	});

	it("is a Knight added by the Referee or taken out, as is the Myths page's word on their worth", async () => {
		await drawn();
		const spare = actor("spare", {});
		world.push(spare);
		for (const flag of ["companyKnight", "-=companyKnight"]) {
			hooks.get("updateActor")(spare, { flags: { [SYSTEM_ID]: { [flag]: true } } });
			expect(await redrawn()).toContain("company");
			renderWhenIdle.mockClear();
		}
	});

	it("isn't anything else written on them, nor a stranger's scores", async () => {
		await drawn();
		hooks.get("updateActor")(world[0], { system: { notes: "x" } });
		hooks.get("updateActor")(world[2], { system: { virtues: { vig: { value: 1 } } } });
		hooks.get("updateActor")(world[2], { name: "Cur" });
		// Nor the scores of a Knight it doesn't show, such as one nobody plays, struck in a fight.
		const spare = actor("spare", {});
		world.push(spare);
		hooks.get("updateActor")(spare, { system: { guard: { value: 0 } } });
		expect(await redrawn()).not.toContain("company");
	});

	it("is a stranger made somebody's follower", async () => {
		await drawn();
		hooks.get("updateActor")(world[2], { flags: { [SYSTEM_ID]: { companionOf: "eve" } } });
		expect(await redrawn()).toEqual(["company"]);
	});

	it("is anything taken up or put down by somebody it shows, and nobody else", async () => {
		await drawn();
		hooks.get("updateItem")({ parent: world[2] });
		expect(await redrawn()).toEqual([]);
		hooks.get("createItem")({ parent: world[0] });
		expect(await redrawn()).toEqual(["company"]);
	});

	it("is a Knight made or unmade, and a player renamed", async () => {
		await drawn();
		hooks.get("createActor")(actor("new", { owner: "ben" }));
		expect(await redrawn()).toContain("company");
		renderWhenIdle.mockClear();
		hooks.get("updateUser")({}, { name: "Annie" });
		expect(await redrawn()).toEqual(["company"]);
		renderWhenIdle.mockClear();
		hooks.get("updateUser")({}, { color: "#fff" });
		expect(await redrawn()).toEqual([]);
	});

	it("is what book steed a steed was, or a Knight made a Raider or let go", async () => {
		await drawn();
		for (const [who, flag] of [[world[1], "breed"], [world[0], "-=raider"]]) {
			hooks.get("updateActor")(who, { flags: { [SYSTEM_ID]: { [flag]: null } } });
			expect(await redrawn()).toEqual(["company"]);
			renderWhenIdle.mockClear();
		}
	});

	it("is Solo Play turned on or off", async () => {
		await drawn();
		hooks.get(`${SYSTEM_ID}.soloChanged`)();
		expect(await redrawn()).toContain("company");
	});

	it("draws the Myths page too, for its word on the City Quest, whichever way a Knight joins or leaves", async () => {
		const sheet = await drawn();
		sheet.tabGroups.primary = "myths";
		for (const changes of [{ ownership: { ann: 3 } }, { type: "npcKnight" }, { flags: { [SYSTEM_ID]: { companyKnight: true } } }]) {
			renderWhenIdle.mockClear();
			hooks.get("updateActor")(world[0], changes);
			expect(await redrawn()).toContain("myths");
		}
	});

	it("waits until the page is opened while another is", async () => {
		const sheet = await drawn();
		sheet.tabGroups.primary = "myths";
		hooks.get("updateActor")(world[0], { system: { guard: { value: 0 } } });
		expect(await redrawn()).toEqual([]);
		sheet.tabGroups.primary = "company";
		sheet.changeTab("company", "primary", {});
		expect(renderWhenIdle).toHaveBeenCalledWith(sheet, expect.objectContaining({ parts: ["company"] }));
	});
});
