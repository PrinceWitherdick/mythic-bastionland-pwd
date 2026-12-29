import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BANNERS, CUP, STRAW, STRAW_ART_CREDITS, STRAW_ART_CREDITS_FILE, STRAW_ART_ROOT, bannerFor, strawArtCredits } from "../module/rules/straw-art.js";
import { fileFor, root } from "./repo-files.js";

const folder = fileFor(STRAW_ART_ROOT);

/**
 * @param {string} file A WebP picture that keeps see-through parts, which is saved in the extended layout.
 * @returns {{width: number, height: number, alpha: boolean}}
 */
function webpSize(file) {
	const bytes = readFileSync(file);
	expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
	expect(bytes.toString("ascii", 8, 16)).toBe("WEBPVP8X");
	return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1, alpha: Boolean(bytes[20] & 0x10) };
}

describe("Draw Straws pictures", () => {
	it("ships the cup twice over, the straw and the banners, each the size the screen is told it is", () => {
		for (const path of [CUP.back, CUP.front]) {
			expect([path, existsSync(fileFor(path))]).toEqual([path, true]);
			expect(webpSize(fileFor(path))).toEqual({ width: CUP.width, height: CUP.height, alpha: true });
		}
		expect(webpSize(fileFor(STRAW.file))).toEqual({ width: STRAW.width, height: STRAW.height, alpha: true });
		for (const path of BANNERS.files) expect(webpSize(fileFor(path))).toEqual({ width: BANNERS.width, height: BANNERS.height, alpha: true });
	});

	it("credits every picture, with where it is from and what it may be used for", () => {
		const credited = STRAW_ART_CREDITS.flatMap(({ files }) => files);
		expect(credited.sort()).toEqual([CUP.back, CUP.front, STRAW.file, ...BANNERS.files].map((path) => path.split("/").at(-1)).sort());
		for (const { title, artist, byline, url, licence, licenceUrl, changes } of STRAW_ART_CREDITS) {
			for (const said of [title, artist, changes]) expect(said.length).toBeGreaterThan(3);
			// Whoever is named is named in the credit as it is written out.
			expect(byline).toContain(artist);
			expect(strawArtCredits()).toContain(`${byline}, `);
			expect(url).toMatch(/^https:\/\/(commons\.wikimedia\.org\/wiki\/File:|clevelandart\.org\/art\/)/);
			// Only what anyone may use and change without leave: no share-alike, no non-commercial.
			expect(licence).toMatch(/^(CC0 1\.0|Public domain)$/);
			expect(licenceUrl).toMatch(/^https:\/\/creativecommons\.org\/publicdomain\//);
		}
	});

	it("ships the credits, and nothing that isn't listed", () => {
		expect(readFileSync(join(folder, STRAW_ART_CREDITS_FILE), "utf8")).toBe(strawArtCredits());
		const listed = new Set([STRAW_ART_CREDITS_FILE, ...STRAW_ART_CREDITS.flatMap(({ files }) => files)]);
		expect(readdirSync(folder).filter((name) => !listed.has(name))).toEqual([]);
	});

	it("names them all in the README's credits", () => {
		const readme = readFileSync(join(root, "README.md"), "utf8");
		for (const { artist, url } of STRAW_ART_CREDITS) {
			expect(readme).toContain(artist);
			expect(readme).toContain(url);
		}
		expect(readme).toContain("assets/straws/CREDITS.md");
	});

	it("hangs any of the banners, as the draw's own id has it", () => {
		// Ids as Foundry makes them: sixteen letters and digits.
		const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
		let seed = 7;
		const next = () => (seed = (seed * 48271) % 2147483647);
		const counts = new Map(BANNERS.files.map((file) => [file, 0]));
		for (let made = 0; made < 3000; made++) {
			const id = Array.from({ length: 16 }, () => letters[next() % letters.length]).join("");
			expect(bannerFor(id)).toBe(bannerFor(id));
			counts.set(bannerFor(id), counts.get(bannerFor(id)) + 1);
		}
		// About a third each, and never a picture that isn't there.
		expect(counts.size).toBe(BANNERS.files.length);
		for (const count of counts.values()) expect(Math.abs(count - 1000)).toBeLessThan(150);
	});

	it("knows where each picture's parts are", () => {
		for (const [x, y] of CUP.lip) {
			expect(x).toBeGreaterThan(0);
			expect(x).toBeLessThan(1);
			expect(y).toBeGreaterThan(0);
			expect(y).toBeLessThan(0.5);
		}
		// Left to right, so the lip can be followed across.
		for (let index = 1; index < CUP.lip.length; index++) expect(CUP.lip[index][0]).toBeGreaterThan(CUP.lip[index - 1][0]);
		expect(STRAW.ear).toBeGreaterThan(0);
		expect(STRAW.ear).toBeLessThan(1);
		expect(STRAW.stemX).toBeGreaterThan(0);
		expect(STRAW.stemX).toBeLessThan(1);
	});
});
