import { vi } from "vitest";
import { SYSTEM_ID } from "../../module/system-id.js";
import { hexTopLeft } from "../../module/rules/realm-geometry.js";
import { realmSceneData, realmTextures } from "../../module/rules/realm-documents.js";
import { forgetRealm, sceneGeometry } from "../../module/actions/realm.js";

/** A Realm Scene held in memory, for tests of what's written to one. */

/** Set a dotted path, reading v13's `-=` and `==` keys as Foundry does. */
export function applyPath(target, path, value) {
	const parts = path.split(".");
	const last = parts.pop();
	let at = target;
	for (const part of parts) at = at[part] ??= {};
	if (last.startsWith("-=")) delete at[last.slice(2)];
	else if (last.startsWith("==")) at[last.slice(2)] = structuredClone(value);
	else if (value && typeof value === "object" && !Array.isArray(value) && at[last] && typeof at[last] === "object") applyNested(at[last], value);
	else at[last] = structuredClone(value);
}

export function applyNested(target, changes) {
	for (const [key, value] of Object.entries(changes)) applyPath(target, key, value);
}

/** An embedded document whose source is its data. */
export function fakeDocument(source, scene) {
	const document = {
		get id() { return source._id; },
		_source: source,
		get flags() { return source.flags ?? {}; },
		get hidden() { return source.hidden; },
		getFlag: (scope, key) => source.flags?.[scope]?.[key],
		getCenterPoint: () => {
			const g = sceneGeometry(scene);
			return { x: source.x + g.hexWidth / 2, y: source.y + g.hexHeight / 2 };
		},
		update: vi.fn(async (changes) => {
			scene.log.push(["update Token", changes]);
			applyNested(source, changes);
			forgetRealm(scene.id);
		})
	};
	return document;
}

export function collection(scene, list) {
	const documents = list.map((source) => fakeDocument(source, scene));
	return Object.assign(documents, {
		get: (id) => documents.find((document) => document.id === id),
		get contents() { return documents; }
	});
}

export const COLLECTIONS = { Tile: "tiles", Drawing: "drawings", Token: "tokens" };

/** A Realm Scene held in memory, its writes landing on it and logged in order. */
export function fakeScene({ realm, g }) {
	const data = realmSceneData({ name: "The Vale", realm, geometry: g, textures: realmTextures() });
	const scene = {
		id: "vale",
		name: "The Vale",
		log: [],
		flags: structuredClone(data.flags),
		_source: { initial: { ...data.initial }, grid: { ...data.grid } },
		width: data.width,
		height: data.height,
		grid: { ...data.grid },
		getFlag: (scope, key) => scene.flags[scope]?.[key],
		unsetFlag: vi.fn(async (scope, key) => {
			scene.log.push(["unset", key]);
			delete scene.flags[scope][key];
		}),
		update: vi.fn(async (changes, options) => {
			scene.log.push(["scene", changes, options]);
			for (const [path, value] of Object.entries(changes)) {
				if (path.startsWith("initial.")) applyPath(scene._source, path, value);
				else applyPath(scene, path, value);
			}
			forgetRealm(scene.id);
		}),
		getEmbeddedDocument: (type, id) => scene[COLLECTIONS[type]].get(id),
		updateEmbeddedDocuments: vi.fn(async (type, updates) => {
			scene.log.push([`update ${type}`, updates]);
			for (const { _id, ...changes } of updates) applyNested(scene[COLLECTIONS[type]].get(_id)._source, changes);
			forgetRealm(scene.id);
		}),
		createEmbeddedDocuments: vi.fn(async (type, made) => {
			scene.log.push([`create ${type}`, made]);
			for (const source of made) scene[COLLECTIONS[type]].push(fakeDocument({ _id: source._id ?? `new${scene.log.length}-${Math.random()}`, ...structuredClone(source) }, scene));
			forgetRealm(scene.id);
		}),
		deleteEmbeddedDocuments: vi.fn(async (type, ids) => {
			scene.log.push([`delete ${type}`, ids]);
			const list = scene[COLLECTIONS[type]];
			for (const id of ids) list.splice(list.findIndex((document) => document.id === id), 1);
			forgetRealm(scene.id);
		}),
		createThumbnail: async () => ({ thumb: null })
	};
	scene.tiles = collection(scene, data.tiles.map((tile, index) => ({ _id: `tile${index}`, ...structuredClone(tile) })));
	scene.drawings = collection(scene, data.drawings.map((drawing, index) => ({ _id: `drawing${index}`, ...structuredClone(drawing) })));
	const corner = hexTopLeft(g, { col: 4, row: 5 });
	scene.tokens = collection(scene, [
		{ _id: "company", x: Math.round(corner.x), y: Math.round(corner.y), flags: { [SYSTEM_ID]: { company: true } } },
		{ _id: "stranger", x: 10, y: 20, flags: {} }
	]);
	scene.flags[SYSTEM_ID].hexNames = { version: 1, hexes: { "4,5": { name: "Mossford" } } };
	scene.flags[SYSTEM_ID].companyMoves = [{ id: "m1" }];
	return scene;
}
