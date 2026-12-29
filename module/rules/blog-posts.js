/**
 * The posts the blog's optional rules follow, by the key of each rule's
 * setting, for the Settings page to link. The posts are Chris McDowall's, who
 * made Mythic Bastionland. Their titles are names, so they aren't translated.
 */
import { BLOG_LANDMARKS_URL } from "./realm.js";

const post = (title, path) => Object.freeze({ title, url: `https://www.bastionland.com/${path}.html` });

const IMPAIRING = post("Impairing Impairing", "2025/07/impairing-impairing");
const BIG_COMPANIES = post("Big Companies", "2026/03/big-companies");

/** @type {Readonly<Record<string, readonly {title: string, url: string}[]>>} */
export const BLOG_POSTS = Object.freeze({
	oneSessionRealms: [post("Mythic One-Shots", "2025/05/mythic-one-shots")],
	blogLandmarks: [Object.freeze({ title: "More Landmarks", url: BLOG_LANDMARKS_URL })],
	mythicRivers: [post("Mythic Rivers", "2025/08/mythic-rivers")],
	holdingThreads: [post("Holding Threads", "2025/09/holding-threads")],
	feastPursuits: [post("Mythic Feasts", "2025/09/mythic-feasts")],
	monthNames: [post("A Mythic Calendar", "2024/10/a-mythic-calendar")],
	betweenEvents: [post("Between the Seasons", "2025/05/between-seasons"), post("Between the Ages", "2025/05/between-ages")],
	howTheyDied: [post("How Did they Die?", "2025/05/how-did-they-die")],
	seerbones: [post("Seerbones", "2025/06/seerbones")],
	squireDetails: [post("d72 Squires", "2025/07/d72-squires")],
	strangeKnights: [post("Strange Knights", "2025/10/strange-knights")],
	raiderMode: [post("Raider Mode", "2023/11/mythic-bastionland-raider-mode"), BIG_COMPANIES],
	sceptres: [post("The d6 Sceptres", "2024/12/the-d6-sceptres")],
	knightlyGrind: [post("The Knightly Grind", "2025/08/the-knightly-grind")],
	rookieKnights: [BIG_COMPANIES],
	noGambitStacking: [IMPAIRING],
	naturalWeaponsResist: [IMPAIRING],
	uncertainInitiative: [IMPAIRING]
});
