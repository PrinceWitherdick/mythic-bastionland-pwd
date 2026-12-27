import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const read = (path) => readFileSync(join(root, path), "utf8");

const app = read("module/apps/KnightChooser.js");
const template = read("templates/apps/knight-chooser.hbs");
const realm = read("module/actions/realm.js");
const newKnight = read("module/actions/new-knight.js");
const styles = read("styles/mythic-bastionland.css");
const lang = JSON.parse(read("languages/en.json"));

describe("the Start a new Knight's chooser opens on", () => {
	it("is remembered on the Realm, whether or not the Company is put on the map, and drawn by hand too (p6)", () => {
		expect(realm).toContain("...(begins ? startFlags(begins, drawing) : {}),");
		expect(realm).toContain("[`flags.${SYSTEM_ID}.${COMPANY_START_FLAG}`]: start,");
		expect(realm).toContain("const start = !draw && COMPANY_STARTS.includes(data.start) ? data.start : firstStart;");
		expect(realm).toContain("if (begins && !drawing) await announceStart(scene, begins);");
		// Drawn by hand, the Company's page sets it, and Finish announces it.
		expect(realm).toContain("await scene.update(startFlags(start, isDrawingRealm(scene)));");
		expect(realm).toContain("...(drawing ? { [`flags.${SYSTEM_ID}.${START_DUE_FLAG}`]: start } : {})");
		expect(read("module/apps/RealmDrawing.js")).toContain("(start) => setRealmStart(canvas.scene, start)");
		expect(read("templates/apps/realm-drawing.hbs")).toContain('name="companyStart"');
	});

	it("is the Start the Realms remember, or the book's \"if unsure\" where none does", () => {
		expect(app).toContain("this.#start = isNpcKnight(this.actor) ? NPC_KNIGHT_START : replacement ? DEFAULT_START : companyStartKey();");
		expect(app).toContain(".filter((scene) => scene.getFlag(SYSTEM_ID, COMPANY_START_FLAG))");
		expect(app).toContain("viewed: scene.id === viewed, active: scene.active");
		expect(app).toContain("return realmStart(realms) ?? DEFAULT_START;");
	});
});

describe("the Glory a Knight made in place of one who fell may start with (p195)", () => {
	it("comes from the fallen Knight's card through to the chooser", () => {
		expect(newKnight).toContain("openKnightChooser(created, { fresh: true, companyGlory, replacement });");
		expect(app).toContain("new KnightChooser({ actor, fresh, knighting, companyGlory, replacement })");
	});

	it("is offered against the Start chosen, and never to a Squire just Knighted", () => {
		expect(app).toContain("return this.#knighting ? null : replacementGlory(this.#companyGlory, startFor(this.#start).glory);");
	});

	it("shows a Glory box under the Starts only where it's offered", () => {
		expect(template).toMatch(/\{\{#if glory\}\}[\s\S]*name="glory" value="\{\{glory\.value\}\}"[\s\S]*\{\{glory\.hint\}\}[\s\S]*\{\{\/if\}\}\s*<\/section>/);
		expect(styles).toContain(".bastionland-chooser__glory {");
		expect(lang.bastionland.chooser.glory.hint).toContain("{glory}");
		expect(lang.bastionland.chooser.glory.hint).toContain("(p195)");
	});

	it("keeps what's typed, and goes back to what's suggested when it's cleared", () => {
		expect(app).toContain('if ("glory" in formData.object) {');
		expect(app).toContain("this.#glory = Number.isFinite(glory) ? Math.max(0, Math.trunc(glory)) : null;");
	});

	it("is given to the Knight in place of the Start's Glory", () => {
		expect(app).toContain('if (offer) update["system.glory"] = this.#glory ?? offer.suggested;');
		// Set before the Knight is made or filled in, which both take the one update.
		expect(app.indexOf('update["system.glory"]')).toBeLessThan(app.indexOf("createKnightWithCompanions({ name, update, items })"));
	});
});

describe("10 is average (p177)", () => {
	it("is said under the Virtues", () => {
		expect(template).toMatch(/chooser\.scoresHint"\}\}<\/p>\s*<p class="bastionland-hint">\{\{localize "bastionland\.chooser\.averageHint"\}\}<\/p>/);
		expect(lang.bastionland.chooser.averageHint).toMatch(/10 is an average Virtue \(p177\)/);
	});
});

describe("a blank Knight the Referee said is one Knight", () => {
	it("is read from their sheet on every draw, and only while they're still to be chosen", () => {
		expect(app).toMatch(/async _prepareContext\(options\) \{[\s\S]*?this\.#listed = \{ book: entries, own \};[\s\S]*?const \{ entry: preset, unseen \} = this\.#preset\(\);/);
		expect(app).toContain('const type = this.actor && !this.#knighting ? presetTypeOf(this.actor) : "";');
		expect(app).toContain("const entry = presetEntry(type, this.#allEntries());");
		// The window is drawn again when a Knight's Knight changes, theirs too.
		expect(app).toContain('if ("knightType" in system || "slain" in system || "isSquire" in system || "name" in changes) redraw();');
	});

	it("shows that Knight, with the Knights to pick from folded away", () => {
		expect(app).toMatch(/if \(preset\) \{\s*this\.roll = preset\.roll;\s*this\.group = preset\.d6;/);
		expect(app).toContain("if (preset || unseen) {");
		expect(app).toMatch(/if \(this\.#browsing\) \{\s*this\.#browsing = false;\s*if \(this\.rendered\) this\.#slide\(-this\.#widened\);/);
		// Folded before the page is told whether they're open.
		expect(app.indexOf("this.#browsing = false;")).toBeLessThan(app.indexOf("browsing: this.#browsing,"));
	});

	it("says the Referee chose them where the dice and Choose your own would be", () => {
		const knight = template.slice(template.indexOf('{{localize "bastionland.chooser.knight"}}{{/if}}</h2>'), template.indexOf('<section class="bastionland-chooser__browse"'));
		expect(knight).toMatch(/\{\{#if preset\}\}[\s\S]*<p class="bastionland-hint">\{\{preset\}\}<\/p>\s*\{\{else\}\}[\s\S]*data-action="rollKnight"[\s\S]*data-action="browse"[\s\S]*chooser\.knightHint"\}\}<\/p>\s*\{\{\/if\}\}/);
		expect(app).toContain('preset: unseen ? t("chooser.presetUnseen") : preset && t(game.user.isGM ? "chooser.presetHintGM" : "chooser.presetHint"),');
		expect(lang.bastionland.chooser.presetHint).toBe("The Referee chose this Knight for you.");
	});

	// The dice and Choose your own aren't drawn at all, as above.
	it("lets nobody pick another", () => {
		expect(app).toMatch(/_canPick\(roll\) \{\s*\/\/ The Referee said which Knight they are\.\s*const \{ entry: preset, unseen \} = this\.#preset\(\);\s*if \(preset \|\| unseen\) return false;/);
	});

	it("offers a player nobody else where they can't be shown the Knight the Referee set, and says whom to ask", () => {
		expect(app).toContain("return { entry, unseen: Boolean(type) && !entry && !game.user.isGM };");
		// Nothing picked before stays picked, so Apply is off, and it does nothing if pressed as that changes.
		expect(app).toContain("else if (unseen) this.roll = null;");
		expect(app).toMatch(/static async #onApply\(\) \{\s*const \{ entry: preset, unseen \} = this\.#preset\(\);\s*if \(unseen\) return this\.render\(\);/);
		expect(template).toContain("{{#unless @root.presetUnseen}}<p class=\"bastionland-empty\">{{localize \"bastionland.chooser.noSelection\"}}</p>{{/unless}}");
		expect(lang.bastionland.chooser.presetUnseen).toContain("ready for players");
	});

	it("applies that Knight as it stands when Apply is pressed, and still asks for the scores first", () => {
		expect(app).toContain("const entry = preset ?? this.#allEntries().find((candidate) => candidate.roll === this.roll);");
		expect(app.indexOf("const entry = preset ??")).toBeLessThan(app.indexOf("if (fresh && scoresMissing(this.#scores).length) {"));
	});
});
