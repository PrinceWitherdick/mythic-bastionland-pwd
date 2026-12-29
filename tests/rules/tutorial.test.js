import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { withBookText } from "../../module/rules/book-text.js";
import { resolveDamage } from "../../module/rules/damage.js";
import { goodsActorIcon } from "../../module/rules/goods-icons.js";
import { harmsStructure, structureHarm } from "../../module/rules/structures.js";
import {
	ACTOR_ROLES, FIELD_PIECES, FIELD_ROLES, LESSONS, PRACTICE_FLAG, READY_KNIGHT, SEATS, currentStep, isLessonDone, isPractice, lessonById, lessonLacks, lessonToOpen,
	lessonsFor, practiceFlags, practiceOf, stepDoneBy, stepsDone, stepsFinishedBy, withLessonRestarted, withStepsDone
} from "../../module/rules/tutorial.js";
import { PLAYED_HOOK, played } from "../../module/played.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const lang = withBookText(JSON.parse(readFileSync(join(root, "languages/en.json"), "utf8")));
const words = (key) => key.split(".").reduce((node, part) => node?.[part], lang.bastionland.tutorial);

/** Every file under a folder, as text. */
function sources(folder, extension) {
	const found = [];
	const walk = (path) => {
		for (const name of readdirSync(path)) {
			const full = join(path, name);
			if (statSync(full).isDirectory()) walk(full);
			else if (name.endsWith(extension)) found.push(readFileSync(full, "utf8"));
		}
	};
	walk(join(root, folder));
	return found;
}

const lesson = (id) => lessonById(id);

describe("the practice ground's mark", () => {
	it("knows a practice document from one of the campaign's", () => {
		expect(isPractice({ flags: practiceFlags("realm") })).toBe(true);
		expect(isPractice({ flags: { [SYSTEM_ID]: { [PRACTICE_FLAG]: true } } })).toBe(true);
		expect(isPractice({ flags: { [SYSTEM_ID]: {} } })).toBe(false);
		expect(isPractice({ flags: {} })).toBe(false);
		expect(isPractice(null)).toBe(false);
		expect(isPractice("company")).toBe(false);
	});

	it("says what it was made as, and for whom", () => {
		expect(practiceOf({ flags: practiceFlags("knight", "u1") })).toEqual({ role: "knight", of: "u1" });
		expect(practiceOf({ flags: practiceFlags("yard") })).toEqual({ role: "yard" });
		expect(practiceOf({ flags: {} })).toBeNull();
	});
});

describe("what is played", () => {
	it("is told through one hook, and said safely where there are no Hooks", () => {
		expect(() => played("save", {})).not.toThrow();
		globalThis.Hooks = { callAll: vi.fn() };
		try {
			played("rest", { actor: "a" });
			expect(Hooks.callAll).toHaveBeenCalledWith(PLAYED_HOOK, "rest", { actor: "a" });
		} finally {
			delete globalThis.Hooks;
		}
	});

	it("finishes a step only when it is what the step waits for", () => {
		const step = { done: { on: "save", who: "knight" } };
		expect(stepDoneBy(step, { kind: "save", who: "knight" })).toBe(true);
		expect(stepDoneBy(step, { kind: "save", who: "foe" })).toBe(false);
		expect(stepDoneBy(step, { kind: "rest", who: "knight" })).toBe(false);
		expect(stepDoneBy({ done: null }, { kind: "save" })).toBe(false);
		expect(stepDoneBy(step, null)).toBe(false);
	});

	it("takes any of several a step lists, and asks a click where it landed", () => {
		expect(stepDoneBy({ done: { on: "tab", tab: ["time", "notes"] } }, { kind: "tab", tab: "notes" })).toBe(true);
		const click = { done: { on: "click", selector: ".here" } };
		expect(stepDoneBy(click, { kind: "click", matches: (selector) => selector === ".here" })).toBe(true);
		expect(stepDoneBy(click, { kind: "click", matches: () => false })).toBe(false);
		expect(stepDoneBy(click, { kind: "click" })).toBe(false);
	});
});

describe("progress through a lesson", () => {
	const sheet = lesson("sheet");

	it("starts at the first step and ends with none left", () => {
		expect(currentStep(sheet, {}).id).toBe(sheet.steps[0].id);
		expect(isLessonDone(sheet, {})).toBe(false);
		const all = { sheet: sheet.steps.map((step) => step.id) };
		expect(currentStep(sheet, all)).toBeNull();
		expect(isLessonDone(sheet, all)).toBe(true);
	});

	it("ticks a later step done early, and still reads the first undone one", () => {
		const done = stepsFinishedBy(sheet, {}, { kind: "rest", who: "knight" });
		expect(done).toEqual(["rest"]);
		const made = withStepsDone({}, "sheet", done);
		expect(stepsDone(made, "sheet")).toEqual(["rest"]);
		expect(currentStep(sheet, made).id).toBe("open");
		// Done already, it isn't finished twice.
		expect(stepsFinishedBy(sheet, made, { kind: "rest", who: "knight" })).toEqual([]);
	});

	it("keeps the same progress when nothing new was done", () => {
		const made = { sheet: ["open"] };
		expect(withStepsDone(made, "sheet", ["open"])).toBe(made);
		expect(withStepsDone(made, "sheet", ["save"])).toEqual({ sheet: ["open", "save"] });
		expect(made).toEqual({ sheet: ["open"] });
	});

	it("plays a lesson again from the first, leaving the others", () => {
		expect(withLessonRestarted({ sheet: ["open"], combat: ["yard"] }, "sheet")).toEqual({ combat: ["yard"] });
		expect(withLessonRestarted(null, "sheet")).toEqual({});
	});

	it("reads a flag that isn't a list as nothing done", () => {
		expect(stepsDone({ sheet: "open" }, "sheet")).toEqual([]);
		expect(stepsDone(undefined, "sheet")).toEqual([]);
	});
});

describe("the lessons", () => {
	it("gives a player their own, and a Referee every one", () => {
		expect(lessonsFor({ isGM: false }).every((each) => each.seat === "player")).toBe(true);
		expect(lessonsFor({ isGM: false }).map((each) => each.id)).toEqual(["makeKnight", "sheet", "combat", "travel"]);
		expect(lessonsFor({ isGM: true })).toHaveLength(LESSONS.length);
		expect(LESSONS.every((each) => SEATS.includes(each.seat))).toBe(true);
	});

	it("names each lesson and each step once", () => {
		expect(new Set(LESSONS.map((each) => each.id)).size).toBe(LESSONS.length);
		for (const each of LESSONS) {
			expect(new Set(each.steps.map((step) => step.id)).size, each.id).toBe(each.steps.length);
		}
	});

	it("says the first thing a lesson can't be played without", () => {
		const combat = lesson("combat");
		expect(lessonLacks(combat, {})).toBe("ground");
		expect(lessonLacks(combat, { ground: true })).toBe("knight");
		expect(lessonLacks(combat, { ground: true, knight: true })).toBeNull();
		expect(lessonLacks(lesson("toolkit"), {})).toBeNull();
		expect(lessonLacks(lesson("makeKnight"), { ground: true, kit: true })).toBe("book");
		expect(lessonLacks(lesson("travel"), { ground: true })).toBe("referee");
	});

	it("opens on the lesson last read, else the first unfinished", () => {
		const mine = lessonsFor({ isGM: false });
		expect(lessonToOpen(mine, {}).id).toBe("makeKnight");
		expect(lessonToOpen(mine, {}, "combat").id).toBe("combat");
		// A lesson that isn't theirs to play is passed over.
		expect(lessonToOpen(mine, {}, "toolkit").id).toBe("makeKnight");
		const first = { makeKnight: lesson("makeKnight").steps.map((step) => step.id) };
		expect(lessonToOpen(mine, first).id).toBe("sheet");
		expect(lessonToOpen([], {})).toBeNull();
	});

	it("has words for every lesson, step, need and remedy", () => {
		for (const each of LESSONS) {
			expect(words(`lessons.${each.id}.title`), each.id).toBeTypeOf("string");
			expect(words(`lessons.${each.id}.aim`), each.id).toBeTypeOf("string");
			for (const step of each.steps) {
				expect(words(`lessons.${each.id}.steps.${step.id}.title`), `${each.id}.${step.id}`).toBeTypeOf("string");
				expect(words(`lessons.${each.id}.steps.${step.id}.text`), `${each.id}.${step.id}`).toBeTypeOf("string");
			}
			// And no words left over for a step that has gone.
			expect(Object.keys(words(`lessons.${each.id}.steps`)).sort(), each.id).toEqual(each.steps.map((step) => step.id).sort());
			for (const need of each.needs) {
				expect(words(`lacks.${need}.player`), need).toBeTypeOf("string");
				expect(words(`lacks.${need}.referee`), need).toBeTypeOf("string");
			}
		}
		for (const seat of SEATS) expect(words(`seats.${seat}`)).toBeTypeOf("string");
		expect(Object.keys(words("lessons")).sort()).toEqual(LESSONS.map((each) => each.id).sort());
	});

	it("ends the Referee's lessons with the one that plays a session through", () => {
		const session = lesson("session");
		expect(lessonsFor({ isGM: true }).at(-1)).toBe(session);
		expect(session.seat).toBe("referee");
		expect(lessonLacks(session, {})).toBe("ground");
		expect(lessonLacks(session, { ground: true })).toBeNull();
		// A session in its order: what the Company is told, where it goes, what it meets, how it closes.
		expect(session.steps.map((step) => step.id)).toEqual(["recap", "hex", "note", "tell", "move", "roll", "omen", "sparks", "end"]);
		// The Toolkit's Myths are those of the Realm in view, so the practice one is stood on first.
		expect(session.steps.find((step) => step.id === "omen").show.scene).toBe("realm");
	});

	it("teaches warfare to the Referee after a plain fight, on the field and with a Knight to lead", () => {
		const warfare = lesson("warfare");
		const order = LESSONS.map((each) => each.id);
		expect(order.indexOf("warfare")).toBe(order.indexOf("fight") + 1);
		expect(warfare.seat).toBe("referee");
		expect(lessonLacks(warfare, { ground: true })).toBe("knight");
		// A ground set out before there was a field.
		expect(lessonLacks(warfare, { ground: true, knight: true })).toBe("field");
		expect(lessonLacks(warfare, { ground: true, knight: true, field: true })).toBeNull();
		expect(warfare.steps.map((step) => step.id)).toEqual(["field", "individuals", "lone", "blast", "lead", "harm", "shared", "morale", "siege", "upkeep"]);
	});

	it("tells a lone Knight's blow at a Warband from a Blast, and a Warband's own from one led from the front", () => {
		const warfare = lesson("warfare");
		const by = (signal) => stepsFinishedBy(warfare, {}, { kind: "attack", blast: false, led: false, ...signal });
		expect(by({ who: "rival", at: "knight", blast: true })).toEqual(["individuals"]);
		expect(by({ who: "rival", at: "warband" })).toEqual([]);
		expect(by({ who: "knight", at: "rival" })).toEqual(["lone"]);
		expect(by({ who: "knight", at: "rival", blast: true })).toEqual(["blast"]);
		expect(by({ who: "knight", at: "foe" })).toEqual([]);
		expect(by({ who: "warband", at: "rival" })).toEqual([]);
		expect(by({ who: "warband", at: "rival", led: true })).toEqual(["lead"]);
		// The lone Knight's card applied does them no harm, and isn't the blow the step is after.
		expect(stepsFinishedBy(warfare, {}, { kind: "damage", who: "rival", harmed: false })).toEqual([]);
		expect(stepsFinishedBy(warfare, {}, { kind: "damage", who: "rival", harmed: true })).toEqual(["harm"]);
	});

	it("knows which lessons may move the campaign's calendar", () => {
		expect(LESSONS.filter((each) => each.movesTime).map((each) => each.id)).toEqual(["time", "session"]);
	});

	it("says Referee, never GM, and cites no page in a notification", () => {
		const said = JSON.stringify(lang.bastionland.tutorial);
		expect(said).not.toMatch(/\bGMs?\b|Game Master/);
		for (const key of ["notShown", "timeMoved", "ground.building", "ground.failed", "ground.putAway", "ground.needsReferee"]) {
			expect(words(key), key).not.toMatch(/\bp\d+\b/);
		}
	});

	it("gives every step that waits on something a way to be shown or a way to be told done", () => {
		for (const each of LESSONS) {
			for (const step of each.steps) {
				// A step nothing ticks is one to read, and says Carry On; any other names the signal it waits for.
				if (step.done) expect(step.done.on, `${each.id}.${step.id}`).toBeTypeOf("string");
			}
		}
	});
});

describe("where the steps point", () => {
	const text = [...sources("templates", ".hbs"), ...sources("module", ".js").filter((source) => !source.includes("export const LESSONS"))].join("\n");
	const selectors = LESSONS.flatMap((each) => each.steps.flatMap((step) => [step.show?.selector, step.done?.selector]
		.filter(Boolean)
		.map((selector) => ({ at: `${each.id}.${step.id}`, selector }))));

	/** Attributes a template fills from its data, so the value itself is never written out. */
	const FILLED = new Set(["data-virtue", "data-todo", "data-roll"]);

	it("is every button a step names still in the system", () => {
		expect(selectors.length).toBeGreaterThan(30);
		for (const { at, selector } of selectors) {
			for (const [, attribute, value] of selector.matchAll(/\[([\w-]+)='([^']+)'\]/g)) {
				if (FILLED.has(attribute)) {
					expect(text, `${at}: ${attribute}`).toContain(`${attribute}="{{`);
					continue;
				}
				const written = [`${attribute}="${value}"`, `${attribute}='${value}'`, `${attribute}=\\"${value}\\"`];
				// A sheet's actions are also named where they are handled, and a menu's moves where it is built.
				const named = attribute === "data-action" ? [`${value}:`, `action: "${value}"`] : attribute === "data-move" ? [`move: "${value}"`, `"${value}"`] : [];
				expect([...written, ...named].some((form) => text.includes(form)), `${at}: [${attribute}='${value}']`).toBe(true);
			}
			for (const [, name] of selector.matchAll(/[#.]([a-zA-Z][\w-]*)/g)) {
				expect(text.includes(name), `${at}: ${name}`).toBe(true);
			}
		}
	});

	it("opens only what Show Me knows how to open", () => {
		for (const each of LESSONS) {
			for (const { show, id } of each.steps) {
				if (!show) continue;
				if (show.open) expect([...ACTOR_ROLES, "toolkit", "sparks"], `${each.id}.${id}`).toContain(show.open);
				if (show.scene) expect(["realm", "yard", "field"], `${each.id}.${id}`).toContain(show.scene);
				if (show.token) expect([...ACTOR_ROLES, "company"], `${each.id}.${id}`).toContain(show.token);
				// A Token is shown on a practice Scene, which the step goes to first.
				if (show.token) expect(["realm", "yard", "field"], `${each.id}.${id}`).toContain(show.scene);
			}
		}
	});

	it("turns to pages the sheets and the Toolkit have", () => {
		const knightTabs = ["knight", "property", "seer", "travels", "timeline", "chronicle", "settings"];
		const toolkitTabs = ["myths", "places", "time", "timeline", "notes", "settings"];
		for (const each of LESSONS) {
			for (const { show, done, id } of each.steps) {
				for (const tab of [show?.open === "toolkit" ? show.tab : null, done?.sheet === "toolkit" ? done.tab : null].filter(Boolean)) {
					expect(toolkitTabs, `${each.id}.${id}`).toContain(tab);
				}
				for (const tab of [show?.open === "knight" ? show.tab : null, done?.sheet === "knight" ? done.tab : null].filter(Boolean)) {
					expect(knightTabs, `${each.id}.${id}`).toContain(tab);
				}
			}
		}
	});
});

describe("what stands on the field", () => {
	it("has a stat line and words for each, and a picture its name calls for", () => {
		const pictures = FIELD_ROLES.map((role) => {
			const { type, armour, weapon } = FIELD_PIECES[role];
			const said = words(`field.${role}`);
			expect(said.name, role).toContain("({name})");
			expect(said.notes, role).toBeTypeOf("string");
			if (armour) expect(said.armour, role).toBeTypeOf("string");
			if (weapon) expect(said.weapon, role).toBeTypeOf("string");
			return goodsActorIcon({ type, name: said.name });
		});
		expect(pictures.every(Boolean)).toBe(true);
		expect(new Set(pictures).size).toBe(FIELD_ROLES.length);
	});

	it("leaves the Rivals fit to strike back after the hardest blow of a d8, and lets a leader live through theirs", () => {
		const { rival, warband } = FIELD_PIECES;
		const struck = resolveDamage({ damage: 8, armour: rival.armour, guard: rival.guard, vigour: rival.virtues.vig });
		expect(struck.outcome).toBe("wounded");
		const back = resolveDamage({ damage: 8, armour: warband.armour, guard: warband.guard, vigour: warband.virtues.vig });
		expect(back.outcome).toBe("wounded");
		// Their Knight suffers what got past the Warband's Armour, with none of their own taken off.
		const shared = resolveDamage({ damage: back.dealt, guard: READY_KNIGHT.guard, vigour: READY_KNIGHT.virtues.vig });
		expect(shared.outcome).toBe("wounded");
	});

	it("has a gate only the catapult harms, of those there", () => {
		const engine = structureHarm({ fromSiege: FIELD_PIECES.engine.type === "structure" });
		expect(harmsStructure(engine)).toBe(true);
		for (const role of ["warband", "rival"]) expect(harmsStructure(structureHarm({ texts: [words(`field.${role}.weapon`)] })), role).toBe(false);
	});
});
