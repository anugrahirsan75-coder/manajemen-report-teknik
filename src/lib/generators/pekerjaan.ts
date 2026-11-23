import { ProjectData, PekerjaanItem } from "../types";

export const modeFull = (m: "GO" | "TO") => (m === "GO" ? "General Overhoul" : "Top Overhoul");

// pekerjaan mesin dinamis sesuai pilihan GO/TO + nama ME/AE.
// "\n" = pindah baris di Excel (BA & Lampiran); di pratinjau HTML tampil sebagai spasi.
export function pekerjaanMesinDinamis(d: ProjectData): PekerjaanItem[] {
  return [
    { no: "1", uraian: `${modeFull(d.mesinME)} Mesin Induk Kiri/Kanan\nM/E ${d.namaME}`, qty: 2, satuan: "Unit", hasil: "100%", ket: "Selesai" },
    { no: "2", uraian: `${modeFull(d.mesinAE)} Mesin Bantu Kiri/Kanan\nAE I dan II : ${d.namaAE}`, qty: 2, satuan: "Unit", hasil: "100%", ket: "Selesai" },
    { no: "3", uraian: "Pengecetan seluruh area kamar mesin", qty: 1, satuan: "Ls", hasil: "100%", ket: "Selesai" },
  ];
}

/** Pecah uraian jadi baris paling panjang `lebar` karakter; "\n" memaksa pindah baris. */
export function bungkusUraian(s: string, lebar = 56): string[] {
  const out: string[] = [];
  for (const para of String(s ?? "").split(/\r?\n/)) {
    let line = "";
    for (const w of para.split(/\s+/).filter(Boolean)) {
      if (line && (line + " " + w).length > lebar) { out.push(line); line = w; }
      else line = line ? `${line} ${w}` : w;
    }
    if (line) out.push(line);
  }
  return out.length ? out : [""];
}

/**
 * Jabatan crew sering ditulis berakhiran nama kapal ("KKM/MASINIS I PORTLINK VIII").
 * Judul Daftar Perhitungan sudah menyebut kapalnya, jadi akhiran itu dibuang supaya
 * muat di kolomnya. Jabatan yang tidak berakhiran nama kapal dibiarkan.
 */
export function jabatanTanpaKapal(jabatan: string, namaKapal: string): string {
  const j = (jabatan || "").trim();
  const inti = (namaKapal || "").replace(/^\s*(KMP|KM|KMC)\.?\s*/i, "").trim();
  if (!inti) return j;
  const pola = inti.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const hasil = j.replace(new RegExp(`\\s+(?:(?:KMP|KM|KMC)\\.?\\s*)?${pola}$`, "i"), "").trim();
  return hasil || j;
}
