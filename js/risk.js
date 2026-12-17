// Aturan klasifikasi risiko BUATAN SENDIRI (bukan PFVI peatfr).
// Langkah 1: kelas dasar dari muka air tanah (WT), berbasis ambang kritis -0,4 m (PP 57/2016).
// Langkah 2: penyesuaian +1 kelas bila tanah kering, -1 kelas bila hujan cukup.

export const WT_CRITICAL = -0.4;      // m, ambang regulasi
export const WT_STEP = 0.2;           // m, lebar tiap kelas di bawah ambang
export const SM_DRY = 50;             // %, di bawah ini tanah dianggap kering -> naik 1 kelas
export const RF_WET = 0.03;           // satuan CSV; hujan >= ini -> turun 1 kelas

export const LEVELS = [
  {
    id: 0, name: "Rendah", color: "#2e8b57", text: "#fff",
    wt: "WT ≥ −0,4 m",
    action: "Pemantauan rutin. Pertahankan tinggi muka air (jaga sekat kanal) dan catat data sensor harian.",
  },
  {
    id: 1, name: "Sedang", color: "#e0b400", text: "#222",
    wt: "−0,6 m ≤ WT < −0,4 m",
    action: "Tingkatkan frekuensi patroli. Periksa kondisi sekat kanal dan titik rawan, ingatkan masyarakat agar tidak membakar lahan.",
  },
  {
    id: 2, name: "Tinggi", color: "#e8710a", text: "#fff",
    wt: "−0,8 m ≤ WT < −0,6 m",
    action: "Siagakan regu patroli dan pemadam. Lakukan pembasahan lahan lewat sekat kanal, koordinasi dengan desa dan BPBD setempat.",
  },
  {
    id: 3, name: "Ekstrem", color: "#c0262d", text: "#fff",
    wt: "WT < −0,8 m",
    action: "Status siaga penuh. Patroli intensif, larang pembukaan lahan dengan api, siapkan pompa dan sumber air, laporkan ke BPBD.",
  },
];

export function baseLevel(wt) {
  if (wt >= WT_CRITICAL) return 0;
  if (wt >= WT_CRITICAL - WT_STEP) return 1;
  if (wt >= WT_CRITICAL - 2 * WT_STEP) return 2;
  return 3;
}

// Mengembalikan kelas akhir beserta alasan tiap langkah (untuk ditampilkan transparan).
export function classify({ wt, sm, rf }) {
  const base = baseLevel(wt);
  let level = base;
  const steps = [{ text: `WT ${fmt(wt, 2)} m → kelas dasar ${LEVELS[base].name}`, delta: 0 }];
  if (sm != null && sm < SM_DRY) {
    level += 1;
    steps.push({ text: `SM ${fmt(sm, 1)}% < ${SM_DRY}% (tanah kering) → naik 1 kelas`, delta: +1 });
  }
  if (rf != null && rf >= RF_WET) {
    level -= 1;
    steps.push({ text: `Hujan ${fmt(rf, 3)} ≥ ${RF_WET} → turun 1 kelas`, delta: -1 });
  }
  const clamped = Math.max(0, Math.min(3, level));
  if (clamped !== level) steps.push({ text: `Dibatasi ke rentang kelas 0–3 → ${LEVELS[clamped].name}`, delta: 0 });
  return { level: clamped, base, steps, info: LEVELS[clamped] };
}

export function fmt(v, d = 2) {
  return Number(v).toFixed(d).replace(".", ",");
}
