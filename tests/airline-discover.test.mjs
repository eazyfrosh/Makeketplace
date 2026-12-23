import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function load(path, deps = {}) {
  const exports = {};
  const source = readFileSync(new URL("../src/lib/airline/" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  runInNewContext(outputText, { exports, require: key => deps[key] });
  return exports;
}

const data = load("data/airlines.ts");
test("Discover Airlines suggestions and typed variants use one bundled logo", () => {
  const airline = data.discoverAirlines;
  assert.equal(data.airlines.filter(a => a.code === "4Y").length, 1);
  for (const name of ["Discover Airlines", "discover airline", "Discover", " 4y ", "4Y"]) {
    assert.equal(data.resolveAirline(name), airline);
  }
  assert.equal(data.resolveAirline("Discover Air Charter").name, "Discover Air Charter");
  const file = readFileSync(new URL("../public" + airline.logoSrc, import.meta.url));
  assert.equal(file.subarray(1, 4).toString(), "PNG");
});
test("all sample flight legs retain the selected Discover Airlines identity", () => {
  const { generateFlights } = load("data/flights.ts", {
    "./airlines": data, "./airports": { findAirport: code => ({ code }) }, "@/lib/airline/utils": load("utils.ts"),
  });
  const flights = generateFlights({ from: "FRA", to: "LHR", departureDate: "2027-04-12", cabin: "economy", preferredAirlineId: "Discover Airlines" });
  assert.ok(flights.length);
  for (const leg of flights.flatMap(flight => flight.segments)) {
    assert.equal(leg.airline.name, "Discover Airlines");
    assert.match(leg.flightNumber, /^4Y\d+$/);
    assert.equal(leg.airline.logoSrc, "/airline-logos/4y.png");
  }
});
