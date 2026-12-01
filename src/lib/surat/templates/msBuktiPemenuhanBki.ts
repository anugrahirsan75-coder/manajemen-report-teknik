/**
 * MARINE SUPERINTENDENT — Bukti Pemenuhan Visa / Rekomendasi BKI.
 *
 * Acuan: Bukti Pemenuhan Visa BKI Sertifikat Lambung — Drawing Fire Plan
 * Terbaru KMP. Baronang (25 November 2026), ditandatangani Department Head
 * Operasional dan Teknik. Bentuknya bukan surat bernomor butir 1-2-3 melainkan
 * tiga bagian: data kapal & sertifikat, persyaratan visa, pemenuhannya.
 * Foto dokumentasi tetap dilampirkan terpisah (Lampiran 1).
 */
import { TemplateSurat } from "../types";
import { tanggalSurat } from "../format";
import { UKURAN_ISI, b, baris, bungkus, esc, p, tabel, td, teksKaya, th } from "../htmlHelpers";
import { CABANG_BKI, ISIAN_KAPAL, KELOMPOK_MS, kapalDari } from "../marine";

const SERTIFIKAT = [
  "Sertifikat Klasifikasi Sementara (Lambung)",
  "Sertifikat Klasifikasi (Lambung)",
  "Sertifikat Klasifikasi Sementara (Mesin)",
  "Sertifikat Klasifikasi (Mesin)",
];

/** "Sertifikat Klasifikasi Sementara (Lambung)" -> "Lambung" */
const bagianSertifikat = (s: string) => {
  const m = /\(([^)]+)\)\s*$/.exec(s);
  return m ? m[1] : s.replace(/^Sertifikat\s+/i, "");
};

type Syarat = { uraian?: string; batas?: string; tindak?: string };
const syaratTerisi = (v: unknown) => ((v as Syarat[]) || []).filter((r) => String(r?.uraian || "").trim());

const ABU = "#D9D9D9";
const judulBagian = (t: string) =>
  `<p style="margin:10px 0 4px 0;font-size:${UKURAN_ISI};"><b>${t}</b></p>`;

export const msBuktiPemenuhanBki: TemplateSurat = {
  id: "ms-bukti-pemenuhan-bki",
  kelompok: KELOMPOK_MS,
  kodeSurat: "TN.101",
  penandaAwal: "Mochammad Achsin Rofiq",
  nama: "Bukti Pemenuhan Visa / Rekomendasi BKI",
  perihal: "Bukti Pemenuhan Visa BKI {sertifikat} {kapal}",
  perihalDari: (d) =>
    `Bukti Pemenuhan Visa BKI Sertifikat ${bagianSertifikat(String(d.sertifikat || ""))}`
    + `${String(d.hal || "").trim() ? ` — ${String(d.hal).trim()}` : ""} ${kapalDari(d)}`,
  tujuan: "Kepala Cabang PT. Biro Klasifikasi Indonesia (Persero) Cabang {cabangBki} — {cabangBki}",
  deskripsi: "Dokumentasi tindak lanjut syarat visa BKI: data kapal & sertifikat, tabel persyaratan, dan pemenuhannya.",
  ikon: "✅",
  isian: [
    ISIAN_KAPAL,
    { id: "cabangBki", label: "BKI cabang", jenis: "pilih", pilihan: CABANG_BKI, bebas: true, wajib: true, kolomBorang: 2 },
    { id: "hal", label: "Hal yang dipenuhi (judul singkat)", jenis: "teks", wajib: true, contoh: "Drawing Fire Plan Terbaru" },
    { id: "noRegister", label: "Nomor register", jenis: "teks", wajib: true, contoh: "05101", kolomBorang: 2 },
    { id: "imo", label: "Nomor IMO", jenis: "teks", wajib: true, contoh: "8872679", kolomBorang: 2 },
    {
      id: "jenisKapal", label: "Jenis kapal", jenis: "teks", kolomBorang: 2,
      awal: "Kapal Penyeberangan Penumpang dan Kendaraan, Baja (Ferry Ro-Ro, Open Space)",
    },
    { id: "tandaKelas", label: "Tanda kelas", jenis: "teks", contoh: "✠ A100 Ⓘ P", kolomBorang: 2 },
    { id: "pemilik", label: "Pemilik / Bendera", jenis: "teks", awal: "PT A.S.D.P Indonesia Ferry (Persero) / Indonesia" },
    { id: "sertifikat", label: "Sertifikat yang divisa", jenis: "pilih", pilihan: SERTIFIKAT, awal: SERTIFIKAT[0], bebas: true, wajib: true },
    { id: "noSertifikat", label: "Nomor sertifikat", jenis: "teks", wajib: true, contoh: "00180-BT/B1.S/2026-Perp.III", kolomBorang: 2 },
    { id: "terbitDi", label: "Diterbitkan di", jenis: "teks", contoh: "Bitung", kolomBorang: 2 },
    { id: "tglTerbit", label: "Tanggal terbit", jenis: "tanggal", kolomBorang: 2 },
    { id: "berlakuSd", label: "Berlaku paling lambat s/d", jenis: "tanggal", kolomBorang: 2 },
    {
      id: "visaSurvey", label: "Visa survey", jenis: "textarea",
      contoh: "Survey Tahunan Lambung & Survey Pengedokan — kelas dipertahankan s/d 03 Desember 2026 (lihat rekomendasi); Bitung, 04 September 2026; Surveyor ...",
    },
    {
      id: "persyaratan", label: "Persyaratan / rekomendasi visa BKI", jenis: "tabel", wajib: true, bacaBerkas: false,
      kolom: [
        { id: "uraian", label: "Persyaratan / rekomendasi", jenis: "teks", lebar: "46%" },
        { id: "batas", label: "Batas waktu", jenis: "teks", lebar: "20%" },
        { id: "tindak", label: "Tindak lanjut", jenis: "teks", lebar: "34%" },
      ],
    },
    {
      id: "pemenuhan", label: "Pemenuhan dan tindak lanjut", jenis: "textarea", wajib: true,
      contoh: "Pada tanggal 25 November 2026 dilakukan kegiatan penyerahan gambar fire control plan terbaru di atas KMP Baronang, ...",
    },
    {
      id: "lampiran", label: "Kalimat lampiran", jenis: "teks", awal: "Dokumentasi kegiatan terlampir pada Lampiran 1.",
      petunjuk: "Kosongkan bila tidak ada foto dokumentasi.",
    },
  ],

  generate(d) {
    const kapal = kapalDari(d);
    const sert = String(d.sertifikat || "");
    const terbit = [
      `No. ${esc(d.noSertifikat || "")}`,
      d.terbitDi || d.tglTerbit
        ? `diterbitkan di ${esc(d.terbitDi || "")}${d.tglTerbit ? `, ${esc(tanggalSurat(String(d.tglTerbit)))}` : ""}`
        : "",
      d.berlakuSd ? `berlaku paling lambat s/d ${esc(tanggalSurat(String(d.berlakuSd)))}` : "",
    ].filter(Boolean).join("; ");

    const lbl = (t: string) => td(b(esc(t)), { bg: ABU, width: "32%", valign: "top" });
    const dataKapal = tabel([
      baris([lbl("Nama Kapal"), td(esc(kapal.toUpperCase()))]),
      baris([lbl("No. Register / No. IMO"), td(`${esc(d.noRegister || "")} / ${esc(d.imo || "")}`)]),
      // baris opsional yang kosong tidak dicetak sebagai sel hampa
      ...([["Jenis Kapal", d.jenisKapal], ["Tanda Kelas", d.tandaKelas], ["Pemilik / Bendera", d.pemilik]] as [string, unknown][])
        .filter(([, v]) => String(v || "").trim())
        .map(([k, v]) => baris([lbl(k), td(esc(v))])),
      baris([lbl(sert), td(terbit)]),
      ...(String(d.visaSurvey || "").trim() ? [baris([lbl("Visa Survey"), td(teksKaya(d.visaSurvey))])] : []),
    ]);

    const rows = syaratTerisi(d.persyaratan);
    const kepala = baris([
      th("No", { width: "6%", bg: ABU, putih: false }),
      th("Persyaratan / Rekomendasi Visa BKI", { width: "44%", bg: ABU, putih: false }),
      th("Batas Waktu", { width: "18%", bg: ABU, putih: false }),
      th("Tindak Lanjut", { width: "32%", bg: ABU, putih: false }),
    ]);
    const tabelSyarat = tabel(rows.map((r, i) => baris([
      td(String(i + 1), { align: "center", valign: "top" }),
      td(esc(r.uraian || ""), { valign: "top" }),
      td(b(esc(r.batas || "")), { align: "center", valign: "top" }),
      td(esc(r.tindak || ""), { valign: "top" }),
    ])), kepala);

    const bagian = [
      p(`${b("BUKTI PEMENUHAN")}<br/>${b(`Visa BKI Sertifikat ${esc(bagianSertifikat(sert))}`
        + `${String(d.hal || "").trim() ? ` — ${esc(d.hal)}` : ""}`)}<br/>${b(esc(kapal.toUpperCase()))}`, "center"),
      judulBagian("I. Data Kapal dan Sertifikat"),
      dataKapal,
      judulBagian(`II. Persyaratan Visa BKI pada Sertifikat ${esc(bagianSertifikat(sert))}`),
      p(`Berdasarkan visa BKI pada ${esc(sert)} No. ${esc(d.noSertifikat || "")}, terdapat persyaratan yang harus `
        + `dipenuhi sebagai berikut:`),
      tabelSyarat,
      judulBagian("III. Pemenuhan dan Tindak Lanjut"),
      // teksKaya bisa menghasilkan <div>/<ul>, jadi dibungkus <div>, bukan <p>
      `<div style="margin:0 0 8px 0;text-align:justify;font-size:${UKURAN_ISI};">${teksKaya(d.pemenuhan)}</div>`,
      String(d.lampiran || "").trim() ? p(esc(d.lampiran)) : "",
      p(`Demikian bukti pemenuhan ini dibuat sebagai dokumentasi tindak lanjut visa BKI pada sertifikat `
        + `${esc(bagianSertifikat(sert))} ${esc(kapal)}.`),
    ];
    return bungkus(bagian.filter(Boolean).join("\n"));
  },
};
