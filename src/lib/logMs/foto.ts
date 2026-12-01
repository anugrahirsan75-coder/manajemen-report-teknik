/**
 * Foto bukti yang ditempel di sel spreadsheet Log Status Temuan MS.
 *
 * CSV tidak membawa gambar, jadi foto diambil dari ekspor .xlsx berkas yang
 * sama: tiap lembar punya drawingN.xml berisi jangkar gambar (kolom & baris
 * 0-based tempat foto menempel) dan rels yang menunjuk ke xl/media/…
 * Baris jangkar itu sama dengan indeks baris CSV, sehingga foto bisa
 * dipasangkan ke temuannya lewat `barisKe`.
 *
 * Unduhannya besar (puluhan MB) — dipisah dari data teks supaya tabel tetap
 * tampil cepat, disimpan di memori 10 menit, dan permintaan bersamaan menunggu
 * satu unduhan yang sama.
 */
import PizZip from "pizzip";
import { idSpreadsheet } from "./tarik";

export interface FotoLog {
  /** nama berkas media di dalam xlsx, mis. "image28.jpg" */
  id: string;
  /** baris jangkar, 0-based — sama dengan indeks baris CSV */
  baris: number;
  /** kolom jangkar, 0-based (I = 8) */
  kolom: number;
  /** ukuran tampil di lembar, px */
  w: number;
  h: number;
}

interface CacheFoto {
  pada: number;
  /** nama lembar -> foto */
  indeks: Record<string, FotoLog[]>;
  media: Map<string, { buf: Buffer; mime: string }>;
}

const UMUR = 10 * 60_000;
let cache: CacheFoto | null = null;
let sedang: Promise<CacheFoto> | null = null;

const xmlTeks = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** atribut sebuah tag XML jadi objek, tanpa peduli urutan atributnya */
const atribut = (tag: string) => {
  const o: Record<string, string> = {};
  for (const m of Array.from(tag.matchAll(/([\w:]+)="([^"]*)"/g))) o[m[1]] = xmlTeks(m[2]);
  return o;
};

/** "../drawings/drawing1.xml" relatif terhadap "xl/worksheets/" -> "xl/drawings/drawing1.xml" */
function gabungJalur(dasar: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const bagian = dasar.split("/").filter(Boolean);
  for (const k of target.split("/")) {
    if (k === "..") bagian.pop();
    else if (k && k !== ".") bagian.push(k);
  }
  return bagian.join("/");
}

const relasi = (zip: PizZip, jalurRels: string) => {
  const peta = new Map<string, string>();
  const f = zip.file(jalurRels);
  if (!f) return peta;
  for (const m of Array.from(f.asText().matchAll(/<Relationship\b[^>]*>/g))) {
    const a = atribut(m[0]);
    if (a.Id && a.Target) peta.set(a.Id, a.Target);
  }
  return peta;
};

const angka = (blok: string, tag: string) => Number(new RegExp(`<xdr:${tag}>(\\d+)</xdr:${tag}>`).exec(blok)?.[1] ?? NaN);

export function bacaFotoXlsx(buf: Buffer): Omit<CacheFoto, "pada"> {
  const zip = new PizZip(buf);
  const wbXml = zip.file("xl/workbook.xml")?.asText() || "";
  const relWb = relasi(zip, "xl/_rels/workbook.xml.rels");
  const indeks: Record<string, FotoLog[]> = {};
  const media = new Map<string, { buf: Buffer; mime: string }>();

  for (const m of Array.from(wbXml.matchAll(/<sheet\b[^>]*>/g))) {
    const a = atribut(m[0]);
    if (a.state && a.state !== "visible") continue;
    const nama = (a.name || "").trim();
    const target = relWb.get(a["r:id"] || "");
    if (!nama || !target) continue;
    const jalurSheet = gabungJalur("xl", target);                    // xl/worksheets/sheet1.xml
    const dirSheet = jalurSheet.slice(0, jalurSheet.lastIndexOf("/"));
    const fileSheet = jalurSheet.slice(jalurSheet.lastIndexOf("/") + 1);
    const relSheet = relasi(zip, `${dirSheet}/_rels/${fileSheet}.rels`);

    for (const tDrawing of Array.from(relSheet.values())) {
      if (!/drawings\/drawing\d+\.xml$/.test(tDrawing)) continue;
      const jalurDr = gabungJalur(dirSheet, tDrawing);
      const xml = zip.file(jalurDr)?.asText();
      if (!xml) continue;
      const dirDr = jalurDr.slice(0, jalurDr.lastIndexOf("/"));
      const relDr = relasi(zip, `${dirDr}/_rels/${jalurDr.slice(jalurDr.lastIndexOf("/") + 1)}.rels`);

      for (const blok of xml.split(/<xdr:(?=oneCellAnchor|twoCellAnchor)/).slice(1)) {
        const dari = /<xdr:from>([\s\S]*?)<\/xdr:from>/.exec(blok)?.[1] || "";
        const kolom = angka(dari, "col"), baris = angka(dari, "row");
        const embed = /r:embed="([^"]+)"/.exec(blok)?.[1];
        if (!embed || !Number.isFinite(baris) || !Number.isFinite(kolom)) continue;
        const tMedia = relDr.get(embed);
        if (!tMedia) continue;
        const jalurMedia = gabungJalur(dirDr, tMedia);
        const id = jalurMedia.slice(jalurMedia.lastIndexOf("/") + 1);
        // ukuran: oneCellAnchor punya <xdr:ext>, twoCellAnchor punya <a:ext> di spPr
        const ext = /<(?:xdr|a):ext cx="(\d+)" cy="(\d+)"/.exec(blok);
        const w = ext ? Math.round(Number(ext[1]) / 9525) : 240;
        const h = ext ? Math.round(Number(ext[2]) / 9525) : 180;
        if (!media.has(id)) {
          const f = zip.file(jalurMedia);
          if (!f) continue;
          const ekst = id.split(".").pop()!.toLowerCase();
          const mime = ekst === "png" ? "image/png" : ekst === "gif" ? "image/gif" : ekst === "webp" ? "image/webp" : "image/jpeg";
          media.set(id, { buf: Buffer.from(f.asUint8Array()), mime });
        }
        (indeks[nama] ||= []).push({ id, baris, kolom, w, h });
      }
    }
  }
  return { indeks, media };
}

async function unduh(): Promise<CacheFoto> {
  const id = idSpreadsheet();
  if (!id) throw new Error("LOG_MS_SHEET_ID belum diisi");
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 55_000);
  try {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/export?format=xlsx`, {
      headers: { "user-agent": "Mozilla/5.0" }, redirect: "follow", cache: "no-store", signal: ctl.signal,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const hasil = bacaFotoXlsx(Buffer.from(await r.arrayBuffer()));
    return { pada: Date.now(), ...hasil };
  } finally {
    clearTimeout(t);
  }
}

/** setelah aplikasi sendiri menulis berkas, cache diisi dari berkas itu */
let versi = 0;
export function isiCacheFoto(hasil: Omit<CacheFoto, "pada">) {
  versi++;
  cache = { pada: Date.now(), ...hasil };
}

export async function tarikFoto(segar = false): Promise<CacheFoto> {
  if (!segar && cache && Date.now() - cache.pada < UMUR) return cache;
  if (!sedang) {
    const v = versi;
    sedang = unduh()
      // unduhan yang dimulai sebelum aplikasi menulis berkas tidak boleh menimpa hasil tulisan itu
      .then((c) => { if (v === versi) cache = c; return cache || c; })
      .finally(() => { sedang = null; });
  }
  return sedang;
}
