// Which columns the app understands in a sales file and in a returns file, and how to tell the two apart.
import { matchColumns } from "../kit/src/core/index.js";

export const SALES_FIELDS = [
  { key: "date", label: "Fecha de la venta", required: true, aliases: ["fecha", "date", "dia", "fecha de venta", "fecha de la venta"] },
  { key: "seller", label: "Vendedor", required: true, aliases: ["vendedor", "vendedora", "agente", "ejecutivo", "salesperson", "salesperson_name", "asesor", "promotor"] },
  { key: "category", label: "Categoría", required: true, aliases: ["categoria", "linea", "familia", "departamento", "category", "tipo de producto", "rubro"] },
  { key: "amount", label: "Importe", required: true, aliases: ["importe", "total", "monto", "venta", "subtotal", "amount", "importe neto", "venta neta"] },
  { key: "branch", label: "Sucursal", aliases: ["almacen", "tienda", "branch", "plaza", "sucursal"] },
  { key: "product", label: "Producto", aliases: ["articulo", "descripcion", "nombre", "product", "product_name", "item"] },
];
export const RETURN_FIELDS = [
  { key: "date", label: "Fecha de la devolución", required: true, aliases: ["fecha", "date", "fecha de devolucion", "dia", "fecha de la devolucion"] },
  { key: "seller", label: "Vendedor", required: true, aliases: ["vendedor", "vendedora", "agente", "ejecutivo", "salesperson", "salesperson_name", "asesor", "promotor"] },
  { key: "category", label: "Categoría", required: true, aliases: ["categoria", "linea", "familia", "departamento", "category", "tipo de producto", "rubro"] },
  { key: "amount", label: "Importe devuelto", required: true, aliases: ["importe", "monto", "total", "amount", "importe devuelto", "devolucion", "monto devuelto"] },
  { key: "saleDate", label: "Fecha de la venta original", aliases: ["fecha de la venta", "fecha de venta", "fecha venta", "venta original", "fecha original"] },
  { key: "branch", label: "Sucursal", aliases: ["almacen", "tienda", "branch", "plaza", "sucursal"] },
];
export const KINDS = { sales: SALES_FIELDS, returns: RETURN_FIELDS };
export const KIND_LABEL = { sales: "ventas", returns: "devoluciones" };

export function autoMap(kind, headers) {
  const fields = KINDS[kind], { mapping } = matchColumns(headers, fields);
  return { mapping, missingRequired: fields.filter((f) => f.required && !mapping[f.key]).map((f) => f.label) };
}
export function mappingIsValid(kind, mapping) {
  const used = Object.values(mapping).filter(Boolean);
  return KINDS[kind].filter((f) => f.required).every((f) => mapping[f.key]) && new Set(used).size === used.length;
}
const fold = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Sales or returns? Looks for words that only a returns file has (devolución, motivo, fecha de la venta) in the headers and the file name. */
export function sniff(headers, fileName = "") {
  const s = autoMap("sales", headers).missingRequired.length === 0, r = autoMap("returns", headers).missingRequired.length === 0;
  if (!s && !r) return null;
  const hint = [...headers, fileName].map(fold).some((h) => /devol|motivo|fecha de (la )?venta|reembolso|nota de credito/.test(h));
  if (hint && r) return "returns";
  return s ? "sales" : "returns";
}
