import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let realm = null;
let written = 0;

vi.mock("../../module/apps/ui.js", () => ({ confirmDialog: vi.fn(async () => true) }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key, data) => (key.endsWith(".confirm") ? `${key} ${data.number} ${data.name}` : key) }));
vi.mock("../../module/actions/realm.js", () => ({
	isRealmScene: (scene) => Boolean(scene?.realm),
	editRealmByHand: vi.fn(async (_scene, edit) => {
		const next = edit(realm, {});
		if (next === realm) return false;
		realm = next;
		written += 1;
		return true;
	})
}));

const { confirmDialog } = await import("../../module/apps/ui.js");
const { askRevealMyth } = await import("../../module/actions/myth-reveal.js");

const scene = { id: "s1", realm: true };
const myth = (number, revealed) => ({ id: `t${number}`, number, hex: { col: number, row: 1 }, d6: number, d12: 5, omen: 0, revealed });
const shown = () => realm.myths.map(({ revealed }) => revealed);

beforeEach(() => {
	written = 0;
	realm = { cols: 12, rows: 12, terrain: [], rivers: [], barriers: [], holdings: [], landmarks: [], myths: [myth(1, false), myth(2, true)] };
	globalThis.game = { user: { isGM: true } };
	confirmDialog.mockClear();
	confirmDialog.mockResolvedValue(true);
});

afterEach(() => {
	delete globalThis.game;
});

describe("askRevealMyth", () => {
	it("asks, then shows a hidden Myth and no other", async () => {
		expect(await askRevealMyth(scene, realm.myths[0], "The <Bell>")).toBe(true);
		expect(confirmDialog).toHaveBeenCalledWith(expect.objectContaining({ title: "gmToolkit.myths.reveal.title", message: "gmToolkit.myths.reveal.confirm 1 The &lt;Bell&gt;" }));
		expect(shown()).toEqual([true, true]);
	});

	it("asks, then hides one the players can see", async () => {
		await askRevealMyth(scene, realm.myths[1], "Bell");
		expect(confirmDialog).toHaveBeenCalledWith(expect.objectContaining({ title: "gmToolkit.myths.hide.title" }));
		expect(shown()).toEqual([false, false]);
	});

	it("changes nothing on a no, or on the question closed", async () => {
		for (const answer of [false, null]) {
			confirmDialog.mockResolvedValue(answer);
			expect(await askRevealMyth(scene, realm.myths[0], "Bell")).toBe(false);
		}
		expect(written).toBe(0);
	});

	it("does as asked where the Myth was revealed, moved or taken away while the question stood open", async () => {
		const asked = realm.myths[0];
		realm = { ...realm, myths: [{ ...asked, revealed: true }, realm.myths[1]] };
		await askRevealMyth(scene, asked, "Bell");
		expect(shown()).toEqual([true, true]);
		expect(written).toBe(0);
		realm = { ...realm, myths: [{ ...asked, number: 4, hex: { col: 9, row: 9 } }, realm.myths[1]] };
		await askRevealMyth(scene, asked, "Bell");
		expect(shown()).toEqual([true, true]);
		realm = { ...realm, myths: [] };
		await askRevealMyth(scene, asked, "Bell");
		expect(written).toBe(1);
	});

	it("asks nobody but a Referee, and only of a Myth on a Realm's map", async () => {
		await askRevealMyth({ id: "battle" }, realm.myths[0], "Bell");
		await askRevealMyth(scene, { ...realm.myths[0], hex: null }, "Bell");
		game.user.isGM = false;
		await askRevealMyth(scene, realm.myths[0], "Bell");
		expect(confirmDialog).not.toHaveBeenCalled();
	});
});
