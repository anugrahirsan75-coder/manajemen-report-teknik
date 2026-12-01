"use client";
/**
 * LOG STATUS TEMUAN KAPAL — Marine Superintendent.
 *
 * Tampilan meniru lembar spreadsheet gabungan apa adanya: kop formulir
 * B.HSE.1.3.02.00.08-TS berlogo, kolom A–K dengan lebar dan perataan yang sama,
 * kepala merah muda, Open merah / Close hijau, satu tab per kapal di bawah.
 * Datanya dibaca langsung dari spreadsheet itu setiap halaman dibuka, jadi yang
 * terlihat di sini selalu sama dengan yang dipegang Marine Superintendent.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarisLog, DataLog, KUNCI_KOLOM, LEBAR_KOLOM, LembarLog, RATA_KOLOM, WARNA_LOG,
  hariIniIso, lebarPx, lewatTempo, rekapLembar, statusBaris, tampilTanggal, tanggalIso,
} from "@/lib/logMs/types";

type Saring = "semua" | "open" | "close" | "lewat";
type Foto = { id: string; baris: number; kolom: number; w: number; h: number };
/** kapal -> barisKe -> foto */
type PetaFoto = Record<string, Record<number, Foto[]>>;
const urlFoto = (id: string) => `/api/log-ms/foto/${encodeURIComponent(id)}`;

type StatusUnggah = { jenis: "proses" | "ok" | "galat"; teks: string; pratinjau?: string[] };
const kunciUnggah = (kapal: string, barisKe: number) => `${kapal}#${barisKe}`;

/**
 * Foto kamera ponsel bisa 4-8 MB. Diperkecil di peramban (sisi terpanjang
 * 1600 px, JPEG 85%) — sel Dokumentasi hanya ±260 px lebarnya, dan berkas
 * spreadsheetnya ikut membengkak dengan setiap foto yang ditempel.
 */
async function perkecilFoto(file: File) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
  const skala = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * skala)), h = Math.max(1, Math.round(bmp.height * skala));
  const kanvas = document.createElement("canvas");
  kanvas.width = w; kanvas.height = h;
  const ctx = kanvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);          // PNG transparan jangan jadi hitam
  ctx.drawImage(bmp, 0, 0, w, h);
  const blob: Blob = await new Promise((ok, gagal) => kanvas.toBlob((b) => (b ? ok(b) : gagal(new Error("foto gagal diproses"))), "image/jpeg", 0.85));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let biner = "";
  for (let i = 0; i < bytes.length; i += 0x8000) biner += String.fromCharCode(...Array.from(bytes.subarray(i, i + 0x8000)));
  return { data: btoa(biner), mime: "image/jpeg", w, h, pratinjau: URL.createObjectURL(blob) };
}

/**
 * Foto menempel pada baris jangkarnya. Foto yang jangkarnya jatuh di sela
 * baris (mis. menjulur ke bawah) dipasangkan ke temuan terdekat di atasnya;
 * yang berada di atas temuan pertama adalah logo kop, jadi dilewati.
 */
function pasangFoto(lembar: LembarLog[], indeks: Record<string, Foto[]>): PetaFoto {
  const peta: PetaFoto = {};
  lembar.forEach((l) => {
    const urut = [...l.baris].map((b) => b.barisKe).sort((a, b) => a - b);
    if (!urut.length) return;
    (indeks[l.kapal] || []).forEach((f) => {
      if (f.baris < urut[0]) return;
      let tuju = urut[0];
      for (const r of urut) if (r <= f.baris) tuju = r; else break;
      ((peta[l.kapal] ||= {})[tuju] ||= []).push(f);
    });
  });
  return peta;
}
const REKAP = "__rekap";

const jam = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};
const tglPendek = (iso: string) => {
  if (!iso) return "—";
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
};

/** teks sel: tautan http jadi bisa diklik, baris baru dipertahankan */
function IsiSel({ teks }: { teks: string }) {
  if (!teks) return null;
  const keping = teks.split(/(https?:\/\/\S+)/g);
  return (
    <>
      {keping.map((k, i) => /^https?:\/\//.test(k)
        ? <a key={i} href={k} target="_blank" rel="noreferrer" className="break-all text-blue-700 underline">📎 buka bukti</a>
        : <span key={i}>{k}</span>)}
    </>
  );
}

function Kop({ l }: { l: LembarLog }) {
  const lebarJudul = LEBAR_KOLOM.slice(0, 5).reduce((a, w) => a + lebarPx(w), 0);
  const lebarInfo = lebarPx(LEBAR_KOLOM[5]) + lebarPx(LEBAR_KOLOM[6]) + lebarPx(LEBAR_KOLOM[7]);
  const info: [string, string][] = [
    ["No. Dokumen", l.kop.noDokumen], ["Revisi", l.kop.revisi],
    ["Berlaku Efektif", l.kop.berlakuEfektif], ["Halaman", l.kop.halaman],
  ];
  return (
    <div className="flex" style={{ fontFamily: "Calibri, Carlito, Arial, sans-serif" }}>
      <div className="relative flex items-center justify-center border border-black bg-white"
        style={{ width: lebarJudul, height: 96 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/eoffice/logo-asdp.jpg" alt="ASDP" className="absolute left-3 top-1/2 h-[66px] -translate-y-1/2 object-contain" />
        <span className="text-[16pt] font-bold text-black">{l.kop.judul || "LOG STATUS KENDALI TINDAKAN PERBAIKAN"}</span>
      </div>
      <div className="bg-white" style={{ width: lebarInfo }}>
        {info.map(([a, b]) => (
          <div key={a} className="flex h-6 items-center border border-l-0 border-black text-[13px] text-black" style={{ marginTop: -1 }}>
            <span className="shrink-0 pl-1" style={{ width: lebarPx(LEBAR_KOLOM[5]) }}>{a}</span>
            <span className="truncate">: {b}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Lembar({ l, baris, hariIni, foto, lihat, bisaTulis, unggah, status }: {
  l: LembarLog; baris: BarisLog[]; hariIni: string; foto: Record<number, Foto[]> | null; lihat: (id: string) => void;
  bisaTulis: boolean; unggah: (b: BarisLog, berkas: File[]) => void; status: Record<string, StatusUnggah>;
}) {
  const lebarTotal = LEBAR_KOLOM.reduce((a, w) => a + lebarPx(w), 0);
  return (
    <div className="overflow-x-auto rounded-xl bg-white p-3 ring-1 ring-slate-200 dark:ring-slate-700">
      <div style={{ width: lebarTotal, fontFamily: "Calibri, Carlito, Arial, sans-serif" }} className="text-black">
        <Kop l={l} />
        <div className="h-4" />
        <table className="border-collapse text-[13px]" style={{ tableLayout: "fixed", width: lebarTotal }}>
          <colgroup>{LEBAR_KOLOM.map((w, i) => <col key={i} style={{ width: lebarPx(w) }} />)}</colgroup>
          <thead className="sticky top-0 z-10">
            <tr>
              {Array.from({ length: 11 }, (_, c) => (
                <th key={c} className={`px-1 py-1 text-center font-bold leading-tight ${c < 8 || l.kepala[c] ? "border border-black" : ""}`}
                  style={{ background: c < 8 || l.kepala[c] ? WARNA_LOG.kepala : "#fff", verticalAlign: c === 6 ? "top" : "middle", height: 38 }}>
                  {l.kepala[c]}
                </th>
              ))}
            </tr>
            <tr>
              {Array.from({ length: 11 }, (_, c) => (
                <th key={c} className={`px-1 text-center text-[12px] font-normal ${c < 10 ? "border border-black" : ""}`}
                  style={{ background: "#fff", height: 18 }}>
                  {l.subKepala[c] || ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {baris.map((b, i) => {
              const st = statusBaris(b);
              const telat = lewatTempo(b, hariIni);
              return (
                <tr key={`${b.no}-${i}`} className="align-top hover:bg-sky-50/60">
                  {KUNCI_KOLOM.map((k, c) => (
                    <td key={k} className="whitespace-pre-wrap break-words px-1.5 py-1.5 leading-snug"
                      style={{
                        textAlign: RATA_KOLOM[c],
                        verticalAlign: RATA_KOLOM[c] === "center" ? "middle" : "top",
                        color: c === 7 && b.keterangan ? (st === "close" ? WARNA_LOG.close : WARNA_LOG.open) : undefined,
                        background: c === 5 && telat ? "#FDE2E2" : undefined,
                      }}>
                      {c === 8 && (foto?.[b.barisKe] || []).length > 0 && (
                        <div className="mb-1 flex flex-wrap justify-center gap-1">
                          {foto![b.barisKe].map((f) => (
                            <button key={f.id} onClick={() => lihat(f.id)} title="Perbesar foto"
                              className="overflow-hidden rounded ring-1 ring-slate-300 transition hover:ring-2 hover:ring-sky-500">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={urlFoto(f.id)} alt="Foto bukti" loading="lazy"
                                className="block object-cover" style={{ width: foto![b.barisKe].length > 1 ? 120 : 240, maxHeight: 190 }} />
                            </button>
                          ))}
                        </div>
                      )}
                      <IsiSel teks={c === 5 || c === 6 ? tampilTanggal(b[k]) : b[k]} />
                      {c === 8 && (() => {
                        const s = status[kunciUnggah(l.kapal, b.barisKe)];
                        return (
                          <div className="mt-1 space-y-1 font-sans">
                            {s?.jenis === "proses" && (s.pratinjau || []).length > 0 && (
                              <div className="flex flex-wrap justify-center gap-1 opacity-60">
                                {s.pratinjau!.map((u) => (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img key={u} src={u} alt="" className="block rounded object-cover" style={{ width: 110, maxHeight: 90 }} />
                                ))}
                              </div>
                            )}
                            {s && (
                              <div className={`rounded px-1.5 py-1 text-[11px] font-semibold leading-snug ${s.jenis === "proses"
                                ? "bg-sky-50 text-sky-800" : s.jenis === "ok" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                                {s.jenis === "proses" ? "⏳ " : s.jenis === "ok" ? "✓ " : "⚠ "}{s.teks}
                              </div>
                            )}
                            {bisaTulis && s?.jenis !== "proses" && (
                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold text-slate-600 ring-1 ring-slate-300 transition hover:bg-sky-50 hover:text-sky-700 hover:ring-sky-400">
                                📷 Tambah foto
                                <input type="file" accept="image/*" multiple className="hidden"
                                  onChange={(e) => {
                                    const f = Array.from(e.target.files || []);
                                    e.target.value = "";
                                    if (f.length) unggah(b, f);
                                  }} />
                              </label>
                            )}
                          </div>
                        );
                      })()}
                      {c === 5 && telat && <div className="mt-0.5 text-[10px] font-bold text-rose-700">lewat tempo</div>}
                    </td>
                  ))}
                </tr>
              );
            })}
            {!baris.length && (
              <tr><td colSpan={11} className="py-8 text-center text-sm text-slate-400">Tidak ada temuan yang cocok dengan saringan.</td></tr>
            )}
          </tbody>
        </table>
        {/* blok tanda tangan, di bawah kolom yang sama dengan lembarnya */}
        {l.ttd.length > 0 && (
          <div className="relative mt-8 text-[13px]" style={{ height: 118 }}>
            {l.ttd.map((t) => {
              const kiri = LEBAR_KOLOM.slice(0, t.kolom).reduce((a, w) => a + lebarPx(w), 0);
              const tengah = kiri + lebarPx(LEBAR_KOLOM[t.kolom] ?? 20) / 2;
              return (
                <div key={`${t.kolom}-${t.label}`} className="absolute top-0 flex h-full w-[260px] flex-col items-center text-center"
                  style={{ left: tengah - 130 }}>
                  <span>{t.label}</span>
                  <span>{t.jabatan}</span>
                  <span className="mt-auto">{t.nama}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function LogStatusMS() {
  const [data, setData] = useState<DataLog | null>(null);
  const [galat, setGalat] = useState<{ pesan: string; belumDiatur?: boolean } | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [tab, setTab] = useState<string>(REKAP);
  const [indeksFoto, setIndeksFoto] = useState<Record<string, Foto[]> | null>(null);
  const [fotoGalat, setFotoGalat] = useState("");
  const [besar, setBesar] = useState<string | null>(null);
  const [statusUnggah, setStatusUnggah] = useState<Record<string, StatusUnggah>>({});

  const muatFoto = useCallback(async () => {
    const r = await fetch("/api/log-ms/foto", { cache: "no-store" });
    const j = await r.json();
    if (j.ok) setIndeksFoto(j.indeks);
  }, []);

  /** kirim foto ke server; server menempelkannya ke spreadsheet lalu mengunggah berkasnya */
  const unggah = useCallback(async (kapal: string, b: BarisLog, berkas: File[]) => {
    const kunci = kunciUnggah(kapal, b.barisKe);
    const atur = (s: StatusUnggah | null) => setStatusUnggah((lama) => {
      const baru = { ...lama };
      if (s) baru[kunci] = s; else delete baru[kunci];
      return baru;
    });
    let siap: Awaited<ReturnType<typeof perkecilFoto>>[] = [];
    try {
      atur({ jenis: "proses", teks: "Menyiapkan foto…" });
      siap = await Promise.all(berkas.slice(0, 8).map(perkecilFoto));
      atur({ jenis: "proses", teks: `Menempel ${siap.length} foto ke spreadsheet… (±1 menit, berkasnya besar)`, pratinjau: siap.map((x) => x.pratinjau) });
      const r = await fetch("/api/log-ms/foto/tambah", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kapal, barisKe: b.barisKe, foto: siap.map(({ data, mime, w, h }) => ({ data, mime, w, h })) }),
      });
      const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
      if (!j.ok) throw new Error(j.error || "gagal");
      await muatFoto();
      atur({ jenis: "ok", teks: `${siap.length} foto tersimpan di spreadsheet` });
      setTimeout(() => atur(null), 8000);
    } catch (e: any) {
      atur({ jenis: "galat", teks: `Gagal: ${String(e?.message || e)}` });
    } finally {
      siap.forEach((x) => URL.revokeObjectURL(x.pratinjau));
    }
  }, [muatFoto]);
  const [saring, setSaring] = useState<Saring>("semua");
  const [cari, setCari] = useState("");
  const hariIni = hariIniIso();

  const muat = useCallback(async (segar = false) => {
    setMemuat(true);
    try {
      const r = await fetch(`/api/log-ms${segar ? "?segar=1" : ""}`, { cache: "no-store" });
      const j = await r.json();
      if (!j.ok) { setGalat({ pesan: j.error || "Gagal membaca spreadsheet", belumDiatur: j.belumDiatur }); return; }
      setGalat(null);
      setData(j);
    } catch (e: any) {
      setGalat({ pesan: String(e?.message || e) });
    } finally {
      setMemuat(false);
    }
    // foto menyusul: unduhan xlsx-nya besar, tabel tidak perlu menunggu
    try {
      setFotoGalat("");
      const r = await fetch(`/api/log-ms/foto${segar ? "?segar=1" : ""}`, { cache: "no-store" });
      const j = await r.json();
      if (j.ok) setIndeksFoto(j.indeks); else setFotoGalat(j.error || "foto gagal dibaca");
    } catch (e: any) {
      setFotoGalat(String(e?.message || e));
    }
  }, []);
  useEffect(() => { muat(); }, [muat]);

  const petaFoto = useMemo(() => (data && indeksFoto ? pasangFoto(data.lembar, indeksFoto) : null), [data, indeksFoto]);
  const jumlahFoto = useMemo(() => Object.values(petaFoto || {}).reduce((a, p) => a + Object.values(p).flat().length, 0), [petaFoto]);

  // lihat foto besar: Esc menutup
  useEffect(() => {
    if (!besar) return;
    const t = (e: KeyboardEvent) => { if (e.key === "Escape") setBesar(null); };
    window.addEventListener("keydown", t);
    return () => window.removeEventListener("keydown", t);
  }, [besar]);

  const lembarAktif = data?.lembar.find((l) => l.gid === tab) || null;

  const saringBaris = useCallback((l: LembarLog) => {
    const kata = cari.toLowerCase().split(/\s+/).filter(Boolean);
    return l.baris.filter((b) => {
      const st = statusBaris(b);
      if (saring === "open" && st === "close") return false;
      if (saring === "close" && st !== "close") return false;
      if (saring === "lewat" && !lewatTempo(b, hariIni)) return false;
      if (!kata.length) return true;
      const jerami = KUNCI_KOLOM.map((k) => b[k]).join(" ").toLowerCase();
      return kata.every((k) => jerami.includes(k));
    });
  }, [cari, saring, hariIni]);

  const rekap = useMemo(() => (data?.lembar || []).map((l) => ({ l, r: rekapLembar(l, hariIni) })), [data, hariIni]);
  const total = useMemo(() => rekap.reduce((a, { r }) => ({
    total: a.total + r.total, open: a.open + r.open + r.lain, close: a.close + r.close, lewat: a.lewat + r.lewat,
  }), { total: 0, open: 0, close: 0, lewat: 0 }), [rekap]);

  /** daftar temuan terbuka seluruh kapal, urut jatuh tempo — untuk tab rekap */
  const terbuka = useMemo(() => (data?.lembar || []).flatMap((l) => l.baris
    .filter((b) => statusBaris(b) !== "close")
    .map((b) => ({ l, b, iso: tanggalIso(b.jatuhTempo) })))
    .filter(({ l, b }) => saringBaris({ ...l, baris: [b] }).length > 0)
    .sort((a, b) => (a.iso || "9999").localeCompare(b.iso || "9999")), [data, saringBaris]);

  const persen = total.total ? Math.round((total.close / total.total) * 100) : 0;

  return (
    <main className="mx-auto max-w-[110rem] px-4 py-6">
      {/* ── kepala ── */}
      <header className="asdp-gradient mb-5 rounded-[1.75rem] p-[1.5px] elev-lg anim-in">
        <div className="glass hero-glow flex flex-wrap items-center gap-4 rounded-[calc(1.75rem-1.5px)] px-5 py-5 sm:px-6">
          <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-600 text-2xl text-white shadow-lg">⚓</div>
          <div className="min-w-[16rem] flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.16em] text-amber-800 ring-1 ring-amber-200">Marine Superintendent</span>
              <span className="text-[10px] font-medium text-slate-400">B.HSE.1.3.02.00.08-TS · tersambung ke spreadsheet</span>
            </div>
            <h1 className="asdp-text-gradient text-2xl font-extrabold leading-tight">Log Status Temuan Kapal</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              {data ? <>Dibaca dari <b>{data.judulBerkas || "spreadsheet MS"}</b> · {jam(data.diambilPada)}
                {" · "}{fotoGalat ? <span className="text-amber-700">foto gagal dibaca</span>
                  : petaFoto ? <>{jumlahFoto} foto bukti</> : <span className="text-slate-400">memuat foto…</span>}</> : "Membaca spreadsheet…"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => muat(true)} disabled={memuat} className="btn btn-ghost text-xs disabled:opacity-40">
              {memuat ? "⏳ Membaca…" : "🔄 Tarik terbaru"}
            </button>
            {data && (
              <>
                <a href={data.urlSpreadsheet} target="_blank" rel="noreferrer" className="btn btn-ghost text-xs">↗ Buka spreadsheet</a>
                <a href={`/api/log-ms/ekspor${lembarAktif ? `?kapal=${encodeURIComponent(lembarAktif.kapal)}` : ""}`}
                  className="btn btn-primary text-xs" title="Format sama dengan lembar aslinya (tanpa foto tertempel)">
                  ⬇ Unduh Excel {lembarAktif ? lembarAktif.kapal : "semua kapal"}
                </a>
              </>
            )}
          </div>
        </div>
      </header>

      {galat && (
        <div className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          {galat.belumDiatur
            ? <>Spreadsheet belum disambungkan. Isi <code className="rounded bg-white px-1">LOG_MS_SHEET_ID</code> di pengaturan server (.env.local / Vercel) dengan ID spreadsheet Log Status MS.</>
            : <>Gagal membaca spreadsheet: {galat.pesan}. Data terakhir yang berhasil dibaca tetap ditampilkan bila ada.</>}
        </div>
      )}

      {data && (
        <>
          {/* ── ringkas ── */}
          <section className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Total temuan", nilai: total.total, ket: `${data.lembar.length} kapal`, warna: "text-slate-900 dark:text-white" },
              { label: "Masih Open", nilai: total.open, ket: "belum ditutup", warna: "text-rose-600" },
              { label: "Sudah Close", nilai: total.close, ket: `${persen}% tertutup`, warna: "text-emerald-600" },
              { label: "Lewat jatuh tempo", nilai: total.lewat, ket: "Open & tempo sudah lewat", warna: "text-rose-700" },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl bg-white/90 px-4 py-3 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900/80 dark:ring-slate-700">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-400">{k.label}</p>
                <p className={`text-2xl font-extrabold tabular-nums ${k.warna}`}>{k.nilai}</p>
                <p className="text-[11px] text-slate-500">{k.ket}</p>
              </div>
            ))}
          </section>

          {/* ── saringan ── */}
          <section className="mb-3 flex flex-wrap items-center gap-2">
            {([
              ["semua", "Semua"], ["open", "Open"], ["close", "Close"], ["lewat", "Lewat tempo"],
            ] as [Saring, string][]).map(([id, lab]) => (
              <button key={id} onClick={() => setSaring(id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold ring-1 transition ${saring === id
                  ? "bg-slate-900 text-white ring-slate-900 dark:bg-slate-700"
                  : "bg-white text-slate-600 ring-slate-200 hover:ring-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700"}`}>
                {lab}
              </button>
            ))}
            <input value={cari} onChange={(e) => setCari(e.target.value)} placeholder="cari temuan, prosedur, tindakan…"
              className="ml-auto w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-sky-400 dark:border-slate-600 dark:bg-slate-800 sm:w-72" />
          </section>

          {/* ── isi tab ── */}
          {tab === REKAP || !lembarAktif ? (
            <section className="space-y-4">
              <div className="overflow-x-auto rounded-2xl bg-white/90 ring-1 ring-slate-200 dark:bg-slate-900/80 dark:ring-slate-700">
                <table className="w-full min-w-[44rem] text-sm">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-800">
                    <tr>
                      <th className="px-3 py-2 text-left">Kapal</th>
                      <th className="px-3 py-2 text-right">Temuan</th>
                      <th className="px-3 py-2 text-right">Open</th>
                      <th className="px-3 py-2 text-right">Close</th>
                      <th className="px-3 py-2 text-left">Kemajuan</th>
                      <th className="px-3 py-2 text-right">Lewat tempo</th>
                      <th className="px-3 py-2 text-left">Tempo terdekat</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rekap.map(({ l, r }) => {
                      const p = r.total ? Math.round((r.close / r.total) * 100) : 0;
                      return (
                        <tr key={l.gid} onClick={() => setTab(l.gid)}
                          className="cursor-pointer border-t border-slate-100 hover:bg-sky-50/60 dark:border-slate-800 dark:hover:bg-slate-800/60">
                          <td className="px-3 py-2 font-bold text-slate-800 dark:text-slate-100">{l.kapal}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.total}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums text-rose-600">{r.open + r.lain}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums text-emerald-600">{r.close}</td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-28 overflow-hidden rounded-full bg-rose-100">
                                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${p}%` }} />
                              </div>
                              <span className="text-[11px] tabular-nums text-slate-500">{p}%</span>
                            </div>
                          </td>
                          <td className={`px-3 py-2 text-right tabular-nums ${r.lewat ? "font-extrabold text-rose-700" : "text-slate-400"}`}>{r.lewat}</td>
                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{tglPendek(r.tempoTerdekat)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="rounded-2xl bg-white/90 ring-1 ring-slate-200 dark:bg-slate-900/80 dark:ring-slate-700">
                <h2 className="border-b border-slate-100 px-4 py-2.5 text-xs font-extrabold uppercase tracking-[0.12em] text-slate-500 dark:border-slate-800">
                  Temuan belum ditutup — urut jatuh tempo ({terbuka.length})
                </h2>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {terbuka.map(({ l, b, iso }, i) => {
                    const telat = lewatTempo(b, hariIni);
                    return (
                      <li key={`${l.gid}-${b.no}-${i}`} onClick={() => setTab(l.gid)}
                        className="flex cursor-pointer flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-sky-50/60 dark:hover:bg-slate-800/60">
                        <span className={`mt-0.5 shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-bold tabular-nums ring-1 ${telat
                          ? "bg-rose-100 text-rose-700 ring-rose-200" : "bg-amber-50 text-amber-800 ring-amber-200"}`}>
                          {iso ? tglPendek(iso) : b.jatuhTempo || "tanpa tempo"}
                        </span>
                        <span className="shrink-0 text-xs font-extrabold text-slate-700 dark:text-slate-200">{l.kapal}</span>
                        <span className="min-w-[12rem] flex-1 text-xs text-slate-600 dark:text-slate-300">{b.uraian}</span>
                        <span className="text-[11px] font-semibold" style={{ color: WARNA_LOG.open }}>{b.keterangan || "Open"}</span>
                      </li>
                    );
                  })}
                  {!terbuka.length && <li className="px-4 py-6 text-center text-sm text-slate-400">Tidak ada temuan terbuka yang cocok.</li>}
                </ul>
              </div>
            </section>
          ) : (
            <Lembar l={lembarAktif} baris={saringBaris(lembarAktif)} hariIni={hariIni}
              foto={petaFoto ? petaFoto[lembarAktif.kapal] || {} : null} lihat={setBesar}
              bisaTulis={!!data.bisaTulis} unggah={(b, f) => unggah(lembarAktif.kapal, b, f)} status={statusUnggah} />
          )}

          {/* ── tab lembar ala spreadsheet ── */}
          <nav className="sticky bottom-0 z-20 mt-3 flex gap-1 overflow-x-auto rounded-xl bg-slate-100/95 p-1.5 ring-1 ring-slate-200 backdrop-blur dark:bg-slate-800/95 dark:ring-slate-700">
            <button onClick={() => setTab(REKAP)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${tab === REKAP
                ? "bg-white text-emerald-700 shadow ring-1 ring-slate-200 dark:bg-slate-700 dark:text-emerald-300" : "text-slate-500 hover:bg-white/70"}`}>
              📊 Rekap
            </button>
            {rekap.map(({ l, r }) => (
              <button key={l.gid} onClick={() => setTab(l.gid)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition ${tab === l.gid
                  ? "bg-white text-emerald-700 shadow ring-1 ring-slate-200 dark:bg-slate-700 dark:text-emerald-300" : "text-slate-600 hover:bg-white/70 dark:text-slate-300"}`}>
                {l.kapal}
                {(r.open + r.lain) > 0 && <span className="ml-1.5 rounded-full bg-rose-500 px-1.5 text-[10px] text-white">{r.open + r.lain}</span>}
              </button>
            ))}
          </nav>
        </>
      )}
      {besar && (
        <div onClick={() => setBesar(null)} role="dialog" aria-label="Foto bukti"
          className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4 backdrop-blur-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={urlFoto(besar)} alt="Foto bukti" className="max-h-[90vh] max-w-[95vw] rounded-lg object-contain shadow-2xl" />
          <div className="absolute right-4 top-4 flex gap-2">
            <a href={urlFoto(besar)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
              className="rounded-lg bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-800">↗ Buka asli</a>
            <button onClick={() => setBesar(null)} className="rounded-lg bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-800">✕ Tutup</button>
          </div>
        </div>
      )}
    </main>
  );
}
