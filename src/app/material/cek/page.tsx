"use client";

import Link from "next/link";
import { useState, Fragment } from "react";
import { saveAs } from "file-saver";
import { Section } from "@/components/Field";
import type { CekResult } from "@/lib/material/kodeCheck";
import { beritahu } from "@/components/Konfirmasi";
import { salinTeks } from "@/lib/salin";

interface Row {
  id: string;
  nama: string;
  partNumber: string;
  /**
   * Kode material yang SUDAH dipegang — dipakai mencari terbalik.
   *
   * Kolom ini dulu hanya menampilkan hasil. Dijadikan isian karena arah
   * sebaliknya sama seringnya dibutuhkan: kode tertulis di SPPBJ lama atau di
   * layar SAP, dan yang ditanyakan justru barang apa dan part number berapa.
   */
  kode: string;
  /**
   * Jumlah, satuan, dan harga satuan.
   *
   * Layar ini dipakai sambil menyusun RAB: barangnya dicek kodenya di sini,
   * lalu daftarnya dipindah ke berkas anggaran. Tanpa ketiga kolom itu,
   * daftarnya harus disalin dua kali — sekali untuk kodenya, sekali lagi
   * untuk jumlah dan harganya — dan dua salinan selalu berakhir berbeda.
   *
   * Disimpan sebagai teks, bukan angka, supaya yang diketik pemakai tidak
   * diam-diam dibulatkan atau diubah formatnya sebelum ia selesai mengetik.
   */
  kuantiti: string;
  satuan: string;
  harga: string;
}
const uid = () => globalThis.crypto?.randomUUID?.() ?? String(Math.random());
const emptyRow = (): Row =>
  ({ id: uid(), nama: "", partNumber: "", kode: "", kuantiti: "", satuan: "", harga: "" });

/** angka dari ketikan bebas: "1.500.000", "1500000", "2,5" */
const keAngka = (v: string): number => {
  const t = String(v || "").replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
};


interface MetaDb {
  count: number;
  source: string;
  lastSync: number | null;
  error?: string | null;
  liveCount?: number | null;
  minimal?: number;
}

/**
 * Sebut sumber data apa adanya.
 *
 * Sebelumnya layar ini cuma membedakan "live" dan selainnya, lalu selainnya
 * disebut "fallback bundled" — termasuk ketika yang dipakai sebenarnya salinan
 * cadangan yang JAUH lebih baru dan lebih lengkap daripada data bawaan.
 * Akibatnya pesan yang muncul justru menakut-nakuti pada kasus yang baik, dan
 * menyamarkan bedanya dengan kasus yang benar-benar buruk.
 */
function sebutSumber(m: MetaDb): string {
  if (m.source === "live") return "live dari spreadsheet";
  if (m.source === "cadangan") return "salinan cadangan tersimpan";
  return "data bawaan aplikasi (offline)";
}

/**
 * Kenapa bukan live? Dibedakan dua hal yang penanganannya berbeda jauh:
 * spreadsheet yang tak terjangkau (tunggu / periksa jaringan) dan spreadsheet
 * yang terbaca tapi isinya sepotong (tab atau hak aksesnya berubah — harus
 * dibetulkan orang, ditunggu sampai kapan pun tidak akan membaik).
 */
function sebabBukanLive(m: MetaDb): string | null {
  if (m.source === "live") return null;
  if (typeof m.liveCount === "number") {
    return `spreadsheet terbaca tapi hanya ${m.liveCount.toLocaleString("id-ID")} baris` +
      (m.minimal ? ` (minimal ${m.minimal.toLocaleString("id-ID")})` : "") +
      " — periksa tab dan hak akses spreadsheet-nya";
  }
  return "spreadsheet tidak terjangkau";
}

export default function CekKodeMaterial() {
  const [rows, setRows] = useState<Row[]>([emptyRow(), emptyRow(), emptyRow()]);
  const [res, setRes] = useState<Record<string, CekResult>>({});
  const [pick, setPick] = useState<Record<string, number>>({}); // UMUM: index kandidat terpilih per baris
  const [open, setOpen] = useState<Record<string, boolean>>({}); // UMUM: baris rincian kandidat terbuka
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [meta, setMeta] = useState<MetaDb | null>(null);
  const [tersalin, setTersalin] = useState<string>(""); // nama kolom yg baru disalin (utk umpan balik)

  /** Nilai 1 kolom untuk SEMUA baris terisi — dipakai tombol salin di kepala kolom. */
  /**
   * Nilai satu kolom untuk DISALIN, satu entri per baris layar.
   *
   * Baris kosong TIDAK dibuang, dan itu disengaja. Daftar ini hampir selalu
   * berasal dari lembar Excel dan akan ditempel kembali ke lembar yang sama.
   * Kalau baris kosong dibuang, seluruh baris di bawahnya naik satu, dan hasil
   * tempelnya bergeser: kode milik baris 6 mendarat di baris 5. Pergeseran
   * seperti itu tidak memunculkan error apa pun - yang terjadi hanyalah barang
   * yang salah membawa kode yang salah.
   *
   * Yang dipangkas hanya baris kosong di EKOR daftar, karena tiga baris kosong
   * bawaan di bawah tabel bukan bagian dari data dan hanya menambah baris
   * kosong di lembar tujuan.
   */
  const nilaiKolom = (kolom: string): string[] => {
    const terisi = (r: Row) => !!(r.nama.trim() || r.partNumber.trim() || r.kode.trim());
    let akhir = -1;
    rows.forEach((r, i) => { if (terisi(r)) akhir = i; });
    if (akhir < 0) return [];
    return rows
      .slice(0, akhir + 1)
      .map((r, i) => {
        if (!terisi(r)) return "";        // baris kosong tetap kosong, posisinya dijaga
        const x = res[r.id];
        const cand = x?.candidates;
        const sel = cand?.length ? cand[Math.min(pick[r.id] ?? 0, cand.length - 1)] : undefined;
        switch (kolom) {
          case "no": return String(i + 1);
          case "nama": return r.nama;
          case "part": return r.partNumber;
          case "kuantiti": return r.kuantiti;
          case "satuan": return r.satuan;
          case "harga": return r.harga;
          case "kategori": return x?.kategori || (r.kode.trim() ? "KODE" : r.partNumber.trim() ? "SC" : "UMUM");
          case "kode": return sel ? sel.kode : x?.kode || "";
          case "desc": return sel ? sel.desc : x?.desc || "";
          case "po": return sel ? sel.po : x?.po || "";
          case "status": return x?.status || "";
          case "lainnya": return x?.kode2 ? `${x.kode2} — ${x.desc2 || ""}` : "";
          default: return "";
        }
      });
  };

  const salinKolom = async (kolom: string, judul: string) => {
    const isi = nilaiKolom(kolom);
    if (!isi.length) { void beritahu("Belum ada item."); return; }
    if (!isi.some((v) => v.trim())) {
      void beritahu(kolom === "kode" || kolom === "desc" || kolom === "po"
        ? `Kolom ${judul} masih kosong. Klik "Cek Kode Material" dulu.`
        : `Kolom ${judul} masih kosong.`);
      return;
    }
    // 1 nilai per baris -> tempel langsung ke kolom Excel
    if (!(await salinTeks(isi.join("\n")))) {
      void beritahu("Gagal menyalin: browser menolak akses papan klip. Blok teksnya lalu tekan Ctrl+C.");
      return;
    }
    setTersalin(judul);
    setTimeout(() => setTersalin((t) => (t === judul ? "" : t)), 1800);
  };

  /** Salin kode milik satu baris saja. */
  const salinKode = async (id: string, kode: string) => {
    if (!(await salinTeks(kode))) {
      void beritahu(`Gagal menyalin. Klik kode ${kode} lalu tekan Ctrl+C.`);
      return;
    }
    const tanda = `kode:${id}`;
    setTersalin(tanda);
    setTimeout(() => setTersalin((t) => (t === tanda ? "" : t)), 1800);
  };


  // baris export sesuai tabel (ikut kandidat terpilih)
  const exportExcel = async () => {
    const out = rows
      .filter((r) => r.nama.trim() || r.partNumber.trim() || r.kode.trim())
      .map((r, i) => {
        const x = res[r.id];
        const cand = x?.candidates;
        const sel = cand?.length ? cand[Math.min(pick[r.id] ?? 0, cand.length - 1)] : undefined;
        return {
          no: i + 1, nama: r.nama, part: r.partNumber,
          kuantiti: r.kuantiti, satuan: r.satuan, harga: keAngka(r.harga) || "",
          kategori: x?.kategori || (r.kode.trim() ? "KODE" : r.partNumber.trim() ? "SC" : "UMUM"),
          kode: sel ? sel.kode : x?.kode || "", desc: sel ? sel.desc : x?.desc || "",
          po: sel ? sel.po : x?.po || "", status: x?.status || "-",
          lainnya: x?.kode2 ? `${x.kode2} — ${x.desc2 || ""}` : "",
        };
      });
    if (!out.length) { void beritahu("Belum ada item."); return; }
    setExporting(true);
    try {
      const r = await fetch("/api/material/cek-export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows: out }) });
      if (!r.ok) throw new Error((await r.json()).error || "Gagal export");
      saveAs(await r.blob(), `Cek Kode Material ${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e: any) { void beritahu("Gagal: " + (e?.message ?? e)); } finally { setExporting(false); }
  };

  const setRow = (id: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const addRow = () => setRows((rs) => [...rs, emptyRow()]);
  const delRow = (id: string) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.id !== id) : rs));

  /*
    * Urutan tempel mengikuti urutan kolom DI LAYAR, bukan urutan lama.
    * Menempel satu blok Excel dimulai dari sel yang diklik, jadi dua kolom
    * pertama tetap bekerja seperti dulu — yang bertambah cuma kolom
    * sesudahnya.
    */
  const PASTE: (keyof Row)[] =
    ["nama", "partNumber", "kuantiti", "satuan", "harga", "kode"];
  const handlePaste = (startRow: number, startCol: number, e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData("text/plain");
    if (!text || (!text.includes("\t") && !text.includes("\n"))) return;
    e.preventDefault();
    const cells = text.replace(/\r/g, "").replace(/\n$/, "").split("\n").map((r) => r.split("\t"));
    setRows((rs) => {
      const next = [...rs];
      cells.forEach((cols, ri) => {
        const idx = startRow + ri;
        if (!next[idx]) next[idx] = emptyRow();
        else next[idx] = { ...next[idx] };
        cols.forEach((val, ci) => {
          const f = PASTE[startCol + ci];
          if (f) (next[idx] as any)[f] = val.trim();
        });
      });
      return next;
    });
  };

  const cek = async () => {
    const items = rows.filter((r) => r.nama.trim() || r.partNumber.trim() || r.kode.trim())
      .map((r) => ({ id: r.id, nama: r.nama, partNumber: r.partNumber, kode: r.kode }));
    if (!items.length) return;
    setBusy(true);
    try {
      const r = await fetch("/api/material/cek-kode", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Gagal cek");
      const map: Record<string, CekResult> = {};
      (j.results as CekResult[]).forEach((x) => (map[x.id] = x));
      setRes(map);
      setPick({});
      setOpen({});
      if (j.meta) setMeta(j.meta);
    } catch (e: any) {
      void beritahu("Gagal: " + (e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const sync = async () => {
    setSyncing(true);
    try {
      const r = await fetch("/api/material/cek-kode", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Gagal sinkron");
      setMeta(j.meta);
      const m = j.meta as MetaDb;
      const sebab = sebabBukanLive(m);
      void beritahu(
        `DB tersinkron: ${m.count.toLocaleString("id-ID")} kode — ${sebutSumber(m)}.` +
        (sebab ? `\n\nBelum live: ${sebab}.` : ""));
    } catch (e: any) {
      void beritahu("Gagal sinkron: " + (e?.message ?? e));
    } finally {
      setSyncing(false);
    }
  };

  const syncLabel = meta
    ? `DB: ${meta.count.toLocaleString("id-ID")} kode · ${sebutSumber(meta)}${meta.lastSync ? " · sync " + new Date(meta.lastSync).toLocaleTimeString("id-ID") : ""}`
    : "DB: DATABASE KODE MATERIAL (auto-sync dari spreadsheet tiap 30 menit)";
  /*
   * Dua keadaan berbeda, dua peringatan berbeda.
   *
   * MERAH: isinya sendiri terlalu sedikit -> hasil "tidak ada" jelas tidak bisa
   * dipercaya sama sekali.
   *
   * KUNING: isinya lengkap, tapi bukan dari spreadsheet langsung. Hasilnya
   * masih layak dipakai, hanya saja kode yang baru ditambahkan di spreadsheet
   * belum tentu ada. Sebelumnya keadaan ini tidak dilaporkan sama sekali
   * (ambangnya 3.000, sedangkan salinan cadangan berisi ribuan), jadi
   * spreadsheet yang sudah berhari-hari tidak terbaca pun tampak normal.
   */
  const dbBermasalah = !!meta && (meta.count < 3000 || (!!meta.error && meta.source === "seed"));
  const dbTidakLive = !!meta && !dbBermasalah && meta.source !== "live";

  const isi = rows.filter((r) => r.nama.trim() || r.partNumber.trim() || r.kode.trim());
  const hasil = isi.map((r) => res[r.id]).filter(Boolean) as CekResult[];
  const ada = hasil.filter((x) => x.status !== "tidak ada").length;

  return (
    <main className="max-w-6xl mx-auto px-5 py-8">
      <div className="glass rounded-2xl ring-line elev-md px-5 py-4 mb-6 sticky top-3 z-20">
        <Link href="/material" className="text-xs text-slate-500 hover:text-[#16357f]">‹ Pengajuan Kode Material</Link>
        <h1 className="text-xl font-extrabold asdp-text-gradient">Cek Kode Material</h1>
        <p className="text-xs text-slate-500">
          Langkah awal: cek apakah barang/suku cadang sudah punya kode Material (SAP).
          {hasil.length > 0 && <> · {ada}/{hasil.length} ada/ada kandidat</>}
        </p>
      </div>

      <Section title="Item Pengecekan" icon="🔎">
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 mb-3 text-sm text-slate-700">
          <b className="text-sky-800">Cara cek:</b> isi <b>Nama Barang</b> (untuk barang umum) dan/atau <b>Part Number</b> (untuk suku cadang), lalu klik <b>Cek</b>.
          <ul className="list-disc ml-5 mt-1 text-xs text-slate-600">
            <li><b>Ada Part Number</b> → dianggap <b>suku cadang</b>, dicocokkan ke <i>Old Material Number</i>.</li>
            <li><b>Tanpa Part Number</b> → dianggap <b>barang umum</b>, dicocokkan ke <i>Material description</i>.</li>
            <li><b>Sudah punya kodenya?</b> Isi kolom <b>Kode Material</b> — dicari terbalik: keluar nama barang, part number, dan Purchase Order Text-nya. Nol di depan boleh beda; potongan kode (≥4 angka) memberi beberapa kandidat berstatus <i>cek</i>.</li>
          </ul>
          <span className="text-xs">📋 Paste dari Excel (urutan <b>Nama · Part Number · Kuantiti · Satuan · Harga Satuan · Kode Material</b>) → klik sel → <kbd className="px-1.5 py-0.5 bg-white border rounded">Ctrl+V</kbd>.</span>
        </div>

        <div className="flex gap-2 mb-3">
          <button onClick={addRow} className="btn btn-ghost text-sm">+ Tambah Baris</button>
          <button onClick={cek} disabled={busy} className="asdp-gradient text-white text-sm font-semibold px-4 py-1.5 rounded-lg shadow disabled:opacity-60">
            {busy ? "Mengecek…" : "🔍 Cek Kode Material"}
          </button>
          <button onClick={sync} disabled={syncing} title="Tarik data terbaru dari spreadsheet sekarang"
            className="text-sm border border-slate-300 px-3 py-1.5 rounded-lg hover:bg-slate-50 disabled:opacity-60">
            {syncing ? "Menyinkron…" : "🔄 Sinkron DB"}
          </button>
          <button onClick={exportExcel} disabled={exporting} className="btn btn-success text-sm">
            {exporting ? "Menyiapkan…" : "📊 Export Excel"}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border">
            <thead className="bg-slate-50 text-xs">
              <tr>
                <th className="p-2 border w-8">#</th>
                <Th judul="Nama Barang" kolom="nama" kiri onSalin={salinKolom} aktif={tersalin === "Nama Barang"} />
                <Th judul="Part Number" kolom="part" onSalin={salinKolom} aktif={tersalin === "Part Number"} />
                <Th judul="Kuantiti" kolom="kuantiti" onSalin={salinKolom} aktif={tersalin === "Kuantiti"} />
                <Th judul="Satuan" kolom="satuan" onSalin={salinKolom} aktif={tersalin === "Satuan"} />
                <Th judul="Harga Satuan" kolom="harga" onSalin={salinKolom} aktif={tersalin === "Harga Satuan"} />
                <th className="p-2 border">Kategori</th>
                <Th judul="Kode Material" kolom="kode" onSalin={salinKolom} aktif={tersalin === "Kode Material"} catatan="(bisa diisi)" />
                <Th judul="Material Description" kolom="desc" kiri onSalin={salinKolom} aktif={tersalin === "Material Description"} />
                <Th judul="Purchase Order Text" kolom="po" kiri onSalin={salinKolom} aktif={tersalin === "Purchase Order Text"} />
                <th className="p-2 border">Status</th>
                <Th judul="Kode/Deskripsi Lainnya" kolom="lainnya" kiri onSalin={salinKolom} aktif={tersalin === "Kode/Deskripsi Lainnya"} catatan="(SC)" />
                <th className="p-2 border"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => {
                const x = res[r.id];
                const kategori = x?.kategori || (r.kode.trim() ? "KODE" : r.partNumber.trim() ? "SC" : "UMUM");
                const cand = x?.candidates;
                const selIdx = cand?.length ? Math.min(pick[r.id] ?? 0, cand.length - 1) : 0;
                const sel = cand?.length ? cand[selIdx] : undefined;
                const showKode = sel ? sel.kode : (x?.kode || "");
                const showDesc = sel ? sel.desc : (x?.desc || "");
                const showPO = sel ? sel.po : (x?.po || "");
                const rowColor = x ? (x.status === "ada" ? "bg-emerald-50/40" : x.status === "cek" ? "bg-amber-50/40" : "bg-rose-50/40") : "";
                const stBadge = x?.status === "ada" ? "bg-emerald-100 text-emerald-700" : x?.status === "cek" ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-700";
                const multi = (cand?.length ?? 0) > 1;
                const isOpen = !!open[r.id];
                return (
                  <Fragment key={r.id}>
                  <tr className={rowColor}>
                    <td className="border p-1 text-center text-xs text-slate-400">{ri + 1}</td>
                    <td className="border p-1"><input className="w-52 px-1" value={r.nama} placeholder="nama barang…" onChange={(e) => setRow(r.id, { nama: e.target.value })} onPaste={(e) => handlePaste(ri, 0, e)} /></td>
                    <td className="border p-1"><input className="w-32 px-1" value={r.partNumber} placeholder="part no…" onChange={(e) => setRow(r.id, { partNumber: e.target.value })} onPaste={(e) => handlePaste(ri, 1, e)} /></td>
                    <td className="border p-1"><input className="w-16 px-1 text-center" value={r.kuantiti} placeholder="qty" inputMode="decimal" onChange={(e) => setRow(r.id, { kuantiti: e.target.value })} onPaste={(e) => handlePaste(ri, 2, e)} /></td>
                    <td className="border p-1"><input className="w-16 px-1 text-center" value={r.satuan} placeholder="sat" onChange={(e) => setRow(r.id, { satuan: e.target.value })} onPaste={(e) => handlePaste(ri, 3, e)} /></td>
                    <td className="border p-1"><input className="w-28 px-1 text-right tabular-nums" value={r.harga} placeholder="harga…" inputMode="numeric" onChange={(e) => setRow(r.id, { harga: e.target.value })} onPaste={(e) => handlePaste(ri, 4, e)} /></td>
                    <td className="border p-1 text-center">
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${kategori === "SC" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{kategori}</span>
                    </td>
                    {/*
                      Kolom ini dua arah. Kosong → ia menampilkan kode hasil
                      pencocokan nama/part. Diisi → ia menjadi yang dicari, dan
                      nama serta part number-lah yang dicarikan.

                      Kode hasil ditulis sebagai teks sungguhan, bukan
                      placeholder: teks placeholder tidak bisa diblok maupun
                      disalin, padahal kode inilah yang dicari orang di sini.
                    */}
                    <td className="border p-1 text-center">
                      {showKode && (
                        <div className="mb-1 flex items-center justify-center gap-1.5 whitespace-nowrap">
                          <span className="cursor-text select-all font-mono text-xs font-semibold text-slate-800" title="Klik untuk memblok kodenya">{showKode}</span>
                          <button type="button" onClick={() => void salinKode(r.id, showKode)}
                            title={`Salin ${showKode}`} aria-label={`Salin kode ${showKode}`}
                            className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] transition ${tersalin === `kode:${r.id}` ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 text-slate-500 hover:border-sky-400 hover:text-sky-700"}`}>
                            {tersalin === `kode:${r.id}` ? "✓" : "⧉"}
                          </button>
                        </div>
                      )}
                      <input className="w-28 px-1 text-center font-mono text-xs" value={r.kode}
                        placeholder={showKode ? "cari kode lain…" : "kode…"} inputMode="numeric"
                        onChange={(e) => setRow(r.id, { kode: e.target.value })}
                        onPaste={(e) => handlePaste(ri, 5, e)} />
                    </td>
                    <td className="border p-1 text-xs text-slate-600">
                      {cand?.length ? (
                        <div className="flex items-center gap-2">
                          <span className="flex-1">{showDesc}</span>
                          {multi && (
                            <button onClick={() => setOpen((o) => ({ ...o, [r.id]: !o[r.id] }))}
                              className="shrink-0 text-[10px] border border-sky-300 text-sky-700 px-1.5 py-0.5 rounded hover:bg-sky-50 whitespace-nowrap">
                              {isOpen ? "tutup ▲" : `rincian (${cand.length}) ▾`}
                            </button>
                          )}
                        </div>
                      ) : (showDesc || "—")}
                    </td>
                    <td className="border p-1 text-xs text-slate-600">
                      {showPO || <span className="text-slate-300">—</span>}
                      {/* dicari dari kodenya: part number-nya justru jawaban yang dicari */}
                      {x?.kategori === "KODE" && (sel as any)?.part && (
                        <span className="mt-0.5 block font-mono text-[10px] text-slate-500">
                          part: {(sel as any).part}
                        </span>
                      )}
                      {x?.kategori === "KODE" && !sel && x.part && (
                        <span className="mt-0.5 block font-mono text-[10px] text-slate-500">part: {x.part}</span>
                      )}
                    </td>
                    <td className="border p-1 text-center">
                      {x ? <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${stBadge}`}>{x.status}</span> : <span className="text-slate-300 text-xs">—</span>}
                    </td>
                    <td className="border p-1 text-xs text-slate-600">
                      {x?.kode2 ? <><span className="font-mono">{x.kode2}</span> — {x.desc2}</> : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="border p-1 text-center"><button onClick={() => delRow(r.id)} className="text-red-500 text-xs">hapus</button></td>
                  </tr>
                  {isOpen && cand && (
                    <tr className="bg-sky-50/50">
                      <td className="border"></td>
                      <td className="border p-2" colSpan={9}>
                        <div className="text-[11px] font-semibold text-slate-600 mb-1.5">Pilih material description yang sesuai untuk &quot;{r.nama || r.partNumber}&quot; ({cand.length} kandidat):</div>
                        <div className="grid sm:grid-cols-2 gap-1">
                          {cand.map((c, ci) => (
                            <button key={ci} onClick={() => { setPick((p) => ({ ...p, [r.id]: ci })); setOpen((o) => ({ ...o, [r.id]: false })); }}
                              className={`flex items-center gap-2 text-left text-xs px-2 py-1 rounded border ${ci === selIdx ? "bg-emerald-100 border-emerald-300 font-semibold" : "bg-white border-slate-200 hover:bg-slate-50"}`}>
                              <span className="font-mono text-slate-500 w-24 shrink-0">{c.kode}</span>
                              <span className="flex-1">{c.desc}{c.po && <span className="text-slate-400"> · {c.po}</span>}</span>
                              {ci === selIdx && <span className="text-emerald-600">✓</span>}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {dbBermasalah && (
          <div className="mt-3 rounded-xl bg-red-50 ring-1 ring-red-300 px-3 py-2 text-xs text-red-800">
            <b>⚠ Database kode material belum lengkap terbaca</b> — baru {meta?.count.toLocaleString("id-ID")} kode.
            Hasil &quot;tidak ada&quot; belum tentu benar. Klik <b>Sinkron DB</b> untuk menarik ulang.
            {meta?.error && <span className="block mt-0.5 text-red-700/80">Sebab: {meta.error}</span>}
          </div>
        )}
        {dbTidakLive && meta && (
          <div className="mt-3 rounded-xl bg-amber-50 ring-1 ring-amber-300 px-3 py-2 text-xs text-amber-900">
            <b>Memakai {sebutSumber(meta)}</b> — {meta.count.toLocaleString("id-ID")} kode.
            Isinya lengkap, tapi kode yang baru ditambahkan di spreadsheet belum tentu ada di sini.
            <span className="block mt-0.5 text-amber-800/90">Sebab: {sebabBukanLive(meta)}.</span>
            {typeof meta.liveCount === "number" && (
              <span className="block mt-0.5 text-amber-800/90">
                Yang perlu diperiksa: tab <b>DATABASE KODE MATERIAL</b> pada spreadsheet masih ada dan
                dibagikan ke <b>siapa saja yang memiliki link</b>. Kalau tab atau berkasnya sudah pindah,
                setel alamat CSV-nya lewat env <code>MATERIAL_DB_CSV_URL</code>.
              </span>
            )}
          </div>
        )}
        <p className="text-xs text-slate-400 mt-3">{syncLabel}. <b>Barang umum</b> fuzzy → status <b>cek</b> = ada kandidat mirip, pilih di tombol rincian. <b>Suku cadang</b> cocok part number (abaikan pemisah); &gt;1 kode → kolom <i>Lainnya</i> / tombol rincian. Update spreadsheet → server auto-refresh; klik <b>Sinkron DB</b> untuk tarik langsung.</p>
      </Section>
    </main>
  );
}

/** Kepala kolom + tombol salin 1 kolom (semua baris) ke papan klip. */
function Th({ judul, kolom, kiri, onSalin, aktif, catatan }: {
  judul: string; kolom: string; kiri?: boolean; aktif?: boolean; catatan?: string;
  onSalin: (kolom: string, judul: string) => void;
}) {
  return (
    <th className={`p-2 border ${kiri ? "text-left" : ""}`}>
      <span className="inline-flex items-center gap-1.5">
        <span>{judul}{catatan && <span className="text-[9px] text-slate-400 ml-1">{catatan}</span>}</span>
        <button type="button" onClick={() => onSalin(kolom, judul)}
          title={`Salin seluruh kolom ${judul} (1 baris per item, siap tempel ke Excel)`}
          className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded border transition ${aktif ? "bg-emerald-600 text-white border-emerald-600" : "border-slate-300 text-slate-500 hover:border-sky-400 hover:text-sky-700"}`}>
          {aktif ? "✓ tersalin" : "⧉ salin"}
        </button>
      </span>
    </th>
  );
}
