/**
 * Simpan berkas Excel SPPBJ ke Google Drive lewat Apps Script REKAP yang sama
 * dengan sinkron spreadsheet (REKAP_GAS_URL + REKAP_GAS_SECRET). Hanya dipakai
 * kode server: SECRET tidak boleh sampai ke peramban atau ke berkas Excel.
 *
 * Folder tujuan tidak dikirim dari sini. Skrip memakai folder yang ia simpan
 * sendiri (Script Properties "SPPBJ_FOLDER_ID", dibuat otomatis bila kosong),
 * lalu subfolder tahun dan bulan dari tanggal SPPBJ. Jadi pemegang SECRET pun
 * tidak bisa menyuruh skrip menulis ke folder lain.
 */
import { BerkasExcel } from "./types";

/** batas berkas yang diterima; satu permintaan ke hosting dibatasi ±4,5 MB */
export const MAKS_BYTE_EXCEL = 3_200_000;
const TENGGANG_GAS_MS = 45_000;
const JENIS_JAWAB = "berkasSppbj";

export const PESAN_GAS_LAMA =
  "Apps Script rekap belum diperbarui ke versi yang menyimpan Excel ke Drive " +
  "(tempel kode docs/rekap-apps-script.gs terbaru, lalu Deploy -> Kelola deployment -> Versi baru).";

const MIME: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
  xls: "application/vnd.ms-excel",
};

export const ekstensiExcel = (nama: string) => {
  const m = /\.(xlsx|xlsm|xls)$/i.exec(nama || "");
  return m ? m[1].toLowerCase() : "";
};

/** "Pengadaan Filter: Mesin/Kapal" -> "Pengadaan Filter Mesin Kapal" */
export const namaBerkasAman = (nama: string, ext: string) => {
  const dasar = String(nama || "")
    .replace(/\.(xlsx|xlsm|xls)$/i, "")
    .replace(/[\\/:*?"<>|\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 110) || "SPPBJ";
  return `${dasar}.${ext}`;
};

export type HasilDrive =
  | { ok: true; berkas: BerkasExcel }
  | { ok: false; error: string; gasLama?: boolean };

export async function simpanExcelKeDrive(o: {
  /** nama berkas asli atau nama pengadaan; ekstensinya ikut dipakai */
  nama: string;
  data: ArrayBuffer | Uint8Array | string; // string = base64
  /** yyyy-mm-dd, menentukan subfolder tahun & bulan */
  tanggal?: string;
}): Promise<HasilDrive> {
  const url = process.env.REKAP_GAS_URL;
  if (!url) return { ok: false, error: "REKAP_GAS_URL belum diset, Excel tidak disimpan ke Drive." };
  const ext = ekstensiExcel(o.nama) || "xlsx";
  const base64 = typeof o.data === "string"
    ? o.data.replace(/[^A-Za-z0-9+/=]/g, "")
    : Buffer.from(o.data instanceof Uint8Array ? o.data : new Uint8Array(o.data)).toString("base64");
  if (!base64) return { ok: false, error: "Berkas Excel kosong." };
  if (base64.length * 0.75 > MAKS_BYTE_EXCEL) {
    return { ok: false, error: "Berkas Excel lebih dari 3 MB, tidak disimpan ke Drive. Unggah manual dari daftar SPPBJ." };
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: process.env.REKAP_GAS_SECRET || "",
        aksi: "berkasSppbj",
        namaBerkas: namaBerkasAman(o.nama, ext),
        mime: MIME[ext] || MIME.xlsx,
        tanggal: String(o.tanggal || "").slice(0, 10),
        data: base64,
      }),
      redirect: "follow",
      signal: AbortSignal.timeout(TENGGANG_GAS_MS),
      cache: "no-store",
    });
    const teks = await res.text();
    let h: any = null;
    try { h = JSON.parse(teks); } catch { /* halaman galat Google, bukan JSON */ }
    if (!h) return { ok: false, error: "Google Drive menjawab tidak utuh." };
    // skrip versi lama menjawab {ok:true, results:[]} karena aksinya tak dikenal
    if (h.jenis !== JENIS_JAWAB) {
      return { ok: false, gasLama: true, error: h.ok === false && h.error ? String(h.error) : PESAN_GAS_LAMA };
    }
    if (!h.ok || !h.url) return { ok: false, error: String(h.error || "Gagal menyimpan ke Drive.") };
    return {
      ok: true,
      berkas: {
        url: String(h.url),
        nama: h.nama ? String(h.nama) : undefined,
        fileId: h.fileId ? String(h.fileId) : undefined,
        folderUrl: h.folderUrl ? String(h.folderUrl) : undefined,
        waktu: new Date().toISOString(),
      },
    };
  } catch (e: any) {
    return { ok: false, error: e?.name === "TimeoutError" ? "Google Drive lambat menjawab." : (e?.message || "Gagal menyimpan ke Drive.") };
  }
}

/**
 * Perbarui satu baris spreadsheet REKAP SPPBJ (kolom FILE EXCEL ikut). Galat
 * di sini tidak menggagalkan penyimpanan: tautannya sudah aman di aplikasi.
 */
export async function perbaruiBarisRekap(daftar: Record<string, unknown>): Promise<string> {
  const url = process.env.REKAP_GAS_URL;
  if (!url) return "";
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: process.env.REKAP_GAS_SECRET || "", rows: [], daftar: [daftar] }),
      redirect: "follow",
      signal: AbortSignal.timeout(TENGGANG_GAS_MS),
      cache: "no-store",
    });
    const h: any = await res.json().catch(() => null);
    const d = Array.isArray(h?.daftar) ? h.daftar[0] : undefined;
    if (!d || d.error) return "REKAP SPPBJ belum diperbarui" + (d?.error ? ": " + d.error : "") + ".";
    return `REKAP SPPBJ: baris ${d.row} diperbarui.`;
  } catch {
    return "REKAP SPPBJ belum diperbarui.";
  }
}
