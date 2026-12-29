import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";
import { KNIGHT_NAMES } from "../../module/rules/knight-names.js";

/**
 * Taking, claiming, letting go and Knighting a Squire (p7), with the dialogs,
 * chat and Timeline stood in for.
 */

/** What the yes-or-no question answers, and the Knights the Company has. */
let confirmed;
let knights;

vi.mock("../../module/apps/ui.js", () => ({ confirmDialog: vi.fn(async () => confirmed) }));
vi.mock("../../module/chat/cards.js", () => {
	const t = (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key);
	return { postCard: vi.fn(async () => ({})), t, warn: (key, data) => ui.notifications.warn(t(key, data)) };
});
vi.mock("../../module/actions/knights.js", () => ({
	COMPANY_KNIGHT_FLAG: "companyKnight",
	changesRiding: (changes) => "ownership" in changes || "type" in changes || ["companyKnight", "-=companyKnight"].some((key) => key in (changes.flags?.[SYSTEM_ID] ?? {}))
		|| ["isSquire", "serves", "slain"].some((key) => key in (changes.system ?? {})),
	companyKnights: () => knights,
	inCompany: () => true,
	playersOf: (actor) => Object.entries(actor.ownership ?? {}).filter(([user, level]) => user !== "default" && level >= 3).map(([user]) => user),
	ridesByHand: (actor) => actor.getFlag(SYSTEM_ID, "companyKnight") === true && !Object.entries(actor.ownership ?? {}).some(([user, level]) => user !== "default" && level >= 3),
	servesNpcKnight: (actor) => Boolean(actor?.system?.isSquire) && globalThis.fromUuidSync?.(actor.system.serves)?.type === "npcKnight",
	worldKnights: (keep = () => true) => game.actors.filter((actor) => actor.type === "knight" && keep(actor))
}));
vi.mock("../../module/actions/solo.js", () => ({ SOLO_CHANGED_HOOK: "soloChanged", isSolo: () => false }));
vi.mock("../../module/actions/timeline-events.js", () => ({ timelineKnighted: vi.fn(async () => null), timelineSquireTaken: vi.fn(async () => null) }));
vi.mock("../../module/apps/KnightChooser.js", () => ({ openKnightChooser: vi.fn() }));
// Like the real one, with no GM there is nobody to answer.
vi.mock("../../module/ask-gm.js", () => ({ askActiveGM: vi.fn(async () => (globalThis.game?.users?.activeGM ? answered : false)) }));
vi.mock("../../module/compat.js", async (original) => ({ ...(await original()), queryAsker: (context) => context?.user ?? null }));

vi.mock("../../module/actions/scars.js", () => ({ rollScar: vi.fn(async () => ({})) }));

/** What the active GM answers when asked. */
let answered;

const { SQUIRES_ANY_COMPANY_SETTING, claimSquire, dismissSquire, knightSquire, onReleaseQuery, registerPonyNames, registerSquiresAnyCompany, releaseSquire, renameSquirePonies, squireBarred, steedNameShown, takeSquire, watchCompanySize } = await import("../../module/actions/squires.js");
const { postCard } = await import("../../module/chat/cards.js");
const { domainOwnership, onShareQuery, servingSquire, shareMade } = await import("../../module/actions/belonging.js");
const { rollScar } = await import("../../module/actions/scars.js");
const { askActiveGM } = await import("../../module/ask-gm.js");
const { confirmDialog } = await import("../../module/apps/ui.js");
const { timelineSquireTaken } = await import("../../module/actions/timeline-events.js");

/**
 * One actor as the Squire actions read and write it.
 * @param {object} options
 */
function actor({ id, name, type = "knight", system = {}, ownership = {}, isOwner = true }) {
	const made = {
		id,
		uuid: `Actor.${id}`,
		documentName: "Actor",
		name,
		type,
		system: { isSquire: false, squire: "", serves: "", steed: "", slain: false, ...system },
		ownership,
		isOwner,
		folder: null,
		sheet: { render: vi.fn() },
		testUserPermission: (user) => (ownership[user.id] ?? 0) >= 3,
		getFlag: (scope, key) => made.flags?.[scope]?.[key],
		update: vi.fn(async (changes) => {
			for (const [key, value] of Object.entries(changes)) {
				if (key.startsWith("system.")) made.system[key.slice(7)] = value;
				else made[key] = value;
			}
			return made;
		})
	};
	return made;
}

const knight = (id = "k1", extra = {}) => actor({ id, name: `Sir ${id}`, ownership: { default: 0, alys: 3 }, ...extra });
const squire = (id = "s1", system = {}, extra = {}) => actor({ id, name: `Squire ${id}`, system: { isSquire: true, ...system }, ...extra });

/** A Company of a Knight each for as many players. */
const companyOf = (...ids) => {
	knights = ids.map((id) => knight(id, { ownership: { [id]: 3 } }));
	game.users = ids.map((id) => ({ id, isGM: false }));
};

/** The Referee lets a Company of any size take Squires. */
const anyCompany = () => {
	game.settings = { get: (_scope, key) => key === SQUIRES_ANY_COMPANY_SETTING };
};

beforeEach(() => {
	confirmed = true;
	answered = true;
	knights = [];
	globalThis.game = {
		actors: [],
		users: [{ id: "alys", isGM: false }, { id: "ben", isGM: false }, { id: "gm", isGM: true }],
		user: { isGM: true, can: () => true },
		i18n: { lang: "en" }
	};
	globalThis.ui = { notifications: { warn: vi.fn(), info: vi.fn() } };
	globalThis.fromUuidSync = (uuid) => game.actors.find((one) => one.uuid === uuid) ?? null;
	globalThis.foundry = { utils: { deepClone: (value) => JSON.parse(JSON.stringify(value)) } };
	globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 } };
	let rolled = 0;
	globalThis.Roll = class {
		constructor(formula) {
			this.formula = formula;
		}

		async evaluate() {
			this.total = this.formula === "2d6" ? 7 : 3 + (rolled++ % 2);
			return this;
		}
	};
	globalThis.Actor = {
		implementation: {
			DEFAULT_ICON: "mystery-man.svg",
			create: vi.fn(async (data) => {
				const made = actor({ id: `new${game.actors.length}`, name: data.name, type: data.type, system: data.system, ownership: data.ownership ?? {} });
				game.actors.push(made);
				return made;
			})
		}
	};
});

afterEach(() => {
	for (const key of ["game", "ui", "fromUuidSync", "foundry", "Roll", "Actor", "CONST"]) delete globalThis[key];
	vi.clearAllMocks();
});

describe("takeSquire", () => {
	it("opens the sheet of a Squire who still serves them, rather than rolling another", async () => {
		const sir = knight("k1", { system: { squire: "Actor.s1" } });
		const ned = squire("s1", { serves: sir.uuid });
		game.actors = [sir, ned];
		expect(await takeSquire(sir)).toBe(ned);
		expect(ned.sheet.render).toHaveBeenCalled();
		expect(Actor.implementation.create).not.toHaveBeenCalled();
	});

	it("rolls a new Squire and pony where the one named is Slain, Knighted since or serving another", async () => {
		for (const system of [{ isSquire: true, slain: true }, { isSquire: false }, { isSquire: true, serves: "Actor.k9" }]) {
			const sir = knight("k1", { system: { squire: "Actor.old" } });
			const old = actor({ id: "old", name: "Old", system });
			game.actors = [sir, old];
			const made = await takeSquire(sir);
			expect(made).not.toBe(old);
			expect(made.system).toMatchObject({ isSquire: true, serves: sir.uuid });
			expect(sir.system.squire).toBe(made.uuid);
		}
	});

	it("sets the equipment and the pony on the card as words, and only the scores at a score's size", async () => {
		postCard.mockClear();
		const sir = knight("k1");
		game.actors = [sir];
		await takeSquire(sir);
		const { lines } = postCard.mock.calls.find(([, template]) => template === "creation")[2];
		expect(lines.length).toBeGreaterThan(4);
		for (const line of lines) expect(Boolean(line.text), line.label).toBe(typeof line.value !== "number");
	});

	it("has a hound follow a Squire whose telling gave them one, or rolls the Scar they had already", async () => {
		game.settings = { get: (_scope, key) => key === "squireDetails" };
		const dice = [4, 1];
		const Plain = globalThis.Roll;
		globalThis.Roll = class extends Plain {
			async evaluate() {
				await super.evaluate();
				if (/^1d(6|12)$/.test(this.formula) && dice.length) this.total = dice.shift();
				return this;
			}
		};
		const single = Actor.implementation.create;
		Actor.implementation.create = vi.fn(async (data) => (Array.isArray(data) ? Promise.all(data.map((one) => single(one))) : single(data)));
		const sir = knight("k1");
		game.actors = [sir];
		const ned = await takeSquire(sir);
		const [hound] = Actor.implementation.create.mock.calls.at(-1)[0];
		expect(hound).toMatchObject({ type: "npc", name: "blogTables.squire.beasts.hound.name", flags: { [SYSTEM_ID]: { companionOf: ned.id, follower: true } } });
		dice.push(5, 12);
		const other = knight("k2");
		game.actors.push(other);
		const scarred = await takeSquire(other);
		expect(rollScar).toHaveBeenCalledWith(scarred, { faces: 12, known: true });
	});

	it("names a new Squire from the Knight names, never one a Knight or Squire has while another is left", async () => {
		const sir = knight("k1");
		game.actors = [sir, ...KNIGHT_NAMES.slice(1).map((name, index) => actor({ id: `n${index}`, name }))];
		const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
		try {
			const ned = await takeSquire(sir);
			expect(ned.name).toBe(KNIGHT_NAMES[0]);
			expect(Actor.implementation.create).toHaveBeenCalledWith(expect.objectContaining({ name: `squire.pony ${JSON.stringify({ name: KNIGHT_NAMES[0] })}`, type: "npc", prototypeToken: { actorLink: true }, flags: { [SYSTEM_ID]: { ponyName: `squire.pony ${JSON.stringify({ name: KNIGHT_NAMES[0] })}` } } }));
		} finally {
			random.mockRestore();
		}
	});

	it("makes one Squire and one pony however often it's clicked while they're being made", async () => {
		const sir = knight();
		game.actors = [sir];
		const [first, second] = await Promise.all([takeSquire(sir), takeSquire(sir)]);
		expect(first).not.toBeNull();
		expect(second).toBeNull();
		expect(Actor.implementation.create).toHaveBeenCalledTimes(2);
		// Done, the next click opens the Squire made.
		expect(await takeSquire(sir)).toBe(first);
	});

	it("has a player who takes a Squire ask the Referee to share them and their pony with the Knight's other players", async () => {
		game.user = { id: "alys", isGM: false, can: () => true };
		game.users = Object.assign([], { activeGM: {} });
		Actor.implementation.create = vi.fn(async (data) => {
			const made = actor({ id: `new${game.actors.length}`, name: data.name, type: data.type, system: data.system, ownership: { alys: 3 } });
			game.actors.push(made);
			return made;
		});
		const sir = knight("k1", { ownership: { alys: 3, ben: 3 } });
		game.actors = [sir];
		const ned = await takeSquire(sir);
		expect(askActiveGM).toHaveBeenCalledWith(`${SYSTEM_ID}.shareOwnership`, { fromId: "k1", actorIds: [ned.id, "new1"] }, expect.any(String));
	});

	it("tells a player a large Company takes no Squire, and asks the Referee", async () => {
		const sir = knight();
		game.actors = [sir];
		companyOf("a", "b", "c");

		game.user.isGM = false;
		expect(await takeSquire(sir)).toBeNull();
		expect(ui.notifications.warn).toHaveBeenCalledWith('squire.largeCompanyPlayer {"count":3}');

		game.user.isGM = true;
		confirmed = false;
		expect(await takeSquire(sir)).toBeNull();
		expect(confirmDialog).toHaveBeenCalledTimes(1);
		expect(Actor.implementation.create).not.toHaveBeenCalled();
	});

	it("lets a player take one in a Company of any size, unasked, where the Referee's setting says so", async () => {
		const sir = knight();
		game.actors = [sir];
		companyOf("a", "b", "c");
		anyCompany();
		game.user.isGM = false;

		expect(squireBarred(sir, 3)).toBe(false);
		const ned = await takeSquire(sir);
		expect(ned.system).toMatchObject({ isSquire: true, serves: sir.uuid });
		expect(ui.notifications.warn).not.toHaveBeenCalledWith(expect.stringMatching(/^squire\.largeCompany/));
		expect(confirmDialog).not.toHaveBeenCalled();

		// Off, as it is until the Referee turns it on, the Company's size bars them again.
		game.settings = { get: () => false };
		expect(squireBarred(sir, 3)).toBe(true);
		expect(squireBarred(sir, 2)).toBe(false);
	});

	// The book bars no NPC Knight from having a Squire, and p7's limit is on the Company, which they aren't of.
	it("rolls an NPC Knight a Squire, whatever the Company's size", async () => {
		const rival = knight("k3", { type: "npcKnight", ownership: { default: 0 } });
		game.actors = [rival];
		companyOf("a", "b", "c");
		const ned = await takeSquire(rival);
		expect(ned.system).toMatchObject({ isSquire: true, serves: rival.uuid });
		expect(rival.system.squire).toBe(ned.uuid);
		expect(confirmDialog).not.toHaveBeenCalled();
	});
});

describe("knightSquire", () => {
	it("refuses the Slain, as raising their VIG would bring them back", async () => {
		const ned = squire("s1", { slain: true });
		expect(await knightSquire(ned)).toBeNull();
		expect(confirmDialog).not.toHaveBeenCalled();
		expect(ned.update).not.toHaveBeenCalled();
		expect(ui.notifications.warn).toHaveBeenCalledWith('squire.slainKnighting {"name":"Squire s1"}');
	});

	it("says why they're asked before the question, when told", async () => {
		const ned = squire("s1", { virtues: { vig: { value: 7, max: 7 }, cla: { value: 7, max: 7 }, spi: { value: 7, max: 7 } } });
		confirmed = false;
		await knightSquire(ned, { note: "Legacy" });
		expect(confirmDialog.mock.calls[0][0].message).toEqual(["Legacy", 'squire.knightConfirm {"name":"Squire s1"}']);
	});

	it("lets their Knight go of them where this user may, and leaves a Knight they can't write to be read past", async () => {
		const virtues = { vig: { value: 7, max: 7 }, cla: { value: 7, max: 7 }, spi: { value: 7, max: 7 } };
		const sir = knight("k1", { system: { squire: "Actor.s1" }, isOwner: false });
		const ned = squire("s1", { serves: sir.uuid, virtues });
		game.actors = [sir, ned];
		expect(await knightSquire(ned)).not.toBeNull();
		expect(ned.system).toMatchObject({ isSquire: false, serves: "" });
		expect(sir.update).not.toHaveBeenCalled();
		// The old Knight's sheet still names them, but they're no Squire of theirs now.
		expect(servingSquire(sir)).toBeNull();
	});
});

describe("claimSquire, as a Squire dropped on a Knight's sheet does", () => {
	it("takes a Squire serving nobody, and writes both sides and both threads", async () => {
		const sir = knight();
		const ned = squire();
		game.actors = [sir, ned];
		expect(await claimSquire(sir, ned)).toBe(ned);
		expect(sir.system.squire).toBe(ned.uuid);
		expect(ned.system.serves).toBe(sir.uuid);
		expect(timelineSquireTaken).toHaveBeenCalledWith(sir, ned);
		expect(confirmDialog).not.toHaveBeenCalled();
	});

	it("moves a Squire from another Knight, who lets them go, and lets go the one this Knight had", async () => {
		const sir = knight("k1", { system: { squire: "Actor.s0" } });
		const before = squire("s0", { serves: "Actor.k1" });
		const other = knight("k2", { system: { squire: "Actor.s1" } });
		const ned = squire("s1", { serves: "Actor.k2" });
		game.actors = [sir, before, other, ned];

		expect(await claimSquire(sir, ned)).toBe(ned);
		expect(confirmDialog.mock.calls[0][0].message).toHaveLength(2);
		expect(sir.system.squire).toBe(ned.uuid);
		expect(ned.system.serves).toBe(sir.uuid);
		expect(other.system.squire).toBe("");
		expect(before.system.serves).toBe("");
	});

	it("changes nothing when asked and told no", async () => {
		const sir = knight();
		const other = knight("k2", { system: { squire: "Actor.s1" } });
		const ned = squire("s1", { serves: "Actor.k2" });
		game.actors = [sir, other, ned];
		confirmed = false;
		expect(await claimSquire(sir, ned)).toBeNull();
		expect(sir.update).not.toHaveBeenCalled();
		expect(other.update).not.toHaveBeenCalled();
	});

	it("won't let a player take a Squire from a Knight they don't own", async () => {
		game.user.isGM = false;
		const sir = knight();
		const other = knight("k2", { system: { squire: "Actor.s1" }, isOwner: false });
		const ned = squire("s1", { serves: "Actor.k2" });
		game.actors = [sir, other, ned];
		expect(await claimSquire(sir, ned)).toBeNull();
		expect(ui.notifications.warn).toHaveBeenCalledWith('squire.servesAnother {"name":"Squire s1","knight":"Sir k2"}');
		expect(sir.update).not.toHaveBeenCalled();
	});

	it("won't let a player take a Squire they don't own, as only one side could be written", async () => {
		game.user.isGM = false;
		const sir = knight();
		const ned = squire("s1", {}, { isOwner: false });
		game.actors = [sir, ned];
		expect(await claimSquire(sir, ned)).toBeNull();
		expect(ui.notifications.warn).toHaveBeenCalledWith('squire.notYours {"name":"Squire s1"}');
		expect(sir.update).not.toHaveBeenCalled();
	});

	it("holds a Knight who had no Squire to the Company's size, as taking one does", async () => {
		game.user.isGM = false;
		companyOf("a", "b", "c");
		const sir = knight();
		const ned = squire();
		game.actors = [sir, ned];
		expect(await claimSquire(sir, ned)).toBeNull();
		expect(sir.update).not.toHaveBeenCalled();
	});

	it("refuses the Slain", async () => {
		const sir = knight();
		expect(await claimSquire(sir, squire("s1", { slain: true }))).toBeNull();
		expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
	});

	it("gives an NPC Knight a Squire, whatever the Company's size", async () => {
		companyOf("a", "b", "c");
		const rival = knight("k3", { type: "npcKnight" });
		const ned = squire();
		game.actors = [rival, ned];
		expect(await claimSquire(rival, ned)).toBe(ned);
		expect(rival.system.squire).toBe(ned.uuid);
		expect(ned.system.serves).toBe(rival.uuid);
		expect(confirmDialog).not.toHaveBeenCalled();
	});

	it("gives the Squire the Knight's players when the Referee does it", async () => {
		const sir = knight();
		const ned = squire("s1", {}, { ownership: { default: 0 } });
		game.actors = [sir, ned];
		await claimSquire(sir, ned);
		expect(ned.update).toHaveBeenCalledWith({ "system.serves": sir.uuid, ownership: { default: 0, alys: 3 } });
	});

	it("hands nothing on when a player does it", async () => {
		game.user.isGM = false;
		const sir = knight();
		const ned = squire("s1", {}, { ownership: { default: 0 } });
		game.actors = [sir, ned];
		await claimSquire(sir, ned);
		expect(ned.update).toHaveBeenCalledWith({ "system.serves": sir.uuid });
	});
});

describe("dismissSquire", () => {
	/** A Knight and the Squire who serves them. */
	const pair = (system = {}, extra = {}) => {
		const sir = knight("k1", { system: { squire: "Actor.s1" } });
		const ned = squire("s1", { serves: sir.uuid, ...system }, extra);
		game.actors = [sir, ned];
		return { sir, ned };
	};
	const asked = () => confirmDialog.mock.calls.at(-1)[0];

	beforeEach(() => confirmDialog.mockClear());

	it("asks first, saying what it does and that dragging them onto the sheet takes them back", async () => {
		const { sir, ned } = pair();
		expect(await dismissSquire(sir)).toBe(true);
		expect(asked().title).toBe("squire.dismissTitle");
		expect(asked().message).toEqual([
			'squire.dismissConfirm {"name":"Squire s1","knight":"Sir k1"}',
			'squire.dismissBack {"name":"Squire s1","knight":"Sir k1"}'
		]);
		expect(sir.system.squire).toBe("");
		expect(ned.system.serves).toBe("");
	});

	it("changes nothing when told no", async () => {
		const { sir, ned } = pair();
		confirmed = false;
		expect(await dismissSquire(sir)).toBe(false);
		expect(sir.update).not.toHaveBeenCalled();
		expect(ned.update).not.toHaveBeenCalled();
	});

	it("tells a player only the Referee could bring back a Squire they don't own", async () => {
		game.user.isGM = false;
		game.users = Object.assign([{ id: "alys", isGM: false }], { activeGM: {} });
		const { sir } = pair({}, { isOwner: false });
		await dismissSquire(sir);
		expect(asked().message[1]).toMatch(/^squire\.dismissBackReferee /);
	});

	it("tells a player the same in a Company too large for Squires, and why", async () => {
		game.user.isGM = false;
		companyOf("a", "b", "c");
		const { sir } = pair();
		await dismissSquire(sir);
		expect(asked().message.slice(1)).toEqual(['squire.largeCompanyHint {"count":3}', expect.stringMatching(/^squire\.dismissBackReferee /)]);
	});

	it("says nothing of the Company's size where the Referee's setting lets any Company take Squires", async () => {
		game.user.isGM = false;
		companyOf("a", "b", "c");
		anyCompany();
		const { sir } = pair();
		await dismissSquire(sir);
		expect(asked().message.slice(1)).toEqual([expect.stringMatching(/^squire\.dismissBack /)]);
	});

	it("leaves the Referee the drag in a Company that large, as they may grant one anyway", async () => {
		companyOf("a", "b", "c");
		const { sir } = pair();
		await dismissSquire(sir);
		expect(asked().message.slice(1)).toEqual(['squire.largeCompanyHint {"count":3}', expect.stringMatching(/^squire\.dismissBack /)]);
	});

	it("promises no way back for the Slain, who serve nobody", async () => {
		const { sir } = pair({ slain: true });
		await dismissSquire(sir);
		expect(asked().message).toHaveLength(1);
	});

	it("only tidies a link to a Squire who's gone, without asking", async () => {
		const sir = knight("k1", { system: { squire: "Actor.gone" } });
		game.actors = [sir];
		expect(await dismissSquire(sir)).toBe(true);
		expect(confirmDialog).not.toHaveBeenCalled();
		expect(sir.system.squire).toBe("");
	});
});

describe("releaseSquire", () => {
	it("parts them from the Knight's sheet, both sides", async () => {
		const sir = knight("k1", { system: { squire: "Actor.s1" } });
		const ned = squire("s1", { serves: sir.uuid });
		game.actors = [sir, ned];
		await releaseSquire(sir);
		expect(sir.system.squire).toBe("");
		expect(ned.system.serves).toBe("");
	});

	it("parts them from the Squire's sheet, both sides", async () => {
		const sir = knight("k1", { system: { squire: "Actor.s1" } });
		const ned = squire("s1", { serves: sir.uuid });
		game.actors = [sir, ned];
		await releaseSquire(ned);
		expect(ned.system.serves).toBe("");
		expect(sir.system.squire).toBe("");
	});

	it("asks the active GM to clear the side this user can't write, so the Squire serves nobody", async () => {
		game.user.isGM = false;
		game.users = { activeGM: {} };
		const sir = knight("k1", { system: { squire: "Actor.s1" } });
		const ned = squire("s1", { serves: sir.uuid }, { isOwner: false });
		game.actors = [sir, ned];
		expect(await releaseSquire(sir)).toBe(true);
		expect(sir.system.squire).toBe("");
		expect(ned.update).not.toHaveBeenCalled();
		expect(askActiveGM).toHaveBeenCalledWith(`${SYSTEM_ID}.releaseSquire`, { actorId: "k1", linkedId: "s1" }, expect.any(String));
	});

	it("says the Referee is needed when there's none to ask", async () => {
		game.user.isGM = false;
		game.users = { activeGM: null };
		const sir = knight("k1", { system: { squire: "Actor.s1" } });
		const ned = squire("s1", { serves: sir.uuid }, { isOwner: false });
		game.actors = [sir, ned];
		expect(await releaseSquire(sir)).toBe(false);
		expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining("squire.releaseNeedsReferee"));
	});

	it("has the Referee part them only for a player who owns one side, and only the links they hold to each other", async () => {
		const sir = knight("k1", { system: { squire: "" } });
		const ned = squire("s1", { serves: sir.uuid });
		const other = knight("k2", { system: { squire: "Actor.s9" } });
		game.actors = Object.assign([sir, ned, other], { get: (id) => game.actors.find((one) => one.id === id) });
		Actor.implementation.updateDocuments = vi.fn(async () => []);
		expect(await onReleaseQuery({ actorId: "k1", linkedId: "s1" }, { user: { id: "ben" } })).toBe(false);
		expect(await onReleaseQuery({ actorId: "k2", linkedId: "k1" }, { user: { id: "alys" } })).toBe(false);
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
		expect(await onReleaseQuery({ actorId: "k1", linkedId: "s1" }, { user: { id: "alys" } })).toBe(true);
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith([{ _id: "s1", "system.serves": "" }]);
	});
});

describe("sharing what a player made, as the Referee would have", () => {
	const withGet = (...actors) => Object.assign(actors, { get: (id) => actors.find((one) => one.id === id) });

	beforeEach(() => {
		Actor.implementation.updateDocuments = vi.fn(async () => []);
	});

	it("gives a Domain's Circle a look, as well as the ruler's players", () => {
		const sir = knight("k1", { ownership: { default: 0, alys: 3 } });
		const moss = knight("k2", { ownership: { default: 0, ben: 3 } });
		expect(domainOwnership(sir, [moss])).toEqual({ default: 0, alys: 3, ben: 2 });
	});

	// The user's ask, 2026-12-28: a Domain follows its ruler, so whoever can look at the Knight can look at it.
	it("carries what everybody has of the ruler on to their Domain", () => {
		const moss = knight("k2", { ownership: { default: 2, ben: 3 } });
		expect(domainOwnership(knight("k1", { ownership: { default: 2, alys: 3 } }), [moss])).toEqual({ default: 2, alys: 3, ben: 2 });
		expect(domainOwnership(knight("k1", { ownership: { default: 3 } }), [])).toEqual({ default: 3 });
	});

	it("shares only what the asker owns and belongs with a Knight they own, as far as the Knight is shared", async () => {
		const sir = knight("k1", { ownership: { alys: 3, ben: 3 }, system: { squire: "Actor.s1", steed: "Actor.h1" } });
		const ned = squire("s1", { serves: "Actor.k1", steed: "Actor.p1" }, { ownership: { alys: 3 } });
		const pony = actor({ id: "p1", name: "Pony", type: "npc", ownership: { alys: 3 } });
		const stray = actor({ id: "x1", name: "Stray", type: "npc", ownership: { alys: 3 } });
		const hound = actor({ id: "b1", name: "Hound", type: "npc", ownership: { alys: 3 } });
		hound.flags = { [SYSTEM_ID]: { companionOf: "s1" } };
		game.actors = withGet(sir, ned, pony, stray, hound);
		const alys = { user: { id: "alys" } };
		expect(await onShareQuery({ fromId: "k1", actorIds: ["s1", "x1"] }, alys)).toBe(false);
		expect(await onShareQuery({ fromId: "k1", actorIds: ["s1"] }, { user: { id: "cara" } })).toBe(false);
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
		expect(await onShareQuery({ fromId: "k1", actorIds: ["s1", "p1"] }, alys)).toBe(true);
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith([
			{ _id: "s1", ownership: { alys: 3, ben: 3 } },
			{ _id: "p1", ownership: { alys: 3, ben: 3 } }
		]);
		// Whoever follows their Squire is shared with them, so a hound doesn't have all three refused.
		expect(await onShareQuery({ fromId: "k1", actorIds: ["s1", "p1", "b1"] }, alys)).toBe(true);
		expect(Actor.implementation.updateDocuments.mock.calls.at(-1)[0]).toContainEqual({ _id: "b1", ownership: { alys: 3, ben: 3 } });
		// Once they serve somebody else, their hound is none of this Knight's.
		ned.system.serves = "Actor.k9";
		expect(await onShareQuery({ fromId: "k1", actorIds: ["b1"] }, alys)).toBe(false);
	});

	it("shares a Warband with its Domain's players, and a Domain with its Circle's", async () => {
		const ashford = actor({ id: "d1", name: "Ashford", type: "domain", ownership: { alys: 3, ben: 2 }, system: { council: { circle: ["k2"] } } });
		const band = actor({ id: "w1", name: "Bandits", type: "npc", ownership: { alys: 3 } });
		band.flags = { [SYSTEM_ID]: { musteredBy: "d1" } };
		const sir = knight("k1", { ownership: { alys: 3 }, system: { domain: "Actor.d1" } });
		const moss = knight("k2", { ownership: { cara: 3 } });
		game.actors = withGet(ashford, band, sir, moss);
		const alys = { user: { id: "alys" } };
		expect(await onShareQuery({ fromId: "d1", actorIds: ["w1"] }, alys)).toBe(true);
		expect(Actor.implementation.updateDocuments).toHaveBeenLastCalledWith([{ _id: "w1", ownership: { alys: 3, ben: 2 } }]);
		expect(await onShareQuery({ fromId: "k1", actorIds: ["d1"] }, alys)).toBe(true);
		expect(Actor.implementation.updateDocuments).toHaveBeenLastCalledWith([{ _id: "d1", ownership: { alys: 3, ben: 2, cara: 2 } }]);
	});

	it("brings what a player made up to the Knight's default, as the Referee's copy has it", async () => {
		const sir = knight("k1", { ownership: { default: 1, alys: 3 }, system: { steed: "Actor.h1" } });
		const bayard = actor({ id: "h1", name: "Bayard", type: "npc", uuid: "Actor.h1", ownership: { default: 0, alys: 3 } });
		game.actors = withGet(sir, bayard);
		expect(await onShareQuery({ fromId: "k1", actorIds: ["h1"] }, { user: { id: "alys" } })).toBe(true);
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith([{ _id: "h1", ownership: { default: 1, alys: 3 } }]);
	});

	// The user's ask, 2026-12-28: whoever can look at a Knight can look at their steed and Squire.
	it("gives one who was already in the world the table's look at their Knight, and no more than a look", async () => {
		const sir = knight("k1", { ownership: { default: 3, alys: 3, ben: 3 }, system: { steed: "Actor.h1" } });
		const bayard = actor({ id: "h1", name: "Bayard", type: "npc", uuid: "Actor.h1", ownership: { default: 0, alys: 3 } });
		game.actors = withGet(sir, bayard);
		expect(await onShareQuery({ fromId: "k1", actorIds: ["h1"], taken: true }, { user: { id: "alys" } })).toBe(true);
		expect(Actor.implementation.updateDocuments).toHaveBeenLastCalledWith([{ _id: "h1", ownership: { default: 2, alys: 3, ben: 3 } }]);
		sir.ownership.default = 1;
		expect(await onShareQuery({ fromId: "k1", actorIds: ["h1"], taken: true }, { user: { id: "alys" } })).toBe(true);
		expect(Actor.implementation.updateDocuments).toHaveBeenLastCalledWith([{ _id: "h1", ownership: { default: 1, alys: 3, ben: 3 } }]);
	});

	it("asks nothing of the Referee for a GM, or where nobody more would see it", async () => {
		const sir = knight("k1", { ownership: { alys: 3 } });
		const pony = actor({ id: "p1", name: "Pony", type: "npc", ownership: { alys: 3 } });
		expect(await shareMade([pony], sir)).toBe(true);
		game.user.isGM = false;
		expect(await shareMade([pony], sir)).toBe(true);
		expect(askActiveGM).not.toHaveBeenCalled();
	});
});

// The user's call: a pony nobody has named is renamed for real when its Squire is.
describe("a Squire's pony follows their name", () => {
	/** The pony's name as the stood-in wording makes one. */
	const ponyOf = (name) => `squire.pony ${JSON.stringify({ name })}`;
	/** What the rename writes: the name, and that it was given here. */
	const FLAG = `flags.${SYSTEM_ID}.ponyName`;
	const renamedTo = (name) => ({ name: ponyOf(name), [FLAG]: ponyOf(name) });
	/** Put a pony under a name given here, as the system would. */
	const give = (one, name) => Object.assign(one, { name, flags: { [SYSTEM_ID]: { ponyName: name } } });
	let rename;
	let noel;
	let pony;

	/** Who is at the table: `me` is this client's user, and `gm` whether the active GM is this client. */
	function table({ me = "alys", gm = false, gmOn = true } = {}) {
		const users = [{ id: "alys", isGM: false }, { id: "ben", isGM: false }, { id: "gm", isGM: true }].map((user) => ({ ...user, isSelf: user.id === me }));
		game.users = Object.assign(users, { get: (id) => users.find((user) => user.id === id), activeGM: gmOn ? { ...users[2], isSelf: gm || me === "gm" } : null });
		game.user = game.users.get(me);
	}

	beforeEach(() => {
		globalThis.Hooks = { on: (name, fn) => name === "updateActor" && (rename = fn) };
		registerPonyNames();
		pony = give(actor({ id: "p1", type: "npc" }), ponyOf("Squire to Eve"));
		// Alys owns it; Ben doesn't.
		pony.canUserModify = (user) => user.isGM || user.id === "alys";
		noel = squire("s1", { steed: pony.uuid });
		noel.name = "Noel";
		game.actors = [noel, pony];
		Actor.implementation.updateDocuments = vi.fn(async () => []);
		table();
	});

	afterEach(() => delete globalThis.Hooks);

	it("renames a pony nobody has named, on the renamer's own client", () => {
		rename(noel, { name: "Noel" }, {}, "alys");
		expect(pony.update).toHaveBeenCalledWith(renamedTo("Noel"));
	});

	it("renames the Token it would be placed with, unless that has a name of its own", () => {
		pony.prototypeToken = { name: pony.name };
		rename(noel, { name: "Noel" }, {}, "alys");
		expect(pony.update).toHaveBeenLastCalledWith({ ...renamedTo("Noel"), "prototypeToken.name": ponyOf("Noel") });
		pony.name = ponyOf("Squire to Eve");
		pony.prototypeToken = { name: "A grey pony" };
		rename(noel, { name: "Noel" }, {}, "alys");
		expect(pony.update).toHaveBeenLastCalledWith(renamedTo("Noel"));
	});

	it("writes it once: the other clients leave it to the renamer's", () => {
		table({ me: "ben" });
		rename(noel, { name: "Noel" }, {}, "alys");
		table({ me: "gm" });
		rename(noel, { name: "Noel" }, {}, "alys");
		expect(pony.update).not.toHaveBeenCalled();
	});

	it("has the active GM write a pony the renamer can't", () => {
		rename(noel, { name: "Noel" }, {}, "ben");
		expect(pony.update).not.toHaveBeenCalled();
		table({ me: "gm" });
		rename(noel, { name: "Noel" }, {}, "ben");
		expect(pony.update).toHaveBeenCalledWith(renamedTo("Noel"));
	});

	it("leaves it where the renamer can't write it and no GM is on", () => {
		table({ me: "ben", gmOn: false });
		rename(noel, { name: "Noel" }, {}, "ben");
		expect(pony.update).not.toHaveBeenCalled();
	});

	it("keeps a name somebody gave the pony, though it reads as a given one does", async () => {
		for (const name of ["Biscuit", ponyOf("Old Tom")]) {
			pony.name = name;
			rename(noel, { name: "Noel" }, {}, "alys");
			await renameSquirePonies();
			expect(steedNameShown(noel, pony)).toBe(name);
		}
		expect(pony.update).not.toHaveBeenCalled();
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
	});

	it("shows a pony nobody has named by its Squire's name now, before it's renamed", () => {
		expect(steedNameShown(noel, pony)).toBe(ponyOf("Noel"));
	});

	it("does nothing for a pony named for them already, a change that isn't a rename, or somebody who isn't a Squire", () => {
		give(pony, ponyOf("Noel"));
		rename(noel, { name: "Noel" }, {}, "alys");
		give(pony, ponyOf("Squire to Eve"));
		rename(noel, { system: { virtues: { vig: { value: 3 } } } }, {}, "alys");
		const sir = knight("k1", { system: { steed: pony.uuid } });
		rename(sir, { name: "Sir Noel" }, {}, "alys");
		rename(pony, { name: "Biscuit" }, {}, "alys");
		expect(pony.update).not.toHaveBeenCalled();
	});

	// The user's call: a Squire still named for their Knight has no name of their own, so their pony is their Knight's Squire's.
	describe("for a Squire still named for their Knight", () => {
		/** The Squire's old name, and whose Squire's the pony then is, as the stood-in wording makes them. */
		const namedFor = (knightName) => `squire.name ${JSON.stringify({ knight: knightName })}`;
		const ofKnight = (knightName) => `squire.ofKnight ${JSON.stringify({ knight: knightName })}`;
		let eve;

		beforeEach(() => {
			eve = knight("k1", { system: { squire: noel.uuid } });
			eve.name = "Eve";
			noel.name = namedFor("Eve");
			noel.system.serves = eve.uuid;
			give(pony, ponyOf(namedFor("Eve")));
			game.actors = [eve, noel, pony];
		});

		it("names the pony their Knight's Squire's", () => {
			rename(noel, { name: noel.name }, {}, "alys");
			expect(pony.update).toHaveBeenCalledWith(renamedTo(ofKnight("Eve")));
		});

		it("follows the Knight's name as it is now, and their renaming", () => {
			eve.name = "Evelyn";
			rename(eve, { name: "Evelyn" }, {}, "alys");
			expect(pony.update).toHaveBeenCalledWith(renamedTo(ofKnight("Evelyn")));
		});

		it("takes the Knight from the Squire's name where they serve nobody now", () => {
			noel.system.serves = "";
			rename(noel, { name: noel.name }, {}, "alys");
			expect(pony.update).toHaveBeenCalledWith(renamedTo(ofKnight(JSON.stringify({ knight: "Eve" }))));
		});

		it("leaves a named Squire's pony alone when their Knight is renamed", () => {
			noel.name = "Noel";
			give(pony, ponyOf("Noel"));
			rename(eve, { name: "Evelyn" }, {}, "alys");
			expect(pony.update).not.toHaveBeenCalled();
		});

		it("is caught up with the rest", async () => {
			await renameSquirePonies();
			expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith([{ _id: "p1", ...renamedTo(ofKnight("Eve")) }]);
		});
	});

	it("catches up every such pony in a world, once, leaving named ones and those this user can't write", async () => {
		const biscuit = actor({ id: "p2", name: "Biscuit", type: "npc" });
		biscuit.canUserModify = () => true;
		const locked = give(actor({ id: "p3", type: "npc" }), ponyOf("Squire to Ann"));
		locked.canUserModify = () => false;
		const tam = squire("s2", { steed: biscuit.uuid });
		const wat = squire("s3", { steed: locked.uuid });
		game.actors = [noel, pony, tam, biscuit, wat, locked, knight("k1")];
		await renameSquirePonies();
		expect(Actor.implementation.updateDocuments).toHaveBeenCalledWith([{ _id: "p1", ...renamedTo("Noel") }]);

		give(pony, ponyOf("Noel"));
		Actor.implementation.updateDocuments.mockClear();
		await renameSquirePonies();
		expect(Actor.implementation.updateDocuments).not.toHaveBeenCalled();
	});
});

describe("Squires in Any Company, the Referee's setting", () => {
	/** @type {Record<string, Function>} */
	let hooks;
	const third = () => knight("c", { ownership: { c: 3 } });

	beforeEach(() => {
		hooks = {};
		globalThis.Hooks = { on: (name, fn) => { hooks[name] = fn; } };
		const users = ["a", "b", "c"].map((id) => ({ id, isGM: false }));
		game.users = Object.assign(users, { activeGM: { isSelf: true } });
		knights = ["a", "b"].map((id) => knight(id, { ownership: { [id]: 3 } }));
		game.actors = [...knights, squire("s1", { serves: "Actor.a" })];
		// Counted at 2 Knights, with a Squire among them.
		watchCompanySize();
	});

	afterEach(() => delete globalThis.Hooks);

	it("is a world setting, off until the Referee turns it on, that draws the open Knight sheets again", () => {
		game.settings = { register: vi.fn() };
		registerSquiresAnyCompany();
		const [scope, key, config] = game.settings.register.mock.calls[0];
		expect([scope, key]).toEqual([SYSTEM_ID, "squiresAnyCompany"]);
		expect(config).toMatchObject({ scope: "world", config: true, type: Boolean, default: false });
		knights[0].sheet.rendered = true;
		config.onChange();
		expect(knights[0].sheet.render).toHaveBeenCalled();
		expect(knights[1].sheet.render).not.toHaveBeenCalled();
	});

	it("tells the Referee when the Company outgrows its Squires, as the book keeps them to 2 Knights or fewer", async () => {
		const joined = third();
		knights.push(joined);
		await hooks.createActor(joined);
		expect(postCard).toHaveBeenCalledWith(null, "report", expect.objectContaining({
			title: "squire.largeTitle",
			tagline: `squire.companyGrew.tagline ${JSON.stringify({ count: 3 })}`,
			hint: "squire.companyGrew.hint"
		}), { mode: "gm" });
	});

	it("lists each Squire with the Knight they serve, said once where their name says it already", async () => {
		const toA = `squire.name ${JSON.stringify({ knight: "Sir a" })}`;
		game.actors.push(squire("s2"), squire("s3", { serves: "Actor.a" }, { name: toA }));
		const joined = third();
		knights.push(joined);
		await hooks.createActor(joined);
		expect(postCard.mock.calls[0][2].entries).toEqual([
			{ name: "Squire s1", pursuit: toA },
			{ name: "Squire s2", pursuit: "squire.companyGrew.servesNobody" },
			{ name: toA, pursuit: null }
		]);
	});

	it("counts a Knight the Referee adds, whom no player owns, once they're added and while they live", async () => {
		const spare = knight("c", { ownership: { default: 0 } });
		knights.push(spare);
		await hooks.createActor(spare);
		expect(postCard).not.toHaveBeenCalled();
		// Slain, they count for nobody.
		spare.flags = { [SYSTEM_ID]: { companyKnight: true } };
		spare.system.slain = true;
		await hooks.updateActor(spare, { flags: { [SYSTEM_ID]: { companyKnight: true } } });
		expect(postCard).not.toHaveBeenCalled();
		spare.system.slain = false;
		await hooks.updateActor(spare, { system: { slain: false } });
		expect(postCard).toHaveBeenCalledTimes(1);
		// Taken off again, the Company is 2 once more, so adding them back tells the Referee afresh.
		spare.flags = {};
		await hooks.updateActor(spare, { flags: { [SYSTEM_ID]: { "-=companyKnight": null } } });
		spare.flags = { [SYSTEM_ID]: { companyKnight: true } };
		await hooks.updateActor(spare, { flags: { [SYSTEM_ID]: { companyKnight: true } } });
		expect(postCard).toHaveBeenCalledTimes(2);
	});

	it("tells them nothing of it once any Company may take Squires", async () => {
		anyCompany();
		const joined = third();
		knights.push(joined);
		await hooks.createActor(joined);
		expect(postCard).not.toHaveBeenCalled();
	});
});
