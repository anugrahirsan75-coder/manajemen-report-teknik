/**
 * GET /api/log-ms — Log Status Temuan Kapal (Marine Superintendent), dibaca
 * langsung dari spreadsheetnya. ?segar=1 melewati cache 60 detik.
 * Di belakang gerbang login (middleware), sama seperti route lain.
 */
import { NextRequest, NextResponse } from "next/server";
import { tarikLog } from "@/lib/logMs/tarik";
import { bisaTulis } from "@/lib/logMs/tulis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  try {
    const data = await tarikLog(req.nextUrl.searchParams.get("segar") === "1");
    return NextResponse.json({ ...data, bisaTulis: bisaTulis() }, { headers: { "cache-control": "no-store" } });
  } catch (e: any) {
    const pesan = String(e?.message || e);
    const belumDiatur = pesan.includes("LOG_MS_SHEET_ID");
    return NextResponse.json({ ok: false, belumDiatur, error: pesan }, { status: belumDiatur ? 503 : 502 });
  }
}
