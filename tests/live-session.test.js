import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SYSTEM_ID } from "../module/system-id.js";
import { SESSION_WAIT, askAnotherTab, inAnotherTab, onSessionSocket, thisSession } from "../module/live-session.js";

const SOCKET = `system.${SYSTEM_ID}`;
let emit;

beforeEach(() => {
	vi.useFakeTimers();
	emit = vi.fn();
	globalThis.foundry = { utils: { randomID: () => "this-tab" } };
	globalThis.game = { user: { id: "gm" }, socket: { emit } };
});

afterEach(() => {
	vi.useRealTimers();
	delete globalThis.game;
	delete globalThis.foundry;
});

describe("work begun in another tab", () => {
	it("is only ever this user's, marked with a tab that isn't this one", async () => {
		for (const mark of [null, { by: "gm" }, { by: "gm", session: thisSession() }, { by: "other", session: "a" }]) {
			expect(inAnotherTab(mark)).toBe(false);
			expect(await askAnotherTab(mark)).toBe(false);
		}
		expect(emit).not.toHaveBeenCalled();
	});

	it("is taken to be going on until the tab fails to answer, and again once it does", async () => {
		const mark = { by: "gm", session: "b" };
		expect(inAnotherTab(mark)).toBe(true);
		const silent = askAnotherTab(mark);
		await vi.advanceTimersByTimeAsync(SESSION_WAIT);
		expect(await silent).toBe(false);
		expect(inAnotherTab(mark)).toBe(false);
		const answered = askAnotherTab(mark);
		onSessionSocket({ sessionOpen: "b" }, "gm");
		expect(await answered).toBe(true);
		expect(inAnotherTab(mark)).toBe(true);
	});

	it("is asked after once, however many are waiting", async () => {
		const mark = { by: "gm", session: "c" };
		const both = Promise.all([askAnotherTab(mark), askAnotherTab(mark)]);
		expect(emit).toHaveBeenCalledExactlyOnceWith(SOCKET, { sessionAsked: "c" });
		onSessionSocket({ sessionOpen: "c" }, "gm");
		expect(await both).toEqual([true, true]);
	});

	it("isn't answered for by another user", async () => {
		const asked = askAnotherTab({ by: "gm", session: "d" });
		onSessionSocket({ sessionOpen: "d" }, "player");
		await vi.advanceTimersByTimeAsync(SESSION_WAIT);
		expect(await asked).toBe(false);
	});

	it("is answered by the tab asked after alone, and to its own user", () => {
		onSessionSocket({ sessionAsked: "e" }, "gm");
		onSessionSocket({ sessionAsked: "this-tab" }, "player");
		// What the system's other features send over the same socket.
		onSessionSocket({ strawLift: {} }, "gm");
		onSessionSocket(undefined, "gm");
		expect(emit).not.toHaveBeenCalled();
		onSessionSocket({ sessionAsked: "this-tab" }, "gm");
		expect(emit).toHaveBeenCalledExactlyOnceWith(SOCKET, { sessionOpen: "this-tab" });
	});
});
