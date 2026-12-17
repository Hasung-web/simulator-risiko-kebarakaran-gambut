// Metode imputasi + evaluasi (RMSE, MAPE). Semua fungsi murni: input array dengan null = hilang.

export const METHODS = {
  linear: { label: "Interpolasi linier", fn: linearImpute },
  spline: { label: "Spline kubik alami", fn: splineImpute },
  knn: { label: "k-NN temporal (k=4)", fn: (v) => knnImpute(v, 4) },
};

const knownIdx = (v) => v.reduce((a, x, i) => (x != null ? (a.push(i), a) : a), []);

// Nilai terdekat dipakai di tepi (sebelum data pertama / sesudah data terakhir).
function edgeFill(out, xs) {
  const first = xs[0], last = xs[xs.length - 1];
  for (let i = 0; i < first; i++) out[i] = out[first];
  for (let i = last + 1; i < out.length; i++) out[i] = out[last];
}

export function linearImpute(values) {
  const xs = knownIdx(values);
  if (xs.length < 2) throw new Error("Data terlalu sedikit untuk imputasi.");
  const out = values.slice();
  for (let k = 0; k < xs.length - 1; k++) {
    const a = xs[k], b = xs[k + 1];
    for (let i = a + 1; i < b; i++) {
      out[i] = values[a] + ((values[b] - values[a]) * (i - a)) / (b - a);
    }
  }
  edgeFill(out, xs);
  return out;
}

// Spline kubik alami (turunan kedua nol di ujung), diselesaikan dengan algoritma Thomas.
export function splineImpute(values) {
  const xs = knownIdx(values);
  const n = xs.length;
  if (n < 3) return linearImpute(values);
  const y = xs.map((i) => values[i]);
  const h = [];
  for (let i = 0; i < n - 1; i++) h.push(xs[i + 1] - xs[i]);
  const m = new Array(n).fill(0); // turunan kedua
  const A = new Array(n).fill(0), B = new Array(n).fill(1), C = new Array(n).fill(0), D = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    A[i] = h[i - 1];
    B[i] = 2 * (h[i - 1] + h[i]);
    C[i] = h[i];
    D[i] = 6 * ((y[i + 1] - y[i]) / h[i] - (y[i] - y[i - 1]) / h[i - 1]);
  }
  for (let i = 1; i < n; i++) {
    const w = A[i] / B[i - 1];
    B[i] -= w * C[i - 1];
    D[i] -= w * D[i - 1];
  }
  m[n - 1] = D[n - 1] / B[n - 1];
  for (let i = n - 2; i >= 0; i--) m[i] = (D[i] - C[i] * m[i + 1]) / B[i];
  const out = values.slice();
  for (let k = 0; k < n - 1; k++) {
    for (let i = xs[k] + 1; i < xs[k + 1]; i++) {
      const t = i - xs[k], hk = h[k];
      const a = (xs[k + 1] - i) / hk, b = t / hk;
      out[i] =
        a * y[k] + b * y[k + 1] +
        (((a ** 3 - a) * m[k] + (b ** 3 - b) * m[k + 1]) * hk * hk) / 6;
    }
  }
  edgeFill(out, xs);
  return out;
}

// Rata-rata k tetangga waktu terdekat yang datanya diketahui.
export function knnImpute(values, k = 4) {
  const xs = knownIdx(values);
  const out = values.slice();
  values.forEach((v, i) => {
    if (v != null) return;
    const near = xs
      .map((j) => [Math.abs(j - i), j])
      .sort((p, q) => p[0] - q[0] || p[1] - q[1])
      .slice(0, k);
    out[i] = near.reduce((s, [, j]) => s + values[j], 0) / near.length;
  });
  return out;
}

export function clampNonNegative(values) {
  return values.map((v) => (v != null && v < 0 ? 0 : v));
}

export const rmse = (t, p) => Math.sqrt(t.reduce((s, x, i) => s + (x - p[i]) ** 2, 0) / t.length);
export const mape = (t, p) => {
  if (t.some((x) => Math.abs(x) < 1e-9)) return null; // tak terdefinisi bila ada nilai nol
  return (100 * t.reduce((s, x, i) => s + Math.abs((x - p[i]) / x), 0)) / t.length;
};

// Pembangkit acak berbenih (mulberry32) agar hasil dapat diulang.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Memilih indeks yang disembunyikan. mode "acak": titik terpisah; "blok": blok 3 hari berurutan.
// Titik pertama dan terakhir yang diketahui tidak disembunyikan (hindari ekstrapolasi tepi).
export function pickHidden(values, frac, mode, rand) {
  const xs = knownIdx(values);
  const inner = xs.slice(1, -1);
  const target = Math.max(1, Math.round(frac * xs.length));
  const hidden = new Set();
  if (mode === "acak") {
    const pool = inner.slice();
    while (hidden.size < target && pool.length) {
      hidden.add(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    }
  } else {
    const L = 3;
    let guard = 0;
    while (hidden.size < target && guard++ < 5000) {
      const s = inner[Math.floor(rand() * inner.length)];
      const blk = [s, s + 1, s + 2];
      const ok = blk.every((i) => values[i] != null && !hidden.has(i) && i > xs[0] && i < xs[xs.length - 1]) &&
        !hidden.has(s - 1) && !hidden.has(s + 3);
      if (ok) blk.forEach((i) => hidden.add(i));
    }
  }
  return [...hidden].sort((a, b) => a - b);
}

// Evaluasi: ulangi 'trials' kali, rata-ratakan RMSE dan MAPE per metode.
export function evaluate(values, { frac = 0.1, mode = "acak", trials = 200, seed = 42, nonNegative = false } = {}) {
  const rand = rng(seed);
  const acc = Object.fromEntries(Object.keys(METHODS).map((k) => [k, { rmse: 0, mape: 0, mapeN: 0 }]));
  let hiddenCount = 0;
  for (let t = 0; t < trials; t++) {
    const hidden = pickHidden(values, frac, mode, rand);
    hiddenCount = hidden.length;
    const masked = values.slice();
    hidden.forEach((i) => (masked[i] = null));
    const truth = hidden.map((i) => values[i]);
    for (const [key, m] of Object.entries(METHODS)) {
      let filled = m.fn(masked);
      if (nonNegative) filled = clampNonNegative(filled);
      const pred = hidden.map((i) => filled[i]);
      acc[key].rmse += rmse(truth, pred);
      const mp = mape(truth, pred);
      if (mp != null) { acc[key].mape += mp; acc[key].mapeN++; }
    }
  }
  const result = Object.entries(acc).map(([key, a]) => ({
    key,
    label: METHODS[key].label,
    rmse: a.rmse / trials,
    mape: a.mapeN === trials ? a.mape / trials : null,
  }));
  const best = result.reduce((b, r) => (r.rmse < b.rmse ? r : b), result[0]);
  return { result, best: best.key, hiddenCount, trials, seed, mode };
}
