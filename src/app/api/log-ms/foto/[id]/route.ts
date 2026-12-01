/**
 * GET /api/log-ms/foto/[id] — satu foto bukti dari spreadsheet Log Status MS.
 * Tetap di belakang gerbang login; disimpan peramban 10 menit.
 */
import { NextResponse } from "next/server";
import { tarikFoto } from "@/lib/logMs/foto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const id = decodeURIComponent(params.id || "");
  if (!/^[\w.-]+\.(png|jpe?g|gif|webp)$/i.test(id)) return NextResponse.json({ ok: false }, { status: 400 });
  try {
    const c = await tarikFoto();
    const m = c.media.get(id);
    if (!m) return NextResponse.json({ ok: false, error: "Foto tidak ada" }, { status: 404 });
    return new NextResponse(new Uint8Array(m.buf), {
      headers: { "content-type": m.mime, "cache-control": "private, max-age=600", "content-length": String(m.buf.length) },
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: String(e?.message || e) }, { status: 502 });
  }
}
