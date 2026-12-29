import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const styles = join(import.meta.dirname, "..", "..", "styles");

/**
 * Every rule that gives a whole window a size floor: a selector naming
 * `.application` with a min-width or min-height of more than zero.
 * @returns {{ file: string, selector: string }[]}
 */
function windowFloors() {
	const found = [];
	for (const file of readdirSync(styles).filter((name) => name.endsWith(".css"))) {
		const css = readFileSync(join(styles, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
		for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
			if (!/min-(width|height):\s*(?!0[;\s])[\d.]/.test(body)) continue;
			for (const selector of selectors.split(/,(?![^()]*\))/).map((part) => part.trim())) {
				if (/\.application\b/.test(selector)) found.push({ file, selector });
			}
		}
	}
	return found;
}

describe("window size floors", () => {
	it("finds the floors it guards", () => {
		expect(windowFloors().length).toBeGreaterThan(0);
	});

	// Foundry minimizes a window by shrinking its max-height to the title bar,
	// and its own rule lifting the floor sits in a layer ours outrank. A floor
	// that still applies holds the window open as a blank page instead, and one
	// that applies while it folds or unfolds stalls the animation.
	it.each(windowFloors())("$selector in $file leaves a folding window out", ({ selector }) => {
		expect(selector).toContain(":not(.minimizing, .minimized, .maximizing)");
	});
});
