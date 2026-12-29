import { beforeEach, describe, expect, it, vi } from "vitest";
import { ABILITY_CADENCES } from "../../module/rules/restock.js";

let BastionlandItemSheet;

/** An Ability's window, with only the fields the button reads and fills in. */
function open({ id = null, name = "Typed Name", description, saved = "" }) {
	const fields = {
		name: { value: name },
		"system.description": { value: description },
		"system.quantity.value": { value: "" },
		"system.quantity.max": { value: "" },
		"system.restock": { value: "" }
	};
	const document = { id, type: "ability", name: "New Ability", system: { description: saved }, update: vi.fn(), updateSource: vi.fn() };
	const sheet = new BastionlandItemSheet({ document });
	sheet.form = { querySelector: (selector) => fields[/^\[name="(.+)"\]$/.exec(selector)[1]] ?? null };
	sheet.render = vi.fn();
	sheet.submit = vi.fn(async () => {});
	const uses = () => ["system.quantity.value", "system.quantity.max", "system.restock"].map((key) => fields[key].value);
	return { sheet, fields, uses, read: () => BastionlandItemSheet.DEFAULT_OPTIONS.actions.readUses.call(sheet) };
}

beforeEach(async () => {
	class ItemSheetV2 {
		constructor(options = {}) {
			this.options = options;
			this.document = options.document;
		}

		get item() {
			return this.document;
		}
	}
	globalThis.foundry = {
		applications: {
			api: { HandlebarsApplicationMixin: (Base) => class extends Base {} },
			sheets: { ItemSheetV2 },
			ux: { TextEditor: { implementation: {} } }
		}
	};
	globalThis.game = { i18n: { localize: (key) => key, format: (key, data) => `${key} ${data.name}` } };
	globalThis.ui = { notifications: { info: vi.fn() } };
	vi.resetModules();
	({ BastionlandItemSheet } = await import("../../module/sheets/BastionlandItemSheet.js"));
});

describe("Read from its description, in an Ability's window", () => {
	it("reads what's typed on a new Ability, and loses none of it", async () => {
		const { sheet, fields, uses, read } = open({ description: "<p>Twice per day, call the storm.</p>" });

		await read();

		expect(uses()).toEqual([2, 2, "day"]);
		expect(ABILITY_CADENCES).toContain("day");
		expect(fields.name.value).toBe("Typed Name");
		// Drawn again from the draft, the window would drop all that was typed; Save is what adds it.
		expect(sheet.render).not.toHaveBeenCalled();
		expect(sheet.submit).not.toHaveBeenCalled();
	});

	it("saves a saved Ability's uses with the words they were read from", async () => {
		const { sheet, uses, read } = open({ id: "abc123", description: "<p>Twice per day.</p>", saved: "<p>Once per Season.</p>" });

		await read();

		expect(uses()).toEqual([2, 2, "day"]);
		expect(sheet.submit).toHaveBeenCalledOnce();
	});

	it("changes nothing where no uses are said, and names the Ability as typed", async () => {
		const { sheet, uses, read } = open({ id: "abc123", description: "<p>Speak with crows.</p>" });

		await read();

		expect(uses()).toEqual(["", "", ""]);
		expect(sheet.submit).not.toHaveBeenCalled();
		expect(ui.notifications.info).toHaveBeenCalledOnce();
		expect(ui.notifications.info.mock.calls[0][0]).toContain("Typed Name");
	});
});
