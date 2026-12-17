// Proyeksi sederhana h langkah ke depan + uji mundur (backtest).

export const H = 4;

export const FORECASTERS = {
  lr: {
    label: "Regresi linier 7 hari terakhir",
    fn: (hist, h) => {
      const n = Math.min(7, hist.length);
      const y = hist.slice(-n);
      const xm = (n - 1) / 2;
      const ym = y.reduce((s, v) => s + v, 0) / n;
      let sxy = 0, sxx = 0;
      y.forEach((v, i) => { sxy += (i - xm) * (v - ym); sxx += (i - xm) ** 2; });
      const slope = sxx ? sxy / sxx : 0;
      return Array.from({ length: h }, (_, k) => ym + slope * (n - 1 + (k + 1) - xm));
    },
  },
  ma: {
    label: "Rata-rata bergerak 3 hari (datar)",
    fn: (hist, h) => {
      const y = hist.slice(-3);
      const m = y.reduce((s, v) => s + v, 0) / y.length;
      return new Array(h).fill(m);
    },
  },
  ses: {
    label: "Exponential smoothing (α = 0,5, datar)",
    fn: (hist, h) => {
      let s = hist[0];
      for (let i = 1; i < hist.length; i++) s = 0.5 * hist[i] + 0.5 * s;
      return new Array(h).fill(s);
    },
  },
};

// Menggunakan data hingga hari t untuk meramal t+1..t+h, dibandingkan nilai aktual.
export function backtest(series, h = H, minHistory = 14) {
  const out = {};
  for (const [key, f] of Object.entries(FORECASTERS)) {
    let sse = 0, cnt = 0;
    const perStep = new Array(h).fill(0);
    let nWin = 0;
    for (let t = minHistory - 1; t + h < series.length; t++) {
      const pred = f.fn(series.slice(0, t + 1), h);
      for (let k = 0; k < h; k++) {
        const e = pred[k] - series[t + 1 + k];
        sse += e * e; cnt++; perStep[k] += e * e;
      }
      nWin++;
    }
    out[key] = {
      label: f.label,
      rmse: Math.sqrt(sse / cnt),
      perStep: perStep.map((s) => Math.sqrt(s / nWin)),
      windows: nWin,
    };
  }
  const best = Object.keys(out).reduce((b, k) => (out[k].rmse < out[b].rmse ? k : b), "lr");
  return { methods: out, best };
}

export const forecast = (series, method, h = H) => FORECASTERS[method].fn(series, h);
