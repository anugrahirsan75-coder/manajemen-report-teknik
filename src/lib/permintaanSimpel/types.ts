/**
 * Permintaan Kapal (Simpel) — catatan permintaan kapal yang diisi tangan.
 *
 * Sengaja terpisah dari Monitoring Permintaan (lib/permintaanMonitor): yang
 * itu membaca kiriman ABK lewat Juru Baca dan mencocokkan ke SPPBJ, sehingga
 * lebih lengkap tetapi lebih berat dipakai. Modul ini cukup satu baris per
 * permintaan — isi permintaan, estimasi harga, vendor, tindak lanjut, dan
 * waktunya — supaya tim teknik bisa memantau bersama tanpa langkah tambahan.
 * Tidak ada yang diambil otomatis; semua baris dimasukkan sendiri.
 */

export type StatusSimpel = "baru" | "proses" | "selesai" | "batal";
export const STATUS_URUT: StatusSimpel[] = ["baru", "proses", "selesai", "batal"];
export const STATUS_LABEL: Record<StatusSimpel, string> = {
  baru: "Belum diproses",
  proses: "Diproses",
  selesai: "Selesai",
  batal: "Batal",
};
export const STATUS_WARNA: Record<StatusSimpel, string> = {
  baru: "bg-red-100 text-red-700 ring-red-200",
  proses: "bg-amber-100 text-amber-800 ring-amber-200",
  selesai: "bg-emerald-100 text-emerald-700 ring-emerald-200",
  batal: "bg-slate-100 text-slate-500 ring-slate-200",
};

export type Bagian = "" | "deck" | "mesin";
export const BAGIAN_LABEL: Record<Exclude<Bagian, "">, string> = { deck: "Deck", mesin: "Mesin" };

/** foto barang di bucket Storage "foto" (bukan base64 — baris DB harus tetap kecil) */
export interface FotoBarang {
  url: string;
  nama: string;
  bita: number;
  diunggahPada: string;
}

export interface PermintaanSimpel {
  id: string;
  /** tanggal permintaan masuk (YYYY-MM-DD) */
  tglMasuk: string;
  kapal: string;
  bagian: Bagian;
  /** isi permintaan: nama barang / pekerjaan */
  barang: string;
  /** jumlah + satuan, bebas, mis. "4 pcs" */
  jumlah: string;
  /** estimasi harga total baris ini (Rp); kosong bila belum ditaksir */
  estimasiHarga: number | null;
  vendor: string;
  tindakLanjut: string;
  /** target selesai (YYYY-MM-DD), boleh kosong */
  target: string;
  status: StatusSimpel;
  /** diisi otomatis saat status menjadi Selesai */
  tglSelesai: string;
  pic: string;
  /** foto barang / kondisi; baris lama belum punya kolom ini */
  foto?: FotoBarang[];
  /** nama yang terakhir mengubah — login dipakai bersama, jadi nama ini pembedanya */
  diubahOleh: string;
  createdAt: string;
  updatedAt: string;
}

const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
export const hariIni = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const permintaanKosong = (): PermintaanSimpel => ({
  id: uid(), tglMasuk: hariIni(), kapal: "", bagian: "", barang: "", jumlah: "",
  estimasiHarga: null, vendor: "", tindakLanjut: "", target: "", status: "baru",
  tglSelesai: "", pic: "", foto: [], diubahOleh: "", createdAt: "", updatedAt: "",
});

/** baris berikutnya dari permintaan yang sama: tanggal, kapal, bagian dibawa */
export const permintaanBerikut = (p: PermintaanSimpel): PermintaanSimpel => ({
  ...permintaanKosong(), tglMasuk: p.tglMasuk, kapal: p.kapal, bagian: p.bagian, target: p.target, pic: p.pic,
});

export const aktif = (p: PermintaanSimpel) => p.status === "baru" || p.status === "proses";

/** jumlah hari sejak masuk — sampai selesai, atau sampai hari ini bila belum selesai */
export function umurHari(p: PermintaanSimpel): number | null {
  if (!p.tglMasuk) return null;
  const akhir = p.status === "selesai" && p.tglSelesai ? p.tglSelesai : hariIni();
  const a = Date.parse(p.tglMasuk + "T00:00:00"), b = Date.parse(akhir + "T00:00:00");
  if (isNaN(a) || isNaN(b)) return null;
  return Math.max(0, Math.round((b - a) / 86400000));
}

/** target sudah lewat dan permintaan belum tuntas */
export const lewatTarget = (p: PermintaanSimpel) => aktif(p) && !!p.target && p.target < hariIni();

/** pastikan tanggal selesai mengikuti status */
export function rapikanStatus(p: PermintaanSimpel): PermintaanSimpel {
  if (p.status === "selesai") return { ...p, tglSelesai: p.tglSelesai || hariIni() };
  return { ...p, tglSelesai: "" };
}
