import { chooseOne } from "../apps/actor-pick.js";
import { GOODS_PACKS, goodsDocuments } from "../book-art/goods-folders.js";
import { t } from "../chat/cards.js";
import { PROPERTY_TYPES } from "../config.js";
import { goodsOfType } from "../rules/arms-and-goods.js";
import { PICK_BLANK } from "../rules/pick-list.js";
import { stripHTML } from "../rules/text.js";
import { itemTags } from "./items.js";

/**
 * The line under a thing's name: what its row on a sheet says of it, and how
 * rare it is, without a tag that only says its name again, as a Helm's kind does.
 * A poison's says what it does, since its name is only its rarity.
 * @param {Item} item
 * @returns {string}
 */
function goodsLine(item) {
	const { system } = item;
	const about = system.poison ? stripHTML(system.description) : itemTags(item).filter((tag) => tag !== item.name).join(", ");
	return [about, system.rarity ? t(`goods.rarities.${system.rarity}`) : ""].filter(Boolean).join(" · ");
}

/**
 * Give an actor one of the book's weapons, armour or gear, picked from a list.
 * @param {Actor} actor
 * @param {string} type The Item type to add.
 * @returns {Promise<Item|typeof PICK_BLANK|null>} PICK_BLANK when they'd write
 *   their own, or there's nothing of the book's to pick from. Null if closed, or refused.
 */
export async function addFromBook(actor, type) {
	const goods = PROPERTY_TYPES.includes(type) ? goodsOfType(await goodsDocuments(GOODS_PACKS.items, { type }), type) : [];
	if (!goods.length) return PICK_BLANK;
	const picked = await chooseOne(goods.map((item) => ({ name: item.name, detail: goodsLine(item), item })), {
		title: t(`item.add.${type}.title`),
		message: t("item.add.which"),
		icon: "fa-solid fa-plus",
		ok: t("item.add.ok"),
		unchosen: true,
		search: { label: t(`item.add.${type}.search`), none: t(`item.add.${type}.none`) },
		own: { label: t("item.add.own"), icon: "fa-solid fa-pen" }
	});
	if (!picked || picked === PICK_BLANK) return picked;
	const [added] = await actor.createEmbeddedDocuments("Item", [game.items.fromCompendium(picked.item, { clearFolder: true })]);
	return added ?? null;
}
