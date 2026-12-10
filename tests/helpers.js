import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseBuffer, toRecords } from "../kit/src/core/index.js";
import { autoMap, prepareSales, prepareReturns, parseRules } from "../src/index.js";

const DATA = fileURLToPath(new URL("../data/", import.meta.url));
const table = (f) => toRecords(parseBuffer(readFileSync(DATA + f), f).tables[0]);
export function sample() {
  const s = table("ventas-ejemplo.csv"), r = table("devoluciones-ejemplo.csv");
  return { sales: prepareSales(s, autoMap("sales", Object.keys(s[0])).mapping).rows, returns: prepareReturns(r, autoMap("returns", Object.keys(r[0])).mapping).rows, rules: parseRules(readFileSync(DATA + "reglas-ejemplo.json", "utf8")) };
}
export const expected = JSON.parse(readFileSync(new URL("./fixtures/expected.json", import.meta.url)));
