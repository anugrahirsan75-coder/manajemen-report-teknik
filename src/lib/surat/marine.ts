/**
 * Bagian bersama surat MARINE SUPERINTENDENT — perpanjangan sertifikat kapal ke
 * BKI, KSOP/UPP, dan Balai Kekarantinaan Kesehatan.
 *
 * Acuan: surat yang sudah terbit dari cabang (OP.003/00872 s.d. 00902/XI/ASDP-TTE/2026).
 * Semua memakai kode klasifikasi OP.003 dan ditandatangani General Manager.
 */
import { Isian, DataSurat } from "./types";
import { KAPAL_SURAT, namaKapalSurat } from "./format";
import { b, esc } from "./htmlHelpers";

export const KELOMPOK_MS = "Surat Marine Superintendent";

/** kode klasifikasi surat sertifikat kapal di e-office cabang */
export const KODE_MS = "OP.003";

export const INSTANSI_STATUTORI = [
  "Kepala Kesyahbandaran dan Otoritas Pelabuhan Kelas II Ternate",
  "Kepala Unit Penyelenggara Pelabuhan Kelas II Babang",
];

export const CABANG_BKI = ["Bitung", "Sorong", "Ambon", "Ternate"];

/**
 * Isian lintasan dipisah komersil dan perintis.
 *
 * Satu kapal bisa melayani keduanya (surat Gorango: komersil Bastiong – Sofifi
 * dst. "serta Lintasan Penyeberangan Perintis Bastiong – Batang Dua"), jadi
 * keduanya tidak bisa diwakili satu pilihan jenis.
 */
export const ISIAN_LINTASAN: Isian[] = [
  {
    id: "lintasanKomersil", label: "Lintasan komersil", jenis: "daftar-teks",
    petunjuk: "Satu lintasan per baris. Kosongkan bila kapal hanya melayani perintis.",
    contoh: "Bastiong - Sofifi", kolomBorang: 2,
  },
  {
    id: "lintasanPerintis", label: "Lintasan perintis", jenis: "daftar-teks",
    petunjuk: "Satu lintasan per baris. Kosongkan bila kapal hanya melayani komersil.",
    contoh: "Babang - Madapolo", kolomBorang: 2,
  },
];

/**
 * ["a","b","c"] -> "a, b dan c" — tanpa koma sebelum "dan", seperti surat
 * sertifikat yang sudah terbit ("SKKP, SNPP dan AFS"). `rangkai` di format.ts
 * memberi koma sebelum penghubung dan dipakai surat lain, jadi tidak diubah.
 */
export function gabungDan(daftar: string[]): string {
  const isi = daftar.map((s) => s.trim()).filter(Boolean);
  if (isi.length <= 1) return isi[0] || "";
  return `${isi.slice(0, -1).join(", ")} dan ${isi[isi.length - 1]}`;
}

const daftar = (v: unknown) => ((v as string[]) || []).map((x) => String(x || "").trim()).filter(Boolean);

/**
 * "Penyeberangan Komersil Bastiong - Sofifi, Bastiong - Sidangoli dan Bastiong - Rum
 *  serta Lintasan Penyeberangan Perintis Bastiong - Batang Dua"
 */
export function kalimatLintasan(d: DataSurat): string {
  const kom = daftar(d.lintasanKomersil).map(esc);
  const per = daftar(d.lintasanPerintis).map(esc);
  const bagian: string[] = [];
  if (kom.length) bagian.push(`Penyeberangan Komersil ${gabungDan(kom)}`);
  if (per.length) bagian.push(`${kom.length ? "Lintasan " : ""}Penyeberangan Perintis ${gabungDan(per)}`);
  return bagian.join(" serta ");
}

export const lintasanTerisi = (d: DataSurat) =>
  daftar(d.lintasanKomersil).length + daftar(d.lintasanPerintis).length > 0;

export const ISIAN_KAPAL: Isian = {
  id: "kapal", label: "Nama kapal", jenis: "pilih", pilihan: KAPAL_SURAT, bebas: true, wajib: true, kolomBorang: 2,
};

export const ISIAN_REGISTER: Isian[] = [
  { id: "noRegister", label: "Nomor register", jenis: "teks", wajib: true, contoh: "1998 Ba No 1462/L", kolomBorang: 2 },
  { id: "imo", label: "Nomor IMO", jenis: "teks", wajib: true, contoh: "8872679", kolomBorang: 2 },
];

/** sub-butir data kapal: Nama Kapal / Nomor Register / Nomor IMO */
export const subDataKapal = (kapal: string, d: DataSurat) => [
  `Nama Kapal : ${esc(kapal)};`,
  `Nomor Register : ${esc(d.noRegister || "")};`,
  `Nomor IMO : ${esc(d.imo || "")}.`,
];

export const kapalDari = (d: DataSurat) => namaKapalSurat(String(d.kapal || ""));

/** "Sertifikat Keselamatan Kapal Penumpang (SKKP)" -> "SKKP"; tanpa kurung -> nama utuh */
export const singkatan = (jenis: string) => {
  const m = /\(([^)]+)\)\s*$/.exec(jenis.trim());
  return m ? m[1].trim() : jenis.trim();
};

export const PENUTUP_PERKENAAN = "Demikian disampaikan atas perkenaan Bapak, kami ucapkan terima kasih.";

/** tanggal tebal seperti surat yang sudah terbit */
export const tebal = (s: string) => b(esc(s));
