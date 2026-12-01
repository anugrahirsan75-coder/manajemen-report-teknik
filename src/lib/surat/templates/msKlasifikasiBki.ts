/**
 * MARINE SUPERINTENDENT — Permohonan Perpanjangan Sertifikat Klasifikasi Lambung
 * (Hull) dan Mesin (Machinery) ke BKI cabang.
 *
 * Acuan: OP.003/00889/XI/ASDP-TTE/2026 (KMP. Baronang, BKI Bitung) dan
 * OP.003/00893/XI/ASDP-TTE/2026 (KMP. Pulau Sagori, BKI Sorong).
 */
import { TemplateSurat } from "../types";
import { tanggalSurat } from "../format";
import { ButirSurat, PENUTUP_PERMOHONAN, b, bungkus, esc, suratBernomor } from "../htmlHelpers";
import {
  CABANG_BKI, ISIAN_KAPAL, ISIAN_LINTASAN, ISIAN_REGISTER, KELOMPOK_MS, KODE_MS,
  kalimatLintasan, kapalDari, lintasanTerisi, subDataKapal,
} from "../marine";

const PILIH = ["Lambung dan Mesin", "Lambung saja", "Mesin saja"];
const HULL = "Sertifikat Klasifikasi Lambung (Hull)";
const MESIN = "Sertifikat Klasifikasi Mesin (Machinery)";

const yangDipilih = (v: unknown) => {
  const t = String(v || PILIH[0]);
  return { hull: t !== "Mesin saja", mesin: t !== "Lambung saja" };
};

const namaSertifikat = (v: unknown) => {
  const s = yangDipilih(v);
  return [s.hull ? HULL : "", s.mesin ? MESIN : ""].filter(Boolean).join(" dan ");
};

export const msKlasifikasiBki: TemplateSurat = {
  id: "ms-klasifikasi-bki",
  kelompok: KELOMPOK_MS,
  kodeSurat: KODE_MS,
  penandaAwal: "Erlisetya Wahyudi",
  nama: "Perpanjangan Sertifikat Klasifikasi Lambung & Mesin (BKI)",
  perihal: "Permohonan Perpanjangan Sertifikat Klasifikasi Lambung (Hull) dan Sertifikat Klasifikasi Mesin (Machinery) {kapal}",
  perihalDari: (d) => `Permohonan Perpanjangan ${namaSertifikat(d.sertifikat)} ${kapalDari(d)}`,
  tujuan: "Kepala Cabang PT. Biro Klasifikasi Indonesia (Persero) Cabang {cabangBki} — {cabangBki}",
  deskripsi: "Sertifikat class lambung dan/atau mesin yang akan berakhir, dengan data kapal, lintasan, dan lampiran sertifikat lama.",
  ikon: "⚓",
  isian: [
    ISIAN_KAPAL,
    { id: "cabangBki", label: "BKI cabang", jenis: "pilih", pilihan: CABANG_BKI, bebas: true, wajib: true, kolomBorang: 2 },
    { id: "sertifikat", label: "Sertifikat yang diperpanjang", jenis: "pilih", pilihan: PILIH, awal: PILIH[0], wajib: true },
    {
      id: "noHull", label: "Nomor sertifikat lambung (Hull)", jenis: "teks", contoh: "00180-BT/B1.S/2025-Perp.2",
      kolomBorang: 2, wajib: true, tampilBila: (d) => yangDipilih(d.sertifikat).hull,
    },
    {
      id: "tglHull", label: "Lambung berakhir tanggal", jenis: "tanggal", kolomBorang: 2, wajib: true,
      tampilBila: (d) => yangDipilih(d.sertifikat).hull,
    },
    {
      id: "noMesin", label: "Nomor sertifikat mesin (Machinery)", jenis: "teks", contoh: "00180-BT/B1.S/2025-Perp.2",
      petunjuk: "Sering sama dengan nomor sertifikat lambung.", kolomBorang: 2, wajib: true,
      tampilBila: (d) => yangDipilih(d.sertifikat).mesin,
    },
    {
      id: "tglMesin", label: "Mesin berakhir tanggal", jenis: "tanggal", kolomBorang: 2, wajib: true,
      tampilBila: (d) => yangDipilih(d.sertifikat).mesin,
    },
    ...ISIAN_REGISTER,
    ...ISIAN_LINTASAN,
  ],

  periksa: (d) => (lintasanTerisi(d) ? [] : ["Isi minimal satu lintasan (komersil atau perintis)."]),

  generate(d) {
    const kapal = kapalDari(d);
    const s = yangDipilih(d.sertifikat);
    const nama = namaSertifikat(d.sertifikat);
    const kalimat = (jenis: string, no: unknown, tgl: unknown) =>
      `${esc(jenis)} ${esc(kapal)} Nomor ${b(esc(no || ""))}, yang masa berlakunya berakhir pada tanggal `
      + `${b(esc(tanggalSurat(String(tgl || ""))))}.`;
    const dasar = [
      s.hull ? kalimat(HULL, d.noHull, d.tglHull) : "",
      s.mesin ? kalimat(MESIN, d.noMesin, d.tglMesin) : "",
    ].filter(Boolean);

    const butir: ButirSurat[] = [
      dasar.length > 1 ? { teks: "Mendasari :", sub: dasar } : { teks: `Mendasari ${dasar[0] || ""}` },
      {
        teks: `Terkait butir 1 (satu) di atas, serta guna mendukung kelancaran operasional ${esc(kapal)} pada lintasan `
          + `${b(kalimatLintasan(d))}, bersama ini kami mengajukan permohonan ${b(`Perpanjangan ${esc(nama)} ${esc(kapal)}`)} `
          + `dengan data sebagai berikut :`,
        sub: subDataKapal(kapal, d),
      },
      {
        // kalimat mengikuti surat yang sudah terbit
        teks: `Sebagai bahan pertimbangan, bersama ini kami lampirkan ${esc(nama)} yang mati masa berlakunya.`,
      },
      { teks: PENUTUP_PERMOHONAN },
    ];
    return bungkus(suratBernomor(butir));
  },
};
