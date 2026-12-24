import { describe, expect, it, vi } from "vitest";

vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key }));

const { setupParts, setupStarts, wireSetupFields } = await import("../../module/apps/realm-setup-fields.js");

/** Just enough of an element for the fields to read, write and listen to. */
class FakeNode {
	constructor(props = {}) {
		Object.assign(this, { hidden: false, disabled: false, checked: false, value: "", dataset: {}, listeners: {}, children: {}, classes: new Set() }, props);
		this.classList = { toggle: (name, on) => (on ? this.classes.add(name) : this.classes.delete(name)) };
	}

	addEventListener(type, handler) {
		(this.listeners[type] ??= []).push(handler);
	}

	fire(type) {
		for (const handler of this.listeners[type] ?? []) handler({ type });
	}

	querySelector(selector) {
		return this.children[selector]?.[0] ?? null;
	}

	querySelectorAll(selector) {
		return this.children[selector] ?? [];
	}
}

/** The Custom Realm page of the New Realm dialog, as the template lays it out from setupParts. */
function fakePage() {
	const numbers = [];
	const rolls = [];
	const parts = setupParts().map((part) => {
		const own = [...part.fields, ...(part.more ?? [])].map((field) => new FakeNode({ name: field.name, value: String(field.value), disabled: true, dataset: { book: String(field.value) } }));
		numbers.push(...own);
		const roll = part.rollable ? new FakeNode({ checked: true }) : null;
		if (roll) rolls.push(roll);
		return new FakeNode({ children: { "[data-setup-roll]": roll ? [roll] : [], "[data-setup-number]": own } });
	});
	const ignore = new FakeNode();
	const start = new FakeNode();
	const named = (name) => numbers.filter((input) => input.name === name);
	const page = new FakeNode({
		children: {
			"[data-setup-ignore]": [ignore],
			"[data-setup-start]": [start],
			"[data-setup-number]": numbers,
			"[data-setup-part]": parts,
			"[data-setup-roll]": rolls,
			"[data-setup-more]": [],
			'[name="setup.barriers"]': named("setup.barriers"),
			'[name="setup.cols"]': named("setup.cols"),
			'[name="setup.rows"]': named("setup.rows")
		}
	});
	const value = (name) => named(name)[0].value;
	return { page, ignore, start, rolls, numbers, value };
}

describe("setupStarts", () => {
	it("offers a typical Realm first, then the Realms for one session", () => {
		expect(setupStarts().map((start) => start.key)).toEqual(["", "speedSmall", "speedLarge", "smart"]);
	});
});

describe("starting the Custom Realm from a Realm for one session", () => {
	it("ignores the rules and fills in its numbers, with every part rolled", () => {
		const { page, ignore, start, rolls, numbers, value } = fakePage();
		wireSetupFields(page);
		rolls[2].checked = false;
		start.value = "speedSmall";
		start.fire("change");
		expect(ignore.checked).toBe(true);
		expect(["cols", "rows", "holdings", "myths", "landmarks.min", "landmarks.max", "barriers", "lakes"].map((key) => Number(value(`setup.${key}`)))).toEqual([6, 6, 1, 1, 1, 1, 6, 1]);
		expect(rolls.every((roll) => roll.checked)).toBe(true);
		expect(numbers.every((input) => !input.disabled)).toBe(true);
		// A type of Landmark is left to the range.
		expect(value("setup.landmarks.types.ruin")).toBe("");
	});

	it("moves from one to another without keeping the first's numbers", () => {
		const { page, start, value } = fakePage();
		wireSetupFields(page);
		start.value = "speedLarge";
		start.fire("change");
		start.value = "smart";
		start.fire("change");
		expect(["cols", "rows", "holdings", "myths", "barriers"].map((key) => Number(value(`setup.${key}`)))).toEqual([12, 12, 4, 2, 24]);
	});

	it("goes back to the book's numbers, locked, for a typical Realm", () => {
		const { page, ignore, start, numbers, value } = fakePage();
		wireSetupFields(page);
		start.value = "speedSmall";
		start.fire("change");
		start.value = "";
		start.fire("change");
		expect(ignore.checked).toBe(false);
		expect([value("setup.cols"), value("setup.myths")]).toEqual(["12", "6"]);
		expect(numbers.every((input) => input.disabled)).toBe(true);
	});

	it("reads a typical Realm again once the rules are no longer ignored", () => {
		const { page, ignore, start, value } = fakePage();
		wireSetupFields(page);
		start.value = "smart";
		start.fire("change");
		ignore.checked = false;
		ignore.fire("change");
		expect(start.value).toBe("");
		expect(value("setup.myths")).toBe("6");
	});
});
