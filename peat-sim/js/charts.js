// Grafik garis SVG buatan sendiri (tanpa pustaka). Responsif lewat viewBox.

const W = 640, H = 300, M = { l: 52, r: 12, t: 14, b: 30 };

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function niceTicks(min, max, n = 5) {
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  const a = Math.floor(min / step) * step, b = Math.ceil(max / step) * step;
  const t = [];
  for (let v = a; v <= b + step / 2; v += step) t.push(+v.toFixed(10));
  return t;
}

/**
 * opts: {
 *   x: number[] (label sumbu x, mis. nomor hari),
 *   series: [{name, values (null = putus), color, width, dash, dots:boolean, hollowAt:Set<index>}],
 *   shade: Set<index> (kolom yang ditandai, mis. data hilang), shadeLabel,
 *   hlines: [{y, label, color}],
 *   vline: index (garis pemisah, mis. awal proyeksi),
 *   yFmt: (v)=>string, yTitle: string
 * }
 */
export function lineChart(el, opts) {
  const { x, series, shade = new Set(), hlines = [], vline = null, yFmt = (v) => v, yTitle = "" } = opts;
  const n = x.length;
  let lo = Infinity, hi = -Infinity;
  for (const s of series) for (const v of s.values) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (const h of hlines) { lo = Math.min(lo, h.y); hi = Math.max(hi, h.y); }
  const pad = (hi - lo) * 0.06 || 1;
  const ticks = niceTicks(lo - pad, hi + pad);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const px = (i) => M.l + (n === 1 ? 0 : (i / (n - 1)) * (W - M.l - M.r));
  const py = (v) => M.t + (1 - (v - y0) / (y1 - y0)) * (H - M.t - M.b);
  const colW = (W - M.l - M.r) / Math.max(1, n - 1);

  let g = "";
  for (const t of ticks) {
    g += `<line x1="${M.l}" x2="${W - M.r}" y1="${py(t)}" y2="${py(t)}" stroke="currentColor" opacity=".12"/>`;
    g += `<text x="${M.l - 6}" y="${py(t) + 4}" text-anchor="end" font-size="11" fill="currentColor" opacity=".7">${esc(yFmt(t))}</text>`;
  }
  const xt = Math.max(1, Math.round(n / 8));
  for (let i = 0; i < n; i += xt) {
    g += `<text x="${px(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="currentColor" opacity=".7">${esc(x[i])}</text>`;
  }
  for (const i of shade) {
    g += `<rect x="${px(i) - colW / 2}" y="${M.t}" width="${colW}" height="${H - M.t - M.b}" fill="#e8710a" opacity=".22"/>`;
  }
  for (const h of hlines) {
    g += `<line x1="${M.l}" x2="${W - M.r}" y1="${py(h.y)}" y2="${py(h.y)}" stroke="${h.color || "#c0262d"}" stroke-dasharray="5 4" stroke-width="1.3"/>`;
    g += `<text x="${W - M.r - 2}" y="${py(h.y) - 4}" text-anchor="end" font-size="11" fill="${h.color || "#c0262d"}">${esc(h.label)}</text>`;
  }
  if (vline != null) {
    g += `<line x1="${px(vline)}" x2="${px(vline)}" y1="${M.t}" y2="${H - M.b}" stroke="currentColor" opacity=".45" stroke-dasharray="2 3"/>`;
  }
  for (const s of series) {
    let d = "", pen = false;
    s.values.forEach((v, i) => {
      if (v == null) { pen = false; return; }
      d += `${pen ? "L" : "M"}${px(i).toFixed(1)},${py(v).toFixed(1)}`;
      pen = true;
    });
    g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 1.8}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ""} stroke-linejoin="round"/>`;
    if (s.hollowAt) {
      for (const i of s.hollowAt) {
        if (s.values[i] != null) g += `<circle cx="${px(i)}" cy="${py(s.values[i])}" r="3.6" fill="#fff" stroke="${s.color}" stroke-width="1.8"/>`;
      }
    }
    if (s.dots) {
      s.values.forEach((v, i) => { if (v != null) g += `<circle cx="${px(i)}" cy="${py(v)}" r="3" fill="${s.color}"/>`; });
    }
  }
  if (yTitle) g += `<text x="12" y="${H / 2}" transform="rotate(-90 12 ${H / 2})" text-anchor="middle" font-size="11" fill="currentColor" opacity=".7">${esc(yTitle)}</text>`;

  const legend = series.filter((s) => s.name).map((s) =>
    `<span class="lg"><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join("") +
    (shade.size ? `<span class="lg"><i class="shade"></i>${esc(opts.shadeLabel || "Data hilang")}</span>` : "");

  el.innerHTML = `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.title || "Grafik")}">${g}<line class="cross" y1="${M.t}" y2="${H - M.b}" stroke="currentColor" opacity="0"/></svg><div class="tip" hidden></div></div><div class="legend">${legend}</div>`;

  const svg = el.querySelector("svg"), tip = el.querySelector(".tip"), cross = el.querySelector(".cross");
  const move = (ev) => {
    const r = svg.getBoundingClientRect();
    const sx = ((ev.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((sx - M.l) / (W - M.l - M.r)) * (n - 1))));
    cross.setAttribute("x1", px(i)); cross.setAttribute("x2", px(i)); cross.setAttribute("opacity", ".35");
    const rows = series.filter((s) => s.name).map((s) => `${esc(s.name)}: <b>${s.values[i] == null ? "hilang" : esc(yFmt(s.values[i], true))}</b>`);
    tip.innerHTML = `<b>${esc(opts.xName || "Hari")} ${esc(x[i])}</b><br>${rows.join("<br>")}`;
    tip.hidden = false;
    const left = (px(i) / W) * r.width;
    tip.style.left = Math.min(Math.max(left + 8, 0), r.width - 150) + "px";
  };
  svg.addEventListener("pointermove", move);
  svg.addEventListener("pointerdown", move);
  svg.addEventListener("pointerleave", () => { tip.hidden = true; cross.setAttribute("opacity", "0"); });
}
