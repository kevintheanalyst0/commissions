// The calculation. Money is kept in whole cents and rates in basis points (1 % = 100), so every figure is exact and can be redone by hand.
//
// For each salesperson and month:
//   net sales of a category   = sales - returns
//   commission of a category  = net sales x the category's rate               (rounded to the cent, half up)
//   tier extra                = for every step, the step's extra rate x the part of the TOTAL net sales that falls inside the step
//                               (a step runs from its "desde" to the next step's "desde")
//   bonus                     = the amount of the highest bonus whose "desde" the total net sales reach (only one)
//   total                     = commission + tier extra + bonus; never below zero when the rules say so
// A return counts in the month it was made, or in the month of the sale it comes from, as the rules say.
import { dayToISO } from "../kit/src/core/index.js";

const bp = (rate) => Math.round(rate * 10000);
/** cents x basis points / 10 000, rounded half away from zero, with integers only. */
export function times(cents, basisPoints) { const v = cents * basisPoints, a = Math.floor((Math.abs(v) + 5000) / 10000); return v < 0 ? -a : a; }
export const monthOf = (day) => dayToISO(day).slice(0, 7);
export const money = (c) => c / 100;

/** Months present in the data, newest last. */
export function monthsOf(sales, returns = []) { return [...new Set([...sales.map((s) => monthOf(s.day)), ...returns.map((r) => monthOf(r.day))])].sort(); }

/** Returns that cannot be placed in a month under the rules (only possible when returns count in the month of the sale and the date is missing). */
export function unplaceable(returns, rules) { return rules.devoluciones.mes === "venta" ? returns.filter((r) => r.saleDay === null) : []; }

/**
 * data: {sales, returns} (prepared rows). Returns {month, statements, totals, unassigned, issues}.
 * Throws nothing: missing rules are the caller's job (missingRules), so the page can show them first.
 */
export function compute({ sales, returns = [] }, rules, month) {
  const retMonth = (r) => monthOf(rules.devoluciones.mes === "venta" ? (r.saleDay ?? r.day) : r.day);
  const mSales = sales.filter((s) => monthOf(s.day) === month), mRet = returns.filter((r) => retMonth(r) === month);
  const sellers = new Map(), unassigned = { sales: 0, returns: 0, rows: 0 };
  const entry = (name, branch) => { let e = sellers.get(name); if (!e) sellers.set(name, e = { seller: name, branches: new Map(), cat: new Map() }); if (branch) e.branches.set(branch, (e.branches.get(branch) || 0) + 1); return e; };
  const cell = (e, c) => { let x = e.cat.get(c); if (!x) e.cat.set(c, x = { sales: 0, returns: 0 }); return x; };
  for (const s of mSales) { if (!s.seller) { unassigned.sales += s.cents; unassigned.rows++; continue; } cell(entry(s.seller, s.branch), s.category).sales += s.cents; }
  for (const r of mRet) { if (!r.seller) { unassigned.returns += r.cents; continue; } cell(entry(r.seller, r.branch), r.category).returns += r.cents; }
  const steps = rules.escalones, bonuses = rules.bonos;
  const statements = [...sellers.values()].map((e) => {
    const lines = [...e.cat].map(([category, x]) => {
      const net = x.sales - x.returns, rateBp = bp(rules.categorias[category] ?? 0);
      return { category, sales: x.sales, returns: x.returns, net, rateBp, commission: times(net, rateBp) };
    }).sort((a, b) => a.category.localeCompare(b.category, "es"));
    const netTotal = lines.reduce((s, l) => s + l.net, 0), base = lines.reduce((s, l) => s + l.commission, 0);
    const tiers = steps.map((st, i) => {
      const from = Math.round(st.desde * 100), to = i + 1 < steps.length ? Math.round(steps[i + 1].desde * 100) : Infinity;
      const slice = Math.max(0, Math.min(netTotal, to) - from);
      return { desde: st.desde, hasta: i + 1 < steps.length ? steps[i + 1].desde : null, extraBp: bp(st.extra), slice, amount: times(slice, bp(st.extra)) };
    });
    const tierTotal = tiers.reduce((s, t) => s + t.amount, 0);
    const hit = [...bonuses].reverse().find((b) => netTotal >= Math.round(b.desde * 100));
    const bonus = hit ? { desde: hit.desde, amount: Math.round(hit.monto * 100) } : null;
    const raw = base + tierTotal + (bonus ? bonus.amount : 0), total = rules.devoluciones.piso && raw < 0 ? 0 : raw;
    return {
      seller: e.seller, branch: [...e.branches].sort((a, b) => b[1] - a[1])[0]?.[0] || "", lines, sales: lines.reduce((s, l) => s + l.sales, 0), returns: lines.reduce((s, l) => s + l.returns, 0), netTotal, base, tiers, tierTotal, bonus, raw, total, floored: total !== raw,
    };
  }).sort((a, b) => b.total - a.total || a.seller.localeCompare(b.seller, "es"));
  const totals = statements.reduce((t, s) => ({ sales: t.sales + s.sales, returns: t.returns + s.returns, net: t.net + s.netTotal, base: t.base + s.base, tiers: t.tiers + s.tierTotal, bonus: t.bonus + (s.bonus ? s.bonus.amount : 0), total: t.total + s.total }), { sales: 0, returns: 0, net: 0, base: 0, tiers: 0, bonus: 0, total: 0 });
  return { month, statements, totals, unassigned, monthSales: mSales.reduce((s, x) => s + x.cents, 0), monthReturns: mRet.reduce((s, x) => s + x.cents, 0) };
}

const fmt = (c) => (c / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const pct = (b) => `${(b / 100).toLocaleString("es-MX", { maximumFractionDigits: 2 })} %`;
/** The statement as sentences a person can check with a calculator, one line per number. */
export function explain(st) {
  const out = [];
  for (const l of st.lines) out.push(`${l.category}: vendiste ${fmt(l.sales)}${l.returns ? ` y te devolvieron ${fmt(l.returns)}, quedan ${fmt(l.net)}` : ""}. ${fmt(l.net)} × ${pct(l.rateBp)} = ${fmt(l.commission)}.`);
  out.push(`Comisión por categoría: ${fmt(st.base)}.`);
  for (const t of st.tiers) if (t.slice > 0) out.push(`Escalón desde ${fmt(Math.round(t.desde * 100))}${t.hasta !== null ? ` hasta ${fmt(Math.round(t.hasta * 100))}` : ""}: ${fmt(t.slice)} × ${pct(t.extraBp)} extra = ${fmt(t.amount)}.`);
  if (st.bonus) out.push(`Bono por llegar a ${fmt(Math.round(st.bonus.desde * 100))} de ventas netas (llegaste a ${fmt(st.netTotal)}): ${fmt(st.bonus.amount)}.`);
  else out.push(`No llegó al primer bono con ${fmt(st.netTotal)} de ventas netas.`);
  out.push(st.floored ? `La suma daba ${fmt(st.raw)}; la regla dice que no baja de cero. Total: ${fmt(0)}.` : `Total a pagar: ${fmt(st.total)}.`);
  return out;
}
