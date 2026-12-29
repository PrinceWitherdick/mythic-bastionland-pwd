import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HeaderMenuMixin } from "../../module/sheets/header-menu.js";

const root = join(import.meta.dirname, "..", "..");
const read = (path) => readFileSync(join(root, path), "utf8");

/** A sheet as far as the mixin reads one, whose frame holds Foundry's passport button. */
function sheet(id = "a1") {
	const passport = { remove: vi.fn() };
	const Base = class {
		document = { id };
		hasFrame = true;
		_updateFrame = vi.fn();
		async _renderFrame() {
			return { querySelector: (selector) => (id && selector === ".window-header > [data-action=copyUuid]" ? passport : null) };
		}
		_getHeaderControls() {
			return [{ action: "configureSheet" }];
		}
		async _onRender() {}
	};
	return { app: new (HeaderMenuMixin(Base))(), passport };
}

afterEach(() => {
	delete globalThis.game;
});

describe("Copy Document UUID", () => {
	it.each([[13, "SHEETS.CopyUuid"], [14, "APPLICATION.ACTIONS.CopyUuid"]])("goes from the title bar to the end of the menu on v%i", async (generation, label) => {
		globalThis.game = { release: { generation } };
		const { app, passport } = sheet();
		await app._renderFrame({});
		expect(passport.remove).toHaveBeenCalledOnce();
		const controls = app._getHeaderControls();
		expect(controls.map(({ action }) => action)).toEqual(["configureSheet", "copyUuid"]);
		expect(controls.at(-1).label).toBe(label);
	});

	it("isn't offered for something not saved yet", async () => {
		const { app } = sheet(null);
		await app._renderFrame({});
		expect(app._getHeaderControls().map(({ action }) => action)).toEqual(["configureSheet"]);
	});

	it("is moved on every sheet the system has", () => {
		for (const path of ["sheets/BastionlandActorSheet", "sheets/BastionlandItemSheet", "sheets/DomainSheet", "sheets/GmToolkitSheet", "apps/OwnEntrySheet", "apps/SiteSheet"]) {
			expect(read(`module/${path}.js`), path).toMatch(/extends .*HeaderMenuMixin\(\w+SheetV2\)/);
		}
	});
});

describe("the menu", () => {
	it("is written again at each render on v13, which doesn't ask as it opens", async () => {
		globalThis.game = { release: { generation: 13 } };
		const old = sheet().app;
		await old._onRender({}, {});
		expect(old._updateFrame).toHaveBeenCalledWith({ window: {} });
		// Foundry has only just written it at the first.
		const fresh = sheet().app;
		await fresh._onRender({}, { isFirstRender: true });
		expect(fresh._updateFrame).not.toHaveBeenCalled();
		globalThis.game = { release: { generation: 14 } };
		const { app } = sheet();
		await app._onRender({}, {});
		expect(app._updateFrame).not.toHaveBeenCalled();
	});

	it("holds New Knight on a Knight's sheet, in place of a title bar button", () => {
		const knight = read("module/sheets/KnightSheet.js");
		const [, bar, menu] = /\n\t_headerButtons\(\) \{([\s\S]*?)\n\t\}\n[\s\S]*?\n\t_getHeaderControls\(\) \{([\s\S]*?)\n\t\}\n/.exec(knight.replaceAll("\r\n", "\n"));
		expect(bar).not.toContain('"chooseKnight"');
		expect(menu).toContain('controls.unshift({ action: "chooseKnight"');
		expect(menu).toContain("this.isEditable && !actor.system.isSquire && !isUnchosen(actor) && !isChoosingKnight(actor)");
	});

	it("follows a title bar with NPC Knight, then the Ledger", () => {
		const knight = read("module/sheets/KnightSheet.js");
		const bar = knight.slice(knight.indexOf("\t_headerButtons() {"), knight.indexOf("\t_getHeaderControls() {"));
		const places = ['action: "toggleNpcKnight"', "buttons.push(ledger)"].map((part) => bar.indexOf(part));
		expect(places[0]).toBeGreaterThan(-1);
		expect(places).toEqual([...places].sort((a, b) => a - b));
	});

	// The user's call (2026-12-24): the Domain is opened and founded from the page's Domain Posts.
	it("keeps the Domain out of the title bar", () => {
		const knight = read("module/sheets/KnightSheet.js");
		const bar = knight.slice(knight.indexOf("\t_headerButtons() {"), knight.indexOf("\t_getHeaderControls() {"));
		expect(bar).not.toMatch(/openDomain|foundDomain|knightDomain/);
		expect(knight).toContain("canFound: this.isEditable && !knightDomain(this.actor)");
		expect(knight).not.toContain("registerDomainButtonHooks");
	});
});
