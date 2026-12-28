import { INDEX_VERSION } from "../rules/book-art.js";
import { foundRulebook, hasRulebook, importedVersion, missingRulebook, rulebookPath } from "./store.js";

/**
 * Whether this world's book is owed another reading, its last import having
 * come from an older Import PDF (rereadOldImport in bring-in.js). Not one still
 * waiting for its first import, nor one whose kept copy is known to be gone.
 * @returns {boolean}
 */
export const rereadDue = () => hasRulebook() && foundRulebook() !== "pending" && importedVersion() < INDEX_VERSION && missingRulebook() !== rulebookPath();
