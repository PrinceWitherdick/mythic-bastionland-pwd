/**
 * Whether this is the active GM's browser: the one client that writes what
 * every client hears of, so it's written once.
 * @returns {boolean} False while no GM is on.
 */
export const isActiveGM = () => Boolean(globalThis.game?.users?.activeGM?.isSelf);
