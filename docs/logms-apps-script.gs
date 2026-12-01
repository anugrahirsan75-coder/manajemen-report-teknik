/**
 * PENULIS LOG STATUS TEMUAN MS — untuk app "Manajemen Report Teknik".
 *
 * Aplikasi menempel foto dokumentasi ke kolom Dokumentasi spreadsheet
 * "Log Status Temuan Kapal (Marine Superintendent)" yang berupa berkas .xlsx di
 * Drive. Penyisipan fotonya dikerjakan aplikasi; skrip ini hanya memberi IZIN
 * MENULIS ke SATU berkas itu, atas nama pemilik Drive:
 *   · "info" — tanggal ubah terakhir berkas (untuk mencegah menimpa suntingan
 *     orang lain yang masuk di tengah proses);
 *   · "sesi" — membuka sesi unggah Drive untuk mengganti isi berkas itu. ID dan
 *     tautan berkas tetap; versi lama tersimpan di riwayat versi Drive.
 *
 * Tidak ada rahasia yang ditulis di kode ini. Saat pertama kali dipanggil,
 * aplikasi mengirim SECRET dan ID berkas; skrip menyimpannya di Script
 * Properties dan sejak itu menolak permintaan dengan SECRET lain. Berkas
 * lain di Drive tidak bisa disentuh lewat skrip ini.
 *
 * Cara pasang (sekali):
 *  1. https://script.google.com -> Proyek baru -> tempel seluruh kode ini.
 *  2. Setelan Project -> centang "Tampilkan file manifes appsscript.json",
 *     lalu tambahkan ke appsscript.json:
 *       "oauthScopes": ["https://www.googleapis.com/auth/drive",
 *                       "https://www.googleapis.com/auth/script.external_request"]
 *     Tanpa ini Apps Script hanya meminta drive.readonly (kode hanya membaca
 *     lewat DriveApp) dan Drive API menolak sesi unggah: 403 insufficient scopes.
 *  3. Jalankan fungsi izinkan() dari editor -> Tinjau izin -> Izinkan.
 *     Apps Script memakai izin bertahap; izin TULIS Drive harus diminta
 *     eksplisit lewat ScriptApp.requireScopes, men-deploy ulang tidak cukup.
 *  4. Deploy -> Deployment baru -> Aplikasi web:
 *       Jalankan sebagai: Saya     Yang memiliki akses: Siapa saja
 *  5. Salin URL /exec -> env LOG_MS_GAS_URL di server aplikasi.
 *     (LOG_MS_GAS_SECRET diisi acak di server; skrip menyimpannya sendiri.
 *      Semua server aplikasi — lokal & Vercel — harus memakai SECRET yang sama.)
 *
 * Akun yang men-deploy harus punya hak EDIT pada spreadsheet log tersebut.
 * Untuk mengganti SECRET/berkas: hapus Script Properties lalu panggil ulang.
 */

var MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function doGet() {
  var p = PropertiesService.getScriptProperties();
  return json({ ok: true, msg: "Penulis Log Status MS aktif", versi: 1, terpasang: !!p.getProperty("SECRET") });
}

function doPost(e) {
  try {
    var body = JSON.parse((e.postData && e.postData.contents) || "{}");
    var p = PropertiesService.getScriptProperties();
    var secret = p.getProperty("SECRET");

    if (!secret) {
      // pemasangan pertama: hanya aksi "pasang" dengan SECRET panjang yang diterima
      if (body.aksi !== "pasang" || String(body.secret || "").length < 32 || !body.fileId) {
        return json({ ok: false, error: "belum dipasang" });
      }
      var f = DriveApp.getFileById(String(body.fileId));   // gagal di sini = akun tak punya akses
      p.setProperties({ SECRET: String(body.secret), FILE_ID: String(body.fileId) });
      return json({ ok: true, dipasang: true, nama: f.getName() });
    }

    if (body.secret !== secret) return json({ ok: false, error: "secret salah" });
    var fileId = p.getProperty("FILE_ID");
    if (body.aksi === "pasang") {
      if (String(body.fileId || "") !== fileId) return json({ ok: false, error: "skrip ini terpasang untuk berkas lain" });
      return json({ ok: true, dipasang: true, sudah: true });
    }
    if (body.aksi === "info") return info(fileId);
    if (body.aksi === "sesi") return sesi(fileId);
    return json({ ok: false, error: "aksi tidak dikenal" });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

function info(fileId) {
  var f = DriveApp.getFileById(fileId);
  return json({ ok: true, nama: f.getName(), ukuran: f.getSize(), diubah: f.getLastUpdated().toISOString() });
}

/**
 * Sesi unggah "resumable" Drive API v3 untuk MENGGANTI isi berkas yang sama.
 * URL sesi yang dikembalikan hanya berlaku untuk berkas ini dan kedaluwarsa
 * sendiri; tidak ada token akun yang ikut keluar dari skrip.
 */
function sesi(fileId) {
  var r = UrlFetchApp.fetch(
    "https://www.googleapis.com/upload/drive/v3/files/" + encodeURIComponent(fileId)
      + "?uploadType=resumable&supportsAllDrives=true",
    {
      method: "patch",
      contentType: "application/json; charset=UTF-8",
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken(), "X-Upload-Content-Type": MIME_XLSX },
      payload: "{}",
      muteHttpExceptions: true,
    });
  var h = r.getAllHeaders();
  var url = h["Location"] || h["location"];
  if (r.getResponseCode() !== 200 || !url) {
    return json({ ok: false, error: "Drive " + r.getResponseCode() + ": " + r.getContentText().slice(0, 300) });
  }
  return json({ ok: true, url: url });
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** jalankan sekali dari editor untuk meminta izin TULIS Drive + koneksi eksternal */
function izinkan() {
  ScriptApp.requireScopes(ScriptApp.AuthMode.FULL, [
    "https://www.googleapis.com/auth/drive",
    "https://www.googleapis.com/auth/script.external_request",
  ]);
}

/** diagnostik: cakupan izin yang benar-benar dipegang skrip (tidak mengeluarkan token) */
function cekCakupan() {
  var r = UrlFetchApp.fetch("https://oauth2.googleapis.com/tokeninfo?access_token=" + ScriptApp.getOAuthToken(), { muteHttpExceptions: true });
  Logger.log(JSON.parse(r.getContentText()).scope);
}
