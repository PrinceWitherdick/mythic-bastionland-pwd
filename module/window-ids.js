/**
 * The ids of windows known outside the file that draws them, so a window and
 * whatever looks for it can't come to disagree. Imports nothing, so the rules
 * may read it too.
 */

/** The Places window, by which the windows that keep things in its chosen hex find it. */
export const PLACES_ID = "bastionland-travels";

/** The window that ends a session, which the Tutorial hears opened. */
export const SESSION_END_ID = "bastionland-session-end";
