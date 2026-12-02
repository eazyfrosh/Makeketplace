import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("trusted NovaBank login validates EazyTool banking credentials and returns an SSO token", () => {
  const route = read("src/app/api/banking/auth/novabank/route.ts");
  assert.match(route, /NOVABANK_SSO_SHARED_SECRET/);
  assert.match(route, /findBankingProfilesByEmail/);
  assert.match(route, /verifySecret\(password, profile\.passwordHash\)/);
  assert.match(route, /syncUserToNovaBank\(matches\[0\]\.userId\)/);
  assert.match(route, /matches\.length !== 1/);
});
