/**
 * Seerbones at the table (rules/seerbones.js): anybody asks others to a game,
 * and once they've said yes it is played on every screen
 * (apps/SeerbonesTable.js), the whole table watching. Off by default: it
 * follows a post on the blog of Chris McDowall, who made Mythic Bastionland.
 *
 * The game is kept in a world setting, so every screen shows the same one, and
 * a browser that reloads or joins late picks it up. Players can't write world
 * settings, so each move is asked of the active GM, who checks whose turn it
 * is. What's in a closed hand never goes in the setting, where any player could
 * read it: it's sent to the active GM alone, and kept in their browser until
 * the hand is opened. The Referee's screen doesn't show it.
 */
import { chooseOne } from "../apps/actor-pick.js";
import { confirmDialog, inputDialog } from "../apps/ui.js";
import { askActiveGMOrWarn } from "../ask-gm-warn.js";
import { blogRuleOn, registerBlogRule } from "../blog-setting.js";
import { selectedActors } from "../canvas/selected.js";
import { postCard, t, warn } from "../chat/cards.js";
import { read } from "../client-settings.js";
import { queryAsker } from "../compat.js";
import { registerQuery } from "../queries.js";
import { isKnight } from "../rules/knight-types.js";
import { serialWrites } from "../rules/queue.js";
import { GAMES, answer, asGame, closeHands, deal, giveUp, hideAgain, nameKiller, newGame, openHands, readHands, waitingOn } from "../rules/seerbones.js";
import { addActorMenuEntry } from "../sheets/header-menu.js";
import { SYSTEM_ID } from "../system-id.js";
import { companyKnights } from "./knights.js";
import { addRefereeRoll } from "./referee-extras.js";

/** The world setting that brings Seerbones in. */
export const SEERBONES_SETTING = "seerbones";

/** The world setting the game is kept in: empty while there is none. */
const GAME_SETTING = "seerbonesGame";

/** Where the active GM's browser keeps what's in the closed hands, so a reload doesn't lose them. */
const HANDS_SETTING = "seerbonesHands";

/** Called on every client with the game, or null, whenever it changes; and with `{again: true}` where this user asks to see it again. */
export const SEERBONES_HOOK = `${SYSTEM_ID}.seerbones`;

/** The query a player's move is asked of the active GM through. */
const MOVE_QUERY = `${SYSTEM_ID}.seerbonesMove`;

const ICON = "fa-solid fa-hand-back-fist";

/** @returns {boolean} Whether Seerbones is in use. */
export const seerbonesOn = () => blogRuleOn(SEERBONES_SETTING);

/** @returns {import("../rules/seerbones.js").Game|null} The game being played or just ended, or null. */
export const getGame = () => asGame(read(GAME_SETTING, null));

/** @returns {Promise<unknown>} */
const writeGame = (game) => globalThis.game.settings.set(SYSTEM_ID, GAME_SETTING, game ?? {});

/**
 * @param {import("../rules/seerbones.js").Game} played
 * @returns {number} This user's seat, or -1 for somebody watching, or who gave up.
 */
export const ownSeat = (played) => played.seats.findIndex((seat) => seat.userId === game.user.id && !seat.gone);

/** One move at a time: a second waits for the first to be written, so it reads the game as the first left it. */
const inTurn = serialWrites();

/**
 * The Knight a player plays as when they don't say: their character, or the
 * first of the Company's that is theirs.
 * @param {User} user
 * @returns {Actor|null} None for a GM, whose character is their Toolkit.
 */
function ownKnight(user) {
	if (user.isGM) return null;
	const theirs = (actor) => Boolean(actor?.testUserPermission(user, "OWNER")) && !actor.system?.slain;
	if (isKnight(user.character) && theirs(user.character)) return user.character;
	return companyKnights().find(theirs) ?? null;
}

/**
 * Whom a user plays as: the actor named, where it's theirs to play.
 * @param {User} user
 * @param {string|null} [actorId]
 * @returns {{actorId: string|null, name: string, img: string}}
 */
function playingAs(user, actorId = null) {
	const named = actorId ? game.actors.get(actorId) : null;
	const actor = named?.testUserPermission(user, "OWNER") ? named : ownKnight(user);
	return {
		actorId: actor?.id ?? null,
		name: actor?.name ?? (user.isGM ? t("seerbones.referee") : user.name),
		img: actor?.img ?? user.avatar ?? ""
	};
}

/**
 * Start a game: whoever asked for it, and those they'd play with, who are asked in turn.
 * @param {User} asker
 * @param {{kind?: string, actorId?: string|null, userIds?: string[]}} data
 * @returns {Promise<boolean>}
 */
async function start(asker, { kind, actorId, userIds }) {
	const now = getGame();
	if ((now && now.phase !== "over") || !Array.isArray(userIds)) return false;
	const others = [...new Set(userIds)].map((id) => game.users.get(id)).filter((user) => user?.active && user.id !== asker.id);
	const seats = [{ userId: asker.id, ...playingAs(asker, actorId) }, ...others.map((user) => ({ userId: user.id, ...playingAs(user) }))];
	const started = newGame(seats, { id: foundry.utils.randomID(), kind });
	if (!started) return false;
	await writeGame(started);
	return true;
}

/** @returns {Promise<unknown>} */
const keepHands = (kept) => game.settings.set(SYSTEM_ID, HANDS_SETTING, kept ?? {});

/**
 * The game after a move by whoever it waits on.
 * @param {import("../rules/seerbones.js").Game} now
 * @param {object} data
 * @returns {Promise<import("../rules/seerbones.js").Game|null>}
 */
async function played(now, data) {
	if (data.move === "killer") return nameKiller(now, data.piece);
	if (data.move === "deal") return deal(now, data.extras);
	if (data.move === "hide") {
		const next = closeHands(now, data.hands);
		if (next) await keepHands({ id: next.id, step: next.step, hands: readHands(now, data.hands) });
		return next;
	}
	if (data.move === "open") {
		const kept = read(HANDS_SETTING, {});
		// Closed while another GM was the one keeping them: there's nothing to open, so they're closed again.
		if (now.phase === "pick" && (kept?.id !== now.id || kept.step !== now.step)) return hideAgain(now);
		const next = openHands(now, kept?.hands, data.choice);
		if (next) await keepHands(null);
		return next;
	}
	return null;
}

/**
 * Tell the table in chat who won, where it stays.
 * @param {import("../rules/seerbones.js").Game} over
 */
async function announce(over) {
	const winner = over.seats[over.winner];
	const others = over.seats.filter((seat) => seat !== winner).map(({ name }) => ({ name: t("seerbones.lost", { name }) }));
	await postCard(game.actors.get(winner.actorId) ?? null, "report", {
		icon: ICON,
		title: t("seerbones.title"),
		tagline: t(`seerbones.won.${over.how}`, { name: winner.name }),
		description: t(`seerbones.games.${over.kind}.name`),
		entries: others,
		hint: t("seerbones.credit")
	}, { mode: "public" });
}

/**
 * Make a move for a user, and write the game as that leaves it. The active GM only.
 * @param {User} asker
 * @param {object} data
 * @returns {Promise<boolean>} Whether it was made.
 */
function applyMove(asker, data) {
	return inTurn(async () => {
		if (!seerbonesOn()) return false;
		if (data.move === "start") return start(asker, data);
		const now = getGame();
		if (!now || now.id !== data.id) return false;
		if (data.move === "callOff") {
			if (!asker.isGM && now.seats[0].userId !== asker.id) return false;
			// Once it's being played, only a Referee stops it for everybody.
			if (!asker.isGM && now.phase !== "asked") return false;
			await writeGame(null);
			return true;
		}
		const seat = now.seats.findIndex((each) => each.userId === asker.id && !each.gone);
		if (seat < 0) return false;
		let next;
		if (data.move === "answer") next = answer(now, seat, data.yes === true, data.yes === true ? playingAs(asker, data.actorId) : {});
		else if (data.move === "giveUp") next = giveUp(now, seat);
		else next = data.step === now.step && waitingOn(now) === seat ? await played(now, data) : null;
		if (!next) return false;
		await writeGame(next === "off" ? null : next);
		if (next.phase === "over") await announce(next);
		return true;
	});
}

/**
 * The active GM making a move somebody else asked for.
 * @param {object} data
 * @param {object} [context]
 * @returns {Promise<boolean>}
 */
export async function onMoveQuery(data = {}, context = {}) {
	// Asked before anything is waited on, as compat.js needs.
	const asker = queryAsker(context);
	if (!asker || !data || !game.users?.activeGM?.isSelf) return false;
	return applyMove(asker, data);
}

/**
 * Make a move: here for the active GM, and asked of them for anybody else.
 * @param {string} move
 * @param {object} data
 * @param {string} [refused] What to say if it wasn't made, below `bastionland.`.
 * @returns {Promise<boolean>}
 */
async function send(move, data, refused = "seerbones.refused") {
	if (!game.users.activeGM?.isSelf) {
		return Boolean(await askActiveGMOrWarn(MOVE_QUERY, { ...data, move }, "Couldn't ask the active GM for a move in Seerbones", { absent: "seerbones.noReferee", refused }));
	}
	const made = await applyMove(game.user, { ...data, move });
	if (!made) warn(refused);
	return made;
}

/**
 * A move on the board as this user sees it: "killer" ({piece}), "deal"
 * ({extras}), "hide" ({hands}) or "open" ({choice}).
 * @param {import("../rules/seerbones.js").Game} now
 * @param {string} move
 * @param {object} data
 * @returns {Promise<boolean>}
 */
export const makeMove = (now, move, data) => send(move, { ...data, id: now.id, step: now.step });

/** Give up this user's seat. */
export const leaveGame = (now) => send("giveUp", { id: now.id });

/** Stop the game for everybody: a Referee's, or whoever's asking it still is. */
export const callOff = (now) => send("callOff", { id: now.id });

/**
 * Ask the Referee whom they play as: somebody on the Scene they're looking at, or nobody in particular.
 * @returns {Promise<string|null|undefined>} An actor's id; null for nobody in particular; undefined if the window was closed.
 */
async function askAsWhom() {
	const onScene = (globalThis.canvas?.tokens?.placeables ?? []).map((token) => token.actor);
	const actors = [...selectedActors(), ...onScene].map((actor) => game.actors.get(actor?.id)).filter((actor) => actor && ["npc", "npcKnight"].includes(actor.type));
	const cast = [...new Set(actors)];
	if (!cast.length) return null;
	const picked = await chooseOne([
		...cast.map((actor) => ({ id: actor.id, name: actor.name })),
		{ id: null, name: t("seerbones.referee"), detail: t("seerbones.asWhom.nobody") }
	], { title: t("seerbones.title"), message: t("seerbones.asWhom.who"), intro: t("seerbones.asWhom.intro"), icon: ICON, ok: t("seerbones.asWhom.ok") });
	return picked ? picked.id : undefined;
}

/**
 * Keep the start window's button grey until as many are ticked as the game chosen takes.
 * @param {HTMLElement} element The dialog.
 */
export function holdForPlayers(element) {
	const button = element.querySelector("[data-action='ok']");
	const form = element.querySelector("form") ?? element;
	const update = () => {
		const kind = form.querySelector("input[name='kind']:checked")?.value;
		const ticked = form.querySelectorAll("input[data-player]:checked").length;
		// Whoever asks takes a seat too.
		if (button) button.disabled = ticked < 1 || ticked + 1 > (GAMES[kind] ?? 0);
	};
	form.addEventListener("change", update);
	update();
}

/**
 * Ask which game, and who with.
 * @param {User[]} others
 * @returns {Promise<{kind: string, userIds: string[]}|null>}
 */
async function askForGame(others) {
	const data = await inputDialog({
		title: t("seerbones.title"),
		icon: ICON,
		template: "seerbones",
		context: {
			kinds: Object.keys(GAMES).map((kind) => ({ id: kind, name: t(`seerbones.games.${kind}.name`), detail: t(`seerbones.games.${kind}.detail`) })),
			players: others.map((user) => {
				const { name } = playingAs(user);
				return { id: user.id, name: name === user.name || user.isGM ? name : t("seerbones.start.player", { name, player: user.name }), checked: others.length === 1 };
			})
		},
		ok: { label: t("seerbones.start.ok"), icon: ICON },
		render: (_event, dialog) => holdForPlayers(dialog.element)
	});
	if (!data) return null;
	return { kind: data.kind, userIds: others.map((user) => user.id).filter((id) => data[`player-${id}`]) };
}

/**
 * What to do about a game there already is: show it again to somebody who
 * looked away; ask somebody who hasn't answered yet; or let whoever asked, or
 * a Referee, call off one still waiting for answers.
 * @param {import("../rules/seerbones.js").Game} now
 */
async function takeUp(now) {
	if (now.phase !== "asked") {
		Hooks.callAll(SEERBONES_HOOK, now, { again: true });
		return;
	}
	const seat = ownSeat(now);
	if (seat >= 0 && !now.seats[seat].ready) {
		await askToPlay(now);
		return;
	}
	if (seat !== 0 && !game.user.isGM) {
		warn("seerbones.busy");
		return;
	}
	const { escapeHTML } = foundry.utils;
	const off = await confirmDialog({
		title: t("seerbones.title"),
		icon: ICON,
		message: t("seerbones.waiting.text", { name: escapeHTML(now.seats[0].name), others: escapeHTML(now.seats.filter(({ ready }) => !ready).map(({ name }) => name).join(", ")) }),
		yes: { label: t("seerbones.callOff"), icon: "fa-solid fa-xmark" },
		no: { label: t("seerbones.waiting.wait"), icon: "fa-solid fa-hourglass-half" }
	});
	if (off) await callOff(now);
}

/**
 * Ask others to a game of Seerbones; or, with one there already, see it again.
 * @param {object} [options]
 * @param {Actor|null} [options.actor] Whom this user plays as, if not their own Knight.
 * @returns {Promise<boolean>} Whether a new game was asked for.
 */
export async function openSeerbones({ actor = null } = {}) {
	if (!seerbonesOn()) {
		warn("seerbones.off");
		return false;
	}
	const now = getGame();
	if (now && now.phase !== "over") {
		await takeUp(now);
		return false;
	}
	const others = Array.from(game.users).filter((user) => user.active && user.id !== game.user.id);
	if (!others.length) {
		warn("seerbones.nobody");
		return false;
	}
	const asked = await askForGame(others);
	if (!asked) return false;
	const actorId = actor?.id ?? (game.user.isGM ? await askAsWhom() : null);
	if (actorId === undefined) return false;
	const begun = await send("start", { ...asked, actorId }, "seerbones.busy");
	if (begun) ui.notifications.info(t("seerbones.askedThem"));
	return begun;
}

/** @type {Set<string>} The games this user is being asked to, so a change to one doesn't ask twice. */
const asking = new Set();

/**
 * Ask this user whether they'll play. Closing the window is a no.
 * @param {import("../rules/seerbones.js").Game} now
 */
async function askToPlay(now) {
	if (asking.has(now.id)) return;
	asking.add(now.id);
	try {
		const yes = await confirmDialog({
			title: t("seerbones.title"),
			icon: ICON,
			message: [
				t("seerbones.asked", { name: foundry.utils.escapeHTML(now.seats[0].name), game: t(`seerbones.games.${now.kind}.name`) }),
				t(`seerbones.games.${now.kind}.rules`)
			],
			yes: { label: t("seerbones.play"), icon: ICON },
			no: { label: t("seerbones.notNow") }
		});
		const actorId = yes && game.user.isGM ? await askAsWhom() : null;
		await send("answer", { id: now.id, yes: yes === true && actorId !== undefined, actorId: actorId ?? null }, "seerbones.isOff");
	} finally {
		asking.delete(now.id);
	}
}

/** @type {import("../rules/seerbones.js").Game|null} The game as it last was, to tell when one asked for comes to nothing. */
let before = null;

/**
 * The game has changed: ask this user, if it waits on their answer, and tell
 * whoever asked for one that it's off.
 * @param {import("../rules/seerbones.js").Game|null} now
 */
function onGame(now) {
	const was = before;
	before = now;
	if (!now) {
		if (was?.phase === "asked" && was.seats[0].userId === game.user.id) ui.notifications.info(t("seerbones.isOff"));
		return;
	}
	const seat = ownSeat(now);
	if (now.phase === "asked" && seat >= 0 && !now.seats[seat].ready) askToPlay(now);
}

/** Ask a user who loads while a game waits on their answer. Called once the game is ready. */
export function watchSeerbones() {
	Hooks.on(SEERBONES_HOOK, onGame);
	onGame(getGame());
}

/**
 * Register the setting, where the game is kept, and the two ways to start one:
 * the menu of a character's sheet, and the Referee's rolls. Called during init.
 */
export function registerSeerbones() {
	registerBlogRule(SEERBONES_SETTING, "seerbones.setting", (on) => {
		// Turned off part-way through a game, it takes the game off every screen.
		if (!on && getGame() && game.users.activeGM?.isSelf) writeGame(null);
	});
	game.settings.register(SYSTEM_ID, GAME_SETTING, {
		scope: "world",
		config: false,
		type: Object,
		default: {},
		onChange: (value) => Hooks.callAll(SEERBONES_HOOK, asGame(value))
	});
	game.settings.register(SYSTEM_ID, HANDS_SETTING, { scope: "client", config: false, type: Object, default: {} });
	registerQuery(MOVE_QUERY, onMoveQuery);
	addRefereeRoll({ key: "seerbones", name: "seerbones.title", detail: "seerbones.detail", icon: ICON, shown: seerbonesOn, run: () => openSeerbones() });
	addActorMenuEntry((actor) => (seerbonesOn() && (isKnight(actor) || actor.type === "npc") && !actor.system?.slain
		? { action: "bastionlandSeerbones", icon: ICON, label: "bastionland.seerbones.menu", onClick: () => openSeerbones({ actor }) }
		: null));
}
