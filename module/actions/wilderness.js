import { hexLabel } from "./hex-names.js";
import { hexTarget } from "../chat/hex-target.js";
import { chooseDialog } from "../apps/ui.js";
import { loadArtIndex, mythEntry, seerEntry } from "../book-art/art-index.js";
import { postCard, t } from "../chat/cards.js";
import { OMEN_COUNT, REALM_FLAG, TERRAIN, terrainAt } from "../rules/realm.js";
import { hexAt, hexKey, sameHex } from "../rules/realm-geometry.js";
import {
	WILDERNESS_MODES,
	companyHex,
	mythChoices,
	phaseEndCalls,
	showedOmen,
	situationResult,
	wildernessOutcome,
	wildernessSituation
} from "../rules/wilderness.js";
import { inlineDiceRolls } from "../rules/dice-text.js";
import { landmarkLabelKey, throwsOffCourse } from "../rules/landmarks.js";
import { settlesWithoutTwice, wildernessFormula, wildernessResults } from "../rules/wilderness-table.js";
import { cityOmenReplaces, cityQuestWorthy } from "../rules/city-quest.js";
import { SYSTEM_ID } from "../system-id.js";
import { getCalendar } from "./calendar.js";
import { markOmenOnEntering, phaseRoll } from "./phase-roll.js";
import { cityOmensSeen, cityQuestSetWorthy, drawCityOmen, postCityOmen } from "./city-quest.js";
import { findCompanyToken } from "./company.js";
import { heldBackFrom } from "./journey.js";
import { landmarkOfferView, nameLandmarkFromPrompt, strikeOffCourse } from "./landmarks.js";
import { getRealm, isRealmScene, sceneGeometry } from "./realm.js";
import { inCompany, sidesWithCompany } from "./knights.js";
import { keptFromMe } from "./solo.js";
import { rollBetween, tiedHint } from "./tie-roll.js";
import { omensMet, timelineLandmarkFound } from "./timeline-events.js";
import { liveRealm } from "./myth-notes.js";
import { omenSceneChips, omenSceneIds } from "./omen-scenes.js";
import { drawWildernessTable, wildernessTableAt, wildernessTableLine } from "./wilderness-table.js";
import { isCampaignRealm } from "../rules/realm-documents.js";
import { isPractice } from "../rules/tutorial.js";
import { played } from "../played.js";

/**
 * Where the Company stands: the selected Tokens, or else every Token with a
 * player owner, or of a Knight riding with the Company.
 * @param {Scene} scene
 * @param {object} g
 * @param {object} [options]
 * @param {boolean} [options.selected] Let the selected Tokens say, as a Referee acting on a hex does; off where nobody chose them.
 * @returns {{hex: object|null, split: boolean}}
 */
export function findCompany(scene, g, { selected: useSelected = true } = {}) {
	// One Token stands for the whole Company where the Realm has one (p7), so
	// there is nothing to work out and no way for the Company to be split.
	const company = findCompanyToken(scene);
	if (company) return { hex: hexAt(g, company.getCenterPoint()), split: false };

	const selected = useSelected && scene.id === canvas.scene?.id ? canvas.tokens.controlled.map((token) => token.document) : [];
	const tokens = selected.length ? selected : scene.tokens.filter((token) => sidesWithCompany(token.actor));
	return companyHex(tokens.map((token) => hexAt(g, token.getCenterPoint())));
}

/**
 * @param {Scene} scene
 * @param {object} g
 * @param {{col: number, row: number}} hex
 * @returns {boolean} Whether the Company may stand in this hex: false only where its Tokens say it's elsewhere.
 */
function companyMayBeAt(scene, g, hex) {
	const { hex: at } = findCompany(scene, g, { selected: false });
	return !at || sameHex(at, hex);
}

/**
 * Where the Company stands, with a word to the Referee where nothing says so or
 * the Company is spread over more than one hex. Shared by everything that acts
 * on the hex the Company is in.
 * @param {Scene} scene
 * @param {object} g
 * @returns {{col: number, row: number}|null} Null when no Token says where they are.
 */
export function companyHexOrWarn(scene, g) {
	const company = findCompany(scene, g);
	if (!company.hex) {
		ui.notifications.warn(t("realm.wilderness.noToken"));
		return null;
	}
	if (company.split) ui.notifications.warn(t("realm.wilderness.split", { hex: hexLabel(company.hex, scene) }));
	return company.hex;
}

/**
 * The Realm a command acts on, and where the Company stands in it. Everything
 * that acts on the Company's own hex begins here, so a Scene that is no Realm,
 * a Company with no Token on it, and a hex dire weather may be keeping it out of
 * are answered in the one place.
 * @param {Scene} scene
 * @param {{col: number, row: number}|null} [hex] Where to act, or the Company's own hex.
 * @returns {{realm: object, g: object, where: object}|null} Null with a word to the Referee.
 */
export function realmAndCompany(scene, hex = null) {
	if (!isRealmScene(scene)) {
		ui.notifications.warn(t("realm.wilderness.notRealm"));
		return null;
	}
	const g = sceneGeometry(scene);
	const where = hex ?? companyHexOrWarn(scene, g);
	if (!where) return null;
	// Played alone, nothing is searched, seen or met in a hex the Company may never have reached till the Referee says.
	if (heldBackFrom(scene, where)) {
		ui.notifications.warn(t("realm.wilderness.heldBack", { hex: hexLabel(where, scene) }));
		return null;
	}
	return { realm: getRealm(scene).realm, g, where };
}

/**
 * The Realm the Company stands in, found without a word to anybody: the one on
 * the canvas, then the one the players are shown, then any other, each first
 * where the Company's own Token is. Never the Tutorial's practice Realm, whose
 * Company is another one.
 * @returns {Scene|null} Null where no Realm shows where the Company is.
 */
export function companyRealm() {
	const realms = [...new Set([canvas?.scene, game.scenes.active, ...game.scenes])].filter(isCampaignRealm);
	return realms.find((scene) => findCompanyToken(scene)) ?? realms.find((scene) => findCompany(scene, sceneGeometry(scene)).hex) ?? null;
}

/**
 * What's in and around the hex the Company stands in, found as quietly as
 * companyRealm finds its Realm.
 * @param {Scene|null} [scene] The Realm, when it's already known.
 * @returns {{scene: Scene, situation: ReturnType<typeof wildernessSituation>}|null} Null when no Realm shows where they are.
 */
export function companySituation(scene = null) {
	const realm = scene ?? companyRealm();
	if (!realm || !isRealmScene(realm)) return null;
	const g = sceneGeometry(realm);
	const { hex } = findCompany(realm, g);
	return hex ? { scene: realm, situation: wildernessSituation(liveRealm(realm), g, hex) } : null;
}

/**
 * Whether the roll made this Phase before it ended, where the Company stands,
 * showed an Omen: a Night's camp that met one is asked whether it slept (p18),
 * though the Phase's end rolls nothing more.
 * @param {import("../rules/time.js").Calendar} [now]
 * @returns {boolean}
 */
export function omenMetThisPhase(now = getCalendar()) {
	const said = phaseRoll(now);
	if (!said?.omen) return false;
	const standing = companySituation(game.scenes.get(said.scene) ?? null);
	return Boolean(standing && sameHex(said.hex, standing.situation.hex));
}

/**
 * Ask whether the Company ends a travelling Phase or makes camp.
 * @param {Scene} scene
 * @param {{col: number, row: number}} hex
 * @returns {Promise<"travel"|"camp"|null>}
 */
async function chooseMode(scene, hex) {
	const choice = await chooseDialog({
		title: t("realm.wilderness.title"),
		icon: "fa-solid fa-tree",
		message: t("realm.wilderness.chooseMode", { hex: hexLabel(hex, scene) }),
		buttons: [
			{ action: "travel", label: t("realm.wilderness.modes.travel"), icon: "fa-solid fa-person-hiking", default: true },
			{ action: "camp", label: t("realm.wilderness.modes.camp"), icon: "fa-solid fa-campground" }
		]
	});
	return WILDERNESS_MODES.includes(choice) ? choice : null;
}

/**
 * Make the Wilderness Roll (p18) for the Company's hex on a Realm Scene: roll,
 * reveal a Landmark that's found, count the Omen a Myth shows, and whisper the
 * GMs what happened. It's the book's d6, unless the Referee has a table of their
 * own for the land or the Season, which may roll more than one result. GMs only.
 * @param {object} [options]
 * @param {Scene} [options.scene] The Realm. Defaults to the Scene on the canvas.
 * @param {{col: number, row: number}} [options.hex] Where the Company is. Defaults to where its Tokens stand.
 * @param {string|null} [options.phase] The Phase ending, when the roll is offered as it ends.
 * @param {"travel"|"camp"|null} [options.mode] How the Company spent the Phase, when the Referee
 *   has already said: then nothing more is asked.
 * @param {boolean} [options.atBarrier] The Phase was wasted trying to cross a Barrier.
 * @param {import("../rules/time.js").Calendar|null} [options.enteredAt] The Phase the Company came into
 *   the hex, when it's the Omen shown as they came in (p27): kept as that Phase's roll.
 * @param {boolean} [options.stay] The Phase's end made the roll and the Phase stands, for what it brings to be
 *   played out before the calendar moves: kept as that Phase's roll.
 * @returns {Promise<object|null>} The outcome, or null when nothing was rolled. Where the roll had several
 *   results, `result` is "several" and `outcomes` holds each.
 */
export async function wildernessRoll({ scene = canvas.scene, hex = null, phase = null, mode: known = null, atBarrier = false, enteredAt = null, stay = false } = {}) {
	if (!game.user.isGM) return null;
	const place = realmAndCompany(scene, hex);
	if (!place) return null;
	const { g, where } = place;

	// Read afresh for each result, since the one before may have shown a Myth's Omen or found the Landmark.
	const around = () => {
		const { realm: whole } = getRealm(scene);
		// A resolved Myth is done with Omens, even in its own hex, until another replaces it (p27).
		const realm = liveRealm(scene, whole);
		const situation = wildernessSituation(realm, g, where);
		// A Phase wasted at a Barrier was spent out at it, so it still causes the roll even setting out from a Holding (p18).
		return { whole, realm, situation: atBarrier ? { ...situation, holding: null } : situation };
	};
	const { realm, situation: standing } = around();
	const calls = phaseEndCalls(standing);
	// A Phase ending in a Holding passes with no word, since a Holding isn't Wilderness.
	if (phase && calls === "none") return null;
	const rolling = calls === "roll";
	const mode = known ?? (rolling ? await chooseMode(scene, where) : "travel");
	if (!mode) return null;

	const calendar = getCalendar();
	const terrain = terrainAt(realm, g, where);
	const table = wildernessTableAt(terrain, calendar.season);
	// Loaded while the dice roll, and waited for only as the first result is shown.
	const index = loadArtIndex();
	const rolls = [];
	const outcomes = [];
	const results = [];
	const recorded = [];
	// Each Omen of the City is kept as it's rolled, so the next result knows whether the quest has ended,
	// and its card follows the Wilderness card.
	const cityOmens = [];

	/**
	 * Settle one result and bring it about.
	 * @param {boolean} again Whether it's one of two a "roll twice more" called for.
	 * @returns {Promise<object>} The outcome.
	 */
	const settle = async (again) => {
		const { whole, situation } = around();
		// The Landmark is met once, however often the dice turn it up.
		const landmarkSeen = outcomes.some(({ result }) => result === "landmark");
		const { outcome, city } = rolling
			? await rollOutcome({ scene, whole, situation, table, mode, season: calendar.season, again, landmarkSeen, rolls })
			: { outcome: wildernessOutcome(whole, situation), city: null };
		if (city) cityOmens.push(city);
		outcomes.push(outcome);
		results.push(await meetOutcome({ scene, g, where, outcome, city, phase, index, calendar, rolls, recorded }));
		return outcome;
	};
	// With no roll to make, there's one result. One that says "roll twice more" is followed by those two,
	// which are rolled over rather than calling for more.
	for (let left = rolling ? wildernessResults(table) : 1; left > 0; left--) {
		if ((await settle(false)).result === "twice") {
			await settle(true);
			await settle(true);
		}
	}

	const winter = calendar.season === "winter";
	await Promise.all([
		postCard(null, "wilderness", {
			// A Ruin's echo reads the Myths of the Realm the roll was made for, whichever Scene is on the canvas.
			scene: scene?.id ?? null,
			hex: hexTarget(where, scene),
			terrain: terrain ? t(`realm.terrain.${TERRAIN[terrain - 1]}`) : null,
			mode: rolling ? t(`realm.wilderness.modes.${mode}`) : null,
			// Rolled as a Phase ends, it says whose roll it is: the calendar may read the next by the time it's read out.
			ends: phase ? t("realm.wilderness.ends", { phase: t(`time.phases.${phase}`) }) : null,
			// The Referee's own table says which it was and how it was rolled.
			table: rolling ? wildernessTableLine(table) : null,
			results,
			winter: winter ? t("time.winterReminder") : null
		}, { rolls, mode: "gm" }),
		...recorded
	]);
	for (const drawn of cityOmens) await postCityOmen(drawn);
	played("wilderness", { scene });

	const outcome = outcomes.length === 1 ? outcomes[0] : { result: "several", outcomes };
	// Made for the Company's hex before the Phase ends, as they came in, from the rules beside the map or the
	// hex's own page, or by a Phase's end that stayed: it is this Phase's roll, so the Phase's end doesn't
	// start with another ticked.
	if (stay || (!phase && (enteredAt || companyMayBeAt(scene, g, where)))) {
		// How the Phase was spent, where the Referee said: merely coming into a hex says nothing of it.
		const spent = rolling ? mode : known;
		await markOmenOnEntering(scene, where, { when: enteredAt ?? calendar, omen: showedOmen(outcome), mode: enteredAt ? null : spent, ended: stay });
	}
	return outcome;
}

/**
 * Roll one result of the Wilderness Roll, and whatever picks the Myth it falls to.
 * @param {object} options
 * @param {Scene} options.scene
 * @param {object} options.whole The whole Realm, so one whose Myths are all resolved has nothing left to show rather than no Myths.
 * @param {ReturnType<typeof wildernessSituation>} options.situation
 * @param {import("../rules/wilderness-table.js").WildernessTable} options.table
 * @param {"travel"|"camp"} options.mode
 * @param {string} options.season Now: a Willow is found only in its own.
 * @param {boolean} options.again Whether it's one of two a "roll twice more" called for, which another such is rolled over on.
 * @param {boolean} options.landmarkSeen Whether an earlier result of the roll found the Landmark.
 * @param {Roll[]} options.rolls The card's, which its dice join.
 * @returns {Promise<{outcome: object, city: object|null}>} `city` where an Omen of the City comes in place of a random
 *   Myth's (p172): the one drawCityOmen rolled, for its card to follow.
 */
async function rollOutcome({ scene, whole, situation, table, mode, season, again, landmarkSeen, rolls }) {
	// A table with nothing else on it would be rolled over for ever, so there it's let go as all clear.
	const rollOver = again && settlesWithoutTwice(table, mode);
	let roll;
	let result;
	do {
		roll = await new Roll(wildernessFormula(table)).evaluate();
		result = situationResult(roll.total, mode, situation, season, table);
	} while (rollOver && result === "twice");
	rolls.push(roll);
	const d6 = roll.total;
	if (again && result === "twice") return { outcome: { result: "allClear", d6 }, city: null };

	// Worthy while a living Knight-Radiant rides with the Company, unless the Referee has said otherwise.
	// The City's Omens are the campaign's, so none is spent on the practice ground.
	const worthy = !isPractice(scene) && cityOmenReplaces(result, cityQuestWorthy(game.actors.filter(inCompany), cityQuestSetWorthy()), cityOmensSeen());
	// Rolled now, so where it ends the quest a later result of the same roll goes back to the Myths.
	const city = worthy ? await drawCityOmen() : null;
	// No Myth's Omen is spent when the City's stands in for it.
	if (city) return { outcome: { result, d6 }, city };
	const between = await rollBetween(mythChoices(situation, result));
	if (between.shown) rolls.push(between.shown);
	return { outcome: wildernessOutcome(whole, situation, { mode, d6, pick: between.pick, season, table, landmarkSeen }), city };
}

/**
 * Bring about one result of the Wilderness Roll: the Omen counted, the Landmark
 * revealed and named, the Roll Table drawn from.
 * @param {object} options
 * @param {object} options.outcome From wildernessOutcome. A Landmark named here takes its name in it.
 * @param {Roll[]} options.rolls The card's, which a Roll Table's dice join.
 * @param {Promise<unknown>[]} options.recorded What the card needn't wait for, to be waited on beside it.
 * @returns {Promise<object>} The result as the card shows it.
 */
async function meetOutcome({ scene, g, where, outcome, city, phase, index, calendar, rolls, recorded }) {
	const updates = [];
	const myth = {};
	if (outcome.myth && !outcome.complete) myth[`flags.${SYSTEM_ID}.${REALM_FLAG}.omen`] = outcome.omen;
	// Played alone, a Company in a Myth's own hex has found it, however it came there.
	if (outcome.result === "mythHex" && !outcome.myth.revealed && keptFromMe()) myth.hidden = false;
	// One update for the Myth's Tile, which may both count an Omen and come into view.
	if (Object.keys(myth).length) updates.push({ _id: outcome.myth.id, ...myth });
	const revealLandmark = outcome.result === "landmark" && !outcome.landmark.revealed;
	if (revealLandmark) updates.push({ _id: outcome.landmark.id, hidden: false });
	// The Tile hooks in omens.js write the Omen met on the Timeline, where the Company stands.
	if (updates.length) await scene.updateEmbeddedDocuments("Tile", updates, omensMet({ hex: where }));
	// A Landmark met for the first time takes its name from a prompt of the book's (p14).
	const named = outcome.result === "landmark" ? await nameLandmarkFromPrompt(scene, outcome.landmark) : null;
	if (named) outcome.landmark = { ...outcome.landmark, name: named.name };
	// Written once the reveal and the name are, so the Timeline reads the hex as the players now know it.
	if (revealLandmark) recorded.push(timelineLandmarkFound(scene, outcome.landmark.hex));

	// A Curse throws the Company off course, so the next travelling Phase is blind (p14): the Company's
	// own roll, not one the Referee makes for a hex it isn't in. Where nothing says where it is, it's the Company's.
	// A Curse on the practice ground throws nobody of the campaign's off course.
	if (outcome.landmark && !isPractice(scene) && throwsOffCourse(outcome.landmark.type) && companyMayBeAt(scene, g, where)) await strikeOffCourse(calendar);

	const drawn = outcome.draw ? await drawWildernessTable(outcome.draw) : null;
	if (drawn?.roll) rolls.push(drawn.roll);
	return resultContext({ index: await index, outcome, revealLandmark, scene, city, named, phase, drawn });
}

/**
 * @returns {object} One result as the Wilderness card shows it.
 */
function resultContext({ index, outcome, revealLandmark, scene, city, named, phase, drawn }) {
	let myth = null;
	if (outcome.myth) {
		const { name, page, entry } = mythEntry(index, outcome.myth);
		myth = {
			number: outcome.myth.number,
			name,
			page,
			img: entry?.path ?? null,
			complete: outcome.complete,
			omen: t("realm.wilderness.omen", { omen: outcome.omen, count: OMEN_COUNT }),
			omenText: outcome.complete ? null : entry?.omens?.[outcome.omen - 1] ?? null,
			// A rule the page sets on all its Omens, such as where the Company must be to meet them.
			omensNote: outcome.complete ? null : entry?.omensNote || null,
			// The Scenes the Referee linked to the Omen just met, each to be activated from the card.
			scenes: outcome.complete ? [] : omenSceneChips(omenSceneIds(scene, outcome.myth, { entry })[outcome.omen - 1])
		};
	}

	let landmark = null;
	if (outcome.landmark) {
		const { type, name, seer, hex, variant } = outcome.landmark;
		let seerLine = null;
		if (seer) {
			const reference = seerEntry(index, seer);
			// A Seer the Referee wrote has no page in the book.
			seerLine = reference.page
				? t("realm.wilderness.seer", { seer: reference.name, page: reference.page })
				: t("realm.wilderness.seerOwn", { seer: reference.name });
		}
		landmark = {
			type: t(landmarkLabelKey(outcome.landmark)),
			name: name || null,
			seer: seerLine,
			promptFrom: named ? t("realm.landmarks.promptFrom", { myth: named.myth, page: named.page }) : null,
			key: hexKey(hex),
			revealed: revealLandmark,
			// What this sort of Landmark asks of the travellers who found it (p14).
			...landmarkOfferView(type, variant)
		};
	}

	const words = outcome.text?.trim();
	return {
		d6: outcome.d6,
		// The Referee's own words stand in for the result's, and a Roll Table's draw under them or alone. A die
		// in their words rolls from the card, for the Referee alone like the words themselves.
		result: words ? inlineDiceRolls(words, { command: "gmr" }) : drawn?.name && drawn.html.length ? drawn.name : t(`realm.wilderness.results.${outcome.result}`),
		drawn: drawn && {
			html: drawn.html,
			none: drawnNothing(drawn),
			// Every result drawn, from a table that doesn't put them back: one press draws it afresh.
			reset: drawn.usedUp ? { uuid: drawn.uuid, label: t("realm.wilderness.table.reset.button", { name: drawn.name }) } : null
		},
		myth,
		tied: outcome.tied ? tiedHint(outcome.tied) : null,
		landmark,
		// A Phase ended in a Myth's own hex finds the Knights ready for its Omen (p18). Merely coming in doesn't.
		drop: phase && outcome.result === "mythHex" && !outcome.complete ? t("realm.wilderness.drop") : null,
		// Once the Company is worthy of the City Quest, an Omen of the City comes in place of a random Myth's (p172).
		cityQuest: city ? t("cityQuest.wildernessHint") : null
	};
}

/**
 * @param {{name: string|null, html: string[], missing: boolean, usedUp?: boolean, failed?: boolean}} drawn
 * @returns {string|null} Why a Roll Table gave nothing, where it did.
 */
function drawnNothing({ name, html, missing, usedUp = false, failed = false }) {
	if (missing) return t("realm.wilderness.table.drawGone");
	if (failed) return t("realm.wilderness.table.drawFailed", { name });
	if (html.length) return null;
	return t(`realm.wilderness.table.${usedUp ? "drawUsedUp" : "drawEmpty"}`, { name });
}
