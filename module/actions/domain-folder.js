import { t } from "../chat/cards.js";
import { deletionEntry } from "../compat.js";
import { serialWrites } from "../rules/queue.js";
import { SYSTEM_ID } from "../system-id.js";
import { worldDomains } from "./dominion.js";
import { COMPANY_FOLDER_FLAG, KNIGHT_FOLDER_FLAG, NPC_FOLDER_FLAG, findFlaggedFolder, flaggedFolder, moveActors } from "./folders.js";
import { worldKnights } from "./knights.js";
import { TEST_FLAG } from "./test-world-macro.js";
import { warbandsOf } from "./warbands.js";

/**
 * Domains are kept together in a "Domains" folder of the Actors directory,
 * whoever rules them, rather than in their Knight's: a Domain outlives its
 * ruler, and may stand with none. One made in a folder somebody chose stays
 * there. Players can't make folders, so a Domain made before there is one waits
 * for the active GM to file it. The folder is found by flag, so renaming or
 * moving it doesn't lose it.
 */

/** The flag that marks the folder Domains are kept in. */
const DOMAIN_FOLDER_FLAG = "domainFolder";

/** Marks a Domain still waiting for the folder to be made. */
const WANTS = "wantsDomainFolder";

/** The world setup step that moved the Domains kept with their Knights into the Domains folder. */
export const DOMAIN_FOLDER_STEP = "domainFolder";

/** @returns {boolean} Whether this user is the one who files Domains. */
const isKeeper = () => Boolean(game.users.activeGM?.isSelf);

/** Filing runs one at a time, so two Domains made together don't make two folders. */
const filing = serialWrites();
const enqueue = (task) => filing(task).catch((error) => console.error(`${SYSTEM_ID} | Couldn't file a Domain in the Domains folder`, error));

/**
 * Move a Domain into the Domains folder, made if it's missing, with the
 * Warbands it mustered that stand beside it.
 * @param {Actor} domain
 */
async function fileDomain(domain) {
	if (!game.actors.has(domain.id)) return;
	const folder = await flaggedFolder("Actor", DOMAIN_FOLDER_FLAG, true, { name: t("domainFolder.name") });
	// Without the folder it's left as it is, to file later.
	if (!folder) return;
	const beside = warbandsOf(domain).filter((warband) => warband.folder?.id === domain.folder?.id);
	await moveActors([domain, ...beside], folder.id);
	if (domain.getFlag(SYSTEM_ID, WANTS)) await domain.update(Object.fromEntries([deletionEntry(`flags.${SYSTEM_ID}.${WANTS}`)]));
}

/** Watch for Domains being made. */
export function registerDomainFolderHooks() {
	// Straight into the folder where there is one; else marked by whoever makes it, so a GM can file it even if they arrive later.
	Hooks.on("preCreateActor", (actor, _data, options) => {
		if (actor.type !== "domain" || options.pack || actor._source.folder) return;
		const folder = findFlaggedFolder("Actor", DOMAIN_FOLDER_FLAG, true);
		actor.updateSource(folder ? { folder: folder.id } : { [`flags.${SYSTEM_ID}.${WANTS}`]: true });
	});
	Hooks.on("createActor", (actor) => {
		if (actor.type === "domain" && !actor.pack && isKeeper() && actor.getFlag(SYSTEM_ID, WANTS)) enqueue(() => fileDomain(actor));
	});
}

/** File any Domain made while no GM was on to make the folder. */
export function fileWaitingDomains() {
	if (!isKeeper()) return;
	for (const domain of worldDomains()) if (domain.getFlag(SYSTEM_ID, WANTS)) enqueue(() => fileDomain(domain));
}

/** The folders the system files Knights in, which a Domain was put in with its ruler. */
const KNIGHT_FOLDERS = Object.freeze([KNIGHT_FOLDER_FLAG, NPC_FOLDER_FLAG, COMPANY_FOLDER_FLAG]);

/**
 * @param {Actor} domain
 * @returns {boolean} Whether it's where Domains were made before they had a folder: at the top of the directory, among the
 *   Knights, or beside whoever rules it. The test world's stay in its own folder.
 */
function filedAsBefore(domain) {
	const { folder } = domain;
	if (!folder) return true;
	const marked = (flag) => Boolean(folder.getFlag(SYSTEM_ID, flag));
	if (marked(DOMAIN_FOLDER_FLAG) || domain.getFlag(SYSTEM_ID, TEST_FLAG)) return false;
	return KNIGHT_FOLDERS.some(marked) || worldKnights((knight) => knight.system.domain === domain.uuid).some((knight) => knight.folder?.id === folder.id);
}

/**
 * A world setup step: Domains made while each was kept with its Knight are
 * moved into the Domains folder. Any the Referee has filed elsewhere stay there.
 * @returns {Promise<boolean>} False where one couldn't be filed, to try again next load.
 */
export async function fileExistingDomains() {
	const before = () => worldDomains().filter(filedAsBefore);
	for (const domain of before()) enqueue(() => fileDomain(domain));
	await filing.settled();
	return !before().length;
}
