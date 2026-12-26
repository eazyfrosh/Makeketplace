import ts from "typescript";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

export function load(path, mocks = {}) {
  const source = readFileSync(new URL("../src/" + path + ".ts", import.meta.url), "utf8");
  const exports = {};
  const env = { PAYSTACK_SECRET_KEY: 'fixture', DOMAINNAMEAPI_API_KEY: "fixture", DOMAINNAMEAPI_RESELLER_ID: "fixture" };
  const require = createRequire(import.meta.url);
  const resolve = name => mocks[name] ?? (name === "server-only" ? {} : name.startsWith("@/") ? load(name.slice(2), mocks) : require(name));
  const code = ts.transpileModule(source, {compilerOptions:{target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS}}).outputText;
  Function("exports","require","process","setTimeout","fetch",code)(exports, resolve, {env}, fn => fn(), mocks.fetch ?? (() => { throw new Error('Unexpected network call') }));
  return exports;
}
