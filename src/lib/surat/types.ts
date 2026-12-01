/**
 * Bentuk data template surat.
 *
 * Isian dijelaskan sebagai DATA, bukan sebagai JSX. Dengan begitu menambah
 * template baru cukup membuat satu berkas di templates/ lalu mendaftarkannya di
 * registry.ts — halaman UI tidak perlu disentuh sama sekali.
 */

export type JenisIsian =
  | "teks"
  | "textarea"
  | "tanggal"
  | "pilih"
  | "rupiah"
  | "angka"
  | "daftar-centang"   // banyak pilihan + boleh tambah sendiri
  | "daftar-teks"      // daftar bebas (mis. lintasan), dirangkai jadi kalimat
  | "poin"            // teks bebas banyak baris; baris berawalan "-" jadi butir
  | "kustom"          // badan surat ditulis bebas lewat penyunting
  | "tabel";

export type DataSurat = Record<string, any>;

export interface KolomTabel {
  id: string;
  label: string;
  jenis: "teks" | "rupiah" | "tanggal";
  lebar?: string;
  /** saran isi untuk kolom teks (mis. daftar mata anggaran) */
  saran?: { nilai: string; label: string }[];
  /**
   * Isi kolom lain begitu kolom ini dipilih.
   *
   * Dipakai untuk data yang sudah diketahui dan tidak pantas diketik ulang:
   * memilih nama kapal mengisi sendiri tonase kotornya dari register BKI.
   * Nilai yang sudah ada tidak ditimpa — pengguna boleh memperbaikinya, dan
   * perbaikan itu tidak boleh hilang saat nama kapalnya disentuh lagi.
   */
  isiOtomatis?: {
    kolom: string;
    /** peta tetap, ditulis di templatenya sendiri */
    peta?: Record<string, string>;
    /**
     * Ambil dari data hidup, bukan dari salinan.
     *
     * "gtKapal" membaca tonase kotor dari basis data kapal — sumber yang sama
     * dengan layar Dokumen Kapal. Angka yang diperbaiki di sana ikut terbawa ke
     * surat; salinan statis akan diam-diam basi tanpa ada yang tahu.
     */
    sumber?: "gtKapal";
  };
}

export interface Isian {
  id: string;
  label: string;
  jenis: JenisIsian;
  wajib?: boolean;
  petunjuk?: string;
  contoh?: string;
  awal?: string | string[] | Record<string, string>[];
  /** untuk jenis "pilih" & "daftar-centang" */
  pilihan?: string[];
  /** "pilih" boleh diisi bebas di luar daftar */
  bebas?: boolean;
  /** untuk jenis "tabel" */
  kolom?: KolomTabel[];
  /**
   * Tabel boleh diisi dari berkas (Excel/CSV/PDF/foto). Tombolnya muncul pada
   * setiap tabel; isi dengan kalimat untuk memberi tahu mesin pembaca tabel apa
   * yang sedang dicari, atau `false` untuk mematikannya di tabel tertentu.
   */
  bacaBerkas?: string | false;
  /** lebar isian pada tata letak borang (1 = penuh, 2 = setengah) */
  kolomBorang?: 1 | 2;
  /**
   * Tampilkan isian ini hanya bila keadaan borangnya memenuhi syarat.
   *
   * Dipakai surat yang isinya bercabang — mis. surat gabungan yang paket
   * pekerjaannya bisa docking, rampdoor, atau pengadaan barang: daftar
   * pertimbangan yang tidak dipilih tidak perlu ikut memenuhi layar, dan yang
   * tersembunyi juga tidak ikut diperiksa sebagai isian wajib.
   */
  tampilBila?: (d: DataSurat) => boolean;
}

export interface Peringatan {
  pesan: string;
}

export interface TemplateSurat {
  id: string;
  /** surat tanpa borang: badannya ditulis sendiri lewat penyunting */
  kustom?: boolean;
  nama: string;
  /**
   * Kelompok pada daftar pilihan surat (mis. "Surat Marine Superintendent").
   * Tanpa kelompok, surat masuk ke kelompok umum surat teknik.
   */
  kelompok?: string;
  /** kode klasifikasi bawaan untuk nomor surat di PDF konsep (mis. "OP.003") */
  kodeSurat?: string;
  /** nama penanda tangan bawaan untuk PDF konsep — harus ada di PENANDA_TANGAN */
  penandaAwal?: string;
  /** dipakai sebagai pengingat: perihal yang biasanya dipakai di e-office */
  perihal: string;
  /**
   * Perihal yang dirakit dari isian, bila polanya tidak cukup diisi {penanda}
   * — mis. perihal yang menyebut singkatan semua sertifikat dalam satu surat.
   */
  perihalDari?: (d: DataSurat) => string;
  tujuan: string;
  deskripsi: string;
  ikon: string;
  isian: Isian[];
  /** hasilkan badan surat: HTML murni bergaya inline */
  generate: (d: DataSurat) => string;
  /** pemeriksaan tambahan di luar "wajib diisi" — mis. total tidak sinkron */
  periksa?: (d: DataSurat) => string[];
  /** angka yang ditonjolkan di panel ringkas (mis. total biaya) */
  ringkasNilai?: (d: DataSurat) => { label: string; nilai: number } | null;
}
