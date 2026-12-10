// Comisiones claras: drop sales and returns, write (or load) the rules, get a statement per salesperson with every number explained. All in the browser.
import { clear, Loading, parseFile, download } from "../kit/src/ui/index.js";
import { parseBuffer, toRecords, IntakeError } from "../kit/src/core/index.js";
import { autoMap, mappingIsValid, sniff, prepareSales, prepareReturns, parseRules, emptyRules, KIND_LABEL } from "../src/index.js";
import { renderIntake, renderMapping } from "./view.js";
import { renderReview } from "./review.js";

const BRAND = "Cuadra"; // commercial brand (site and demos only), one line to change
const VENDOR = "kit/vendor/";
const app = document.getElementById("app");
const PREP = { sales: prepareSales, returns: prepareReturns };
const state = { sales: null, returns: null, rules: null, rulesName: "", queue: [], pending: null, notes: [], flash: null, source: "", month: null, review: null };
const query = (k) => new URLSearchParams(location.search).get(k);
const plural = (n, one, many) => (n === 1 ? one : many);

const loaded = () => ({ sales: state.sales?.name || null, returns: state.returns?.name || null, rules: state.rulesName || null });
function showIntake(message) {
  state.review = null; state.pending = null;
  renderIntake(app, { brand: BRAND, message: message || state.flash, loaded: loaded(), onFiles: loadMany, onPick: (kind) => inputs[kind].click(), onSample: loadSample, onGo: showReview });
  state.flash = null;
}

async function loadMany(files, forced) {
  clear(app); app.append(Loading(files.length > 1 ? "Leyendo tus archivos…" : "Leyendo tu archivo…"));
  state.queue = []; state.notes = [];
  for (const file of files) {
    try {
      if (/\.json$/i.test(file.name) || forced === "rules") { state.rules = parseRules(await file.text()); state.rulesName = file.name; continue; }
      const parsed = await parseFile(file, { vendorBase: VENDOR });
      let best = null;
      for (const t of parsed.tables) { const kind = sniff(t.headers, file.name); if (kind && (!forced || kind === forced)) { best = { kind, table: t }; break; } }
      if (!best && forced) best = { kind: forced, table: [...parsed.tables].sort((a, b) => autoMap(forced, a.headers).missingRequired.length - autoMap(forced, b.headers).missingRequired.length)[0] };
      if (!best) { state.notes.push(`${file.name}: no se reconoció si es de ventas o de devoluciones. Elígelo con el botón de cada recuadro.`); continue; }
      state.queue.push({ ...best, name: file.name, mapping: autoMap(best.kind, best.table.headers).mapping });
    } catch (err) { state.notes.push(`${file.name}: ${err instanceof IntakeError || /reglas|archivo/i.test(String(err.message)) ? err.message : "no pudimos leerlo."}`); }
  }
  next();
}
function next() {
  while (state.queue.length) {
    const item = state.queue.shift();
    if (mappingIsValid(item.kind, item.mapping) && !query("mapping")) { accept(item); continue; }
    state.pending = item; showMapping(); return;
  }
  if (state.notes.length) state.flash = { kind: "error", text: state.notes.join(" ") };
  showIntake();
}
function accept({ kind, name, table, mapping }) {
  const { rows, dropped } = PREP[kind](toRecords(table), mapping); state.pending = null;
  if (!rows.length) { state.notes.push(`${name}: no encontramos filas válidas de ${KIND_LABEL[kind]}. Revisa las columnas.`); return; }
  state[kind] = { rows, dropped, name };
  if (dropped) state.notes.push(`${dropped} ${plural(dropped, "fila se omitió", "filas se omitieron")} de ${name} por estar incompletas.`);
}
function showMapping() {
  const { kind, name, table, mapping } = state.pending;
  renderMapping(app, { brand: BRAND, kind, name, headers: table.headers, mapping, previewRows: table.rows.slice(0, 4), onConfirm: (m) => { accept({ ...state.pending, mapping: m }); next(); }, onCancel: () => { state.pending = null; next(); } });
}
async function loadSample() {
  clear(app); app.append(Loading("Cargando datos de ejemplo…"));
  try {
    const get = async (f) => parseBuffer(new Uint8Array(await (await fetch(`data/${f}`)).arrayBuffer()), f).tables[0];
    const s = await get("ventas-ejemplo.csv"), r = await get("devoluciones-ejemplo.csv");
    state.sales = { ...prepareSales(toRecords(s), autoMap("sales", s.headers).mapping), name: "ventas-ejemplo.csv" };
    state.returns = { ...prepareReturns(toRecords(r), autoMap("returns", r.headers).mapping), name: "devoluciones-ejemplo.csv" };
    state.rules = parseRules(await (await fetch("data/reglas-ejemplo.json")).text()); state.rulesName = "reglas-ejemplo.json";
    state.source = "datos de ejemplo"; state.month = "2026-10"; state.flash = null; showReview();
  } catch { showIntake({ kind: "error", text: "No se pudieron cargar los datos de ejemplo." }); }
}

const inputs = {};
for (const kind of ["sales", "returns", "rules"]) {
  const el = Object.assign(document.createElement("input"), { type: "file", accept: kind === "rules" ? ".json" : ".xlsx,.xls,.csv,.txt", hidden: true });
  el.addEventListener("change", () => { const f = el.files[0]; el.value = ""; if (f) loadMany([f], kind); }); document.body.append(el); inputs[kind] = el;
}

function showReview() {
  if (!state.sales) return;
  clear(app);
  const cats = [...new Set([...state.sales.rows, ...(state.returns?.rows || [])].map((r) => r.category))];
  const rules = state.rules ? JSON.parse(JSON.stringify(state.rules)) : emptyRules(cats);
  for (const c of cats) if (!(c in rules.categorias)) rules.categorias[c] = null;   // a category the rules never mention is a missing rule, not a free one
  state.review = renderReview(app, { sales: state.sales.rows, returns: state.returns?.rows || [], rules, month: state.month, tab: query("tab"), who: query("who"), brand: BRAND, source: state.source,
    handlers: { vendorBase: VENDOR, onChangeFiles: () => { state.sales = state.returns = state.rules = null; state.rulesName = ""; state.source = ""; state.month = null; showIntake(); },
      onSaveRules: (r) => download("reglas-comisiones.json", JSON.stringify({ version: 1, nombre: r.nombre, devoluciones: r.devoluciones, categorias: r.categorias, escalones: r.escalones, bonos: r.bonos }, null, 2) + "\n", "application/json"),
      onLoadRules: () => inputs.rules.click() } });
  state.review.ui.month && (state.month = state.review.ui.month);
  if (query("tab") === null && state.review.res === null) { state.review.ui.tab = "reglas"; state.review.update(); }
}
window.__app = { state, loadFiles: loadMany, showReview, showIntake };
showIntake();
if (query("sample") !== null) loadSample();
