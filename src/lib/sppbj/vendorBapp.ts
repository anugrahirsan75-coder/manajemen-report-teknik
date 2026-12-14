import seedScm from "../scm/vendorSeed.json";
import { VENDOR_DB } from "./db";

/**
 * Penandatangan pihak vendor di BAPP, dicari dari nama vendor SPBJ.
 *
 * Sumber pertama daftar vendor SCM (kolom pimpinan, salinan sheet DATA VENDOR
 * tim SCM), lalu DATABASE lama di templat SPPBJ. Nama vendor sering ditulis
 * beda gaya ("PT. X" / "PT X" / "Koperasi Karyawan" / "KOPKAR"), jadi dicocokkan
 * setelah dinormalkan. Tidak ketemu = null; BAPP lalu memakai titik-titik.
 */
const norm = (s: string) =>
  (s || "").toUpperCase()
    .replace(/KOPERASI\s+KARYAWAN/g, "KOPKAR")
    .replace(/\b(PT|CV|UD|TB|PD)\b\.?/g, " ")
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ").trim();

type Calon = { nama: string; pimpinan: string; jabatan: string };
const CALON: Calon[] = [
  ...(seedScm as { nama: string; pimpinan?: string; jabatan?: string }[])
    .filter((v) => v.nama && v.pimpinan)
    .map((v) => ({ nama: v.nama, pimpinan: v.pimpinan || "", jabatan: v.jabatan || "Direktur" })),
  ...VENDOR_DB.filter((v) => v.direktur).map((v) => ({ nama: v.nama, pimpinan: v.direktur, jabatan: "Direktur" })),
];

export function pimpinanVendor(nama?: string): Calon | null {
  const n = norm(nama || "");
  if (n.length < 3) return null;
  const persis = CALON.find((c) => norm(c.nama) === n);
  if (persis) return persis;
  // salah satu memuat yang lain (mis. "MITRA SAMUDERA TEKNIKAL" vs "PT MITRA SAMUDERA TEKNIKAL INDONESIA")
  return CALON.find((c) => { const m = norm(c.nama); return m.length >= 6 && (m.includes(n) || n.includes(m)); }) || null;
}

/** nama vendor untuk pilihan isian: SCM dulu, lalu DATABASE lama, tanpa kembar */
export const DAFTAR_VENDOR: string[] = Array.from(new Map(CALON.map((c) => [norm(c.nama), c.nama])).values());
