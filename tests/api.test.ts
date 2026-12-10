import assert from "node:assert/strict";
import { test } from "node:test";
import { cooldownMs } from "../src/api.ts";

test("rate limit respects delta seconds, dates and missing or malformed Retry-After", () => {
  assert.equal(cooldownMs("17", 1000), 17000);
  assert.equal(cooldownMs("Thu, 01 Jan 1970 00:01:00 GMT", 1000), 59000);
  assert.equal(cooldownMs("not a date", 1000), 60000);
  assert.equal(cooldownMs(null, 1000), 60000);
});
