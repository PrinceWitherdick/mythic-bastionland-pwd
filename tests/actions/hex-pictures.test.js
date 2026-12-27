import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_HEX_PICTURES } from "../../module/rules/pictures.js";
import { emptyRealm } from "../../module/rules/realm.js";
import { realmGeometry } from "../../module/rules/realm-geometry.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const g = realmGeometry({ cols: 8, rows: 8 });
const hex = { col: 3, row: 4 };
const when = { age: 1, season: "spring", day: 2, phase: "morning" };

/** Whether the Realm's map is being expanded, when nothing is written for a hex. */
let expanding = false;

vi.mock("../../module/chat/cards.js", () => ({
	t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key),
	warn: vi.fn(),
	postCard: vi.fn()
}));
vi.mock("../../module/chat/hex-target.js", () => ({ hexTarget: () => ({ label: "(3, 4)" }) }));
vi.mock("../../module/actions/calendar.js", () => ({ getCalendar: () => when, calendarLabel: () => "spring day 2" }));
vi.mock("../../module/book-art/art-index.js", () => ({ loadArtIndex: async () => null, sparkPageOf: () => null }));
vi.mock("../../module/actions/journey.js", () => ({ getHexVisits: () => null }));
vi.mock("../../module/actions/sighted.js", () => ({ sightedMarkAt: () => null }));
vi.mock("../../module/actions/timeline-events.js", () => ({ timelinePartyNote: vi.fn(), timelineNoteForgotten: vi.fn() }));
vi.mock("../../module/actions/referee-rolls.js", () => ({ rollSpark: vi.fn() }));
vi.mock("../../module/actions/realm-fog.js", () => ({ liftRealmFog: vi.fn() }));
vi.mock("../../module/actions/realm.js", () => ({
	isRealmScene: (scene) => Boolean(scene?.isRealm),
	expansionUnderWay: () => (expanding ? {} : null),
	sceneGeometry: () => g,
	getRealm: (scene) => (scene?.isRealm ? { realm: emptyRealm(g) } : null),
	hexHiddenByHand: () => ({})
}));
// The hex as the players know it, and as the Referee calls it: the Referee's own name for it is theirs alone here.
vi.mock("../../module/actions/travels.js", () => ({
	playersHexView: (_scene, at) => ({ hex: at, key: `${at.col},${at.row}`, name: "", holding: { style: "castle", name: "Ashford", seat: true }, landmark: null, myth: null, barriers: [] })
}));
vi.mock("../../module/actions/hex-names.js", () => ({ hexLabel: () => "The Traitor's Keep (3, 4)" }));
/** The FilePicker last opened, to choose a picture through. */
let picker = null;
vi.mock("../../module/book-art/files.js", () => ({
	pickImage: (options) => (picker = options)
}));
const openArt = vi.fn((art) => art);
vi.mock("../../module/apps/ArtPopout.js", () => ({ openArt: (...args) => openArt(...args) }));

const { warn } = await import("../../module/chat/cards.js");
const { getHexRecord } = await import("../../module/actions/hex-lore.js");
const { getHexSharedRecord, hideHexPicture } = await import("../../module/actions/hex-shared.js");
const {
	addHexPicture,
	hexPicturesContext,
	openHexPicture,
	removeHexPicture,
	showHexPictureToPlayers,
	writeHexPictureCaption
} = await import("../../module/actions/hex-pictures.js");

/** A Realm Scene whose flag writes land on it, the way v13's `==` and `-=` keys do. */
function fakeScene() {
	const scene = {
		id: "realm",
		isRealm: true,
		flags: { [SYSTEM_ID]: {} },
		getFlag: (scope, key) => scene.flags[scope]?.[key],
		update: vi.fn(async (changes) => {
			for (const [path, value] of Object.entries(changes)) {
				const [, , flag, ...rest] = path.split(".");
				const store = (scene.flags[SYSTEM_ID][flag] ??= { version: 1, hexes: {} });
				const key = rest.at(-1);
				if (key === "version") store.version = value;
				else if (key.startsWith("-=")) delete store.hexes[key.slice(2)];
				else if (key.startsWith("==")) store.hexes[key.slice(2)] = structuredClone(value);
				else throw new Error(`Unexpected path ${path}`);
			}
		})
	};
	return scene;
}

let scene;
let ids;
/** Who else is signed in. */
let others;
const emit = vi.fn();

/** Choose a picture for the hex, as picking it in the FilePicker does. */
async function choose(src) {
	addHexPicture(scene, hex);
	await picker.onPick(src);
}

const lorePictures = () => getHexRecord(scene, hex)?.pictures ?? [];
const playersPictures = () => getHexSharedRecord(scene, hex)?.pictures ?? [];

beforeEach(() => {
	scene = fakeScene();
	ids = 0;
	others = [{ active: true, isSelf: false }];
	expanding = false;
	picker = null;
	globalThis.foundry = { utils: { randomID: () => `p${(ids += 1)}` } };
	globalThis.game = {
		user: { id: "gm", name: "Referee", isGM: true },
		users: { some: (test) => [{ active: true, isSelf: true }, ...others].some(test) },
		socket: { emit }
	};
	globalThis.ui = { notifications: { info: vi.fn() } };
});

afterEach(() => {
	delete globalThis.foundry;
	delete globalThis.game;
	delete globalThis.ui;
	vi.clearAllMocks();
});

describe("keeping a picture with a hex", () => {
	it("keeps the one chosen as the Referee's own", async () => {
		await choose("worlds/vale/castle.webp");
		expect(picker.current).toBeUndefined();
		expect(lorePictures()).toEqual([{ id: "p1", src: "worlds/vale/castle.webp" }]);
		// Nothing of it has reached what the players hold.
		expect(getHexSharedRecord(scene, hex)).toBeNull();
		expect(hexPicturesContext(scene, hex).list).toEqual([{ id: "p1", src: "worlds/vale/castle.webp", caption: "", shown: false }]);
	});

	it("opens the next where the last was chosen, and says so rather than keep one twice", async () => {
		await choose("worlds/vale/castle.webp");
		await choose("worlds/vale/castle.webp");
		expect(picker.current).toBe("worlds/vale/castle.webp");
		expect(warn).toHaveBeenCalledWith("hexPictures.already");
		expect(lorePictures()).toHaveLength(1);
	});

	it("keeps no more than a hex holds, and is a Referee's alone", async () => {
		for (let index = 0; index < MAX_HEX_PICTURES; index += 1) await choose(`worlds/vale/${index}.webp`);
		expect(hexPicturesContext(scene, hex)).toMatchObject({ full: true, max: MAX_HEX_PICTURES });
		picker = null;
		expect(addHexPicture(scene, hex)).toBeNull();
		expect(picker).toBeNull();
		expect(warn).toHaveBeenCalledWith("hexPictures.full", { max: MAX_HEX_PICTURES });
		game.user.isGM = false;
		expect(addHexPicture(scene, { col: 1, row: 1 })).toBeNull();
		expect(picker).toBeNull();
	});
});

describe("showing the players a picture of a hex", () => {
	beforeEach(async () => {
		await choose("worlds/vale/castle.webp");
		await writeHexPictureCaption(scene, hex, "p1", "The gatehouse");
	});

	it("opens it on their screens titled as they know the hex, and keeps it for them", async () => {
		expect(await showHexPictureToPlayers(scene, hex, "p1")).toBe(true);
		expect(emit).toHaveBeenCalledOnce();
		const [name, sent] = emit.mock.calls[0];
		expect(name).toBe("shareImage");
		expect(sent).toMatchObject({ image: "worlds/vale/castle.webp", caption: "The gatehouse", showTitle: true });
		// The Holding's name, which they know; never what the Referee alone calls the hex.
		expect(sent.title).toContain("Ashford");
		expect(sent.title).not.toContain("Traitor");
		expect(playersPictures()).toEqual([{ id: "p1", src: "worlds/vale/castle.webp", caption: "The gatehouse" }]);
		expect(hexPicturesContext(scene, hex).list[0].shown).toBe(true);
		expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringContaining("hexPictures.shown"));
	});

	it("shows it with a caption typed just before, whose write it waits for", async () => {
		// As a click straight from typing does: the box's change is written, and the picture shown, with nothing awaited between.
		const captioned = writeHexPictureCaption(scene, hex, "p1", " The gatehouse at dusk ");
		expect(await showHexPictureToPlayers(scene, hex, "p1")).toBe(true);
		expect(await captioned).toBe(true);
		expect(lorePictures()[0].caption).toBe("The gatehouse at dusk");
		expect(emit.mock.calls[0][1].caption).toBe("The gatehouse at dusk");
		expect(playersPictures()[0].caption).toBe("The gatehouse at dusk");
	});

	it("keeps it for them with no one signed in, and says so", async () => {
		others = [];
		expect(await showHexPictureToPlayers(scene, hex, "p1")).toBe(true);
		expect(emit).not.toHaveBeenCalled();
		expect(playersPictures()).toHaveLength(1);
		expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringContaining("hexPictures.keptForLater"));
	});

	it("opens it again when shown again, kept once", async () => {
		await showHexPictureToPlayers(scene, hex, "p1");
		await showHexPictureToPlayers(scene, hex, "p1");
		expect(emit).toHaveBeenCalledTimes(2);
		expect(playersPictures()).toHaveLength(1);
	});

	it("shows nothing it couldn't keep, no picture it hasn't, and nothing for a player", async () => {
		expanding = true;
		expect(await showHexPictureToPlayers(scene, hex, "p1")).toBe(false);
		expanding = false;
		expect(await showHexPictureToPlayers(scene, hex, "nobody")).toBe(false);
		game.user.isGM = false;
		expect(await showHexPictureToPlayers(scene, hex, "p1")).toBe(false);
		expect(emit).not.toHaveBeenCalled();
		expect(playersPictures()).toEqual([]);
	});

	it("carries a caption changed afterwards to the players' copy, and none to a picture they don't hold", async () => {
		await choose("worlds/vale/hall.webp");
		await showHexPictureToPlayers(scene, hex, "p1");
		scene.update.mockClear();
		expect(await writeHexPictureCaption(scene, hex, "p1", "The gatehouse at dusk")).toBe(true);
		// Both copies in one write.
		expect(scene.update).toHaveBeenCalledOnce();
		expect(await writeHexPictureCaption(scene, hex, "p2", "The traitor's seat")).toBe(true);
		expect(playersPictures()).toEqual([expect.objectContaining({ id: "p1", caption: "The gatehouse at dusk" })]);
		expect(JSON.stringify(scene.flags[SYSTEM_ID].hexShared)).not.toContain("traitor");
		expect(await writeHexPictureCaption(scene, hex, "p1", "The gatehouse at dusk")).toBe(false);
	});

	it("takes it back from the players and leaves the Referee theirs", async () => {
		await showHexPictureToPlayers(scene, hex, "p1");
		expect(await hideHexPicture(scene, hex, "p1")).toBe(true);
		expect(getHexSharedRecord(scene, hex)).toBeNull();
		expect(lorePictures()).toHaveLength(1);
		expect(hexPicturesContext(scene, hex).list[0].shown).toBe(false);
	});

	it("takes it away from both when it's taken from the hex", async () => {
		await showHexPictureToPlayers(scene, hex, "p1");
		scene.update.mockClear();
		expect(await removeHexPicture(scene, hex, "p1")).toBe(true);
		expect(scene.update).toHaveBeenCalledOnce();
		expect(getHexRecord(scene, hex)).toBeNull();
		expect(getHexSharedRecord(scene, hex)).toBeNull();
		expect(await removeHexPicture(scene, hex, "p1")).toBe(false);
	});
});

describe("opening a picture of a hex larger", () => {
	beforeEach(async () => {
		await choose("worlds/vale/castle.webp");
		await choose("worlds/vale/hall.webp");
		await showHexPictureToPlayers(scene, hex, "p1");
		vi.clearAllMocks();
	});

	it("gives a Referee any of theirs, with Show Players keeping it for the players", async () => {
		const art = await openHexPicture(scene, hex, "p2");
		expect(art).toMatchObject({ src: "worlds/vale/hall.webp", title: "The Traitor's Keep (3, 4)", key: "realm-3-4-p2" });
		await art.share();
		expect(emit).toHaveBeenCalledOnce();
		expect(playersPictures().map(({ id }) => id)).toEqual(["p1", "p2"]);
	});

	it("gives a player only what they were shown, titled as they know the hex and with nothing to show", async () => {
		game.user.isGM = false;
		expect(await openHexPicture(scene, hex, "p2")).toBeNull();
		expect(openArt).not.toHaveBeenCalled();
		const art = await openHexPicture(scene, hex, "p1");
		expect(art.src).toBe("worlds/vale/castle.webp");
		expect(art.title).toContain("Ashford");
		expect(art.title).not.toContain("Traitor");
		expect(art.share).toBeNull();
	});
});
