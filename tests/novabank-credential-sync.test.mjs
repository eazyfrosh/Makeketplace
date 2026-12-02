import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("EazyTool banking registration and login synchronize NovaBank credentials", () => {
  const registerRoute = read("src/app/api/banking/auth/register/route.ts");
  const loginRoute = read("src/app/api/banking/auth/login/route.ts");
  const bridge = read("src/lib/banking/novabank.ts");

  assert.match(registerRoute, /syncNovaBankCredential\(\{ email, password, firstName, lastName \}\)/);
  assert.match(loginRoute, /syncNovaBankCredential\(\{/);
  assert.match(bridge, /x-sso-secret/);
  assert.match(bridge, /\/api\/sso\/provision/);
  assert.doesNotMatch(bridge, /NEXT_PUBLIC_NOVABANK_SSO_SHARED_SECRET/);
});
