/**
 * Open a picture on the screen of everyone else signed in, as Foundry's own
 * Show Players does. Sent directly rather than through shareImage, whose own
 * notice would say again what each caller tells the Referee in its own words.
 * @param {{src: string, title: string, caption?: string}} picture
 * @returns {boolean} False where no one else is signed in, and nothing was sent.
 */
export function sendPicture({ src, title, caption = "" }) {
	if (!game.users.some((user) => user.active && !user.isSelf)) return false;
	game.socket.emit("shareImage", { image: src, title, caption, showTitle: true });
	return true;
}
