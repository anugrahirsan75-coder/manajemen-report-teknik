/**
 * Ekspor Permintaan Kapal (Simpel) ke Excel — satu lembar, ikut saringan
 * yang sedang dipakai di layar (status & kapal). Umur dan "lewat target"
 * dihitung saat ekspor supaya tidak basi.
 */
import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { dbServer } from "@/lib/dbServer";
import {
  BAGIAN_LABEL, PermintaanSimpel, STATUS_LABEL, aktif, lewatTarget, umurHari,
} from "@/lib/permintaanSimpel/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NF = "#,##0";

export async function GET(req: NextRequest) {
  const c = dbServer();
  if (!c) return NextResponse.json({ ok: false, error: "Sumber data belum siap" }, { status: 503 });
  const { data, error } = await c.from("projects")
    .select("id,payload").filter("payload->>kind", "eq", "permintaan_simpel");
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  const q = req.nextUrl.searchParams;
  const saring = q.get("saring") || "semua";
  const kapal = q.get("kapal") || "";
  const baris: PermintaanSimpel[] = (data || [])
    .map((r: any) => ({ ...(r.payload as any), id: r.id } as PermintaanSimpel))
    .filter((p) => {
      if (kapal && p.kapal !== kapal) return false;
      if (saring === "aktif") return aktif(p);
      if (saring === "telat") return lewatTarget(p);
      if (saring !== "semua") return p.status === saring;
      return true;
    })
    .sort((a, b) => (a.tglMasuk || "").localeCompare(b.tglMasuk || "") || (a.kapal || "").localeCompare(b.kapal || ""));

  const wb = new ExcelJS.Workbook();
  wb.creator = "Manajemen Report Teknik ASDP Ternate";
  const ws = wb.addWorksheet("Permintaan Kapal", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "No", key: "no", width: 5 },
    { header: "Tgl Masuk", key: "tgl", width: 12 },
    { header: "Kapal", key: "kapal", width: 20 },
    { header: "Bagian", key: "bagian", width: 8 },
    { header: "Permintaan", key: "barang", width: 44 },
    { header: "Jumlah", key: "jumlah", width: 12 },
    { header: "Estimasi Harga (Rp)", key: "harga", width: 18 },
    { header: "Vendor", key: "vendor", width: 26 },
    { header: "Tindak Lanjut", key: "tl", width: 48 },
    { header: "Target", key: "target", width: 12 },
    { header: "Status", key: "status", width: 15 },
    { header: "Tgl Selesai", key: "selesai", width: 12 },
    { header: "Umur (hari)", key: "umur", width: 10 },
    { header: "Lewat Target", key: "telat", width: 11 },
    { header: "PIC", key: "pic", width: 16 },
    { header: "Diubah Oleh", key: "oleh", width: 16 },
    { header: "Foto", key: "foto", width: 16 },
    { header: "Link Foto Lain", key: "fotoLain", width: 40 },
  ];
  const tgl = (s: string) => (s ? new Date(s + "T00:00:00Z") : null);
  baris.forEach((p, i) => {
    ws.addRow({
      no: i + 1, tgl: tgl(p.tglMasuk), kapal: p.kapal, bagian: p.bagian ? BAGIAN_LABEL[p.bagian] : "",
      barang: p.barang, jumlah: p.jumlah, harga: p.estimasiHarga ?? null, vendor: p.vendor, tl: p.tindakLanjut,
      target: tgl(p.target), status: STATUS_LABEL[p.status] || p.status, selesai: tgl(p.tglSelesai),
      umur: umurHari(p), telat: lewatTarget(p) ? "YA" : "", pic: p.pic, oleh: p.diubahOleh,
      foto: p.foto?.length ? { text: `Lihat foto (${p.foto.length})`, hyperlink: p.foto[0].url } : "",
      fotoLain: (p.foto || []).slice(1).map((f) => f.url).join("\n"),
    });
  });
  const kepala = ws.getRow(1);
  kepala.font = { bold: true, color: { argb: "FFFFFFFF" } };
  kepala.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF16357F" } };
  kepala.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  kepala.height = 30;
  ws.autoFilter = { from: "A1", to: "R1" };
  for (let r = 2; r <= baris.length + 1; r++) {
    const row = ws.getRow(r);
    row.alignment = { vertical: "top", wrapText: true };
    ["B", "J", "L"].forEach((k) => { row.getCell(k).numFmt = "dd/mm/yyyy"; });
    row.getCell("G").numFmt = NF;
    if (row.getCell("Q").value) row.getCell("Q").font = { color: { argb: "FF0563C1" }, underline: true };
  }
  const akhir = ws.addRow({ barang: "JUMLAH ESTIMASI", harga: baris.length ? { formula: `SUM(G2:G${baris.length + 1})` } : 0 });
  akhir.font = { bold: true };
  akhir.getCell("G").numFmt = NF;

  const buf = await wb.xlsx.writeBuffer();
  const nama = `Permintaan Kapal ${new Date().toISOString().slice(0, 10)}.xlsx`;
  return new NextResponse(buf as any, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nama}"`,
    },
  });
}
