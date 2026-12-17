import { VARS, parseCsv, missingIndexes, detectOutliers, toCsv } from "./data.js";
import { METHODS, evaluate, clampNonNegative } from "./impute.js";
import { FORECASTERS, H, backtest, forecast } from "./forecast.js";
import { LEVELS, classify, fmt, WT_CRITICAL, WT_STEP, SM_DRY, RF_WET } from "./risk.js";
import { lineChart } from "./charts.js";

const $ = (id) => document.getElementById(id);
const VAR = Object.fromEntries(VARS.map((v) => [v.key, v]));
const state = {
  raw: null,            // data mentah hasil parse
  method: "linear",     // metode imputasi global
  treatOutliers: false, // anggap dugaan pencilan SM sebagai data hilang
  series: {},           // per variabel: { masked, imputed, missing:Set, imputedSet:Set, outliers:boolean[] }
  fc: null,             // proyeksi { method, wt, sm, rf, bt }
  sim: { wt: 0, sm: 0, rf: 0 },
  base: null,
  presets: {},
};

/* ---------- Pengolahan ---------- */
function recompute() {
  const { raw } = state;
  for (const v of VARS) {
    const orig = raw[v.key];
    const outliers = v.key === "sm" ? detectOutliers(orig) : new Array(orig.length).fill(false);
    const masked = orig.map((x, i) => (state.treatOutliers && outliers[i] ? null : x));
    let imputed = METHODS[state.method].fn(masked);
    if (v.key === "rf") imputed = clampNonNegative(imputed);
    const missing = new Set(missingIndexes(masked));
    state.series[v.key] = { masked, imputed, missing, outliers, origMissing: new Set(missingIndexes(orig)) };
  }
  buildForecast($("p-method").value || "auto");
}

function buildForecast(choice) {
  const wtS = state.series.wt.imputed;
  const bt = backtest(wtS);
  const method = choice === "auto" || !FORECASTERS[choice] ? bt.best : choice;
  const fWT = forecast(wtS, method, H);
  const fSM = forecast(state.series.sm.imputed, method, H).map((v) => Math.max(0, Math.min(100, v)));
  state.fc = { method, bt, wt: fWT, sm: fSM, rf: new Array(H).fill(0), auto: choice === "auto" };
}

const dayAt = (i) => state.raw.day[i];
const valuesAt = (i) => ({ wt: state.series.wt.imputed[i], sm: state.series.sm.imputed[i], rf: state.series.rf.imputed[i] });
const fmtVar = (key, v) => fmt(v, VAR[key].digits);

/* ---------- Navigasi ---------- */
function showTab(id) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("on", t.id === "tab-" + id));
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.tab === id));
  history.replaceState(null, "", "#" + id);
  window.scrollTo({ top: 0 });
}

/* ---------- Simulator ---------- */
function buildPresets() {
  const n = state.raw.day.length, wt = state.series.wt.imputed, rf = state.series.rf.imputed;
  const argmin = (a) => a.reduce((b, v, i) => (v < a[b] ? i : b), 0);
  const argmax = (a) => a.reduce((b, v, i) => (v > a[b] ? i : b), 0);
  const p = {
    last: { label: `Hari terakhir data (hari ${dayAt(n - 1)})`, ...valuesAt(n - 1) },
    first: { label: `Hari pertama data (hari ${dayAt(0)})`, ...valuesAt(0) },
    dry: { label: `Hari terkering — WT terendah (hari ${dayAt(argmin(wt))})`, ...valuesAt(argmin(wt)) },
    wet: { label: `Hari terbasah — hujan tertinggi (hari ${dayAt(argmax(rf))})`, ...valuesAt(argmax(rf)) },
  };
  for (let k = 0; k < H; k++) p["p" + (k + 1)] = { label: `Proyeksi +${k + 1} hari (hari ${dayAt(n - 1) + k + 1})`, wt: state.fc.wt[k], sm: state.fc.sm[k], rf: 0 };
  state.presets = p;
  const sel = $("preset");
  sel.innerHTML = Object.entries(p).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("") + `<option value="custom" hidden>Kustom (hasil geser slider)</option>`;
}

const clamp = (v, el) => Math.max(+el.min, Math.min(+el.max, v));

function setSim({ wt, sm, rf }) {
  state.sim = { wt: clamp(wt, $("s-wt")), sm: clamp(sm, $("s-sm")), rf: clamp(rf, $("s-rf")) };
  $("s-wt").value = state.sim.wt; $("s-sm").value = state.sim.sm; $("s-rf").value = state.sim.rf;
  renderSim();
}

function applyPreset(key, fromSelect = false) {
  const p = state.presets[key];
  state.base = { wt: p.wt, sm: p.sm, rf: p.rf };
  $("preset").value = key;
  setSim(p);
  if (!fromSelect) $("preset").value = key;
}

function renderSim() {
  const { wt, sm, rf } = state.sim;
  $("o-wt").textContent = fmt(wt, 2) + " m";
  $("o-sm").textContent = fmt(sm, 0) + " %";
  $("o-rf").textContent = fmt(rf, 3);
  const r = classify({ wt, sm, rf });
  const b = $("badge");
  b.textContent = r.info.name.toUpperCase();
  b.style.background = r.info.color; b.style.color = r.info.text;
  $("why").innerHTML = r.steps.map((s) => `<li>${s.text}</li>`).join("");
  $("action").textContent = r.info.action;
  const baseLv = classify(state.base).level;
  const d = r.level - baseLv;
  $("delta").textContent = d === 0 ? `Sama dengan titik awal (${LEVELS[baseLv].name})` :
    `${d > 0 ? "Naik" : "Turun"} ${Math.abs(d)} kelas dari titik awal (${LEVELS[baseLv].name} → ${r.info.name})`;
  renderMatrix(r.level);
  document.querySelectorAll("#strip button").forEach((el) => el.classList.remove("cur"));
}

const RAINS = [0, 0.01, 0.03, 0.05, 0.1, 0.15];
function renderMatrix() {
  const rows = [];
  const cur = classify(state.sim);
  let html = `<tr><th>WT \\ Hujan</th>${RAINS.map((r) => `<th>${fmt(r, 2)}</th>`).join("")}</tr>`;
  for (let w = 0; w >= -1.21; w -= 0.1) {
    const wt = +w.toFixed(2);
    html += `<tr><th>${fmt(wt, 1)} m</th>`;
    for (const rf of RAINS) {
      const c = classify({ wt, sm: state.sim.sm, rf });
      const isCur = Math.abs(wt - state.sim.wt) < 0.05 && nearestRain(state.sim.rf) === rf;
      html += `<td><button class="${isCur ? "cur" : ""}" data-wt="${wt}" data-rf="${rf}" style="background:${c.info.color};color:${c.info.text}" title="WT ${fmt(wt, 1)} m, hujan ${fmt(rf, 2)}: ${c.info.name}">${c.info.name.slice(0, 3)}</button></td>`;
    }
    html += "</tr>";
  }
  $("matrix").innerHTML = html;
  void cur;
}
const nearestRain = (v) => RAINS.reduce((b, r) => (Math.abs(r - v) < Math.abs(b - v) ? r : b), RAINS[0]);

function renderStrip() {
  const n = state.raw.day.length;
  let html = "";
  for (let i = 0; i < n; i++) {
    const v = valuesAt(i), c = classify(v);
    html += `<button data-i="${i}" style="background:${c.info.color}" title="Hari ${dayAt(i)}: ${c.info.name} (WT ${fmt(v.wt, 2)} m, SM ${fmt(v.sm, 0)}%)" aria-label="Hari ${dayAt(i)} ${c.info.name}"></button>`;
  }
  $("strip").innerHTML = html;
  $("levelLegend").innerHTML = LEVELS.map((l) => `<span class="lg"><i style="background:${l.color};height:10px"></i>${l.name}</span>`).join("");
}

/* ---------- Data & Imputasi (W1, W2) ---------- */
function renderData() {
  const key = $("d-var").value, v = VAR[key], s = state.series[key];
  const n = state.raw.day.length;
  const imputedIdx = new Set([...s.missing]);
  const shade = new Set(s.missing);
  lineChart($("chart-data"), {
    title: `Deret waktu ${v.label}`,
    x: state.raw.day,
    yFmt: (val, full) => fmt(val, full ? v.digits : v.digits > 2 ? 2 : v.digits),
    yTitle: v.unit,
    shade, shadeLabel: "Hari data hilang",
    hlines: key === "wt" ? [{ y: WT_CRITICAL, label: "Ambang −0,4 m" }] : [],
    series: [
      { name: "Data asli", values: state.raw[key], color: "#1f5fa8", width: 1.6 },
      { name: `Imputasi (${METHODS[state.method].label})`, values: s.imputed.map((x, i) => (s.missing.has(i) || i === 0 || s.missing.has(i - 1) || s.missing.has(i + 1) ? x : null)), color: "#e8710a", width: 2, dash: "4 3", hollowAt: imputedIdx },
    ],
  });
  const nm = [...s.origMissing].map((i) => dayAt(i));
  const outs = s.outliers.map((f, i) => (f ? dayAt(i) : null)).filter(Boolean);
  let note = `<b>${s.origMissing.size}</b> hari hilang pada ${v.label}${nm.length ? ` (hari ${rangeText(nm)})` : ""}.`;
  if (key === "sm" && outs.length) note += ` Dugaan pencilan: hari ${rangeText(outs)} (nilai turun tajam ke 12–25%, jauh dari sekitarnya). ${state.treatOutliers ? "Saat ini diperlakukan sebagai data hilang dan diimputasi." : "Saat ini tetap dipakai apa adanya; centang kotak di atas bila ingin diimputasi."}`;
  $("d-note").innerHTML = note;
  $("d-out-wrap").style.display = key === "sm" ? "" : "none";

  let t = `<tr><th>Hari</th>${VARS.map((x) => `<th>${x.label.replace(/ \(.*\)/, "")} (${x.key.toUpperCase()}${x.unit ? ", " + x.unit.replace("satuan CSV", "csv") : ""})</th>`).join("")}</tr>`;
  for (let i = 0; i < n; i++) {
    t += `<tr><td>${dayAt(i)}</td>`;
    for (const x of VARS) {
      const ss = state.series[x.key];
      const cls = ss.missing.has(i) ? "imp" : ss.outliers[i] ? "out" : "";
      const title = ss.missing.has(i) ? "diimputasi" : ss.outliers[i] ? "dugaan pencilan" : "";
      t += `<td class="${cls}" title="${title}">${fmtVar(x.key, ss.imputed[i])}${ss.missing.has(i) ? " *" : ""}</td>`;
    }
    t += "</tr>";
  }
  $("dtable").innerHTML = t;
}

function rangeText(days) {
  const out = []; let a = days[0], p = days[0];
  for (let i = 1; i <= days.length; i++) {
    if (days[i] === p + 1) { p = days[i]; continue; }
    out.push(a === p ? `${a}` : `${a}–${p}`);
    a = days[i]; p = days[i];
  }
  return out.join(", ");
}

function exportCsv() {
  const n = state.raw.day.length;
  const rows = [];
  for (let i = 0; i < n; i++) {
    const flagged = VARS.filter((v) => state.series[v.key].missing.has(i)).map((v) => v.key).join("+");
    rows.push([state.raw.day[i], ...["temp", "wt", "sm", "rf"].map((k) => state.series[k].imputed[i]), flagged]);
  }
  const csv = toCsv(rows, ["day", "temperature", "water_table", "soil_moisture", "rainfall", "diimputasi"]);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `gambut_imputasi_${state.method}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- Evaluasi (W3) ---------- */
function runEval() {
  const key = $("e-var").value;
  const trials = Math.max(1, Math.min(1000, +$("e-trials").value || 200));
  const seed = Math.max(1, +$("e-seed").value || 42);
  const mode = $("e-mode").value;
  const ev = evaluate(state.series[key].masked, { mode, trials, seed, nonNegative: key === "rf" });
  const maxR = Math.max(...ev.result.map((r) => r.rmse));
  const rows = ev.result.map((r) => `<tr class="${r.key === ev.best ? "best" : ""}"><td>${r.label}${r.key === ev.best ? " ★" : ""}</td><td>${fmt(r.rmse, VAR[key].digits + 1)}</td><td>${r.mape == null ? "n/a" : fmt(r.mape, 2) + " %"}</td><td style="min-width:120px"><div class="bar" style="width:${(100 * r.rmse) / maxR}%"></div></td></tr>`).join("");
  const best = ev.result.find((r) => r.key === ev.best);
  $("e-out").innerHTML = `
    <h3>${VAR[key].label} — ${mode === "acak" ? "titik acak" : "blok 3 hari"}</h3>
    <div class="scroll"><table class="dtable bars"><tr><th>Metode</th><th>RMSE (${VAR[key].unit})</th><th>MAPE</th><th>RMSE relatif</th></tr>${rows}</table></div>
    <p><b>Metode terbaik (RMSE terendah): ${best.label}</b>. Pada tiap percobaan disembunyikan ${ev.hiddenCount} nilai (±10% dari data diketahui); hasil adalah rata-rata ${ev.trials} percobaan dengan seed ${ev.seed}, jadi dapat diulang.</p>
    ${key === "rf" ? `<p class="hint">MAPE tidak terdefinisi untuk curah hujan karena banyak hari bernilai 0 (pembagian dengan nol).</p>` : ""}
    <p class="hint">Titik pertama dan terakhir yang diketahui tidak disembunyikan, supaya evaluasi tidak bergantung pada ekstrapolasi tepi.</p>`;
  state.lastEval = { key, mode, ev };
}

/* ---------- Proyeksi (W4) ---------- */
function renderProj() {
  const fc = state.fc, wt = state.series.wt.imputed, n = wt.length, days = state.raw.day;
  const hist = 40, start = n - hist;
  const xs = [...days.slice(start), ...Array.from({ length: H }, (_, k) => days[n - 1] + k + 1)];
  const histVals = [...wt.slice(start), ...new Array(H).fill(null)];
  const projVals = new Array(hist - 1).fill(null).concat([wt[n - 1], ...fc.wt]);
  lineChart($("chart-proj"), {
    title: "Proyeksi muka air tanah", x: xs, xName: "Hari",
    yFmt: (v, full) => fmt(v, full ? 3 : 2), yTitle: "WT (m)",
    vline: hist - 1,
    hlines: [{ y: WT_CRITICAL, label: "Ambang −0,4 m" }],
    series: [
      { name: "WT (imputasi)", values: histVals, color: "#1f5fa8", width: 1.8 },
      { name: `Proyeksi (${FORECASTERS[fc.method].label})`, values: projVals, color: "#c0262d", width: 2.2, dash: "5 3", dots: false, hollowAt: new Set(Array.from({ length: H }, (_, k) => hist + k)) },
    ],
  });
  let t = `<tr><th>Langkah</th><th>Hari</th><th>WT (m)</th><th>SM (%)</th><th>Hujan</th><th>Kelas</th></tr>`;
  for (let k = 0; k < H; k++) {
    const c = classify({ wt: fc.wt[k], sm: fc.sm[k], rf: 0 });
    t += `<tr><td>+${k + 1}</td><td>${days[n - 1] + k + 1}</td><td>${fmt(fc.wt[k], 3)}</td><td>${fmt(fc.sm[k], 1)}</td><td>0 (asumsi)</td><td style="background:${c.info.color};color:${c.info.text};font-weight:700;text-align:center">${c.info.name}</td></tr>`;
  }
  $("p-table").innerHTML = t;
  $("p-load").innerHTML = Array.from({ length: H }, (_, k) => `<button class="btn" data-p="p${k + 1}">Muat +${k + 1} ke Simulator</button>`).join("");

  const m = fc.bt.methods;
  let b = `<tr><th>Metode</th><th>RMSE total (m)</th>${Array.from({ length: H }, (_, k) => `<th>+${k + 1}</th>`).join("")}</tr>`;
  for (const [k, v] of Object.entries(m)) {
    b += `<tr class="${k === fc.bt.best ? "best" : ""}"><td>${v.label}${k === fc.bt.best ? " ★" : ""}</td><td>${fmt(v.rmse, 4)}</td>${v.perStep.map((x) => `<td>${fmt(x, 4)}</td>`).join("")}</tr>`;
  }
  $("bt-table").innerHTML = b;
  const bestM = m[fc.bt.best], lr = m.lr;
  $("p-why").innerHTML = `Setiap hari (mulai hari ke-14) metode meramal 4 hari berikutnya, lalu dibandingkan dengan data sebenarnya (${bestM.windows} jendela). Metode terbaik: <b>${bestM.label}</b> (RMSE ${fmt(bestM.rmse, 4)} m)${fc.bt.best !== "lr" ? `, lebih kecil daripada regresi linier (${fmt(lr.rmse, 4)} m)` : ""}. ` +
    (fc.bt.best === "lr" ? "Tren linier jangka pendek cukup menangkap pola data." : "Penyebabnya, muka air gambut sering melonjak mendadak saat hujan, sehingga mengekstrapolasi tren justru menambah galat; metode datar lebih aman.") +
    ` Pilihan ini ${fc.auto ? "dipilih otomatis dari uji mundur tersebut" : "diubah manual oleh pengguna"}. Metode sederhana ini tidak memakai prakiraan hujan, jadi tidak dapat meramalkan kenaikan muka air akibat hujan.`;
}

/* ---------- Aturan (W5) ---------- */
function renderRules() {
  const pct = (arr, f) => Math.round((100 * arr.filter(f).length) / arr.length);
  const sm = state.series.sm.imputed, rf = state.series.rf.imputed;
  const dist = new Array(4).fill(0);
  for (let i = 0; i < state.raw.day.length; i++) dist[classify(valuesAt(i)).level]++;
  const n = state.raw.day.length;
  $("rules-body").innerHTML = `
    <p>Aturan ini <b>dibuat sendiri</b> untuk tugas ini (bukan PFVI peatfr) dan dihitung langsung oleh kode yang sama dengan Simulator. Prinsipnya sederhana: makin dalam muka air di bawah ambang kritis −0,4 m (PP No. 57 Tahun 2016), makin tinggi risikonya, lalu disesuaikan oleh kelembapan tanah dan hujan.</p>
    <h3>Langkah 1 — kelas dasar dari muka air tanah (WT)</h3>
    <div class="scroll"><table class="dtable"><tr><th>Kelas</th><th>Syarat WT</th><th>Tindakan yang disarankan</th></tr>
      ${LEVELS.map((l) => `<tr><td style="background:${l.color};color:${l.text};font-weight:700">${l.name}</td><td style="text-align:left">${l.wt}</td><td style="text-align:left;white-space:normal">${l.action}</td></tr>`).join("")}
    </table></div>
    <h3>Langkah 2 — penyesuaian</h3>
    <ul>
      <li><b>Tanah kering:</b> bila SM &lt; ${SM_DRY}%, naik 1 kelas. (Terjadi pada ${pct(sm, (x) => x < SM_DRY)}% hari data.)</li>
      <li><b>Hujan cukup:</b> bila curah hujan harian ≥ ${fmt(RF_WET, 2)} (satuan CSV), turun 1 kelas. (Terjadi pada ${pct(rf, (x) => x >= RF_WET)}% hari data.)</li>
      <li>Hasil dibatasi pada rentang Rendah–Ekstrem.</li>
    </ul>
    <h3>Distribusi kelas pada data (${n} hari, setelah imputasi)</h3>
    <p>${LEVELS.map((l, i) => `<b>${l.name}</b> ${dist[i]} hari (${Math.round((100 * dist[i]) / n)}%)`).join(" · ")}</p>
    <h3>Catatan jujur</h3>
    <p>Lebar kelas ${fmt(WT_STEP, 1)} m, ambang SM ${SM_DRY}%, dan ambang hujan ${fmt(RF_WET, 2)} adalah pilihan penulis berdasarkan sebaran data, belum dikalibrasi dengan kejadian kebakaran sebenarnya. Interval kelas yang mapan untuk lahan basah umumnya perlu disesuaikan dengan lokasi.</p>`;
}

/* ---------- Pemuatan data ---------- */
function loadData(raw, label) {
  state.raw = raw;
  recompute();
  buildPresets();
  renderStrip();
  applyPreset("last");
  renderData(); renderProj(); renderRules();
  runEval();
  const n = raw.day.length;
  const st = $("status");
  st.hidden = false;
  st.className = "notice";
  st.textContent = `Data dimuat: ${label} (${n} hari). Pengolahan dilakukan di peramban Anda.`;
  setTimeout(() => (st.hidden = true), 4000);
}

function init() {
  $("d-var").innerHTML = VARS.map((v) => `<option value="${v.key}">${v.label}</option>`).join("");
  $("e-var").innerHTML = $("d-var").innerHTML;
  $("d-method").innerHTML = Object.entries(METHODS).map(([k, m]) => `<option value="${k}">${m.label}</option>`).join("");
  $("p-method").innerHTML = `<option value="auto">Otomatis (RMSE uji mundur terendah)</option>` +
    Object.entries(FORECASTERS).map(([k, m]) => `<option value="${k}">${m.label}</option>`).join("");

  $("nav").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) showTab(b.dataset.tab); });
  $("preset").addEventListener("change", (e) => applyPreset(e.target.value, true));
  for (const id of ["s-wt", "s-sm", "s-rf"]) {
    $(id).addEventListener("input", () => {
      state.sim = { wt: +$("s-wt").value, sm: +$("s-sm").value, rf: +$("s-rf").value };
      $("preset").value = "custom";
      renderSim();
    });
  }
  $("reset").addEventListener("click", () => setSim(state.base));
  $("matrix").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    setSim({ ...state.sim, wt: +b.dataset.wt, rf: +b.dataset.rf });
    $("preset").value = "custom";
  });
  $("strip").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const i = +b.dataset.i, v = valuesAt(i);
    state.base = { ...v };
    $("preset").value = "custom";
    setSim(v);
    b.classList.add("cur");
    $("preset").options[$("preset").options.length - 1].textContent = `Hari ${dayAt(i)} (dipilih dari riwayat)`;
  });
  $("d-var").addEventListener("change", renderData);
  $("d-method").addEventListener("change", (e) => {
    state.method = e.target.value;
    recompute(); buildPresets(); renderStrip(); applyPreset("last"); renderData(); renderProj(); renderRules();
  });
  $("d-out").addEventListener("change", (e) => {
    state.treatOutliers = e.target.checked;
    recompute(); buildPresets(); renderStrip(); applyPreset("last"); renderData(); renderProj(); renderRules();
  });
  $("export").addEventListener("click", exportCsv);
  $("upload").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { loadData(parseCsv(await f.text()), `unggahan ${f.name}`); }
    catch (err) { const st = $("status"); st.hidden = false; st.className = "notice err"; st.textContent = "Gagal membaca CSV: " + err.message; }
  });
  $("e-run").addEventListener("click", runEval);
  $("p-method").addEventListener("change", (e) => { buildForecast(e.target.value); buildPresets(); renderProj(); applyPreset("last"); });
  $("p-load").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    applyPreset(b.dataset.p); showTab("sim");
  });

  const hash = location.hash.slice(1);
  if (hash && document.getElementById("tab-" + hash)) showTab(hash);

  fetch("data/sabangau.csv")
    .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
    .then((t) => loadData(parseCsv(t), "Sabangau, Kalimantan Tengah"))
    .catch((err) => {
      const st = $("status"); st.hidden = false; st.className = "notice err";
      st.textContent = "Gagal memuat data/sabangau.csv (" + err.message + "). Jalankan lewat server lokal (npx serve) atau buka URL Vercel; berkas file:// diblokir peramban. Anda juga dapat mengunggah CSV di tab Data.";
    });
}

init();
