import { OUTLINE_HEIGHT, OUTLINE_WIDTH, boundingBoxPath } from "../rules/heraldry.js";
import { SHIELD_SHAPES, shieldMask } from "../rules/shield-shapes.js";

/**
 * @param {string} id
 * @param {string} path Drawn to the shield's box, border and all.
 * @returns {string} The clip path, to fit whatever box it clips.
 */
const clipPath = (id, path) => `<clipPath id="${id}" clipPathUnits="objectBoundingBox"><path clip-rule="evenodd" d="${boundingBoxPath(path, OUTLINE_WIDTH, OUTLINE_HEIGHT)}"/></clipPath>`;

/**
 * Put the shield's clip paths and masks on the page once, for the stylesheet to
 * cut out the sheet's shield and the painter's larger one with. Each scales to
 * the box it's on, so one serves both sizes. Called during init.
 *
 * A shield says which shape it is with `data-shield-shape`, and the rules that
 * give each shape its own go on the page beside them: a stylesheet of its own
 * can't point at the page's clip paths by a name it's handed. One with no
 * shape, or one there isn't, keeps the first shape's.
 */
export function installShieldClips() {
	const clips = [];
	const chosen = [];
	for (const shape of SHIELD_SHAPES) {
		const suffix = shape.key ? `-${shape.key}` : "";
		const [outline, ring] = [`bastionland-shield-outline${suffix}`, `bastionland-shield-border${suffix}`];
		clips.push(clipPath(outline, shape.clip), clipPath(ring, shape.ring));
		const selector = shape.key ? `[data-shield-shape="${shape.key}"]` : ":root";
		chosen.push(`${selector} { --bastionland-shield-outline: url(#${outline}); --bastionland-shield-ring: url(#${ring}); --bastionland-shield-mask: ${shieldMask(shape)}; }`);
	}
	const holder = document.createElement("div");
	holder.innerHTML = `<svg width="0" height="0" aria-hidden="true" style="position: absolute"><defs>${clips.join("")}</defs></svg>`;
	const rules = document.createElement("style");
	rules.textContent = chosen.join("\n");
	document.body.append(holder.firstElementChild, rules);
}
