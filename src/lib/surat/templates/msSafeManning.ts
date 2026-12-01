/**
 * MARINE SUPERINTENDENT — Permohonan Perpanjangan Sertifikat Safe Manning,
 * boleh sekaligus perubahan jumlah crew.
 *
 * Acuan: OP.003/00873/XI/ASDP-TTE/2026 (KMP. Pulau Sagori ke UPP Babang).
 */
import { TemplateSurat } from "../types";
import { tanggalSurat } from "../format";
import { ButirSurat, b, bungkus, esc, suratBernomor } from "../htmlHelpers";
import {
  INSTANSI_STATUTORI, ISIAN_KAPAL, ISIAN_LINTASAN, KELOMPOK_MS, KODE_MS, PENUTUP_PERKENAAN,
  kalimatLintasan, kapalDari, lintasanTerisi,
} from "../marine";

const ubahCrew = (d: Record<string, unknown>) => String(d.ubahCrew || "Ya") === "Ya";

export const msSafeManning: TemplateSurat = {
  id: "ms-safe-manning",
  kelompok: KELOMPOK_MS,
  kodeSurat: KODE_MS,
  penandaAwal: "Erlisetya Wahyudi",
  nama: "Perpanjangan Safe Manning (& Perubahan Jumlah Crew)",
  perihal: "Permohonan Perubahan Jumlah Crew dan Perpanjangan Sertifikat Safe Manning {kapal}",
  perihalDari: (d) => {
    const tgl = tanggalSurat(String(d.tglBerakhir || ""));
    return `Permohonan ${ubahCrew(d) ? "Perubahan Jumlah Crew dan " : ""}Perpanjangan Sertifikat Safe Manning `
      + `${kapalDari(d)}${tgl ? ` Expired ${tgl}` : ""}`;
  },
  tujuan: "{instansi} — {kotaTujuan}",
  deskripsi: "Safe Manning yang akan berakhir; bila jumlah crew ikut berubah, butir penyesuaian crew ditambahkan.",
  ikon: "👥",
  isian: [
    ISIAN_KAPAL,
    { id: "kotaTujuan", label: "Kota tujuan (Di—)", jenis: "teks", awal: "Ternate", wajib: true, kolomBorang: 2 },
    { id: "instansi", label: "Kepada", jenis: "pilih", pilihan: INSTANSI_STATUTORI, awal: INSTANSI_STATUTORI[0], bebas: true, wajib: true },
    { id: "noSertifikat", label: "Nomor Safe Manning", jenis: "teks", wajib: true, contoh: "PK.504/1/18/UPP.BBG/2026", kolomBorang: 2 },
    { id: "tglTerbit", label: "Tanggal terbit", jenis: "tanggal", wajib: true, kolomBorang: 2 },
    { id: "tglBerakhir", label: "Tanggal berakhir", jenis: "tanggal", wajib: true, kolomBorang: 2 },
    {
      id: "ubahCrew", label: "Sekaligus ubah jumlah crew?", jenis: "pilih", pilihan: ["Ya", "Tidak"], awal: "Ya", kolomBorang: 2,
      petunjuk: "Ya = jumlah crew disesuaikan dengan sertifikat Safe Manning.",
    },
    ...ISIAN_LINTASAN,
  ],

  periksa: (d) => (lintasanTerisi(d) ? [] : ["Isi minimal satu lintasan (komersil atau perintis)."]),

  generate(d) {
    const kapal = kapalDari(d);
    const tgl = esc(tanggalSurat(String(d.tglBerakhir || "")));
    const dasarSm = `Safe Manning ${esc(kapal)} nomor : ${b(esc(d.noSertifikat || ""))} tanggal `
      + `${esc(tanggalSurat(String(d.tglTerbit || "")))} dimana masa berlaku sertifikat akan berakhir pada tanggal `
      + `${b(`${tgl} (copy sertifikat terlampir)`)}`;
    const crew = ubahCrew(d);

    const butir: ButirSurat[] = [
      crew
        ? { teks: "Memperhatikan :", sub: [`${dasarSm};`, `Penyesuaian jumlah Crew ${esc(kapal)} sesuai dengan sertifikat Safe Manning.`] }
        : { teks: `Memperhatikan ${dasarSm}.` },
      {
        teks: `Terkait butir 1 (satu) tersebut di atas, sehubungan dengan akan berakhirnya Sertifikat Safe Manning `
          + `${esc(kapal)} pada tanggal ${b(tgl)}${crew ? ", serta perubahan jumlah crew di dalam sertifikat safe manning" : ""} `
          + `dan guna mendukung kelancaran operasional kapal di lintasan ${b(kalimatLintasan(d))}, bersama ini kami `
          + `mengajukan permohonan perpanjangan${crew ? " dan perubahan jumlah pemenuhan crew" : ""} Sertifikat Safe Manning `
          + `${esc(kapal)}.`,
      },
      { teks: PENUTUP_PERKENAAN },
    ];
    return bungkus(suratBernomor(butir));
  },
};
