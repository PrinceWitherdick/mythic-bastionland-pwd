import { describe, expect, it } from "vitest";
import { knightItems } from "../../module/rules/creation.js";
import { PASSION_TRIGGERS, passionCatchUp, passionDue, passionOn, passionTriggerOf } from "../../module/rules/passions.js";

// Passions here are invented, so no book text lives in the repository.
const passion = (trigger, extra = {}) => ({ id: "p1", type: "passion", name: "Quiet", system: { trigger }, ...extra });
const holder = (item, { value = 4, max = 10, slain = false } = {}) => ({ system: { slain, virtues: { spi: { value, max } } }, items: { contents: [item] } });

describe("Passions offered as their moment comes", () => {
	it("are known by the Knight's page, and blank for one only the table can judge", () => {
		expect(passionTriggerOf(92)).toBe("mythHex");
		expect(passionTriggerOf(66)).toBe("allyMortalWound");
		expect(passionTriggerOf(28)).toBe("");
		expect(passionTriggerOf(null)).toBe("");
		for (const page of [66, 92]) expect(PASSION_TRIGGERS).toContain(passionTriggerOf(page));
	});

	it("come with a Knight made from the book", () => {
		const knightOn = (page) => ({ page, name: "The Test Knight", property: [], ability: { name: "Odd Gift", text: "Odd." }, passion: { name: "Quiet", text: "Restore SPI in silence." } });
		const made = (page) => knightItems(knightOn(page), {}).find(({ type }) => type === "passion").system;
		expect(made(92).trigger).toBe("mythHex");
		expect(made(28)).not.toHaveProperty("trigger");
	});

	it("are found by what they're offered on, never by a blank", () => {
		const item = passion("mythHex");
		expect(passionOn([item], "mythHex")).toBe(item);
		expect(passionOn([item], "allyMortalWound")).toBeNull();
		expect(passionOn([passion("")], "")).toBeNull();
		expect(passionOn(null, "mythHex")).toBeNull();
	});

	it("are worth offering only to somebody living with SPI to get back", () => {
		const item = passion("mythHex");
		expect(passionDue(holder(item), "mythHex")).toBe(item);
		expect(passionDue(holder(item, { value: 10 }), "mythHex")).toBeNull();
		expect(passionDue(holder(item, { slain: true }), "mythHex")).toBeNull();
		expect(passionDue({ system: {}, items: { contents: [item] } }, "mythHex")).toBeNull();
	});

	it("catch up a Knight made before, but not one set by hand or renamed", () => {
		expect(passionCatchUp([passion("")], 92, "Quiet")).toEqual({ _id: "p1", "system.trigger": "mythHex" });
		expect(passionCatchUp([passion("allyMortalWound")], 92, "Quiet")).toBeNull();
		expect(passionCatchUp([passion("")], 92, "Something Else")).toBeNull();
		expect(passionCatchUp([passion("")], 28, "Quiet")).toBeNull();
	});
});
