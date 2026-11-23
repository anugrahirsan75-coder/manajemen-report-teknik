import fs from "fs";
import path from "path";
import ExcelJS from "exceljs";
import { ProjectData, PekerjaanItem, formatNomorSpk } from "@/lib/types";
import { tanggalIndo, kalimatTanggal, terbilangRupiah } from "@/lib/format";
import { resolveFotoBuffer } from "@/lib/server/foto";
import { pekerjaanMesinDinamis, bungkusUraian, jabatanTanpaKapal } from "@/lib/generators/pekerjaan";

const tpl = (n: string) => path.join(process.cwd(), "templates", n);
const LOGO = path.join(process.cwd(), "templates", "logo_asdp.png");
const LOKASI_DOCKING_DEFAULT = "Bitung";

async function load(name: string): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(tpl(name));
  return wb;
}
async function out(wb: ExcelJS.Workbook): Promise<Buffer> {
  return Buffer.from(await wb.xlsx.writeBuffer());
}
function set(ws: ExcelJS.Worksheet, addr: string, val: any) {
  ws.getCell(addr).value = val;
}
// paksa semua kolom muat 1 halaman lebar (hindari tumpah ke kanan) + center horizontal.
// fitH=0 -> tinggi bebas (boleh multi halaman ke bawah); fitH=1 -> muat 1 halaman penuh.
function applyFit(ws: ExcelJS.Worksheet, fitH = 0) {
  ws.pageSetup = {
    ...ws.pageSetup,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: fitH,
    horizontalCentered: true,
  };
}

// sisip logo ASDP di pojok kiri atas (untuk file yang logonya hilang saat export)
function addLogo(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, w = 130, h = 88) {
  const id = wb.addImage({ buffer: fs.readFileSync(LOGO) as any, extension: "png" });
  ws.addImage(id, { tl: { col: 0.2, row: 0.1 }, ext: { width: w, height: h } });
}

// ---------- tabel pekerjaan (BA & Lampiran) ----------
// Isi tabel deck & mesin di template adalah teks tetap kapal Ro-Ro contoh; di sini
// ditulis ulang dari data supaya sama dengan pratinjau HTML (BADoc / LampiranDoc).
interface KolomTabel {
  no: string; teks: string; qty: string; sat: string; hasil?: string; ket?: string;
  akhir: string; // kolom terakhir tabel (gaya disalin A..akhir)
}
interface GayaTabel { awal: Record<string, any>; lanjut: Record<string, any>; tinggi?: number }
const salinGaya = (o: any) => JSON.parse(JSON.stringify(o || {}));
const hurufKolom = (akhir: string) =>
  Array.from({ length: akhir.charCodeAt(0) - 64 }, (_, i) => String.fromCharCode(65 + i));

/**
 * Gaya sel diambil dari item pertama template: baris awal item (angka, format %) dan
 * baris lanjutan (teks saja). Gaya baris template tidak seragam (mis. BA H15 tanpa
 * format %, B62 bergaris kanan), jadi semua baris tabel diberi gaya dari dua baris ini.
 */
function ambilGaya(ws: ExcelJS.Worksheet, rAwal: number, k: KolomTabel): GayaTabel {
  const g: GayaTabel = { awal: {}, lanjut: {}, tinggi: ws.getRow(rAwal + 1).height };
  for (const c of hurufKolom(k.akhir)) {
    g.awal[c] = salinGaya(ws.getCell(c + rAwal).style);
    g.lanjut[c] = salinGaya(ws.getCell(c + (rAwal + 1)).style);
  }
  g.awal[k.teks] = g.lanjut[k.teks]; // kolom uraian sama di semua baris
  return g;
}

/** Sisipkan n baris kosong sebelum baris `sebelum`; merge di bawahnya ikut bergeser. */
function sisipBaris(ws: ExcelJS.Worksheet, sebelum: number, n: number) {
  if (n <= 0) return;
  // spliceRows exceljs tidak memindahkan daftar merge -> lepas dulu, pasang ulang sesudahnya
  const geser: string[] = [];
  for (const m of ((ws.model as any).merges || []) as string[]) {
    const p = m.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
    if (!p) continue;
    const top = +p[2], bot = +p[4];
    if (bot < sebelum) continue;
    ws.unMergeCells(m);
    geser.push(`${p[1]}${top >= sebelum ? top + n : top}:${p[3]}${bot + n}`);
  }
  ws.spliceRows(sebelum, 0, ...Array.from({ length: n }, () => [] as any[]));
  for (const m of geser) ws.mergeCells(m);
}

function nilaiNo(no: string): number | string {
  return /^\d+$/.test(String(no).trim()) ? Number(no) : no;
}
// "100%" -> 1 (sel bergaya 0%); teks lain ditulis apa adanya; kosong -> kosong
function nilaiHasil(h?: string): number | string | null {
  const s = String(h ?? "").trim();
  if (!s) return null;
  const m = s.match(/^(\d+(?:[.,]\d+)?)\s*%$/);
  return m ? Number(m[1].replace(",", ".")) / 100 : s;
}

/**
 * Tulis daftar pekerjaan ke blok baris r0..r1: uraian dibungkus ~56 karakter per baris
 * di kolom teks, no/jumlah/satuan/hasil/ket di baris pertama tiap item. Baris sisa
 * disembunyikan, dan blok ditambah baris bila daftarnya lebih panjang dari template.
 * @returns jumlah baris yang disisipkan (baris di bawah blok bergeser sebanyak ini)
 */
function tulisTabel(ws: ExcelJS.Worksheet, r0: number, r1: number, items: PekerjaanItem[], k: KolomTabel, g: GayaTabel): number {
  const baris = items.map((it) => bungkusUraian(it.uraian));
  const perlu = baris.reduce((s, b) => s + b.length, 0);
  const tambah = Math.max(0, perlu - (r1 - r0 + 1));
  sisipBaris(ws, r1 + 1, tambah);
  r1 += tambah;
  const kolom = hurufKolom(k.akhir);
  for (let r = r0; r <= r1; r++) {
    const row = ws.getRow(r);
    row.hidden = false;
    if (g.tinggi) row.height = g.tinggi;
    for (const c of kolom) {
      const cell = ws.getCell(c + r);
      cell.value = null;
      cell.style = salinGaya(g.lanjut[c]);
    }
  }
  let r = r0;
  items.forEach((it, i) => {
    for (const c of kolom) ws.getCell(c + r).style = salinGaya(g.awal[c]);
    set(ws, k.no + r, nilaiNo(it.no));
    set(ws, k.qty + r, it.qty);
    set(ws, k.sat + r, it.satuan);
    if (k.hasil) set(ws, k.hasil + r, nilaiHasil(it.hasil));
    if (k.ket) set(ws, k.ket + r, it.ket || null);
    baris[i].forEach((t, j) => set(ws, k.teks + (r + j), t));
    r += baris[i].length;
  });
  for (; r <= r1; r++) ws.getRow(r).hidden = true;
  return tambah;
}

// tinggi cetak (pt) baris a..b yang tampil; baris tanpa tinggi eksplisit = 15 pt
function tinggiBaris(ws: ExcelJS.Worksheet, a: number, b: number): number {
  let t = 0;
  for (let r = a; r <= b; r++) {
    const row = ws.getRow(r);
    if (!row.hidden) t += row.height ?? 15;
  }
  return t;
}
// tinggi area cetak (pt). Template BA tak menyebut ukuran kertas -> ikut printer
// (Letter di PC kantor); dipakai yang lebih pendek supaya perkiraan aman untuk A4 juga.
function tinggiCetak(ws: ExcelJS.Worksheet): number {
  const kertas = ws.pageSetup.paperSize === 9 ? 842 : 792;
  const m = ws.pageSetup.margins;
  return kertas - ((m?.top ?? 0.75) + (m?.bottom ?? 0.75)) * 72;
}

/**
 * Panjang dokumen kini mengikuti jumlah pekerjaan (baris sisa disembunyikan), jadi
 * tata halaman tak bisa tetap: daftar pendek yang dibiarkan memanjang membuat nama
 * penanda tangan terlempar sendirian ke halaman 2. Bila semua muat pada skala ≥ 80%,
 * paksa 1 halaman. Bila tidak dan `rJudulMesin` diberikan serta tabel deck masih muat
 * di halaman 1, halaman 2 dimulai dari judul "II. PEKERJAAN SWAKELOLA MESIN".
 * Cabang itu memakai skala tetap 95%: Excel mengabaikan pemisah halaman manual dalam
 * mode Fit To, dan lebar BA pada 100% pas-pasan di kertas Letter (~97% bila di-fit).
 */
const SKALA_MANUAL = 95;
function aturHalaman(ws: ExcelJS.Worksheet, rAkhir: number, rJudulMesin?: number) {
  const muat = tinggiCetak(ws);
  if (muat / tinggiBaris(ws, 1, rAkhir) >= 0.8) return applyFit(ws, 1);
  if (rJudulMesin && tinggiBaris(ws, 1, rJudulMesin - 1) <= muat / (SKALA_MANUAL / 100)) {
    ws.pageSetup = { ...ws.pageSetup, fitToPage: false, scale: SKALA_MANUAL, horizontalCentered: true };
    ws.getRow(rJudulMesin - 1).addPageBreak(); // pemisah sesudah baris ini
    return;
  }
  applyFit(ws, 0);
}

// ---------- 02 BA ----------
const KOLOM_BA: KolomTabel = { no: "A", teks: "B", qty: "F", sat: "G", hasil: "H", ket: "I", akhir: "I" };

export async function fillBa(d: ProjectData): Promise<Buffer> {
  const wb = await load("02_ba.xlsx");
  const ws = wb.worksheets[0];
  set(ws, "A4", `SWAKELOLA ${d.namaKapal} DALAM RANGKA DOCKING ${d.tahun}`);
  set(ws, "A6",
    `Pada hari ini ${kalimatTanggal(d.tanggalSelesai)} berdasarkan Surat Perintah Kerja Pekerjaan Swakelola ${d.namaKapal} No. ${d.nomorSpk} SPK. /TN.101/ASDP-TTE/SWK/${d.tahun} Tanggal ${tanggalIndo(d.tanggalMulai)} telah diselesaikan pekerjaan Swakelola ${d.namaKapal} dalam rangka Docking tahun ${d.tahun}, sesuai bukti terlampir :`);
  // isi bagian bawah dulu pada alamat template; ikut bergeser bila tabel ditambah baris
  set(ws, "G70", `${d.lokasiDocking?.trim() || LOKASI_DOCKING_DEFAULT}, ${tanggalIndo(d.tanggalSelesai)}`);
  set(ws, "A72", `KKM ${d.namaKapal}`);
  set(ws, "A76", d.kkm);
  set(ws, "G72", `Mualim I ${d.namaKapal}`);
  set(ws, "G76", d.muallimI);
  set(ws, "A79", `NAKHODA ${d.namaKapal}`);
  set(ws, "A83", d.nakhoda);
  set(ws, "F79", `OWNER SURVEYOR ${d.namaKapal}`);
  set(ws, "F83", d.ownerSurveyor);
  // deck 13..56 (57 = baris jeda, 58 = judul II); mesin 59..65 (66 = garis bawah tabel)
  const gaya = ambilGaya(ws, 13, KOLOM_BA);
  const geser = tulisTabel(ws, 13, 56, d.pekerjaanDeck || [], KOLOM_BA, gaya);
  const geser2 = geser + tulisTabel(ws, 59 + geser, 65 + geser, pekerjaanMesinDinamis(d), KOLOM_BA, gaya);
  addLogo(wb, ws);
  aturHalaman(ws, 83 + geser2, 58 + geser);
  return out(wb);
}

// ---------- 04 Lampiran ----------
const KOLOM_LAMPIRAN: KolomTabel = { no: "A", teks: "B", qty: "E", sat: "F", akhir: "F" };

export async function fillLampiran(d: ProjectData): Promise<Buffer> {
  const wb = await load("04_lampiran.xlsx");
  const ws = wb.worksheets[0];
  set(ws, "E3", `: SPK. ${d.nomorSpk}/TN.101/ASDP-TTE/SWK/${d.tahun}`);
  set(ws, "E4", `: ${tanggalIndo(d.tanggalSelesai)}`);
  set(ws, "A6", `PEKERJAAN SWAKELOLA ${d.namaKapal}`);
  set(ws, "A63", d.namaKapal);
  set(ws, "A68", d.nakhoda);
  set(ws, "E68", d.generalManager);
  // deck 10..49 (50 = baris jeda, 51 = judul II); mesin 52..58 (59 = garis bawah tabel)
  const gaya = ambilGaya(ws, 10, KOLOM_LAMPIRAN);
  const geser = tulisTabel(ws, 10, 49, d.pekerjaanDeck || [], KOLOM_LAMPIRAN, gaya);
  const geser2 = geser + tulisTabel(ws, 52 + geser, 58 + geser, pekerjaanMesinDinamis(d), KOLOM_LAMPIRAN, gaya);
  addLogo(wb, ws);
  aturHalaman(ws, 70 + geser2); // lebar template melebihi A4 pada 100% -> tetap mode Fit To
  return out(wb);
}

// ---------- 07 SPKH (logo sudah ada) ----------
export async function fillSpkh(d: ProjectData): Promise<Buffer> {
  const wb = await load("07_spkh.xlsx");
  const ws = wb.worksheets[0];
  set(ws, "C12", `: ${d.deptHeadOpsTeknik}`);
  set(ws, "C13", ": Dept. Head Operasional dan Teknik");
  set(ws, "C14", `:  ${d.nikDeptHead}`);
  set(ws, "A18", "1. Bahwa Pemberi Pernyataan menyatakan dengan sesungguhnya dan sejujur-jujurnya Bahwa harga yang tertera di Bawah ini benar adanya dan dapat");
  set(ws, "A19", "dikonfirmasi di ");
  set(ws, "C19", `NAKHODA ${d.namaKapal}`);
  set(ws, "E24", `Swakelola ${d.namaKapal} Dalam Rangka Docking`);
  set(ws, "G24", d.biayaPekerjaan);
  set(ws, "E25", `tahun ${d.tahun}`);
  set(ws, "J38", `: ${tanggalIndo(d.tanggalSelesai)}`);
  set(ws, "A40", `Nakhoda ${d.namaKapal}`);
  set(ws, "H40", "Dept. Head Operasional dan Teknik");
  set(ws, "A44", d.nakhoda);
  set(ws, "H44", d.deptHeadOpsTeknik);
  ws.pageSetup = { ...ws.pageSetup, orientation: "landscape" };
  applyFit(ws, 1); // landscape, muat 1 halaman penuh
  return out(wb);
}

// ---------- 03 Perhitungan ----------
export async function fillPerhitungan(d: ProjectData): Promise<Buffer> {
  const wb = await load("03_perhitungan.xlsx");
  const ws = wb.worksheets[0];
  set(ws, "A5", `PEKERJAAN DOCKING ${d.namaKapal} TAHUN ${d.tahun}`);
  let totalBersih = 0;
  for (let i = 0; i < 21; i++) {
    const r = 12 + i * 2;
    const c = d.crew[i];
    if (c) {
      set(ws, `B${r}`, c.nama);
      set(ws, `C${r}`, jabatanTanpaKapal(c.jabatan, d.namaKapal)); // judul A5 sudah menyebut kapal
      const jab = ws.getCell(`C${r}`);
      jab.alignment = { ...(jab.alignment || {}), wrapText: false, shrinkToFit: true };
      set(ws, `D${r}`, c.nilaiBruto);
      set(ws, `E${r}`, c.pph21);
      totalBersih += c.nilaiBruto - c.pph21;
    } else {
      set(ws, `B${r}`, null); set(ws, `C${r}`, null); set(ws, `D${r}`, null); set(ws, `E${r}`, null);
    }
  }
  set(ws, "A57", `Terbilang : #${terbilangRupiah(totalBersih)}#`);
  set(ws, "G58", `Ternate, ${tanggalIndo(d.tanggalSelesai)}`);
  set(ws, "D61", "Dept. Head Operasional dan Teknik");
  set(ws, "A67", d.generalManager);
  // template menulis NIK GM lama ("Nik. 110191036") di bawah nama GM
  set(ws, "A68", d.nikGeneralManager?.trim() ? `Nik. ${d.nikGeneralManager.trim()}` : null);
  set(ws, "D67", d.deptHeadOpsTeknik);
  set(ws, "G67", d.stafTeknik);
  // file 03: tanpa logo (sesuai permintaan).
  // Layout: paksa muat 1 halaman (hindari tabel pecah & TTD terpotong) + center horizontal.
  ws.pageSetup = {
    ...ws.pageSetup,
    orientation: "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
    horizontalCentered: true,
    verticalCentered: false,
    margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.5, header: 0.3, footer: 0.3 },
  };
  // A4/A5 (judul) sudah rata tengah di template; A2 (PT. ASDP...) biarkan rata kiri spt aslinya
  return out(wb);
}

// ---------- 05 Nominatif ----------
export async function fillNominatif(d: ProjectData): Promise<Buffer> {
  const wb = await load("05_nominatif.xlsx");
  const ws = wb.worksheets[0];
  set(ws, "C8", `: ${d.tahun}`);
  set(ws, "C9", `:  ${d.noDafnom}`);
  const ket = `Insentif Swakelola ${formatNomorSpk(d)}`;
  for (let i = 0; i < 21; i++) {
    const r = 15 + i;
    const c = d.crew[i];
    if (c) {
      set(ws, `B${r}`, c.nama);
      set(ws, `C${r}`, c.nik);
      set(ws, `D${r}`, d.costCenter);
      set(ws, `E${r}`, c.jabatan);
      set(ws, `F${r}`, d.namaKapal);
      set(ws, `G${r}`, c.npwp);
      set(ws, `H${r}`, tanggalIndo(d.tanggalSpm));
      set(ws, `I${r}`, d.nomorSpm);
      set(ws, `J${r}`, "Insentif");
      set(ws, `K${r}`, c.nilaiBruto);
      set(ws, `N${r}`, ket);
      set(ws, `Q${r}`, c.pph21);
    } else {
      ["B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "N", "Q"].forEach((col) => set(ws, `${col}${r}`, null));
    }
  }
  addLogo(wb, ws);
  applyFit(ws, 0);
  return out(wb);
}

// ---------- 08 Dokumentasi (foto) ----------
// foto: base64 (lama) atau URL Supabase Storage -> resolveFotoBuffer
export async function fillDokumentasi(d: ProjectData): Promise<Buffer> {
  const wb = await load("08_dokumentasi.xlsx");
  const deck = wb.getWorksheet("Deck") ?? wb.worksheets[0];
  const mesin = wb.getWorksheet("Mesin") ?? wb.worksheets[1];
  set(deck, "A1", `DOKUMENTASI PEKERJAAN SWAKELOLA DOCKING ${d.namaKapal} TAHUN ${d.tahun}`);

  const place = async (ws: ExcelJS.Worksheet, fotos: typeof d.fotoDok) => {
    if (!ws) return;
    const perRow = 2, colW = 5, rowH = 14; // sel: 2 foto per baris
    for (let idx = 0; idx < fotos.length; idx++) {
      const f = fotos[idx];
      const resolved = await resolveFotoBuffer(f.dataUrl); // base64 ATAU URL Storage
      if (!resolved) continue;
      const id = wb.addImage({ buffer: resolved.buf as any, extension: resolved.ext });
      const gx = idx % perRow, gy = Math.floor(idx / perRow);
      const col = gx * colW + 0.3;
      const row = 3 + gy * rowH + 0.3;
      ws.addImage(id, { tl: { col, row }, ext: { width: 300, height: 200 } });
      const capRow = 3 + gy * rowH + 11;
      set(ws, `${String.fromCharCode(65 + gx * colW)}${capRow}`, f.caption || `${f.kategori} ${idx + 1}`);
    }
  };
  await place(deck, d.fotoDok.filter((f) => f.kategori === "DECK"));
  await place(mesin, d.fotoDok.filter((f) => f.kategori === "MESIN"));
  addLogo(wb, deck, 110, 74);
  return out(wb);
}

export const XLSX_FILLERS: Record<string, (d: ProjectData) => Promise<Buffer>> = {
  ba: fillBa,
  lampiran: fillLampiran,
  spkh: fillSpkh,
  perhitungan: fillPerhitungan,
  nominatif: fillNominatif,
  dokumentasi: fillDokumentasi,
};
