import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { giveKnightTo, isUnchosen, presetTypeOf, openOfferedKnights, presetKnight, registerUnchosenKnightHooks } from "../../module/actions/new-knight.js";
import { canHandOver } from "../../module/actions/own-knights.js";
import { OFFERED_FLAG, UNCHOSEN_FLAG, isBlankKnightData, ownershipGivenTo, playerHolding, presetOptions } from "../../module/rules/unchosen-knight.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const root = join(import.meta.dirname, "..", "..");
const page = readFileSync(join(root, "templates/actor/knight-unchosen.hbs"), "utf8");
const options = readFileSync(join(root, "templates/apps/parts/book-own-options.hbs"), "utf8");
const sheet = readFileSync(join(root, "module/sheets/KnightSheet.js"), "utf8");
const chooser = readFileSync(join(root, "module/apps/KnightChooser.js"), "utf8");
const styles = readFileSync(join(root, "styles/mythic-bastionland.css"), "utf8");
const lang = JSON.parse(readFileSync(join(root, "languages/en.json"), "utf8")).bastionland;

const OWNER = 3;
const gm = { id: "gm", isGM: true };
const ann = { id: "ann", isGM: false };
const bob = { id: "bob", isGM: false };

describe("a Knight made blank", () => {
	it("is what Create Actor makes, and not a Knight that arrives whole", () => {
		expect(isBlankKnightData({ name: "Knight", type: "knight", folder: null })).toBe(true);
		expect(isBlankKnightData({ name: "Knight", type: "knight", system: { isSquire: true } })).toBe(false);
		expect(isBlankKnightData({ name: "Knight", type: "knight", items: [{}] })).toBe(false);
		expect(isBlankKnightData({ name: "Knight", type: "knight", effects: [{}] })).toBe(false);
		expect(isBlankKnightData({ name: "Ferrymen", type: "npc" })).toBe(false);
	});
});

describe("giving a Knight to a player", () => {
	it("finds the player who holds them, never a GM", () => {
		expect(playerHolding({ default: 0, gm: OWNER, bob: OWNER }, [gm, ann, bob], OWNER)).toBe("bob");
		expect(playerHolding({ default: 0, gm: OWNER, ann: 2 }, [gm, ann, bob], OWNER)).toBe("");
	});

	it("takes them from whoever held them and leaves the GMs and the default alone", () => {
		const ownership = { default: 1, gm: OWNER, ann: OWNER };
		expect(ownershipGivenTo(ownership, "bob", [gm, ann, bob], OWNER)).toEqual({ default: 1, gm: OWNER, bob: OWNER });
		expect(ownershipGivenTo(ownership, "", [gm, ann, bob], OWNER)).toEqual({ default: 1, gm: OWNER });
		expect(ownership).toEqual({ default: 1, gm: OWNER, ann: OWNER });
	});
});

describe("the hooks", () => {
	const hooks = {};
	/** A Knight actor as far as the hooks and giveKnightTo read one. */
	const knight = (flags = {}, ownership = { default: 0, gm: OWNER }) => ({
		id: "k1",
		type: "knight",
		system: { isSquire: false },
		ownership,
		isOwner: true,
		getFlag: (scope, key) => (scope === SYSTEM_ID ? flags[key] : undefined),
		unsetFlag: vi.fn(),
		update: vi.fn(),
		updateSource: vi.fn(),
		sheet: { render: vi.fn() }
	});

	beforeEach(() => {
		globalThis.Hooks = { on: (name, callback) => { hooks[name] = callback; } };
		globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { OWNER } };
		globalThis.foundry = { utils: { hasProperty: (object, path) => path.split(".").reduce((node, key) => node?.[key], object) !== undefined } };
		registerUnchosenKnightHooks();
	});

	afterEach(() => {
		delete globalThis.Hooks;
		delete globalThis.CONST;
		delete globalThis.foundry;
		delete globalThis.game;
		delete globalThis.Actor;
	});

	it("marks a Knight made blank, but not one made in a compendium or brought whole", () => {
		const blank = knight();
		hooks.preCreateActor(blank, { name: "Knight", type: "knight" }, {});
		expect(blank.updateSource).toHaveBeenCalledWith({ [`flags.${SYSTEM_ID}.${UNCHOSEN_FLAG}`]: true });
		const packed = knight();
		hooks.preCreateActor(packed, { name: "Knight", type: "knight" }, { pack: "world.knights" });
		const whole = knight();
		hooks.preCreateActor(whole, { name: "Eve", type: "knight", system: { knightType: "Silk" } }, {});
		expect(packed.updateSource).not.toHaveBeenCalled();
		expect(whole.updateSource).not.toHaveBeenCalled();
	});

	it("reads a Squire as chosen, whatever their flags say", () => {
		expect(isUnchosen(knight({ [UNCHOSEN_FLAG]: true }))).toBe(true);
		expect(isUnchosen({ ...knight({ [UNCHOSEN_FLAG]: true }), system: { isSquire: true } })).toBe(false);
		expect(isUnchosen(knight({ [UNCHOSEN_FLAG]: false }))).toBe(false);
	});

	it("reads which Knight the Referee said a blank Knight is, and nothing of one already chosen", () => {
		const said = (chosen, knightType, isSquire = false) => presetTypeOf({ ...knight({ [UNCHOSEN_FLAG]: !chosen }), system: { isSquire, knightType } });
		expect(said(false, "The Silk Knight")).toBe("Silk");
		expect(said(false, "")).toBe("");
		expect(said(true, "Silk")).toBe("");
		expect(said(false, "Silk", true)).toBe("");
	});

	it("hands the Knight over, makes them the player's character and offers the sheet", async () => {
		const users = [
			{ ...gm, update: vi.fn() },
			{ ...ann, character: { id: "k1" }, update: vi.fn() },
			{ ...bob, character: null, update: vi.fn() }
		];
		// The steed the Referee already made for them, a hawk that follows them, and another Knight's steed.
		const npc = (id, companionOf) => ({ id, getFlag: (scope, key) => (scope === SYSTEM_ID && key === "companionOf" ? companionOf : undefined) });
		const actors = [npc("steed", "k1"), npc("hawk", "k1"), npc("other", "k2")];
		const updateDocuments = vi.fn();
		globalThis.Actor = { implementation: { updateDocuments } };
		globalThis.game = { user: { isGM: true }, actors, users: { contents: users, get: (id) => users.find((user) => user.id === id) } };
		const actor = knight({ [UNCHOSEN_FLAG]: true }, { default: 0, gm: OWNER, ann: OWNER });
		await giveKnightTo(actor, "bob");
		// What was made for them goes to the same player, in place of whoever had it.
		const theirs = { default: 0, gm: OWNER, bob: OWNER };
		expect(updateDocuments).toHaveBeenCalledWith([{ _id: "k1", ownership: theirs }, { _id: "steed", ownership: theirs }, { _id: "hawk", ownership: theirs }], { diff: false, recursive: false });
		expect(actor.update).toHaveBeenCalledWith({ [`flags.${SYSTEM_ID}.${OFFERED_FLAG}`]: "bob" });
		expect(users[1].update).toHaveBeenCalledWith({ character: null });
		expect(users[2].update).toHaveBeenCalledWith({ character: "k1" });
	});

	it("shows them to the whole table as they join the Company, and not again as they change hands", async () => {
		const users = [{ ...ann, character: {}, update: vi.fn() }, { ...bob, character: {}, update: vi.fn() }];
		const actors = [];
		const updateDocuments = vi.fn(async (updates) => {
			for (const { _id, ownership } of updates) if (_id === "k1" && ownership) actor.ownership = ownership;
		});
		globalThis.Actor = { implementation: { updateDocuments } };
		globalThis.game = { user: { isGM: true }, actors, users: { contents: users, get: (id) => users.find((user) => user.id === id) } };
		const actor = knight({ [UNCHOSEN_FLAG]: true });
		Object.defineProperty(actor, "hasPlayerOwner", { get: () => [ann, bob].some(({ id }) => actor.ownership[id] === OWNER) });
		actors.push(actor);
		await giveKnightTo(actor, "ann");
		expect(actor.update).toHaveBeenCalledWith({ "ownership.default": 2 });
		// Hidden by the Referee since, they stay hidden.
		actor.update.mockClear();
		await giveKnightTo(actor, "bob");
		expect(actor.update).not.toHaveBeenCalledWith({ "ownership.default": 2 });
	});

	it("leaves a player's own character where it is, and lets only a GM give", async () => {
		const users = [{ ...bob, character: { id: "theirs" }, update: vi.fn() }];
		globalThis.game = { user: { isGM: false }, actors: [], users: { contents: users, get: (id) => users.find((user) => user.id === id) } };
		const updateDocuments = vi.fn();
		globalThis.Actor = { implementation: { updateDocuments } };
		const actor = knight({ [UNCHOSEN_FLAG]: true });
		await giveKnightTo(actor, "bob");
		expect(updateDocuments).not.toHaveBeenCalled();
		expect(actor.update).not.toHaveBeenCalled();
		game.user.isGM = true;
		await giveKnightTo(actor, "bob");
		expect(users[0].update).not.toHaveBeenCalled();
	});

	it("opens the sheet once for the player it was given to, now or when they join", () => {
		globalThis.game = { user: { id: "bob", isGM: false } };
		const given = knight({ [UNCHOSEN_FLAG]: true, [OFFERED_FLAG]: "bob" });
		hooks.updateActor(given, { flags: { [SYSTEM_ID]: { [OFFERED_FLAG]: "bob" } } });
		expect(given.sheet.render).toHaveBeenCalledWith({ force: true });
		expect(given.unsetFlag).toHaveBeenCalledWith(SYSTEM_ID, OFFERED_FLAG);

		const others = knight({ [UNCHOSEN_FLAG]: true, [OFFERED_FLAG]: "ann" });
		const waiting = knight({ [UNCHOSEN_FLAG]: true, [OFFERED_FLAG]: "bob" });
		game.actors = [others, waiting];
		openOfferedKnights();
		expect(others.sheet.render).not.toHaveBeenCalled();
		expect(waiting.sheet.render).toHaveBeenCalled();
	});
});

describe("the empty page", () => {
	it("is what the sheet draws for a Knight still to be chosen, with no rail", () => {
		expect(sheet).toContain('else if (isUnchosen(this.actor)) parts.sheet.template = templatePath("actor/knight-unchosen.hbs");');
		expect(sheet).toContain("if (isUnchosen(this.actor)) return { ...config, tabs: [] };");
	});

	it("offers the chooser, filling in by hand, and for a GM, the players", () => {
		for (const part of ['data-action="chooseFresh"', 'data-action="fillByHand"', "unchosen.players", 'name="name"']) expect(page).toContain(part);
		// The player picker gives the Knight away rather than writing a field of the Actor's.
		expect(page).not.toMatch(/<select[^>]*\bname=/);
	});

	it("gives way to the sheet once the chooser fills the Knight in", () => {
		expect(chooser).toContain("update[`flags.${SYSTEM_ID}.${UNCHOSEN_FLAG}`] = false;");
	});
});

describe("the Knights a Referee may say a blank Knight is", () => {
	const book = [
		{ d6: 1, d12: 1, roll: "1-01", knight: { roll: "1-01", name: "The Lantern Knight" } },
		{ d6: 1, d12: 2, roll: "1-02", knight: { roll: "1-02", name: "The Bell Knight" } },
		{ d6: 1, d12: 3, roll: "1-03", knight: null }
	];
	const own = [{ roll: "own:abc", knight: { own: "abc", name: "Wyrmslayer" } }];
	const who = (name) => `already ${name}'s`;

	it("lists the book's by their roll, then the written ones, each kept as the sheet keeps them", () => {
		const options = presetOptions({ book, own });
		expect(options.book).toEqual([
			{ value: "Lantern", label: "1-1 The Lantern Knight", selected: false, disabled: false },
			{ value: "Bell", label: "1-2 The Bell Knight", selected: false, disabled: false }
		]);
		expect(options.own).toEqual([{ value: "Wyrmslayer", label: "Wyrmslayer", selected: false, disabled: false }]);
		expect(options.other).toBe("");
	});

	it("leaves out a Knight with no name, so there is nothing to list before the rulebook is imported", () => {
		const options = presetOptions({ book: [{ d6: 1, d12: 1, roll: "1-01", knight: null }] });
		expect(options).toEqual({ book: [], own: [], other: "" });
	});

	it("can't set a Knight another character is, and says whose", () => {
		const taken = new Map([["1-02", "Dame Brin"], ["own:abc", "Sir Aled"]]);
		const options = presetOptions({ book, own, taken }, who);
		expect(options.book[0].disabled).toBe(false);
		expect(options.book[1]).toMatchObject({ label: "1-2 The Bell Knight (already Dame Brin's)", disabled: true });
		expect(options.own[0]).toMatchObject({ label: "Wyrmslayer (already Sir Aled's)", disabled: true });
	});

	it("marks the one they're set to be, which is never in its own way", () => {
		// Where the Referee lets two characters be one Knight, both may be set to it.
		const options = presetOptions({ book, own, taken: new Map([["1-02", "Dame Brin"]]), current: "the bell knight" }, who);
		expect(options.book.map((option) => option.selected)).toEqual([false, true]);
		expect(options.book[1]).toMatchObject({ label: "1-2 The Bell Knight", disabled: false });
		expect(presetOptions({ book, own, current: "Wyrmslayer" }).own[0].selected).toBe(true);
	});

	it("can't set a written Knight the player couldn't be shown, and says so", () => {
		const unready = "not ready for players";
		const ready = () => false;
		const options = presetOptions({ book, own, ready }, who, unready);
		// The book's are everybody's to see.
		expect(options.book.map((option) => option.disabled)).toEqual([false, false]);
		expect(options.own[0]).toMatchObject({ label: "Wyrmslayer (not ready for players)", disabled: true });
		// Taken back from the players since they were set: still picked, and it says why the player can't go on.
		expect(presetOptions({ book, own, ready, current: "Wyrmslayer" }, who, unready).own[0]).toMatchObject({ label: "Wyrmslayer (not ready for players)", selected: true, disabled: false });
		// Whose they are comes first.
		expect(presetOptions({ book, own, ready, taken: new Map([["own:abc", "Sir Aled"]]) }, who, unready).own[0].label).toBe("Wyrmslayer (already Sir Aled's)");
		expect(presetOptions({ book, own, ready: ({ own: id }) => id === "abc" }, who, unready).own[0]).toMatchObject({ label: "Wyrmslayer", disabled: false });
	});

	it("keeps what they're set to be in the list where no Knight goes by it any more", () => {
		expect(presetOptions({ book, own, current: "The Thimble Knight" }).other).toBe("Thimble");
		expect(presetOptions({ book: [], own: [], current: "Lantern" }).other).toBe("Lantern");
	});
});

describe("saying which Knight a blank Knight is", () => {
	/** A blank Knight whose update is kept, unless something refuses it as the duplicate guard does. */
	const blank = ({ unchosen = true, knightType = "", refused = false } = {}) => {
		const actor = {
			type: "knight",
			system: { isSquire: false, knightType },
			getFlag: (scope, key) => (scope === SYSTEM_ID && key === UNCHOSEN_FLAG ? unchosen : undefined),
			update: vi.fn(async (changes) => {
				if (!refused) actor.system.knightType = changes["system.knightType"];
			})
		};
		return actor;
	};

	afterEach(() => delete globalThis.game);

	it("writes it where a chosen Knight's is, and leaves the page empty", async () => {
		globalThis.game = { user: { isGM: true } };
		const actor = blank();
		expect(await presetKnight(actor, "The Lantern Knight")).toBe(true);
		expect(actor.update).toHaveBeenCalledWith({ "system.knightType": "Lantern" });
		expect(actor.update).toHaveBeenCalledTimes(1);
	});

	it("gives the choice back to the player, and writes nothing where nothing changes", async () => {
		globalThis.game = { user: { isGM: true } };
		const actor = blank({ knightType: "Lantern" });
		expect(await presetKnight(actor, "lantern")).toBe(true);
		expect(actor.update).not.toHaveBeenCalled();
		expect(await presetKnight(actor, "")).toBe(true);
		expect(actor.update).toHaveBeenCalledWith({ "system.knightType": "" });
	});

	it("is the Referee's alone, and only for a Knight still to be chosen", async () => {
		globalThis.game = { user: { isGM: false } };
		const theirs = blank();
		expect(await presetKnight(theirs, "Lantern")).toBe(false);
		game.user.isGM = true;
		const chosen = blank({ unchosen: false });
		expect(await presetKnight(chosen, "Lantern")).toBe(false);
		expect(theirs.update).not.toHaveBeenCalled();
		expect(chosen.update).not.toHaveBeenCalled();
	});

	it("says so where a Knight another character already is was refused", async () => {
		globalThis.game = { user: { isGM: true } };
		expect(await presetKnight(blank({ refused: true }), "Lantern")).toBe(false);
	});
});

describe("whether a written Knight can be handed over", () => {
	beforeEach(() => {
		globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, OBSERVER: 2, OWNER } };
		const entry = (ownership) => ({
			ownership,
			flags: { [SYSTEM_ID]: { ownKnight: { name: "x" } } },
			testUserPermission: (user) => (ownership[user.id] ?? ownership.default) >= 2
		});
		globalThis.game = { journal: new Map([["draft", entry({ default: 0 })], ["ready", entry({ default: 2 })], ["anns", entry({ default: 0, ann: 2 })]]) };
	});

	afterEach(() => {
		delete globalThis.CONST;
		delete globalThis.game;
	});

	it("goes by whether the player who has them can see that Knight, or any player where nobody has them yet", () => {
		expect(["draft", "ready", "anns", "gone"].map((id) => canHandOver(id))).toEqual([false, true, false, false]);
		expect(["draft", "ready", "anns"].map((id) => canHandOver(id, ann))).toEqual([false, true, true]);
		expect(canHandOver("anns", bob)).toBe(false);
	});
});

describe("a blank Knight set to be one Knight, then another", () => {
	it("takes nothing from the book until they're chosen, so the first one's Seer isn't left on them", () => {
		expect(sheet).toMatch(/#fillFromBook\(\) \{[\s\S]{0,300}?if \(!this\.isEditable \|\| isSquire \|\| isUnchosen\(this\.actor\)\) return;/);
	});
});

describe("the Referee's rows on the empty page", () => {
	const row = page.slice(page.indexOf("bastionland-unchosen__knight"), page.indexOf('for="{{rootId}}-player"'));

	it("offer the Knights in a list with a search box, above who plays them", () => {
		expect(page.indexOf("bastionland-unchosen__knight")).toBeGreaterThan(-1);
		expect(page.indexOf("bastionland-unchosen__knight")).toBeLessThan(page.indexOf('for="{{rootId}}-player"'));
		expect(row).toContain("data-search=\"{{localize 'bastionland.chooser.search'}}\"");
		expect(row).toContain("data-search-none=\"{{localize 'bastionland.chooser.noMatch'}}\"");
		expect(row).toContain('<option value="">{{localize "bastionland.unchosen.theirChoice"}}</option>');
		expect(row).toContain('{{> "bastionland.book-own-options" book=book own=own}}');
		expect(options).toContain("<optgroup label=\"{{localize 'bastionland.ownKnight.yours'}}\">");
		expect(options.match(/\{\{#if disabled\}\}disabled\{\{\/if\}\}/g)).toHaveLength(2);
	});

	it("show whether or not the world has players yet, the list only where a Knight has a name", () => {
		expect(page).toContain("{{#if (or unchosen.knights unchosen.players.length)}}");
		expect(page).toMatch(/\{\{#with unchosen\.knights\}\}\s*<p class="bastionland-line bastionland-unchosen__row bastionland-unchosen__knight">/);
		expect(sheet).toContain("if (!book.length && !own.length && !other) return null;");
	});

	it("are a Referee's alone, and never an NPC Knight's, who is theirs to play", () => {
		expect(sheet).toContain('if (!gm || npc) return { hint, choose, handing, ready: "", players: [], knights: null };');
	});

	it("set the Knight without writing a field of the form's, and draw the list again where it was refused", () => {
		expect(sheet).toContain('this.element.querySelector(".bastionland-unchosen__knight select")?.addEventListener("change", async (event) => {');
		expect(sheet).toContain("if (!(await setTheirKnight(this.actor, event.currentTarget.value))) this.render();");
	});

	it("are told apart by class, so picking a Knight never gives them to a player of that name", () => {
		// Each list is found by its own row's class, which the other mustn't have.
		const rows = [...page.matchAll(/<p class="bastionland-line ([^"]*)">/g)].map(([, classes]) => classes.split(" "));
		for (const kind of ["knight", "player"]) {
			expect(rows.filter((classes) => classes.includes(`bastionland-unchosen__${kind}`)), kind).toHaveLength(1);
			expect(sheet).toContain(`querySelector(".bastionland-unchosen__${kind} select")`);
		}
		expect(rows.some((classes) => classes.includes("bastionland-unchosen__knight") && classes.includes("bastionland-unchosen__player"))).toBe(false);
	});

	it("list the Knights from an index read once, and again after an import", () => {
		expect(sheet).toContain("if (this.#artIndex === undefined) this.#artIndex = await loadArtIndex();");
		expect(sheet).toMatch(/\[ART_INDEX_HOOK\][\s\S]*?this\.#artIndex = undefined;\s*if \(isUnchosen\(this\.actor\)\) renderWhenIdle\(this\);/);
	});

	it("list a written Knight afresh once the Referee makes them ready for players", () => {
		expect(sheet).toContain('this._watchHooks(["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"], (entry) => {');
		expect(sheet).toContain("ready: (knight) => canHandOver(knight.own, player)");
	});

	it("line their labels and boxes up down the page", () => {
		expect(styles).toMatch(/\.bastionland-unchosen__referee \{\s*display: grid;\s*grid-template-columns: auto auto;\s*align-items: baseline;/);
		expect(styles).toMatch(/\.bastionland-unchosen__row \{\s*display: contents;\s*\}/);
	});
});

describe("the empty page of a Knight the Referee set", () => {
	it("says which Knight they are, to the player, the Referee and anyone looking on", () => {
		expect(sheet).toContain('const set = presetTypeOf(this.actor);');
		expect(sheet).toContain('const reader = !this.isEditable ? "Viewer" : player ? "Given" : gm ? (set && !handing ? "Alone" : "GM") : "";');
		expect(sheet).toContain('npc && this.isEditable ? "hintNpc" : `hint${set ? "Preset" : ""}${reader}`;');
		for (const key of ["hint", "hintGM", "hintViewer", "hintNpc"]) expect(lang.unchosen[key]).toBeTruthy();
		for (const key of ["hintPreset", "hintPresetGM", "hintPresetAlone", "hintPresetGiven", "hintPresetViewer", "become"]) expect(lang.unchosen[key]).toContain("the {knight} Knight");
		expect(lang.unchosen.hintPreset).toMatch(/^The Referee has made you /);
	});

	it("marks their name as a name, so its words get no rule popup", () => {
		expect(sheet).toContain("const hint = t(`unchosen.${key}`, { knight: asNamed(set), player: foundry.utils.escapeHTML(player?.name ?? \"\") });");
		expect(page).toContain('<p class="bastionland-hint">{{{unchosen.hint}}}</p>');
	});

	it("turns the player's button into rolling the rest of them", () => {
		expect(page).toContain('<i class="fa-solid fa-chess-knight" inert></i> {{unchosen.choose}}');
		expect(sheet).toContain('const choose = handing ? t("unchosen.rollYourself") : set && !npc ? t("unchosen.become", { knight: set }) : t("chooser.title");');
	});

	it("hands them over on the Referee's own page: no large button to make them, only one the size of filling in by hand", () => {
		// Only where there's a player to have them: with none, or played alone, the Referee rolls them with the large button.
		expect(sheet).toContain("const players = gm && !npc ? game.users.filter((user) => !user.isGM)");
		expect(sheet).toContain("const handing = Boolean(set) && players.length > 0 && !keptFromMe();");
		expect(lang.unchosen.hintPresetAlone).not.toContain(lang.unchosen.player);
		expect(page).toMatch(/\{\{#unless unchosen\.handing\}\}\s*<button type="button" class="bastionland-button bastionland-unchosen__choose" data-action="chooseFresh">/);
		// Beside filling in by hand, each an ordinary button with its picture.
		expect(page).toMatch(/<div class="bastionland-unchosen__others">\s*\{\{#if unchosen\.handing\}\}\s*<button type="button" class="bastionland-button" data-action="chooseFresh"><i class="fa-solid fa-dice" inert><\/i> \{\{unchosen\.choose\}\}<\/button>\s*\{\{\/if\}\}\s*<button type="button" class="bastionland-button" data-action="fillByHand"><i class="fa-solid fa-pen-nib" inert><\/i> /);
		expect(styles).toMatch(/\.bastionland-unchosen__others \{\s*display: flex;\s*flex-wrap: wrap;\s*justify-content: center;\s*gap: 0\.5rem;\s*\}/);
		// The base button would grow to fill the row.
		expect(styles).toMatch(/\.bastionland-page \.bastionland-unchosen__others \.bastionland-button \{\s*flex: 0 0 auto;\s*\}/);
		expect(styles).not.toContain("bastionland-unchosen__by-hand");
		expect(lang.unchosen.rollYourself).toBe("Roll them yourself");
		expect(lang.unchosen.make).toBeUndefined();
	});

	it("says who they're ready for once the Referee has given them to a player, and that the rest is that player's", () => {
		expect(sheet).toContain("const player = handing ? game.users.get(holder) ?? null : null;");
		expect(sheet).toContain('const ready = player ? t("unchosen.ready", { player: player.name }) : "";');
		// Above the hint, and escaped as any name is.
		expect(page).toMatch(/\{\{#if unchosen\.ready\}\}<p class="bastionland-unchosen__ready">\{\{unchosen\.ready\}\}<\/p>\{\{\/if\}\}\s*<p class="bastionland-hint">/);
		expect(lang.unchosen.ready).toBe("Ready for {player}");
		expect(lang.unchosen.hintPresetGiven).toMatch(/^\{player\} rolls /);
		// Until then, the page points at the list that gives them.
		expect(lang.unchosen.hintPresetGM).toContain(lang.unchosen.player);
		expect(styles).toMatch(/\.bastionland-unchosen__ready \{\s*margin: 0;\s*font-family: var\(--bastionland-font-caps\);\s*font-size: 1\.25rem;\s*\}/);
	});

	it("names no page of the book, and says Referee", () => {
		const words = ["hintPreset", "hintPresetGM", "hintPresetGiven", "hintPresetViewer", "ready", "become", "rollYourself", "knight", "theirChoice"].map((key) => lang.unchosen[key]);
		for (const text of [...words, lang.chooser.presetHint, lang.chooser.presetHintGM]) {
			expect(text).toBeTruthy();
			expect(text).not.toMatch(/\bp\d+|\bGM\b/);
		}
	});
});
