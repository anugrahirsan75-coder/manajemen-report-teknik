/**
 * Simpan berkas Excel SPPBJ ke Google Drive. Hanya dipakai kode server: SECRET
 * tidak boleh sampai ke peramban atau ke berkas Excel.
 *
 * Jalur utama: Apps Script penerima berkas kapal (LAPOR_GAS_URL) yang sudah
 * terpasang dan bisa menyimpan berkas ke jalur folder yang disebut aplikasi.
 * Excel masuk ke "SPPBJ EXCEL - ASDP CABANG TERNATE/<tahun>/<bulan>" di bawah
 * folder induk skrip itu. Nama folder dibentuk di sini dari tanggal SPPBJ,
 * bukan diterima dari luar, dan skripnya sendiri hanya menulis di bawah folder
 * induk yang ia kenal.
 *
 * Cadangan: Apps Script REKAP (REKAP_GAS_URL, aksi "berkasSppbj"), dipakai bila
 * LAPOR_GAS_URL tidak diset atau menolak berkasnya.
 */
import { BerkasExcel } from "./types";

/** batas berkas yang diterima; satu permintaan ke hosting dibatasi ±4,5 MB */
export const MAKS_BYTE_EXCEL = 3_200_000;
const TENGGANG_GAS_MS = 45_000;
/** folder SPPBJ di bawah folder induk Apps Script LAPOR */
const FOLDER_SPPBJ = "SPPBJ EXCEL - ASDP CABANG TERNATE";
const BULAN = ["JANUARI", "FEBRUARI", "MARET", "APRIL", "MEI", "JUNI", "JULI",
  "AGUSTUS", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER"];
/** Apps Script LAPOR memotong nama berkas di 80 karakter; ekstensi harus selamat */
const MAKS_NAMA_LAPOR = 80;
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
export const namaBerkasAman = (nama: string, ext: string, maks = 110) => {
  const dasar = String(nama || "")
    .replace(/\.(xlsx|xlsm|xls)$/i, "")
    .replace(/[\\/:*?"<>|\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maks)
    .trim() || "SPPBJ";
  return `${dasar}.${ext}`;
};

/** "2026-12-08" -> ["2026", "12. DESEMBER"]; tanggal tak terbaca -> ["TANPA TANGGAL"] */
export const jalurBulan = (tanggal?: string): string[] => {
  const m = /^(\d{4})-(\d{2})/.exec(String(tanggal || ""));
  const b = m ? Number(m[2]) : 0;
  if (!m || b < 1 || b > 12) return ["TANPA TANGGAL"];
  return [m[1], `${m[2]}. ${BULAN[b - 1]}`];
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
  const lapor = process.env.LAPOR_GAS_URL;
  const rekap = process.env.REKAP_GAS_URL;
  if (!lapor && !rekap) {
    return { ok: false, error: "LAPOR_GAS_URL / REKAP_GAS_URL belum diset, Excel tidak disimpan ke Drive." };
  }
  const ext = ekstensiExcel(o.nama) || "xlsx";
  const base64 = typeof o.data === "string"
    ? o.data.replace(/[^A-Za-z0-9+/=]/g, "")
    : Buffer.from(o.data instanceof Uint8Array ? o.data : new Uint8Array(o.data)).toString("base64");
  if (!base64) return { ok: false, error: "Berkas Excel kosong." };
  if (base64.length * 0.75 > MAKS_BYTE_EXCEL) {
    return { ok: false, error: "Berkas Excel lebih dari 3 MB, tidak disimpan ke Drive. Unggah manual dari daftar SPPBJ." };
  }
  const tanggal = String(o.tanggal || "").slice(0, 10);
  if (lapor) {
    const h = await lewatLapor(lapor, { nama: o.nama, ext, base64, tanggal });
    // Lambat menjawab berarti waktu permintaan hampir habis; jangan menunggu
    // skrip kedua. Penolakan yang jelas masih boleh dicoba lewat REKAP.
    if (h.ok || !rekap || h.lambat) return h.ok ? h : { ok: false, error: h.error };
    const r = await lewatRekap(rekap, { nama: o.nama, ext, base64, tanggal });
    return r.ok ? r : { ok: false, error: h.error };
  }
  return lewatRekap(rekap!, { nama: o.nama, ext, base64, tanggal });
}

type Kiriman = { nama: string; ext: string; base64: string; tanggal: string };

async function lewatLapor(url: string, k: Kiriman): Promise<
  { ok: true; berkas: BerkasExcel } | { ok: false; error: string; lambat?: boolean }
> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: process.env.LAPOR_GAS_SECRET || "",
        akar: "kapal",
        jalur: [FOLDER_SPPBJ, ...jalurBulan(k.tanggal)],
        namaBerkas: namaBerkasAman(k.nama, k.ext, MAKS_NAMA_LAPOR - k.ext.length - 1),
        namaApaAdanya: true,
        mime: MIME[k.ext] || MIME.xlsx,
        catatan: "SPPBJ dari aplikasi Manajemen Report Teknik",
        dataBase64: k.base64,
      }),
      redirect: "follow",
      signal: AbortSignal.timeout(TENGGANG_GAS_MS),
      cache: "no-store",
    });
    const teks = await res.text();
    let h: any = null;
    try { h = JSON.parse(teks); } catch { /* halaman galat Google, bukan JSON */ }
    if (!h) return { ok: false, error: "Google Drive menjawab tidak utuh." };
    if (!h.ok || !h.url) return { ok: false, error: String(h.error || "Gagal menyimpan ke Drive.") };
    return {
      ok: true,
      berkas: {
        url: String(h.url),
        nama: h.nama ? String(h.nama) : undefined,
        fileId: h.fileId ? String(h.fileId) : undefined,
        folderUrl: h.folder ? String(h.folder) : undefined,
        waktu: new Date().toISOString(),
      },
    };
  } catch (e: any) {
    const lambat = e?.name === "TimeoutError";
    return { ok: false, lambat, error: lambat ? "Google Drive lambat menjawab." : (e?.message || "Gagal menyimpan ke Drive.") };
  }
}

async function lewatRekap(url: string, k: Kiriman): Promise<HasilDrive> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: process.env.REKAP_GAS_SECRET || "",
        aksi: "berkasSppbj",
        namaBerkas: namaBerkasAman(k.nama, k.ext),
        mime: MIME[k.ext] || MIME.xlsx,
        tanggal: k.tanggal,
        data: k.base64,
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
