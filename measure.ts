export type Pt = [number, number];
export type Kind = "line" | "area" | "count";
export type Shapes = Record<string, Pt[][]>;
export type Param = { id: string; label: string; kind: Kind; many?: boolean };
const p = (id: string, label: string, kind: Kind = "line", many = false): Param => ({ id, label, kind, many });
export const PARAMS: Record<string, Param[]> = {
  Cladocera: [p("body_length","Body length"), p("body_width","Body width"), p("lateral_area","Lateral area","area"),
    p("tail_spine_length","Tail spine length"), p("head_height","Head/helmet height"), p("eye_diameter","Eye diameter"), p("clutch_size","Clutch size","count")],
  Copepoda: [p("total_length","Total length"), p("prosome_length","Prosome length"), p("prosome_width","Prosome width"),
    p("urosome_length","Urosome length"), p("egg_number","Egg number","count"), p("egg_diameter","Egg diameter","line",true)],
  Rotifera: [p("body_length","Body/lorica length"), p("body_width","Body/lorica width"), p("spine_length","Spine length","line",true)],
};
// Generic solids of revolution (L = length, W = width). These are approximations, not
// the taxon-specific Ruttner-Kolisko (1977) factors; add those here once chosen.
export const SHAPES: Record<string, (l: number, w: number) => number> = {
  ellipsoid: (l, w) => Math.PI * l * w * w / 6,
  cylinder: (l, w) => Math.PI * l * w * w / 4,
  cone: (l, w) => Math.PI * l * w * w / 12,
};
const length = (s: Pt[]) => s.slice(1).reduce((t, q, i) => t + Math.hypot(q[0]-s[i][0], q[1]-s[i][1]), 0);
const area = (s: Pt[]) => Math.abs(s.reduce((t, q, i) => { const n = s[(i+1)%s.length]; return t + q[0]*n[1] - n[0]*q[1]; }, 0)) / 2;

// Future ML models should return Shapes (image pixel coordinates), so that
// this function, the ROI JSON and the CSV stay unchanged.
export function value(param: Param, shapes: Pt[][] | undefined, scale: number): number | null {
  if (!shapes?.length) return null;
  if (param.kind === "count") return shapes[0].length;
  if (param.kind === "area") return area(shapes[0]) * scale * scale;
  return shapes.reduce((t, s) => t + length(s), 0) / shapes.length * scale;
}
export const header = (q: Param) => q.id + (q.many ? "_mean" : "") + (q.kind === "line" ? "_um" : q.kind === "area" ? "_um2" : "");

const cell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@]/.test(s)) s = "'" + s; // block spreadsheet formulas
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const csv = (rows: unknown[][]) => "\uFEFF" + rows.map(r => r.map(cell).join(",")).join("\r\n");
export function download(name: string, text: string, type = "text/csv;charset=utf-8") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
