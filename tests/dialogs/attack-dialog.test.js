import { readFileSync } from "node:fs";
import { join } from "node:path";
import Handlebars from "handlebars";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../..");
const template = readFileSync(join(root, "templates/dialogs/attack.hbs"), "utf8");

describe("the Attack dialog's Impaired", () => {
	it("is never asked for, since the sheet and the marks on it already say", () => {
		expect(template).not.toMatch(/name="impaired"/);
	});

	it("tells the player what an Impaired Attack rolls, when they are Impaired", () => {
		expect(template).toMatch(/\{\{#if impaired\}\}\s*<p class="hint">\{\{localize "bastionland\.attack\.impaired"\}\}<\/p>/);
	});
});

describe("what the Attack dialog shows", () => {
	const handlebars = Handlebars.create();
	handlebars.registerHelper("localize", (key) => key);
	handlebars.registerHelper("checked", (value) => (value ? "checked" : ""));
	handlebars.registerHelper("disabled", (value) => (value ? "disabled" : ""));
	const render = (context) => handlebars.compile(template)({ sources: [], abilityOffers: [], declarations: [], woundEffects: [], ...context });

	it("folds Confined, Spearwall and the declarations away, open only where Confined was remembered", () => {
		const html = render({ declarations: [{ key: "blast", label: "Blast", hint: "" }] });
		const fold = html.slice(html.indexOf("<details"), html.indexOf("</details>"));
		expect(fold).toContain('name="confined"');
		expect(fold).toContain('name="spearwall"');
		expect(fold).toContain('name="declare.blast"');
		expect(html).toContain('<details class="bastionland-attack__more" >');
		expect(render({ moreOpen: true, confined: true })).toContain('<details class="bastionland-attack__more" open>');
	});

	it("offers keeping the bonus dice only in a Combat, and Smite only to somebody who knows it", () => {
		expect(render({ canKeep: false })).not.toContain('name="keepBonus"');
		expect(render({ canKeep: true })).toContain('name="keepBonus"');
		expect(render({ smiteKnown: false })).not.toContain('name="smite"');
		expect(render({ smiteKnown: true, smiteDisabled: true })).toMatch(/name="smite" disabled/);
	});

	it("offers an improvised weapon among the weapons, whether or not any are on the sheet", () => {
		for (const sources of [[], [{ id: "mace", name: "Mace", tags: "d8" }]]) {
			const html = render({ sources });
			const weapons = html.slice(html.indexOf("bastionland.attack.weapons"), html.indexOf("</fieldset>"));
			expect(weapons).toContain('name="improvised"');
			// It opens empty, so a barrel isn't swung again next time.
			expect(weapons).not.toMatch(/name="improvised"[^>]*value=/);
		}
	});

	it("lists what an Ability lends the blow in a box of its own, headed with whose it is", () => {
		const html = render({ abilityLegend: "True Knight’s Ability", abilityOffers: [{ id: "a", label: "Punitive Stroke: +d10", hint: "", effects: [] }] });
		const declared = html.slice(html.indexOf("bastionland.attack.declared"));
		// Not among the bonus dice and Smite, where nothing said it was the Knight's own.
		expect(declared.slice(0, declared.indexOf("</fieldset>"))).not.toContain('name="ability.a"');
		const own = html.slice(html.indexOf("<legend>True Knight’s Ability</legend>"));
		expect(own.slice(0, own.indexOf("</fieldset>"))).toContain('name="ability.a"');
		// Nobody without one has the box at all.
		expect(render({ abilityLegend: "Ability" })).not.toContain("<legend>Ability</legend>");
	});

	// The window is half as tall for being two columns wide, so what each box is for is a tooltip.
	it("stands in two columns, with nothing explained in a line of its own", () => {
		const html = render({ sources: [{ id: "mace", name: "Mace", tags: "d8" }], smiteKnown: true, canKeep: true, canWait: true });
		expect(html.match(/class="bastionland-attack__column"/g)).toHaveLength(2);
		expect(html).not.toContain('class="hint"');
		for (const key of ["improvisedHint", "bonusHint", "smiteHint"]) expect(html).toContain(`data-tooltip="bastionland.attack.${key}"`);
	});

	// Over the whole row, the tip stood over the box or the list being used.
	it("gives a field's tooltip to its name alone, never to the box or the list beside it", () => {
		const html = render({ smiteKnown: true, warband: true, leaders: [] });
		expect(html).not.toMatch(/class="form-group[^"]*"[^>]*data-tooltip/);
		for (const key of ["improvisedHint", "bonusHint", "smiteHint", "leaderHint"]) expect(html).toMatch(new RegExp(`<label for="[^"]+" data-tooltip="bastionland\\.attack\\.${key}"`));
	});

	it("asks whether the turn began engaged only of somebody offered a ranged weapon, all it changes", () => {
		expect(render({})).not.toContain('name="engaged"');
		expect(render({ ranged: true })).toContain('name="engaged"');
	});

	it("draws keeping the bonus dice hidden, to be shown once some are typed", () => {
		expect(render({ canKeep: true })).toMatch(/<label[^>]*data-keep-bonus hidden[^>]*>\s*<input type="checkbox" name="keepBonus">/);
	});
});
