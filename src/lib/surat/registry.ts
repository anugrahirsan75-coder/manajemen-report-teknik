/**
 * Daftar template surat.
 *
 * Menambah jenis surat baru: buat satu berkas di templates/, lalu daftarkan di
 * sini. Halaman UI membaca daftar ini dan merakit borangnya sendiri dari skema
 * isian, jadi tidak ada yang perlu diubah di sisi tampilan.
 */
import { TemplateSurat } from "./types";
import { dockingInvestasi } from "./templates/dockingInvestasi";
import { realisasiRutin } from "./templates/realisasiRutin";
import { classMatter } from "./templates/classMatter";
import { surveyStatutori } from "./templates/surveyStatutori";
import { perpanjanganSertifikat } from "./templates/perpanjanganSertifikat";
import { permohonanIO } from "./templates/permohonanIO";
import { pekerjaanTambahan } from "./templates/pekerjaanTambahan";
import { sukuCadangKapal } from "./templates/sukuCadangKapal";
import { penunjukanLangsung } from "./templates/penunjukanLangsung";
import { penunjukanPengadaan } from "./templates/penunjukanPengadaan";
import { penunjukanRampdoor } from "./templates/penunjukanRampdoor";
import { penunjukanGabungan } from "./templates/penunjukanGabungan";
import { tambahanHariDock } from "./templates/tambahanHariDock";
import { dendaDocking } from "./templates/dendaDocking";
import { laporanBerangkatDock } from "./templates/laporanBerangkatDock";
import { dockSpace } from "./templates/dockSpace";
import { dockSpaceArmada } from "./templates/dockSpaceArmada";
import { jointSurvey } from "./templates/jointSurvey";
import { exemptionStability } from "./templates/exemptionStability";
import { pelimpahanWewenang } from "./templates/pelimpahanWewenang";
import { pelimpahanPenunjukan } from "./templates/pelimpahanPenunjukan";
import { persetujuanRegional } from "./templates/persetujuanRegional";
import { seaTrialCompasseren } from "./templates/seaTrialCompasseren";
import { exhibitumJurnal } from "./templates/exhibitumJurnal";
import { pengantarKodeMaterial } from "./templates/pengantarKodeMaterial";
import { permintaanRl } from "./templates/permintaanRl";
import { rampdoorDidahulukan } from "./templates/rampdoorDidahulukan";
import { suratKustom } from "./templates/suratKustom";
import { msKlasifikasiBki } from "./templates/msKlasifikasiBki";
import { msSertifikatStatutori } from "./templates/msSertifikatStatutori";
import { msSafeManning } from "./templates/msSafeManning";
import { msSanitasiKapal } from "./templates/msSanitasiKapal";
import { msBuktiPemenuhanBki } from "./templates/msBuktiPemenuhanBki";
import { KELOMPOK_MS, KODE_MS } from "./marine";

export const TEMPLATE_SURAT: TemplateSurat[] = [
  dockSpaceArmada,
  dockSpace,
  jointSurvey,
  permintaanRl,
  dockingInvestasi,
  pekerjaanTambahan,
  sukuCadangKapal,
  penunjukanLangsung,
  penunjukanPengadaan,
  penunjukanRampdoor,
  rampdoorDidahulukan,
  penunjukanGabungan,
  pelimpahanWewenang,
  pelimpahanPenunjukan,
  persetujuanRegional,
  tambahanHariDock,
  dendaDocking,
  laporanBerangkatDock,
  realisasiRutin,
  classMatter,
  surveyStatutori,
  seaTrialCompasseren,
  exhibitumJurnal,
  permohonanIO,
  pengantarKodeMaterial,
  exemptionStability,
  suratKustom,
  // ── Surat Marine Superintendent ──
  msSertifikatStatutori,
  msSafeManning,
  msKlasifikasiBki,
  msSanitasiKapal,
  msBuktiPemenuhanBki,
  // surat lama yang isinya sama-sama perpanjangan sertifikat ikut kelompok ini
  { ...perpanjanganSertifikat, kelompok: KELOMPOK_MS, kodeSurat: KODE_MS },
];

/** kelompok surat tanpa label kelompok sendiri */
export const KELOMPOK_UMUM = "Surat Teknik & Pengadaan";

export const cariTemplate = (id: string) => TEMPLATE_SURAT.find((t) => t.id === id);
