// The written rules. Nothing is guessed: a rate that is not written stops the run (see missingRules).
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

export const emptyRules = (categories = []) => ({ version: 1, nombre: "", devoluciones: { mes: "devolucion", piso: true }, categorias: Object.fromEntries(categories.map((c) => [c, null])), escalones: [], bonos: [] });

/** Reads a rules file (text); throws an Error with a message safe to show. */
export function parseRules(source) {
  let r; try { r = typeof source === "string" ? JSON.parse(source.replace(/^﻿/, "")) : source; } catch { throw new Error("El archivo de reglas no se pudo leer. Tiene que ser el que guardaste desde esta página."); }
  if (!r || typeof r !== "object" || r.version !== 1 || typeof r.categorias !== "object") throw new Error("Ese archivo no parece ser un archivo de reglas de esta página.");
  const out = emptyRules();
  out.nombre = String(r.nombre || "");
  out.devoluciones = { mes: r.devoluciones?.mes === "venta" ? "venta" : "devolucion", piso: r.devoluciones?.piso !== false };
  for (const [k, v] of Object.entries(r.categorias)) out.categorias[String(k)] = isNum(v) && v >= 0 && v <= 1 ? v : null;
  out.escalones = (Array.isArray(r.escalones) ? r.escalones : []).filter((e) => isNum(e?.desde) && isNum(e?.extra)).map((e) => ({ desde: e.desde, extra: e.extra })).sort((a, b) => a.desde - b.desde);
  out.bonos = (Array.isArray(r.bonos) ? r.bonos : []).filter((b) => isNum(b?.desde) && isNum(b?.monto)).map((b) => ({ desde: b.desde, monto: b.monto })).sort((a, b) => a.desde - b.desde);
  return out;
}
/** The categories in the data that have no rate written: the run does not start until this list is empty. */
export const missingRules = (rules, categories) => [...new Set(categories)].filter((c) => !isNum(rules.categorias[c])).sort((a, b) => a.localeCompare(b, "es"));
/** Problems in the rules themselves (steps and bonuses that make no sense). */
export function ruleProblems(rules) {
  const out = [];
  for (const [c, v] of Object.entries(rules.categorias)) if (v !== null && !(isNum(v) && v >= 0 && v <= 1)) out.push(`El porcentaje de ${c} no es válido.`);
  const dup = (xs) => new Set(xs.map((x) => x.desde)).size !== xs.length;
  if (dup(rules.escalones)) out.push("Hay dos escalones que empiezan en la misma cifra.");
  if (dup(rules.bonos)) out.push("Hay dos bonos que empiezan en la misma cifra.");
  if (rules.escalones.some((e) => e.desde < 0 || e.extra < 0 || e.extra > 1)) out.push("Hay un escalón con cifras que no son válidas.");
  if (rules.bonos.some((b) => b.desde < 0 || b.monto < 0)) out.push("Hay un bono con cifras que no son válidas.");
  return out;
}
