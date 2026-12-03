"use client";
/**
 * Permintaan Kapal (Simpel) — satu tabel untuk memantau permintaan kapal
 * bersama tim: isi permintaan, estimasi harga, vendor, tindak lanjut, waktu.
 *
 * Semua baris diisi tangan; tidak ada yang diambil dari kiriman ABK. Status
 * bisa diganti langsung dari tabel, sisanya lewat tombol ubah. Karena login
 * dipakai bersama, nama pengisi disimpan di peramban dan dicatat di tiap
 * perubahan supaya kelihatan siapa yang terakhir menindaklanjuti.
 */
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { usePermintaanSimpel } from "@/lib/permintaanSimpel/store";
import {
  BAGIAN_LABEL, Bagian, FotoBarang, PermintaanSimpel, STATUS_LABEL, STATUS_URUT, STATUS_WARNA, StatusSimpel,
  aktif, lewatTarget, permintaanBerikut, permintaanKosong, rapikanStatus, umurHari,
} from "@/lib/permintaanSimpel/types";
import { KAPAL_ANGGARAN } from "@/lib/anggaran/types";
import { VENDOR_DB } from "@/lib/sppbj/db";
import { VENDOR_NONPR } from "@/lib/nonpr/db";
import { rupiah } from "@/lib/format";
import { beritahu, konfirmasi } from "@/components/Konfirmasi";
import { compressFoto, sebabFallbackFoto, unggahBlob } from "@/lib/fotoStorage";

const LS_NAMA = "permintaan_simpel_nama";

const BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const tglPendek = (iso: string) => {
  const [y, m, d] = (iso || "").split("-").map(Number);
  return y && m && d ? `${d} ${BLN[m - 1]} ${y}` : "—";
};
const angkaDari = (s: string): number | null => {
  const d = s.replace(/[^0-9]/g, "");
  return d ? parseInt(d, 10) : null;
};

type Saring = "aktif" | "semua" | StatusSimpel | "telat";

/**
 * Kecilkan lalu naikkan foto ke bucket "foto". Tidak ada jalan mundur ke
 * base64: foto di dalam baris DB membuat simpanan gagal begitu barisnya besar.
 */
async function naikkanFoto(berkas: File[], kabar?: (t: string) => void): Promise<{ foto: FotoBarang[]; gagal: string[] }> {
  const foto: FotoBarang[] = []; const gagal: string[] = [];
  for (let i = 0; i < berkas.length; i++) {
    const f = berkas[i];
    kabar?.(`mengunggah foto ${i + 1}/${berkas.length}…`);
    if (!f.type.startsWith("image/")) { gagal.push(`${f.name}: bukan gambar`); continue; }
    try {
      const { blob } = await compressFoto(f, 1280, 0.75);
      const url = await unggahBlob(blob);
      if (url) foto.push({ url, nama: f.name, bita: blob.size, diunggahPada: new Date().toISOString() });
      else gagal.push(`${f.name}: ${sebabFallbackFoto || "unggah gagal"}`);
    } catch (e: any) {
      gagal.push(`${f.name}: ${/heic|heif/i.test(f.name) ? "format HEIC belum bisa dibaca, kirim sebagai JPG" : (e?.message || "tidak bisa dibaca")}`);
    }
  }
  kabar?.("");
  return { foto, gagal };
}

export default function HalamanPermintaanSimpel() {
  const { items, loading, galat, refresh, simpan, hapus, supabaseReady } = usePermintaanSimpel();
  const [nama, setNama] = useState("");
  const [saring, setSaring] = useState<Saring>("aktif");
  const [fKapal, setFKapal] = useState("");
  const [q, setQ] = useState("");
  const [sunting, setSunting] = useState<PermintaanSimpel | null>(null);
  const [lihat, setLihat] = useState<{ foto: FotoBarang[]; i: number } | null>(null);
  const [unggahId, setUnggahId] = useState("");

  useEffect(() => { try { setNama(localStorage.getItem(LS_NAMA) || ""); } catch { /* */ } }, []);
  const gantiNama = (v: string) => { setNama(v); try { localStorage.setItem(LS_NAMA, v); } catch { /* */ } };

  const vendorPilihan = useMemo(() => {
    const s = new Set<string>();
    items.forEach((p) => p.vendor && s.add(p.vendor.trim()));
    VENDOR_DB.forEach((v) => s.add(v.nama));
    VENDOR_NONPR.forEach((v) => s.add(v.nama));
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const kapalPilihan = useMemo(() => {
    const s = new Set<string>(KAPAL_ANGGARAN);
    items.forEach((p) => p.kapal && s.add(p.kapal));
    return Array.from(s);
  }, [items]);

  const tersaring = useMemo(() => items.filter((p) => {
    if (saring === "aktif" && !aktif(p)) return false;
    if (saring === "telat" && !lewatTarget(p)) return false;
    if (saring !== "aktif" && saring !== "semua" && saring !== "telat" && p.status !== saring) return false;
    if (fKapal && p.kapal !== fKapal) return false;
    if (q) {
      const g = `${p.barang} ${p.kapal} ${p.vendor} ${p.tindakLanjut} ${p.pic} ${p.jumlah}`.toLowerCase();
      if (!g.includes(q.toLowerCase())) return false;
    }
    return true;
  }).sort((a, b) => {
    // belum tuntas di atas, lalu yang paling lama masuk
    const t = (p: PermintaanSimpel) => (aktif(p) ? 0 : 1);
    if (t(a) !== t(b)) return t(a) - t(b);
    return (a.tglMasuk || "9999").localeCompare(b.tglMasuk || "9999");
  }), [items, saring, fKapal, q]);

  const hitung = useMemo(() => {
    const n = { baru: 0, proses: 0, selesai: 0, batal: 0, telat: 0, estAktif: 0, aktif: 0 };
    items.forEach((p) => {
      n[p.status] += 1;
      if (lewatTarget(p)) n.telat += 1;
      if (aktif(p)) { n.aktif += 1; n.estAktif += p.estimasiHarga || 0; }
    });
    return n;
  }, [items]);

  const totalTampil = tersaring.reduce((s, p) => s + (p.estimasiHarga || 0), 0);

  const simpanDgnNama = (p: PermintaanSimpel) => simpan(rapikanStatus({ ...p, diubahOleh: nama.trim() || p.diubahOleh }));

  const gantiStatus = async (p: PermintaanSimpel, s: StatusSimpel) => {
    if (s === p.status) return;
    await simpanDgnNama({ ...p, status: s });
  };

  const tambahFotoCepat = async (p: PermintaanSimpel, berkas: File[]) => {
    if (!berkas.length) return;
    setUnggahId(p.id);
    try {
      const { foto, gagal } = await naikkanFoto(berkas);
      if (foto.length) await simpanDgnNama({ ...p, foto: [...(p.foto || []), ...foto] });
      if (gagal.length) void beritahu("Sebagian foto gagal diunggah:\n" + gagal.join("\n"));
    } finally { setUnggahId(""); }
  };

  const hapusBaris = async (p: PermintaanSimpel) => {
    if (!(await konfirmasi(`Hapus permintaan "${(p.barang || "").slice(0, 60)}" (${p.kapal || "tanpa kapal"})?`))) return;
    await hapus(p.id);
  };

  const urlEkspor = `/api/permintaan-simpel/ekspor?${new URLSearchParams({
    saring, ...(fKapal ? { kapal: fKapal } : {}),
  }).toString()}`;

  const TAB: [Saring, string][] = [
    ["aktif", `Belum tuntas (${hitung.aktif})`], ["baru", `Belum diproses (${hitung.baru})`],
    ["proses", `Diproses (${hitung.proses})`], ["telat", `Lewat target (${hitung.telat})`],
    ["selesai", `Selesai (${hitung.selesai})`], ["batal", `Batal (${hitung.batal})`], ["semua", `Semua (${items.length})`],
  ];

  return (
    <main className="mx-auto max-w-[110rem] px-4 py-6">
      <header className="asdp-gradient rounded-3xl p-[1.5px] elev-lg anim-in">
        <div className="glass flex flex-wrap items-center gap-4 rounded-[calc(1.5rem-1.5px)] px-5 py-5">
          <div className="bg-white rounded-2xl p-2.5 elev-md shrink-0 ring-1 ring-black/5">
            <Image src="/logo-asdp.png" alt="ASDP" width={56} height={38} className="object-contain" />
          </div>
          <div className="min-w-[18rem] flex-1">
            <h1 className="asdp-text-gradient text-2xl font-extrabold leading-tight">Permintaan Kapal — Simpel</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Catatan permintaan kapal yang diisi sendiri: estimasi harga, vendor, tindak lanjut, dan waktunya.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            Nama Anda
            <input value={nama} onChange={(e) => gantiNama(e.target.value)} placeholder="mis. Irsan"
              className="inp w-36 py-1.5 text-xs" title="Dicatat sebagai pengubah terakhir" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void refresh()} className="btn btn-ghost px-3 py-2.5 text-sm" title="Muat ulang">⟳</button>
            <a href={urlEkspor} className="btn btn-ghost px-4 py-2.5 text-sm">⬇ Excel</a>
            <button onClick={() => setSunting(permintaanKosong())} className="btn btn-primary px-4 py-2.5 text-sm">＋ Permintaan</button>
          </div>
        </div>
      </header>

      {!supabaseReady && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
          Supabase belum tersambung — isian tersimpan di peramban ini saja, belum terlihat oleh teman lain.
        </p>
      )}
      {galat && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800 ring-1 ring-red-200">{galat}</p>}

      {/* ── angka ringkas ── */}
      <section className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Kotak label="Belum diproses" nilai={String(hitung.baru)} bar="bg-red-500" />
        <Kotak label="Diproses" nilai={String(hitung.proses)} bar="bg-amber-400" />
        <Kotak label="Lewat target" nilai={String(hitung.telat)} bar="bg-fuchsia-500" />
        <Kotak label="Selesai" nilai={String(hitung.selesai)} bar="bg-emerald-500" />
        <Kotak label="Estimasi belum tuntas" nilai={`Rp ${rupiah(hitung.estAktif)}`} bar="bg-sky-500" sub={`${hitung.aktif} permintaan`} />
      </section>

      {/* ── saringan ── */}
      <nav className="mt-4 flex flex-wrap gap-2">
        {TAB.map(([v, l]) => (
          <button key={v} onClick={() => setSaring(v)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold ring-1 transition ${
              saring === v ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-200 hover:ring-slate-400"}`}>
            {l}
          </button>
        ))}
      </nav>
      <div className="mt-3 flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari barang, vendor, tindak lanjut…"
          className="inp flex-1 min-w-[14rem]" />
        <select value={fKapal} onChange={(e) => setFKapal(e.target.value)} className="inp w-auto">
          <option value="">Semua kapal</option>
          {kapalPilihan.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </div>

      {loading && !items.length && <p className="mt-4 text-sm text-slate-500">memuat…</p>}

      {!loading && !tersaring.length && (
        <div className="mt-4 rounded-2xl bg-white ring-line elev-sm p-8 text-center text-sm text-slate-500">
          {items.length ? "Tidak ada permintaan yang cocok dengan saringan."
            : "Belum ada permintaan. Klik ＋ Permintaan untuk mulai mencatat."}
        </div>
      )}

      {!!tersaring.length && (
        <div className="mt-3 overflow-x-auto rounded-2xl bg-white ring-line elev-md">
          <table className="w-full min-w-[68rem] text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 text-[10px] font-bold uppercase tracking-wide text-slate-600">
              <tr className="border-b-2 border-slate-200">
                <th className="w-8 p-2 text-center">#</th>
                <th className="w-[5.5rem] p-2 text-left">Masuk</th>
                <th className="w-28 p-2 text-left">Kapal</th>
                <th className="p-2 text-left">Permintaan</th>
                <th className="w-20 p-2 text-center">Foto</th>
                <th className="w-28 p-2 text-right">Estimasi harga</th>
                <th className="w-32 p-2 text-left">Vendor</th>
                <th className="w-48 p-2 text-left">Tindak lanjut</th>
                <th className="w-24 p-2 text-center">Target</th>
                <th className="w-[8.5rem] p-2 text-center">Status</th>
                <th className="w-16 p-2"></th>
              </tr>
            </thead>
            <tbody>
              {tersaring.map((p, i) => (
                <Baris key={p.id} p={p} n={i + 1} onStatus={(s) => gantiStatus(p, s)}
                  onSunting={() => setSunting(p)} onHapus={() => hapusBaris(p)}
                  onLihat={(j) => setLihat({ foto: p.foto || [], i: j })}
                  onFoto={(f) => tambahFotoCepat(p, f)} mengunggah={unggahId === p.id} />
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-700">
                <td colSpan={5} className="p-2 text-right">Jumlah estimasi ({tersaring.length} baris tampil)</td>
                <td className="p-2 text-right tabular-nums">Rp {rupiah(totalTampil)}</td>
                <td colSpan={5}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {lihat && <Penampil foto={lihat.foto} awal={lihat.i} onTutup={() => setLihat(null)} />}

      {sunting && (
        <Borang
          awal={sunting}
          baru={!items.some((x) => x.id === sunting.id)}
          kapalPilihan={kapalPilihan}
          vendorPilihan={vendorPilihan}
          onTutup={() => setSunting(null)}
          onSimpan={async (p, lanjut) => {
            const ok = await simpanDgnNama(p);
            if (ok) setSunting(lanjut ? permintaanBerikut(p) : null);
          }}
        />
      )}
    </main>
  );
}

function Kotak({ label, nilai, bar, sub }: { label: string; nilai: string; bar: string; sub?: string }) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200 elev-sm pl-4 pr-3 py-3">
      <span className={`absolute left-0 top-0 bottom-0 w-1.5 ${bar}`} />
      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <p className="truncate text-2xl font-extrabold tabular-nums leading-tight text-slate-900">{nilai}</p>
      {sub && <p className="mt-0.5 truncate text-[10px] text-slate-500">{sub}</p>}
    </div>
  );
}

function Baris({ p, n, onStatus, onSunting, onHapus, onLihat, onFoto, mengunggah }: {
  p: PermintaanSimpel; n: number; onStatus: (s: StatusSimpel) => void; onSunting: () => void; onHapus: () => void;
  onLihat: (i: number) => void; onFoto: (f: File[]) => void; mengunggah: boolean;
}) {
  const foto = p.foto || [];
  const umur = umurHari(p);
  const telat = lewatTarget(p);
  const redup = !aktif(p);
  return (
    <tr className={`border-b border-slate-100 align-top ${telat ? "bg-fuchsia-50/60 hover:bg-fuchsia-50" : "hover:bg-slate-50"} ${redup ? "text-slate-500" : ""}`}>
      <td className="p-2 text-center tabular-nums text-slate-400">{n}</td>
      <td className="p-2">
        <p className="font-semibold text-slate-800">{tglPendek(p.tglMasuk)}</p>
        {umur !== null && (
          <p className={`text-[10px] ${aktif(p) && umur > 14 ? "font-bold text-red-600" : "text-slate-500"}`}>
            {p.status === "selesai" ? `selesai ${umur} hari` : `${umur} hari`}
          </p>
        )}
      </td>
      <td className="p-2">
        <p className="font-semibold text-slate-800">{p.kapal || "—"}</p>
        {p.bagian && <p className="text-[10px] text-slate-500">{BAGIAN_LABEL[p.bagian]}</p>}
      </td>
      <td className="p-2">
        <p className="whitespace-pre-line font-medium leading-snug text-slate-800">{p.barang || "(kosong)"}</p>
        {p.jumlah && <p className="mt-0.5 text-[10px] text-slate-500">Jumlah: {p.jumlah}</p>}
      </td>
      <td className="p-2 text-center">
        {foto.length > 0 && (
          <button onClick={() => onLihat(0)} className="relative inline-block" title="Lihat foto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={foto[0].url} alt={p.barang} loading="lazy"
              className="h-12 w-12 rounded-lg object-cover ring-1 ring-slate-200" />
            {foto.length > 1 && (
              <span className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-900 px-1.5 text-[9px] font-bold text-white">+{foto.length - 1}</span>
            )}
          </button>
        )}
        <label className={`mt-1 block cursor-pointer text-[10px] font-semibold ${mengunggah ? "text-amber-600" : "text-sky-700 hover:underline"}`}
          title="Tambah foto barang">
          {mengunggah ? "mengunggah…" : foto.length ? "＋ foto" : "📷 foto"}
          <input type="file" accept="image/*" multiple className="hidden" disabled={mengunggah}
            onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ""; onFoto(f); }} />
        </label>
      </td>
      <td className="p-2 text-right tabular-nums font-semibold text-slate-800">
        {p.estimasiHarga != null ? `Rp ${rupiah(p.estimasiHarga)}` : <span className="font-normal text-slate-400">—</span>}
      </td>
      <td className="p-2 text-slate-700">{p.vendor || <span className="text-slate-400">—</span>}</td>
      <td className="p-2">
        <p className="whitespace-pre-line leading-snug text-slate-700">{p.tindakLanjut || <span className="text-slate-400">belum ada</span>}</p>
        {(p.pic || p.diubahOleh) && (
          <p className="mt-0.5 text-[10px] text-slate-400">
            {[p.pic && `PIC ${p.pic}`, p.diubahOleh && `diubah ${p.diubahOleh}`, p.updatedAt && tglPendek(p.updatedAt.slice(0, 10))].filter(Boolean).join(" · ")}
          </p>
        )}
      </td>
      <td className={`p-2 text-center ${telat ? "font-bold text-fuchsia-700" : "text-slate-700"}`}>
        {p.target ? tglPendek(p.target) : "—"}
        {telat && <p className="text-[10px]">lewat target</p>}
        {p.status === "selesai" && p.tglSelesai && <p className="text-[10px] text-emerald-700">✓ {tglPendek(p.tglSelesai)}</p>}
      </td>
      <td className="p-2 text-center">
        <select value={p.status} onChange={(e) => onStatus(e.target.value as StatusSimpel)}
          className={`w-full rounded-lg px-1.5 py-1 text-[11px] font-bold ring-1 ${STATUS_WARNA[p.status]}`}>
          {STATUS_URUT.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
      </td>
      <td className="p-2 text-center whitespace-nowrap">
        <button onClick={onSunting} className="rounded-lg px-1.5 py-1 hover:bg-slate-100" title="Ubah">✏️</button>
        <button onClick={onHapus} className="rounded-lg px-1.5 py-1 hover:bg-red-50" title="Hapus">🗑</button>
      </td>
    </tr>
  );
}

function Borang({ awal, baru, kapalPilihan, vendorPilihan, onTutup, onSimpan }: {
  awal: PermintaanSimpel; baru: boolean; kapalPilihan: string[]; vendorPilihan: string[];
  onTutup: () => void; onSimpan: (p: PermintaanSimpel, lanjut: boolean) => Promise<void>;
}) {
  const [p, setP] = useState<PermintaanSimpel>(awal);
  const [sibuk, setSibuk] = useState(false);
  const [salah, setSalah] = useState("");
  const [unggah, setUnggah] = useState("");
  useEffect(() => { setP(awal); setSalah(""); }, [awal]);
  const ubah = <K extends keyof PermintaanSimpel>(k: K, v: PermintaanSimpel[K]) => setP((x) => ({ ...x, [k]: v }));

  const pilihFoto = async (berkas: File[]) => {
    if (!berkas.length) return;
    const { foto, gagal } = await naikkanFoto(berkas, setUnggah);
    if (foto.length) setP((x) => ({ ...x, foto: [...(x.foto || []), ...foto] }));
    setSalah(gagal.length ? "Sebagian foto gagal diunggah: " + gagal.join("; ") : "");
  };
  const buangFoto = (url: string) => setP((x) => ({ ...x, foto: (x.foto || []).filter((f) => f.url !== url) }));

  const kirim = async (lanjut: boolean) => {
    if (unggah) return;
    if (!p.barang.trim()) { setSalah("Isi permintaan (nama barang / pekerjaan) belum diisi."); return; }
    if (!p.kapal.trim()) { setSalah("Kapal belum dipilih."); return; }
    setSibuk(true);
    try { await onSimpan({ ...p, barang: p.barang.trim(), kapal: p.kapal.trim(), vendor: p.vendor.trim() }, lanjut); }
    finally { setSibuk(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4">
      <div className="w-full max-w-3xl rounded-2xl bg-white elev-lg">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3">
          <h2 className="font-bold text-slate-800">{baru ? "Permintaan Baru" : "Ubah Permintaan"}</h2>
          <button onClick={onTutup} className="btn btn-ghost ml-auto text-xs">Tutup</button>
        </div>
        <div className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-6">
          <Medan label="Tanggal masuk" kolom="sm:col-span-2">
            <input type="date" value={p.tglMasuk} onChange={(e) => ubah("tglMasuk", e.target.value)} className="inp" />
          </Medan>
          <Medan label="Kapal" kolom="sm:col-span-2">
            <input value={p.kapal} onChange={(e) => ubah("kapal", e.target.value.toUpperCase())} list="ps-kapal" className="inp"
              placeholder="pilih / ketik" />
            <datalist id="ps-kapal">{kapalPilihan.map((k) => <option key={k} value={k} />)}</datalist>
          </Medan>
          <Medan label="Bagian" kolom="sm:col-span-2">
            <select value={p.bagian} onChange={(e) => ubah("bagian", e.target.value as Bagian)} className="inp">
              <option value="">—</option>
              <option value="deck">Deck</option>
              <option value="mesin">Mesin</option>
            </select>
          </Medan>
          <Medan label="Isi permintaan (barang / pekerjaan)" kolom="sm:col-span-4">
            <textarea value={p.barang} onChange={(e) => ubah("barang", e.target.value)} rows={2} className="inp"
              placeholder="mis. Filter LO 2654403 untuk ME kiri" autoFocus />
          </Medan>
          <Medan label="Jumlah" kolom="sm:col-span-2">
            <input value={p.jumlah} onChange={(e) => ubah("jumlah", e.target.value)} className="inp" placeholder="mis. 4 pcs" />
          </Medan>
          <Medan label="Estimasi harga (Rp, total)" kolom="sm:col-span-2">
            <input inputMode="numeric" value={p.estimasiHarga != null ? rupiah(p.estimasiHarga) : ""}
              onChange={(e) => ubah("estimasiHarga", angkaDari(e.target.value))} className="inp text-right" placeholder="0" />
          </Medan>
          <Medan label="Vendor" kolom="sm:col-span-4">
            <input value={p.vendor} onChange={(e) => ubah("vendor", e.target.value)} list="ps-vendor" className="inp"
              placeholder="pilih / ketik nama vendor" />
            <datalist id="ps-vendor">{vendorPilihan.map((v) => <option key={v} value={v} />)}</datalist>
          </Medan>
          <div className="sm:col-span-6">
            <span className="text-[11px] font-semibold text-slate-600">Foto barang</span>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {(p.foto || []).map((f) => (
                <div key={f.url} className="relative">
                  <a href={f.url} target="_blank" rel="noreferrer" title={f.nama}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.url} alt={f.nama} className="h-20 w-20 rounded-lg object-cover ring-1 ring-slate-200" />
                  </a>
                  <button type="button" onClick={() => buangFoto(f.url)} title="Lepas foto ini"
                    className="absolute -right-1.5 -top-1.5 h-5 w-5 rounded-full bg-red-600 text-[10px] font-bold text-white">✕</button>
                </div>
              ))}
              <label className={`flex h-20 w-28 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed text-center text-[11px] font-semibold ${
                unggah ? "border-amber-300 text-amber-700" : "border-slate-300 text-slate-500 hover:border-sky-400 hover:text-sky-700"}`}>
                {unggah || <>📷<span>Tambah foto</span></>}
                <input type="file" accept="image/*" multiple className="hidden" disabled={!!unggah}
                  onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ""; void pilihFoto(f); }} />
              </label>
            </div>
            <p className="mt-1 text-[10px] text-slate-400">Bisa langsung dari kamera HP. Foto dikecilkan otomatis sebelum diunggah.</p>
          </div>
          <Medan label="Tindak lanjut" kolom="sm:col-span-6">
            <textarea value={p.tindakLanjut} onChange={(e) => ubah("tindakLanjut", e.target.value)} rows={3} className="inp"
              placeholder="mis. Minta penawaran ke vendor 3 Des; dibuatkan SPPBJ; menunggu barang dikirim" />
          </Medan>
          <Medan label="Target selesai" kolom="sm:col-span-2">
            <input type="date" value={p.target} onChange={(e) => ubah("target", e.target.value)} className="inp" />
          </Medan>
          <Medan label="Status" kolom="sm:col-span-2">
            <select value={p.status} onChange={(e) => ubah("status", e.target.value as StatusSimpel)} className="inp">
              {STATUS_URUT.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </Medan>
          <Medan label="PIC (yang menangani)" kolom="sm:col-span-2">
            <input value={p.pic} onChange={(e) => ubah("pic", e.target.value)} className="inp" />
          </Medan>
        </div>
        {salah && <p className="mx-5 -mt-1 mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 ring-1 ring-red-200">{salah}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <button onClick={onTutup} className="btn btn-ghost text-sm" disabled={sibuk}>Batal</button>
          {baru && (
            <button onClick={() => kirim(true)} className="btn btn-ghost text-sm" disabled={sibuk || !!unggah}
              title="Tanggal, kapal, bagian, target, PIC dibawa ke baris berikutnya">
              Simpan & tambah barang lain
            </button>
          )}
          <button onClick={() => kirim(false)} className="btn btn-primary text-sm" disabled={sibuk || !!unggah}>
            {sibuk ? "menyimpan…" : "Simpan"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Penampil({ foto, awal, onTutup }: { foto: FotoBarang[]; awal: number; onTutup: () => void }) {
  const [i, setI] = useState(awal);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onTutup();
      if (e.key === "ArrowRight") setI((x) => Math.min(foto.length - 1, x + 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [foto.length, onTutup]);
  const f = foto[i];
  if (!f) return null;
  return (
    <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-slate-950/85 p-4" onClick={onTutup}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={f.url} alt={f.nama} className="max-h-[80vh] max-w-full rounded-xl object-contain" onClick={(e) => e.stopPropagation()} />
      <div className="mt-3 flex items-center gap-3 text-sm text-white" onClick={(e) => e.stopPropagation()}>
        <button disabled={i === 0} onClick={() => setI(i - 1)} className="btn btn-ghost px-3 py-1.5 text-xs disabled:opacity-40">‹</button>
        <span>{i + 1} / {foto.length}</span>
        <button disabled={i === foto.length - 1} onClick={() => setI(i + 1)} className="btn btn-ghost px-3 py-1.5 text-xs disabled:opacity-40">›</button>
        <a href={f.url} target="_blank" rel="noreferrer" className="underline">buka ukuran asli</a>
        <button onClick={onTutup} className="btn btn-ghost px-3 py-1.5 text-xs">Tutup</button>
      </div>
    </div>
  );
}

function Medan({ label, kolom, children }: { label: string; kolom?: string; children: React.ReactNode }) {
  return (
    <label className={`flex flex-col gap-1 ${kolom || ""}`}>
      <span className="text-[11px] font-semibold text-slate-600">{label}</span>
      {children}
    </label>
  );
}
