import { AGES } from "../config.js";
import { armourTotal } from "../rules/armour.js";
import { stanceOf } from "../rules/stances.js";
import { nextRank, rankForGlory } from "../rules/glory.js";
import { blogRuleOn, ruleFlag } from "../blog-setting.js";
import { SQUIRE_FEAT_FLAG } from "../rules/blog-tables.js";
import { RAIDER_FLAG, RAIDER_MODE_SETTING, raiderKnowsFeat } from "../rules/raiders.js";
import { SCEPTRES_SETTING, sceptreBars, sceptresWielded } from "../rules/sceptres.js";
import { STRANGE_KNIGHTS_SETTING, strangeOrderIn } from "../rules/strange-knights.js";
import { SYSTEM_ID } from "../system-id.js";
import { SCORES, clearOutgrownMarks, conditionsFor } from "../rules/virtues.js";
import { booleanField, characterFields, moraleBrokenField, countField, htmlField, textField } from "./fields.js";

const fields = foundry.data.fields;

/** A player Knight, laid out after the official character sheet. */
export class KnightModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			// "Known as the ___ Knight"
			knightType: textField(),
			// The Seer who knighted them.
			seer: textField(),
			// The Seer's portrait, what the book says of them, and what the Knight has learned of them since.
			seerImg: textField(),
			seerInfo: htmlField(),
			seerNotes: htmlField(),
			// What the book gives the Seer, filled in from the art index: their scores, their
			// Armour, and whether they're a structure. Shown only: their harm is kept on their
			// own NPC. Null for a Seer the book gives none, and for one written in by hand.
			seerBook: new fields.SchemaField({
				...Object.fromEntries(SCORES.map((key) => [key, new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, initial: null })])),
				armour: countField(),
				structure: booleanField()
			}, { required: true, nullable: true, initial: null }),
			// The d6 table on their page and what they rolled on it; see rules/knight-tables.js.
			bookTable: new fields.SchemaField({
				knight: textField(),
				page: new fields.NumberField({ required: true, nullable: true, integer: true, initial: null }),
				name: textField(),
				columns: new fields.ArrayField(new fields.StringField()),
				rows: new fields.ArrayField(new fields.ArrayField(new fields.StringField())),
				rolls: new fields.ArrayField(countField({ max: 6 })),
				// For a Knight the Referee wrote, the sentence each column tells its result in.
				sentences: new fields.ArrayField(new fields.StringField()),
				// And how a column's sentence reads joined onto the one before, where it has a way (rules/knight-table-sentences.js).
				joins: new fields.ArrayField(new fields.StringField())
			}),
			// The verse under their name on their page, and the Knight it was taken for; see rules/knight-tables.js.
			bookVerse: new fields.SchemaField({
				knight: textField(),
				lines: new fields.ArrayField(new fields.StringField())
			}),
			// "Their ultimate fate was ___"
			fate: textField(),
			// The shield painted at the top of the sheet: an uploaded file's path, or a data URL for users who can't upload.
			heraldry: textField(),
			// The shape of that shield, by its key in rules/shield-shapes.js; blank for the first.
			heraldryShape: textField(),
			age: new fields.StringField({ required: true, initial: AGES[0], choices: AGES }),
			// The UUID of the NPC this Knight rides, whose trample joins a mounted charge.
			steed: textField(),
			// A Squire isn't a Knight yet: no Glory and no Feats (p7).
			isSquire: booleanField(),
			// A Knight's Squire, or the Knight a Squire serves, by UUID.
			squire: textField(),
			serves: textField(),
			// The UUID of the Domain this Knight rules.
			domain: textField(),
			// The UUID of the Knight or Squire named to follow them (Succession and Legacy, p17).
			successor: textField(),
			// When they last changed between Knight and NPC Knight (kindStamp), so the change always has data to send.
			kindChanged: new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, initial: 0 }),
			// "fled" or "surrendered" once a failed Morale Save took a Knight the Referee plays out of the
			// fight (p10), until cleared. Players' Knights and Squires never make the Save.
			moraleBroken: moraleBrokenField(),
			...characterFields(),
			glory: countField()
		};
	}

	/** @override */
	prepareDerivedData() {
		super.prepareDerivedData();
		this.rank = rankForGlory(this.glory);
		this.nextRank = nextRank(this.glory);
		this.conditions = conditionsFor(this);
		// What the stances they've taken up do to their Armour (p40, p78, p82).
		this.stance = stanceOf(this.parent.items.filter((item) => item.type === "ability"));
		// One of each type counts, and only while its condition holds (p12).
		this.armour = armourTotal(this.parent.items.filter((item) => item.type === "armour").map((item) => item.system), { ...this.conditions, stance: this.stance });
	}

	/**
	 * Clears the marks the update outgrows (clearOutgrownMarks).
	 * @override
	 */
	async _preUpdate(changes, options, user) {
		const allowed = await super._preUpdate(changes, options, user);
		if (allowed === false) return false;
		clearOutgrownMarks(this, changes);
	}

	/**
	 * All three Feats are known to every Knight (p7). A Squire isn't a Knight yet.
	 * A Raider, made with Raider Mode (actions/raiders.js), is no Knight either,
	 * and knows only the Feats their choices gave. A Strange Knight
	 * (actions/strange-knights.js) has their realm's three in place of the
	 * book's. Each holds only while the world has that rule in use.
	 * @param {string} [key] One of FEATS' keys.
	 * @returns {boolean}
	 */
	knowsFeat(key) {
		const flags = this.parent?.flags?.[SYSTEM_ID];
		// But for the one Feat a Squire's own telling gave them, where the world rolls such things (rules/blog-tables.js).
		if (this.isSquire) return Boolean(key) && flags?.[SQUIRE_FEAT_FLAG] === key;
		// A Sceptre bars one Feat to whoever wields it (rules/sceptres.js).
		if (key && blogRuleOn(SCEPTRES_SETTING) && sceptreBars(sceptresWielded(this.parent?.items), key)) return false;
		const raider = ruleFlag(RAIDER_MODE_SETTING, this.parent, RAIDER_FLAG);
		if (raider) return raiderKnowsFeat(raider, key);
		return !(strangeOrderIn(flags) && blogRuleOn(STRANGE_KNIGHTS_SETTING));
	}

	/**
	 * Squires cannot gain Glory (p7).
	 * @returns {boolean}
	 */
	get gainsGlory() {
		return !this.isSquire;
	}
}
