import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(join(import.meta.dirname, "../..", path), "utf8").replace(/\r/g, "");
const sheet = read("module/sheets/KnightSheet.js");
const { bastionland } = JSON.parse(read("languages/en.json"));

/** @returns {string} The body of one of the sheet's methods. */
const method = (opening) => {
	const start = sheet.indexOf(`\t${opening}`);
	expect(start, opening).toBeGreaterThan(-1);
	return sheet.slice(start, sheet.indexOf("\n\t}\n", start));
};

describe("Page on a Knight's sheet", () => {
	it("hangs in the title bar for anyone who sees the sheet, once the Knight's page is found", () => {
		expect(method("_headerButtons() {")).toMatch(/\n\t\tif \(this\.#bookPage\) buttons\.push\(\{\n\t\t\taction: "openBookPage"/);
		expect(sheet).toMatch(/openBookPage: KnightSheet\.#onOpenBookPage/);
		expect(bastionland.sheet.bookPage).toBe("Page");
		expect(bastionland.sheet.bookPageHint).toBeTruthy();
	});

	it("is looked for after a draw without holding it up, and only when who they are has changed", () => {
		expect(method("async _onRender(context, options) {")).toMatch(/\n\t\tthis\.#findBookPage\(\);/);
		expect(method("async #findBookPage() {")).toMatch(/if \(key === this\.#bookPageOf\) return;[\s\S]*await knightPageOf\([\s\S]*if \(key !== this\.#bookPageOf\) return;/);
	});

	it("comes to a sheet left open while the book is imported", () => {
		expect(sheet).toMatch(/_watchHooks\(\[ART_INDEX_HOOK\], \(\) => \{\s*this\.#bookPageOf = null;\s*this\.#findBookPage\(\);/);
	});
});
