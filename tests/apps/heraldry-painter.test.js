import { beforeEach, describe, expect, it, vi } from "vitest";
import { IMAGE_SCALE, PAINT_SCALE, PAINTING_HEIGHT, PAINTING_WIDTH } from "../../module/rules/heraldry.js";
import { CHARGES, chargePlacement } from "../../module/rules/heraldry-charges.js";
import { shapeOf } from "../../module/rules/shield-shapes.js";

const uploadFile = vi.fn();
vi.mock("../../module/book-art/files.js", () => ({ ensureDirectories: async () => {}, uploadFile: (...args) => uploadFile(...args) }));
vi.mock("../../module/book-art/pdf.js", () => ({ canvasToBlob: async () => new Blob(["art"], { type: "image/webp" }) }));
vi.mock("../../module/chat/cards.js", () => ({ t: (key) => key }));
vi.mock("../../module/actions/belonging.js", () => ({ armsOf: () => ({ src: "", shape: "", master: null }) }));
vi.mock("../../module/apps/ui.js", () => ({ markActive: () => {}, undoRedoKey: () => null }));

const PAINTING = { width: PAINTING_WIDTH * PAINT_SCALE, height: PAINTING_HEIGHT * PAINT_SCALE };

/** A canvas context that draws nothing, and reads back as painted all over. */
function fakeContext() {
	const read = (_x, _y, width, height) => ({ data: new Uint8ClampedArray(width * height * 4).fill(255) });
	return new Proxy({}, {
		get: (target, key) => {
			if (key === "getImageData") return read;
			return key in target ? target[key] : () => {};
		}
	});
}

/** Just enough of an element for the painter's controls: each selector always finds the same one. */
function fakeElement() {
	const found = new Map();
	const context = fakeContext();
	const attributes = new Map();
	const node = {
		dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} }, children: [], listeners: {}, hidden: false, disabled: false, value: "",
		addEventListener: (type, handler) => { node.listeners[type] = handler; },
		append: (...kids) => { node.children.push(...kids); },
		replaceChildren: (...kids) => { node.children = kids; },
		cloneNode: () => fakeElement(),
		contains: () => false,
		focus: () => {},
		getBoundingClientRect: () => ({ left: 0, top: 0, ...PAINTING }),
		getContext: () => context,
		setAttribute: (name, value) => { attributes.set(name, value); },
		getAttribute: (name) => attributes.get(name) ?? null,
		hasAttribute: (name) => attributes.has(name),
		toggleAttribute: (name, on) => { if (on) attributes.set(name, ""); else attributes.delete(name); },
		querySelector: (selector) => {
			if (!found.has(selector)) found.set(selector, fakeElement());
			return found.get(selector);
		},
		querySelectorAll: (selectors) => selectors.split(", ").flatMap((selector) => found.get(selector) ?? [])
	};
	Object.defineProperty(node, "content", { get: () => ({ firstElementChild: node.querySelector("(content)") }) });
	return node;
}

class FakeApplication {
	constructor({ id }) {
		this.id = id;
		this.rendered = true;
		this.element = fakeElement();
	}
	async _preFirstRender() {}
	async _onFirstRender() {}
	async close() {
		this.rendered = false;
	}
}

globalThis.foundry = {
	applications: { api: { ApplicationV2: FakeApplication, HandlebarsApplicationMixin: (Base) => class extends Base {} } },
	utils: { getRoute: (path) => path }
};
globalThis.document = { createElement: fakeElement, createElementNS: fakeElement, activeElement: null };
globalThis.requestAnimationFrame = () => {};
globalThis.Path2D = class {
	moveTo() {}
	lineTo() {}
	closePath() {}
};
globalThis.Image = class {
	naturalWidth = 100;
	naturalHeight = 100;
	addEventListener(type, handler) {
		if (type === "load") this.loaded = handler;
	}
	set src(_url) {
		queueMicrotask(() => this.loaded());
	}
};
globalThis.fetch = async () => ({ ok: true, text: async () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"></svg>' });
globalThis.ui = { notifications: { warn: vi.fn() } };
globalThis.game = { world: { id: "world" }, user: { can: () => true, getFlag: () => null, setFlag: async () => {} } };

const { HeraldryPainter } = await import("../../module/apps/HeraldryPainter.js");
const { actions } = HeraldryPainter.DEFAULT_OPTIONS;

let actor;
let painter;
const act = (name, dataset = {}) => actions[name].call(painter, {}, { dataset });
const control = (selector) => painter.element.querySelector(selector);
/** Save, and give back what the Knight was updated with. */
async function save() {
	await act("save");
	const update = actor.update.mock.calls.at(-1)[0];
	return { shape: update["system.heraldryShape"], ...update["flags.mythic-bastionland-pwd.heraldryLayers"] };
}

beforeEach(async () => {
	// Random arms are plain, so they always bear a charge.
	vi.spyOn(Math, "random").mockReturnValue(0.99);
	uploadFile.mockReset().mockImplementation(async (dir, file) => `${dir}/${file.name}`);
	actor = { uuid: "Actor.knight", name: "Knight", system: { heraldry: "" }, getFlag: () => null, update: vi.fn(async () => {}) };
	painter = new HeraldryPainter({ actor });
	await painter._preFirstRender({}, {});
	await painter._onFirstRender({}, {});
});

describe("saving", () => {
	it("records the shape the picture was cut to, and lets nothing change while it uploads", async () => {
		await act("randomize");
		act("setShape", { shape: "kite" });
		const page = control(".bastionland-heraldry-painter");
		let finish;
		uploadFile.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
		const saving = save();
		await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
		expect(page.inert).toBe(true);
		act("undo");
		act("redo");
		act("clear");
		finish("art.webp");
		const saved = await saving;
		expect(saved.shape).toBe("kite");
		expect(saved.layers.map(({ kind }) => kind)).toEqual(["field", "armsCharge"]);
		expect(saved.arms.charge.placement).toEqual(chargePlacement(PAINTING, shapeOf("kite")));
	});

	it("gives the page back as it was when a save fails", async () => {
		await act("randomize");
		const [undo, redo, clear] = ["undo", "redo", "clear"].map((name) => control(`[data-action="${name}"]`));
		uploadFile.mockRejectedValueOnce(new Error("Upload failed"));
		await expect(act("save")).rejects.toThrow("Upload failed");
		expect(control(".bastionland-heraldry-painter").inert).toBe(false);
		expect([undo, redo, clear].map(({ disabled }) => disabled)).toEqual([false, true, false]);
	});
});

describe("changing the shield's shape", () => {
	const arrives = chargePlacement(PAINTING, shapeOf("battersea"));

	it("while random arms load puts their charge where charges arrive on the new shape", async () => {
		const loading = act("randomize");
		act("setShape", { shape: "battersea" });
		await loading;
		expect((await save()).arms.charge.placement).toEqual(arrives);
	});

	it("while a first charge is rolled puts it where charges arrive on the new shape", async () => {
		await act("randomize");
		act("removeArmsCharge");
		const loading = act("rollArms", { roll: "charge" });
		act("setShape", { shape: "battersea" });
		await loading;
		expect((await save()).arms.charge.placement).toEqual(arrives);
	});

	it("while a first charge picked for the arms loads puts it where charges arrive on the new shape", async () => {
		await act("randomize");
		act("removeArmsCharge");
		act("changeArmsCharge");
		const loading = act("pickCharge", { charge: CHARGES[0].key });
		act("setShape", { shape: "battersea" });
		await loading;
		const { charge } = (await save()).arms;
		expect(charge.key).toBe(CHARGES[0].key);
		expect(charge.placement).toEqual(arrives);
	});

	it("keeps a charge at the smallest size no smaller", async () => {
		await act("pickCharge", { charge: CHARGES[0].key });
		control("[data-image-size]").listeners.input({ currentTarget: { value: String(IMAGE_SCALE.min * 100) } });
		act("setShape", { shape: "battersea" });
		expect((await save()).layers[0].placement.scale).toBe(IMAGE_SCALE.min);
	});

	it("shows the lines of a division painted by hand again, and undoing it hides them", () => {
		const guides = control("[data-division-guides]");
		const { pointerdown } = control(".bastionland-heraldry-painter__canvas").listeners;
		const click = (across) => pointerdown({ button: 0, preventDefault: () => {}, clientX: PAINTING.width * across, clientY: PAINTING.height / 2 });
		act("setDivision", { division: "perPale" });
		expect(guides.hasAttribute("hidden")).toBe(false);
		click(0.25);
		click(0.75);
		expect(guides.hasAttribute("hidden")).toBe(true);
		act("setShape", { shape: "round" });
		expect(guides.hasAttribute("hidden")).toBe(false);
		act("undo");
		expect(guides.hasAttribute("hidden")).toBe(true);
	});
});
