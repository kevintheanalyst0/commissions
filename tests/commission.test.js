import test from "node:test";
import assert from "node:assert/strict";
import { compute, times, explain, monthsOf, missingRules, parseRules, emptyRules, ruleProblems, unplaceable, sniff, autoMap, mappingIsValid, prepareSales } from "../src/index.js";
import { sample, expected } from "./helpers.js";
import { isoToDay } from "../kit/src/core/index.js";

const day = (iso) => isoToDay(iso);
const sale = (iso, seller, category, amount) => ({ day: day(iso), seller, category, cents: Math.round(amount * 100), branch: "" });
const ret = (iso, seller, category, amount, saleIso = null) => ({ day: day(iso), saleDay: saleIso ? day(saleIso) : null, seller, category, cents: Math.round(amount * 100), branch: "" });
const rules = (o = {}) => ({ ...emptyRules(), categorias: { A: 0.02, B: 0.05 }, ...o });

test("every statement of the sample (13 months, every salesperson) matches an independent computation to the cent", () => {
  const { sales, returns, rules: r } = sample(); let n = 0;
  for (const [month, people] of Object.entries(expected.months)) {
    const res = compute({ sales, returns }, r, month);
    assert.equal(res.statements.length, Object.keys(people).length, month);
    for (const st of res.statements) {
      const e = people[st.seller]; assert.ok(e, `${month} ${st.seller}`); n++;
      assert.deepEqual({ sales: st.sales, returns: st.returns, net: st.netTotal, base: st.base, tiers: st.tierTotal, bonus: st.bonus ? st.bonus.amount : 0, total: st.total }, e, `${month} ${st.seller}`);
    }
  }
  assert.ok(n > 100, `${n} statements checked`);
});
test("statements reconcile to total sales: every peso sold is in one statement or in the 'sin vendedor' line", () => {
  const { sales, returns, rules: r } = sample();
  for (const month of monthsOf(sales, returns)) {
    const res = compute({ sales, returns }, r, month);
    assert.equal(res.totals.sales + res.unassigned.sales, res.monthSales, month);
    assert.equal(res.monthSales, sales.filter((s) => s.day && new Date((s.day) * 864e5).toISOString().slice(0, 7) === month).reduce((a, s) => a + s.cents, 0), `${month} against the raw rows`);
    assert.equal(res.totals.net, res.totals.sales - res.totals.returns);
    assert.equal(res.totals.total >= 0, true);
  }
  assert.equal(compute({ sales, returns }, r, "2026-10").unassigned.rows >= 0, true);
});
test("the three sale lines without a seller are shown as unassigned, never paid and never lost", () => {
  const { sales, returns, rules: r } = sample();
  const total = monthsOf(sales, returns).reduce((n, m) => n + compute({ sales, returns }, r, m).unassigned.rows, 0);
  assert.equal(total, 3);
});

test("rounding: cents x basis points, half away from zero, integers only", () => {
  assert.equal(times(1234567, 150), 18519);      // 12 345.67 x 1.5 % = 185.18505 -> 185.19
  assert.equal(times(10000, 250), 250); assert.equal(times(1, 5000), 1); assert.equal(times(-1, 5000), -1); assert.equal(times(-1234567, 150), -18519);
});
test("category rates: each category pays its own rate on its own net sales", () => {
  const res = compute({ sales: [sale("2026-05-03", "Ana", "A", 1000), sale("2026-05-10", "Ana", "B", 2000)], returns: [] }, rules(), "2026-05");
  const st = res.statements[0]; assert.equal(st.base, 2000 + 10000); assert.equal(st.total, 12000); assert.equal(st.bonus, null);
  assert.deepEqual(st.lines.map((l) => [l.category, l.commission]), [["A", 2000], ["B", 10000]]);
});
test("returns: take the commission back at the category rate, in the month of the return by default", () => {
  const data = { sales: [sale("2026-04-20", "Ana", "A", 1000), sale("2026-05-02", "Ana", "A", 1000)], returns: [ret("2026-05-05", "Ana", "A", 400, "2026-04-20")] };
  const may = compute(data, rules(), "2026-05").statements[0], apr = compute(data, rules(), "2026-04").statements[0];
  assert.equal(may.returns, 40000); assert.equal(may.netTotal, 60000); assert.equal(may.total, 1200);   // (1000 - 400) x 2 %
  assert.equal(apr.returns, 0); assert.equal(apr.total, 2000);
});
test("returns in the month of the sale: the old month is reduced and the return month is untouched", () => {
  const data = { sales: [sale("2026-04-20", "Ana", "A", 1000), sale("2026-05-02", "Ana", "A", 1000)], returns: [ret("2026-05-05", "Ana", "A", 400, "2026-04-20")] };
  const r = rules({ devoluciones: { mes: "venta", piso: true } });
  assert.equal(compute(data, r, "2026-04").statements[0].total, 1200); assert.equal(compute(data, r, "2026-05").statements[0].total, 2000);
  assert.equal(unplaceable([ret("2026-05-05", "Ana", "A", 5)], r).length, 1);
  assert.equal(unplaceable([ret("2026-05-05", "Ana", "A", 5)], rules()).length, 0);
});
test("negative months: with the floor the total is zero and the statement says so; without it the total is negative", () => {
  const data = { sales: [sale("2026-05-02", "Ana", "A", 100)], returns: [ret("2026-05-05", "Ana", "A", 900)] };
  const floor = compute(data, rules(), "2026-05").statements[0]; assert.equal(floor.total, 0); assert.equal(floor.floored, true); assert.ok(explain(floor).some((l) => /no baja de cero/.test(l)));
  const free = compute(data, rules({ devoluciones: { mes: "devolucion", piso: false } }), "2026-05").statements[0]; assert.equal(free.total, -1600);
});
test("tiers: the extra rate applies only to the part of the net sales inside each step", () => {
  const r = rules({ escalones: [{ desde: 1000, extra: 0.01 }, { desde: 2000, extra: 0.02 }] });
  const at = (amount) => compute({ sales: [sale("2026-05-02", "Ana", "A", amount)], returns: [] }, r, "2026-05").statements[0];
  assert.equal(at(1000).tierTotal, 0); assert.equal(at(1500).tierTotal, 500);                   // 500 x 1 %
  assert.equal(at(2000).tierTotal, 1000); assert.equal(at(3000).tierTotal, 1000 + 2000);        // 1 000 x 1 % + 1 000 x 2 %
  assert.equal(at(3000).total, 6000 + 3000);
});
test("bonus: only the highest bonus reached, and exactly reaching the figure counts", () => {
  const r = rules({ bonos: [{ desde: 1000, monto: 50 }, { desde: 3000, monto: 200 }] });
  const at = (amount) => compute({ sales: [sale("2026-05-02", "Ana", "A", amount)], returns: [] }, r, "2026-05").statements[0];
  assert.equal(at(999.99).bonus, null); assert.equal(at(1000).bonus.amount, 5000); assert.equal(at(2999.99).bonus.amount, 5000); assert.equal(at(3000).bonus.amount, 20000);
  assert.equal(at(3000).total, 6000 + 20000);
});
test("bonus uses net sales: a return can make a salesperson lose the bonus", () => {
  const r = rules({ bonos: [{ desde: 1000, monto: 50 }] });
  const data = { sales: [sale("2026-05-02", "Ana", "A", 1000)], returns: [ret("2026-05-20", "Ana", "A", 1)] };
  assert.equal(compute(data, r, "2026-05").statements[0].bonus, null);
});
test("explain: one sentence per number, with the formula and the rule", () => {
  const r = rules({ escalones: [{ desde: 1000, extra: 0.01 }], bonos: [{ desde: 1500, monto: 50 }] });
  const st = compute({ sales: [sale("2026-05-02", "Ana", "A", 2000)], returns: [ret("2026-05-09", "Ana", "A", 100)] }, r, "2026-05").statements[0];
  const lines = explain(st);
  assert.match(lines[0], /^A: vendiste \$2,000\.00 y te devolvieron \$100\.00, quedan \$1,900\.00\. \$1,900\.00 × 2 % = \$38\.00\.$/);
  assert.ok(lines.some((l) => /^Escalón desde \$1,000\.00: \$900\.00 × 1 % extra = \$9\.00\.$/.test(l)));
  assert.ok(lines.some((l) => /^Bono por llegar a \$1,500\.00 de ventas netas \(llegaste a \$1,900\.00\): \$50\.00\.$/.test(l)));
  assert.equal(lines.at(-1), "Total a pagar: $97.00.");
});

test("missing rules stop the run: every category without a written rate is listed", () => {
  const r = rules(); assert.deepEqual(missingRules(r, ["A", "B", "Limpieza", "Bebidas", "A"]), ["Bebidas", "Limpieza"]);
  assert.deepEqual(missingRules(emptyRules(["A"]), ["A"]), ["A"]);
});
test("rules file: read back what was saved; wrong files are refused with a clear message; nonsense is reported", () => {
  const r = rules({ nombre: "X", escalones: [{ desde: 2000, extra: 0.02 }, { desde: 1000, extra: 0.01 }] });
  const back = parseRules(JSON.stringify(r)); assert.deepEqual(back.categorias, r.categorias); assert.deepEqual(back.escalones.map((e) => e.desde), [1000, 2000]);
  assert.throws(() => parseRules("hola"), /no se pudo leer/); assert.throws(() => parseRules("{}"), /no parece ser/);
  assert.deepEqual(ruleProblems(rules({ escalones: [{ desde: 5, extra: 0.1 }, { desde: 5, extra: 0.2 }] })), ["Hay dos escalones que empiezan en la misma cifra."]);
  assert.equal(parseRules(JSON.stringify({ version: 1, categorias: { A: 7, B: 0.1 } })).categorias.A, null);   // 700 % is not a rate: it counts as missing
});
test("files: sales and returns are told apart; other names for the columns work", () => {
  assert.equal(sniff(["Fecha", "Vendedor", "Categoría", "Importe"], "ventas.csv"), "sales");
  assert.equal(sniff(["Fecha", "Fecha de la venta", "Vendedor", "Categoría", "Importe", "Motivo"], "x.csv"), "returns");
  assert.equal(sniff(["Fecha", "Vendedor", "Categoría", "Importe"], "devoluciones-noviembre.csv"), "returns");
  assert.equal(sniff(["Nombre", "Edad"], "x.csv"), null);
  assert.deepEqual(autoMap("sales", ["Día", "Agente", "Línea", "Venta neta"]).mapping, { date: "Día", seller: "Agente", category: "Línea", amount: "Venta neta" });
  assert.equal(mappingIsValid("sales", autoMap("sales", ["Fecha", "Importe"]).mapping), false);
});
test("no network request while a month is computed", () => {
  const saved = globalThis.fetch, calls = []; globalThis.fetch = (...a) => { calls.push(a); throw new Error("network"); };
  try { const { sales, returns, rules: r } = sample(); compute({ sales, returns }, r, "2026-05"); } finally { globalThis.fetch = saved; }
  assert.equal(calls.length, 0);
});
test("100 000 sales lines are computed in well under a second", () => {
  const { sales, returns, rules: r } = sample(), big = []; while (big.length < 100000) big.push(...sales);
  const t0 = Date.now(); compute({ sales: big.slice(0, 100000), returns }, r, "2026-05"); assert.ok(Date.now() - t0 < 1000, `${Date.now() - t0} ms`);
});
