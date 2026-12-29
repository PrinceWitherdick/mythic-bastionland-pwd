import { searchable } from "../rules/text.js";
import { serverNow } from "../server-now.js";
import { templatePath } from "../system-id.js";

/**
 * Draw again every open window that carries one of these classes.
 * @param {...string} classNames
 */
export function renderOpenWindows(...classNames) {
	for (const app of foundry.applications.instances.values()) {
		if (app.rendered && classNames.some((name) => app.options?.classes?.includes(name))) app.render();
	}
}

/** Marks something painted in its own light colours, which keeps parchment's inks under a dark Colour Scheme (mythic-bastionland.css). */
export const PAINTED = "bastionland-painted";

/**
 * Add a button to a directory's header, beside Foundry's own. Callers decide
 * who gets one.
 * @param {HTMLElement} element The directory.
 * @param {object} options
 * @param {string} options.className Marks the button, so a re-render doesn't add a second.
 * @param {string} options.icon      Font Awesome classes.
 * @param {string} options.label
 * @param {() => void} options.onClick
 */
export function addDirectoryButton(element, { className, icon, label, onClick }) {
	const actions = element.querySelector(".header-actions");
	if (!actions || actions.querySelector(`.${className}`)) return;

	const button = document.createElement("button");
	button.type = "button";
	button.className = className;
	const glyph = document.createElement("i");
	glyph.className = icon;
	glyph.inert = true;
	const text = document.createElement("span");
	text.textContent = label;
	button.append(glyph, text);
	button.addEventListener("click", onClick);
	actions.append(button);
}

/** A dialog's message entry that is a block of its own, not words to wrap in a paragraph. */
const BLOCK_HTML = /^\s*<(?:p|ul|ol|div)[\s>]/i;

/**
 * @param {string|string[]} message HTML, already escaped.
 * @returns {string} A paragraph for each entry, but for one that is already a block, such as a list.
 */
const messageHtml = (message) => (Array.isArray(message) ? message : [message])
	.map((paragraph) => (BLOCK_HTML.test(paragraph) ? paragraph : `<p>${paragraph}</p>`)).join("");

/**
 * A DialogV2's options in the system's parchment: resizable from its corner,
 * and closed without an error.
 * @param {object} options As DialogV2 takes them.
 * @param {string[]} [options.classes] More classes for the window.
 * @returns {object}
 */
const parchment = ({ classes = [], window: frame = {}, ...options }) => ({
	rejectClose: false,
	...options,
	window: { resizable: true, ...frame },
	classes: ["bastionland-dialog", ...classes]
});

/** @type {(() => Promise<() => Promise<void>>)|null} Waited on before a dialog asks, and told once it's answered. */
let askingGate = null;

/**
 * Have every dialog here wait on something before it asks, and tell it once
 * answered, as a time advance does to leave out what the Referee does meanwhile.
 * @param {(() => Promise<() => Promise<void>>)|null} gate
 */
export function setAskingGate(gate) {
	askingGate = gate;
}

/**
 * @template T
 * @param {() => Promise<T>} open
 * @returns {Promise<T>}
 */
async function asking(open) {
	if (!askingGate) return open();
	const answered = await askingGate();
	try {
		return await open();
	} finally {
		await answered?.();
	}
}

/**
 * Ask a yes-or-no question.
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.icon    Font Awesome classes.
 * @param {string|string[]} options.message HTML, already escaped; an array becomes a paragraph each,
 *   but for an entry that is already a block, such as a list, which goes in as it is.
 * @param {{label: string, icon?: string}} [options.yes] A button in place of Yes, such as Accept.
 * @param {{label: string, icon?: string}} [options.no] A button in place of No.
 * @param {number} [options.closeBy] When to close it unanswered, by the server's clock (server-now.js),
 *   so a deadline another client set holds here too.
 * @returns {Promise<boolean|null>} Whether the user said yes; null when closeBy came first, so it went unanswered.
 */
export async function confirmDialog({ title, icon, message, yes, no, closeBy }) {
	let timer = null;
	let timedOut = false;
	const closeUnanswered = (dialog) => {
		timedOut = true;
		dialog.close();
	};
	try {
		const confirmed = await asking(() => foundry.applications.api.DialogV2.confirm(parchment({
			window: { title, icon },
			content: messageHtml(message),
			...(yes ? { yes: { icon: "fa-solid fa-check", ...yes } } : {}),
			...(no ? { no: { icon: "fa-solid fa-xmark", ...no } } : {}),
			...(closeBy ? { render: (_event, dialog) => { timer ??= setTimeout(() => closeUnanswered(dialog), Math.max(0, closeBy - serverNow())); } } : {})
		})));
		return timedOut ? null : confirmed === true;
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Ask before something kept is deleted: confirmDialog, wearing the bin that says so.
 * @param {object} question As confirmDialog takes it, without its icon.
 * @returns {Promise<boolean|null>}
 */
export const confirmDelete = (question) => confirmDialog({ ...question, icon: "fa-solid fa-trash" });

/**
 * DialogV2.wait in the system's parchment, at the width its dialogs share:
 * without one, wait() sizes the window to its longest line unwrapped. Like
 * every dialog here, it can be resized from its corner.
 * @param {object} options As DialogV2.wait takes them.
 * @param {string[]} [options.classes] More classes for the window.
 * @returns {Promise<unknown>} What the button pressed gave, or null if closed.
 */
export function waitDialog(options) {
	return asking(() => foundry.applications.api.DialogV2.wait(parchment({ position: { width: 400 }, ...options })));
}

/**
 * DialogV2.prompt in the system's parchment: something to read or fill in, and one button.
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.icon Font Awesome classes.
 * @param {string|HTMLElement} options.content An element is shown as it is, skipping Foundry's HTML cleaning.
 * @param {object} options.ok The button, as DialogV2 takes it.
 * @returns {Promise<unknown>} What the button gave, or null if closed.
 */
export function promptDialog({ title, icon, content, ok }) {
	return asking(() => foundry.applications.api.DialogV2.prompt(parchment({ window: { title, icon }, content, ok })));
}

/**
 * Ask which of several things to do.
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.icon      Font Awesome classes.
 * @param {string|string[]} options.message HTML, already escaped; an array becomes a paragraph each,
 *   but for an entry that is already a block.
 * @param {object[]} options.buttons As DialogV2 takes them.
 * @param {string[]} [options.classes] More classes for the window.
 * @returns {Promise<string|null>} The button's action, or null if closed.
 */
export async function chooseDialog({ title, icon, message, buttons, classes = [] }) {
	return waitDialog({ window: { title, icon }, classes, content: messageHtml(message), buttons });
}

/** @returns {{width: number, height: number}} The window a floating panel has to be placed inside. */
export const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });

/**
 * How many columns a grid of pictured cards wants for its pictures to be as
 * large as the space allows, with every card in sight. A picture is cropped to
 * fill its frame, so the frame may be drawn anywhere between two shapes: that
 * lets the cards take the space's height as well as its width, where a single
 * shape would leave one of them over.
 * @param {object} space
 * @param {number} space.count  How many cards.
 * @param {number} space.width  The grid's width.
 * @param {number} space.height The grid's height.
 * @param {number} space.gap    Between cards, across and down.
 * @param {number} space.widest The widest a picture may be drawn, as its width over its height.
 * @param {number} space.tallest The tallest, likewise.
 * @param {number} space.inset  How much narrower a picture is than its card.
 * @param {number} space.extra  How much taller a card is than its picture: its name and the like.
 * @param {number} space.min    The narrowest a card may be.
 * @param {number} space.max    The widest a card may be.
 * @returns {{columns: number, size: number, art: number}|null} The columns, a card's width and its picture's height, in whole pixels; or null when even the narrowest cards won't all fit.
 */
export function fitCards({ count, width, height, gap, widest, tallest, inset, extra, min, max }) {
	let best = null;
	for (let columns = 1; columns <= count; columns++) {
		const across = Math.floor((width - (columns - 1) * gap) / columns);
		// More columns only ever make narrower cards.
		if (across < min) break;
		const rows = Math.ceil(count / columns);
		const room = Math.floor((height - (rows - 1) * gap) / rows - extra);
		if (room <= 0) continue;
		// As wide as the column allows, unless even the widest shape then stands taller than the row.
		const size = Math.min(across, Math.floor(max), Math.floor(room * widest + inset));
		if (size < min) continue;
		const art = Math.min(room, Math.floor((size - inset) / tallest));
		const area = (size - inset) * art;
		if (!best || area > best.area) best = { columns, size, art, area };
	}
	return best && { columns: best.columns, size: best.size, art: best.art };
}

/**
 * Mark a button as the chosen one of a row, for a reader as well as a looker.
 * @param {HTMLElement} button
 * @param {boolean} active
 */
export function markActive(button, active) {
	button.classList.toggle("is-active", active);
	button.setAttribute("aria-pressed", String(active));
}

/**
 * The Undo and Redo gestures, with Cmd in place of Ctrl on a Mac.
 * @param {KeyboardEvent} event
 * @returns {"undo"|"redo"|null} Null when it's some other key.
 */
export function undoRedoKey(event) {
	if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
	const key = event.key.toLowerCase();
	if (key === "y" || (key === "z" && event.shiftKey)) return "redo";
	return key === "z" ? "undo" : null;
}

/**
 * A dialog's content that DialogV2 takes as it is. Content given as a string
 * is run through Foundry's HTML cleaning, which drops an `svg` and everything
 * in it; content given as a bare `div` is not.
 * @param {string} html Rendered from one of the system's own templates.
 * @returns {HTMLDivElement}
 */
export function uncleanedContent(html) {
	const content = document.createElement("div");
	content.innerHTML = html;
	return content;
}

/**
 * A box that ticks or clears every box marked to go with it, and reads whether
 * all, some or none are ticked: `data-forget-all` on it, `data-forget-part` on
 * each of the others. Every inputDialog links its own.
 * @param {HTMLElement} element The dialog's.
 */
export function linkEverything(element) {
	const all = element.querySelector("[data-forget-all]");
	if (!all) return;
	const boxes = [...element.querySelectorAll("[data-forget-part]")];
	const sync = () => {
		const ticked = boxes.filter((box) => box.checked).length;
		all.checked = boxes.length > 0 && ticked === boxes.length;
		all.indeterminate = ticked > 0 && ticked < boxes.length;
	};
	all.addEventListener("change", () => {
		for (const box of boxes) box.checked = all.checked;
		sync();
	});
	for (const box of boxes) box.addEventListener("change", sync);
	sync();
}

/**
 * Ask for a form's worth of answers.
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.icon     Font Awesome classes.
 * @param {string} options.template Name of a file in templates/dialogs, without extension.
 * @param {object} options.context  Data for the template.
 * @param {{label: string, icon?: string}} options.ok
 * @param {boolean} [options.drawings] Whether the template draws with SVG, which must skip Foundry's HTML cleaning.
 * @param {string[]} [options.classes] More classes for the window, beside the system's own.
 * @param {object} [options.rest]   Anything else DialogV2.input takes, such as `render`.
 * @returns {Promise<object|null>} The form data, or null if closed.
 */
export async function inputDialog({ title, icon, template, context, ok, drawings = false, classes = [], render, ...rest }) {
	const html = await foundry.applications.handlebars.renderTemplate(templatePath(`dialogs/${template}.hbs`), context);
	const content = drawings ? uncleanedContent(html) : html;
	return asking(() => foundry.applications.api.DialogV2.input(parchment({
		window: { title, icon },
		classes,
		content,
		ok: { icon: "fa-solid fa-check", ...ok },
		render: (event, dialog) => {
			linkEverything(dialog.element);
			return render?.(event, dialog);
		},
		...rest
	})));
}

/**
 * A hotkey's second press: a window minimised is brought back, and one in
 * front is closed.
 * @param {foundry.applications.api.ApplicationV2|null} app
 * @returns {boolean} Whether it did either, so the key needn't open the window.
 */
export function toggleShown(app) {
	if (!app?.rendered) return false;
	if (app.minimized) {
		app.maximize();
		return true;
	}
	if (ui.activeWindow !== app) return false;
	app.close();
	return true;
}

/**
 * @param {typeof foundry.applications.api.ApplicationV2} AppClass
 * @returns {() => foundry.applications.api.ApplicationV2} Opens the one window of
 *   that kind, bringing it forward if it's already open.
 */
export function singletonOpener(AppClass) {
	let app = null;
	return () => {
		// Foundry's settings list opens a window of its own under the same id, which takes this one's
		// place on the page: that one is brought forward, and once it's shut a fresh one is made.
		const open = AppClass.DEFAULT_OPTIONS?.id ? foundry.applications.instances?.get(AppClass.DEFAULT_OPTIONS.id) : null;
		if (open instanceof AppClass) app = open;
		else if (app?.rendered && !app.element?.isConnected) app = null;
		app ??= new AppClass();
		app.render({ force: true });
		return app;
	};
}

/**
 * Open the computer's own file dialog for a window's file input. Cleared
 * first, so choosing the same files again still counts as a choice.
 * @param {HTMLElement} element The window.
 */
export function chooseLocalFiles(element) {
	const input = element.querySelector("input[type=file]");
	if (!input) return;
	input.value = "";
	input.click();
}

/**
 * Windows waiting for whoever is using them to leave the field they're typing
 * in: the parts each will draw (null for the whole window), and the fields
 * worth waiting on.
 * @type {WeakMap<object, {parts: Set<string>|null, busy: Set<string>}>}
 */
const waiting = new WeakMap();

/** A field a redraw would take the typing out of. */
export const TYPING = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]), textarea';

/**
 * A control a redraw would snatch from the hand: a slider while it's being
 * dragged, or a colour picker held open. A slider keeps the focus once let go,
 * so only its press counts, or a window would wait on it until clicked away from.
 */
export const HANDLING = 'input[type="range"]:active, input[type="color"]';

/** Every field a redraw would disturb, typed in or handled. */
export const IN_USE = `${TYPING}, ${HANDLING}`;

/** How often to look again whether whoever is typing has left the field. */
const TYPING_RECHECK = 300;

/**
 * Draw a window again once whoever is using it has finished typing. Drawing
 * puts every field back to its saved value, so a redraw mid-sentence would take
 * the sentence away. While it waits, it looks again every so often rather than
 * waiting on the field's blur, which never comes for a field swept away by some
 * other redraw. Asked again while waiting, it draws what each asked for at once.
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {object} [options]
 * @param {string[]} [options.parts] Draw only these parts, waiting only on a field inside them.
 * @param {string} [options.busy] The fields worth waiting on, if not every one in use: one of TYPING, HANDLING or IN_USE, or one built from them.
 */
export function renderWhenIdle(app, { parts, busy = IN_USE } = {}) {
	if (!app?.rendered) return;
	const pending = waiting.get(app);
	if (pending) {
		if (!parts) pending.parts = null;
		else for (const part of parts) pending.parts?.add(part);
		pending.busy.add(busy);
		return;
	}
	waiting.set(app, { parts: parts ? new Set(parts) : null, busy: new Set([busy]) });
	drawWhenIdle(app);
}

/** @param {foundry.applications.api.ApplicationV2} app Waiting in `waiting`. */
function drawWhenIdle(app) {
	const { parts, busy } = waiting.get(app);
	if (!app.rendered) {
		waiting.delete(app);
		return;
	}
	const field = document.activeElement;
	const holders = parts ? [...parts].map((part) => app.parts?.[part]) : [app.element];
	if (field?.matches?.([...busy].join(", ")) && holders.some((holder) => holder?.contains(field))) {
		setTimeout(() => drawWhenIdle(app), TYPING_RECHECK);
		return;
	}
	waiting.delete(app);
	if (parts) app.render({ parts: [...parts] });
	else app.render();
}

/**
 * Hold a fold open while its list is searched, then put it back as it was.
 * @param {HTMLDetailsElement} fold
 * @param {boolean} searching
 */
function holdOpen(fold, searching) {
	if (searching) {
		fold.dataset.was ??= fold.open ? "open" : "shut";
		fold.open = true;
	} else if (fold.dataset.was) {
		fold.open = fold.dataset.was === "open";
		delete fold.dataset.was;
	}
}

/**
 * Show only the rows a search finds, and only the sections that still hold
 * one. Each row carries its words, already made searchable, in `data-search`;
 * each section that should go when empty is marked `data-search-section`.
 * A section that folds (a `<details>`) stands open while there is a search, and
 * goes back to how it stood after. With no search, everything is shown.
 * @param {HTMLElement|null|undefined} page
 * @param {string} term As typed.
 * @param {string} [noMatch] The selector of a line saying nothing was found, shown only then.
 * @param {(row: HTMLElement) => boolean} [keep] Which rows are shown whatever the search, such as those already ticked.
 * @returns {number} How many rows are shown.
 */
export function filterBySearch(page, term, noMatch = null, keep = () => false) {
	if (!page) return 0;
	const words = searchable(String(term ?? "").trim());
	let found = 0;
	for (const row of page.querySelectorAll("[data-search]")) {
		row.hidden = Boolean(words) && !row.dataset.search.includes(words) && !keep(row);
		if (!row.hidden) found++;
	}
	for (const section of page.querySelectorAll("[data-search-section]")) {
		section.hidden = Boolean(words) && !section.querySelector("[data-search]:not([hidden])");
		if (section.tagName === "DETAILS") holdOpen(section, Boolean(words));
	}
	const none = noMatch ? page.querySelector(noMatch) : null;
	if (none) none.hidden = !words || found > 0;
	return found;
}

/**
 * A dialog's search box over its list: typing hides what it doesn't find, and
 * Enter in it doesn't send the dialog with whatever happens to be chosen.
 * @param {HTMLInputElement|null|undefined} box
 * @param {HTMLElement|null|undefined} list What filterBySearch looks through.
 * @param {string} [noMatch] The selector of the line saying nothing was found.
 * @param {(row: HTMLElement) => boolean} [keep] As filterBySearch takes it.
 */
export function wireSearchBox(box, list, noMatch = null, keep = undefined) {
	if (!box || !list) return;
	box.addEventListener("input", () => filterBySearch(list, box.value, noMatch, keep));
	box.addEventListener("keydown", (event) => {
		if (event.key === "Enter") event.preventDefault();
	});
}

/**
 * Hang labelled buttons in a window's title bar, left of Foundry's own
 * controls, in place of any hung before under the same class. Their
 * data-action is the window's to handle.
 * @param {HTMLElement|null|undefined} element The window.
 * @param {string} className Marks these buttons apart from Foundry's and other hangers'.
 * @param {{action: string, icon: string, label: string, tooltip?: string, muted?: boolean}[]} buttons None takes them all down.
 *   A muted one is greyed, for what's offered but not yet to hand.
 */
export function hangHeaderButtons(element, className, buttons) {
	const header = element?.querySelector(".window-header");
	if (!header) return;
	header.querySelectorAll(`.${className}`).forEach((button) => button.remove());
	const doc = header.ownerDocument;
	const controls = header.querySelector("[data-action=toggleControls], [data-action=close]");
	for (const { action, icon, label, tooltip, muted } of buttons) {
		const button = doc.createElement("button");
		button.type = "button";
		button.classList.add("header-control", "bastionland-header-button", className);
		button.classList.toggle("bastionland-header-button--muted", Boolean(muted));
		button.dataset.action = action;
		if (tooltip) button.dataset.tooltip = tooltip;
		const glyph = doc.createElement("i");
		glyph.className = icon;
		glyph.inert = true;
		const text = doc.createElement("span");
		text.textContent = label;
		button.append(glyph, text);
		if (controls) controls.before(button);
		else header.append(button);
	}
}

/**
 * @param {HTMLElement} target Something on a picture's tile, such as the button that shows it.
 * @returns {string} The id of the picture the tile is of, or "" off any.
 */
export const pictureOf = (target) => target.closest("[data-picture]")?.dataset.picture ?? "";

/**
 * One of the buttons that float over a Realm's map.
 * @param {object} options
 * @param {string} options.id
 * @param {string} options.className Its own class, beside the one they all share.
 * @param {() => void} options.onClick
 * @param {string} [options.icon] Such as "fa-dice". Left out with the label for one that words itself.
 * @param {string} [options.label]
 * @param {string} [options.hint] Its tooltip.
 * @returns {HTMLButtonElement}
 */
export function mapButton({ id, className, onClick, icon, label, hint }) {
	const button = document.createElement("button");
	button.type = "button";
	button.id = id;
	button.className = `bastionland bastionland-map-button ${className}`;
	if (label) button.innerHTML = `<i class="fa-solid ${icon}" inert></i> ${foundry.utils.escapeHTML(label)}`;
	if (hint) button.dataset.tooltip = hint;
	button.addEventListener("click", onClick);
	return button;
}
