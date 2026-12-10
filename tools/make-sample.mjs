// Builds the files a business really has, from the sample data in ../common (invented data):
//   data/ventas-ejemplo.csv        every sale line with who sold it, the branch and the product category
//   data/devoluciones-ejemplo.csv  every return, with the date of the sale it comes from
//   data/reglas-ejemplo.json       the written rules the sample is calculated with
// Three sale lines have no salesperson on purpose (the page shows them as "sin vendedor", never hides them).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseBuffer, toRecords, toCsv, dayToISO, isoToDay } from "../kit/src/core/index.js";

const SRC = fileURLToPath(new URL("../../common/data/sample/", import.meta.url)), OUT = fileURLToPath(new URL("../data/", import.meta.url));
const load = (f) => toRecords(parseBuffer(readFileSync(SRC + f), f).tables[0]);
const by = (rows, k) => new Map(rows.map((r) => [r[k], r]));
const P = by(load("products.csv"), "product_id"), B = by(load("branches.csv"), "branch_id"), V = by(load("salespeople.csv"), "salesperson_id");
const dmy = (iso) => { const d = dayToISO(isoToDay(iso)); return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`; };
const cols = (rows) => Object.keys(rows[0]).map((k) => ({ key: k, label: k }));

const salesRaw = load("sales.csv");
const NO_SELLER = new Set(["O000100|1", "O000700|1", "O002000|1"]);
const sales = salesRaw.map((r) => ({ Folio: r.order_id, Fecha: dmy(r.date), Sucursal: B.get(r.branch_id).branch_name, Vendedor: NO_SELLER.has(`${r.order_id}|${r.line_no}`) ? "" : V.get(r.salesperson_id).salesperson_name, Categoría: P.get(r.product_id).category, Producto: P.get(r.product_id).product_name, Cantidad: Number(r.quantity), Importe: Number(r.total) }));
const saleOf = new Map(salesRaw.map((r) => [`${r.order_id}|${r.line_no}`, r]));
const returns = load("returns.csv").map((r) => ({ Fecha: dmy(r.date), "Fecha de la venta": dmy(saleOf.get(`${r.order_id}|${r.line_no}`).date), Folio: r.order_id, Sucursal: B.get(r.branch_id).branch_name, Vendedor: V.get(r.salesperson_id).salesperson_name, Categoría: P.get(r.product_id).category, Importe: Number(r.amount), Motivo: r.reason }));
const rules = {
  version: 1, nombre: "Reglas de ejemplo (datos inventados)",
  devoluciones: { mes: "devolucion", piso: true },
  categorias: { Abarrotes: 0.015, Bebidas: 0.02, Limpieza: 0.025, Papelería: 0.03, Ferretería: 0.04 },
  escalones: [{ desde: 80000, extra: 0.005 }, { desde: 140000, extra: 0.01 }],
  bonos: [{ desde: 100000, monto: 600 }, { desde: 180000, monto: 1800 }],
};
mkdirSync(OUT, { recursive: true });
writeFileSync(OUT + "ventas-ejemplo.csv", toCsv(cols(sales), sales));
writeFileSync(OUT + "devoluciones-ejemplo.csv", toCsv(cols(returns), returns));
writeFileSync(OUT + "reglas-ejemplo.json", JSON.stringify(rules, null, 2) + "\n");
console.log(`ventas ${sales.length}, devoluciones ${returns.length}, ${NO_SELLER.size} sin vendedor`);
