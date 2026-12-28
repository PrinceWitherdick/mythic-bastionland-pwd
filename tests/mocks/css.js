// Reading the stylesheets in tests.

/** Each stylesheet read, without its comments, by its text. */
const bare = new Map();

/**
 * What one rule holds, as it's written: the rule outside any other whose
 * selector is this, or whose list of them ends with it.
 * @param {string} css The stylesheet's text.
 * @param {string} selector Exactly as the stylesheet writes it.
 * @returns {string}
 */
export function ruleBody(css, selector) {
	if (!bare.has(css)) bare.set(css, css.replace(/\/\*[\s\S]*?\*\//g, "").replaceAll("\r\n", "\n"));
	const text = `\n${bare.get(css)}`;
	const start = text.indexOf(`\n${selector} {\n`);
	if (start < 0) throw new Error(`The stylesheet has no ${selector} rule`);
	return text.slice(start + selector.length + 4, text.indexOf("}", start));
}

/**
 * What one rule declares, each property by its name.
 * @param {string} css The stylesheet's text.
 * @param {string} selector Exactly as the stylesheet writes it.
 * @returns {Record<string, string>}
 */
export const declarations = (css, selector) =>
	Object.fromEntries([...ruleBody(css, selector).matchAll(/^\t([\w-]+):\s*([^;]+);/gm)].map(([, name, value]) => [name, value.trim()]));

/**
 * The selectors a rule lists. The commas inside an `:is(…)` belong to the one
 * selector that holds it, so only the commas outside the brackets divide.
 * @param {string} selectors
 * @returns {string[]}
 */
export function split(selectors) {
	const each = [""];
	let depth = 0;
	for (const character of selectors) {
		if (character === "(") depth += 1;
		else if (character === ")") depth -= 1;
		if (character === "," && depth === 0) each.push("");
		else each[each.length - 1] += character;
	}
	return each;
}
