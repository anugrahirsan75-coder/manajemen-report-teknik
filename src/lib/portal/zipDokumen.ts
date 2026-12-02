/**
 * Mesin ZIP arsip Dokumen Kapal — dipakai tombol "Unduh semua" per kapal dan
 * panel "Unduh per bulan" lintas kapal.
 *
 * ZIP dirakit DI PERAMBAN. Tiap berkas ditarik lewat /api/lapor/isi (jalur yang
 * sama dengan tombol Unduh di penampil) dengan sedikit paralel. Server yang
 * merakit ZIP berisi puluhan berkas akan menabrak batas waktu fungsi; di
 * peramban tiap berkas berdiri sendiri, kemajuannya terlihat, dan satu berkas
 * yang gagal tidak menggagalkan semuanya.
 *
 * Berkas yang gagal TIDAK disembunyikan: dicatat di _GAGAL DIUNDUH.txt di dalam
 * ZIP dan dikembalikan ke pemanggil lengkap dengan tautan Drive-nya. ZIP yang
 * diam-diam kurang isi lebih berbahaya daripada unduhan yang gagal, sebab ia
 * dipercaya lengkap.
 */
import { jenisDokumen, golonganArsip, GOLONGAN_ARSIP } from "./dokumen";
import { bulanIndo } from "../lapor/types";

export interface BerkasZip { nama: string; ukuran: number; fileId: string; url?: string }
export interface DokZip { judul: string; jenis: string; tanggal?: string; berkas: BerkasZip[]; sumber?: string }
export interface Gagal { nama: string; judul: string; alasan: string; drive: string }

/** satu berkas yang akan masuk ZIP, jalurnya sudah ditentukan pemanggil */
export interface ButirZip { f: BerkasZip; d: DokZip; jalur: string; kapal?: string }

export const PARALEL = 3;

/** satu unduhan berjalan pada satu waktu — dua ZIP sekaligus saling berebut Apps Script */
export const kunciUnduh = { jalan: false };

export const ukuranRamah = (b: number) =>
  !b ? "0 KB" : b >= 1_073_741_824 ? `${(b / 1_073_741_824).toFixed(2)} GB`
    : b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;

/* Windows menolak \ / : * ? " < > | di nama berkas — ZIP yang memuatnya gagal diekstrak */
export const aman = (s: string) =>
  s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "") || "tanpa nama";

export const tautanDrive = (f: BerkasZip) =>
  f.url || `https://drive.google.com/file/d/${encodeURIComponent(f.fileId)}/view`;

/** nama folder golongan: nama folder Drive bila ada, supaya ZIP mirip susunan arsip aslinya */
export const folderGolongan = (id: string) => aman(jenisDokumen(id)?.folder || golonganArsip(id)?.label || id || "Lain-lain");

/**
 * Folder golongan bernomor ("03 Laporan Mesin") — urutannya sama dengan daftar
 * golongan resmi, jadi di Explorer folder tersusun seperti di layar, bukan abjad.
 */
export const folderGolonganBernomor = (id: string) => {
  const i = GOLONGAN_ARSIP.findIndex((g) => g.id === id);
  return `${String(i >= 0 ? i + 1 : 99).padStart(2, "0")} ${folderGolongan(id)}`;
};

/** "2026-10 Oktober 2026" — urut benar di Explorer, tetap terbaca */
export const folderBulan = (tanggal?: string) => {
  const t = String(tanggal || "");
  return /^\d{4}-\d{2}/.test(t) ? `${t.slice(0, 7)} ${bulanIndo(t.slice(0, 7))}` : "Tanpa tanggal";
};

/** "KMP. TUNA" -> "KMP TUNA" — titik setelah KMP membuat folder terlihat seperti ekstensi */
export const folderKapal = (k: string) => aman(String(k || "").replace(/^KMP\.\s*/i, "KMP "));

/**
 * Nama berkas rapi untuk ZIP.
 *
 * Apps Script menamai berkas di Drive "<periode> - <golongan> - <kapal> -
 * <judul> - 20261201-135525.pdf". Di dalam ZIP, golongan dan kapal sudah jadi
 * nama folder dan cap waktu hanya deretan angka, jadi yang disisakan tanggal +
 * judul: "2026-12-01 Daftar inventaris peta laut.pdf". Nama yang tidak
 * mengikuti pola itu dibiarkan apa adanya (hanya cap waktunya dibuang).
 */
export const namaRapi = (nama: string) => {
  const m = /^(.*?)(\.[a-z0-9]{1,6})?$/i.exec(String(nama || ""))!;
  let inti = m[1].replace(/\s*-\s*\d{8}-\d{6}$/, "").trim();
  const bag = inti.split(/\s+-\s+/);
  if (bag.length >= 4 && /^\d{4}-\d{2}(-\d{2})?$/.test(bag[0]) && /^KMP\b/i.test(bag[2])) {
    inti = `${bag[0]} ${bag.slice(3).join(" - ")}`;
  }
  return `${inti || "berkas"}${m[2] || ""}`;
};

export const bulanDari = (tanggal?: string) => {
  const t = String(tanggal || "");
  return /^\d{4}-\d{2}/.test(t) ? t.slice(0, 7) : "";
};

export async function tarikBerkas(fileId: string, signal: AbortSignal): Promise<Uint8Array> {
  let galat: any;
  for (let coba = 0; coba < 2; coba++) {
    try {
      const r = await fetch(`/api/lapor/isi?fileId=${encodeURIComponent(fileId)}`, { signal, cache: "no-store" });
      if (!r.ok) {
        let pesan = `HTTP ${r.status}`;
        try { const j = await r.json(); if (j?.error) pesan = j.error; } catch { /* badan bukan JSON */ }
        /* 413 = berkas melebihi batas jawaban server; mengulang tidak akan menolong */
        if (r.status === 413) pesan = "Berkas terlalu besar untuk ditarik lewat server — unduh langsung dari Drive";
        const e: any = new Error(pesan);
        e.tetap = [400, 401, 403, 404, 413, 501].includes(r.status);
        throw e;
      }
      const b = new Uint8Array(await r.arrayBuffer());
      if (!b.length) throw new Error("berkas kosong");
      return b;
    } catch (e: any) {
      if (signal.aborted) throw e;
      galat = e;
      if (e?.tetap) break;
      await new Promise((ok) => setTimeout(ok, 1500));
    }
  }
  throw galat;
}

/**
 * Pembuat jalur unik: nama kembar di folder yang sama (dua dokumen melampirkan
 * "scan.pdf") diberi nomor, bukan saling timpa.
 */
export function pembuatJalur() {
  const dipakai = new Set<string>();
  return (folder: string, nama: string) => {
    const bersih = aman(nama);
    const titik = bersih.lastIndexOf(".");
    const [kepala, ekor] = titik > 0 ? [bersih.slice(0, titik), bersih.slice(titik)] : [bersih, ""];
    let p = `${folder}/${bersih}`;
    for (let i = 2; dipakai.has(p.toLowerCase()); i++) p = `${folder}/${kepala} (${i})${ekor}`;
    dipakai.add(p.toLowerCase());
    return p;
  };
}

export interface HasilRakit { blob: Blob | null; ok: number; gagal: Gagal[]; bita: number }

/**
 * Tarik semua butir lalu bungkus jadi ZIP. `tambahan` = berkas teks yang ikut
 * (mis. daftar isi), ditulis setelah tahu mana yang gagal.
 */
export async function rakitZip(butir: ButirZip[], opsi: {
  signal: AbortSignal;
  akar: string;
  maju: (m: { selesai: number; total: number; bita: number; tahap: string }) => void;
  tambahan?: (gagal: Gagal[], berhasil: Set<string>) => Record<string, string>;
}): Promise<HasilRakit> {
  const PizZip = (await import("pizzip")).default;
  const zip = new PizZip();
  const gagal: Gagal[] = [];
  const berhasil = new Set<string>();
  let selesai = 0, bita = 0, antre = 0;
  opsi.maju({ selesai: 0, total: butir.length, bita: 0, tahap: "Menarik berkas" });

  const pekerja = async () => {
    while (antre < butir.length && !opsi.signal.aborted) {
      const x = butir[antre++];
      try {
        const isi = await tarikBerkas(x.f.fileId, opsi.signal);
        zip.file(x.jalur, isi, { binary: true });
        berhasil.add(x.jalur);
        bita += isi.length;
      } catch (e: any) {
        if (opsi.signal.aborted) return;
        gagal.push({ nama: x.f.nama, judul: `${x.kapal ? `${x.kapal} · ` : ""}${x.d.judul}`, alasan: e?.message || String(e), drive: tautanDrive(x.f) });
      }
      selesai++;
      opsi.maju({ selesai, total: butir.length, bita, tahap: "Menarik berkas" });
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALEL, butir.length) }, pekerja));
  if (opsi.signal.aborted) return { blob: null, ok: 0, gagal, bita };

  const ok = butir.length - gagal.length;
  if (gagal.length) {
    zip.file(`${opsi.akar}/_GAGAL DIUNDUH.txt`, [
      `${gagal.length} dari ${butir.length} berkas TIDAK ikut di dalam ZIP ini.`,
      "Unduh langsung dari Google Drive lewat tautan di bawah.",
      "",
      ...gagal.map((g, i) => `${i + 1}. ${g.nama}\r\n   Dokumen : ${g.judul}\r\n   Alasan  : ${g.alasan}\r\n   Drive   : ${g.drive}`),
    ].join("\r\n"));
  }
  Object.entries(opsi.tambahan?.(gagal, berhasil) || {}).forEach(([p, isi]) => zip.file(p, isi));
  if (!ok) return { blob: null, ok, gagal, bita };

  opsi.maju({ selesai, total: butir.length, bita, tahap: "Membungkus ZIP" });
  /* beri peramban satu napas untuk menggambar "Membungkus ZIP" sebelum generate yang sinkron */
  await new Promise((r) => setTimeout(r, 30));
  /* STORE, bukan DEFLATE: PDF dan foto sudah termampatkan, memampatkannya
     lagi hanya membuat peramban tersendat tanpa menghemat apa pun */
  const blob = zip.generate({ type: "blob", compression: "STORE", mimeType: "application/zip" }) as Blob;
  return { blob, ok, gagal, bita };
}
