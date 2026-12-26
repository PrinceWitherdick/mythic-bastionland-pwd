/**
 * The parts of a game laid over the whole screen for everybody at the table,
 * as Draw Straws and Seerbones are: a dark wash with a parchment card on it.
 * Plain DOM, since such a card is no window.
 */

/**
 * @param {string} tag A button is one Foundry leaves the keyboard to: the card
 *   is no form, so Space on it would pause the game instead of pressing it.
 * @param {string} className
 * @param {string|(Node|null)[]} [inside] Its words, or what stands in it.
 * @returns {HTMLElement}
 */
export function el(tag, className, inside) {
	const node = document.createElement(tag);
	node.className = className;
	if (tag === "button") {
		node.type = "button";
		node.dataset.keyboardFocus = "true";
	}
	if (typeof inside === "string") node.textContent = inside;
	else if (inside) node.append(...inside.filter(Boolean));
	return node;
}

/** @returns {HTMLElement} A picture that can't be dragged off the card. */
export function picture(src, className, alt = "") {
	const img = el("img", className);
	img.src = src;
	img.alt = alt;
	img.draggable = false;
	return img;
}

/**
 * @param {string} label
 * @param {string} icon
 * @param {() => unknown} press
 * @param {boolean} [disabled]
 * @returns {HTMLElement}
 */
export function button(label, icon, press, disabled = false) {
	const node = el("button", "bastionland-button");
	const glyph = el("i", icon);
	glyph.inert = true;
	node.append(glyph, el("span", "", label));
	node.disabled = disabled;
	node.dataset.key = `button:${icon}`;
	node.addEventListener("click", press);
	return node;
}

/**
 * @param {string} words
 * @param {string} className
 * @param {boolean} [active] Whether it's the one that matters, filled in red.
 * @returns {HTMLElement} A name as a pill.
 */
export const label = (words, className, active = false) => el("span", `bastionland-pill bastionland-table-card__label ${className}${active ? " is-active" : ""}`, words);

/**
 * @param {string} id Its id, and the class its own rules know it by.
 * @param {string} label What a screen reader calls it.
 * @returns {HTMLElement} The wash, for a card to be put on.
 */
export function wash(id, label) {
	const node = el("div", `bastionland bastionland-table-card ${id}`);
	node.id = id;
	node.setAttribute("role", "dialog");
	node.setAttribute("aria-modal", "true");
	node.setAttribute("aria-label", label);
	return node;
}
