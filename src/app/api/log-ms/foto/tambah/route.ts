/**
 * POST /api/log-ms/foto/tambah — tempel foto dokumentasi ke kolom Dokumentasi
 * spreadsheet Log Status Temuan MS, di baris temuannya.
 *
 * Badan: { kapal, barisKe, foto: [{ data: base64, mime, w, h }] }
 * Foto sudah diperkecil di peramban (sisi terpanjang ±1600 px), jadi tiap foto
 * hanya ratusan KB. Baris tujuan dicek ulang terhadap isi spreadsheet saat
 * ini: foto hanya boleh masuk ke baris yang memang berisi temuan.
 */
import { NextRequest, NextResponse } from "next/server";
import { tarikLog } from "@/lib/logMs/tarik";
import { bisaTulis, tulisFoto, FotoMasuk } from "@/lib/logMs/tulis";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;   // batas paket Vercel; server lokal tidak dibatasi

const BATAS_FOTO = 8;
const BATAS_BYTE = 3 * 1024 * 1024;

export async function POST(req: NextRequest) {
  if (!bisaTulis()) {
    return NextResponse.json({ ok: false, belumDiatur: true, error: "Penulis spreadsheet belum disambungkan di server ini" }, { status: 503 });
  }
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: "Badan permintaan rusak" }, { status: 400 }); }

  const kapal = String(body?.kapal || "").trim();
  const barisKe = Number(body?.barisKe);
  const daftar = Array.isArray(body?.foto) ? body.foto : [];
  if (!kapal || !Number.isInteger(barisKe) || barisKe < 0) return NextResponse.json({ ok: false, error: "Kapal/baris tidak sah" }, { status: 400 });
  if (!daftar.length || daftar.length > BATAS_FOTO) return NextResponse.json({ ok: false, error: `Kirim 1–${BATAS_FOTO} foto` }, { status: 400 });

  // baris harus temuan yang ada di lembar kapal itu sekarang
  const data = await tarikLog(true).catch(() => null);
  const lembar = data?.lembar.find((l) => l.kapal === kapal);
  const temuan = lembar?.baris.find((b) => b.barisKe === barisKe);
  if (!lembar || !temuan) return NextResponse.json({ ok: false, error: "Temuan itu tidak ditemukan lagi di spreadsheet — muat ulang halaman" }, { status: 409 });

  const foto: FotoMasuk[] = [];
  for (const f of daftar) {
    const mime = String(f?.mime || "");
    const ekstensi = mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : null;
    if (!ekstensi) return NextResponse.json({ ok: false, error: "Foto harus JPG atau PNG" }, { status: 400 });
    const gambar = Buffer.from(String(f?.data || ""), "base64");
    const w = Number(f?.w), h = Number(f?.h);
    if (!gambar.length || gambar.length > BATAS_BYTE) return NextResponse.json({ ok: false, error: "Ukuran foto tidak sah (maks 3 MB)" }, { status: 400 });
    // tanda tangan berkas harus cocok dengan jenisnya, bukan sekadar label mime dari peramban
    const jpg = gambar[0] === 0xff && gambar[1] === 0xd8;
    const png = gambar[0] === 0x89 && gambar[1] === 0x50;
    if ((ekstensi === "jpg" && !jpg) || (ekstensi === "png" && !png)) return NextResponse.json({ ok: false, error: "Isi berkas bukan foto" }, { status: 400 });
    if (!(w > 0 && h > 0 && w <= 10000 && h <= 10000)) return NextResponse.json({ ok: false, error: "Ukuran gambar tidak sah" }, { status: 400 });
    foto.push({ lembar: kapal, barisKe, gambar, ekstensi, w, h });
  }

  try {
    const hasil = await tulisFoto(foto);
    return NextResponse.json({ ok: true, foto: hasil });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: String(e?.message || e) }, { status: 502 });
  }
}
