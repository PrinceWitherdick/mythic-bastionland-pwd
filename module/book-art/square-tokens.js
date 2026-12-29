import { isActiveGM } from "../active-gm.js";
import { SYSTEM_ID } from "../system-id.js";
import { ART_ROOT, INDEX_FILE, WEBP_QUALITY, tokenFile } from "../rules/book-art.js";
import { portraitTokens, tokenCrop } from "../rules/knight-tokens.js";
import { artIndexWritten, loadArtIndex, loadJson } from "./art-index.js";
import { ensureDirectories, uploadFile } from "./files.js";
import { canvasToBlob, imageFormat } from "./pdf.js";
import { isKnight } from "../rules/knight-types.js";
import { worldKnights } from "../actions/knights.js";

/**
 * Swap each Knight's portrait for its square token wherever a token still
 * shows the portrait: Knights' prototype tokens, and Knight tokens already
 * on a scene. Token art chosen by hand is left alone. GMs only.
 * @param {object} index
 * @returns {Promise<{actors: number, tokens: number}>} How many of each changed.
 */
export async function useSquareTokens(index) {
	const squares = portraitTokens(index.knights);
	if (!squares.size) return { actors: 0, tokens: 0 };

	const actorUpdates = worldKnights((actor) => squares.has(actor.prototypeToken.texture.src))
		.map((actor) => ({ _id: actor.id, "prototypeToken.texture.src": squares.get(actor.prototypeToken.texture.src) }));
	if (actorUpdates.length) await Actor.implementation.updateDocuments(actorUpdates);

	const sceneUpdates = game.scenes
		.map((scene) => [scene, scene.tokens
			// The picture first: reading an unlinked Token's actor makes it a copy of its own.
			.filter((token) => squares.has(token.texture.src) && isKnight(token.actor))
			.map((token) => ({ _id: token.id, "texture.src": squares.get(token.texture.src) }))])
		.filter(([, updates]) => updates.length);
	await Promise.all(sceneUpdates.map(([scene, updates]) => scene.updateEmbeddedDocuments("Token", updates)));
	return { actors: actorUpdates.length, tokens: sceneUpdates.reduce((sum, [, updates]) => sum + updates.length, 0) };
}

/**
 * @param {string} path Under Foundry's Data path.
 * @returns {Promise<HTMLImageElement>}
 */
async function loadImage(path) {
	const image = new Image();
	image.src = foundry.utils.getRoute(path);
	await image.decode();
	return image;
}

/**
 * Cut the square token from each saved Knight portrait that hasn't one yet,
 * as an import from before tokens were cut left them, and write them into the
 * index. The portraits already saved are used, so the rulebook isn't needed.
 * @param {object} index The index as read, which every reader shares, so it is left alone.
 * @returns {Promise<object>} The index with the tokens cut, or the one given if none were.
 */
async function cutMissingTokens(index) {
	const missing = (index.knights ?? []).filter((entry) => entry?.path && !entry.token);
	if (!missing.length) return index;

	const format = await imageFormat();
	const dir = tokenFile(1, 1, null, format.extension).dir;
	await ensureDirectories([dir]);
	const cut = new Map();
	for (const entry of missing) {
		const canvas = document.createElement("canvas");
		try {
			const image = await loadImage(entry.path);
			const { x, y, size } = tokenCrop({ width: image.naturalWidth, height: image.naturalHeight }, entry.roll);
			canvas.width = canvas.height = size;
			canvas.getContext("2d").drawImage(image, x, y, size, size, 0, 0, size, size);
			const blob = await canvasToBlob(canvas, format.type, WEBP_QUALITY);
			const { fileName } = tokenFile(entry.d6, entry.d12, entry.name, format.extension);
			const path = blob && await uploadFile(dir, new File([blob], fileName, { type: format.type }));
			if (path) cut.set(entry, path);
		} catch (error) {
			console.error(`${SYSTEM_ID} | Couldn't cut a square token from ${entry.path}`, error);
		} finally {
			canvas.width = canvas.height = 0;
		}
	}
	if (!cut.size) return index;
	// Written over the file as it's kept, as printed: the index in hand has had its author's changes added since.
	const tokens = new Map([...cut].map(([entry, token]) => [entry.path, token]));
	const withTokens = (from) => ({ ...from, knights: from.knights.map((entry) => (!entry?.token && tokens.has(entry?.path) ? { ...entry, token: tokens.get(entry.path) } : entry)) });
	const printed = await loadJson(`${ART_ROOT}/${INDEX_FILE}`);
	if (printed?.knights) {
		const file = new File([JSON.stringify(withTokens(printed), null, "\t")], INDEX_FILE, { type: "application/json" });
		if (await uploadFile(ART_ROOT, file)) await artIndexWritten();
	}
	return withTokens(index);
}

/**
 * Give every Knight a square token: cut any the art index lacks, then swap
 * them in wherever a Knight's token still shows the tall portrait. The active
 * GM runs it on each load, which is cheap once everything is square.
 */
export async function squareKnightTokens() {
	if (!game.user.isGM || !isActiveGM()) return;
	try {
		const index = await loadArtIndex();
		if (!index) return;
		// An Assistant may lack the right to upload; the tokens already cut are still used.
		await useSquareTokens(game.user.can("FILES_UPLOAD") ? await cutMissingTokens(index) : index);
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't give Knights their square tokens`, error);
	}
}
