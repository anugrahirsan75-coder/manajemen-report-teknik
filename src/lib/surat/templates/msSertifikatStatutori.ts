/**
 * MARINE SUPERINTENDENT — Permohonan Perpanjangan Sertifikat Statutori (SKKP,
 * SNPP, AFS, dst.) ke KSOP / UPP.
 *
 * Acuan satu sertifikat per surat: OP.003/00876, 00882, 00883/XI/ASDP-TTE/2026
 * (KMP. Lema ke KSOP Ternate). Acuan banyak sertifikat dalam satu surat:
 * OP.003/00872/XI/ASDP-TTE/2026 (KMP. Pulau Sagori ke UPP Babang). Bentuknya
 * dipilih sendiri dari jumlah baris tabel sertifikat.
 */
import { TemplateSurat } from "../types";
import { tanggalSurat } from "../format";
import { ButirSurat, b, bungkus, esc, suratBernomor } from "../htmlHelpers";
import {
  INSTANSI_STATUTORI, ISIAN_KAPAL, ISIAN_LINTASAN, KELOMPOK_MS, KODE_MS, PENUTUP_PERKENAAN,
  gabungDan, kalimatLintasan, kapalDari, lintasanTerisi, singkatan,
} from "../marine";

export const SERTIFIKAT_STATUTORI = [
  "Sertifikat Keselamatan Kapal Penumpang (SKKP)",
  "Sertifikat Keselamatan Kapal Penyeberangan",
  "Sertifikat Nasional Pencegahan Pencemaran Dari Kapal (SNPP)",
  "Sertifikat Nasional Sistem Anti Teritip (AFS)",
  "Sertifikat Nasional Garis Muat",
  "Sertifikat Keselamatan Radio",
];

type Baris = { jenis?: string; nomor?: string; terbit?: string; berakhir?: string };
const barisTerisi = (v: unknown): Baris[] =>
  ((v as Baris[]) || []).filter((r) => String(r?.jenis || "").trim());

/** "SKKP, SNPP dan AFS" */
const daftarSingkat = (rows: Baris[]) => gabungDan(rows.map((r) => singkatan(String(r.jenis))));

/** tanggal berakhir paling awal — dipakai di perihal "Expired ..." */
const berakhirAwal = (rows: Baris[]) =>
  rows.map((r) => String(r.berakhir || "")).filter(Boolean).sort()[0] || "";

export const msSertifikatStatutori: TemplateSurat = {
  id: "ms-sertifikat-statutori",
  kelompok: KELOMPOK_MS,
  kodeSurat: KODE_MS,
  penandaAwal: "Erlisetya Wahyudi",
  nama: "Perpanjangan Sertifikat Statutori — SKKP, SNPP, AFS (KSOP/UPP)",
  perihal: "Permohonan Perpanjangan Sertifikat {kapal} Expired …",
  perihalDari: (d) => {
    const rows = barisTerisi(d.sertifikat);
    if (!rows.length) return "";
    const tgl = tanggalSurat(berakhirAwal(rows));
    const kapal = kapalDari(d);
    if (rows.length === 1) return `Permohonan Perpanjangan ${String(rows[0].jenis).trim()} ${kapal}${tgl ? ` Expired ${tgl}` : ""}`;
    return `Permohonan Perpanjangan Sertifikat ${daftarSingkat(rows)} ${kapal}${tgl ? ` yang akan jatuh tempo pada ${tgl}` : ""}`;
  },
  tujuan: "{instansi} — {kotaTujuan}",
  deskripsi: "Sertifikat statutori yang akan berakhir — satu atau beberapa sekaligus dalam satu surat ke KSOP atau UPP.",
  ikon: "🛟",
  isian: [
    ISIAN_KAPAL,
    { id: "kotaTujuan", label: "Kota tujuan (Di—)", jenis: "teks", awal: "Ternate", wajib: true, kolomBorang: 2 },
    { id: "instansi", label: "Kepada", jenis: "pilih", pilihan: INSTANSI_STATUTORI, awal: INSTANSI_STATUTORI[0], bebas: true, wajib: true },
    {
      id: "sertifikat", label: "Sertifikat yang diperpanjang", jenis: "tabel", wajib: true,
      petunjuk: "Satu baris satu sertifikat. Lebih dari satu baris = satu surat untuk beberapa sertifikat sekaligus.",
      bacaBerkas: false,
      kolom: [
        {
          id: "jenis", label: "Jenis sertifikat", jenis: "teks", lebar: "38%",
          saran: SERTIFIKAT_STATUTORI.map((x) => ({ nilai: x, label: x })),
        },
        { id: "nomor", label: "Nomor", jenis: "teks", lebar: "26%" },
        { id: "terbit", label: "Tanggal terbit", jenis: "tanggal", lebar: "18%" },
        { id: "berakhir", label: "Berakhir", jenis: "tanggal", lebar: "18%" },
      ],
    },
    ...ISIAN_LINTASAN,
  ],

  periksa: (d) => {
    const out: string[] = [];
    if (!lintasanTerisi(d)) out.push("Isi minimal satu lintasan (komersil atau perintis).");
    barisTerisi(d.sertifikat).forEach((r, i) => {
      if (!String(r.nomor || "").trim() || !r.berakhir) out.push(`Sertifikat baris ${i + 1}: nomor dan tanggal berakhir wajib diisi.`);
    });
    return out;
  },

  generate(d) {
    const kapal = kapalDari(d);
    const rows = barisTerisi(d.sertifikat);
    const lintasan = b(kalimatLintasan(d));
    const kalimat = (r: Baris) =>
      `${esc(r.jenis)} ${esc(kapal)} nomor : ${b(esc(r.nomor || ""))}`
      + `${r.terbit ? ` tanggal ${esc(tanggalSurat(String(r.terbit)))}` : ""} dimana masa berlaku sertifikat akan berakhir `
      + `pada tanggal ${b(`${esc(tanggalSurat(String(r.berakhir || "")))} (copy sertifikat terlampir)`)}`;

    let butir: ButirSurat[];
    if (rows.length <= 1) {
      const r = rows[0] || {};
      butir = [
        { teks: `Memperhatikan ${kalimat(r)}.` },
        {
          teks: `Terkait butir 1 (Satu) tersebut di atas, sehubungan dengan akan berakhirnya ${esc(r.jenis || "")} `
            + `${esc(kapal)} pada tanggal ${b(esc(tanggalSurat(String(r.berakhir || ""))))} dan guna mendukung kelancaran `
            + `operasional kapal di lintasan ${lintasan}, bersama ini kami mengajukan permohonan perpanjangan `
            + `${esc(r.jenis || "")} ${esc(kapal)}.`,
        },
        { teks: PENUTUP_PERKENAAN },
      ];
    } else {
      butir = [
        { teks: "Memperhatikan :", sub: rows.map((r, i) => `${kalimat(r)}${i === rows.length - 1 ? "." : ";"}`) },
        {
          teks: `Terkait butir 1 (Satu) tersebut di atas, sehubungan dengan akan berakhirnya sertifikat `
            + `${b(esc(daftarSingkat(rows)))} ${esc(kapal)}, bersama ini kami mengajukan permohonan perpanjangan `
            + `sertifikat kapal tersebut, guna mendukung kelancaran operasional kapal di lintasan ${lintasan}.`,
        },
        { teks: PENUTUP_PERKENAAN },
      ];
    }
    return bungkus(suratBernomor(butir));
  },
};
