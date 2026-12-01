/**
 * GET /api/log-ms/foto — indeks foto bukti per lembar: { kapal: [{id, baris, kolom, w, h}] }.
 * Gambar sendiri diambil lewat /api/log-ms/foto/[id]. ?segar=1 mengunduh ulang xlsx.
 */
import { NextRequest, NextResponse } from "next/server";
import { tarikFoto } from "@/lib/logMs/foto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const c = await tarikFoto(req.nextUrl.searchParams.get("segar") === "1");
    return NextResponse.json({ ok: true, diambilPada: new Date(c.pada).toISOString(), indeks: c.indeks },
      { headers: { "cache-control": "no-store" } });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: String(e?.message || e) }, { status: 502 });
  }
}
