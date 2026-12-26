import { isPractice } from "../rules/tutorial.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * What a rule keeps of the Company's travels, such as its pace this Phase, is
 * one world setting for the whole campaign. The practice ground's Company is
 * another Company, so what is kept of it goes on the practice Scene under the
 * same name, and is deleted with the Scene as the ground is put away.
 */

/**
 * @param {Scene|null|undefined} scene The Realm the Company is on.
 * @param {string} key The world setting's name, which is the flag's on a practice Scene.
 * @returns {object|null}
 */
export const companyRecord = (scene, key) => (isPractice(scene) ? scene.getFlag(SYSTEM_ID, key) : game.settings.get(SYSTEM_ID, key)) ?? null;

/**
 * GMs only.
 * @param {Scene|null|undefined} scene
 * @param {string} key
 * @param {object} value Written with every key it has, since a flag is merged into the one before.
 * @returns {Promise<unknown>}
 */
export const keepCompanyRecord = (scene, key, value) => (isPractice(scene) ? scene.setFlag(SYSTEM_ID, key, value) : game.settings.set(SYSTEM_ID, key, value));
