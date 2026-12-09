/**
 * Unggah berkas Excel untuk SPPBJ yang SUDAH ada di aplikasi (mis. yang masuk
 * sebelum makro versi 4, atau diketik langsung di aplikasi) ke Google Drive,
 * lalu catat tautannya di payload.berkasExcel dan kolom FILE EXCEL spreadsheet
 * REKAP SPPBJ.
 *
 *   formData: id (catatan SPPBJ), berkas (.xlsx/.xlsm/.xls, maks 3 MB)
 *
 * Di balik gerbang login biasa (middleware), sama dengan route SPPBJ lain.
 * Hanya kolom berkasExcel yang diubah; isi SPPBJ lainnya tidak disentuh.
 */
import { NextRequest, NextResponse } from "next/server";
import { dbServer, dbSiap } from "@/lib/dbServer";
import { simpanExcelKeDrive, ekstensiExcel, perbaruiBarisRekap, MAKS_BYTE_EXCEL } from "@/lib/sppbj/berkasDrive";
import { buildDaftarRow } from "@/lib/sppbj/rekapBaris";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const gagal = (error: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, error, ...extra }, { status });

export async function POST(req: NextRequest) {
  if (!dbSiap()) return gagal("Sumber data belum siap.", 503);
  if (!process.env.LAPOR_GAS_URL && !process.env.REKAP_GAS_URL) return gagal("Penyimpanan Drive belum aktif (LAPOR_GAS_URL / REKAP_GAS_URL kosong).", 501);
  try {
    const form = await req.formData();
    const id = String(form.get("id") || "").trim();
    const berkas = form.get("berkas");
    if (!id) return gagal("SPPBJ tidak dikenali.", 400);
    if (!(berkas instanceof File)) return gagal("Berkas tidak ada.", 400);
    if (!ekstensiExcel(berkas.name)) return gagal("Hanya berkas Excel (.xlsx, .xlsm, .xls).", 400);
    if (berkas.size > MAKS_BYTE_EXCEL) return gagal("Berkas lebih dari 3 MB. Taruh langsung di Drive lalu tempel tautannya.", 413);

    const c = dbServer()!;
    const { data: baris, error } = await c.from("projects").select("id,payload").eq("id", id).maybeSingle();
    if (error) return gagal(error.message, 500);
    const p: any = baris?.payload;
    if (!baris || p?.kind !== "sppbj") return gagal("SPPBJ tidak ditemukan — mungkin sudah dihapus.", 404);

    const h = await simpanExcelKeDrive({ nama: berkas.name, data: await berkas.arrayBuffer(), tanggal: p.tanggal });
    if (!h.ok) return gagal(h.error, h.gasLama ? 409 : 502);

    // baca ulang tepat sebelum menulis, supaya ubahan lain selama unggah tidak tertimpa
    const { data: kini, error: e2 } = await c.from("projects").select("payload").eq("id", id).maybeSingle();
    if (e2 || !kini) return gagal("Excel sudah di Drive, tetapi SPPBJ-nya tidak terbaca lagi: " + (e2?.message || "hilang"), 500, { berkas: h.berkas });
    const payload = { ...(kini.payload as any), berkasExcel: h.berkas };
    const { error: e3 } = await c.from("projects").update({ payload }).eq("id", id);
    if (e3) return gagal("Excel sudah di Drive, tetapi tautannya gagal dicatat: " + e3.message, 500, { berkas: h.berkas });

    const rekap = await perbaruiBarisRekap(buildDaftarRow(payload, id) as unknown as Record<string, unknown>);
    return NextResponse.json({ ok: true, berkas: h.berkas, rekap });
  } catch (e: any) {
    return gagal("Gagal memproses: " + (e?.message || e), 500);
  }
}
