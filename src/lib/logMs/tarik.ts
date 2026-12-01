/**
 * Membaca Log Status Temuan Kapal langsung dari spreadsheet Google Drive.
 *
 * Spreadsheetnya berupa berkas .xlsx yang dibagikan "siapa saja yang memiliki
 * link", jadi bisa dibaca tanpa akun Google:
 *   · daftar lembar (nama kapal + gid) dari halaman /htmlview — kapal yang
 *     ditambahkan sebagai lembar baru langsung ikut tampil tanpa ubah kode;
 *   · isi tiap lembar dari /export?format=csv&gid=…
 * Foto yang ditempel di sel tidak ikut di CSV; tautan Drive di kolom I ikut.
 *
 * ID spreadsheet TIDAK ditulis di kode — repositori ini publik dan lembarnya
 * berisi temuan internal. Diisi lewat variabel lingkungan LOG_MS_SHEET_ID.
 */
import { BarisLog, DataLog, KopLog, LembarLog, TtdLog } from "./types";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

export const idSpreadsheet = () => (process.env.LOG_MS_SHEET_ID || "").trim();
export const urlSpreadsheet = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;

async function ambilTeks(url: string, batasMs = 25_000): Promise<string> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), batasMs);
  try {
    const r = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow", cache: "no-store", signal: ctl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}

/** CSV RFC 4180: kutip ganda, koma & baris baru di dalam kutip */
export function bacaCsv(teks: string): string[][] {
  const hasil: string[][] = [];
  let baris: string[] = [];
  let sel = "";
  let kutip = false;
  for (let i = 0; i < teks.length; i++) {
    const c = teks[i];
    if (kutip) {
      if (c === '"') {
        if (teks[i + 1] === '"') { sel += '"'; i++; } else kutip = false;
      } else sel += c;
    } else if (c === '"') kutip = true;
    else if (c === ",") { baris.push(sel); sel = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && teks[i + 1] === "\n") i++;
      baris.push(sel); hasil.push(baris); baris = []; sel = "";
    } else sel += c;
  }
  if (sel !== "" || baris.length) { baris.push(sel); hasil.push(baris); }
  return hasil;
}

/** ": B.HSE.1.3.02.00.08-TS" -> "B.HSE.1.3.02.00.08-TS" */
const nilaiKop = (v: string) => (v || "").replace(/^\s*:\s*/, "").trim();

export function susunLembar(kapal: string, gid: string, csv: string[][]): LembarLog {
  const sel = (r: number, c: number) => (csv[r]?.[c] ?? "").trim();
  const kop: KopLog = { judul: "", noDokumen: "", revisi: "", berlakuEfektif: "", halaman: "" };
  const iKepala = csv.findIndex((r) => /^no\.?\s*nc$/i.test((r[0] || "").trim()));
  for (let r = 0; r < Math.max(iKepala, 0); r++) {
    const judul = csv[r].slice(0, 5).map((x) => x.trim()).find(Boolean);
    if (judul && !kop.judul) kop.judul = judul;
    for (let c = 5; c < (csv[r]?.length || 0) - 1; c++) {
      const label = sel(r, c).toLowerCase();
      const nilai = nilaiKop(sel(r, c + 1));
      if (label.startsWith("no. dokumen")) kop.noDokumen = nilai;
      else if (label.startsWith("revisi")) kop.revisi = nilai;
      else if (label.startsWith("berlaku")) kop.berlakuEfektif = nilai;
      else if (label.startsWith("halaman")) kop.halaman = nilai;
    }
  }
  const kepala = Array.from({ length: 11 }, (_, c) => sel(iKepala, c));
  const subKepala = Array.from({ length: 11 }, (_, c) => sel(iKepala + 1, c));
  const mulai = iKepala >= 0 ? iKepala + 2 : 0;

  // blok tanda tangan "Mengetahui, … / Dibuat Oleh, …" menutup daftar temuan
  const iTtd = csv.findIndex((r, i) => i >= mulai && r.some((x) => /^(mengetahui|dibuat oleh)\b/i.test(x.trim())));
  const ttd: TtdLog[] = [];
  if (iTtd >= 0) {
    csv[iTtd].forEach((x, c) => {
      if (!x.trim()) return;
      let nama = "";
      for (let r = iTtd + 2; r < Math.min(csv.length, iTtd + 9) && !nama; r++) nama = sel(r, c);
      ttd.push({ kolom: c, label: x.trim(), jabatan: sel(iTtd + 1, c), nama });
    });
  }
  const akhir = iTtd >= 0 ? iTtd : csv.length;

  const baris: BarisLog[] = [];
  for (let r = mulai; r < akhir; r++) {
    const v = Array.from({ length: 11 }, (_, c) => sel(r, c));
    // baris tanpa isi di kolom B..K bukan temuan (sisa format / baris kosong)
    if (!v.slice(1).some(Boolean)) continue;
    // baris tanpa nomor, prosedur, maupun uraian bukan temuan
    if (!v[0] && !v[3] && !v[4]) continue;
    baris.push({
      no: v[0], noAudit: v[1], ditujukan: v[2], idProsedur: v[3], uraian: v[4], jatuhTempo: v[5],
      ditutup: v[6], keterangan: v[7], bukti: v[8], tindakan: v[9], kategori: v[10], barisKe: r,
    });
  }
  return { kapal, gid, kop, ttd, kepala, subKepala, baris };
}

/** daftar lembar terlihat: [{nama, gid}] sesuai urutan tab di spreadsheet */
export function daftarLembar(htmlview: string): { nama: string; gid: string }[] {
  const out: { nama: string; gid: string }[] = [];
  const pola = /\{name:\s*"((?:[^"\\]|\\.)*)",\s*pageUrl:\s*"[^"]*?gid=(\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = pola.exec(htmlview))) {
    const nama = JSON.parse(`"${m[1]}"`) as string;
    if (!out.some((x) => x.gid === m![2])) out.push({ nama: nama.trim(), gid: m[2] });
  }
  return out;
}

const judulBerkas = (htmlview: string) =>
  (/<title>([^<]*)<\/title>/i.exec(htmlview)?.[1] || "").replace(/\s*-\s*Google (Drive|Spreadsheet|Sheets).*$/i, "").trim();

let cache: { pada: number; data: DataLog } | null = null;
const UMUR_CACHE = 60_000;

export async function tarikLog(segar = false): Promise<DataLog> {
  const id = idSpreadsheet();
  if (!id) throw new Error("LOG_MS_SHEET_ID belum diisi");
  if (!segar && cache && Date.now() - cache.pada < UMUR_CACHE) return cache.data;

  const dasar = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}`;
  const html = await ambilTeks(`${dasar}/htmlview`);
  const tab = daftarLembar(html);
  if (!tab.length) throw new Error("Daftar lembar tidak terbaca — pastikan link spreadsheet dibagikan 'siapa saja yang memiliki link'");

  const lembar = await Promise.all(tab.map(async (t) => {
    const csv = bacaCsv(await ambilTeks(`${dasar}/export?format=csv&gid=${t.gid}`));
    return susunLembar(t.nama, t.gid, csv);
  }));

  const data: DataLog = {
    ok: true,
    judulBerkas: judulBerkas(html),
    urlSpreadsheet: urlSpreadsheet(id),
    diambilPada: new Date().toISOString(),
    lembar,
  };
  cache = { pada: Date.now(), data };
  return data;
}
