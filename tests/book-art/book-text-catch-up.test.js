import { afterEach, expect, it, vi } from "vitest";

/** The art index as the file keeps it, and as loadArtIndex gives it with an attack lent since. */
const printed = { myths: [{ roll: "1-03", cast: [{ name: "Wade", lines: [] }] }] };
const mended = { myths: [{ roll: "1-03", cast: [{ name: "Wade", lines: ["Beak (2d8)"], borrowed: ["Beak (2d8)"] }] }] };

vi.mock("../../module/book-art/art-index.js", () => ({
	ART_INDEX_HOOK: "artIndexChanged",
	artIndexWritten: vi.fn(async () => {}),
	loadArtIndex: vi.fn(async () => mended),
	loadJson: vi.fn(async () => printed)
}));
vi.mock("../../module/book-art/files.js", () => ({ uploadFile: vi.fn(async () => true) }));
vi.mock("../../module/book-art/pdf.js", () => ({ openPdfUrl: vi.fn(async () => ({ destroy: () => {} })), withPage: vi.fn(async () => []) }));
vi.mock("../../module/rulebook/store.js", () => ({ rulebookPath: () => "book.pdf" }));
vi.mock("../../module/rules/book-text.js", async (original) => ({ ...await original(), findBookText: () => ({ texts: { "a.key": "Words" }, missing: [] }), withBookText: () => ({}) }));

const { uploadFile } = await import("../../module/book-art/files.js");
const { catchUpBookText } = await import("../../module/book-art/book-text.js");

afterEach(() => {
	for (const key of ["foundry", "game", "Hooks", "ui"]) delete globalThis[key];
});

it("adds the rules text to the index as printed, without what its author has said since", async () => {
	const user = { can: () => true };
	globalThis.game = { user, users: { activeGM: user }, i18n: { translations: {}, localize: (key) => key, format: (key) => key } };
	globalThis.foundry = { utils: { getRoute: (path) => path, mergeObject: Object.assign, setProperty: () => {}, expandObject: (object) => object } };
	globalThis.Hooks = { callAll: () => {}, on: () => {} };
	globalThis.ui = { notifications: { info: vi.fn() } };
	await catchUpBookText();
	expect(uploadFile).toHaveBeenCalledOnce();
	expect(JSON.parse(await vi.mocked(uploadFile).mock.calls[0][1].text())).toEqual({ ...printed, bookText: { "a.key": "Words" } });
});
