/**
 * Menulis foto dokumentasi ke berkas .xlsx Log Status Temuan MS di Drive.
 *
 * Alurnya:
 *   1. unduh berkas ASLI (bukan hasil konversi) lewat link bersama;
 *   2. sisipkan foto di XML mentahnya (sisipFoto.ts);
 *   3. minta "sesi unggah" ke Apps Script milik pemilik berkas — skrip itu
 *      hanya boleh menyentuh SATU berkas, yang ID-nya dipasang sekali saat
 *      pemasangan — lalu kirim berkas baru langsung ke Drive. ID dan tautan
 *      berkas tidak berubah; Drive menyimpan versi lamanya di riwayat versi.
 *
 * Berkasnya puluhan MB, jadi foto yang masuk berdekatan dikumpulkan dan ditulis
 * dalam SATU kali unduh-unggah. Sebelum menimpa, tanggal ubah berkas dicek dua
 * kali: bila ada orang menyunting spreadsheet di tengah proses, penulisan
 * diulang dari unduhan baru, bukan menimpa suntingan orang itu.
 */
import { sisipFoto } from "./sisipFoto";
import { idSpreadsheet } from "./tarik";
import { bacaFotoXlsx, isiCacheFoto } from "./foto";

const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const konfigGas = () => ({
  url: (process.env.LOG_MS_GAS_URL || "").trim(),
  secret: (process.env.LOG_MS_GAS_SECRET || "").trim(),
});
export const bisaTulis = () => {
  const g = konfigGas();
  return !!(g.url && g.secret && idSpreadsheet());
};

async function panggil(aksi: string, tambahan: Record<string, unknown> = {}): Promise<any> {
  const g = konfigGas();
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 30_000);
  try {
    const r = await fetch(g.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ aksi, secret: g.secret, ...tambahan }),
      redirect: "follow",
      cache: "no-store",
      signal: ctl.signal,
    });
    const teks = await r.text();
    let j: any;
    try { j = JSON.parse(teks); } catch { throw new Error(`Apps Script membalas bukan JSON (HTTP ${r.status})`); }
    if (!j.ok) throw new Error(`Apps Script: ${j.error || "gagal"}`);
    return j;
  } finally {
    clearTimeout(t);
  }
}

let terpasang = false;
async function pastikanTerpasang() {
  if (terpasang) return;
  await panggil("pasang", { fileId: idSpreadsheet() });
  terpasang = true;
}

async function unduhAsli(): Promise<Buffer> {
  const id = idSpreadsheet();
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 120_000);
  try {
    const r = await fetch(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`, {
      headers: { "user-agent": "Mozilla/5.0" }, redirect: "follow", cache: "no-store", signal: ctl.signal,
    });
    if (!r.ok) throw new Error(`Unduh berkas gagal (HTTP ${r.status})`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf[0] !== 0x50 || buf[1] !== 0x4b) throw new Error("Berkas yang terunduh bukan .xlsx — pastikan spreadsheet dibagikan 'siapa saja yang memiliki link'");
    return buf;
  } finally {
    clearTimeout(t);
  }
}

export interface FotoMasuk {
  lembar: string;
  barisKe: number;
  gambar: Buffer;
  ekstensi: "jpg" | "png";
  w: number;
  h: number;
}
export interface FotoTertulis { id: string; lembar: string; barisKe: number; urutan: number }

interface Tugas { foto: FotoMasuk[]; selesai: (h: FotoTertulis[]) => void; gagal: (e: unknown) => void }
const antrean: Tugas[] = [];
let sibuk = false;

/** tulis satu atau beberapa foto; permintaan yang datang berdekatan digabung */
export function tulisFoto(foto: FotoMasuk[]): Promise<FotoTertulis[]> {
  return new Promise((selesai, gagal) => {
    antrean.push({ foto, selesai, gagal });
    if (!sibuk) void kerjakan();
  });
}

async function kerjakan() {
  sibuk = true;
  try {
    while (antrean.length) {
      // tunggu sebentar supaya foto yang dipilih bersamaan ikut satu putaran
      await new Promise((r) => setTimeout(r, 1500));
      const kelompok = antrean.splice(0, antrean.length);
      try {
        const hasil = await satuPutaran(kelompok.flatMap((k) => k.foto));
        let i = 0;
        kelompok.forEach((k) => { k.selesai(hasil.slice(i, i + k.foto.length)); i += k.foto.length; });
      } catch (e) {
        kelompok.forEach((k) => k.gagal(e));
      }
    }
  } finally {
    sibuk = false;
  }
}

async function satuPutaran(semua: FotoMasuk[]): Promise<FotoTertulis[]> {
  await pastikanTerpasang();
  for (let coba = 1; coba <= 3; coba++) {
    const sebelum = await panggil("info");
    let buf = await unduhAsli();
    const hasil: FotoTertulis[] = [];
    for (const f of semua) {
      const h = sisipFoto(buf, f);
      buf = h.buf;
      hasil.push({ id: h.id, lembar: f.lembar, barisKe: f.barisKe, urutan: h.urutan });
    }
    const sesudah = await panggil("info");
    if (sesudah.diubah !== sebelum.diubah) {
      if (coba < 3) continue;                       // ada yang menyunting di tengah jalan: ulangi dari berkas baru
      throw new Error("Spreadsheet sedang disunting orang lain — coba lagi sebentar lagi");
    }
    const sesi = await panggil("sesi");
    const r = await fetch(String(sesi.url), {
      method: "PUT",
      headers: { "content-type": MIME_XLSX, "content-length": String(buf.length) },
      body: new Uint8Array(buf),
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`Unggah ke Drive gagal (HTTP ${r.status}): ${(await r.text()).slice(0, 200)}`);
    // foto langsung terbaca dari berkas yang baru ditulis, tanpa unduh ulang 40-an MB
    isiCacheFoto(bacaFotoXlsx(buf));
    return hasil;
  }
  throw new Error("Gagal menulis foto");
}
