"""Independent computation of every statement of the sample (no shared code with src/), straight from the CSV files and the rules file.
Money in whole cents, rates in basis points, so there is nothing to round differently. Writes tests/fixtures/expected.json."""
import csv, json, os, collections
from decimal import Decimal
HERE = os.path.dirname(__file__)
rd = lambda f: list(csv.DictReader(open(os.path.join(HERE, "..", "data", f), encoding="utf-8-sig")))
rules = json.load(open(os.path.join(HERE, "..", "data", "reglas-ejemplo.json"), encoding="utf-8"))
def month(dmy): d, m, y = dmy.split("/"); return f"{y}-{m}"
cents = lambda s: int((Decimal(s) * 100).to_integral_value())
def times(c, bp):
    v = c * bp; a = (abs(v) + 5000) // 10000
    return -a if v < 0 else a
sales, rets = rd("ventas-ejemplo.csv"), rd("devoluciones-ejemplo.csv")
bp = {k: round(v * 10000) for k, v in rules["categorias"].items()}
steps = sorted(rules["escalones"], key=lambda s: s["desde"]); bonuses = sorted(rules["bonos"], key=lambda b: b["desde"])
cell = collections.defaultdict(lambda: [0, 0]); unassigned = collections.defaultdict(int)
for s in sales:
    m = month(s["Fecha"]); c = cents(s["Importe"])
    if not s["Vendedor"]: unassigned[m] += c; continue
    cell[(m, s["Vendedor"], s["Categoría"])][0] += c
for r in rets:
    m = month(r["Fecha"] if rules["devoluciones"]["mes"] == "devolucion" else r["Fecha de la venta"])
    cell[(m, r["Vendedor"], r["Categoría"])][1] += cents(r["Importe"])
per = collections.defaultdict(list)
for (m, v, c), (sa, re) in cell.items(): per[(m, v)].append((c, sa, re))
out = {}
for (m, v), lines in per.items():
    base = sum(times(sa - re, bp[c]) for c, sa, re in lines); net = sum(sa - re for c, sa, re in lines)
    tiers = 0
    for i, st in enumerate(steps):
        f = round(st["desde"] * 100); to = round(steps[i + 1]["desde"] * 100) if i + 1 < len(steps) else float("inf")
        tiers += times(max(0, min(net, to) - f), round(st["extra"] * 10000))
    bonus = 0
    for b in bonuses:
        if net >= round(b["desde"] * 100): bonus = round(b["monto"] * 100)
    raw = base + tiers + bonus; total = max(0, raw) if rules["devoluciones"]["piso"] else raw
    out.setdefault(m, {})[v] = {"sales": sum(sa for c, sa, re in lines), "returns": sum(re for c, sa, re in lines), "net": net, "base": base, "tiers": tiers, "bonus": bonus, "total": total}
json.dump({"months": out, "unassigned": dict(unassigned)}, open(os.path.join(HERE, "..", "tests", "fixtures", "expected.json"), "w"), ensure_ascii=False, indent=1)
print(sum(len(v) for v in out.values()), "statements in", len(out), "months")
