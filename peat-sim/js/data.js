// Parser CSV dan utilitas data. Tanpa dependensi.
// CSV sumber memakai koma sebagai desimal dan tanda kutip, mis. "-0,4335" -> -0.4335.

export const VARS = [
  { key: "wt", label: "Muka air tanah (WT)", unit: "m", col: "water table", digits: 3 },
  { key: "sm", label: "Kelembapan tanah (SM)", unit: "%", col: "soil moisture", digits: 1 },
  { key: "rf", label: "Curah hujan (Rf)", unit: "satuan CSV", col: "rainfall", digits: 4 },
  { key: "temp", label: "Suhu (Temp)", unit: "°C", col: "temperature", digits: 1 },
];

// Memecah satu baris CSV dengan dukungan tanda kutip.
export function splitCsvLine(line) {
  const out = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

export function parseNumber(s) {
  if (s == null) return null;
  const t = String(s).trim().replace(",", ".");
  if (t === "" || t.toLowerCase() === "na" || t.toLowerCase() === "nan") return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

// Mengembalikan { day:[], wt:[], sm:[], rf:[], temp:[] } dengan null untuk data hilang.
export function parseCsv(text) {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) throw new Error("CSV kosong.");
  const header = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const idx = {};
  for (const v of VARS) {
    const i = header.findIndex((h) => h.includes(v.col));
    if (i < 0) throw new Error(`Kolom "${v.col}" tidak ditemukan di header CSV.`);
    idx[v.key] = i;
  }
  const dayIdx = header.findIndex((h) => h.startsWith("day") || h.startsWith("hari"));
  const data = { day: [], wt: [], sm: [], rf: [], temp: [] };
  lines.slice(1).forEach((line, r) => {
    const f = splitCsvLine(line);
    const d = dayIdx >= 0 ? parseNumber(f[dayIdx]) : null;
    data.day.push(d ?? r + 1);
    for (const v of VARS) data[v.key].push(parseNumber(f[idx[v.key]]));
  });
  return data;
}

export function missingIndexes(values) {
  const r = [];
  values.forEach((v, i) => { if (v == null) r.push(i); });
  return r;
}

// Dugaan pencilan: selisih terhadap median jendela geser > threshold.
export function detectOutliers(values, win = 31, threshold = 10) {
  const half = Math.floor(win / 2);
  const flags = new Array(values.length).fill(false);
  for (let i = 0; i < values.length; i++) {
    if (values[i] == null) continue;
    const w = [];
    for (let j = Math.max(0, i - half); j <= Math.min(values.length - 1, i + half); j++) {
      if (values[j] != null) w.push(values[j]);
    }
    w.sort((a, b) => a - b);
    const med = w[Math.floor(w.length / 2)];
    if (Math.abs(values[i] - med) > threshold) flags[i] = true;
  }
  return flags;
}

export function toCsv(rows, header) {
  const esc = (v) => (v == null ? "" : String(v));
  return [header.join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
}
