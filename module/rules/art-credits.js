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
