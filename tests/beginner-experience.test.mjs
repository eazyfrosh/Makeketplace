import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const guide = readFileSync(new URL("../src/components/layout/beginner-guide.tsx", import.meta.url), "utf8");
const hero = readFileSync(new URL("../src/components/home/hero.tsx", import.meta.url), "utf8");
const header = readFileSync(new URL("../src/components/layout/site-header.tsx", import.meta.url), "utf8");

test("the shared header opens the guide matching the current page", () => {
  assert.match(header, /<BeginnerGuide \/>/);
  assert.match(guide, /guideForPath\(pathname\)/);
  assert.match(guide, /<GuideLauncher/);
  assert.match(guide, /getting-started/);
});

test("homepage retains clear starting actions, guidance and current showcase images", () => {
  assert.match(hero, /Clear step-by-step guidance/);
  assert.match(hero, /without starting from scratch/);
  assert.match(hero, /Create an account/);
  assert.match(hero, /website-builder-showcase\.png/);
  assert.equal(existsSync(new URL("../public/service-previews/website-builder-showcase.png", import.meta.url)), true);
});
