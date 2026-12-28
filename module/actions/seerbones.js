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
 *
 * A Referee sits as nobody in particular, as any NPCs they like, or both. They
 * make the NPCs' moves, or leave them to play by their Clarity
 * (rules/seerbones-npc.js), which the active GM's browser then does for them.
 */
import { confirmDialog, inputDialog } from "../apps/ui.js";
import { askActiveGMOrWarn } from "../ask-gm-warn.js";
import { blogRuleOn, registerBlogRule } from "../blog-setting.js";
import { selectedActors } from "../canvas/selected.js";
import { postCard, t, warn } from "../chat/cards.js";
import { read } from "../client-settings.js";
import { queryAsker } from "../compat.js";
import { registerQuery } from "../queries.js";
import { isKnight, isNpcKnight } from "../rules/knight-types.js";
import { oncePerKey, serialWrites } from "../rules/queue.js";
import { GAMES, answer, asGame, closeHands, deal, giveUp, hideAgain, nameKiller, newGame, openHands, readHands, seatsOf, waitingOn } from "../rules/seerbones.js";
import { npcMove } from "../rules/seerbones-npc.js";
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

/** How long an NPC takes over a move, in milliseconds: longer after hands are opened, so the table sees what was in them. */
export const PONDER = Object.freeze({ move: 2000, opened: 4000 });

/** @returns {boolean} Whether Seerbones is in use. */
export const seerbonesOn = () => blogRuleOn(SEERBONES_SETTING);

/** @returns {import("../rules/seerbones.js").Game|null} The game being played or just ended, or null. */
export const getGame = () => asGame(read(GAME_SETTING, null));

/** @returns {Promise<unknown>} */
const writeGame = (game) => globalThis.game.settings.set(SYSTEM_ID, GAME_SETTING, game ?? {});

/**
 * @param {import("../rules/seerbones.js").Game} played
 * @returns {number[]} The seats this user makes the moves of: none for somebody watching, and more than one only for a Referee.
 */
export const ownSeats = (played) => seatsOf(played, game.user.id);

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

/** Whether an actor is an NPC who could sit down to a game. */
const isNpc = (actor) => (actor?.type === "npc" || isNpcKnight(actor)) && !actor.system?.slain;

/**
 * What a Referee who plays as nobody in particular is called. With more than one
 * signed in, their user name says which.
 * @param {User} user
 * @returns {string}
 */
function refereeName(user) {
	const referees = Array.from(game.users).filter((each) => each.isGM && each.active);
	return referees.length > 1 ? t("seerbones.refereeNamed", { user: user.name }) : t("seerbones.referee");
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
		name: actor?.name ?? (user.isGM ? refereeName(user) : user.name),
		img: actor?.img ?? user.avatar ?? ""
	};
}

/**
 * @typedef {object} Sitter Somebody a user sits as.
 * @property {string|null} [actorId] Nobody in particular for a Referee, or a player's own Knight, if not said.
 * @property {boolean} [auto]        Whether they're an NPC who plays by their Clarity, rather than the Referee making their moves.
 */

/**
 * The seats a user takes: one, or for a Referee one for each they sit as, nobody twice.
 * @param {User} user
 * @param {Sitter[]} [as] Of which only the first is heeded for a player.
 */
function seatsFor(user, as) {
	const sitters = Array.isArray(as) ? as : [{}];
	if (!user.isGM) return [{ userId: user.id, ...playingAs(user, sitters[0]?.actorId) }];
	const autoById = new Map(sitters.map(({ actorId, auto }) => [actorId ?? null, auto === true]));
	// Somebody deleted or slain since they were chosen takes no seat.
	return [...autoById].filter(([id]) => id === null || (game.actors.has(id) && !game.actors.get(id).system?.slain))
		.map(([id, auto]) => ({ userId: user.id, ...playingAs(user, id), auto: auto && isNpc(game.actors.get(id)) }));
}

/**
 * Start a game: whoever asked for it, and those they'd play with, who are asked in turn.
 * @param {User} asker
 * @param {{kind?: string, userIds?: string[], as?: Sitter[]}} data
 * @returns {Promise<boolean>}
 */
async function start(asker, { kind, userIds, as }) {
	const now = getGame();
	if ((now && now.phase !== "over") || !Array.isArray(userIds)) return false;
	const others = [...new Set(userIds)].map((id) => game.users.get(id)).filter((user) => user?.active && user.id !== asker.id);
	const own = seatsFor(asker, as);
	// The first seat is never asked, so it must be the asker's own.
	if (!own.length) return false;
	const seats = [...own, ...others.map((user) => ({ userId: user.id, ...playingAs(user) }))];
	const started = newGame(seats, { id: foundry.utils.randomID(), kind });
	if (!started) return false;
	await writeGame(started);
	return true;
}

/** @returns {Promise<unknown>} */
const keepHands = (kept) => game.settings.set(SYSTEM_ID, HANDS_SETTING, kept ?? {});

/**
 * @param {import("../rules/seerbones.js").Game} now
 * @returns {import("../rules/seerbones.js").Hands|null} What's in the hands closed at this step, if this browser kept them.
 */
function keptHands(now) {
	const kept = read(HANDS_SETTING, {});
	return kept?.id === now.id && kept.step === now.step ? kept.hands : null;
}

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
		const hands = keptHands(now);
		// Closed while another GM was the one keeping them: there's nothing to open, so they're closed again.
		if (now.phase === "pick" && !hands) return hideAgain(now);
		const next = openHands(now, hands, data.choice);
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
		result: { who: winner.name, what: t(`seerbones.card.${over.how}`) },
		description: t(`seerbones.games.${over.kind}.name`),
		entries: others,
		hint: t("seerbones.credit")
	}, { mode: "public" });
}

/**
 * Write the game as a move leaves it, and tell the table once it's over.
 * @param {import("../rules/seerbones.js").Game|"off"|null} next
 * @returns {Promise<boolean>} Whether there was a move to write.
 */
async function record(next) {
	if (!next) return false;
	await writeGame(next === "off" ? null : next);
	if (next.phase === "over") await announce(next);
	return true;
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
		const theirs = seatsOf(now, asker.id);
		if (data.move === "answer") {
			const seat = theirs.find((each) => !now.seats[each].ready);
			return record(answer(now, seat, data.yes === true ? seatsFor(asker, data.as) : []));
		}
		// Told by whose it is: its place changes when somebody before it leaves.
		if (data.move === "giveUp") return record(giveUp(now, theirs.find((each) => now.seats[each].actorId === data.actorId)));
		return record(data.step === now.step && theirs.includes(waitingOn(now)) ? await played(now, data) : null);
	});
}

/** @returns {import("../rules/seerbones.js").Seat|null} The NPC a game waits on, where they play for themselves. */
function npcAwaited(now) {
	const seat = now ? now.seats[waitingOn(now)] : null;
	return seat?.auto ? seat : null;
}

/**
 * Make the move of an NPC who plays for themselves, if the game still waits on it.
 * @param {string} id
 * @param {number} step
 * @returns {Promise<boolean>}
 */
function applyNpcMove(id, step) {
	return inTurn(async () => {
		const now = getGame();
		const npc = npcAwaited(now);
		if (!seerbonesOn() || !npc || now.id !== id || now.step !== step || !game.users.activeGM?.isSelf) return false;
		const clarity = game.actors.get(npc.actorId)?.system.virtues?.cla?.value;
		return record(await played(now, npcMove(now, { clarity, hands: keptHands(now) })));
	});
}

/** The moves NPCs are taking their time over, so each is made once. */
const pondering = oncePerKey();

/**
 * Where a game waits on an NPC who plays for themselves, make their move after a pause. The active GM's browser only.
 * @param {import("../rules/seerbones.js").Game|null} now
 */
function ponder(now) {
	if (!npcAwaited(now) || !game.users.activeGM?.isSelf) return;
	const { id, step } = now;
	const pause = now.phase === "hide" && now.last ? PONDER.opened : PONDER.move;
	pondering(`${id}:${step}`, async () => {
		await new Promise((resolve) => { setTimeout(resolve, pause); });
		await applyNpcMove(id, step);
	}).catch((error) => console.error("Mythic Bastionland | Couldn't make an NPC's move in Seerbones", error));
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

/**
 * Give up one of this user's seats.
 * @param {import("../rules/seerbones.js").Game} now
 * @param {number} seat
 */
export const leaveGame = (now, seat) => send("giveUp", { id: now.id, actorId: now.seats[seat].actorId });

/** Stop the game for everybody: a Referee's, or whoever's asking it still is. */
export const callOff = (now) => send("callOff", { id: now.id });

/** The choices of a pick list, each with its name and detail below `key`. */
const choices = (key, ids) => ids.map((id) => ({ id, name: t(`${key}.${id}.name`), detail: t(`${key}.${id}.detail`) }));

/**
 * The world's own actor for one that may be an unlinked Token's.
 * @param {Actor|null|undefined} actor
 * @returns {Actor|null}
 */
const inWorld = (actor) => game.actors.get(actor?.id) ?? null;

/**
 * What the Referee's part of a window needs to ask whom they sit as: themselves,
 * and any NPC selected, on the Scene they're looking at, or whose sheet it was
 * opened from. Nothing for a player, or with no NPCs to offer.
 * @param {Actor|null} [actor]
 * @returns {{sitters: {id: string, name: string, checked: boolean}[], moves: object[]}|null} The Referee
 *   comes first, with no id where they sit as nobody in particular.
 */
function castChoices(actor = null) {
	if (!game.user.isGM) return null;
	const selected = selectedActors();
	const onScene = (globalThis.canvas?.tokens?.placeables ?? []).map((token) => token.actor);
	const npcsAmong = (actors) => new Set(actors.map(inWorld).filter(isNpc));
	const npcs = [...npcsAmong([actor, ...selected, ...onScene])];
	if (!npcs.length) return null;
	const ticked = npcsAmong(actor ? [actor] : selected);
	// An NPC whose sheet it is sits among those they bring, so their own seat is as nobody in particular.
	const own = isNpc(actor) ? null : inWorld(actor);
	return {
		sitters: [
			{ id: own?.id ?? "", name: t("seerbones.cast.self", { name: own?.name ?? t("seerbones.referee") }), checked: !ticked.size },
			...npcs.map((npc) => ({ id: npc.id, name: npc.name, checked: ticked.has(npc) }))
		],
		moves: choices("seerbones.cast.moves", ["referee", "clarity"])
	};
}

/**
 * @param {NonNullable<ReturnType<typeof castChoices>>} cast What was offered.
 * @param {object} data What the window came back with.
 * @returns {Sitter[]} Whom the Referee sits as. Only an NPC ever plays for themselves, whatever is said here.
 */
const castFrom = (cast, data) => cast.sitters.filter(({ id }) => data[`sitter-${id}`]).map(({ id }) => ({ actorId: id || null, auto: data.moves === "clarity" }));

/** @returns {number} How many seats somebody asked to a game may take: their own, and any still free. */
const seatsLeft = ({ kind, seats }) => GAMES[kind] - (seats.length - 1);

/**
 * @param {string} id
 * @returns {import("../rules/seerbones.js").Game|null} That game as it stands now, while its players are still being asked.
 */
function stillAsked(id) {
	const now = getGame();
	return now?.id === id && now.phase === "asked" ? now : null;
}

/**
 * Ask a Referee who has been asked to play whom they sit as.
 * @param {import("../rules/seerbones.js").Game} now
 * @returns {Promise<Sitter[]|null>} Themselves, with nobody else to offer. Null if the window was closed.
 */
async function askAsWhom(now) {
	const cast = castChoices();
	if (!cast) return [{}];
	const data = await inputDialog({
		title: t("seerbones.title"),
		icon: ICON,
		template: "seerbones",
		context: { cast, hint: t("seerbones.cast.hint", { count: seatsLeft(now) }) },
		ok: { label: t("seerbones.cast.ok"), icon: ICON },
		render: (_event, dialog) => holdForPlayers(dialog.element, { casting: true, others: now.seats.length - 1, kind: now.kind })
	});
	return data ? castFrom(cast, data) : null;
}

/**
 * Whom this user sits as in a game they've agreed to. A Referee is asked, by
 * the seats free as the window opens, and asked again if somebody else took
 * some of those meanwhile.
 * @param {string} id The game's.
 * @returns {Promise<Sitter[]|null>} Null if the window was closed.
 */
async function whoSitsDown(id) {
	if (!game.user.isGM) return [{}];
	for (let now = stillAsked(id); now; now = stillAsked(id)) {
		const as = await askAsWhom(now);
		if (!as) return null;
		const since = stillAsked(id);
		if (!since || as.length <= seatsLeft(since)) return as;
		warn("seerbones.cast.full");
	}
	return [{}];
}

/**
 * Keep a window's button grey until whoever it asks has a seat, and the game as many players as it takes.
 * @param {HTMLElement} element The dialog.
 * @param {object} [options]
 * @param {boolean} [options.casting] Whether it asks whom they sit as; otherwise they take one seat.
 * @param {number} [options.others]   How many are in the game besides those ticked.
 * @param {string} [options.kind]     The game, where the window doesn't ask.
 */
export function holdForPlayers(element, { casting = false, others = 0, kind } = {}) {
	const button = element.querySelector("[data-action='ok']");
	const form = element.querySelector("form") ?? element;
	const ticked = (what) => form.querySelectorAll(`input[data-${what}]:checked`).length;
	const update = () => {
		const own = casting ? ticked("cast") : 1;
		const seats = own + ticked("player") + others;
		const most = GAMES[kind ?? form.querySelector("input[name='kind']:checked")?.value] ?? 0;
		if (button) button.disabled = own < 1 || seats < 2 || seats > most;
	};
	form.addEventListener("change", update);
	update();
}

/**
 * Ask which game, and who with.
 * @param {User[]} others
 * @param {ReturnType<typeof castChoices>} cast
 * @returns {Promise<{kind: string, userIds: string[], as: Sitter[]|null}|null>} With no `as` where it wasn't asked.
 */
async function askForGame(others, cast) {
	const data = await inputDialog({
		title: t("seerbones.title"),
		icon: ICON,
		template: "seerbones",
		context: {
			kinds: choices("seerbones.games", Object.keys(GAMES)),
			players: others.map((user) => {
				const { name } = playingAs(user);
				return { id: user.id, name: name === user.name || user.isGM ? name : t("seerbones.start.player", { name, player: user.name }), checked: others.length === 1 };
			}),
			cast,
			hint: t(cast ? "seerbones.start.castHint" : "seerbones.start.hint")
		},
		ok: { label: t("seerbones.start.ok"), icon: ICON },
		render: (_event, dialog) => holdForPlayers(dialog.element, { casting: Boolean(cast) })
	});
	if (!data) return null;
	return { kind: data.kind, userIds: others.map((user) => user.id).filter((id) => data[`player-${id}`]), as: cast && castFrom(cast, data) };
}

/** Whether this user has been asked to a game and hasn't answered. */
const awaitsAnswer = (now) => now.phase === "asked" && ownSeats(now).some((seat) => !now.seats[seat].ready);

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
	if (awaitsAnswer(now)) {
		await askToPlay(now);
		return;
	}
	if (now.seats[0].userId !== game.user.id && !game.user.isGM) {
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
	const cast = castChoices(actor);
	if (!others.length && !cast) {
		warn("seerbones.nobody");
		return false;
	}
	const asked = await askForGame(others, cast);
	if (!asked) return false;
	const begun = await send("start", { ...asked, as: asked.as ?? [{ actorId: inWorld(actor)?.id ?? null }] }, "seerbones.busy");
	if (begun && asked.userIds.length) ui.notifications.info(t("seerbones.askedThem"));
	return begun;
}

/** The games this user is being asked to, so a change to one doesn't ask twice. */
const asking = oncePerKey();

/**
 * Ask this user whether they'll play. Closing the window is a no.
 * @param {import("../rules/seerbones.js").Game} now
 */
const askToPlay = (now) =>
	asking(now.id, async () => {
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
		const as = yes ? await whoSitsDown(now.id) : [{}];
		await send("answer", { as, id: now.id, yes: yes === true && as !== null }, "seerbones.isOff");
	});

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
	if (awaitsAnswer(now)) askToPlay(now);
	ponder(now);
}

/** Ask a user who loads while a game waits on their answer, and have NPCs play. Called once the game is ready. */
export function watchSeerbones() {
	Hooks.on(SEERBONES_HOOK, onGame);
	// The Referee whose browser was playing the NPCs may have left, or another come.
	Hooks.on("userConnected", () => ponder(getGame()));
	onGame(getGame());
}

/**
 * Register the setting, where the game is kept, and the two ways to start one:
 * the menu of a character's sheet, and the Referee's rolls. Called during init.
 */
export function registerSeerbones() {
	registerBlogRule(SEERBONES_SETTING, "seerbones.setting", {
		onChange: (on) => {
			// Turned off part-way through a game, it takes the game off every screen.
			if (!on && getGame() && game.users.activeGM?.isSelf) writeGame(null);
		}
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
