import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..", "..");
const squire = readFileSync(join(root, "templates/actor/squire-sheet.hbs"), "utf8");
const knight = readFileSync(join(root, "templates/actor/knight-sheet.hbs"), "utf8");
const sheet = readFileSync(join(root, "module/sheets/KnightSheet.js"), "utf8");
// What a glance at somebody shows, shared with the Referee Toolkit's Company page.
const glanceModule = readFileSync(join(root, "module/sheets/glance.js"), "utf8");
// What the Squire's sheet draws from partials rather than markup of its own,
// every one of them shared with the Knight's page.
const scores = readFileSync(join(root, "templates/actor/parts/virtue-scores.hbs"), "utf8");
const chronicle = readFileSync(join(root, "templates/actor/parts/chronicle-tab.hbs"), "utf8");
const shared = ["recovery-list", "age-choices", "gambit-list", "scar-list", "steed-block"];
const parts = Object.fromEntries(shared.map((name) => [name, readFileSync(join(root, `templates/actor/parts/${name}.hbs`), "utf8")]));

describe("the Squire's page", () => {
	it("is what the sheet draws for a Squire, in place of the Knight's", () => {
		expect(sheet).toContain('if (this.actor.system.isSquire) parts.sheet.template = templatePath("actor/squire-sheet.hbs");');
	});

	it("leaves out what a Squire hasn't earned (p7)", () => {
		// Glory and the Rank it buys, the three Feats, the Seer who would Knight
		// them, the successor they can't name, and the oath they haven't sworn.
		for (const missing of [
			"bastionland.glory.label",
			"bastionland.rank.label",
			"bastionland.feats.label",
			"bastionland.seer.label",
			"bastionland.successor.label",
			"bastionland.oath.label"
		]) {
			expect(squire, `a Squire's page still shows ${missing}`).not.toContain(missing);
			expect(knight).toContain(missing);
		}
	});

	it("keeps what anyone in a fight needs", () => {
		for (const part of ['data-action="attack"', 'data-action="duel"', 'data-action="takeDamage"']) expect(squire).toContain(part);
		// Their scores, and the Save each Virtue rolls, come from the partial the Knight's page uses.
		expect(squire).toContain('{{> "bastionland.virtue-scores"}}');
		expect(scores).toContain('data-action="rollSave"');
		expect(squire).toContain("bastionland.conditions.label");
		// Recovery, Scars and the Gambits come from the partials both pages share.
		for (const [name, block] of [["recovery-list", "bastionland.recovery.label"], ["scar-list", "bastionland.scars.label"], ["gambit-list", "bastionland.gambits.label"]]) {
			expect(squire, `a Squire's page draws ${name}`).toContain(`{{> "bastionland.${name}"}}`);
			expect(parts[name], `${name} holds ${block}`).toContain(block);
		}
	});

	it("carries their own Property, their pony and whom they serve", () => {
		expect(squire).toContain("bastionland.property.label");
		expect(squire).toContain('{{> "bastionland.steed-block"}}');
		expect(parts["steed-block"]).toContain("bastionland.steed.label");
		expect(squire).toContain("bastionland.squire.servesLabel");
		expect(squire).toContain('data-action="openSquire"');
	});

	it("offers another steed to somebody on foot, or whose steed is Slain (p10)", () => {
		expect(parts["steed-block"]).toMatch(/\{\{#if \(and editable \(or \(not steed\) steed\.slain\)\)\}\}\s*<div class="bastionland-adds">\s*<button[^>]*data-action="takeSteed"/);
		expect(sheet).toContain("slain: Boolean(steed.system.slain),");
	});

	it("shows their Knight's arms on the shield till they paint their own", () => {
		expect(squire).toContain('data-tooltip="{{arms.tooltip}}"');
		expect(squire).toContain('<img src="{{arms.src}}"');
		expect(squire).not.toContain("system.heraldry");
		expect(sheet).toContain("arms: this.#arms(),");
	});

	it("says what being a Squire costs them, where a Knight's page keeps their Rank", () => {
		expect(squire).toContain("bastionland.squire.hint");
	});

	it("is one page: no Property page, no Seer page", () => {
		expect(squire).toContain('data-tab="squire"');
		for (const tab of ['data-tab="knight"', 'data-tab="property"', 'data-tab="seer"']) expect(squire).not.toContain(tab);
		expect(squire).toContain('{{> "bastionland.chronicle-tab" tab="chronicle"');
		expect(chronicle).toContain('data-tab="{{tab}}"');
		expect(squire).toContain('data-tab="settings"');
	});

	it("shares the Chronicle page with the Knight's sheet", () => {
		for (const template of [squire, knight]) expect(template).toContain('{{> "bastionland.chronicle-tab" tab="chronicle" heading="bastionland.sheet.chronicle"}}');
	});
});

describe("the Knight's page", () => {
	it("no longer branches on a Squire, who has a page of their own", () => {
		expect(knight).not.toContain("isSquire");
	});

	// The user's call: the Successor's × shows only on hover or focus, by the shared reveal rule.
	it("hides the Successor's × till its row is hovered or focused", () => {
		expect(knight).toMatch(/<div class="bastionland-steed bastionland-reveal-host">\s*<img class="bastionland-steed__img" src="\{\{successor\.img\}\}"/);
		expect(knight).toMatch(/<button type="button" class="bastionland-icon bastionland-reveal bastionland-steed__end" data-action="clearSuccessor"/);
	});

	// The user's call: the Squire's × matches the steed's, shown on hover or focus and at the row's far right.
	// Their row is a card now, and hovering any of it shows the ×.
	it("hides the Squire's × till their card is hovered or focused, at the far right", () => {
		expect(knight).toMatch(/<div class="bastionland-squire-card bastionland-reveal-host[^"]*">\s*<div class="bastionland-squire-card__part">\s*<div class="bastionland-steed">\s*<img class="bastionland-steed__img" src="\{\{squire\.img\}\}"/);
		expect(knight).toMatch(/<button type="button" class="bastionland-icon bastionland-reveal bastionland-steed__end" data-action="clearSquire"/);
	});

	// The user's ask: what a Knight needs of their Squire in play is on the Knight's own page.
	describe("shows their Squire as a card", () => {
		const glance = readFileSync(join(root, "templates/actor/parts/glance-scores.hbs"), "utf8");
		const css = readFileSync(join(root, "styles/mythic-bastionland.css"), "utf8");
		const card = knight.slice(knight.indexOf('class="bastionland-squire-card'), knight.indexOf("{{squireEmpty}}"));

		it("with the Squire's scores, and their steed's under its own name", () => {
			expect(card).toContain('{{> "bastionland.glance-scores" squire}}');
			expect(card).toContain('{{> "bastionland.glance-scores" squire.steed}}');
			expect(card.indexOf('{{> "bastionland.glance-scores" squire}}')).toBeLessThan(card.indexOf("{{squire.steed.name}}"));
			expect(card.indexOf("{{squire.steed.name}}")).toBeLessThan(card.indexOf('{{> "bastionland.glance-scores" squire.steed}}'));
		});

		// The user's ask: the scores run down the card as they do down the Knight's own front page, a named row each,
		// the solid box of what it stands at and the dotted box of its full, the Armour at the end of the VIG row.
		it("lays the scores out down the card as the front page does", () => {
			expect(glance).toContain('<div class="bastionland-scores bastionland-scores--card">');
			expect(glance).toContain('<span class="bastionland-score__abbr">{{abbr}}</span><span class="bastionland-score__tail">{{tail}}</span>');
			expect(glance).toMatch(/<span class="bastionland-box">\{\{value\}\}<\/span>\s*<span class="bastionland-box bastionland-box--max">\{\{max\}\}<\/span>/);
			expect(glance).toMatch(/\{\{#if armour\}\}\s*<span class="bastionland-armour bastionland-armour--score"[^>]*><i class="fa-solid fa-shield-halved" inert><\/i> A\{\{armour\}\}<\/span>\s*\{\{\/if\}\}/);
			expect(glanceModule).toContain('if (score.key === "guard") return score;');
			// The user's call: it follows the boxes after a little space, not out at the far edge.
			expect(css).toMatch(/\.bastionland-scores--card \.bastionland-armour--score \{\s*justify-self: start;\s*padding: 0\.3125rem 0 0 0\.75rem;/);
			// Guard is lettered as the front page letters it.
			const lettering = /<strong>\{\{localize "bastionland\.guard\.lead"\}\}.*?<\/strong><\/span>/;
			expect(glance.match(lettering)[0]).toBe(readFileSync(join(root, "templates/actor/parts/virtue-scores.hbs"), "utf8").match(lettering)[0]);
		});

		// The user's call: no border around them. They sit on the plain page, level with the Knight's own steed.
		it("has no frame around it", () => {
			expect(css).toMatch(/\n\.bastionland-squire-card \{\s*display: flex;\s*flex-direction: column;\s*\}/);
		});

		// The user's call, both tried: no darker band behind the scores, and no indent; all of it starts at the picture's edge.
		it("starts every row at the picture's edge, with no wash behind it", () => {
			const rows = ":is\\(\\.bastionland-squire-card__part, \\.bastionland-steed-stats\\)";
			expect(css).toMatch(new RegExp(`${rows} > \\* \\{\\s*padding: 0\\.2rem 0\\.35rem;\\s*\\}`));
			expect(css).not.toMatch(new RegExp(`${rows} > [:.]`));
			const own = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, selector]) => /bastionland-(squire-card|steed-stats|scores--card)/.test(selector) && !selector.includes(":where("));
			expect(own.length).toBeGreaterThan(8);
			for (const [, selector, body] of own) expect(body, selector.trim()).not.toContain("background");
			// The picture and name come first in each.
			expect(card.match(/<div class="bastionland-squire-card__part">\s*<div class="bastionland-steed">[\s\S]*?<\/div>\s*\{\{> "bastionland\.glance-scores"/g)).toHaveLength(2);
		});

		it("says what the steed is, where its name doesn't", () => {
			expect(card).toContain("{{#if squire.steed.kind}}<span>{{squire.steed.kind}}</span>{{/if}}");
			expect(sheet).toContain("kind: ponyKind(steed),");
			expect(glanceModule).toContain('export const ponyKind = (steed) => steedBreed(steed) || (isPonyName(steed.name, t("squire.pony")) ? "" : t("steed.label"));');
			expect(glanceModule).toContain("export const steedBreed = (steed) => steedBreedShown(steed.name, steed.getFlag(SYSTEM_ID, BREED_FLAG));");
		});

		// The user's call: a pony nobody has named is the Squire's pony by the Squire's name now, never the one they were made under.
		it("names an unnamed pony for the Squire as they're called now, on the card and on the Squire's own page", () => {
			expect(sheet).toContain("name: steedNameShown(squire, steed),");
			expect(sheet).toContain("name: steedNameShown(this.actor, steed),");
		});

		// The user's call: the pony is the Squire's, so it stands in from them.
		it("stands the steed in under the Squire", () => {
			expect(css).toMatch(/\.bastionland-squire-card__part \+ \.bastionland-squire-card__part \{[^}]*margin-inline-start: 1\.25rem;/);
		});

		// The user's ask: they share the card side by side where there's room. The rows are shared, so the scores stay level.
		it("sets the Squire and their steed side by side where the column has room, and stacked where it hasn't", () => {
			expect(knight).toContain('<section class="bastionland-block bastionland-squire-block">');
			expect(css).toMatch(/\.bastionland-squire-block \{\s*container: bastionland-squire \/ inline-size;/);
			const pair = css.slice(css.indexOf("@container bastionland-squire (min-width: 24rem) {"), css.indexOf("/* What the Squire holds, run on"));
			expect(pair).toMatch(/\.bastionland-squire-card\.has-steed \{\s*display: grid;\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);\s*grid-template-rows: repeat\(4, auto\);/);
			expect(card).toContain("{{#if squire.steed}} has-steed{{/if}}");
			expect(pair).toMatch(/> \.bastionland-squire-card__part \{[^}]*grid-row: span 4;[^}]*grid-template-rows: subgrid;/);
			// Too little room beside VIG for an Armour, until the card is wide. Swept a pixel at a time with the Virtues'
			// dice on: the boxes keep clear of the line from 23.25rem, and an Armour beside them from 31.4375rem (2026-12-24).
			expect(pair).toMatch(/\(min-width: 24rem\) and \(max-width: 32\.5rem\) \{[\s\S]*\.bastionland-armour--score \{\s*grid-column: 1 \/ -1;\s*grid-row: 5;/);
		});

		it("with what the Squire holds, and what their steed tramples with", () => {
			expect(card).toMatch(/\{\{#each squire\.arms\}\}<span[^>]*>\{\{#if attack\}\}<button[^\n]*<\/button>\{\{else\}\}\{\{name\}\}\{\{\/if\}\} <span class="bastionland-item__tags">\{\{tags\}\}<\/span><\/span> \{\{\/each\}\}/);
			expect(card).toContain("{{squire.steed.trample}}");
		});

		it("opening either sheet from its name", () => {
			expect(card).toContain('data-action="openSquire">{{squire.name}}');
			expect(card).toContain('data-action="openCompanion" data-uuid="{{squire.steed.uuid}}">{{squire.steed.name}}');
		});

		// The user's ask: what's wanted in play is done from here; the scores themselves are changed on their own sheet.
		it("rolls their Saves, attacks with what they hold and takes their Damage, but has no field to type in", () => {
			const harm = readFileSync(join(root, "templates/actor/parts/harm-button.hbs"), "utf8");
			for (const markup of [card, glance, harm]) expect(markup).not.toMatch(/<input|<select|<textarea/);
			expect([...card.matchAll(/data-action="(\w+)"/g)].map(([, action]) => action).sort()).toEqual(["attackWith", "clearSquire", "openCompanion", "openSquire"]);
			expect(glance).toMatch(/\{\{#if save\}\}\s*<button type="button" class="bastionland-score__name" data-action="rollSaveOf" data-uuid="\{\{\.\.\/uuid\}\}" data-virtue="\{\{key\}\}"/);
			expect(harm).toMatch(/\{\{#if acts\}\}\s*<button type="button" class="bastionland-icon bastionland-steed__end" data-action="takeDamageOf" data-uuid="\{\{uuid\}\}"/);
			// Wanted in the middle of a fight, so it's never hidden till hovered.
			expect(harm).not.toContain("bastionland-reveal");
			for (const whose of ["squire", "squire.steed"]) expect(card).toContain(`{{> "bastionland.harm-button" ${whose}}}`);
			expect(parts["steed-block"]).toContain('{{> "bastionland.harm-button" steed}}');
			for (const action of ["rollSaveOf: KnightSheet.#onRollSaveOf,", "takeDamageOf: KnightSheet.#onTakeDamageOf,", "attackWith: KnightSheet.#onAttackWith,"]) expect(sheet).toContain(action);
		});

		it("gives those controls only to whoever plays them, while they live", () => {
			expect(sheet).toContain("const acts = this.isEditable && actor.isOwner && !actor.system.slain;");
			expect(sheet).toContain("return glanceView(actor, { acts });");
			expect(glanceModule).toContain("const save = acts ? {");
			// The weapons take the same word from what the glance said.
			expect(sheet).toContain("arms: armsHeld(squire, shown),");
			expect(glanceModule).toContain("attack: acts && isAtHand(item.system) && ");
			// Asked without it, as the Toolkit asks, nobody's controls are drawn.
			expect(glanceModule).toContain("export function glanceView(actor, { acts = false } = {}) {");
			expect(glanceModule).toContain("export function armsHeld(actor, { acts = false } = {}) {");
			expect(sheet).toContain("return actor?.isOwner ? actor : null;");
		});

		// A steed's trample joins its rider's charge, so it has no Attack of its own to offer.
		it("offers no Attack for a steed", () => {
			expect(parts["steed-block"]).not.toMatch(/attack/i);
			expect(card.slice(card.lastIndexOf("{{#if squire.steed}}"))).not.toContain("attackWith");
		});

		it("shows only the conditions that are on", () => {
			expect(glance).toMatch(/\{\{#if conditions\.length\}\}\s*<ul class="bastionland-conditions">/);
			// Pills as their own sheet's are, drawn as derived: read here, changed there.
			expect(glance).toContain('<span class="bastionland-condition bastionland-pill is-derived is-active" data-tooltip="{{hint}}">{{label}}</span>');
		});

		it("keeps up with the Squire and their steed while the Knight's page is open", () => {
			expect(sheet).toContain("const onCard = (shown || changesGlance(changes)) && glanced(actor);");
			expect(sheet).toContain("if (followChanged || onCard || (shown && (linked(actor) || follows(actor)))) renderWhenIdle(this);");
			expect(sheet).toMatch(/_watchHooks\(\["createItem", "updateItem", "deleteItem"\], \(item\) => \{\s*if \(glanced\(item\.parent\)\) renderWhenIdle\(this\);/);
			// On a Knight's page that is their own steed, their Squire and the Squire's steed; on a Squire's, their steed alone.
			expect(sheet).toContain("return Boolean(actor?.uuid) && [steed, ...(isSquire ? [] : [squire, this.#squire()?.system.steed])].includes(actor.uuid);");
		});

		// The user's ask: the Knight's own steed has the same scores, under its row. The Squire's page shares the block.
		it("gives the steed they ride the same scores, on a Knight's page and a Squire's", () => {
			expect(parts["steed-block"]).toMatch(/<div class="bastionland-steed-stats">\s*<div class="bastionland-steed bastionland-reveal-host">/);
			expect(parts["steed-block"]).toMatch(/<\/div>\s*\{\{> "bastionland\.glance-scores" steed\}\}\s*<\/div>\s*\{\{else\}\}/);
			expect(sheet).toMatch(/trample: trampleOf\(steed\),\s*\/\/ Its scores, and what's on it, under its row\.\s*\.\.\.this\.#glance\(steed\)/);
			expect(css).toMatch(/\.bastionland-squire-card__part,\s*\.bastionland-steed-stats \{\s*display: flex;\s*flex-direction: column;\s*\}/);
		});

		it("leaves a Squire's own page naming only the Knight they serve", () => {
			expect(sheet).toContain("squire: squire && (system.isSquire ? { name: squire.name, img: squire.img } : this.#squireCard(squire)),");
			expect(squire).not.toContain("bastionland.glance-scores");
		});
	});

	// And at the row's far right, where a Domain Posts row keeps its ×.
	it("puts the Successor's × at the far right, as the Domain Posts rows do", () => {
		const css = readFileSync(join(root, "styles/mythic-bastionland.css"), "utf8");
		expect(css).toMatch(/\.bastionland-steed__end \{\s*margin-inline-start: auto;\s*\}/);
		expect(css).toMatch(/\.bastionland-item__controls \{[^}]*margin-left: auto;/);
	});
});
