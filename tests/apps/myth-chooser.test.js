import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fitCards } from "../../module/apps/ui.js";

const root = join(import.meta.dirname, "..", "..");
const read = (path) => readFileSync(join(root, path), "utf8");

const app = read("module/apps/MythChooser.js");
const chooserBase = read("module/apps/BastionlandChooser.js");
const template = read("templates/apps/myth-chooser.hbs");
const keepApp = read("module/apps/keep-realm.js");
const keepTemplate = read("templates/dialogs/keep-realm.hbs");
const realm = read("module/actions/realm.js");
const hooks = read("module/canvas/realm-hooks.js");
const styles = read("styles/mythic-bastionland.css");
const hexEdit = read("module/apps/hex-edit.js");
const hexEditTemplate = read("templates/apps/parts/hex-edit.hbs");
const toolkit = read("module/sheets/GmToolkitSheet.js");
const toolkitTemplate = read("templates/actor/gm-toolkit/myths.hbs");

describe("the window for a Realm's Myths", () => {
	it("shows the Realm's own beside the book's whole table", () => {
		expect(template).toContain('data-action="chooseMyth"');
		expect(template).toContain('data-action="showGroup"');
		expect(template).toContain('data-action="pick"');
		expect(app).toContain("...this._cardFields(roll, name),");
		expect(chooserBase).toContain("inGroup: d6 === this.group");
		expect(template).toContain("{{#unless inGroup}}hidden{{/unless}}");
	});

	it("searches the whole table by name or roll, without drawing the window again", () => {
		expect(template).toContain('<input type="search" name="search"');
		expect(template).toContain('data-search="{{searchText}}"');
		// Every d6 result's Myths are drawn, and the search only hides the ones it doesn't find.
		expect(app).toContain("cards: mythRolls().map((roll) => {");
		expect(chooserBase).toContain("card.dataset.search.includes(term)");
		expect(chooserBase).not.toMatch(/addEventListener\("input"[^}]*this\.render\(/);
		// Choosing a d6 result lets the search go, and draws nothing again.
		expect(chooserBase).toMatch(/static #onShowGroup\(_event, target\) \{\s*this\.group = groupOf\(target\.dataset\.d6\);\s*this\.search = "";[^}]*this\._applySearch\(\);\s*\}/);
		expect(template).toContain("bastionland-myth-chooser__none");
	});

	it("offers one Myth rolled again, all of them rolled again, and one chosen by hand", () => {
		for (const action of ["rollMyth", "rollAll", "useRoll"]) {
			expect(template, action).toContain(`data-action="${action}"`);
			expect(app, action).toContain(`${action}:`);
		}
	});

	it("changes only which Myth it is: the number and the hex stay as they were", () => {
		// Every change goes through the one place, which puts the Myth back in its own hex under its own number.
		expect(readFileSync(join(import.meta.dirname, "../../module/rules/realm-edits.js"), "utf8")).toContain('export const placeMyth = (realm, g, { number, hex, d6, d12, own }) => placeFeature(realm, g, hex, { kind: "myth", number, ...(own ? { own } : { d6, d12 }), omen: 0 });');
		expect(app).toContain("const hex = myth?.hex ?? remoteMythHex(freshRandom(), g, realm);");
		expect(app).toContain("return hex ? placeMyth(realm, g, { number, hex, ...roll }) : realm;");
		expect(app).toContain("rolled.reduce((next, myth) => placeMyth(next, g, myth), realm)");
	});

	it("never lets a Realm hold the same Myth twice", () => {
		// The roller only ever offers a Myth the Realm hasn't got...
		expect(app).toContain("rollFreeMyth(freshRandom(), myths)");
		// ...and one already in the Realm can be looked at, but not taken.
		expect(app).toContain("free: !held");
		expect(template).toContain("{{#unless picked.free}}disabled{{/unless}}");
	});

	it("rolls with the Realm's own dice, not the table's, since it's the Realm being made", () => {
		expect(app).toContain("freshRandom()");
		expect(app).not.toContain("new Roll(");
	});

	it("stays shut for a Referee playing alone once the Realm's secrets are kept, and is put away as a Realm drawn alone settles them", () => {
		const open = app.slice(app.indexOf("export function openMythChooser("));
		expect(open.indexOf("if (secretsKeptOn(scene)) {")).toBeGreaterThan(-1);
		expect(open.indexOf("if (secretsKeptOn(scene)) {")).toBeLessThan(open.indexOf("chooser ??= new MythChooser();"));
		expect(open).toContain('ui.notifications.info(t("solo.mythsKept"));');
		// One already open is put away as the secrets come to be kept (solo.js), not as it's drawn again.
		const prepare = app.slice(app.indexOf("async _prepareContext(options) {"));
		expect(prepare.slice(0, 400)).not.toContain("this.close()");
		expect(app).toContain("if (chooser?.rendered && (sceneId === null || chooser.sceneId === sceneId)) await chooser.close();");
	});

	it("is the GM's, and draws itself again as the Realm changes under it", () => {
		expect(app).toContain("if (!game.user.isGM || !scene) return null;");
		expect(hooks).toContain("refreshMythChooser(sceneId);");
	});

	it("lays the Realm's Myths out down one side and the table down the other", () => {
		expect(styles).toMatch(/\.bastionland-chooser__layout--myths \{[^}]*grid-template-columns:/);
		expect(template).toContain("bastionland-chooser__layout--myths");
	});
});

describe("settling the Myths while a rolled Realm is looked over", () => {
	it("is offered from Keep this Realm, beside rolling the whole Realm again", () => {
		expect(keepTemplate).toContain("data-keep-myths");
		expect(keepTemplate.indexOf("data-keep-again")).toBeLessThan(keepTemplate.indexOf("data-keep-myths"));
		expect(keepApp).toContain('element?.querySelector("[data-keep-myths]")');
	});

	it("is left out of a Realm set up without Myths", () => {
		expect(keepApp).toContain("myths: Boolean(myths) && realm.myths.length > 0");
		expect(keepApp).toContain("if (myths) myths.hidden = !realm.myths.length;");
	});

	it("opens on the Scene being made, and is put away once the Realm is kept", () => {
		const creating = realm.slice(realm.indexOf("export async function createRealmScene"), realm.indexOf("async function refreshThumbnail"));
		expect(creating).toContain("openMythChooser({ scene })");
		expect(creating).toContain("await closeMyths?.();");
	});
});

describe("settling the Myths of a Realm already made", () => {
	it("is offered in Edit this hex beside the Myth's own roll", () => {
		expect(hexEditTemplate).toContain('data-action="chooseMyth"');
		expect(hexEditTemplate.indexOf('data-action="rollMyth"')).toBeLessThan(hexEditTemplate.indexOf('data-action="chooseMyth"'));
		expect(read("module/apps/HexEditor.js")).toContain("chooseMyth: HexEditor.#at((scene, hex) => chooseHexMyth(scene, hex)),");
		// Opened from a hex, the window opens on the Myth lying in it.
		expect(hexEdit).toContain("openMythChooser({ scene, number: myth.number })");
	});

	it("is offered on the GM Toolkit's Myths page, where the Realm's Myths are read", () => {
		expect(toolkitTemplate).toContain('data-action="settleMyths"');
		expect(toolkit).toContain("settleMyths: GmToolkitSheet.#onSettleMyths");
		expect(toolkit).toContain("openMythChooser({ scene, number: myth?.number ?? null })");
		// Loaded when one is asked for, so the Toolkit doesn't carry a window it may never show.
		expect(toolkit).toContain('await import("../apps/MythChooser.js")');
	});

	it("turns the table to the page of the Myth it was opened on", () => {
		expect(app).toContain("if (myth) chooser.group = isOwnMyth(myth) ? OWN_GROUP : myth.d6;");
	});
});

describe("taking a Myth out of the Realm, and filling its number again", () => {
	it("offers each Myth of the Realm a way out, after asking", () => {
		expect(template).toContain('data-action="removeMyth" data-number="{{number}}"');
		expect(app).toContain("removeMyth: MythChooser.#onRemoveMyth,");
		expect(app).toMatch(/static async #onRemoveMyth\(_event, target\) \{[\s\S]*?const confirmed = await confirmDialog\(\{[\s\S]*?if \(!confirmed\) return;[\s\S]*?placeFeature\(realm, g, myth\.hex, null\)/);
	});

	it("lists every number the Realm was set up with, a Myth's or empty, and a die or a Myth chosen fills an empty one", () => {
		expect(app).toContain("myths: Array.from({ length: slots }, (_, index) => {");
		expect(app).toContain("if (!realm || !isDie(number, mythSlots(realm)) || !roll) return;");
		expect(app).toContain("return myth ? this.#line(myth) : this.#emptyLine(index + 1);");
		expect(template).toContain("{{#if empty}} is-empty{{/if}}");
		expect(template).toContain("bastionland.mythChooser.rollInto");
		// An empty number has nothing to take out.
		const emptyRow = template.slice(template.indexOf("{{#if empty}}\n"), template.indexOf("{{else}}", template.indexOf("{{#if empty}}\n")));
		expect(emptyRow).not.toContain("removeMyth");
	});

	it("can be opened from the Toolkit with no Myth left in the Realm, unless it was made with none", () => {
		expect(toolkit).toContain("choose: mythSlots(data.realm) > 0 && !secretsKeptOn(this.scene),");
	});
});

describe("the Referee's own Myths in the window", () => {
	it("are a group of their own after the d6 results, with a card to write another", () => {
		expect(template).toContain("{{#with ownGroup}}");
		expect(template).toContain('data-action="writeMyth"');
		expect(template).toContain('data-action="pickOwn" data-own="{{own}}"');
		expect(app).toContain("writeMyth: () => newOwnMyth(),");
		expect(chooserBase).toContain('export const OWN_GROUP = "own";');
		expect(app).toContain('import { BastionlandChooser, OWN_GROUP } from "./BastionlandChooser.js";');
		// The group isn't a d6 result, so cards and buttons are matched by their text.
		expect(chooserBase).toContain("card.dataset.d6 === String(this.group)");
		expect(chooserBase).toContain("group.dataset.d6 === String(this.group)");
	});

	it("are given to the Realm by Use, as a Myth of the table is, and never twice", () => {
		expect(app).toContain("if (this.own) return this.#setMyth(this.number, { own: this.own });");
		expect(app).toContain("const held = pickedOwn ? mythWithOwn(myths, pickedOwn.id) : picked ? mythWithRoll(myths, picked) : null;");
		// Picking one lets go of a roll picked, and the other way about.
		expect(app).toMatch(/static #onPickOwn\(_event, target\) \{\s*this\.own = target\.dataset\.own;\s*this\.roll = null;/);
		expect(app).toMatch(/_pickRoll\(roll\) \{\s*this\.own = null;\s*super\._pickRoll\(roll\);/);
	});

	it("open to be changed from the footer, which keeps its size either way", () => {
		expect(template).toContain('data-action="editOwnMyth" {{#unless picked.own}}disabled{{/unless}}');
		expect(app).toContain("editOwnMyth: MythChooser.#onEditOwnMyth");
	});

	it("draw the window again when one is written, renamed or deleted", () => {
		expect(hooks).toContain("if (!isOwnMythEntry(entry)) return;");
		expect(hooks).toContain('for (const name of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"]) Hooks.on(name, onOwnMyth);');
	});

	it("are drawn the size of the book's Myths, however few there are", () => {
		expect(app).toContain("const count = own ? Math.max(cards.length, D6_RESULT_MYTHS) : cards.length;");
		expect(app).toContain("const D6_RESULT_MYTHS = 12;");
	});

	it("are shown in the Realm's list without a roll or page", () => {
		expect(app).toContain('reference: isOwnMyth(myth) ? t("mythChooser.ownReference") : t("mythChooser.reference", { roll, page }),');
	});
});

describe("the Myths table filling the window", () => {
	// Twelve Myths, 8px apart, pictured anywhere from 5:2 to 3:2, 12px narrower than their card and 55px shorter.
	const space = { count: 12, gap: 8, widest: 2.5, tallest: 1.5, inset: 12, extra: 55, min: 144, max: 384 };
	const used = ({ columns, size, art }) => {
		const rows = Math.ceil(12 / columns);
		return { width: columns * size + (columns - 1) * 8, height: rows * (art + 55) + (rows - 1) * 8 };
	};

	it("draws the pictures larger as the window grows, in as many columns as that takes", () => {
		const small = fitCards({ ...space, width: 740, height: 520 });
		const large = fitCards({ ...space, width: 1200, height: 900 });
		expect(small).not.toBeNull();
		expect(large.size).toBeGreaterThan(small.size);
		expect(large.art).toBeGreaterThan(small.art);
	});

	it("keeps every card in sight, and every picture between its widest and tallest shapes", () => {
		for (const [width, height] of [[740, 520], [729, 670], [1200, 900], [600, 1400], [1600, 500]]) {
			const fit = fitCards({ ...space, width, height });
			const drawn = used(fit);
			expect(drawn.width, `${width}x${height}`).toBeLessThanOrEqual(width);
			expect(drawn.height, `${width}x${height}`).toBeLessThanOrEqual(height);
			const shape = (fit.size - 12) / fit.art;
			expect(shape, `${width}x${height}`).toBeGreaterThanOrEqual(1.5);
			expect(shape, `${width}x${height}`).toBeLessThanOrEqual(2.5 + 0.05);
		}
	});

	it("takes the height where a 2:1 picture would leave a third of it: the window the GM saw", () => {
		// 729 by 670: at 2:1 only four columns fit, three rows, leaving 250px below them.
		const fit = fitCards({ ...space, width: 729, height: 670 });
		expect(fit.columns).toBe(3);
		expect(670 - used(fit).height).toBeLessThan(40);
	});

	it("keeps the footer one height, so picking a Myth doesn't set the table moving", () => {
		const footer = template.slice(template.indexOf("bastionland-myth-chooser__footer"));
		// The button and the note's line are drawn whether or not a Myth is picked, the button unseen until one is.
		expect(footer.indexOf('data-action="useRoll"')).toBeGreaterThan(footer.indexOf("{{/with}}"));
		expect(footer).toContain("{{#unless offer}} is-held{{/unless}}");
		expect(footer).toContain("{{else}}&nbsp;{{/if}}</p>");
		expect(styles).toMatch(/\.bastionland-myth-chooser__footer \.bastionland-button\.is-held \{\s*visibility: hidden;/);
	});

	it("reflows rather than keeping a set number of columns: a tall window takes fewer", () => {
		expect(fitCards({ ...space, width: 800, height: 1600 }).columns).toBeLessThan(fitCards({ ...space, width: 1600, height: 500 }).columns);
	});

	it("sizes in whole pixels, no card wider than the largest", () => {
		const fit = fitCards({ ...space, count: 1, width: 1000, height: 1000 });
		expect(fit).toEqual({ columns: 1, size: 384, art: 248 });
		const odd = fitCards({ ...space, width: 999, height: 777 });
		expect(Number.isInteger(odd.size) && Number.isInteger(odd.art)).toBe(true);
	});

	it("leaves the table to scroll when even the smallest cards won't all fit", () => {
		expect(fitCards({ ...space, width: 400, height: 200 })).toBeNull();
	});

	it("is fitted again as the window is resized and as a search finds more or fewer", () => {
		expect(app).toContain("new ResizeObserver(() => this.#fitTable())");
		expect(app).toContain("this.#resizing?.disconnect();");
		expect(app.slice(app.indexOf("_applySearch() {"))).toContain("this.#fitTable();");
		expect(styles).toContain("grid-template-columns: repeat(var(--myth-columns), var(--myth-card));");
		expect(styles).toContain("height: var(--myth-art);");
	});

	it("grows the Realm's own rows with their column, and lines up their numbers", () => {
		expect(styles).toMatch(/\.bastionland-myth-chooser__realm \{[^}]*container-type: inline-size;/);
		expect(styles).toMatch(/\.bastionland-myth-chooser__thumb \{[^}]*width: clamp\(/);
		expect(styles).toMatch(/\.bastionland-myth-chooser__pick \{[^}]*justify-content: flex-start;/);
	});
});

describe("putting the Realm's Myths in another order", () => {
	it("trades two Myths' numbers when one row is dragged onto another, or moved with Alt and an arrow key", () => {
		expect(template).toContain('data-number="{{number}}"{{#if key}} data-key="{{key}}"{{/if}}>');
		expect(template).toContain('aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"');
		expect(app).toContain("wireRowDrag(list, {");
		// A number with no Myth takes one, but has none to move, and a row's dice are pressed, never dragged.
		expect(app).toContain('movable: (row) => !row.classList.contains("is-empty"),');
		expect(app).toContain('fixed: ".bastionland-myth-chooser__die",');
		expect(app).toContain("const MOVE_KEYS = Object.freeze({ ArrowUp: -1, ArrowDown: 1 });");
		// The Myth is found by its key as it moves, since its row may still show the number it had before the last move.
		expect(app).toContain("await moveMythNumber(scene, (realm) => realm.myths.find((myth) => mythKey(myth) === key)?.number, to)");
		expect(app).toContain("this.#moveMyth(row.dataset.key, (number) => number + step);");
		expect(app).toContain("if (event.repeat && this.#moving) return;");
	});

	it("keeps the Myth on show, and the one with the focus, as they change numbers", () => {
		expect(app).toContain("this.number = swappedNumber(this.number, moved.from, moved.to);");
		expect(app).toContain("key: myth.number === undefined ? null : mythKey(myth),");
		expect(app).toContain("async _preRender(context, options) {");
	});

	it("shows the row carried and the row it would trade with", () => {
		for (const rule of [".bastionland-myth-chooser__myth.is-dragging {", ".bastionland-myth-chooser__myth.is-drop-target,", ".bastionland-myth-chooser__list.is-sorting {"]) expect(styles, rule).toContain(rule);
		expect(styles).toMatch(/\.bastionland-myth-chooser__myth\.is-dragging \{[^}]*pointer-events: none;/);
	});

	it("gives a Myth of the table dragged onto a row that number, as Make it Myth N does", () => {
		expect(app).toContain("wireDragOnto(grid, {");
		expect(app).toContain('items: ".bastionland-chooser__card[data-roll], .bastionland-chooser__card[data-own]",');
		// One the Realm already has is moved on the left, never taken twice.
		expect(app).toContain('movable: (card) => !card.classList.contains("is-taken"),');
		expect(app).toContain("await MythChooser.#onUseRoll.call(this);");
		expect(app).toContain("onStart: () => removeArtPreview(root),");
		// Dropped on a number that has a Myth, it replaces it only once the Referee says so.
		const drop = app.slice(app.indexOf("async #dropMyth(card, number) {"));
		expect(drop.indexOf('title: t("mythChooser.replaceTitle"),')).toBeGreaterThan(-1);
		expect(drop.indexOf("if (!confirmed) return;")).toBeLessThan(drop.indexOf("await MythChooser.#onUseRoll.call(this);"));
		expect(styles).toMatch(/\.bastionland-page\.bastionland-drag-ghost \{[^}]*pointer-events: none;/);
	});

	it("shuffles them all from a button beside Roll them all again, keeping the Myth on show", () => {
		const all = template.slice(template.indexOf('<div class="bastionland-myth-chooser__all">'));
		expect(all.indexOf('data-action="rollAll"')).toBeLessThan(all.indexOf('data-action="shuffleMyths"'));
		expect(template).toContain("{{#if canShuffle}}");
		expect(app).toContain("shuffleMyths: MythChooser.#onShuffleMyths,");
		expect(app).toContain("this.number = numberAfter(this.number, trades);");
	});

	it("lets Edit this hex give a Myth any of the Realm's numbers, the same way", () => {
		expect(hexEdit).toContain("numbers: Array.from({ length: mythSlots(realm) }, (_, index) => index + 1)");
		expect(hexEdit).toContain('if (field === "number") return moveMythNumber(scene, (realm) => featureAt(realm, hex).myth?.number, whole(value)).then(Boolean);');
		expect(hexEdit).not.toMatch(/case "number":/);
	});
});
