/**
 * A hidden roll is hidden whole. Foundry posts a whispered roll to everybody's
 * chat, with "privately rolled some dice" and a row of question marks for
 * whoever it isn't for; here it reaches only its author and those it's
 * whispered to, as any other whisper does. A player rolling blind keeps
 * Foundry's masked card of their own roll, the one sign that it was made.
 */

/**
 * Called during init. The chat log asks a message whether it's visible before
 * it draws it, counts it as unread or plays its sound.
 */
export function registerHiddenRolls() {
	const BaseChatMessage = CONFIG.ChatMessage.documentClass;
	CONFIG.ChatMessage.documentClass = class BastionlandChatMessage extends BaseChatMessage {
		/** @override */
		get visible() {
			return super.visible && (!this.whisper.length || this.isAuthor || this.whisper.includes(game.user.id));
		}
	};
	// Dice So Nice's own settings can throw a hidden roll's dice, plain or blank, on every screen.
	// Before its version 6 the second hook was the one that settled it.
	Hooks.on("diceSoNiceMessagePreProcess", keepDiceHidden);
	Hooks.on("diceSoNiceMessageProcessed", keepDiceHidden);
}

/**
 * Throw no dice, not even blank ones, for a message whose content this user can't see.
 * @param {string} messageId
 * @param {{willTrigger3DRoll: boolean}} interception Dice So Nice's answer, changed in place.
 */
export function keepDiceHidden(messageId, interception) {
	if (interception.willTrigger3DRoll && game.messages.get(messageId)?.isContentVisible === false) interception.willTrigger3DRoll = false;
}
