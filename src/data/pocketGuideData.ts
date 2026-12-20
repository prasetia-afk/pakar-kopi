export type PocketGuideCategory = 'pangkas' | 'naungan' | 'fermentasi' | 'semprot';

export interface PocketGuideSection {
  id: string;
  category: PocketGuideCategory;
  title: string;
  subtitle: string;
  targetSpec: string;
  steps: string[];
  warningNote: string;
}

export const POCKET_GUIDE_CATEGORIES: Array<{
  id: PocketGuideCategory;
  label: string;
  shortLabel: string;
}> = [
  { id: 'pangkas', label: 'SOP Pangkas', shortLabel: 'Pangkas' },
  { id: 'naungan', label: 'Pengaturan Naungan', shortLabel: 'Naungan' },
  { id: 'fermentasi', label: 'SOP Fermentasi', shortLabel: 'Fermentasi' },
  { id: 'semprot', label: 'Kalibrasi Semprot', shortLabel: 'Semprot' },
];

export const POCKET_GUIDE_SECTIONS: PocketGuideSection[] = [
  {
    id: 'pangkas-bentuk',
    category: 'pangkas',
    title: 'Pangkas Bentuk (TBM 1–3 Tahun)',
    subtitle: 'Membentuk arsitektur batang kuat & percabangan primer simetris.',
    targetSpec: 'Tinggi Arabika 150–160 cm · Robusta 170–180 cm',
    steps: [
      'Potong tunas air (wiwilan) yang tumbuh tegak di batang utama setiap 1–2 bulan.',
      'Pangkas ujung batang utama (topping) saat mencapai tinggi target agar nutrisi mendorong cabang primer.',
      'Sisakan 3–4 pasang cabang primer terbaik di setiap level dengan jarak merata.',
      'Gunakan gunting pangkas tajam & steril (celup alkohol/larutan kaporit antar pohon sakit).',
    ],
    warningNote: 'Hindari memangkas saat kemarau ekstrem karena mempercepat penguapan dan stres tajuk.',
  },
  {
    id: 'pangkas-produksi',
    category: 'pangkas',
    title: 'Pangkas Produksi & Pemeliharaan (TM)',
    subtitle: 'Menjaga sirkulasi udara, cahaya masuk, dan menekan penyakit karat daun.',
    targetSpec: 'Dilakukan 1× utama pasca-panen + wiwil rutin 2–3×/tahun',
    steps: [
      'Potong cabang balik (tumbuh ke dalam tajuk), cabang menggantung ke tanah, dan cabang mati/tersarang hama.',
      'Buang cabang tersier tua yang sudah berbuah 2–3 musim agar tunas produktif baru tumbuh.',
      'Sisakan maksimal 2 cabang sekunder per buku primer untuk mencegah rimbun berlebihan.',
      'Kumpulkan ranting sakit di luar blok atau bakar/komposkan tertutup agar spora tidak menular.',
    ],
    warningNote: 'Pangkas berat pada kopi tua sebaiknya disertai penambahan kompos 10–15 kg/pohon dan naungan cukup.',
  },
  {
    id: 'naungan-target',
    category: 'naungan',
    title: 'Target Intensitas Naungan Ideal',
    subtitle: 'Menyeimbangkan fotosintesis, umur produktif, dan mitigasi suhu ekstrem.',
    targetSpec: 'Arabika: 30–40% · Robusta: 25–35%',
    steps: [
      'Gunakan penaung tetap leguminosa (Lamtoro/Dadap/Gamal) yang sekaligus mengikat nitrogen.',
      'Pangkas tajuk pohon penaung 1–2 kali setahun saat awal musim hujan untuk menurunkan kelembapan.',
      'Ukur cepat secara visual siang hari (pukul 11.00–13.00): lantai kebun ideal berupa belang cahaya 60–70% terang.',
      'Buka naungan lebih banyak di lereng lembap/berkabut (>45% naungan rawan karat daun & etiolasi).',
    ],
    warningNote: 'Naungan >50% menurunkan pembentukan bunga drastis; naungan <15% meningkatkan risiko buah gosong & die-back.',
  },
  {
    id: 'naungan-jarak',
    category: 'naungan',
    title: 'Jarak Tanam & Sanitasi Penaung',
    subtitle: 'Mencegah kompetisi akar dan kelebihan air hujan langsung ke tajuk kopi.',
    targetSpec: '200–250 pohon penaung/ha (pola 6 × 6 m atau 8 × 6 m)',
    steps: [
      'Tanam penaung berselang-seling di antara barisan kopi agar akar tidak menempel langsung di leher akar.',
      'Manfaatkan pangkasan daun penaung (Lamtoro/Dadap) sebagai mulsa organik di piringan kopi.',
      'Jaga jarak cabang terbawah penaung minimal 1,5–2 m di atas puncak tajuk kopi.',
    ],
    warningNote: 'Potong cabang tua yang rapuh sebelum musim angin kencang agar tidak menimpa pohon kopi produktif.',
  },
  {
    id: 'fermentasi-basah',
    category: 'fermentasi',
    title: 'Full Washed (Fermentasi Basah 18–24 Jam)',
    subtitle: 'Menghasilkan profil cangkir bersih (clean cup) dan keasaman seimbang.',
    targetSpec: 'pH akhir 4,0–4,2 · Suhu bak 18–25°C · KA akhir 12,5% SNI',
    steps: [
      'Sortasi rambang: buang biji mengapung/berlubang PBKo sebelum masuk mesin pulper.',
      'Rendam gabah basah di bak bersih tertutup selama 18–24 jam (daerah dingin ≥1.300 mdpl bisa 24–36 jam).',
      'Uji siap cuci: gosok segenggam gabah; jika terasa kesat tidak licin seperti batu kali, fermentasi selesai.',
      'Bilas 2–3 kali dengan air bersih mengalir, lalu tiriskan sebelum naik para-para jemur.',
    ],
    warningNote: 'Over-fermentasi (>48 jam tanpa kontrol) memicu cacat fermented/stinker yang menurunkan harga mutu specialty.',
  },
  {
    id: 'fermentasi-honey-natural',
    category: 'fermentasi',
    title: 'Honey & Natural (Minim Air)',
    subtitle: 'Mempertahankan manis buah dan cocok untuk daerah hemat air pasca-panen.',
    targetSpec: 'Ketebalan jemur awal 2–3 cm · Balik tiap 2 jam siang hari',
    steps: [
      'Untuk Honey: kupas kulit luar saja, biarkan lendir (mucilage) menempel, lalu jemur tipis di para-para berlubang.',
      'Untuk Natural: sortasi petik merah ≥95%, jemur cherry utuh di atas jaring para-para setinggi 70–80 cm dari tanah.',
      'Tutup dengan terpal/plastik UV setiap pukul 16.00 atau saat RH >80% agar tidak lembap kembali.',
      'Hentikan penjemuran setelah kadar air biji stabil di 11,5–12,5% (biji bunyi nyaring & tidak penyok digigit).',
    ],
    warningNote: 'Jangan menjemur langsung di atas tanah/plastik kedap air tanpa ventilasi karena memicu jamur okratoksin (OTA).',
  },
  {
    id: 'semprot-sop',
    category: 'semprot',
    title: 'SOP Kalibrasi Alat Semprot Punggung (Knapsack)',
    subtitle: 'Menjamin dosis hayati/fungisida tepat sasaran dan tidak boros bahan.',
    targetSpec: 'Volume semprot standar kopi: 400–600 L/ha',
    steps: [
      'Isi tangki dengan air bersih (mis. 5 liter) dan gunakan nozel kipas/kerucut seragam.',
      'Berjalan dengan kecepatan konstan di jalur uji sepanjang 20 meter sambil mengukur lebar semprot (mis. 1,5 m).',
      'Ukur sisa air di tangki untuk menghitung volume air yang habis di area uji tersebut.',
      'Masukkan angka ke kalkulator di bawah untuk mendapatkan kebutuhan L/ha dan jumlah tangki per hektare.',
    ],
    warningNote: 'Selalu gunakan APD lengkap (masker, sarung tangan, baju lengan panjang) dan semprot pagi hari (<09.30) searah angin.',
  },
];

export interface SprayerCalibrationInput {
  tankLiters: number;
  nozzleWidthM: number;
  testDistanceM: number;
  usedWaterLiters: number;
  areaHa?: number;
}

export interface SprayerCalibrationResult {
  testAreaM2: number;
  volumeLitersPerHa: number;
  tanksPerHa: number;
  totalWaterForBlockLiters: number;
  tanksForBlock: number;
  advisory: string;
}

export function calculateSprayerCalibration(
  input: SprayerCalibrationInput
): SprayerCalibrationResult | null {
  if (
    !Number.isFinite(input.tankLiters) ||
    !Number.isFinite(input.nozzleWidthM) ||
    !Number.isFinite(input.testDistanceM) ||
    !Number.isFinite(input.usedWaterLiters) ||
    input.tankLiters <= 0 ||
    input.nozzleWidthM <= 0 ||
    input.testDistanceM <= 0 ||
    input.usedWaterLiters <= 0
  ) {
    return null;
  }

  const testAreaM2 = Number((input.nozzleWidthM * input.testDistanceM).toFixed(2));
  const volumeLitersPerHa = Number(((input.usedWaterLiters / testAreaM2) * 10000).toFixed(0));
  const tanksPerHa = Number((volumeLitersPerHa / input.tankLiters).toFixed(1));
  const safeArea = input.areaHa && input.areaHa > 0 ? input.areaHa : 1;
  const totalWaterForBlockLiters = Number((volumeLitersPerHa * safeArea).toFixed(0));
  const tanksForBlock = Number((totalWaterForBlockLiters / input.tankLiters).toFixed(1));

  let advisory = 'Ideal untuk aplikasi merata tajuk kopi produktif (400–600 L/ha).';
  if (volumeLitersPerHa < 350) {
    advisory = 'Volume terlalu rendah (<350 L/ha): perlambat langkah atau perbesar lubang nozel agar cakupan daun merata.';
  } else if (volumeLitersPerHa > 700) {
    advisory = 'Volume berlebih (>700 L/ha): percepat langkah atau gunakan nozel lebih halus untuk mencegah tetesan (run-off).';
  }

  return {
    testAreaM2,
    volumeLitersPerHa,
    tanksPerHa,
    totalWaterForBlockLiters,
    tanksForBlock,
    advisory,
  };
}
