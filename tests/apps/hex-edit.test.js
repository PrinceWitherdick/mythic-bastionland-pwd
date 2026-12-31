import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const read = (path) => readFileSync(join(root, path), "utf8");

const template = read("templates/apps/parts/hex-edit.hbs");
const gm = read("templates/apps/parts/hex-gm.hbs");
const gmPart = read("module/apps/hex-gm-part.js");
const places = read("module/apps/TravelsPlaces.js");
const app = read("module/apps/hex-edit.js");
const editor = read("module/apps/HexEditor.js");
const detail = read("templates/apps/parts/travels-hex-detail.hbs");
const layer = read("module/canvas/RealmLayer.js");
const toolkit = read("module/sheets/GmToolkitSheet.js");
const hooks = read("module/canvas/realm-hooks.js");
const styles = read("styles/mythic-bastionland.css");
const boot = read("mythic-bastionland.js");

describe("Edit this hex, opened from the pen beside a hex in Places", () => {
	it("is what Inspect and Show on the map open, with no window of its own beside Places", () => {
		expect(existsSync(join(root, "module/apps/HexLore.js"))).toBe(false);
		expect(existsSync(join(root, "templates/apps/hex-lore.hbs"))).toBe(false);
		expect(layer).toMatch(/if \(this\.tool === "inspect"\) \{[\s\S]*?const places = openHex\(\{ scene, hex \}\);/);
		// While the Realm is drawn, Inspect opens the editor too, beside Places, as the Myth step says.
		expect(layer).toContain("if (isDrawingRealm(scene)) openHexEditor({ scene, hex, beside: places });");
		expect(toolkit).toContain("if (await viewAndShowHex(scene, hex)) openHex({ scene, hex });");
		expect(toolkit).not.toContain("openRealmPanel");
		// Old macros that opened the window open the hex in Places.
		expect(boot).toContain("openHexLore: openHex,");
	});

	it("is a window of its own, no longer a fold of the Lay of the Land", () => {
		expect(boot).not.toContain('"bastionland.hex-edit"');
		expect(gm).not.toContain("bastionland.hex-edit");
		expect(gmPart).not.toContain("hexEditContext");
		expect(template).not.toContain("<details");
		expect(editor).toContain('body: { template: templatePath("apps/parts/hex-edit.hbs") }');
		expect(editor).toMatch(/export async function openHexEditor\(\{ scene, hex, beside \}\) \{\s*if \(!game\.user\?\.isGM/);
		expect(editor).toContain("if (opening && beside) placeBeside(editor, await beside);");
		// Only a GM's Places builds the pen, as only a GM's builds the Lay of the Land.
		expect(gmPart).toMatch(/export function hexGmContext\([^)]*\) \{\s*if \(!game\.user\?\.isGM\) return null;/);
	});

	it("is opened by Edit hex in the title bar of Places, left of the Journal", () => {
		// A worded button, always showing: a Referee placing Myths missed a hover pen. It hangs in the
		// title bar rather than in the hex's terrain row, for any hex with the Lay of the Land, known or not.
		expect(detail).not.toContain('data-action="editHex"');
		expect(detail).not.toContain("bastionland-reveal");
		expect(gmPart).toMatch(/const part = element\?\.querySelector\("\.bastionland-travels-hex__gm"\);\s*if \(!part\) return \[\];/);
		expect(gmPart).toMatch(/\{ action: "editHex", icon: "fa-solid fa-pen-to-square", label: t\("hexLore\.editShort"\), tooltip: t\("hexLore\.editHint"\) \},[\s\S]*?\.\.\.\(part\.hasAttribute\("data-journal"\) \? \[\{ action: "hexJournal"/);
		expect(gmPart).toContain("editHex: ({ scene, hex }) => openHexEditor({ scene, hex }),");
		expect(places).toContain("hexGm = hexGmState();");
	});

	it("has an action for every button it draws", () => {
		const drawn = new Set([...template.matchAll(/data-action="([^"]+)"/g)].map(([, action]) => action));
		// Its own, or those it shares with the Lay of the Land.
		const shared = app.slice(app.indexOf("export const HEX_FEATURE_ACTIONS"));
		expect(editor).toContain("...Object.fromEntries(Object.entries(HEX_FEATURE_ACTIONS).map(");
		expect(gmPart).toContain("...HEX_FEATURE_ACTIONS,");
		for (const action of drawn) expect(`${editor}\n${shared}`, action).toMatch(new RegExp(`\\b${action}: (HexEditor\\.#at\\(|\\(\\{ scene, hex \\})`));
	});

	it("names its fields so they never clash with the note or the Landmark's name", () => {
		expect(template).toContain('name="holdingName"');
		expect(template).not.toMatch(/name="name"/);
		// The Landmark's name stays in the Lay of the Land's own box, with its die.
		expect(gm).toContain('name="landmarkName"');
		expect(app).toContain('case "holdingName":');
		expect(app).toContain("if (!HEX_EDIT_FIELDS.includes(name) || !game.user.isGM) return;");
		expect(editor).toContain("const written = await writeHexEditField(scene, this.hex, field);");
	});

	it("names the barred edges on one line, and leaves the laying to the brush", () => {
		expect(template).toMatch(/<p class="bastionland-hex-edit__barriers">/);
		expect(app).toContain("barriersAround(known, g, hex, { showHidden: true })");
	});

	it("rolls a Myth the Realm hasn't got, and leaves the fields beside the die to set one by hand", () => {
		expect(app).toContain("const roll = rollFreeMyth(freshRandom(), getRealm(scene)?.realm?.myths);");
		expect(template).toContain('<input id="{{@root.partId}}-d6" type="number" name="d6"');
	});

	it("moves a Myth here from another hex once all six stand, asking which on a radio list", () => {
		expect(app).toMatch(/if \(kind !== "myth" \|\| !realm \|\| featureAt\(realm, hex\)\.myth \|\| unusedMythNumbers\(realm\)\.length\) return writeHexField\(scene, hex, "kind", kind\);/);
		expect(app).toContain('return editRealmByHand(scene, (realm, g) => placeFeature(realm, g, hex, { kind: "myth", number }));');
		const dialog = read("templates/dialogs/move-myth.hbs");
		// The book's radio list, with no blank one to choose.
		expect(dialog).toContain('{{> "bastionland.pick-list" name="myth" choices=myths legend=');
		expect(dialog).not.toContain("blankLabel");
		// Shut unchosen, the select goes back to what stands in the hex.
		expect(editor).toContain('if (field.name === "kind" && !written) field.value = field.querySelector("option[selected]")?.value ?? "none";');
	});

	it("keeps Undo and Redo last in the window, and current as the Realm's history moves", () => {
		const history = template.indexOf("bastionland-hex-edit__history");
		expect(history).toBeGreaterThan(template.indexOf("bastionland-hex-edit__barriers"));
		expect(hooks).toMatch(/Hooks\.on\(REALM_HISTORY_HOOK, \(sceneId\) => \{[^}]*refreshHexEditor\(sceneId\);/);
		expect(styles).toMatch(/\.bastionland-hex-edit__history \{/);
	});

	it("is drawn again as the Realm changes, and Places while it is drawn by hand", () => {
		// Whatever changed, the Realm or only what's kept for its hexes.
		expect(hooks).toMatch(/refreshSeerChooser\(sceneId\);\s*\}\s*refreshHexEditor\(sceneId\);/);
		expect(hooks).toMatch(/if \(isDrawingRealm\(game\.scenes\.get\(sceneId\)\)\) refreshPlaces\(sceneId\);\s*else Hooks\.callAll\(TRAVELS_CHANGED_HOOK, sceneId\);/);
	});
});

describe("Forgetting what's kept in a hex, from the Journey page and the visits line", () => {
	const forget = read("module/apps/hex-forget.js");
	const list = read("templates/apps/parts/travels-list.hbs");

	it("has no fold of its own in the Lay of the Land, nor a window", () => {
		expect(existsSync(join(root, "module/apps/HexVisits.js"))).toBe(false);
		expect(existsSync(join(root, "templates/apps/hex-visits.hbs"))).toBe(false);
		expect(gm).not.toContain("data-hex-forget");
		expect(gm).not.toContain("forgetVisit");
		expect(gmPart).toContain("forget: hexForgetContext(scene, hex, { lore: record, visits })");
		expect(gmPart).not.toContain("state.forget");
		expect(places).not.toContain("hexGm.forget");
		expect(styles).not.toContain("bastionland-hex-forget");
	});

	it("forgets what's ticked, kind by kind, from one button on the visits line and a dialog", () => {
		expect(detail).toContain('data-action="forgetHex"');
		expect(detail).not.toMatch(/data-action="forget(Visits|All)"/);
		expect(forget).toMatch(/\bforgetHex\(/);
		expect(forget).toContain('template: "hex-forget"');
		expect(forget).not.toMatch(/confirmD(ialog|elete)/);
		expect(forget).toContain('HEX_FORGET_PARTS = Object.freeze(["visits", "sparks", "mood", "note", "secret", "pictures", "told", "met", "party"])');
		const dialog = read("templates/dialogs/hex-forget.hbs");
		expect(dialog).toContain('<input type="checkbox" name="{{key}}" data-forget-part {{checked checked}}>');
		expect(dialog).toMatch(/\{\{#if many\}\}\s*<label class="bastionland-check">\s*<input type="checkbox" data-forget-all>/);
		// Every inputDialog links its own Everything Here box.
		expect(read("module/apps/ui.js")).toMatch(/render: \(event, dialog\) => \{\s*linkEverything\(dialog\.element\);/);
		expect(forget).not.toMatch(/\bforgetVisit\b/);
		expect(detail).toMatch(/\{\{#with gm\.forget\}\}\s*<span class="bastionland-travels-hex__forget">/);
		expect(gmPart).toContain("...HEX_FORGET_ACTIONS");
	});

	it("forgets one line of the journey by its ×, for a GM in Places alone", () => {
		expect(list).toMatch(/\{\{#with forget\}\}\s*<button type="button" class="bastionland-icon bastionland-travels-journey__forget bastionland-reveal" data-action="forgetJourney"/);
		expect(places).toContain("forgetJourney: forgetJourneyLine,");
		expect(places).toMatch(/async function forgetJourneyLine\(_event, target\) \{\s*if \(!game\.user\.isGM\) return;/);
		// It asks before anything goes.
		expect(places).toMatch(/const sure = await confirmDelete\([\s\S]*?if \(sure\) return forget\(row\.scene, row\.hex, ref\);/);
		for (const kind of ["arrived", "told", "met", "noted"]) expect(places).toMatch(new RegExp(`\\b${kind}[(:]`));
		expect(read("module/actions/travels.js")).toContain("journeyContext(journeyLog(sources, viewOf), Boolean(gmPart), people)");
	});
});
