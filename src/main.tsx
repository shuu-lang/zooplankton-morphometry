import { useEffect, useRef, useState, MouseEvent } from "react";
import { createRoot } from "react-dom/client";
// @ts-ignore: no bundled types
import UTIF from "utif";
import species from "./species_reference.json";
import { PARAMS, SHAPES, Pt, Shapes, value, header, csv, download } from "./measure";
import "./style.css";

type Item = { file: File; species: string; qc: string; note: string; shapes: Shapes; size?: [number, number] };
type View = { url: string; w: number; h: number };
const UNKNOWN = "Unidentified / Other";

async function open(file: File): Promise<View> {
  if (/\.tiff?$/i.test(file.name)) {
    const buf = await file.arrayBuffer(), page = UTIF.decode(buf)[0];
    UTIF.decodeImage(buf, page);
    if (!page.width) throw Error("Unsupported TIFF");
    const c = document.createElement("canvas"); c.width = page.width; c.height = page.height;
    c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(UTIF.toRGBA8(page)), c.width, c.height), 0, 0);
    return { url: c.toDataURL(), w: c.width, h: c.height };
  }
  const url = URL.createObjectURL(file), img = new Image();
  img.src = url; await img.decode();
  return { url, w: img.naturalWidth, h: img.naturalHeight };
}

function App() {
  const [group, setGroup] = useState("Cladocera");
  const [chosen, setChosen] = useState<string[]>(PARAMS.Cladocera.map(q => q.id));
  const [shape, setShape] = useState("ellipsoid");
  const [items, setItems] = useState<Item[]>([]);
  const [index, setIndex] = useState(0);
  const [scaleText, setScale] = useState("");
  const [calFile, setCalFile] = useState<File>();
  const [calLine, setCalLine] = useState<Pt[]>([]);
  const [known, setKnown] = useState("");
  const [meta, setMeta] = useState({ microscope: "", objective: "", camera: "", operator: "" });
  const [active, setActive] = useState("body_length");
  const [draft, setDraft] = useState<Pt[]>([]);
  const [view, setView] = useState<View>();
  const [zoom, setZoom] = useState(100);
  const [msg, setMsg] = useState("Upload images to begin.");
  const svg = useRef<SVGSVGElement>(null);
  const item = items[index], scale = Number(scaleText) > 0 ? Number(scaleText) : 0;
  const params = PARAMS[group].filter(q => chosen.includes(q.id));
  const param = params.find(q => q.id === active);
  const file = calFile ?? item?.file;

  useEffect(() => {
    let live = true, url = "";
    setView(undefined); setDraft([]);
    if (file) open(file).then(v => {
      url = v.url;
      if (!live) return URL.revokeObjectURL(url);
      setView(v); setMsg(file.name);
    }).catch(() => live && setMsg(`Could not open ${file.name}. Try PNG, or mark it Excluded.`));
    return () => { live = false; URL.revokeObjectURL(url); };
  }, [file]);
  useEffect(() => { onbeforeunload = items.length ? e => e.preventDefault() : null; }, [items.length]);

  const patch = (change: Partial<Item>) => setItems(all => all.map((it, i) => i === index ? { ...it, ...change } : it));
  const save = (shapes: Pt[][]) => view && patch({ shapes: { ...item.shapes, [active]: shapes }, size: [view.w, view.h], qc: "Needs Review" });

  function click(e: MouseEvent) {
    const m = svg.current!.getScreenCTM()!.inverse(), q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    const pt: Pt = [+q.x.toFixed(2), +q.y.toFixed(2)];
    if (calFile) return setCalLine(l => l.length === 1 ? [l[0], pt] : [pt]);
    if (!param) return setMsg("Select a parameter first.");
    if (param.kind === "count") save([[...(item.shapes[active]?.[0] ?? []), pt]]);
    else setDraft(d => [...d, pt]);
  }
  function finish() {
    if (!param || draft.length < (param.kind === "area" ? 3 : 2)) return setMsg("Add more points first.");
    save(param.many ? [...(item.shapes[active] ?? []), draft] : [draft]); setDraft([]);
  }
  function undo() {
    if (draft.length) return setDraft(draft.slice(0, -1));
    const s = item?.shapes[active] ?? [];
    if (param?.kind === "count") save(s[0]?.length > 1 ? [s[0].slice(0, -1)] : []);
    else save(s.slice(0, -1));
  }
  function calibrate() {
    const px = calLine.length === 2 ? Math.hypot(calLine[1][0]-calLine[0][0], calLine[1][1]-calLine[0][1]) : 0;
    if (!px || !(Number(known) > 0)) return setMsg("Click two points and enter the known distance.");
    setScale((Number(known) / px).toFixed(6)); setCalFile(undefined);
  }
  function add(list: FileList | null) {
    const added = Array.from(list ?? []), room = 100 - items.length;
    setItems([...items, ...added.slice(0, room).map(f => ({ file: f, species: UNKNOWN, qc: "Needs Review", note: "", shapes: {} }))]);
    if (added.length > room) setMsg(`Limit is 100 images; ${added.length - room} not added.`);
  }
  function changeGroup(g: string) {
    if (items.some(i => Object.keys(i.shapes).length) && !confirm("Changing group clears all annotations. Continue?")) return;
    setGroup(g); setChosen(PARAMS[g].map(q => q.id)); setActive(PARAMS[g][0].id); setDraft([]);
    setItems(items.map(i => ({ ...i, species: UNKNOWN, qc: "Needs Review", shapes: {} })));
  }

  const rotifer = group === "Rotifera";
  const volume = (it: Item) => {
    const [l, w] = PARAMS.Rotifera.slice(0, 2).map(q => value(q, it.shapes[q.id], scale));
    return l && w ? SHAPES[shape](l, w) : null;
  };
  function exportData(kind: "data" | "summary" | "roi") {
    if (kind === "roi") return download("rois.json", JSON.stringify({ version: 1, group, calibration_um_per_px: scale || null, calibration_line_px: calLine, biovolume_shape: rotifer ? shape : null, metadata: meta,
      images: items.map(i => ({ image_filename: i.file.name, image_size_px: i.size, species: i.species, qc_status: i.qc, notes: i.note, shapes: i.shapes })) }, null, 2), "application/json");
    if (!scale) return setMsg("Set the calibration (µm/px) before exporting CSV.");
    const cols = [...params.map(q => ({ name: header(q), get: (i: Item) => value(q, i.shapes[q.id], scale) })),
      ...(rotifer ? [{ name: "biovolume_um3", get: volume }] : [])];
    // Mean, SD and n over every measured image that is not Excluded.
    const stats = cols.map(c => {
      const used = items.filter(i => i.qc !== "Excluded" && c.get(i) != null), v = used.map(i => c.get(i)!);
      const n = v.length, mean = v.reduce((a, b) => a + b, 0) / n;
      const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
      return { name: c.name, n, verified: used.filter(i => i.qc === "Verified").length, mean: n ? mean.toFixed(3) : "", sd: n > 1 ? sd.toFixed(3) : "" };
    });
    const foot = (label: string, key: "mean" | "sd" | "n") => [label, "", "", "", "", "", "", ...stats.map(x => x[key])];
    if (kind === "data") return download("measurements.csv", csv([
      ["image_filename","group","species","calibration_um_per_px","qc_status","measurement_mode","notes",...cols.map(c => c.name),"biovolume_shape",...Object.keys(meta)],
      ...items.map(i => [i.file.name, group, i.species, scale, i.qc, "manual", i.note, ...cols.map(c => c.get(i)?.toFixed(3)), rotifer ? shape : "", ...Object.values(meta)]),
      foot("MEAN", "mean"), foot("SD", "sd"), foot("N", "n")]));
    download("summary.csv", csv([["parameter","n","n_verified","mean","sd"], ...stats.map(x => [x.name, x.n, x.verified, x.mean, x.sd])]));
  }

  const r = view ? Math.max(view.w, view.h) / 250 * 100 / zoom : 1;
  const draw = (pts: Pt[], kind: string, on: boolean, key: string) => {
    const s = { fill: "none", stroke: on ? "#ff2bd6" : "#00b8d9", strokeWidth: r / 2 };
    const list = pts.map(q => q.join(",")).join(" ");
    return <g key={key}>{kind === "area" && key !== "draft" ? <polygon points={list} {...s} /> : kind !== "count" && <polyline points={list} {...s} />}
      {pts.map((q, i) => <circle key={i} cx={q[0]} cy={q[1]} r={r} fill={s.stroke} />)}</g>;
  };

  return <>
    <header><h1>Zooplankton Morphometry</h1>
      <label>Group <select value={group} onChange={e => changeGroup(e.target.value)}>{Object.keys(PARAMS).map(g => <option key={g}>{g}</option>)}</select></label>
      <label>Scale µm/px <input type="number" min="0" step="any" value={scaleText} onChange={e => { setScale(e.target.value); setCalLine([]); }} /></label>
      <label className="file">Calibrate from micrometer<input type="file" accept="image/*,.tif,.tiff" onChange={e => { setCalFile(e.target.files?.[0]); setCalLine([]); e.target.value = ""; }} /></label>
      <label className="file primary">Upload images<input type="file" multiple accept=".png,.jpg,.jpeg,.tif,.tiff" onChange={e => { add(e.target.files); e.target.value = ""; }} /></label>
    </header>
    <main>
      <aside>
        <h2>Parameters</h2>
        {PARAMS[group].map(q => <div className="row" key={q.id}>
          <input type="checkbox" aria-label={`Include ${q.label}`} checked={chosen.includes(q.id)} onChange={() => setChosen(chosen.includes(q.id) ? chosen.filter(c => c !== q.id) : [...chosen, q.id])} />
          <button className={active === q.id ? "on" : ""} disabled={!chosen.includes(q.id)} onClick={() => { setActive(q.id); setDraft([]); }}>
            {q.label}<b>{item && value(q, item.shapes[q.id], scale || 1)?.toFixed(q.kind === "count" ? 0 : 1)}{item?.shapes[q.id]?.length && q.kind !== "count" ? (scale ? " µm" : " px") + (q.kind === "area" ? "²" : "") : ""}</b></button>
        </div>)}
        {rotifer && <><label>Biovolume shape <select value={shape} onChange={e => setShape(e.target.value)}>{Object.keys(SHAPES).map(s => <option key={s}>{s}</option>)}</select></label>
          <p>Biovolume: <b>{item && scale ? volume(item)?.toFixed(0) ?? "—" : "—"} µm³</b></p></>}
        <details><summary>Session metadata</summary>{Object.entries(meta).map(([k, v]) => <label key={k}>{k}<input value={v} onChange={e => setMeta({ ...meta, [k]: e.target.value })} /></label>)}</details>
        <button onClick={() => exportData("data")} disabled={!items.length} className="primary">Download CSV</button>
        <button onClick={() => exportData("summary")} disabled={!items.length}>Summary CSV</button>
        <button onClick={() => exportData("roi")} disabled={!items.length}>ROI JSON</button>
      </aside>
      <section>
        <div className="bar">
          {calFile ? <><span>Click both ends of a known distance</span><input type="number" placeholder="µm" aria-label="Known distance in µm" value={known} onChange={e => setKnown(e.target.value)} /><button onClick={calibrate}>Set scale</button><button onClick={() => setCalFile(undefined)}>Cancel</button></> : <>
            <button disabled={index < 1} onClick={() => setIndex(index - 1)}>Previous</button><span>{items.length ? index + 1 : 0} / {items.length}</span><button disabled={index >= items.length - 1} onClick={() => setIndex(index + 1)}>Next</button>
            <button disabled={!draft.length} onClick={finish}>Finish shape</button><button disabled={!item} onClick={undo}>Undo</button></>}
          <label>Zoom <input type="range" min="50" max="400" value={zoom} onChange={e => setZoom(+e.target.value)} /></label>
        </div>
        <div className="stage">{view && <svg ref={svg} viewBox={`0 0 ${view.w} ${view.h}`} style={{ width: `${zoom}%` }} onClick={click}>
          <image href={view.url} width={view.w} height={view.h} />
          {calFile ? draw(calLine, "line", true, "cal") : params.flatMap(q => (item?.shapes[q.id] ?? []).map((s, i) => draw(s, q.kind, q.id === active, q.id + i)))}
          {!calFile && draw(draft, param?.kind ?? "line", true, "draft")}
        </svg>}</div>
        {item && !calFile && <div className="bar">
          <label>Species <select value={item.species} onChange={e => { patch({ species: e.target.value }); const s = species.find(x => x.scientific_name === e.target.value)?.biovolume_shape; if (s) setShape(s); }}>
            <option>{UNKNOWN}</option>{species.filter(s => s.group === group).map(s => <option key={s.scientific_name} value={s.scientific_name}>{s.scientific_name} {s.authority}</option>)}</select></label>
          <label>QC <select value={item.qc} onChange={e => patch({ qc: e.target.value })}>{["Needs Review","Verified","Excluded"].map(q => <option key={q}>{q}</option>)}</select></label>
          <input placeholder="Note (debris, curled, overlap)" aria-label="Note" value={item.note} onChange={e => patch({ note: e.target.value })} />
        </div>}
        <p role="status">{msg}</p>
      </section>
    </main>
  </>;
}
createRoot(document.getElementById("root")!).render(<App />);
