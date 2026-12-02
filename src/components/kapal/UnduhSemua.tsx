"use client";
/**
 * Unduh semua berkas dokumen kapal sekaligus, sebagai satu ZIP.
 *
 * Sebelumnya berkas hanya bisa diunduh satu per satu dari penampil: untuk
 * mengumpulkan arsip satu kapal (borang bulanan + berita acara + temuan),
 * orang kantor membuka puluhan berkas bergantian. Pekerjaannya sebenarnya
 * "kumpulkan arsip kapal ini", jadi tombolnya juga satu.
 *
 * ZIP-nya disusun DI PERAMBAN, bukan di server. Tiap berkas ditarik lewat
 * /api/lapor/isi (jalur yang sama dengan tombol Unduh di penampil), satu per
 * satu dengan sedikit paralel. Server yang merakit ZIP berisi puluhan berkas
 * akan menabrak batas waktu fungsi; di peramban, tiap berkas berdiri sendiri,
 * kemajuannya terlihat, dan satu berkas yang gagal tidak menggagalkan semuanya.
 *
 * Berkas yang gagal TIDAK disembunyikan: namanya dicatat di dalam ZIP
 * (_GAGAL DIUNDUH.txt) dan ditampilkan di layar lengkap dengan tautan Drive-nya.
 * ZIP yang diam-diam kurang isi lebih berbahaya daripada unduhan yang gagal,
 * sebab ia dipercaya lengkap.
 */
import { useEffect, useRef, useState } from "react";
import { saveAs } from "file-saver";
import { bulanIndo } from "@/lib/lapor/types";
import {
  DokZip, Gagal, aman, folderBulan, folderGolonganBernomor, folderKapal,
  kunciUnduh, namaRapi, pembuatJalur, rakitZip, ukuranRamah,
} from "@/lib/portal/zipDokumen";

export default function UnduhSemua({ kapal, dokumen, bulan, kecil }: {
  kapal: string;
  dokumen: DokZip[];
  /** YYYY-MM bila hanya satu bulan — dipakai untuk nama ZIP */
  bulan?: string;
  /** tampilan ringkas untuk kepala rumpun bulan */
  kecil?: boolean;
}) {
  const [jalan, setJalan] = useState(false);
  const [maju, setMaju] = useState({ selesai: 0, total: 0, bita: 0, tahap: "" });
  const [hasil, setHasil] = useState<{ ok: number; total: number; gagal: Gagal[]; nama: string } | null>(null);
  const batal = useRef<AbortController | null>(null);

  const berkas = dokumen.flatMap((d) => d.berkas.filter((f) => f.fileId).map((f) => ({ f, d })));
  const totalBita = berkas.reduce((n, x) => n + (Number(x.f.ukuran) || 0), 0);

  /* halaman ditinggal saat ZIP setengah jadi = semua yang sudah ditarik hilang */
  useEffect(() => {
    if (!jalan) return;
    const tahan = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", tahan);
    return () => window.removeEventListener("beforeunload", tahan);
  }, [jalan]);

  useEffect(() => () => { batal.current?.abort(); }, []);

  if (!berkas.length) return null;

  const mulai = async () => {
    if (kunciUnduh.jalan) { window.alert("Masih ada unduhan lain yang berjalan. Tunggu sampai selesai dulu."); return; }
    if (totalBita > 300 * 1_048_576 &&
      !window.confirm(`${berkas.length} berkas, sekitar ${ukuranRamah(totalBita)}. Penarikan bisa makan waktu lama. Lanjutkan?`)) return;

    kunciUnduh.jalan = true;
    const ctl = new AbortController();
    batal.current = ctl;
    setJalan(true); setHasil(null);

    const akar = folderKapal(kapal);
    const jalur = pembuatJalur();
    const butir = berkas.map(({ f, d }) => ({
      f, d,
      jalur: jalur(`${akar}/${aman(folderBulan(d.tanggal))}/${folderGolonganBernomor(d.jenis)}`, f.nama ? namaRapi(f.nama) : `berkas-${f.fileId}`),
    }));
    const tgl = new Date().toISOString().slice(0, 10);
    const namaZip = `${akar} - Dokumen Kapal${bulan ? ` - ${bulanIndo(bulan)}` : ""} - ${tgl}.zip`;

    try {
      const r = await rakitZip(butir, { signal: ctl.signal, akar, maju: setMaju });
      if (ctl.signal.aborted) return;
      if (r.blob) saveAs(r.blob, namaZip);
      setHasil({ ok: r.ok, total: berkas.length, gagal: r.gagal, nama: namaZip });
    } catch (e: any) {
      setHasil({ ok: 0, total: berkas.length, gagal: [{ nama: "—", judul: "—", alasan: e?.message || String(e), drive: "" }], nama: "" });
    } finally {
      kunciUnduh.jalan = false;
      batal.current = null;
      setJalan(false);
    }
  };

  const persen = maju.total ? Math.round((maju.selesai / maju.total) * 100) : 0;

  return (
    <>
      <button onClick={mulai} disabled={jalan}
        title={`Unduh ${berkas.length} berkas (${ukuranRamah(totalBita)}) sebagai satu ZIP`}
        className={kecil
          ? "shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold text-[#16357f] ring-1 ring-[#16357f]/30 transition hover:bg-[#16357f] hover:text-white disabled:opacity-50 dark:text-sky-300 dark:ring-sky-700"
          : "inline-flex items-center gap-1.5 rounded-lg bg-[#16357f] px-3 py-1.5 text-[11.5px] font-bold text-white transition hover:bg-[#12296a] disabled:opacity-60"}>
        {jalan
          ? `Mengunduh ${maju.selesai}/${maju.total}…`
          : kecil ? `⬇ Unduh ${berkas.length}` : `⬇️ Unduh semua (${berkas.length} berkas · ${ukuranRamah(totalBita)})`}
      </button>

      {(jalan || hasil) && (
        <div className="fixed bottom-4 right-4 z-[70] w-[22rem] max-w-[calc(100vw-2rem)] rounded-2xl bg-white p-4 text-left shadow-2xl ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-black text-slate-900 dark:text-white">
                {kapal}{bulan ? ` · ${bulanIndo(bulan)}` : ""}
              </p>
              <p className="text-[11.5px] text-slate-500">
                {jalan
                  ? `${maju.tahap} · ${maju.selesai}/${maju.total} · ${ukuranRamah(maju.bita)}`
                  : hasil && hasil.ok
                    ? `${hasil.ok} dari ${hasil.total} berkas tersimpan di ZIP`
                    : "Tidak ada berkas yang berhasil ditarik"}
              </p>
            </div>
            {jalan ? (
              <button onClick={() => batal.current?.abort()}
                className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 text-[11.5px] font-bold text-slate-700 hover:bg-rose-100 hover:text-rose-700 dark:bg-slate-800 dark:text-slate-200">
                Batal
              </button>
            ) : (
              <button onClick={() => setHasil(null)} aria-label="Tutup"
                className="shrink-0 rounded-lg px-2 text-lg leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800">✕</button>
            )}
          </div>

          {jalan && (
            <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="h-full rounded-full bg-[#16357f] transition-all" style={{ width: `${persen}%` }} />
            </div>
          )}

          {hasil && !!hasil.ok && (
            <p className="mt-2 break-all rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-200 dark:ring-emerald-800">
              ✓ {hasil.nama}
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
                    <span className="block text-amber-700 dark:text-amber-300">{g.alasan}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </>
  );
}
