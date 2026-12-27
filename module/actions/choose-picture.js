import { pickImage } from "../book-art/files.js";
import { warn } from "../chat/cards.js";

/**
 * Choose a picture to keep in a list that has an end and holds each picture
 * once, through the FilePicker, which uploads as well. It opens where the
 * list's last picture was chosen from.
 * @param {object} options
 * @param {() => {list: {src: string}[], max: number}|null} options.read The list as it stands and how many it
 *   may hold, or null where none can be kept. Read again once a picture is chosen.
 * @param {string} options.full What to say of a list that holds all it can.
 * @param {string} options.already What to say of a picture the list holds.
 * @param {(picture: {id: string, src: string}) => unknown} options.keep Keeps the one chosen.
 * @returns {Promise<Application>|null} Null where nothing more can be kept.
 */
export function choosePicture({ read, full, already, keep }) {
	const there = read();
	if (!there) return null;
	if (there.list.length >= there.max) {
		warn(full, { max: there.max });
		return null;
	}
	return pickImage({
		current: there.list.at(-1)?.src,
		onPick: (src) => {
			if (read()?.list.some((picture) => picture.src === src)) {
				warn(already);
				return undefined;
			}
			return keep({ id: foundry.utils.randomID(), src });
		}
	});
}
