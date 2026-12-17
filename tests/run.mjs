import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parseCsv, missingIndexes, detectOutliers } from "../js/data.js";
import { linearImpute, splineImpute, knnImpute, evaluate, rmse, mape } from "../js/impute.js";
import { backtest, forecast } from "../js/forecast.js";
import { classify } from "../js/risk.js";

const d = parseCsv(readFileSync(new URL("../data/sabangau.csv", import.meta.url), "utf8"));
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);

// --- Parser
assert.equal(d.day.length, 192);
near(d.wt[0], -0.4335104895);
near(d.temp[8], 35);
assert.deepEqual(missingIndexes(d.wt), [113, 114, 115]);
assert.deepEqual(missingIndexes(d.sm), [113, 114, 115]);
assert.deepEqual(missingIndexes(d.rf), [113, 114, 115]);
assert.deepEqual(missingIndexes(d.temp), [144]);

// --- Imputasi
const lin = linearImpute([1, null, null, 4, null, 6]);
assert.deepEqual(lin.map((x) => +x.toFixed(6)), [1, 2, 3, 4, 5, 6]);
const spl = splineImpute([0, 1, null, 3, 4]); // data linier -> spline harus linier
near(spl[2], 2, 1e-9);
// spline melewati titik yang diketahui dan menghasilkan nilai untuk yang hilang
const spl2 = splineImpute(d.wt);
assert.ok(spl2.every((x) => Number.isFinite(x)));
assert.equal(knnImpute([1, 2, null, 4, 5], 2)[2], 3);
const wtL = linearImpute(d.wt);
near(wtL[113], d.wt[112] + (d.wt[116] - d.wt[112]) / 4);

// --- Metrik
near(rmse([1, 2], [2, 4]), Math.sqrt((1 + 4) / 2));
near(mape([2, 4], [1, 5]), (50 + 25) / 2);
assert.equal(mape([0, 1], [1, 1]), null);

// --- Evaluasi: dapat diulang dengan seed yang sama, ~10% disembunyikan
const e1 = evaluate(d.wt, { seed: 42, trials: 50 });
const e2 = evaluate(d.wt, { seed: 42, trials: 50 });
assert.deepEqual(e1, e2);
assert.ok(Math.abs(e1.hiddenCount - 19) <= 1, `hidden=${e1.hiddenCount}`);

// --- Pencilan SM hari 184-189
const flags = detectOutliers(d.sm);
const flagged = flags.map((f, i) => (f ? d.day[i] : null)).filter(Boolean);
assert.deepEqual(flagged, [184, 185, 186, 187, 188, 189]);

// --- Proyeksi
const wtSeries = wtL;
const fc = forecast(wtSeries, "lr", 4);
assert.equal(fc.length, 4);
const bt = backtest(wtSeries);
assert.ok(bt.methods.lr.rmse > 0 && bt.windows !== 0);
// regresi linier pada deret linier sempurna harus tepat
near(forecast([1, 2, 3, 4, 5, 6, 7, 8], "lr", 2)[1], 10, 1e-9);

// --- Risiko
assert.equal(classify({ wt: -0.3, sm: 60, rf: 0 }).level, 0);
assert.equal(classify({ wt: -0.4, sm: 60, rf: 0 }).level, 0);
assert.equal(classify({ wt: -0.5, sm: 60, rf: 0 }).level, 1);
assert.equal(classify({ wt: -0.7, sm: 60, rf: 0 }).level, 2);
assert.equal(classify({ wt: -0.9, sm: 60, rf: 0 }).level, 3);
assert.equal(classify({ wt: -0.5, sm: 45, rf: 0 }).level, 2); // kering +1
assert.equal(classify({ wt: -0.5, sm: 60, rf: 0.05 }).level, 0); // hujan -1
assert.equal(classify({ wt: -1.0, sm: 40, rf: 0 }).level, 3); // dibatasi
assert.equal(classify({ wt: -0.2, sm: 60, rf: 0.1 }).level, 0); // dibatasi bawah

console.log("Semua tes lulus.");
console.log("Evaluasi WT acak (200 percobaan, seed 42):");
for (const mode of ["acak", "blok"]) {
  for (const [k, lab] of [["wt", "WT"], ["sm", "SM"], ["temp", "Temp"]]) {
    const ev = evaluate(d[k], { mode, trials: 200, seed: 42 });
    console.log(mode, lab, ev.hiddenCount, ev.result.map((r) => `${r.key} RMSE=${r.rmse.toFixed(4)} MAPE=${r.mape?.toFixed(2)}`).join(" | "), "best:", ev.best);
  }
}
console.log("Backtest WT:", Object.entries(bt.methods).map(([k, m]) => `${k}=${m.rmse.toFixed(4)}`).join(" "), "best:", bt.best);
console.log("Proyeksi WT:", fc.map((x) => x.toFixed(4)).join(", "));
