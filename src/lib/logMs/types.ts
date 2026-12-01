/**
 * LOG STATUS TEMUAN KAPAL (Marine Superintendent).
 *
 * Bentuknya formulir B.HSE.1.3.02.00.08-TS "Log Status Kendali Tindakan
 * Perbaikan" Rev. 05 (berlaku 18 Desember 2025), satu lembar per kapal, persis
 * seperti spreadsheet gabungan yang dipegang Marine Superintendent. Spreadsheet
 * itulah sumbernya: aplikasi membaca, tidak menyimpan salinan sendiri, supaya
 * tidak pernah ada dua versi status temuan yang berbeda.
 */

/** satu baris temuan — kolom A sampai K, urutan sama dengan lembarnya */
export interface BarisLog {
  /** A — No. NC */
  no: string;
  /** B — No. Audit (mis. "Uji Petik Nataru KSOP Kelas II Ternate – 23 November 2026") */
  noAudit: string;
  /** C — NC Ditujukan */
  ditujukan: string;
  /** D — ID Prosedur */
  idProsedur: string;
  /** E — Uraian NC */
  uraian: string;
  /** F — Tgl. Jatuh Tempo, apa adanya seperti tertulis di lembar */
  jatuhTempo: string;
  /** G — Tgl. NC ditutup */
  ditutup: string;
  /** H — Keterangan (Open / Close / Perlu Klarifikasi ...), apa adanya */
  keterangan: string;
  /** I — kolom bukti: tautan Drive atau catatan; foto tertempel tidak ikut terbaca */
  bukti: string;
  /** J — Tindakan yang diambil */
  tindakan: string;
  /** K — kategori temuan */
  kategori: string;
  /** indeks baris di lembar (0-based) — pengait foto yang ditempel di baris ini */
  barisKe: number;
}

export interface KopLog {
  judul: string;
  noDokumen: string;
  revisi: string;
  berlakuEfektif: string;
  halaman: string;
}

/** blok tanda tangan di bawah lembar: "Mengetahui, … / Dibuat Oleh, …" */
export interface TtdLog {
  /** indeks kolom 0..10 tempat blok itu berada (B = 1, F = 5 pada lembar sekarang) */
  kolom: number;
  label: string;
  jabatan: string;
  nama: string;
}

export interface LembarLog {
  kapal: string;
  gid: string;
  kop: KopLog;
  ttd: TtdLog[];
  /** label kepala kolom A..K di baris kepala (baris 6), mis. I = "Dokumentasi" */
  kepala: string[];
  /** label sub-kepala di baris berikutnya (baris 7), mis. J = "Tindakan yang diambil" */
  subKepala: string[];
  baris: BarisLog[];
}

export interface DataLog {
  ok: true;
  judulBerkas: string;
  urlSpreadsheet: string;
  diambilPada: string;
  /** server ini bisa menempel foto ke spreadsheet (Apps Script penulis sudah disambungkan) */
  bisaTulis?: boolean;
  lembar: LembarLog[];
}

export type StatusLog = "open" | "close" | "lain";

/** "close", "Close", bahkan salah ketik "C;ose" di lembar Baronang dihitung tertutup */
export function statusDari(keterangan: string): StatusLog {
  const t = (keterangan || "").trim().toLowerCase().replace(/[^a-z]/g, "");
  if (!t) return "open";
  if (t.startsWith("clos") || t === "cose" || t === "closed" || t === "selesai") return "close";
  if (t.startsWith("open")) return "open";
  return "lain";
}

/**
 * Lebar kolom A..K dalam satuan lebar Excel, diambil dari lembarnya. Satu
 * satuan kira-kira 7 px Calibri 11, ditambah 5 px bantalan sel.
 */
export const LEBAR_KOLOM = [5.4, 25.3, 14.4, 13.7, 57.7, 18.1, 10.3, 18.3, 37.7, 34.6, 23.4];
export const lebarPx = (w: number) => Math.round(w * 7 + 5);

/** perataan tiap kolom pada baris data, sama dengan lembarnya */
export const RATA_KOLOM: ("center" | "left")[] = [
  "center", "left", "left", "left", "left", "center", "center", "left", "center", "left", "left",
];

export const KUNCI_KOLOM: Exclude<keyof BarisLog, "barisKe">[] = [
  "no", "noAudit", "ditujukan", "idProsedur", "uraian", "jatuhTempo", "ditutup", "keterangan", "bukti", "tindakan", "kategori",
];

/** warna kepala tabel & teks status persis seperti lembar */
export const WARNA_LOG = {
  kepala: "#F2DBDB",
  open: "#FF0000",
  close: "#00B050",   // hijau lembar (#00FF00) terlalu silau di layar putih; di Excel tetap #00FF00
  closeExcel: "FF00FF00",
  openExcel: "FFFF0000",
};

const BULAN: Record<string, number> = {
  januari: 1, january: 1, jan: 1, februari: 2, february: 2, feb: 2, peb: 2, maret: 3, march: 3, mar: 3,
  april: 4, apr: 4, mei: 5, may: 5, juni: 6, june: 6, jun: 6, juli: 7, july: 7, jul: 7,
  agustus: 8, august: 8, agu: 8, ags: 8, aug: 8, september: 9, sep: 9, sept: 9, oktober: 10, october: 10, okt: 10, oct: 10,
  november: 11, nov: 11, nop: 11, desember: 12, december: 12, des: 12, dec: 12,
};

/**
 * "15 Desember 2026" / "15 December 2026" / "15/12/2026" / "2026-12-15" -> "2026-12-15".
 * Dipakai hanya untuk menghitung lewat tempo; teks aslinya tetap yang ditampilkan.
 */
export function tanggalIso(teks: string): string {
  const t = (teks || "").trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t);
  if (m) {
    const th = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${th}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  m = /^(\d{1,2})[\s-]+([A-Za-z]+)\.?[\s-]+(\d{2,4})$/.exec(t);
  if (m) {
    const b = BULAN[m[2].toLowerCase()];
    const th = m[3].length === 2 ? `20${m[3]}` : m[3];
    if (b) return `${th}-${String(b).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return "";
}

/** status satu baris: keterangan kosong tetapi tanggal ditutup terisi = sudah ditutup */
export function statusBaris(b: Pick<BarisLog, "keterangan" | "ditutup">): StatusLog {
  if (!(b.keterangan || "").trim() && (b.ditutup || "").trim()) return "close";
  return statusDari(b.keterangan);
}

const NAMA_BULAN = ["", "Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus",
  "September", "Oktober", "November", "Desember"];

/**
 * Sel tanggal sungguhan di lembar keluar dari CSV sebagai "2026-12-15 0:00:00";
 * di spreadsheet ia tampil "15 December 2026" (format dd mmmm yyyy). Ditampilkan
 * kembali sebagai tanggal utuh; teks tanggal yang diketik tangan dibiarkan apa adanya.
 */
export function tampilTanggal(teks: string): string {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?$/.exec((teks || "").trim());
  if (!m) return teks;
  return `${Number(m[3])} ${NAMA_BULAN[Number(m[2])] || m[2]} ${m[1]}`;
}

/** temuan yang belum ditutup dan tanggal jatuh temponya sudah lewat */
export function lewatTempo(b: BarisLog, hariIniIso: string): boolean {
  if (statusBaris(b) === "close") return false;
  const iso = tanggalIso(b.jatuhTempo);
  return !!iso && iso < hariIniIso;
}

export const hariIniIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** rekap satu lembar untuk kartu ringkas */
export function rekapLembar(l: LembarLog, hariIni = hariIniIso()) {
  let open = 0, close = 0, lain = 0, lewat = 0;
  let tempoTerdekat = "";
  l.baris.forEach((b) => {
    const s = statusBaris(b);
    if (s === "open") open++; else if (s === "close") close++; else lain++;
    if (lewatTempo(b, hariIni)) lewat++;
    const iso = tanggalIso(b.jatuhTempo);
    if (s !== "close" && iso && iso >= hariIni && (!tempoTerdekat || iso < tempoTerdekat)) tempoTerdekat = iso;
  });
  return { total: l.baris.length, open, close, lain, lewat, tempoTerdekat };
}
