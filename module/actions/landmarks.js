import { hexLabel } from "./hex-names.js";
import { chooseOne } from "../apps/actor-pick.js";
import { loadArtIndex, mythEntry, pageNote } from "../book-art/art-index.js";
import { promptsForEntry } from "../book-art/myth-tables.js";
import { postCard, t } from "../chat/cards.js";
import { MYTH_PROMPTS_VERSION } from "../rules/book-art.js";
import { LANDMARK_EFFECTS, hasBookPrompt, landmarkEffect, landmarkOffers, landmarkPrompt, offCourseShown, offCourseState, throwsOffCourse } from "../rules/landmarks.js";
import { cameFrom } from "../rules/journey.js";
import { BLOG_LANDMARKS_URL, GUARDED_LANDMARK, featureAt, isBlogLandmark, isLandmarkVariant } from "../rules/realm.js";
import { editFeature } from "../rules/realm-edits.js";
import { nextPhase } from "../rules/time.js";
import { GRIND_TOLL_OFFER } from "../rules/knightly-grind.js";
import { VIRTUES } from "../rules/virtues.js";
import { throwSpread } from "./book-flip.js";
import { getCalendar } from "./calendar.js";
import { companyTokenHex, setCompanyHex } from "./company.js";
import { rollFreeMyth } from "./gm-toolkit.js";
import { getJourney } from "./journey.js";
import { phaseRollAt } from "./phase-roll.js";
import { liveRealm } from "./myth-notes.js";
import { mythRollTaken } from "../rules/gm-toolkit.js";
import { editRealm, editRealmByHand, getRealm, isRealmScene, sceneGeometry } from "./realm.js";
import { rollRefereeTable } from "./referee-rolls.js";
import { advancePhase, chooseCompany, virtueLoss } from "./time.js";
import { restoreVirtueOfEach } from "./recovery.js";
import { clearOffCourse, getOffCourse, setOffCourse } from "./off-course.js";
import { awardGloryTo } from "./glory.js";
import { GRIND_ICON, knightlyGrindOn, takeLandmarkToll } from "./knightly-grind.js";

/**
 * What a Landmark asks of the Company that finds it (p14): a Monument's
 * Sacrament, a Hazard pushed through, a Curse's blight, a Ruin's echo of a Myth
 * the Realm doesn't hold. The rules themselves are in rules/landmarks.js; here
 * they are rolled, written and told to the table.
 */

/**
 * Ask who among the Company takes a Landmark up on what it offers. A Referee
 * who closes the window is taken to have thought better of it, and one who
 * picks nobody is told that nothing came of it.
 * @param {object} ask As chooseCompany takes it.
 * @returns {Promise<Actor[]|null>} Those who took part, or null where none did.
 */
async function whoTakesPart(ask) {
	const company = await chooseCompany(ask);
	if (!company) return null;
	if (!company.length) {
		ui.notifications.info(t("realm.landmarks.nobody"));
		return null;
	}
	return company.map(({ actor }) => actor);
}

/**
 * A Curse throws the Company off course, so travel in the next Phase counts as
 * travelling blind (p14). Called when a Wilderness Roll finds one. GMs only.
 * @param {import("../rules/time.js").Calendar} [calendar] When it struck. Now, by default.
 * @returns {Promise<unknown>|undefined}
 */
export function strikeOffCourse(calendar = getCalendar()) {
	return setOffCourse({ ...calendar });
}

/**
 * Where a Curse's blight stands, for a page that wants to say so.
 * @param {import("../rules/time.js").Calendar} [calendar] Now, by default.
 * @returns {{state: string|null, shown: boolean, line: string|null}}
 */
export function offCourseNow(calendar = getCalendar()) {
	const struck = getOffCourse();
	const state = offCourseState(struck, calendar);
	const shown = offCourseShown(struck, calendar);
	return { state, shown, line: shown ? t(`realm.landmarks.offCourse.${state}`) : null };
}

/**
 * Roll Travelling Blind (p18) for a Company thrown off course. Before the Phase
 * the Curse blights, the roll stands for that Phase's travel and the blight is let
 * go; in it, the blight stays, since each of the Company's moves then is rolled
 * for (travelCursed), and this roll is for travel made off the map. GMs only.
 * @returns {Promise<object|null>}
 */
export async function rollTravellingBlind() {
	if (!game.user.isGM) return null;
	const rolled = await rollRefereeTable("blind");
	if (offCourseState(getOffCourse(), getCalendar()) !== "live") await clearOffCourse();
	return rolled;
}

/**
 * A Landmark found by a Phase's Wilderness Roll is met as that Phase ends (p18).
 * Where the roll was made and the Phase still stands, what takes a Phase to do
 * takes the next one, so the Phase is ended first. GMs only.
 * @param {Scene|null} scene
 * @param {{col: number, row: number}|null} hex Where the Company met it.
 * @returns {Promise<boolean>} False where the Phase was left standing, so nothing is done yet.
 */
async function phaseOverFirst(scene, hex) {
	const now = getCalendar();
	if (!phaseRollAt(scene, hex, now)?.ended) return true;
	const [phase, next] = [now, nextPhase(now)].map((each) => t(`time.phases.${each.phase}`));
	return Boolean(await advancePhase({ scene, note: t("realm.landmarks.phaseOverFirst", { phase, next }) }));
}

/**
 * A Monument's Sacrament (p14): a Phase spent there restores SPI just as a
 * Sacrament would, so the Phase's end is offered once it's done, as a Remedy's
 * is (p9). Closing that window lets the Phase stand. GMs only.
 * @param {Scene|null} [scene] The Realm, and where on it the Monument is, where that's known.
 * @param {{col: number, row: number}|null} [hex]
 * @returns {Promise<object[]|null>} The card's entries, or null if nobody took part.
 */
export async function restoreAtMonument(scene = null, hex = null) {
	if (!game.user.isGM) return null;
	const virtue = LANDMARK_EFFECTS.monument.virtue;
	const abbr = t(`virtues.${virtue}.abbr`);
	const company = await whoTakesPart({
		title: t("realm.landmarks.effects.monument.offer"),
		icon: LANDMARK_EFFECTS.monument.icon,
		intro: t("realm.landmarks.monumentIntro", { virtue: abbr }),
		ok: t("recovery.restore", { virtue: abbr }),
		// Every traveller there, steeds and followers too, as a Remedy reaches the whole Company (p9).
		companions: true
	});
	if (!company || !(await phaseOverFirst(scene, hex))) return null;

	const entries = await restoreVirtueOfEach(company, virtue, "landmark");
	await postCard(null, "report", {
		title: t("realm.landmarks.effects.monument.offer"),
		tagline: t("realm.landmarks.monument"),
		entries,
		hint: t("realm.landmarks.monumentHint")
	});
	await advancePhase();
	return entries;
}

/**
 * Push through a Hazard (p14): everybody who does, steeds and followers among
 * them, loses d6 of a Virtue, most often VIG. The Referee is asked which, from a
 * list with VIG first, since the book leaves it to the moment. GMs only.
 * @returns {Promise<object[]|null>}
 */
export async function pushThroughHazard() {
	if (!game.user.isGM) return null;
	const usual = LANDMARK_EFFECTS.hazard.virtue;
	const title = t("realm.landmarks.effects.hazard.offer");
	const icon = LANDMARK_EFFECTS.hazard.icon;
	const order = [usual, ...VIRTUES.filter((key) => key !== usual)];
	const virtue = (await chooseOne(order.map((key) => ({ key, name: t(`virtues.${key}.label`) })), {
		title,
		icon,
		message: t("realm.landmarks.hazardWhich"),
		ok: t("realm.landmarks.hazardPick"),
		full: true
	}))?.key;
	if (!virtue) return null;

	const company = await whoTakesPart({
		title: t("realm.landmarks.effects.hazard.offer"),
		icon: LANDMARK_EFFECTS.hazard.icon,
		intro: `${t("realm.landmarks.hazardIntro", { virtue: t(`virtues.${virtue}.abbr`) })} ${t("time.hardship.intro")}`,
		ok: t("time.hardship.roll"),
		companions: true
	});
	if (!company) return null;
	// No hardship of the book's list, but the same d6 in a Virtue (p14).
	return virtueLoss(company, virtue, { title: t("realm.landmarks.effects.hazard.offer") });
}

/**
 * Turn back from a Hazard (p14): the Company's Token steps back
 * into the hex it came from, which its journey records. It is travelling like
 * any other, so the Phase moves on when the Referee says. GMs only.
 * @param {Scene} scene The Realm.
 * @returns {Promise<{col: number, row: number}|null>} The hex gone back to, or null with a word to the Referee.
 */
export async function goBackTheWayYouCame(scene) {
	if (!game.user.isGM || !isRealmScene(scene)) return null;
	const here = companyTokenHex(scene);
	if (!here) {
		ui.notifications.warn(t("realm.landmarks.goBack.noToken"));
		return null;
	}
	const back = cameFrom(getJourney(scene), sceneGeometry(scene), here);
	if (!back) {
		ui.notifications.warn(t("realm.landmarks.goBack.unknown"));
		return null;
	}
	if (!(await phaseOverFirst(scene, here))) return null;
	await setCompanyHex(scene, back);
	ui.notifications.info(t("realm.landmarks.goBack.done", { hex: hexLabel(back, scene) }));
	return back;
}

/**
 * The prompt a spread of the book prints for a Landmark of this type.
 * @param {object|null} index The art index.
 * @param {{d6: number, d12: number}} spread
 * @param {string} type One of LANDMARK_TYPES.
 * @returns {Promise<{prompt: string|null, myth: string, page: number, entry: object|null}>}
 */
async function spreadPrompt(index, spread, type) {
	const { name, page, entry } = mythEntry(index, spread);
	const prompts = await promptsForEntry(index, entry, { page, versionFloor: MYTH_PROMPTS_VERSION });
	return { prompt: landmarkPrompt(prompts, type), myth: name, page, entry };
}

/**
 * A Ruin's echo (p14): it hints at a Myth picked at random from those the
 * Realm isn't playing out now, a resolved one among them, which may come back,
 * and that no other Ruin of the Realm echoes. A Ruin keeps the Myth it echoes once
 * rolled, so asking again tells the same story, until that Myth comes into the
 * Realm and another is rolled. The Myth is whispered to the
 * Referee with the ruin its page suggests, who decides how the ruin hints at
 * it. GMs only.
 * @param {Scene} scene The Realm.
 * @param {{col: number, row: number}|null} [hex] Where the Ruin is, so it keeps the Myth.
 * @returns {Promise<{d6: number, d12: number, name: string}|null>}
 */
export async function echoRuin(scene, hex = null) {
	if (!game.user.isGM || !scene) return null;
	const { realm } = getRealm(scene);
	const ruin = hex ? featureAt(realm, hex).landmark : null;
	const live = liveRealm(scene, realm);
	// A kept echo stands until its Myth comes into the Realm: then the Ruin hints at another.
	const echoed = ruin?.type === "ruin" ? ruin.echo ?? null : null;
	const kept = echoed && !mythRollTaken(live, echoed) ? echoed : null;
	// Unless it already echoes one, any Myth the Realm isn't playing out now (p14): one the group
	// resolved is over there, and may come back, as a Ruin's Myth may. Each Ruin hints at a Myth
	// of its own, as the book's author has said, so one another Ruin echoes is passed over too.
	const others = (realm.landmarks ?? []).filter((landmark) => landmark.type === "ruin" && landmark.echo && landmark !== ruin).map((landmark) => landmark.echo);
	const rolled = kept ? null : await rollFreeMyth({ ...live, myths: [...(live.myths ?? []), ...others] });
	const echo = kept ?? { d6: rolled.d6, d12: rolled.d12 };
	const rolls = rolled?.rolls ?? [];
	if (!kept && ruin?.type === "ruin") await editRealm(scene, (current, g) => editFeature(current, g, hex, { echo }));

	const { prompt, myth, page, entry } = await spreadPrompt(await loadArtIndex(), echo, "ruin");
	await postCard(null, "omen", {
		title: myth,
		tagline: pageNote(page),
		img: entry?.path ?? null,
		omen: t("realm.landmarks.ruinEchoes"),
		text: prompt ? t("realm.landmarks.ruinPrompt", { prompt }) : null,
		hint: t("realm.landmarks.ruinHint")
	}, { rolls, mode: "gm" });
	return { ...echo, name: myth };
}

/**
 * Name a Landmark with the prompt a spread prints for its type.
 * @param {Scene} scene The Realm.
 * @param {{col: number, row: number}} hex Where the Landmark stands.
 * @param {string} type The Landmark's type.
 * @param {{d6: number, d12: number}} spread
 * @param {object|null} index The art index.
 * @param {object} [options]
 * @param {boolean} [options.byHand=true] False where play names it, which Undo on the map leaves be.
 * @returns {Promise<{name: string, myth: string, page: number}|null>} Null where the page wasn't read.
 */
async function nameFromSpread(scene, hex, type, spread, index, { byHand = true } = {}) {
	const { prompt, myth, page } = await spreadPrompt(index, spread, type);
	if (!prompt) return null;
	await renameLandmark(scene, hex, prompt, { byHand });
	return { name: prompt, myth, page };
}

/**
 * Give a Landmark met for the first time, and still without a name, the prompt
 * the book prints for its type along the foot of a random spread (p14, p16).
 * The prompt becomes its name, kept on the map for the Referee to change. The
 * dice are rolled quietly: the Wilderness card tells what came of them. GMs only.
 * @param {Scene} scene The Realm.
 * @param {object} landmark As the Realm holds it.
 * @returns {Promise<{name: string, myth: string, page: number}|null>} Null where
 *   it has a name already, or no prompt could be read.
 */
export async function nameLandmarkFromPrompt(scene, landmark) {
	// The Referee's own Landmarks and the blog's have no prompt on a Myth's page, so are called by their kind.
	if (!game.user.isGM || !scene || !landmark || landmark.name || !hasBookPrompt(landmark.type)) return null;
	const [d6, d12] = await Promise.all([new Roll("1d6").evaluate(), new Roll("1d12").evaluate()]);
	return nameFromSpread(scene, landmark.hex, landmark.type, { d6: d6.total, d12: d12.total }, await loadArtIndex(), { byHand: false });
}

/**
 * Flip to a random spread for another name for a Landmark: the prompt that
 * spread prints for its type (p14, p179). The dice are thrown for the GMs only,
 * as Flip the Book throws them. GMs only.
 * @param {Scene} scene The Realm.
 * @param {{col: number, row: number}} hex Where the Landmark stands.
 * @returns {Promise<{name: string, myth: string, page: number}|null>} Null where
 *   no Landmark stands there, or the page wasn't read.
 */
export async function rerollLandmarkName(scene, hex) {
	if (!game.user.isGM || !isRealmScene(scene) || !hex) return null;
	const landmark = featureAt(getRealm(scene).realm, hex).landmark;
	if (!landmark || !hasBookPrompt(landmark.type)) return null;
	const [spread, index] = await Promise.all([throwSpread(), loadArtIndex()]);
	const named = await nameFromSpread(scene, hex, landmark.type, spread, index);
	if (!named) ui.notifications.warn(t("realm.landmarks.promptUnread"));
	return named;
}

/**
 * Give the Landmark in a hex a name of the Referee's own. A blank one leaves it
 * called by its type, as Edit this hex's box did. GMs only.
 * @param {Scene} scene The Realm.
 * @param {{col: number, row: number}} hex
 * @param {string} name
 * @param {object} [options]
 * @param {boolean} [options.byHand=true] Whether Undo on the map can take it back: not where play names it.
 * @returns {Promise<void>}
 */
export async function renameLandmark(scene, hex, name, { byHand = true } = {}) {
	if (!game.user.isGM || !isRealmScene(scene) || !hex) return;
	await (byHand ? editRealmByHand : editRealm)(scene, (current, g) => editFeature(current, g, hex, { name }));
}

/**
 * Carry out what a Landmark offers, by the offer's own name. Given a hex, the
 * Landmark there must still offer it.
 * @param {string} offer One of LANDMARK_OFFERS.
 * @param {object} [options]
 * @param {Scene} [options.scene] The Realm, which a Ruin's echo needs.
 * @param {{col: number, row: number}|null} [options.hex] Where the Landmark is, so a Ruin keeps its Myth.
 * @returns {Promise<unknown>} Nothing for an offer that doesn't exist.
 */
export function takeLandmarkOffer(offer, { scene = canvas.scene, hex = null } = {}) {
	const act = OFFER_ACTIONS[offer];
	if (!act) return Promise.resolve(null);
	const type = hex && isRealmScene(scene) ? featureAt(getRealm(scene).realm, hex).landmark?.type : null;
	// A card from before the Landmark was taken away or changed offers what's no longer there.
	if (hex && isRealmScene(scene) && !landmarkOffers(type, { grind: knightlyGrindOn() }).includes(offer)) {
		ui.notifications.warn(t("realm.landmarks.offerGone"));
		return Promise.resolve(null);
	}
	return act(scene, hex, type);
}

/** What each of LANDMARK_OFFERS does when it's taken up. */
const OFFER_ACTIONS = Object.freeze({
	restoreSpirit: (scene, hex) => restoreAtMonument(scene, hex),
	pushThrough: () => pushThroughHazard(),
	echoMyth: (scene, hex) => echoRuin(scene, hex),
	goBack: (scene) => goBackTheWayYouCame(scene),
	// The Knightly Grind's toll for a Curse or a Ruin found (actions/knightly-grind.js).
	[GRIND_TOLL_OFFER]: (_scene, _hex, type) => takeLandmarkToll(type)
});

/**
 * What a Landmark of this type offers, for a card or a page to show: a button
 * for each thing it lets the Company do, none where it asks nothing. The blog's
 * kinds say where they come from, and one of a few says which it is.
 * @param {string} type One of LANDMARK_TYPES.
 * @param {string} [variant] Which Grotto, Fountain or Willow it is.
 * @returns {{text: string, variantText: string|null, credit: {text: string, url: string}|null,
 *   offers: {key: string, label: string, icon: string}[], offCourse: boolean}|null}
 */
export function landmarkOfferView(type, variant) {
	const effect = landmarkEffect(type);
	if (!effect) return null;
	const offers = landmarkOffers(type, { grind: knightlyGrindOn() }).map((key) => {
		if (key === GRIND_TOLL_OFFER) return { key, label: t(`knightlyGrind.tolls.${type}.name`), icon: GRIND_ICON };
		return key === effect.offer
			? { key, label: t(`realm.landmarks.effects.${type}.offer`), icon: effect.icon }
			: { key, label: t(`realm.landmarks.effects.${type}.also`), icon: effect.alsoIcon };
	});
	return {
		text: t(`realm.landmarks.effects.${type}.text`),
		variantText: isLandmarkVariant(type, variant) ? t(`realm.landmarks.variants.${type}.${variant}.text`) : null,
		credit: isBlogLandmark(type) ? { text: t("realm.landmarks.blog.credit"), url: BLOG_LANDMARKS_URL } : null,
		offers,
		offCourse: throwsOffCourse(type)
	};
}

/**
 * Mark a Bridge's Knight beaten, or not. Beating them wins the Company passage
 * for good and 1 Glory, so marking it won asks the Referee which Knights won
 * it. Closing that window leaves the mark but gives no Glory, and taking the
 * mark off takes none back, so a Bridge whose Glory was given never offers it again. GMs only.
 * @param {Scene} scene The Realm.
 * @param {{col: number, row: number}} hex Where the Bridge stands.
 * @param {boolean} won
 * @returns {Promise<boolean>} Whether anything changed.
 */
export async function markBridgeWon(scene, hex, won) {
	if (!game.user.isGM || !isRealmScene(scene) || !hex) return false;
	const bridge = featureAt(getRealm(scene).realm, hex).landmark;
	if (bridge?.type !== GUARDED_LANDMARK || Boolean(bridge.won) === Boolean(won)) return false;
	await editRealmByHand(scene, (current, g) => editFeature(current, g, hex, { won: Boolean(won) }));
	if (!won || bridge.gloried) return true;
	// The Glory given is play, not an edit: Undo on the map can take the mark back but not the Glory, so it can't be given twice.
	if (await awardGloryTo("bridge")) await editRealm(scene, (current, g) => editFeature(current, g, hex, { gloried: true }));
	return true;
}
