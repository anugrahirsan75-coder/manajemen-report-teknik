/**
 * MARINE SUPERINTENDENT — Permohonan Perpanjangan Sertifikat Pengawasan
 * Obat-Obatan dan Sertifikat Bebas Tindakan Sanitasi Kapal ke Balai
 * Kekarantinaan Kesehatan.
 *
 * Acuan: OP.003/00902/XI/ASDP-TTE/2026 (KMP. Gorango).
 */
import { TemplateSurat } from "../types";
import { tanggalSurat } from "../format";
import { ButirSurat, PENUTUP_PERMOHONAN, b, bungkus, esc, suratBernomor } from "../htmlHelpers";
import {
  ISIAN_KAPAL, ISIAN_LINTASAN, ISIAN_REGISTER, KELOMPOK_MS, KODE_MS,
  gabungDan, kalimatLintasan, kapalDari, lintasanTerisi, subDataKapal,
} from "../marine";

const SERTIFIKAT = ["Sertifikat Pengawasan Obat-Obatan", "Sertifikat Bebas Tindakan Sanitasi Kapal"];

const dipilih = (v: unknown) => {
  const x = ((v as string[]) || []).map((s) => String(s || "").trim()).filter(Boolean);
  return x.length ? x : SERTIFIKAT;
};

export const msSanitasiKapal: TemplateSurat = {
  id: "ms-sanitasi-kapal",
  kelompok: KELOMPOK_MS,
  kodeSurat: KODE_MS,
  penandaAwal: "Erlisetya Wahyudi",
  nama: "Perpanjangan Sertifikat Obat-Obatan & Bebas Sanitasi Kapal",
  perihal: "Permohonan Perpanjangan Masa Berlaku Sertifikat Pengawasan Obat-Obatan dan Sertifikat Bebas Tindakan Sanitasi Kapal {kapal}",
  perihalDari: (d) => {
    const tgl = tanggalSurat(String(d.tglBerakhir || ""));
    return `Permohonan Perpanjangan Masa Berlaku ${gabungDan(dipilih(d.sertifikat))} ${kapalDari(d)}`
      + `${tgl ? ` Exp ${tgl}` : ""}`;
  },
  tujuan: "Kepala Balai Kekarantinaan Kesehatan Kelas I Ternate — Ternate",
  deskripsi: "Sertifikat obat-obatan dan bebas tindakan sanitasi kapal yang akan berakhir, dengan data kapal dan lintasan.",
  ikon: "🩺",
  isian: [
    ISIAN_KAPAL,
    { id: "tglTerbit", label: "Tanggal terbit", jenis: "tanggal", wajib: true, kolomBorang: 2 },
    { id: "tglBerakhir", label: "Tanggal berakhir", jenis: "tanggal", wajib: true, kolomBorang: 2 },
    { id: "sertifikat", label: "Sertifikat", jenis: "daftar-centang", pilihan: SERTIFIKAT, awal: SERTIFIKAT, wajib: true },
    ...ISIAN_REGISTER,
    ...ISIAN_LINTASAN,
  ],

  periksa: (d) => (lintasanTerisi(d) ? [] : ["Isi minimal satu lintasan (komersil atau perintis)."]),

  generate(d) {
    const kapal = kapalDari(d);
    const nama = gabungDan(dipilih(d.sertifikat).map(esc));
    const butir: ButirSurat[] = [
      {
        teks: `Memperhatikan ${nama} ${esc(kapal)} tanggal ${esc(tanggalSurat(String(d.tglTerbit || "")))} dimana masa `
          + `berlaku sertifikat akan berakhir pada tanggal ${b(`${esc(tanggalSurat(String(d.tglBerakhir || "")))} (copy sertifikat terlampir)`)}.`,
      },
      {
        teks: `Terkait butir 1 (satu) di atas, serta guna mendukung kelancaran operasional ${esc(kapal)} pada lintasan `
          + `${b(kalimatLintasan(d))}, bersama ini kami mengajukan ${b(`Permohonan Perpanjangan ${nama} ${esc(kapal)}`)} `
          + `dengan data sebagai berikut :`,
        sub: subDataKapal(kapal, d),
      },
      { teks: PENUTUP_PERMOHONAN },
    ];
    return bungkus(suratBernomor(butir));
  },
};
