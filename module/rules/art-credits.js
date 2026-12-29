/** The book whose title page's vine border is on the Battlefield's page and Draw Straws' banners, as artCredits takes it. */
export const KELMSCOTT_CHAUCER = Object.freeze({
	title: "The Works of Geoffrey Chaucer (the Kelmscott Chaucer)",
	artist: "William Morris",
	byline: "a vine border drawn by William Morris for the book he printed at the Kelmscott Press",
	date: "1896",
	source: "By way of the Google Art Project and Wikimedia Commons",
	url: "https://commons.wikimedia.org/wiki/File:William_Morris_-_The_Works_of_Geoffrey_Chaucer_(The_Kelmscott_Chaucer)_-_Google_Art_Project.jpg",
	licence: "Public domain",
	licenceUrl: "https://creativecommons.org/publicdomain/mark/1.0/"
});

/**
 * The credits file saved beside pictures the system took from elsewhere.
 * @param {string} heading The file's title, without its hash.
 * @param {string} about What the pictures are, and why they're credited.
 * @param {{files: readonly string[], title: string, byline: string, date: string, source: string, url: string, licence: string, licenceUrl: string, changes: string}[]} credits
 * @returns {string} The CREDITS.md, an entry for each picture.
 */
export function artCredits(heading, about, credits) {
	const entries = credits.flatMap(({ files, title, byline, date, source, url, licence, licenceUrl, changes }) => [
		`## ${files.map((file) => `\`${file}\``).join(", ")}`,
		"",
		`[${title}](${url}), ${byline}, ${date}. ${source}. [${licence}](${licenceUrl}).`,
		"",
		changes,
		""
	]);
	return [`# ${heading}`, "", about, "", ...entries].join("\n");
}
