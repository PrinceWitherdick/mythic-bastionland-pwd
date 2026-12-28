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
const index = { knights: [{ roll: "1-01", name: "The True Knight" }, { roll: "1-02", name: "The Silk Knight" }, { roll: "1-03", name: "The Moss Knight" }] };

let knights = [];
let domains = [];
let linked = new Map();
let answer = null;
const inputDialog = vi.fn(async () => answer);
const foundDomain = vi.fn(async () => domainOf("Founded", "Scene.s1.Tile.t1"));
const create = vi.fn(async (data) => ({ ...domainOf(data.name, data.system.holding, data.system.ruler), created: data }));

vi.mock("../../module/apps/ui.js", () => ({ wireSearchBox: vi.fn(), inputDialog: (...args) => inputDialog(...args) }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/book-art/art-index.js", () => ({ findByRoll: (list, roll) => list?.find((entry) => entry.roll === roll) ?? null, loadArtIndex: async () => index }));
const linkKnightDomain = vi.fn();
const changeRuler = vi.fn(async (domain, _ruler, update) => domain.update(update));
vi.mock("../../module/actions/dominion.js", () => ({ changeRuler: (...args) => changeRuler(...args), knightDomain: (knight) => linked.get(knight) ?? null, linkKnightDomain: (...args) => linkKnightDomain(...args), worldDomains: () => domains }));
const npc = { ...knightOf("Aldric"), folder: { id: "npcs" } };
const makeNpcKnight = vi.fn(async () => npc);
vi.mock("../../module/actions/npc-knights.js", () => ({ makeNpcKnight: (...args) => makeNpcKnight(...args) }));
const createDomain = vi.fn(async (knight, { name, holding, seat }) => {
	const domain = await create({ name, type: "domain", system: { ruler: knight.name, holding, seat } });
	await linkKnightDomain(knight, domain);
	return domain;
});
const createVacantDomain = vi.fn(async ({ name, holding }) => domainOf(name, holding));
vi.mock("../../module/actions/belonging.js", () => ({ sharedOwnership: (_domain, knight) => ({ ownership: { [knight.id]: 3 } }) }));
vi.mock("../../module/actions/found-domain.js", () => ({ createDomain: (...args) => createDomain(...args), createVacantDomain: (...args) => createVacantDomain(...args), foundDomain: (...args) => foundDomain(...args) }));
vi.mock("../../module/actions/homecoming.js", () => ({ realmHoldings: () => [{ sceneId: "s1", holdings: realm.holdings }] }));
vi.mock("../../module/actions/knights.js", () => ({ inCompany: (knight) => Boolean(knight.hasPlayerOwner), worldKnights: (keep = () => true) => knights.filter(keep) }));
vi.mock("../../module/actions/realm.js", () => ({ getRealm: (one) => (one === scene ? { realm } : null) }));

const { grantChoices, grantHolding, isVacant, openHoldingDomain, rulerChangeShows, rulersOf } = await import("../../module/actions/holding-ruler.js");

beforeEach(() => {
	globalThis.game = { user: { isGM: true } };
	globalThis.Actor = { implementation: { create } };
});

afterEach(() => {
	knights = [];
	domains = [];
	linked = new Map();
	answer = null;
	realm = { holdings: [castle], myths: [], landmarks: [] };
	delete globalThis.game;
	delete globalThis.Actor;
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

describe("whom a Holding can be granted to", () => {
	const checked = ({ world, all }) => [...world, ...all].filter((choice) => choice.checked).map(({ value }) => value);

	it("lists the Knights in the world, the Company's first, each with their page and Domain", () => {
		const brand = knightOf("Brand", { knightType: "True" });
		const eve = { ...knightOf("Eve", { knightType: "Silk" }), hasPlayerOwner: true };
		const odd = knightOf("Odd");
		linked.set(brand, domainOf("Brand's Domain", "Scene.s1.Tile.t9"));
		const choices = grantChoices({ index, knights: [odd, brand, eve], domains: [], ruling: [] });
		expect(choices.world.map(({ value, detail }) => [value, detail])).toEqual([
			["knight:Eve", 'hexGm.ruler.typed {"type":"Silk"} hexGm.ruler.noDomain'],
			["knight:Brand", 'hexGm.ruler.typed {"type":"True"} hexGm.ruler.hasDomain {"domain":"Brand\'s Domain"}'],
			["knight:Odd", "hexGm.ruler.noDomain"]
		]);
		// With nobody ruling it, the first offered starts chosen.
		expect(checked(choices)).toEqual(["knight:Eve"]);
	});

	it("doesn't name twice a Knight still called by their page", () => {
		const moss = { ...knightOf("m", { knightType: "Moss" }), name: "The Moss Knight" };
		expect(grantChoices({ index, knights: [moss], domains: [], ruling: [] }).world[0].detail).toBe("hexGm.ruler.noDomain");
	});

	it("lists all of the book's Knights, one already in the world as the Knight they are", () => {
		const eve = knightOf("Eve", { knightType: "Silk" });
		const theirs = domainOf("Silk Hall");
		linked.set(eve, theirs);
		const { all } = grantChoices({ index, knights: [eve], domains: [], ruling: [] });
		expect(all).toHaveLength(72);
		expect(all.slice(0, 3).map(({ value, name, mark, detail }) => [value, name, mark, detail])).toEqual([
			["book:1-01", "The True Knight", "1-01", ""],
			["book:1-02", "The Silk Knight", "1-02", 'hexGm.ruler.inWorld {"name":"Eve"}'],
			["book:1-03", "The Moss Knight", "1-03", ""]
		]);
		expect(all[1]).toMatchObject({ knight: eve, domain: theirs, roll: null });
		expect(all[3].name).toBe('chooser.unnamed {"roll":"1-04"}');
	});

	it("offers the Knights the Referee wrote after the book's", () => {
		const ferry = { own: "j1", roll: null, name: "The Ferry Knight" };
		const moth = { own: "j2", roll: null, name: "The Moth Knight" };
		const ned = knightOf("Ned", { knightType: "Moth" });
		const { all } = grantChoices({ index, own: [ferry, moth], knights: [ned], domains: [], ruling: [] });
		expect(all.slice(72).map(({ value, roll, mark, knight }) => [value, roll, mark, knight])).toEqual([
			["book:own:j1", "own:j1", "hexGm.ruler.homebrew", null],
			["book:own:j2", null, "hexGm.ruler.homebrew", ned]
		]);
	});

	it("starts on whoever rules it now, once, though they stand in both lists", () => {
		const eve = knightOf("Eve", { knightType: "Silk" });
		const hall = domainOf("Silk Hall", "Scene.s1.Tile.t1");
		linked.set(eve, hall);
		const choices = grantChoices({ index, knights: [knightOf("Ada"), eve], domains: [hall], ruling: [hall] });
		expect(checked(choices)).toEqual(["knight:Eve"]);
	});

	it("finds a Domain already naming a Knight of the book", () => {
		const claim = domainOf("Moss Hall", "Scene.s1.Tile.t1", "The Moss Knight");
		const choices = grantChoices({ index, knights: [knightOf("Ada")], domains: [claim], ruling: [claim] });
		expect(checked(choices)).toEqual(["book:1-03"]);
		expect(choices.all[2]).toMatchObject({ domain: claim, detail: "hexGm.ruler.rulesHere" });
	});
});

describe("granting a Holding", () => {
	it("points a Knight's Domain at it, and the Domain given it before gives it up", async () => {
		const brand = knightOf("Brand");
		const theirs = domainOf("Brand's Domain", "Scene.s1.Tile.t9");
		const before = domainOf("Old Claim", "Scene.s1.Tile.t1");
		linked.set(brand, theirs);
		knights = [brand, knightOf("Pip", { isSquire: true })];
		domains = [theirs, before];
		answer = { ruler: "knight:Brand" };
		expect(await grantHolding(scene, hex)).toBe(theirs);
		// Squires aren't offered it: they aren't knighted yet.
		const { context } = inputDialog.mock.calls[0][0];
		expect(context.world.map(({ value }) => value)).toEqual(["knight:Brand"]);
		expect(context.worldHint).toBe("");
		expect(theirs.update).toHaveBeenCalledWith({ "system.holding": "Scene.s1.Tile.t1", "system.seat": true });
		expect(before.update).toHaveBeenCalledWith({ "system.holding": "" });
		expect(foundDomain).not.toHaveBeenCalled();
	});

	it("hands the Holding's own Domain to a Knight without one, where nobody rules it", async () => {
		const wren = knightOf("Wren");
		const vacant = domainOf("Ashford", "Scene.s1.Tile.t1");
		const handed = { "system.holding": "Scene.s1.Tile.t1", "system.seat": true };
		knights = [wren];
		domains = [vacant];
		answer = { ruler: "knight:Wren" };
		expect(await grantHolding(scene, hex)).toBe(vacant);
		expect(changeRuler).toHaveBeenCalledWith(vacant, { name: "Wren", knight: wren }, { ...handed, ownership: { Wren: 3 } });
		expect(inputDialog.mock.calls[0][0].context.worldHint).toBe('hexGm.ruler.worldHintVacant {"domain":"Ashford"}');
		// A Knight met only in the book takes it on as well, once they're made.
		answer = { ruler: "book:1-03" };
		expect(await grantHolding(scene, hex)).toBe(vacant);
		expect(changeRuler).toHaveBeenLastCalledWith(vacant, { name: "Aldric", knight: npc }, { ...handed, ownership: { Aldric: 3 } });
		expect(foundDomain).not.toHaveBeenCalled();
		expect(createDomain).not.toHaveBeenCalled();
	});

	it("founds a new Domain where the one there names a ruler", async () => {
		const wren = knightOf("Wren");
		knights = [wren];
		domains = [domainOf("Ashford", "Scene.s1.Tile.t1", "Old Hal")];
		answer = { ruler: "knight:Wren" };
		await grantHolding(scene, hex);
		expect(foundDomain).toHaveBeenCalledWith(wren, { holding: "Scene.s1.Tile.t1" });
		expect(changeRuler).not.toHaveBeenCalled();
		expect(domains[0].update).toHaveBeenCalledWith({ "system.holding": "" });
	});

	it("founds a Domain there for a Knight of the world without one", async () => {
		const wren = knightOf("Wren");
		knights = [wren];
		answer = { ruler: "knight:Wren" };
		const domain = await grantHolding(scene, hex);
		expect(foundDomain).toHaveBeenCalledWith(wren, { holding: "Scene.s1.Tile.t1" });
		expect(domain.name).toBe("Founded");
	});

	it("grants it to the world's Knight when they're picked from all the Knights, making no second one", async () => {
		const eve = knightOf("Eve", { knightType: "Silk" });
		knights = [eve];
		answer = { ruler: "book:1-02" };
		await grantHolding(scene, hex);
		expect(foundDomain).toHaveBeenCalledWith(eve, { holding: "Scene.s1.Tile.t1" });
		expect(makeNpcKnight).not.toHaveBeenCalled();
	});

	it("makes a Knight of the book an NPC Knight, ruling a Domain made beside them", async () => {
		answer = { ruler: "book:1-03" };
		const domain = await grantHolding(scene, hex);
		// The Seat of Power asks a Knight-Dominant, so they're made with 9 Glory, worthy of it (p6).
		expect(makeNpcKnight).toHaveBeenCalledWith("1-03", expect.objectContaining({ knights: index.knights }), { glory: 9 });
		expect(createDomain).toHaveBeenCalledWith(npc, { name: "Ashford", holding: "Scene.s1.Tile.t1", seat: true });
		expect(domain).toBe(await createDomain.mock.results[0].value);
		expect(foundDomain).not.toHaveBeenCalled();
	});

	it("makes a Knight of the book granted a Holding that isn't the Seat with a Ruler's Glory, a Knight-Tenant", async () => {
		realm = { holdings: [{ ...castle, seat: false }], myths: [], landmarks: [] };
		answer = { ruler: "book:1-03" };
		await grantHolding(scene, hex);
		expect(makeNpcKnight).toHaveBeenCalledWith("1-03", expect.objectContaining({ knights: index.knights }), { glory: 6 });
	});

	it("hands a Domain already naming a Knight of the book to the NPC Knight made of them", async () => {
		const claim = domainOf("Moss Hall", "", "The Moss Knight");
		domains = [claim];
		answer = { ruler: "book:1-03" };
		expect(await grantHolding(scene, hex)).toBe(claim);
		expect(claim.update).toHaveBeenCalledWith({ "system.holding": "Scene.s1.Tile.t1", "system.seat": true, "system.ruler": "Aldric" });
		expect(linkKnightDomain).toHaveBeenCalledWith(npc, claim);
		expect(create).not.toHaveBeenCalled();
	});

	it("grants nothing where the NPC Knight couldn't be made", async () => {
		makeNpcKnight.mockResolvedValueOnce(null);
		answer = { ruler: "book:1-03" };
		expect(await grantHolding(scene, hex)).toBeNull();
		expect(create).not.toHaveBeenCalled();
	});

	it("grants nothing when the window is shut, or there's no Holding", async () => {
		expect(await grantHolding(scene, hex)).toBeNull();
		realm = { holdings: [], myths: [], landmarks: [] };
		expect(await grantHolding(scene, hex)).toBeNull();
		expect(inputDialog).toHaveBeenCalledTimes(1);
		expect(create).not.toHaveBeenCalled();
	});
});
