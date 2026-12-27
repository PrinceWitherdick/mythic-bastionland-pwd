import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * A Raider raised on the road Gallops as a steed does (rules/raiders.js): with
 * no steed under them the d6 comes off their own VIG, and nobody else is let
 * off needing one.
 */

let company;
let actors;
let raiderMode;

vi.mock("../../module/chat/cards.js", () => ({ postCard: vi.fn(async () => ({})), statLabels: () => ({}), t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key) }));
vi.mock("../../module/client-settings.js", () => ({ read: (key, fallback) => (key === "raiderMode" ? raiderMode : fallback) }));
vi.mock("../../module/actions/time.js", () => ({ chooseCompany: vi.fn(async () => company.map((actor) => ({ actor }))) }));
vi.mock("../../module/actions/belonging.js", () => ({
	linkedActor: (uuid) => actors.find((actor) => actor.uuid === uuid) ?? null,
	madeOwnership: () => ({}),
	shareMade: async () => {},
	sharedOwnership: () => ({})
}));

const { gallop } = await import("../../module/actions/steeds.js");
const { postCard } = await import("../../module/chat/cards.js");

/** Somebody afoot, a Raider where they're given a childhood. */
function afoot(name, childhood = null, vig = 9) {
	const flags = childhood ? { raider: { birth: "sea", childhood, now: "sail", feats: [] } } : {};
	return {
		id: name,
		uuid: `Actor.${name}`,
		name,
		type: "knight",
		system: { steed: "", isSquire: false, serves: "", virtues: { vig: { value: vig } } },
		flags: { [SYSTEM_ID]: flags }
	};
}

beforeEach(() => {
	raiderMode = true;
	postCard.mockClear();
	globalThis.game = { user: { isGM: true } };
	globalThis.ui = { notifications: { warn: vi.fn() } };
	globalThis.Roll = class {
		async evaluate() {
			this.total = 4;
			return this;
		}
	};
	globalThis.Actor = { implementation: { updateDocuments: vi.fn(async () => []) } };
});

afterEach(() => {
	for (const name of ["game", "ui", "Roll", "Actor"]) delete globalThis[name];
});

describe("a Raider who Gallops as a steed", () => {
	it("loses the d6 from their own VIG, with no steed under them", async () => {
		const brand = afoot("Brand", "travel");
		company = [brand];
		actors = [brand];
		await gallop();
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith([{ _id: "Brand", "system.virtues.vig.value": 5 }]);
		expect(postCard.mock.calls[0][2].entries[0].name).toBe("Brand");
	});

	it("is told as their own loss, with no steed named", async () => {
		const [brand, una] = [afoot("Brand", "travel"), afoot("Una", "travel", 3)];
		company = [brand, una];
		actors = company;
		await gallop();
		const [first, second] = postCard.mock.calls[0][2].entries;
		expect(first.lines).toEqual([expect.stringMatching(/^steed\.gallop\.afoot\.lost .*"name":"Brand"/)]);
		expect(second.lines[1]).toMatch(/^steed\.gallop\.afoot\.exhaustedNow .*"name":"Una"/);
	});

	it("is refused as Exhausted themselves, with no steed named", async () => {
		const brand = afoot("Brand", "travel", 0);
		company = [brand];
		actors = [brand];
		await gallop();
		expect(ui.notifications.warn.mock.calls[0][0]).toContain("steed.gallop.afoot.exhausted ");
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
	});

	it("needs a steed like anybody else while Raider Mode is off", async () => {
		raiderMode = false;
		const brand = afoot("Brand", "travel");
		company = [brand];
		actors = [brand];
		await gallop();
		expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
	});

	it("lets nobody else Gallop afoot: another Raider, or a Knight", async () => {
		for (const walker of [afoot("Una", "toil"), afoot("Isolde")]) {
			company = [walker];
			actors = [walker];
			await gallop();
		}
		expect(ui.notifications.warn).toHaveBeenCalledTimes(2);
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
	});
});
