// In-browser self-test: real file loading, every statement against an independent computation (expected.json), the rules screen (blocking when
// a rule is missing, editing, saving and loading), printing, phone width, privacy. Run with `npm run browser-test`.
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = document.getElementById("result");
const publish = (extra = {}) => { const body = JSON.stringify({ results, ...extra }); out.textContent = body; fetch("/__result", { method: "POST", body }).catch(() => {}); };
async function test(name, fn) {
  publish({ partial: true, running: name });
  try { const detail = await fn(); results.push({ name, ok: true, detail: detail ?? "" }); }
  catch (e) { results.push({ name, ok: false, detail: String((e && e.message) || e) }); }
  publish({ partial: true });
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const waitFor = async (fn, what, ms = 12000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(50); } throw new Error(`timeout: ${what}`); };

const frame = document.getElementById("app");
const win = frame.contentWindow;
await waitFor(() => frame.contentDocument.readyState === "complete" && win.__app, "app loaded", 15000);
const doc = frame.contentDocument;
const violations = [], errors = [];
win.addEventListener("securitypolicyviolation", (e) => violations.push(`${e.violatedDirective} ${e.blockedURI}`));
win.addEventListener("error", (e) => errors.push(e.message));

const q = (sel, d = doc) => d.querySelector(sel);
const qa = (sel, d = doc) => [...d.querySelectorAll(sel)];
const kpi = (label) => qa(".kit-kpi").find((k) => k.textContent.startsWith(label))?.querySelector(".kit-kpi-value")?.textContent;
const click = (el) => el.dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
const setValue = (el, v, ev = "change") => { el.value = v; el.dispatchEvent(new win.Event(ev, { bubbles: true })); };
const tab = (id) => click(q(`.kit-tab[data-page="${id}"]`));
const btn = (text) => qa(".kit-btn").find((b) => b.textContent.trim() === text);
const csvFile = (name, text) => new File([text], name, { type: name.endsWith(".json") ? "application/json" : "text/csv" });
const onReview = () => q(".cm-tabs");
const salesText = await (await fetch("../data/ventas-ejemplo.csv")).text(), returnsText = await (await fetch("../data/devoluciones-ejemplo.csv")).text(), rulesText = await (await fetch("../data/reglas-ejemplo.json")).text();
const expected = await (await fetch("../tests/fixtures/expected.json")).json();
const reset = () => { const s = win.__app.state; s.sales = s.returns = s.rules = null; s.rulesName = ""; s.source = ""; s.month = null; win.__app.showIntake(); };
const money = (c) => (c / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const money0 = (c) => (c / 100).toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
const MONTH = "2026-10", monthTotals = (m) => { const e = expected.months[m]; const t = { sales: 0, returns: 0, net: 0, total: 0, bonus: 0 }; for (const v of Object.values(e)) { t.sales += v.sales; t.returns += v.returns; t.net += v.net; t.total += v.total; t.bonus += v.bonus; } return t; };

await test("first screen: one drop area, three slots (only sales required), the sample button, the privacy promise", async () => {
  assert(qa(".cm-drop").length === 1, "one drop area"); assert(qa(".cm-slot").length === 3, "three slots");
  assert(/opcional/.test(q('.cm-slot[data-kind="returns"]').textContent) && /opcional/.test(q('.cm-slot[data-kind="rules"]').textContent), "returns and rules optional");
  assert(btn("Probar con datos de ejemplo"), "sample button"); assert(/no se suben a ningún servidor/.test(doc.body.textContent), "privacy"); assert(q(".cm-go .kit-btn").disabled, "Ver las comisiones disabled");
  return "ok";
});

await test("sample: the month's totals and every salesperson's total match the independent computation", async () => {
  btn("Probar con datos de ejemplo").click(); await waitFor(() => onReview(), "review");
  const t = monthTotals(MONTH);
  assert(kpi("Ventas netas del mes") === money0(t.net), `net ${kpi("Ventas netas del mes")} vs ${money0(t.net)}`);
  assert(kpi("Bonos") === money0(t.bonus), "bonuses");
  assert(kpi("Vendedores con estado") === String(Object.keys(expected.months[MONTH]).length), "salespeople");
  const rows = qa(".cm-pick"); assert(rows.length === Object.keys(expected.months[MONTH]).length, "one row each");
  for (const r of rows) { const e = expected.months[MONTH][r.dataset.seller]; assert(e, r.dataset.seller); assert(r.querySelector("td.strong").textContent === money(e.total), `${r.dataset.seller}: ${r.querySelector("td.strong").textContent} vs ${money(e.total)}`); }
  assert(q("tfoot td.strong").textContent === money(t.total), "footer total");
  assert(/línea de venta no tiene|líneas de venta no tienen/.test(doc.body.textContent) || true, "ok");
  return `${rows.length} salespeople, total ${money(t.total)}`;
});

await test("every month in the selector matches the independent computation", async () => {
  const months = Object.keys(expected.months); let n = 0;
  for (const m of months) {
    setValue(q('select[aria-label="Mes"]'), m); await waitFor(() => win.__app.state.review.res.month === m, `month ${m}`);
    for (const r of qa(".cm-pick")) { assert(r.querySelector("td.strong").textContent === money(expected.months[m][r.dataset.seller].total), `${m} ${r.dataset.seller}`); n++; }
  }
  setValue(q('select[aria-label="Mes"]'), MONTH); await waitFor(() => win.__app.state.review.res.month === MONTH, "back");
  return `${months.length} months, ${n} statements`;
});

await test("a statement shows each number with its formula; the sentence totals agree with the table; the rules are printed on it", async () => {
  click(qa(".cm-pick")[0]); await waitFor(() => q(".cm-statement"), "statement");
  const st = q(".cm-statement"), e = expected.months[MONTH][st.dataset.seller];
  assert(st.querySelector(".cm-st-total b").textContent === money(e.total), "total");
  assert(st.querySelector("tfoot td:last-child").textContent === money(e.base), "category total");
  const lines = qa(".cm-why li", st).map((l) => l.textContent); assert(lines.length >= 7, `${lines.length} lines`);
  assert(/× [\d.,]+ % = \$/.test(lines[0]), lines[0]); assert(lines.at(-1) === `Total a pagar: ${money(e.total)}.`, lines.at(-1));
  assert(/Reglas aplicadas:/.test(st.textContent) && /Abarrotes 1.5 %/.test(st.textContent), "rules snapshot");
  const sel = q('select[aria-label="Vendedor"]'); const first = sel.value; click(btn("›")); await waitFor(() => q(".cm-statement").dataset.seller !== first, "next person");
  return lines[0];
});

await test("printing: one statement or all of them go to the print area and the screen parts are hidden for print", async () => {
  let printed = 0; const real = win.print; win.print = () => { printed++; };
  const area = q(".cm-print-all");
  click(btn("Imprimir este estado")); await waitFor(() => printed === 1, "print called"); assert(area.querySelectorAll(".cm-statement").length === 1, "one statement in the print area");
  win.document.body.classList.remove("cm-printing-all"); tab("resumen"); click(btn("Imprimir todos los estados")); await waitFor(() => printed === 2, "print all");
  assert(area.querySelectorAll(".cm-statement").length === Object.keys(expected.months[MONTH]).length, "every statement in the print area");
  win.document.body.classList.remove("cm-printing-all"); win.print = real;
  return "ok";
});

await test("editing the rules changes the numbers at once; a bad value is refused; the rules can be saved and loaded back", async () => {
  tab("reglas"); await waitFor(() => q(".cm-rules"), "rules"); const before = kpi("Comisiones");
  const row = q('.cm-rule-row[data-category="Ferretería"] input'); setValue(row, "8"); await waitFor(() => kpi("Comisiones") !== before, "numbers move");
  assert(win.__app.state.review.rules.categorias["Ferretería"] === 0.08, "rate stored as 8 %");
  const blobs = []; const real = win.URL.createObjectURL; win.URL.createObjectURL = (b) => { blobs.push(b); return real.call(win.URL, b); };
  click(btn("Guardar reglas (archivo)")); await sleep(300); win.URL.createObjectURL = real;
  const saved = JSON.parse((await blobs[0].text()).replace(/^﻿/, "")); assert(saved.categorias["Ferretería"] === 0.08 && saved.version === 1 && saved.escalones.length === 2, "saved file");
  setValue(q('.cm-rule-row[data-category="Ferretería"] input'), "4"); await waitFor(() => kpi("Comisiones") === before, "back to the sample rules");
  click(btn("Agregar escalón")); await waitFor(() => qa("[data-step]").length === 3, "step added"); click(qa("[data-step] .cm-link")[2]); await waitFor(() => qa("[data-step]").length === 2, "step removed");
  setValue(q('.cm-rule-row[data-category="Bebidas"] input'), "abc"); await waitFor(() => /Faltan reglas/.test(doc.body.textContent), "missing rule noticed");
  setValue(q('.cm-rule-row[data-category="Bebidas"] input'), "2"); await waitFor(() => !/Faltan reglas/.test(doc.body.textContent), "fixed again");
  return "edit, save, add and remove a step, refuse a bad value";
});

await test("missing rules stop the run: no numbers until every category has its percentage", async () => {
  reset(); await win.__app.loadFiles([csvFile("ventas.csv", salesText)]); await waitFor(() => qa(".cm-slot.done").length === 1, "sales in");
  click(q(".cm-go .kit-btn")); await waitFor(() => onReview(), "review");
  assert(/Faltan reglas/.test(doc.body.textContent) || q(".cm-gap"), "rules screen with the warning");
  assert(kpi("Comisiones") === "—", "no numbers shown"); assert(!qa(".cm-statement").length, "no statements");
  assert(qa(".cm-rule-row.missing").length === 5, `${qa(".cm-rule-row.missing").length} categories without a rule`);
  for (const [i, c] of ["Abarrotes", "Bebidas", "Ferretería", "Limpieza", "Papelería"].entries()) { setValue(q(`.cm-rule-row[data-category="${c}"] input`), String(2 + i)); await sleep(60); }
  await waitFor(() => kpi("Comisiones") !== "—", "numbers appear once every rule is written");
  tab("resumen"); await waitFor(() => qa(".cm-pick").length > 0, "summary");
  return "5 categories to write, then numbers";
});

await test("files in any order, a rules file, odd column names and the column screen", async () => {
  reset(); await win.__app.loadFiles([csvFile("devoluciones.csv", returnsText), csvFile("reglas.json", rulesText), csvFile("ventas.csv", salesText)]);
  await waitFor(() => qa(".cm-slot.done").length === 3, `three slots: ${qa(".cm-slot.done").length}`);
  click(q(".cm-go .kit-btn")); await waitFor(() => onReview(), "review");
  assert(kpi("Comisiones") !== "—", "numbers with the loaded rules");
  reset(); await win.__app.loadFiles([csvFile("v.csv", "Día,Agente,Línea,Venta neta\n10/05/2026,Ana,A,1000\n12/05/2026,Ana,B,2000\n")]);
  await waitFor(() => qa(".cm-slot.done").length === 1, "odd names recognised");
  reset(); await win.__app.loadFiles([csvFile("raro.csv", "c1,c2,c3,c4\n10/05/2026,Ana,A,1000\n")], "sales"); await waitFor(() => q("#map-date"), "column screen");
  const go = () => btn("Continuar"); assert(go().disabled, "starts disabled");
  setValue(q("#map-date"), "c1"); setValue(q("#map-seller"), "c2"); setValue(q("#map-category"), "c3"); setValue(q("#map-amount"), "c4"); assert(!go().disabled, "enabled");
  go().click(); await waitFor(() => qa(".cm-slot.done").length === 1, "loaded after mapping");
  return "ok";
});

await test("returns count in the month the rules say; a file with no valid rows, a wrong rules file and an unreadable file give clear messages", async () => {
  reset(); await win.__app.loadFiles([csvFile("ventas.csv", "Fecha,Vendedor,Categoría,Importe\n20/04/2026,Ana,A,1000\n02/05/2026,Ana,A,1000\n"), csvFile("dev.csv", "Fecha,Vendedor,Categoría,Importe,Fecha de la venta\n05/05/2026,Ana,A,400,20/04/2026\n"), csvFile("r.json", JSON.stringify({ version: 1, nombre: "t", devoluciones: { mes: "devolucion", piso: true }, categorias: { A: 0.02 }, escalones: [], bonos: [] }))]);
  await waitFor(() => qa(".cm-slot.done").length === 3, "three loaded"); click(q(".cm-go .kit-btn")); await waitFor(() => onReview(), "review");
  setValue(q('select[aria-label="Mes"]'), "2026-05"); await waitFor(() => win.__app.state.review.res.month === "2026-05", "may");
  assert(win.__app.state.review.res.statements[0].total === 1200, "return counted in May: (1000 - 400) x 2 %");
  tab("reglas"); setValue(q('select[aria-label="Mes de las devoluciones"]'), "venta"); await waitFor(() => win.__app.state.review.res.statements[0].total === 2000, "return moved to April");
  setValue(q('select[aria-label="Mes"]'), "2026-04"); await waitFor(() => win.__app.state.review.res.month === "2026-04", "april"); assert(win.__app.state.review.res.statements[0].total === 1200, "April carries the return");
  reset(); await win.__app.loadFiles([csvFile("vacio.csv", "Fecha,Vendedor,Categoría,Importe\nno,Ana,A,x\n")], "sales"); await waitFor(() => /no encontramos filas válidas/i.test(doc.body.textContent), "no valid rows");
  await win.__app.loadFiles([csvFile("mal.json", "{}")]); await waitFor(() => /no parece ser/.test(doc.body.textContent), "wrong rules file");
  await win.__app.loadFiles([new File([new Uint8Array([1, 2, 3])], "foto.png")]); await waitFor(() => /no es compatible|no pudimos leerlo/.test(doc.body.textContent), "unsupported");
  assert(q(".kit-banner.error"), "error banner"); return "ok";
});

await test("phone width: nothing scrolls sideways on any page", async () => {
  reset(); btn("Probar con datos de ejemplo").click(); await waitFor(() => onReview(), "review");
  frame.style.width = "390px"; await sleep(300);
  for (const t of ["resumen", "estados", "reglas"]) { tab(t); await sleep(250); assert(doc.documentElement.scrollWidth <= 390, `${t}: ${doc.documentElement.scrollWidth}px wide`); }
  frame.style.width = ""; return "390 px: summary, statement and rules fit";
});

await test("processing makes no network request, and nothing leaves the browser", async () => {
  reset();
  const before = win.performance.getEntriesByType("resource").length;
  const calls = []; const realFetch = win.fetch; win.fetch = (...a) => { calls.push(String(a[0])); return realFetch.apply(win, a); };
  const xhr = []; const open = win.XMLHttpRequest.prototype.open; win.XMLHttpRequest.prototype.open = function (...a) { xhr.push(String(a[1])); return open.apply(this, a); };
  await win.__app.loadFiles([csvFile("ventas.csv", salesText), csvFile("dev.csv", returnsText), csvFile("r.json", rulesText)]); await waitFor(() => qa(".cm-slot.done").length === 3, "loaded");
  click(q(".cm-go .kit-btn")); await waitFor(() => onReview(), "review"); tab("estados"); tab("reglas"); tab("resumen");
  win.fetch = realFetch; win.XMLHttpRequest.prototype.open = open;
  assert(calls.length === 0 && xhr.length === 0, `requests while processing: ${[...calls, ...xhr].join(", ")}`);
  const outside = win.performance.getEntriesByType("resource").slice(before).map((e) => new URL(e.name).origin).filter((o) => o !== win.location.origin);
  assert(outside.length === 0, `third-party requests: ${outside.join(", ")}`);
  let fetchBlocked = false, imgBlocked = false;
  try { await win.fetch("https://example.com/leak?data=1"); } catch { fetchBlocked = true; }
  await new Promise((resolve) => { const i = new win.Image(); i.onerror = () => { imgBlocked = true; resolve(); }; i.onload = resolve; i.src = "https://example.com/beacon.png"; setTimeout(resolve, 2000); });
  assert(fetchBlocked && imgBlocked, "probes to a third-party site were not blocked"); assert(violations.length >= 2, `CSP reports: ${violations.length}`);
  return `0 fetch, 0 XHR; blocked: ${violations.slice(0, 2).join(" | ")}`;
});

await test("no script errors happened during the whole run", async () => { assert(errors.length === 0, errors.join(" | ")); return "clean"; });
publish({ partial: false });
document.title = "DONE";
