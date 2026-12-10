// From raw records (keyed by each file's own headers) to clean rows. Rows without a date, a category or an amount are dropped and counted.
import { parseDate, parseNumber } from "../kit/src/core/index.js";
const text = (v) => (v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim());
const cents = (n) => Math.round(n * 100);

/** Rows: {day, seller ("" when nobody), category, cents, branch}. Amounts are kept in whole cents so sums never drift. */
export function prepareSales(records, mapping) {
  const rows = []; let dropped = 0;
  for (const rec of records) {
    const day = parseDate(rec[mapping.date]), amount = parseNumber(rec[mapping.amount]), category = text(rec[mapping.category]);
    if (day === null || amount === null || !category) { dropped++; continue; }
    rows.push({ day, seller: text(rec[mapping.seller]), category, cents: cents(amount), branch: mapping.branch ? text(rec[mapping.branch]) : "" });
  }
  return { rows, dropped };
}
/** Rows: {day, saleDay (or null), seller, category, cents (positive: how much was given back), branch}. */
export function prepareReturns(records, mapping) {
  const rows = []; let dropped = 0;
  for (const rec of records) {
    const day = parseDate(rec[mapping.date]), amount = parseNumber(rec[mapping.amount]), category = text(rec[mapping.category]);
    if (day === null || amount === null || !category) { dropped++; continue; }
    rows.push({ day, saleDay: mapping.saleDate ? parseDate(rec[mapping.saleDate]) : null, seller: text(rec[mapping.seller]), category, cents: Math.abs(cents(amount)), branch: mapping.branch ? text(rec[mapping.branch]) : "" });
  }
  return { rows, dropped };
}
