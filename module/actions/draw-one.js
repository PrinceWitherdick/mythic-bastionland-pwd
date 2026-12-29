/**
 * Pick one of several at random, on a die the table can see. Where the die's
 * size would give something away to somebody playing alone, use rollBetween
 * (actions/tie-roll.js) instead.
 * @template T
 * @param {readonly T[]} list Not empty.
 * @returns {Promise<{roll: Roll, picked: T}>}
 */
export async function drawOne(list) {
	const roll = await new Roll(`1d${list.length}`).evaluate();
	return { roll, picked: list[roll.total - 1] };
}
