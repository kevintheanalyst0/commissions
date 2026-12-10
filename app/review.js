// The results: Resumen (the owner's view), Estados (one statement per salesperson, line by line) and Reglas (the written rules, editable).
import { h, clear, download, loadScript } from "../kit/src/ui/dom.js";
import { Button, KpiTile } from "../kit/src/ui/components.js";
import { toCsv, toXlsx } from "../kit/src/core/exporters.js";
import { compute, explain, monthsOf, missingRules, ruleProblems, unplaceable } from "../src/index.js";

const mx = (c) => (c / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const mx0 = (c) => (c / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const monthName = (m) => `${MONTHS[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}`;
const pctText = (r) => (r === null || r === undefined ? "" : String(Math.round(r * 10000) / 100));
const parsePct = (s) => { const v = Number(String(s).replace(",", ".").replace("%", "").trim()); return String(s).trim() === "" || !Number.isFinite(v) ? null : v / 100; };
const plural = (n, one, many) => (n === 1 ? one : many);
const SUMMARY_COLS = [{ key: "seller", label: "Vendedor" }, { key: "branch", label: "Sucursal" }, { key: "sales", label: "Ventas" }, { key: "returns", label: "Devoluciones" }, { key: "net", label: "Ventas netas" }, { key: "base", label: "Comisión por categoría" }, { key: "tiers", label: "Escalones" }, { key: "bonus", label: "Bono" }, { key: "total", label: "Total a pagar" }];

/** data: {sales, returns, rules, month, brand, source}. handlers: onChangeFiles, onSaveRules, onLoadRules, vendorBase. */
export function renderReview(root, { sales, returns = [], rules, month, tab = null, who = null, brand = "", source = "", handlers = {} }) {
  const months = monthsOf(sales, returns), ui = { tab: ["resumen", "estados", "reglas"].includes(tab) ? tab : "resumen", month: months.includes(month) ? month : months[months.length - 1], who };
  const categories = [...new Set([...sales, ...returns].map((r) => r.category))].sort((a, b) => a.localeCompare(b, "es"));
  let res = null, gaps = [];

  const monthSel = h("select", { class: "cm-select", "aria-label": "Mes", onchange: (e) => { ui.month = e.target.value; update(); } }, months.map((m) => h("option", { value: m, selected: m === ui.month }, monthName(m))));
  const header = h("header", { class: "kit-header" }, h("div", { class: "kit-header-inner" },
    brand && h("span", { class: "kit-brand" }, brand), h("span", { class: "kit-title" }, `Comisiones claras${source ? " · " + source : ""}`), h("span", { class: "kit-spacer" }),
    h("label", { class: "cm-month" }, h("span", {}, "Mes"), monthSel), handlers.onChangeFiles && Button({ label: "Cambiar archivos", small: true, kind: "cm-hide-sm", onClick: handlers.onChangeFiles })));
  const kpis = h("div", { class: "kit-grid" });
  const tiles = ["Ventas netas del mes", "Comisiones", "Bonos", "Vendedores con estado"].map((label) => KpiTile({ label, className: "span-3" }));
  tiles.forEach((t) => kpis.append(t.el));
  const notes = h("div", { class: "cm-notes" }), tabs = h("div", { class: "kit-tabs cm-tabs", role: "tablist" }), body = h("div", { class: "cm-body" });
  const printArea = h("div", { class: "cm-print-all" });

  // ---------- one statement
  function statement(st) {
    const rows = st.lines.map((l) => h("tr", {}, h("td", { class: "name" }, l.category), h("td", { class: "num" }, mx(l.sales)), h("td", { class: `num${l.returns ? " tone-bad" : ""}` }, l.returns ? `− ${mx(l.returns)}` : "—"), h("td", { class: "num" }, mx(l.net)), h("td", { class: "num" }, `${(l.rateBp / 100).toLocaleString("es-MX")} %`), h("td", { class: "num strong" }, mx(l.commission))));
    const snap = `${Object.entries(rules.categorias).map(([c, v]) => `${c} ${pctText(v)} %`).join(", ")}${rules.escalones.length ? `; escalones: ${rules.escalones.map((e) => `desde ${mx(Math.round(e.desde * 100))} +${pctText(e.extra)} %`).join(", ")}` : ""}${rules.bonos.length ? `; bonos: ${rules.bonos.map((b) => `desde ${mx(Math.round(b.desde * 100))} ${mx(Math.round(b.monto * 100))}`).join(", ")}` : ""}; devoluciones en el mes ${rules.devoluciones.mes === "venta" ? "de la venta" : "de la devolución"}${rules.devoluciones.piso ? "; el total no baja de cero" : ""}.`;
    return h("section", { class: "kit-card cm-statement", "data-seller": st.seller },
      h("div", { class: "cm-st-head" }, h("div", {}, h("h3", {}, st.seller), h("div", { class: "cm-st-sub" }, `${st.branch ? st.branch + " · " : ""}${monthName(res.month)}`)), h("div", { class: "cm-st-total" }, h("span", {}, "Total a pagar"), h("b", {}, mx(st.total)))),
      h("div", { class: "kit-table-wrap" }, h("table", { class: "cm-table" }, h("thead", {}, h("tr", {}, h("th", {}, "Categoría"), h("th", { class: "num" }, "Ventas"), h("th", { class: "num" }, "Devol."), h("th", { class: "num" }, "Netas"), h("th", { class: "num" }, "%"), h("th", { class: "num" }, "Comisión"))), h("tbody", {}, rows),
        h("tfoot", {}, h("tr", {}, h("td", {}, "Suma"), h("td", { class: "num" }, mx(st.sales)), h("td", { class: "num" }, st.returns ? `− ${mx(st.returns)}` : "—"), h("td", { class: "num" }, mx(st.netTotal)), h("td", {}), h("td", { class: "num strong" }, mx(st.base)))))),
      h("ol", { class: "cm-why" }, explain(st).map((l) => h("li", {}, l))),
      h("p", { class: "cm-snap" }, h("b", {}, "Reglas aplicadas: "), rules.nombre ? `${rules.nombre}. ` : "", snap));
  }

  // ---------- Resumen
  function drawResumen() {
    const t = res.totals, rows = res.statements.map((s) => h("tr", { class: "cm-pick", "data-seller": s.seller, onclick: () => { ui.who = s.seller; ui.tab = "estados"; draw(); } },
      h("td", { class: "name" }, s.seller), h("td", { class: "cm-hide-sm" }, s.branch || "—"), h("td", { class: "num cm-hide-sm" }, mx(s.netTotal)), h("td", { class: "num cm-hide-sm" }, mx(s.base + s.tierTotal)), h("td", { class: "num cm-hide-sm" }, s.bonus ? mx(s.bonus.amount) : "—"), h("td", { class: "num strong" }, mx(s.total))));
    const exportRows = () => res.statements.map((s) => ({ seller: s.seller, branch: s.branch, sales: s.sales / 100, returns: s.returns / 100, net: s.netTotal / 100, base: s.base / 100, tiers: s.tierTotal / 100, bonus: s.bonus ? s.bonus.amount / 100 : 0, total: s.total / 100 }));
    return h("div", { class: "cm-summary" },
      h("div", { class: "kit-card" }, h("div", { class: "kit-table-wrap" }, h("table", { class: "cm-table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Vendedor"), h("th", { class: "cm-hide-sm" }, "Sucursal"), h("th", { class: "num cm-hide-sm" }, "Ventas netas"), h("th", { class: "num cm-hide-sm" }, "Comisión + escalones"), h("th", { class: "num cm-hide-sm" }, "Bono"), h("th", { class: "num" }, "Total"))),
        h("tbody", {}, rows.length ? rows : h("tr", {}, h("td", { colspan: "6", class: "cm-none" }, "Nadie vendió en este mes."))),
        h("tfoot", {}, h("tr", {}, h("td", {}, "Total"), h("td", { class: "cm-hide-sm" }), h("td", { class: "num cm-hide-sm" }, mx(t.net)), h("td", { class: "num cm-hide-sm" }, mx(t.base + t.tiers)), h("td", { class: "num cm-hide-sm" }, mx(t.bonus)), h("td", { class: "num strong" }, mx(t.total)))))),
        h("p", { class: "kit-hint" }, "Toca un vendedor para ver su estado, línea por línea.")),
      h("div", { class: "cm-actions" },
        Button({ label: "Descargar Excel", small: true, kind: "primary", onClick: async () => { await loadScript(`${handlers.vendorBase || ""}sheetjs/xlsx.full.min.js`); download(`comisiones-${res.month}.xlsx`, toXlsx({ XLSX: window.XLSX, sheetName: "Comisiones", columns: SUMMARY_COLS, rows: exportRows() }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); } }),
        Button({ label: "Descargar CSV", small: true, onClick: () => download(`comisiones-${res.month}.csv`, toCsv(SUMMARY_COLS, exportRows()), "text/csv;charset=utf-8") }),
        Button({ label: "Imprimir todos los estados", small: true, onClick: printAll })));
  }
  function printAll() { clear(printArea); for (const s of res.statements) printArea.append(statement(s)); document.body.classList.add("cm-printing-all"); const done = () => { document.body.classList.remove("cm-printing-all"); window.removeEventListener("afterprint", done); }; window.addEventListener("afterprint", done); window.print(); }

  // ---------- Estados
  function drawEstados() {
    if (!res.statements.length) return h("div", { class: "kit-empty" }, h("h2", {}, "Nadie vendió en este mes"), h("p", {}, "Elige otro mes arriba."));
    if (!res.statements.some((s) => s.seller === ui.who)) ui.who = res.statements[0].seller;
    const i = res.statements.findIndex((s) => s.seller === ui.who), st = res.statements[i];
    const go = (d) => { ui.who = res.statements[(i + d + res.statements.length) % res.statements.length].seller; draw(); };
    return h("div", { class: "cm-states" },
      h("div", { class: "cm-picker" }, Button({ label: "‹", small: true, title: "Anterior", onClick: () => go(-1) }),
        h("select", { class: "cm-select", "aria-label": "Vendedor", onchange: (e) => { ui.who = e.target.value; draw(); } }, res.statements.map((s) => h("option", { value: s.seller, selected: s.seller === ui.who }, s.seller))),
        Button({ label: "›", small: true, title: "Siguiente", onClick: () => go(1) }), h("span", { class: "kit-hint" }, `${i + 1} de ${res.statements.length}`), h("span", { class: "kit-spacer" }),
        Button({ label: "Imprimir este estado", small: true, onClick: () => { clear(printArea); printArea.append(statement(st)); document.body.classList.add("cm-printing-all"); const done = () => { document.body.classList.remove("cm-printing-all"); window.removeEventListener("afterprint", done); }; window.addEventListener("afterprint", done); window.print(); } })),
      statement(st));
  }

  // ---------- Reglas
  const changed = () => update();
  function drawReglas() {
    const wrap = h("div", { class: "cm-rules" });
    const inputCell = (value, onChange, opts = {}) => { const el = h("input", { class: `kit-input cm-num ${opts.bad ? "bad" : ""}`, inputmode: "decimal", value, placeholder: opts.placeholder || "", "aria-label": opts.label }); el.addEventListener("change", () => onChange(el.value)); return el; };
    const catRows = categories.map((c) => h("div", { class: `cm-rule-row ${missingRules(rules, [c]).length ? "missing" : ""}`, "data-category": c }, h("label", {}, c), h("div", { class: "cm-with" }, inputCell(pctText(rules.categorias[c]), (v) => { rules.categorias[c] = parsePct(v); changed(); }, { label: `Porcentaje de ${c}`, placeholder: "—", bad: missingRules(rules, [c]).length }), h("span", {}, "% de comisión"))));
    const stepRows = rules.escalones.map((e, i) => h("div", { class: "cm-rule-row", "data-step": String(i) }, h("label", {}, "Desde"), h("div", { class: "cm-with" }, h("span", {}, "$"), inputCell(String(e.desde), (v) => { const n = Number(String(v).replace(/[$,\s]/g, "")); if (Number.isFinite(n)) e.desde = n; rules.escalones.sort((a, b) => a.desde - b.desde); changed(); }, { label: "Escalón desde" }), h("span", {}, "de ventas netas, +"), inputCell(pctText(e.extra), (v) => { e.extra = parsePct(v) ?? 0; changed(); }, { label: "Porcentaje extra" }), h("span", {}, "%"), h("button", { type: "button", class: "cm-link", onclick: () => { rules.escalones.splice(i, 1); changed(); } }, "Quitar"))));
    const bonusRows = rules.bonos.map((b, i) => h("div", { class: "cm-rule-row", "data-bonus": String(i) }, h("label", {}, "Al llegar a"), h("div", { class: "cm-with" }, h("span", {}, "$"), inputCell(String(b.desde), (v) => { const n = Number(String(v).replace(/[$,\s]/g, "")); if (Number.isFinite(n)) b.desde = n; rules.bonos.sort((a, b2) => a.desde - b2.desde); changed(); }, { label: "Bono al llegar a" }), h("span", {}, "de ventas netas, bono de $"), inputCell(String(b.monto), (v) => { const n = Number(String(v).replace(/[$,\s]/g, "")); if (Number.isFinite(n)) b.monto = n; changed(); }, { label: "Monto del bono" }), h("button", { type: "button", class: "cm-link", onclick: () => { rules.bonos.splice(i, 1); changed(); } }, "Quitar"))));
    const probs = ruleProblems(rules);
    wrap.append(...[
      gaps.length ? h("div", { class: "kit-banner warn cm-gap" }, `Faltan reglas: ${gaps.join(", ")}. Mientras falten, no se calcula nada: escribe el porcentaje de cada una.`) : null,
      probs.length ? h("div", { class: "kit-banner error" }, probs.join(" ")) : null,
      h("div", { class: "kit-card" }, h("h3", {}, "Porcentaje por categoría"), h("p", { class: "kit-hint" }, "Se aplica a las ventas netas de cada categoría (ventas menos devoluciones)."), catRows),
      h("div", { class: "kit-card" }, h("h3", {}, "Escalones"), h("p", { class: "kit-hint" }, "Un porcentaje extra sobre la parte de las ventas netas del mes que cae dentro de cada escalón. Cada escalón llega hasta donde empieza el siguiente."), stepRows.length ? stepRows : h("p", { class: "kit-hint" }, "Sin escalones."), Button({ label: "Agregar escalón", small: true, onClick: () => { const last = rules.escalones.at(-1); rules.escalones.push({ desde: last ? last.desde + 50000 : 100000, extra: 0.005 }); changed(); } })),
      h("div", { class: "kit-card" }, h("h3", {}, "Bonos"), h("p", { class: "kit-hint" }, "Se paga solo el bono más alto que alcance en el mes, según las ventas netas."), bonusRows.length ? bonusRows : h("p", { class: "kit-hint" }, "Sin bonos."), Button({ label: "Agregar bono", small: true, onClick: () => { const last = rules.bonos.at(-1); rules.bonos.push({ desde: last ? last.desde + 50000 : 100000, monto: 500 }); changed(); } })),
      h("div", { class: "kit-card" }, h("h3", {}, "Devoluciones"),
        h("label", { class: "cm-field" }, h("span", {}, "Una devolución se descuenta en el mes…"), h("select", { class: "cm-select", "aria-label": "Mes de las devoluciones", onchange: (e) => { rules.devoluciones.mes = e.target.value; changed(); } }, h("option", { value: "devolucion", selected: rules.devoluciones.mes === "devolucion" }, "en que se devolvió"), h("option", { value: "venta", selected: rules.devoluciones.mes === "venta" }, "en que se hizo la venta"))),
        h("label", { class: "cm-check" }, h("input", { type: "checkbox", checked: rules.devoluciones.piso, onchange: (e) => { rules.devoluciones.piso = e.target.checked; changed(); } }), h("span", {}, "El total de un vendedor no baja de cero"))),
      h("div", { class: "cm-actions" }, Button({ label: "Guardar reglas (archivo)", small: true, kind: "primary", onClick: () => handlers.onSaveRules && handlers.onSaveRules(rules) }), Button({ label: "Cargar reglas", small: true, onClick: () => handlers.onLoadRules && handlers.onLoadRules() })),
      h("p", { class: "kit-hint" }, "Las reglas las pone y las firma el cliente. Esta página solo las aplica: si algo no está escrito, no se adivina.")].filter(Boolean));
    return wrap;
  }

  function draw() {
    clear(tabs);
    for (const [id, label] of [["resumen", "Resumen"], ["estados", "Estados"], ["reglas", gaps.length ? `Reglas (${gaps.length} por escribir)` : "Reglas"]]) tabs.append(h("button", { type: "button", role: "tab", class: `kit-tab ${ui.tab === id ? "active" : ""}`, "aria-selected": String(ui.tab === id), "data-page": id, onclick: () => { ui.tab = id; draw(); } }, label));
    clear(body);
    if (gaps.length && ui.tab !== "reglas") body.append(h("div", { class: "kit-empty" }, h("h2", {}, "Faltan reglas por escribir"), h("p", {}, `No se calcula nada hasta que cada categoría tenga su porcentaje: ${gaps.join(", ")}.`), Button({ label: "Escribir las reglas", kind: "primary", onClick: () => { ui.tab = "reglas"; draw(); } })));
    else body.append(ui.tab === "resumen" ? drawResumen() : ui.tab === "estados" ? drawEstados() : drawReglas());
  }
  function update() {
    gaps = missingRules(rules, categories); clear(notes);
    if (gaps.length) { res = null; for (const t of tiles) t.update("—", ""); draw(); return; }
    res = compute({ sales, returns }, rules, ui.month);
    tiles[0].update(mx0(res.totals.net), res.totals.returns ? `${mx0(res.totals.returns)} en devoluciones` : "", "", res.totals.returns ? "bad" : "");
    tiles[1].update(mx0(res.totals.base + res.totals.tiers), "por categoría y escalones");
    tiles[2].update(mx0(res.totals.bonus), `${res.statements.filter((s) => s.bonus).length} ${plural(res.statements.filter((s) => s.bonus).length, "vendedor lo alcanzó", "vendedores lo alcanzaron")}`);
    tiles[3].update(String(res.statements.length), `total del mes: ${mx0(res.totals.total)}`);
    if (res.unassigned.rows) notes.append(h("div", { class: "kit-banner info cm-unassigned" }, `${res.unassigned.rows} ${plural(res.unassigned.rows, "línea de venta no tiene", "líneas de venta no tienen")} vendedor (${mx(res.unassigned.sales)}): no se pagan comisiones por ellas. Corrígelas en tu archivo.`));
    const lost = unplaceable(returns, rules); if (lost.length) notes.append(h("div", { class: "kit-banner warn" }, `${lost.length} ${plural(lost.length, "devolución no tiene", "devoluciones no tienen")} fecha de la venta original, y las reglas piden descontar en el mes de la venta: se descontaron en el mes en que se devolvieron.`));
    draw();
  }
  root.classList.add("kit"); document.body.classList.add("kit"); clear(root);
  root.append(header, h("main", { class: "kit-main cm-main" }, notes, kpis, tabs, body, h("p", { class: "kit-foot" }, "Tus archivos se procesan en tu navegador y no se suben a ningún servidor. La página calcula con las reglas escritas; no paga nada ni las cambia por su cuenta.")), printArea);
  update();
  return { get res() { return res; }, rules, ui, update, setMonth: (m) => { ui.month = m; monthSel.value = m; update(); } };
}
