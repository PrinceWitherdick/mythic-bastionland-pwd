import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const read = (path) => readFileSync(join(root, path), "utf8");

/** Each place a button deletes something kept, the function it runs, and the write that must come after the question. */
const DELETIONS = [
	["module/apps/LedgerWindow.js", "static async #onDeleteSelected(", "await deleteLedgerEntries("],
	["module/apps/SiteSheet.js", "static async #onRemovePicture(", "removeSitePicture(site"],
	["module/apps/SiteSheet.js", "static async #onClear(", "this.#write(clearSite)"],
	["module/apps/TravelsPlaces.js", "async function forgetJourneyLine(", "return forget(row.scene"],
	// Both a result and a table go through this one, as wilderness-tables.test.js checks.
	["module/apps/WildernessTables.js", "async #removeAsked(", "remove(all, found)"],
	["module/apps/hex-gm-part.js", "async function editGo(", "return editHexSparks("],
	["module/apps/hex-gm-part.js", "function wireDeletePerson(", "await forget()"],
	["module/apps/hex-gm-part.js", "async removePicture(", "removeHexPicture(scene"],
	["module/actions/grand-designs.js", "export async function strikeOffDesign(", "deletionUpdate(`system.designs"]
];

describe("deleting something kept", () => {
	it.each(DELETIONS)("asks first in %s, %s", (path, from, write) => {
		const source = read(path);
		const start = source.indexOf(from);
		expect(start).toBeGreaterThan(-1);
		const asked = source.slice(start).search(/await confirm(Delete|Dialog)\(/) + start;
		expect(asked).toBeGreaterThan(start);
		expect(source.indexOf(write, start)).toBeGreaterThan(asked);
		// Asked within that function, not in one further down the file.
		expect(source.slice(start, asked)).not.toMatch(/\n\t?\}\n/);
	});

	it("asks for one line of a Ledger as it does for many", () => {
		expect(read("module/apps/LedgerWindow.js")).toContain('ids.size > 1 ? t("ledger.deleteMany", { count: ids.size }) : t("ledger.deleteOne")');
	});
});
