// Pejabat penanda tangan dokumen Swakelola, Cabang Ternate.
// Yang pertama di tiap daftar = pejabat sekarang (default form).

export interface Pejabat {
  nama: string;
  nik: string; // kosong = belum diketahui
  mulai?: string; // ISO yyyy-mm-dd, tanggal mulai menjabat bila diketahui
}

export const GENERAL_MANAGER: Pejabat = { nama: "ERLISETYA WAHYUDI", nik: "" };

// Dept. Head Operasional dan Teknik — berganti 4 Nov 2026.
// NIK Eryanto mengikuti BA serah terima resmi (122012160), bukan 022103181 dari default lama.
export const DEPT_HEAD_OPS_TEKNIK: Pejabat[] = [
  { nama: "MUHAMMAD ACHSIN ROFIQ", nik: "1051900252", mulai: "2026-11-04" },
  { nama: "ERYANTO SIDABALOK", nik: "122012160" },
];

export const nikDeptHeadUntuk = (nama: string) =>
  DEPT_HEAD_OPS_TEKNIK.find((p) => p.nama === (nama || "").trim().toUpperCase())?.nik;
