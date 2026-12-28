import { oncePerKey } from "../rules/queue.js";
import { askActiveGMOrWarn } from "../ask-gm-warn.js";
import { gmAsker } from "../gm-asker.js";
import { COMPANION_FLAG, linkedActor, madeLinked, madeOwnership, registerShareQuery, servingSquire, shareMade, sharedOwnership, writesAfter } from "./belonging.js";
import { confirmDialog } from "../apps/ui.js";
import { postCard, t } from "../chat/cards.js";
import {
	CHOOSING_FLAG,
	KNIGHTING_GAIN_ROLL,
	PONY_NAME_FLAG,
	SQUIRE_EQUIPMENT,
	SQUIRE_GUARD,
	SQUIRE_IMAGE,
	SQUIRE_VIRTUE_ROLL,
	companyBarsSquire,
	companySize,
	isPonyUnnamed,
	knightInSquireName,
	knightedLooks,
	knightedVirtues,
	outgrewSquires,
	ponySystem,
	squireEquipment,
	squireItems,
	squireSystem
} from "../rules/squires.js";
import { rollKnightName } from "../rules/knight-names.js";
import { escapeHTML } from "../rules/text.js";
import { VIRTUES } from "../rules/virtues.js";
import { SYSTEM_ID } from "../system-id.js";
import { read } from "../client-settings.js";
import { changesRiding, companyKnights, inCompany, ridesByHand, servesNpcKnight, worldKnights } from "./knights.js";
import { SOLO_CHANGED_HOOK, isSolo } from "./solo.js";
import { timelineKnighted, timelineSquireTaken } from "./timeline-events.js";
import { rollSquireDetail } from "./blog-tables.js";
import { FOLLOWER_FLAG } from "./property.js";
import { rollScar } from "./scars.js";
import { isKnight } from "../rules/knight-types.js";
import { registerQuery } from "../queries.js";

/**
 * @returns {number} Knights in the Company: one for each player who owns a Knight, so a fallen Knight and their heir
 *   count once, and one for each living Knight the Referee added whom no player owns. Played alone, each living Knight
 *   riding with the Company counts, as the Referee owns them all.
 */
export function companyKnightCount() {
	if (isSolo()) {
		const riding = worldKnights((actor) => inCompany(actor) && !actor.system.slain);
		return companySize(riding.map((actor) => ({ isSquire: Boolean(actor.system.isSquire), players: [actor.id] })));
	}
	const players = game.users.filter((user) => !user.isGM);
	// An NPC Knight a player holds, such as a rival they run for the Referee, isn't one of the Company.
	return companySize(companyKnights().map((actor) => {
		const owners = players.filter((user) => actor.testUserPermission(user, "OWNER")).map((user) => user.id);
		// One the Referee added, with no player to count them by, is counted for themselves.
		const alone = ridesByHand(actor) && !actor.system.slain;
		return { isSquire: Boolean(actor.system.isSquire), players: alone ? [actor.id] : owners };
	}));
}

/** The world setting that lets a Knight take a Squire whatever the Company's size. */
export const SQUIRES_ANY_COMPANY_SETTING = "squiresAnyCompany";

/** @returns {boolean} Whether the Referee lets a Company of any size take Squires. */
export const allowsSquiresAnyCompany = () => read(SQUIRES_ANY_COMPANY_SETTING, false) === true;

/**
 * Whether the Company's size keeps a Knight from taking a Squire (p7), which
 * the Referee can lift for the whole world.
 * @param {Actor} knight
 * @param {number} count Knights in the Company, not counting Squires.
 * @returns {boolean}
 */
export const squireBarred = (knight, count) => !allowsSquiresAnyCompany() && companyBarsSquire(knight, count);

/** Draw every open Knight sheet again, as their Squire hint and button follow the Company's size and that setting. */
function redrawKnightSheets() {
	for (const actor of worldKnights()) if (actor.sheet?.rendered) actor.sheet.render();
}

/** Register the setting. Called during init. */
export function registerSquiresAnyCompany() {
	game.settings.register(SYSTEM_ID, SQUIRES_ANY_COMPANY_SETTING, {
		name: "bastionland.squire.anyCompany.setting.name",
		hint: "bastionland.squire.anyCompany.setting.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: false,
		onChange: redrawKnightSheets
	});
}

/** The Company's size when last counted, kept fresh by watchCompanySize. */
let lastCompanyCount = 0;

/** @returns {number} The Company's size when last counted, cheap enough for every sheet render. */
export const companySizeNow = () => lastCompanyCount;

/**
 * Recount the Company after a Knight is created, deleted, Knighted or handed
 * to another player. Open Knight sheets are redrawn when the count changes,
 * since their Squire hint shows it. If the Company grew past 2 Knights while Squires remain, whisper
 * the GMs, since only small Companies may keep them (p7). Whether the Squires
 * stay is the Referee's call, so nothing else changes.
 * @returns {Promise<ChatMessage|null>}
 */
async function recountCompany() {
	const before = lastCompanyCount;
	lastCompanyCount = companyKnightCount();
	if (before !== lastCompanyCount) redrawKnightSheets();
	// Where the Referee lets any Company take Squires, growing past 2 Knights is nothing to tell them of.
	if (allowsSquiresAnyCompany() || !outgrewSquires(before, lastCompanyCount) || !game.users.activeGM?.isSelf) return null;
	// An NPC Knight's Squire is the Referee's, not the Company's.
	const squires = worldKnights((actor) => actor.system.isSquire && !servesNpcKnight(actor));
	if (!squires.length) return null;
	return postCard(null, "report", {
		icon: "fa-solid fa-people-group",
		title: t("squire.largeTitle"),
		tagline: t("squire.companyGrew.tagline", { count: lastCompanyCount }),
		entries: squires.map((squire) => ({ name: squire.name, pursuit: whomServed(squire) })),
		hint: t("squire.companyGrew.hint")
	}, { mode: "gm" });
}

/**
 * @param {Actor} squire
 * @returns {string|null} Whose Squire they are, for beside their name; null where an unnamed Squire's name says it already.
 */
function whomServed(squire) {
	const master = linkedActor(squire.system.serves);
	if (!master) return t("squire.companyGrew.servesNobody");
	const said = t("squire.name", { knight: master.name });
	return said === squire.name ? null : said;
}

/**
 * @param {Actor} actor
 * @param {object} [changes] An update's changes; none for a creation or deletion.
 * @returns {boolean} Whether the change could alter the Company's size.
 */
const changesCompany = (actor, changes) => isKnight(actor) && (!changes || changesRiding(changes));

/** Count the Company once the world is ready, then recount it as Knights come and go. */
export function watchCompanySize() {
	lastCompanyCount = companyKnightCount();
	Hooks.on("createActor", (actor) => changesCompany(actor) && recountCompany());
	Hooks.on("updateActor", (actor, changes) => changesCompany(actor, changes) && recountCompany());
	Hooks.on("deleteActor", (actor) => changesCompany(actor) && recountCompany());
	Hooks.on(SOLO_CHANGED_HOOK, () => recountCompany());
}

/**
 * The world setup step that names each pony nobody has named for the Squire
 * who rides it, as that Squire is called now. Squires were once made as
 * "Squire to Eve", and a pony made then still said so after its Squire was named.
 * Each keeps the name it's given (PONY_NAME_FLAG), so one somebody names later is left alone.
 */
export const SQUIRE_PONY_NAMES_STEP = "squirePonyNamesKept";

/**
 * Whose a Squire's pony is said to be. The Squire's, by their name; but one
 * still named for their Knight, as Squires once were made, has no name of
 * their own, and "Squire to Eve’s Pony" is a mouthful: theirs is Eve’s
 * Squire’s. The Knight is named as they're called now, or, where the Squire
 * serves nobody any more, as the Squire's name has them.
 * @param {Actor} squire
 * @returns {string} "Noel", or "Eve’s Squire".
 */
export function ponyRider(squire) {
	const named = knightInSquireName(squire.name, t("squire.name"));
	if (!named) return squire.name;
	return t("squire.ofKnight", { knight: linkedActor(squire.system.serves)?.name ?? named });
}

/**
 * @param {Actor} squire
 * @param {Actor} pony The steed they ride.
 * @returns {boolean} Whether nobody has named it, so it goes by whose it is.
 */
export const ponyUnnamed = (squire, pony) => isPonyUnnamed(pony.name, pony.getFlag?.(SYSTEM_ID, PONY_NAME_FLAG), [squire.name, ponyRider(squire)], { pony: t("squire.pony"), squire: t("squire.name") });

/**
 * What a sheet calls the steed somebody rides: its own name, or, for a
 * Squire's pony nobody has named, whose it is now.
 * @param {Actor} rider
 * @param {Actor} steed
 * @returns {string}
 */
export const steedNameShown = (rider, steed) => (rider.system.isSquire && ponyUnnamed(rider, steed) ? t("squire.pony", { name: ponyRider(rider) }) : steed.name);

/**
 * A Squire's pony that should go by another name: one still under a name it
 * was given here, which says only whose it is, where that isn't whose it is now
 * (ponyRider). A pony somebody has named keeps its name (ponyUnnamed). One
 * named right already, but not yet known to be named here, has that kept.
 * Foundry leaves a renamed actor's Token under the old name, so the Token it
 * would be placed with is renamed too, where it still went by the pony's.
 * @param {Actor} squire
 * @returns {{pony: Actor, change: object}|null} The pony, and the update that renames it.
 */
function ponyToRename(squire) {
	if (!isKnight(squire) || !squire.system.isSquire || squire.pack) return null;
	const pony = linkedActor(squire.system.steed);
	if (!pony || pony.pack || !ponyUnnamed(squire, pony)) return null;
	const name = t("squire.pony", { name: ponyRider(squire) });
	const kept = { [`flags.${SYSTEM_ID}.${PONY_NAME_FLAG}`]: name };
	if (name === pony.name) return pony.getFlag?.(SYSTEM_ID, PONY_NAME_FLAG) === name ? null : { pony, change: kept };
	return { pony, change: { name, ...kept, ...(pony.prototypeToken?.name === pony.name ? { "prototypeToken.name": name } : {}) } };
}

/**
 * Keep a Squire's pony named for them: rename the Squire and a pony nobody has
 * named is renamed with them, as is the pony of a Squire with no name of their
 * own when their Knight is renamed. Every client hears of the rename and one writes
 * the pony: the renamer's own where they may change it, else the active GM's.
 * With neither, the sheets still show it by the Squire's name (steedNameShown).
 * Called during init.
 */
export function registerPonyNames() {
	Hooks.on("updateActor", (actor, changes, _options, userId) => {
		if (typeof changes.name !== "string") return;
		// The Squire renamed, or the Squire of the Knight renamed.
		const due = ponyToRename(actor.system?.isSquire ? actor : servingSquire(actor, { living: false }));
		if (!due || !writesAfter(userId, due.pony)) return;
		due.pony.update(due.change).catch((error) => console.error(`${SYSTEM_ID} | Couldn't rename ${due.pony.uuid}`, error));
	});
}

/**
 * A world setup step: every pony still under a name it was made with is named
 * for its Squire as they're called now, or as their Knight's Squire where
 * they have no name of their own. One this user can't write is left.
 * @returns {Promise<void>}
 */
export async function renameSquirePonies() {
	const changes = new Map();
	for (const squire of worldKnights()) {
		const due = ponyToRename(squire);
		if (due?.pony.canUserModify(game.user, "update")) changes.set(due.pony.id, { _id: due.pony.id, ...due.change });
	}
	if (changes.size) await Actor.implementation.updateDocuments([...changes.values()]);
}

/**
 * Only small Companies may take Squires (p7), but the Referee may bend that:
 * a player is told so, and the Referee asked. Nobody is, where the Referee
 * lets a Company of any size take them.
 * @param {Actor} knight The Knight to be given one.
 * @returns {Promise<boolean>} Whether a Knight may be given a Squire.
 */
async function squireAllowed(knight) {
	const count = companyKnightCount();
	if (!squireBarred(knight, count)) return true;
	if (!game.user.isGM) {
		ui.notifications.warn(t("squire.largeCompanyPlayer", { count }));
		return false;
	}
	return confirmDialog({
		title: t("squire.largeTitle"),
		icon: "fa-solid fa-people-group",
		message: t("squire.largeCompany", { count })
	});
}

/**
 * Make a Squire already in the world this Knight's (p7), as dropping them on
 * the Knight's sheet does. The Knight they served lets them go, and a Squire
 * this Knight had before is let go, so no Squire serves two Knights and no
 * Knight keeps two. A Knight who had none is held to the Company's size, as
 * taking a new Squire is. Moving a Squire from another Knight, or replacing
 * one, is asked first. A player can't move a Squire who serves a Knight they
 * don't own.
 * @param {Actor} knight
 * @param {Actor} squire
 * @returns {Promise<Actor|null>} The Squire, or null where nothing changed.
 */
export async function claimSquire(knight, squire) {
	if (!isKnight(knight) || knight.system.isSquire || !squire?.system?.isSquire || squire === knight) return null;
	if (squire.system.slain) {
		ui.notifications.warn(t("squire.slainServing", { name: squire.name }));
		return null;
	}
	if (knight.system.squire === squire.uuid && squire.system.serves === knight.uuid) return squire;
	// Both sides of the link are written, so a Squire this user can't write isn't taken half-way.
	if (!squire.isOwner) {
		ui.notifications.warn(t("squire.notYours", { name: squire.name }));
		return null;
	}

	const master = squire.system.serves === knight.uuid ? null : linkedActor(squire.system.serves);
	// Only a link the old Knight still keeps needs undoing on their side.
	const masterKeeps = master?.system?.squire === squire.uuid;
	if (masterKeeps && !master.isOwner) {
		ui.notifications.warn(t("squire.servesAnother", { name: squire.name, knight: master.name }));
		return null;
	}
	// A Knight who has a Squire already, this one or another, has been through the Company's size.
	const had = servingSquire(knight, { living: false });
	const before = had && had !== squire ? had : null;

	const asked = [];
	if (master) asked.push(t("squire.moveFrom", { name: escapeHTML(squire.name), from: escapeHTML(master.name), knight: escapeHTML(knight.name) }));
	if (before) asked.push(t("squire.replaces", { name: escapeHTML(before.name), knight: escapeHTML(knight.name) }));
	if (asked.length && !(await confirmDialog({ title: t("squire.claimTitle"), icon: "fa-solid fa-user-plus", message: asked }))) return null;
	if (!had && !(await squireAllowed(knight))) return null;

	await knight.update({ "system.squire": squire.uuid });
	await squire.update({ "system.serves": knight.uuid, ...sharedOwnership(squire, knight) });
	await shareMade([squire], knight, { taken: true });
	if (masterKeeps) await master.update({ "system.squire": "" });
	if (before?.isOwner && before.system.serves === knight.uuid) await before.update({ "system.serves": "" });
	// On both threads, as taking a new Squire writes it.
	await timelineSquireTaken(knight, squire);
	return squire;
}

/** The query a player sends to part a Knight and Squire when they can't write the other side. */
const RELEASE_QUERY = `${SYSTEM_ID}.releaseSquire`;

/**
 * @param {Actor} actor A Knight or Squire.
 * @returns {"serves"|"squire"} The field keeping their link to the other: the Knight a Squire serves, or a Knight's Squire.
 */
const linkField = (actor) => (actor.system.isSquire ? "serves" : "squire");

/**
 * @param {Actor} actor A Knight or Squire.
 * @param {Actor} linked The one they were linked to.
 * @returns {object|null} The update that clears the link `actor` holds to `linked`, or null where it holds none.
 */
function partingUpdate(actor, linked) {
	const field = linkField(actor);
	return actor.system[field] === linked.uuid ? { [`system.${field}`]: "" } : null;
}

/**
 * Part a Knight and their Squire, from either one's sheet: both sides of the
 * link go. Where this user can't write the other side, the active GM is asked
 * to, since a Squire with nobody named to serve still reads as the Knight's.
 * @param {Actor} actor The Knight or the Squire.
 * @returns {Promise<boolean>} Whether both sides were parted.
 */
export async function releaseSquire(actor) {
	const field = linkField(actor);
	const linked = linkedActor(actor.system[field]);
	await actor.update({ [`system.${field}`]: "" });
	const update = linked ? partingUpdate(linked, actor) : null;
	if (!update) return true;
	if (linked.isOwner) {
		await linked.update(update);
		return true;
	}
	const notice = { absent: "squire.releaseNeedsReferee", data: { name: linked.name, other: actor.name } };
	return Boolean(await askActiveGMOrWarn(RELEASE_QUERY, { actorId: actor.id, linkedId: linked.id }, `Couldn't part ${actor.name} and ${linked.name}`, notice));
}

/**
 * Dismiss a Knight's Squire from the Knight's sheet, asked first: the question
 * says what parting them does and how they're taken back, by dragging them onto
 * the sheet again (claimSquire). Where that drag would be refused, the question
 * says so instead: the Slain serve nobody, and a player can't take a Squire they
 * don't own, nor one for a Company too large for Squires.
 * @param {Actor} knight
 * @returns {Promise<boolean>} Whether they were parted, both sides.
 */
export async function dismissSquire(knight) {
	const squire = servingSquire(knight, { living: false });
	// A link to nobody who serves them is only tidied away.
	if (!squire) return releaseSquire(knight);
	const names = { name: escapeHTML(squire.name), knight: escapeHTML(knight.name) };
	const message = [t("squire.dismissConfirm", names)];
	if (!squire.system.slain) {
		const count = companyKnightCount();
		const barred = squireBarred(knight, count);
		if (barred) message.push(t("squire.largeCompanyHint", { count }));
		message.push(t(game.user.isGM || (squire.isOwner && !barred) ? "squire.dismissBack" : "squire.dismissBackReferee", names));
	}
	if (!(await confirmDialog({ title: t("squire.dismissTitle"), icon: "fa-solid fa-user-minus", message }))) return false;
	return releaseSquire(knight);
}

/**
 * A player's parting of a Knight and Squire, finished by the GM who was asked:
 * only where the asker owns one of the two, and only the links they hold to each other.
 * @param {{actorId?: string, linkedId?: string}} data
 * @param {object} context
 * @returns {Promise<boolean>}
 */
export async function onReleaseQuery(data = {}, context = {}) {
	const asker = gmAsker(context);
	if (!asker) return false;
	const pair = [data?.actorId, data?.linkedId].map((id) => game.actors.get(String(id ?? "")));
	if (!pair.every(isKnight) || pair[0] === pair[1] || !pair.some((actor) => actor.testUserPermission(asker, "OWNER"))) return false;
	// One of the two is the Squire, the other the Knight they served.
	if (Boolean(pair[0].system.isSquire) === Boolean(pair[1].system.isSquire)) return false;
	const updates = [[pair[0], pair[1]], [pair[1], pair[0]]].flatMap(([one, other]) => {
		const update = partingUpdate(one, other);
		return update ? [{ _id: one.id, ...update }] : [];
	});
	if (updates.length) await Actor.implementation.updateDocuments(updates);
	return true;
}

/**
 * Answer players' sharing of what they've made, and their parting of a Knight
 * and Squire, which the Referee finishes for them. Called during init.
 */
export function registerCompanionQueries() {
	registerShareQuery();
	registerQuery(RELEASE_QUERY, onReleaseQuery);
}

/**
 * Give a Knight a Squire (p7): roll 2d6 for each Virtue and a d6 for their
 * extra equipment, then create the Squire, under a name rolled as the Knight
 * chooser rolls one, with a dagger and a pony, beside
 * the Knight in the Actors directory. A Knight who already has one gets that
 * Squire's sheet instead.
 * @param {Actor} knight
 * @returns {Promise<Actor|null>} The Squire.
 */
export async function takeSquire(knight) {
	if (!isKnight(knight) || knight.system.isSquire) return null;
	const existing = servingSquire(knight);
	if (existing) {
		existing.sheet.render({ force: true });
		return existing;
	}
	// The Knight names their Squire only once both are made, so a second click meanwhile makes nothing.
	return (await takingSquire(knight.uuid, () => makeSquire(knight))) ?? null;
}

/** The Knights whose new Squire is being made. */
const takingSquire = oncePerKey();

/**
 * Roll and make a new Squire and their pony for a Knight who has none, as takeSquire says.
 * @param {Actor} knight
 * @returns {Promise<Actor|null>} The Squire.
 */
async function makeSquire(knight) {
	if (!game.user.can("ACTOR_CREATE")) {
		ui.notifications.warn(t("squire.cantCreate"));
		return null;
	}
	if (!(await squireAllowed(knight))) return null;

	const rolls = [];
	const virtues = {};
	const lines = [];
	for (const key of VIRTUES) {
		const roll = await new Roll(SQUIRE_VIRTUE_ROLL).evaluate();
		rolls.push(roll);
		virtues[key] = roll.total;
		lines.push({ label: t(`virtues.${key}.abbr`), value: roll.total });
	}
	lines.push({ label: t("guard.abbr"), value: SQUIRE_GUARD });

	// Something more about them, where the world has that table (actions/blog-tables.js).
	const more = await rollSquireDetail(virtues);
	if (more) rolls.push(...more.rolls);

	const equipmentRoll = await new Roll("1d6").evaluate();
	rolls.push(equipmentRoll);
	const names = { dagger: t("chooser.kit.dagger"), ...Object.fromEntries(SQUIRE_EQUIPMENT.map(({ key }) => [key, t(`squire.equipment.${key}`)])) };
	lines.push({ label: t("squire.equipmentRoll", { roll: equipmentRoll.total }), value: names[squireEquipment(equipmentRoll.total).key], text: true });

	// Players who can see the Knight can see their Squire. Only a GM may hand ownership to others.
	const shared = { folder: knight.folder?.id ?? null, ...madeOwnership(knight) };
	// The pony comes first, so the Squire is created already riding it.
	// Named as the Knight chooser's die names a Knight, never as one already in the world while another name is left.
	const name = rollKnightName(Math.random, worldKnights().map((actor) => actor.name));
	const ponyName = t("squire.pony", { name });
	const pony = await Actor.implementation.create({ ...shared, name: ponyName, type: "npc", system: ponySystem(), flags: { [SYSTEM_ID]: { [PONY_NAME_FLAG]: ponyName } }, ...madeLinked(), ...(more?.ponyItems.length ? { items: more.ponyItems } : {}) });
	const squire = await Actor.implementation.create({
		...shared,
		name,
		type: "knight",
		img: SQUIRE_IMAGE,
		system: { ...squireSystem(more?.virtues ?? virtues), serves: knight.uuid, steed: pony?.uuid ?? "" },
		items: [...squireItems(equipmentRoll.total, names), ...(more?.items ?? [])],
		...(more && Object.keys(more.flags).length ? { flags: more.flags } : {})
	});
	if (!squire) {
		await pony?.delete();
		return null;
	}
	if (pony) lines.push({ label: t("steed.label"), value: pony.name, text: true });
	if (more) lines.push(more.line, ...more.followerLines);
	// A beast or kin who came with them follow the Squire, not the Knight.
	const followers = more?.followers.length
		? await Actor.implementation.create(more.followers.map((data) => ({ ...shared, ...data, ...madeLinked(), flags: { [SYSTEM_ID]: { [COMPANION_FLAG]: squire.id, [FOLLOWER_FLAG]: true } } })))
		: [];
	await knight.update({ "system.squire": squire.uuid });
	await shareMade([squire, pony, ...followers], knight);
	await Promise.all([
		timelineSquireTaken(knight, squire),
		postCard(knight, "creation", {
			title: t("squire.title"),
			tagline: t("squire.tagline", { name: squire.name, knight: knight.name }),
			lines,
			note: t("squire.hint")
		}, { rolls })
	]);
	// They've seen battle already: the Scar it left is rolled once they're there to carry it.
	if (more?.scarDie) await rollScar(squire, { faces: more.scarDie, known: true });
	squire.sheet.render({ force: true });
	return squire;
}

/**
 * @param {Actor} actor
 * @returns {boolean} Whether they're a Squire just Knighted, still to choose which Knight they became.
 */
export const isChoosingKnight = (actor) => isKnight(actor) && !actor.system.isSquire && Boolean(actor.getFlag(SYSTEM_ID, CHOOSING_FLAG));

/**
 * Open the chooser for a Knighted Squire to choose which Knight they became,
 * keeping everything they have.
 * @param {Actor} knight
 * @returns {Promise<Application>}
 */
export async function chooseKnightedSquire(knight) {
	// Loaded when wanted, so this file doesn't pull in the application classes.
	const { openKnightChooser } = await import("../apps/KnightChooser.js");
	return openKnightChooser(knight, { knighting: true });
}

/**
 * Knight a Squire (p7): each Virtue rises by d6, and from then on they can gain
 * Glory and perform Feats. Then they choose which Knight they became, keeping
 * their Virtues and everything they carry. The dead aren't Knighted: raising
 * their VIG would bring them back.
 * @param {Actor} squire
 * @param {object} [options]
 * @param {string} [options.note] HTML, already escaped: why they're asked, said before the question.
 * @returns {Promise<Record<string, {value: number, max: number}>|null>} Their new Virtues.
 */
export async function knightSquire(squire, { note } = {}) {
	if (!squire.system.isSquire) return null;
	if (squire.system.slain) {
		ui.notifications.warn(t("squire.slainKnighting", { name: squire.name }));
		return null;
	}
	const confirmed = await confirmDialog({
		title: t("squire.knightConfirmTitle"),
		icon: "fa-solid fa-khanda",
		message: [note, t("squire.knightConfirm", { name: escapeHTML(squire.name) })].filter(Boolean)
	});
	if (!confirmed) return null;

	const rolls = [];
	const gains = {};
	for (const key of VIRTUES) {
		const roll = await new Roll(KNIGHTING_GAIN_ROLL).evaluate();
		rolls.push(roll);
		gains[key] = roll.total;
	}
	// Read before the update, which changes the Squire's Virtues in place.
	const before = Object.fromEntries(VIRTUES.map((key) => [key, squire.system.virtues[key].max]));
	const virtues = knightedVirtues(squire.system.virtues, gains);

	const master = linkedActor(squire.system.serves);
	await squire.update({
		"system.isSquire": false,
		"system.serves": "",
		"system.glory": 0,
		"system.virtues": virtues,
		[`flags.${SYSTEM_ID}.${CHOOSING_FLAG}`]: true,
		...knightedLooks(squire, Actor.implementation.DEFAULT_ICON)
	});
	if (master?.isOwner && master.system.squire === squire.uuid) await master.update({ "system.squire": "" });
	await Promise.all([
		timelineKnighted(squire, master),
		postCard(squire, "creation", {
			title: t("squire.knightedTitle"),
			tagline: t("squire.knightedTagline", { name: squire.name }),
			lines: VIRTUES.map((key) => ({
				label: t(`virtues.${key}.abbr`),
				value: t("squire.knightedValue", { gain: gains[key], from: before[key], to: virtues[key].max })
			}))
		}, { rolls })
	]);
	chooseKnightedSquire(squire);
	return virtues;
}
