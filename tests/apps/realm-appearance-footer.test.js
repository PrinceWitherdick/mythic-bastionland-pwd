import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const template = read("templates/apps/realm-appearance.hbs");
const app = read("module/apps/RealmAppearance.js");
const chat = read("styles/chat.css");

describe("Realm Appearance's footer", () => {
	it("holds Apply, the window's one, under the page rather than at the foot of a column", () => {
		expect(template.match(/data-action="apply"/g)).toHaveLength(1);
		const [page, footer] = template.split('<footer class="bastionland-window-footer">');
		expect(footer).toContain('class="bastionland-window-finish" data-action="apply"');
		expect(page).not.toContain("<footer");
		// Both panes are closed before it, and it closes the frame with them.
		expect(page.trimEnd().endsWith("</aside>\n\t</div>")).toBe(true);
		expect(footer.trimEnd().endsWith("</footer>\n</div>")).toBe(true);
		expect(template).toContain('<div class="bastionland-realm-appearance-frame">\n\t<div class="bastionland-page bastionland-realm-appearance bastionland-realm-appearance--panes">');
	});

	it("scrolls the page over it, so it stays in sight", () => {
		expect(app).toContain('scrollable: [".bastionland-realm-appearance"]');
	});

	it("draws Apply as Ending a Session draws its own closing button, by the one class every window's takes", () => {
		for (const rule of [".bastionland-window-footer {", ".bastionland-window-finish {", ".bastionland-window-finish:not(:disabled):hover {", ".bastionland-window-finish:disabled {"]) {
			expect(chat).toContain(`\n${rule}`);
		}
		const session = read("templates/apps/session-end.hbs");
		expect(session).toContain('<footer class="bastionland-window-footer">');
		expect(session).toContain('class="bastionland-window-finish" data-action="finish"');
	});
});

describe("Realm Appearance's two panes", () => {
	const styles = read("styles/mythic-bastionland.css");
	const maker = read("templates/apps/own-skin-maker.hbs");

	it("are laid side by side only on a page that holds them, so the Homebrew Skin maker, sharing the page's class, stays one column", () => {
		// The maker has the page's class and frame, and no panes: a row written on the class alone shrank its Preview to two tiles wide.
		expect(maker).toContain('<div class="bastionland-page bastionland-realm-appearance">');
		expect(maker).not.toMatch(/bastionland-realm-appearance(__choices|--panes)/);
		expect(template).toContain('<div class="bastionland-page bastionland-realm-appearance bastionland-realm-appearance--panes">\n\t\t{{!-- Two panes: the choices on the left, the Preview in a column on the right. --}}\n\t\t<div class="bastionland-realm-appearance__choices">');
		const rows = [...styles.matchAll(/([^{}]*)\{[^{}]*flex-direction:\s*row[^{}]*\}/g)]
			.map(([, selector]) => selector.replace(/\/\*[\s\S]*?\*\//g, "").trim())
			.filter((selector) => /\.bastionland-realm-appearance(--\w+)?(?![\w-])/.test(selector));
		expect(rows).toEqual([".bastionland-page.bastionland-realm-appearance--panes"]);
	});
});

describe("the Homebrew Skin maker's footer", () => {
	const maker = read("templates/apps/own-skin-maker.hbs");
	const makerApp = read("module/apps/OwnSkinMaker.js");

	it("holds Save, the window's one, under the page, in the frame and the make of Realm Appearance's", () => {
		expect(maker.match(/data-action="save"/g)).toHaveLength(1);
		const [page, footer] = maker.split('<footer class="bastionland-window-footer">');
		expect(footer).toContain('class="bastionland-window-finish" data-action="save"');
		expect(page).not.toContain("<footer");
		expect(page.trimEnd().endsWith("</section>\n\t</div>")).toBe(true);
		expect(footer.trimEnd().endsWith("</footer>\n</div>")).toBe(true);
		expect(maker).toContain('<div class="bastionland-realm-appearance-frame">\n\t<div class="bastionland-page bastionland-realm-appearance">');
	});

	it("scrolls the page over it, so it stays in sight", () => {
		expect(makerApp).toContain('scrollable: [".bastionland-realm-appearance"]');
	});
});
