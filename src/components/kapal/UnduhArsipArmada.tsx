"use client";
/**
 * Unduh arsip Dokumen Kapal PER BULAN — satu bulan atau rentang bulan, untuk
 * semua kapal atau kapal pilihan — sebagai satu ZIP yang tersusun rapi.
 *
 * Arsip kapal dibaca per bulan (bulan adalah satuan tagihan borangnya), jadi
 * permintaan yang paling sering bukan "semua berkas kapal X" melainkan "semua
 * kiriman Oktober" atau "Agustus sampai Oktober" untuk diserahkan/diarsipkan.
 *
 * Susunan folder bisa dipilih:
 *   Bulan → Kapal → Golongan   (bawaan; cocok untuk arsip bulanan)
 *   Kapal → Bulan → Golongan   (cocok untuk menyerahkan arsip per kapal)
 * Folder bulan bernama "2026-10 Oktober 2026" dan folder golongan bernomor
 * ("05 Laporan Mesin") supaya di Explorer urutannya sama dengan di layar.
 * Di akar ZIP ada _DAFTAR ISI.csv: satu baris per berkas, bisa dibuka di Excel.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { saveAs } from "file-saver";
import { bulanIndo } from "@/lib/lapor/types";
import { golonganArsip } from "@/lib/portal/dokumen";
import {
  ButirZip, DokZip, Gagal, aman, bulanDari, folderBulan, folderGolonganBernomor, folderKapal,
  kunciUnduh, namaRapi, pembuatJalur, rakitZip, ukuranRamah,
} from "@/lib/portal/zipDokumen";

export interface ArsipKapal { kapal: string; daftar: DokZip[]; borang: DokZip[] }

type Susunan = "bulan" | "kapal";

const pendek = (k: string) => k.replace(/^KMP\.?\s*/i, "");

/** "Oktober 2026" / "Agustus s.d. Oktober 2026" / "Desember 2025 s.d. Februari 2026" */
function labelRentang(dari: string, sampai: string) {
  if (dari === sampai) return bulanIndo(dari);
  const [a, b] = [bulanIndo(dari), bulanIndo(sampai)];
  return dari.slice(0, 4) === sampai.slice(0, 4) ? `${a.split(" ")[0]} s.d. ${b}` : `${a} s.d. ${b}`;
}

/** sel CSV untuk Excel berlokal Indonesia: pemisah titik koma, kutip bila perlu */
const sel = (v: unknown) => {
  const t = String(v ?? "");
  return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export default function UnduhArsipArmada({ armada }: { armada: ArsipKapal[] }) {
  const [buka, setBuka] = useState(false);
  const bulanAda = useMemo(() => {
    const s = new Set<string>();
    armada.forEach((a) => a.daftar.concat(a.borang || []).forEach((d) => { const b = bulanDari(d.tanggal); if (b) s.add(b); }));
    return Array.from(s).sort().reverse();
  }, [armada]);
  const [dari, setDari] = useState("");
  const [sampai, setSampai] = useState("");
  const [kapalPilih, setKapalPilih] = useState<Set<string> | null>(null);   // null = semua
  const [ikutArsip, setIkutArsip] = useState(true);
  const [ikutBorang, setIkutBorang] = useState(true);
  const [susunan, setSusunan] = useState<Susunan>("bulan");
  const [jalan, setJalan] = useState(false);
  const [maju, setMaju] = useState({ selesai: 0, total: 0, bita: 0, tahap: "" });
  const [hasil, setHasil] = useState<{ ok: number; total: number; gagal: Gagal[]; nama: string } | null>(null);
  const batal = useRef<AbortController | null>(null);

  // bawaan: bulan terbaru saja
  useEffect(() => {
    if (bulanAda.length && !dari) { setDari(bulanAda[0]); setSampai(bulanAda[0]); }
  }, [bulanAda, dari]);

  useEffect(() => {
    if (!jalan) return;
    const tahan = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", tahan);
    return () => window.removeEventListener("beforeunload", tahan);
  }, [jalan]);
  useEffect(() => () => { batal.current?.abort(); }, []);

  // rentang dibalik bila "dari" lebih baru dari "sampai"
  const [awal, akhir] = dari <= sampai ? [dari, sampai] : [sampai, dari];

  const pilihan = useMemo(() => {
    const out: { kapal: string; d: DokZip }[] = [];
    armada.forEach((a) => {
      if (kapalPilih && !kapalPilih.has(a.kapal)) return;
      const dok = (ikutArsip ? a.daftar : []).concat(ikutBorang ? a.borang || [] : []);
      dok.forEach((d) => {
        const b = bulanDari(d.tanggal);
        if (b && b >= awal && b <= akhir) out.push({ kapal: a.kapal, d });
      });
    });
    return out;
  }, [armada, kapalPilih, ikutArsip, ikutBorang, awal, akhir]);

  const berkas = pilihan.flatMap(({ kapal, d }) => d.berkas.filter((f) => f.fileId).map((f) => ({ kapal, d, f })));
  const totalBita = berkas.reduce((n, x) => n + (Number(x.f.ukuran) || 0), 0);
  const perKapal = useMemo(() => {
    const m = new Map<string, number>();
    armada.forEach((a) => {
      const dok = (ikutArsip ? a.daftar : []).concat(ikutBorang ? a.borang || [] : []);
      const n = dok.filter((d) => { const b = bulanDari(d.tanggal); return b && b >= awal && b <= akhir; })
        .reduce((s, d) => s + d.berkas.filter((f) => f.fileId).length, 0);
      m.set(a.kapal, n);
    });
    return m;
  }, [armada, ikutArsip, ikutBorang, awal, akhir]);

  /* pratinjau memakai berkas pertama yang benar-benar akan masuk ZIP */
  const contoh = pilihan.find((x) => x.d.berkas.some((f) => f.fileId)) || pilihan[0];
  const cBulan = folderBulan(contoh?.d.tanggal || awal);
  const cKapal = folderKapal(contoh?.kapal || armada[0]?.kapal || "KMP");
  const cGol = contoh ? folderGolonganBernomor(contoh.d.jenis) : "—";

  const satuKapal = kapalPilih && kapalPilih.size === 1 ? Array.from(kapalPilih)[0] : "";
  const rentang = awal && akhir ? labelRentang(awal, akhir) : "";
  const namaAkar = aman(`Dokumen Kapal - ${rentang}${satuKapal ? ` - ${folderKapal(satuKapal)}` : ""}`);

  const mulai = async () => {
    if (!berkas.length) return;
    if (kunciUnduh.jalan) { window.alert("Masih ada unduhan lain yang berjalan. Tunggu sampai selesai dulu."); return; }
    if (totalBita > 400 * 1_048_576 &&
      !window.confirm(`${berkas.length} berkas, sekitar ${ukuranRamah(totalBita)}. Penarikan bisa makan waktu lama dan memakai banyak memori peramban. Lanjutkan?`)) return;

    kunciUnduh.jalan = true;
    const ctl = new AbortController();
    batal.current = ctl;
    setJalan(true); setHasil(null);

    const jalur = pembuatJalur();
    const butir: ButirZip[] = berkas
      .slice()
      .sort((x, y) => (x.d.tanggal || "").localeCompare(y.d.tanggal || "") || x.kapal.localeCompare(y.kapal))
      .map(({ kapal, d, f }) => {
        const bln = aman(folderBulan(d.tanggal));
        const kpl = folderKapal(kapal);
        const gol = folderGolonganBernomor(d.jenis);
        const folder = susunan === "bulan" ? `${namaAkar}/${bln}/${kpl}/${gol}` : `${namaAkar}/${kpl}/${bln}/${gol}`;
        return { f, d, kapal, jalur: jalur(folder, f.nama ? namaRapi(f.nama) : `berkas-${f.fileId}`) };
      });

    try {
      const r = await rakitZip(butir, {
        signal: ctl.signal,
        akar: namaAkar,
        maju: setMaju,
        tambahan: (gagal, berhasil) => ({
          [`${namaAkar}/_DAFTAR ISI.csv`]: "﻿" + [
            ["No", "Bulan", "Kapal", "Golongan", "Judul dokumen", "Tanggal", "Nama asli di Drive", "Ukuran (KB)", "Status", "Lokasi di ZIP"].join(";"),
            ...butir.map((x, i) => [
              i + 1, bulanIndo(bulanDari(x.d.tanggal)), x.kapal, golonganArsip(x.d.jenis)?.label || x.d.jenis,
              x.d.judul, x.d.tanggal || "", x.f.nama, Math.round((Number(x.f.ukuran) || 0) / 1024),
              berhasil.has(x.jalur) ? "ada" : "GAGAL — lihat _GAGAL DIUNDUH.txt",
              x.jalur.slice(namaAkar.length + 1),
            ].map(sel).join(";")),
          ].join("\r\n"),
        }),
      });
      if (ctl.signal.aborted) return;
      const nama = `${namaAkar}.zip`;
      if (r.blob) saveAs(r.blob, nama);
      setHasil({ ok: r.ok, total: butir.length, gagal: r.gagal, nama });
    } catch (e: any) {
      setHasil({ ok: 0, total: butir.length, gagal: [{ nama: "—", judul: "—", alasan: e?.message || String(e), drive: "" }], nama: "" });
    } finally {
      kunciUnduh.jalan = false;
      batal.current = null;
      setJalan(false);
    }
  };

  const persen = maju.total ? Math.round((maju.selesai / maju.total) * 100) : 0;
  const KELAS_PILIH = "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-800 outline-none focus:border-sky-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";
  const togKapal = (k: string) => setKapalPilih((lama) => {
    const s = new Set(lama || armada.map((a) => a.kapal));
    if (s.has(k)) s.delete(k); else s.add(k);
    return s.size === armada.length ? null : s;
  });

  return (
    <>
      <button onClick={() => setBuka(true)} disabled={!bulanAda.length}
        className="inline-flex items-center gap-1.5 rounded-xl bg-[#16357f] px-3 py-2 text-[11.5px] font-bold text-white transition hover:bg-[#12296a] disabled:opacity-50">
        ⬇️ Unduh per bulan
      </button>

      {buka && (
        <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm" onClick={() => !jalan && setBuka(false)}>
          <div onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
            <div className="mb-3 flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-black text-slate-900 dark:text-white">Unduh arsip Dokumen Kapal</h2>
                <p className="text-[11.5px] text-slate-500">Satu bulan atau rentang bulan, jadi satu ZIP yang foldernya sudah tersusun.</p>
              </div>
              <button onClick={() => !jalan && setBuka(false)} aria-label="Tutup"
                className="rounded-lg px-2 text-lg leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800">✕</button>
            </div>

            {/* ── rentang bulan ── */}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Dari bulan</span>
                <select value={dari} onChange={(e) => setDari(e.target.value)} disabled={jalan} className={KELAS_PILIH}>
                  {bulanAda.map((b) => <option key={b} value={b}>{bulanIndo(b)}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Sampai bulan</span>
                <select value={sampai} onChange={(e) => setSampai(e.target.value)} disabled={jalan} className={KELAS_PILIH}>
                  {bulanAda.map((b) => <option key={b} value={b}>{bulanIndo(b)}</option>)}
                </select>
              </label>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {bulanAda.slice(0, 6).map((b) => (
                <button key={b} onClick={() => { setDari(b); setSampai(b); }} disabled={jalan}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ring-1 transition ${awal === b && akhir === b
                    ? "bg-[#16357f] text-white ring-[#16357f]" : "bg-white text-slate-600 ring-slate-200 hover:ring-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700"}`}>
                  {bulanIndo(b)}
                </button>
              ))}
              {bulanAda.length >= 3 && (
                <button onClick={() => { setDari(bulanAda[2]); setSampai(bulanAda[0]); }} disabled={jalan}
                  className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
                  3 bulan terakhir
                </button>
              )}
            </div>

            {/* ── kapal ── */}
            <div className="mt-4">
              <div className="mb-1 flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Kapal</span>
                <button onClick={() => setKapalPilih(null)} disabled={jalan} className="text-[11px] font-bold text-sky-700 hover:underline dark:text-sky-400">semua</button>
                <button onClick={() => setKapalPilih(new Set())} disabled={jalan} className="text-[11px] font-bold text-slate-500 hover:underline">kosongkan</button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {armada.map((a) => {
                  const on = !kapalPilih || kapalPilih.has(a.kapal);
                  const n = perKapal.get(a.kapal) || 0;
                  return (
                    <button key={a.kapal} onClick={() => togKapal(a.kapal)} disabled={jalan}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ring-1 transition ${on
                        ? "bg-emerald-50 text-emerald-800 ring-emerald-300 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-800"
                        : "bg-white text-slate-400 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700"}`}>
                      {on ? "✓ " : ""}{pendek(a.kapal)} <span className={n ? "opacity-70" : "opacity-40"}>· {n}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ── isi & susunan ── */}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Isi</span>
                <label className="flex items-center gap-2 text-[12.5px] text-slate-700 dark:text-slate-200">
                  <input type="checkbox" checked={ikutArsip} onChange={(e) => setIkutArsip(e.target.checked)} disabled={jalan} />
                  Arsip dokumen (berita acara, temuan, sertifikat, …)
                </label>
                <label className="mt-1 flex items-center gap-2 text-[12.5px] text-slate-700 dark:text-slate-200">
                  <input type="checkbox" checked={ikutBorang} onChange={(e) => setIkutBorang(e.target.checked)} disabled={jalan} />
                  Borang bulanan (permintaan & laporan deck/mesin)
                </label>
              </div>
              <div>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">Susunan folder</span>
                {([["bulan", "Bulan → Kapal → Golongan"], ["kapal", "Kapal → Bulan → Golongan"]] as [Susunan, string][]).map(([id, l]) => (
                  <label key={id} className="mt-0.5 flex items-center gap-2 text-[12.5px] text-slate-700 dark:text-slate-200">
                    <input type="radio" name="susunan" checked={susunan === id} onChange={() => setSusunan(id)} disabled={jalan} />
                    {l}
                  </label>
                ))}
              </div>
            </div>

            {/* ── pratinjau susunan ── */}
            <div className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800/60 dark:text-slate-300 dark:ring-slate-700">
              <div className="font-bold text-slate-800 dark:text-slate-100">📦 {namaAkar}.zip</div>
              <div>├─ _DAFTAR ISI.csv</div>
              <div>└─ {susunan === "bulan" ? cBulan : cKapal}/</div>
              <div>&nbsp;&nbsp;&nbsp;└─ {susunan === "bulan" ? cKapal : cBulan}/</div>
              <div>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;└─ {cGol}/ … berkas</div>
            </div>

            {/* ── ringkas & tombol ── */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 text-[12.5px] text-slate-600 dark:text-slate-300">
                <b className="text-slate-900 dark:text-white">{rentang || "—"}</b> · {pilihan.length} dokumen ·{" "}
                <b className="text-slate-900 dark:text-white">{berkas.length} berkas</b> · {ukuranRamah(totalBita)}
              </p>
              {jalan ? (
                <button onClick={() => batal.current?.abort()}
                  className="rounded-xl bg-slate-100 px-3 py-2 text-[12px] font-bold text-slate-700 hover:bg-rose-100 hover:text-rose-700 dark:bg-slate-800 dark:text-slate-200">
                  Batal
                </button>
              ) : (
                <button onClick={mulai} disabled={!berkas.length}
                  className="rounded-xl bg-[#16357f] px-4 py-2 text-[12px] font-bold text-white transition hover:bg-[#12296a] disabled:opacity-40">
                  ⬇️ Unduh ZIP
                </button>
              )}
            </div>

            {jalan && (
              <div className="mt-3">
                <p className="text-[11.5px] text-slate-500">{maju.tahap} · {maju.selesai}/{maju.total} · {ukuranRamah(maju.bita)}</p>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-[#16357f] transition-all" style={{ width: `${persen}%` }} />
                </div>
              </div>
            )}

            {hasil && !!hasil.ok && (
              <p className="mt-3 break-all rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11.5px] font-semibold text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-800">
                ✓ {hasil.ok} dari {hasil.total} berkas tersimpan · {hasil.nama}
              </p>
            )}
            {hasil && !hasil.ok && (
              <p className="mt-3 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11.5px] font-semibold text-rose-800 ring-1 ring-rose-200">
                Tidak ada berkas yang berhasil ditarik.
              </p>
            )}
            {hasil && !!hasil.gagal.length && (
              <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 ring-1 ring-amber-200 dark:bg-amber-950 dark:ring-amber-800">
                <p className="text-[11.5px] font-bold text-amber-900 dark:text-amber-200">
                  {hasil.gagal.length} berkas tidak ikut — unduh langsung dari Drive:
                </p>
                <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto">
                  {hasil.gagal.map((g, i) => (
                    <li key={i} className="text-[11px] leading-snug text-amber-900 dark:text-amber-100">
                      {g.drive
                        ? <a href={g.drive} target="_blank" rel="noreferrer" className="font-bold underline">{g.nama}</a>
                        : <span className="font-bold">{g.nama}</span>}
                      <span className="block text-amber-700 dark:text-amber-300">{g.judul} — {g.alasan}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
