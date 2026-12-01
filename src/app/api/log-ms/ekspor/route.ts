/**
 * GET /api/log-ms/ekspor[?kapal=KMP LEMA] — Log Status Temuan Kapal sebagai
 * Excel dengan format formulir yang sama: kop B.HSE.1.3.02.00.08-TS berlogo,
 * kepala #F2DBDB, lebar kolom, Open merah / Close hijau, panel beku di baris 8,
 * saringan di baris 6, cetak mendatar satu halaman lebar.
 *
 * Foto bukti yang ditempel di spreadsheet asli tidak ikut (tidak terbaca dari
 * CSV); tautan Drive di kolom I tetap ikut.
 */
import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { tarikLog } from "@/lib/logMs/tarik";
import { FotoLog, tarikFoto } from "@/lib/logMs/foto";
import { KUNCI_KOLOM, LEBAR_KOLOM, LembarLog, RATA_KOLOM, WARNA_LOG, statusBaris, tanggalIso } from "@/lib/logMs/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TIPIS: Partial<ExcelJS.Border> = { style: "thin", color: { argb: "FF000000" } };
const KOTAK: Partial<ExcelJS.Borders> = { top: TIPIS, left: TIPIS, bottom: TIPIS, right: TIPIS };
const HURUF = (sz: number, bold = false, argb?: string): Partial<ExcelJS.Font> =>
  ({ name: "Calibri", size: sz, bold, ...(argb ? { color: { argb } } : {}) });

/** nama lembar Excel: maks 31 karakter, tanpa : \ / ? * [ ] */
const namaLembar = (s: string) => s.replace(/[:\\/?*[\]]/g, " ").slice(0, 31).trim() || "Lembar";

/** foto dipasang ke temuan yang barisnya sama (atau terdekat di atasnya) */
function fotoPerBaris(l: LembarLog, foto: FotoLog[]) {
  const urut = l.baris.map((b) => b.barisKe).sort((a, b) => a - b);
  const peta = new Map<number, FotoLog[]>();
  if (!urut.length) return peta;
  foto.forEach((f) => {
    if (f.baris < urut[0]) return;                 // logo kop
    let tuju = urut[0];
    for (const r of urut) if (r <= f.baris) tuju = r; else break;
    peta.set(tuju, [...(peta.get(tuju) || []), f]);
  });
  return peta;
}

function isiLembar(wb: ExcelJS.Workbook, l: LembarLog, logoId: number | null,
  foto: FotoLog[], idGambar: (id: string) => number | null) {
  const ws = wb.addWorksheet(namaLembar(l.kapal), {
    views: [{ state: "frozen", xSplit: 0, ySplit: 7, topLeftCell: "A8" }],
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
  });
  ws.columns = LEBAR_KOLOM.map((w) => ({ width: w }));
  ws.pageSetup.printTitlesRow = "6:7";

  // ── kop: judul A1:E4 berlogo, keterangan dokumen F1:G4 ──
  ws.mergeCells("A1:E4");
  const judul = ws.getCell("A1");
  judul.value = l.kop.judul || "LOG STATUS KENDALI TINDAKAN PERBAIKAN";
  judul.font = HURUF(16, true);
  judul.alignment = { horizontal: "center", vertical: "middle" };
  judul.border = KOTAK;
  if (logoId !== null) ws.addImage(logoId, { tl: { col: 0.15, row: 0.15 }, ext: { width: 105, height: 70 } });
  const info: [string, string][] = [
    ["No. Dokumen", l.kop.noDokumen], ["Revisi", l.kop.revisi],
    ["Berlaku Efektif", l.kop.berlakuEfektif], ["Halaman", l.kop.halaman],
  ];
  info.forEach(([lab, nilai], i) => {
    const r = i + 1;
    const a = ws.getCell(r, 6), b = ws.getCell(r, 7);
    a.value = lab; b.value = `: ${nilai}`;
    a.font = HURUF(14); b.font = HURUF(14);
    a.border = { left: TIPIS, top: TIPIS, bottom: TIPIS };
    b.border = { top: TIPIS, bottom: TIPIS, right: TIPIS };
    ws.getRow(r).height = 18;
  });
  ws.getRow(5).height = 14.25;

  // ── kepala kolom (baris 6) dan sub-kepala "Tindakan yang diambil" (baris 7) ──
  const kepala = ws.getRow(6);
  kepala.height = 28.5;
  for (let c = 1; c <= 11; c++) {
    if (c > 8 && !l.kepala[c - 1]) continue;       // I/K berkepala hanya bila lembarnya berkepala
    const s = kepala.getCell(c);
    s.value = l.kepala[c - 1] || "";
    s.font = HURUF(11, true);
    s.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2DBDB" } };
    s.alignment = { horizontal: "center", vertical: c === 7 ? "top" : "middle", wrapText: true };
    s.border = KOTAK;
  }
  const sub = ws.getRow(7);
  sub.height = 12;
  for (let c = 1; c <= 10; c++) sub.getCell(c).border = c === 10 ? { left: TIPIS, top: TIPIS, right: TIPIS } : KOTAK;
  l.subKepala.forEach((v, c) => { if (v) sub.getCell(c + 1).value = v; });
  sub.getCell(10).alignment = { horizontal: "center", vertical: "middle", wrapText: true };

  // ── isi ──
  const petaFoto = fotoPerBaris(l, foto);
  l.baris.forEach((b, i) => {
    const row = ws.getRow(8 + i);
    KUNCI_KOLOM.forEach((k, c) => {
      const s = row.getCell(c + 1);
      const v = b[k];
      const iso = (c === 5 || c === 6) && /^\d{4}-\d{1,2}-\d{1,2}( |$)/.test(v) ? tanggalIso(v) : "";
      s.value = c === 0 && /^\d+$/.test(v) ? Number(v)
        : iso ? new Date(`${iso}T00:00:00Z`)
        : c === 8 && /^https?:\/\//.test(v) ? { text: v, hyperlink: v } : v;
      if (iso) s.numFmt = "dd mmmm yyyy";
      s.font = HURUF(11);
      s.alignment = { horizontal: RATA_KOLOM[c], vertical: RATA_KOLOM[c] === "center" ? "middle" : "top", wrapText: true };
    });
    const st = statusBaris(b);
    if (b.keterangan) row.getCell(8).font = HURUF(11, false, st === "close" ? WARNA_LOG.closeExcel : WARNA_LOG.openExcel);
    // foto bukti di kolom jangkarnya (umumnya I), bertumpuk ke bawah bila lebih dari satu
    let atas = 4;
    (petaFoto.get(b.barisKe) || []).forEach((f) => {
      const gid = idGambar(f.id);
      if (gid === null) return;
      const lebar = Math.min(f.w || 240, 240);
      const tinggi = Math.round((f.h || 180) * (lebar / (f.w || 240)));
      ws.addImage(gid, { tl: { col: Math.min(f.kolom, 10) + 0.05, row: 7 + i + atas / 20 }, ext: { width: lebar, height: tinggi } } as any);
      atas += tinggi + 6;
    });
    if (atas > 4) row.height = Math.max(row.height || 15, Math.round(atas * 0.75) + 6);
  });
  const akhir = 7 + Math.max(l.baris.length, 1);
  ws.autoFilter = { from: { row: 6, column: 1 }, to: { row: akhir, column: 11 } };

  // ── blok tanda tangan: jaraknya sama dengan lembar asli (label +3, jabatan +4, nama +8) ──
  l.ttd.forEach((t) => {
    const c = t.kolom + 1;
    ([[3, t.label], [4, t.jabatan], [8, t.nama]] as [number, string][]).forEach(([d, v]) => {
      const s = ws.getCell(akhir + d, c);
      s.value = v;
      s.font = HURUF(11);
      s.alignment = { horizontal: "center" };
    });
  });
}

export async function GET(req: NextRequest) {
  try {
    const data = await tarikLog(req.nextUrl.searchParams.get("segar") === "1");
    const kapal = req.nextUrl.searchParams.get("kapal") || "";
    const lembar = kapal ? data.lembar.filter((l) => l.kapal === kapal) : data.lembar;
    if (!lembar.length) return NextResponse.json({ ok: false, error: "Kapal tidak ditemukan" }, { status: 404 });

    const wb = new ExcelJS.Workbook();
    wb.creator = "Manajemen Report Teknik ASDP Ternate";
    let logoId: number | null = null;
    try {
      const buf = await readFile(path.join(process.cwd(), "public", "eoffice", "logo-asdp.jpg"));
      logoId = wb.addImage({ buffer: buf as any, extension: "jpeg" });
    } catch { /* tanpa logo tetap jalan */ }
    // foto bukti ikut (?foto=0 untuk tanpa foto); bila gagal diunduh, Excel tetap jadi tanpa foto
    let indeks: Record<string, FotoLog[]> = {};
    let media: Map<string, { buf: Buffer; mime: string }> = new Map();
    if (req.nextUrl.searchParams.get("foto") !== "0") {
      try { const c = await tarikFoto(); indeks = c.indeks; media = c.media; } catch { /* tanpa foto */ }
    }
    const sudah = new Map<string, number>();
    const idGambar = (id: string) => {
      if (sudah.has(id)) return sudah.get(id)!;
      const m = media.get(id);
      if (!m) return null;
      const ekst = m.mime === "image/png" ? "png" : m.mime === "image/gif" ? "gif" : "jpeg";
      const g = wb.addImage({ buffer: m.buf as any, extension: ekst });
      sudah.set(id, g);
      return g;
    };
    lembar.forEach((l) => isiLembar(wb, l, logoId, indeks[l.kapal] || [], idGambar));

    const isi = await wb.xlsx.writeBuffer();
    const tgl = new Date().toISOString().slice(0, 10);
    const nama = kapal ? `Log Status Temuan ${kapal} ${tgl}.xlsx` : `Log Status Temuan Kapal Gabungan ${tgl}.xlsx`;
    return new NextResponse(isi as ArrayBuffer, {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${encodeURIComponent(nama)}"; filename*=UTF-8''${encodeURIComponent(nama)}`,
        "cache-control": "no-store",
      },
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: String(e?.message || e) }, { status: 502 });
  }
}
