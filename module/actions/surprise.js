import { isActiveGM } from "../active-gm.js";
import { inputDialog } from "../apps/ui.js";
import { postCard, t } from "../chat/cards.js";
import { contextMenuEntry } from "../compat.js";
import { BATTLEFIELD_FLAG, battlefieldOf } from "../rules/battlefield.js";
import { SYSTEM_ID } from "../system-id.js";
import { uncertainInitiativeOn } from "./big-companies.js";
import { fightsWithCompany } from "./knights.js";
import { evaluateSave, saveContext } from "./saves.js";

/**
 * Anybody caught unready for a fight makes a CLA Save, or sits out the first
 * turn (Surprise, p8). The GM ticks who was caught unready, and one card
 * shows every Save. GMs only.
 * @param {Combat|null} [combat] The encounter. Defaults to the active one.
 * @param {object} [options]
 * @param {(actor: Actor) => boolean} [options.caught] Who comes ticked as the window opens, as the Company does on
 *   a Battlefield made with them caught unready.
 * @returns {Promise<{name: string, actor: Actor, save: import("./saves.js").SaveResult}[]|null>}
 */
export async function rollSurprise(combat = game.combat, { caught = null } = {}) {
	if (!game.user.isGM) return null;

	// One entry per character, even if they have more than one Combatant.
	const combatants = [];
	const seen = new Set();
	for (const combatant of combat?.combatants ?? []) {
		const { actor } = combatant;
		if (!actor?.system?.virtues || seen.has(actor.uuid)) continue;
		seen.add(actor.uuid);
		combatants.push({ name: combatant.name, actor });
	}
	if (!combatants.length) {
		ui.notifications.warn(t("surprise.noCombatants"));
		return null;
	}
	const uncertain = uncertainInitiativeOn();

	const data = await inputDialog({
		title: t("surprise.title"),
		icon: "fa-solid fa-bolt",
		template: "surprise",
		// With initiative uncertain, the players' own come ticked: in a plain fight each Saves or misses the first turn (actions/big-companies.js).
		context: {
			combatants: combatants.map(({ name, actor }, index) => ({
				index,
				name,
				checked: (uncertain && Boolean(actor.hasPlayerOwner)) || Boolean(caught?.(actor))
			})),
			uncertain
		},
		ok: { label: t("surprise.roll"), icon: "fa-solid fa-dice" }
	});
	if (!data) return null;

	const unready = combatants.filter((_entry, index) => data[`unready-${index}`]);
	if (!unready.length) {
		ui.notifications.info(t("surprise.nobody"));
		return null;
	}

	const results = [];
	for (const entry of unready) results.push({ ...entry, save: await evaluateSave(entry.actor, "cla") });
	// Whoever failed misses the first turn, which the tracker skips for them.
	const missed = new Set(results.filter(({ save }) => !save.passed).map(({ actor }) => actor.uuid));
	const surprised = [...(combat?.combatants ?? [])].filter((combatant) => combatant.actor && missed.has(combatant.actor.uuid));
	if (surprised.length) await combat.updateEmbeddedDocuments("Combatant", surprised.map(({ id }) => ({ _id: id, [`flags.${SYSTEM_ID}.${SURPRISED_FLAG}`]: true })));
	await postCard(null, "surprise", {
		entries: results.map(({ name, save }) => ({
			name,
			save: saveContext(save),
			outcome: t(save.passed ? "surprise.acts" : "surprise.misses")
		}))
	}, { rolls: results.map(({ save }) => save.roll) });
	// Rolled once the fight is under way, a surprised Combatant whose turn it already is sits it out now.
	if (surprised.length) await skipSurprised(combat);
	return results;
}

/** Marks a Combatant who failed the Surprise Save and so misses the first turn. */
const SURPRISED_FLAG = "surprised";

/**
 * Pass over a surprised Combatant's turn in the first round. GMs only, and on
 * one client alone: the active GM's as a turn comes round, or that of whoever
 * rolled the Saves, who may be another.
 * @param {Combat} combat
 */
async function skipSurprised(combat) {
	if (!combat?.started || combat.round > 1) return;
	const current = combat.combatant;
	if (!current?.getFlag(SYSTEM_ID, SURPRISED_FLAG)) return;
	await postCard(null, "note", { icon: "fa-solid fa-bolt", text: t("surprise.skipped", { name: current.name }) });
	await combat.nextTurn();
}

/** Called during init. */
export function registerSurpriseHooks() {
	// Round 0 becoming 1 is a turn change too; combatStart comes before the Combat has started.
	Hooks.on("combatTurnChange", (combat) => {
		if (isActiveGM()) skipSurprised(combat);
	});
	// With initiative uncertain, every fight opens on the Surprise window, for the Referee who began it: Foundry
	// calls this in their browser alone, whether or not they're the active GM. So does a fight on a Battlefield
	// made with the Company caught unready, with the Company ticked: its first alone, as the page may be kept for another.
	Hooks.on("combatStart", (combat) => {
		if (!game.user.isGM) return;
		const caught = Boolean(battlefieldOf(combat?.scene)?.unready);
		if (caught) {
			combat.scene.update({ [`flags.${SYSTEM_ID}.${BATTLEFIELD_FLAG}.unready`]: false })
				.catch((error) => console.error(`${SYSTEM_ID} | Couldn't note that the Battlefield's first fight has begun`, error));
		}
		if (caught || uncertainInitiativeOn()) rollSurprise(combat, { caught: caught ? fightsWithCompany : null });
	});
}

/**
 * Offer Roll Surprise in the Combat Tracker's encounter menu.
 * @param {foundry.applications.sidebar.tabs.CombatTracker} tracker
 * @param {object[]} options The menu's entries.
 */
export function addSurpriseOption(tracker, options) {
	options.push(contextMenuEntry({
		label: "bastionland.surprise.title",
		icon: "fa-solid fa-bolt",
		visible: () => game.user.isGM && tracker.viewed?.combatants.size > 0,
		run: () => rollSurprise(tracker.viewed)
	}));
}
