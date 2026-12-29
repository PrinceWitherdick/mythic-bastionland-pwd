import { describe, expect, it } from "vitest";
import { forgetFields, keptRecord } from "../../module/rules/hex-records.js";

const blank = { note: "", sparks: [] };

describe("a hex's record as it's kept", () => {
	it("has its blank's fields always, and any other only while it says something", () => {
		expect(keptRecord({ note: "A ford", sparks: [], secret: "", mood: null, pictures: [] }, blank)).toEqual({ note: "A ford", sparks: [] });
		expect(keptRecord({ note: "", sparks: [], pictures: [{ id: "a" }] }, blank)).toEqual({ note: "", sparks: [], pictures: [{ id: "a" }] });
	});

	it("isn't kept once nothing in it says anything", () => {
		expect(keptRecord({ note: "", sparks: [], secret: "", mood: undefined }, blank)).toBeNull();
	});
});

describe("forgetting some of a record", () => {
	const record = { note: "A ford", sparks: [], secret: "It's watched" };

	it("takes every field unless it's false, and the record with the last", () => {
		expect(forgetFields(record, blank)).toBeNull();
		expect(forgetFields(record, blank, { note: false })).toEqual({ note: "A ford", sparks: [] });
		expect(forgetFields(record, blank, { secret: false })).toEqual({ note: "", sparks: [], secret: "It's watched" });
	});

	it("hands back the record itself where nothing going says anything", () => {
		expect(forgetFields(record, blank, { note: false, secret: false })).toBe(record);
	});
});
