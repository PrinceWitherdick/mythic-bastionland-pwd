import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../module/actions/realm.js", () => ({ isRealmScene: (scene) => Boolean(scene?.realm), expansionUnderWay: (scene) => scene?.expanding ?? null }));
vi.mock("../../module/chat/cards.js", () => ({ warn: vi.fn() }));

const { hexFlagEditor, writeHexFlags } = await import("../../module/actions/hex-flags.js");
const { SYSTEM_ID } = await import("../../module/system-id.js");
const { warn } = await import("../../module/chat/cards.js");

class ForcedDeletion {}
const ForcedReplacement = { create: (value) => ({ replaced: value }) };
const path = (...parts) => `flags.${SYSTEM_ID}.notes.${parts.join(".")}`;

let kept;
const scene = { realm: true, update: vi.fn(async () => {}) };
const edit = hexFlagEditor({ flag: "notes", version: 2, read: () => kept, besides: ({ next }) => ({ next }) });

beforeEach(() => {
	kept = { version: 2, next: 1, hexes: { "1,1": { note: "A ford", sparks: [] }, "2,2": { note: "A tower" } } };
	scene.update.mockClear();
	delete scene.expanding;
	warn.mockClear();
	globalThis.game = { user: { isGM: true } };
	globalThis.foundry = { data: { operators: { ForcedDeletion, ForcedReplacement } } };
});

afterEach(() => {
	delete globalThis.game;
	delete globalThis.foundry;
});

describe("hexFlagEditor", () => {
	it("writes each changed hex whole, takes a forgotten one out, and leaves the rest alone", async () => {
		const { "2,2": _gone, ...rest } = kept.hexes;
		await expect(edit(scene, (before) => ({ ...before, next: 2, hexes: { ...rest, "1,1": { sparks: [] } } }))).resolves.toBe(true);
		const [[update]] = scene.update.mock.calls;
		expect(Object.keys(update).sort()).toEqual([path("hexes", "1,1"), path("hexes", "2,2"), path("next"), path("version")]);
		// Whole, so the note rubbed out of it really goes.
		expect(update[path("hexes", "1,1")]).toEqual({ replaced: { sparks: [] } });
		expect(update[path("hexes", "2,2")]).toBeInstanceOf(ForcedDeletion);
		expect(update[path("next")]).toBe(2);
	});

	it("writes nothing when nothing changes, for players, or off a Realm", async () => {
		await expect(edit(scene, (before) => before)).resolves.toBe(false);
		await expect(edit(scene, (before) => ({ ...before, hexes: { ...before.hexes } }))).resolves.toBe(false);
		await expect(edit({ realm: false, update: scene.update }, () => ({ hexes: {} }))).resolves.toBe(false);
		game.user.isGM = false;
		await expect(edit(scene, () => ({ hexes: {} }))).resolves.toBe(false);
		expect(scene.update).not.toHaveBeenCalled();
	});

	it("writes nothing while the Realm's map is being expanded, the Referee told so", async () => {
		scene.expanding = { version: 1 };
		await expect(edit(scene, () => ({ hexes: {} }))).resolves.toBe(false);
		expect(warn).toHaveBeenCalledWith("realm.hexesExpanding");
		expect(scene.update).not.toHaveBeenCalled();
	});

	it("writes nothing where an expansion began while the write waited its turn", async () => {
		let release;
		// A first write that waits on the server, during which the expansion's mark lands.
		scene.update.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
		const first = edit(scene, (before) => ({ ...before, hexes: { ...before.hexes, "3,3": { note: "A well" } } }));
		const second = edit(scene, (before) => ({ ...before, hexes: { ...before.hexes, "4,4": { note: "A mill" } } }));
		await vi.waitFor(() => expect(scene.update).toHaveBeenCalledTimes(1));
		scene.expanding = { version: 1 };
		release();
		await expect(first).resolves.toBe(true);
		await expect(second).resolves.toBe(false);
		expect(scene.update).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalledWith("realm.hexesExpanding");
	});
});

describe("writeHexFlags", () => {
	const names = hexFlagEditor({ flag: "names", version: 1, read: () => ({ hexes: {} }) });
	const named = names.change((before) => ({ ...before, hexes: { "1,1": { name: "Ashford" } } }));

	it("sends several flags' changes in one write, leaving out one with none", async () => {
		const noted = edit.change((before) => ({ ...before, hexes: { ...before.hexes, "1,1": { note: "A bridge" } } }));
		await expect(writeHexFlags(scene, [noted, named])).resolves.toBe(true);
		expect(scene.update).toHaveBeenCalledOnce();
		const [[update]] = scene.update.mock.calls;
		expect(update[path("hexes", "1,1")]).toEqual({ replaced: { note: "A bridge" } });
		expect(update[`flags.${SYSTEM_ID}.names.hexes.1,1`]).toEqual({ replaced: { name: "Ashford" } });

		scene.update.mockClear();
		await writeHexFlags(scene, [edit.change((before) => before), named]);
		expect(Object.keys(scene.update.mock.calls[0][0]).some((key) => key.includes(".notes."))).toBe(false);
	});

	it("writes nothing where none of them changes", async () => {
		await expect(writeHexFlags(scene, [edit.change((before) => before), names.change((before) => before)])).resolves.toBe(false);
		expect(scene.update).not.toHaveBeenCalled();
	});

	it("waits on a write to any of them, and reads each flag only then", async () => {
		let release;
		scene.update.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
		const first = edit(scene, (before) => ({ ...before, hexes: { ...before.hexes, "3,3": { note: "A well" } } }));
		const read = vi.fn((before) => ({ ...before, hexes: { ...before.hexes, "4,4": { note: "A mill" } } }));
		const both = writeHexFlags(scene, [named, edit.change(read)]);
		await vi.waitFor(() => expect(scene.update).toHaveBeenCalledTimes(1));
		expect(read).not.toHaveBeenCalled();
		release();
		await expect(first).resolves.toBe(true);
		await expect(both).resolves.toBe(true);
		expect(scene.update).toHaveBeenCalledTimes(2);
	});
});
