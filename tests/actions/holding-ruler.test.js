import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hex = { col: 3, row: 4 };
const scene = { id: "s1" };
const castle = { id: "t1", hex, style: "castle", seat: true, name: "Ashford" };
let realm = { holdings: [castle], myths: [], landmarks: [] };

const domainOf = (name, holding = "", ruler = "") => ({ uuid: `Actor.${name}`, name, system: { holding, ruler }, sheet: { render: vi.fn() }, update: vi.fn(async function (changes) {
	if ("system.holding" in changes) this.system.holding = changes["system.holding"];
	return this;
}) });
const knightOf = (id, extra = {}) => ({ id, uuid: `Actor.${id}`, name: id, system: { domain: "", isSquire: false, knightType: "", ...extra } });

let knights = [];
let domains = [];

vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/actions/dominion.js", () => ({ worldDomains: () => domains }));
const createVacantDomain = vi.fn(async ({ name, holding }) => domainOf(name, holding));
vi.mock("../../module/actions/found-domain.js", () => ({ createVacantDomain: (...args) => createVacantDomain(...args) }));
vi.mock("../../module/actions/homecoming.js", () => ({ realmHoldings: () => [{ sceneId: "s1", holdings: realm.holdings }] }));
vi.mock("../../module/actions/knights.js", () => ({ worldKnights: (keep = () => true) => knights.filter(keep) }));
vi.mock("../../module/actions/realm.js", () => ({ getRealm: (one) => (one === scene ? { realm } : null) }));

const { isVacant } = await import("../../module/rules/dominion.js");
const { openHoldingDomain, rulerChangeShows, rulersOf } = await import("../../module/actions/holding-ruler.js");

beforeEach(() => {
	globalThis.game = { user: { isGM: true } };
});

afterEach(() => {
	knights = [];
	domains = [];
	realm = { holdings: [castle], myths: [], landmarks: [] };
	delete globalThis.game;
	vi.clearAllMocks();
});

describe("who rules a Holding", () => {
	it("pairs each Domain given it with its Knight", () => {
		const brand = knightOf("Brand");
		const ashford = domainOf("Ashford", "Scene.s1.Tile.t1");
		brand.system.domain = ashford.uuid;
		knights = [brand];
		domains = [ashford, domainOf("Elsewhere", "Scene.s1.Tile.t9")];
		expect(rulersOf(scene, castle)).toEqual([{ domain: ashford, knight: brand }]);
		expect(rulersOf(scene, { ...castle, id: null })).toEqual([]);
	});
});

describe("the Domain of a Holding, opened from the map", () => {
	it("opens the one ruling it, making nothing", async () => {
		const ashford = domainOf("Ashford Vale", "Scene.s1.Tile.t1");
		domains = [ashford];
		expect(await openHoldingDomain(scene, hex)).toBe(ashford);
		expect(ashford.sheet.render).toHaveBeenCalledWith({ force: true });
		expect(createVacantDomain).not.toHaveBeenCalled();
	});

	it("makes one named for the Holding, ruled by nobody yet, where it has none", async () => {
		const made = await openHoldingDomain(scene, hex);
		expect(createVacantDomain).toHaveBeenCalledWith({ name: "Ashford", holding: "Scene.s1.Tile.t1", seat: true });
		expect(made.sheet.render).toHaveBeenCalledWith({ force: true });
		realm = { holdings: [{ ...castle, name: "", seat: false }], myths: [], landmarks: [] };
		await openHoldingDomain(scene, hex);
		expect(createVacantDomain).toHaveBeenLastCalledWith({ name: "realm.holdings.castle", holding: "Scene.s1.Tile.t1", seat: false });
	});

	it("makes none for a player, or where there's no Holding on the map", async () => {
		game.user.isGM = false;
		expect(await openHoldingDomain(scene, hex)).toBeNull();
		game.user.isGM = true;
		realm = { holdings: [{ ...castle, id: null }], myths: [], landmarks: [] };
		expect(await openHoldingDomain(scene, hex)).toBeNull();
		realm = { holdings: [], myths: [], landmarks: [] };
		expect(await openHoldingDomain(scene, hex)).toBeNull();
		expect(createVacantDomain).not.toHaveBeenCalled();
	});

	it("is vacant only while no Knight rules it and its sheet names nobody", () => {
		expect(isVacant({ domain: domainOf("A"), knight: null })).toBe(true);
		expect(isVacant({ domain: domainOf("A", "", "Dame Wren"), knight: null })).toBe(false);
		expect(isVacant({ domain: domainOf("A"), knight: knightOf("Brand") })).toBe(false);
	});

	it("shows afresh when a Domain is made, renamed or given a ruler, and for nothing else", () => {
		globalThis.foundry = { utils: { hasProperty: (object, path) => path.split(".").reduce((at, key) => at?.[key], object) !== undefined } };
		expect(rulerChangeShows({ type: "domain" })).toBe(true);
		expect(rulerChangeShows({ type: "domain" }, { system: { ruler: "Brand" } })).toBe(true);
		expect(rulerChangeShows({ type: "domain" }, { system: { notes: "" } })).toBe(false);
		expect(rulerChangeShows({ type: "knight" })).toBe(false);
		delete globalThis.foundry;
	});
});
