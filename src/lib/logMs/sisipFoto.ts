/**
 * Menyisipkan satu foto dokumentasi ke berkas .xlsx Log Status Temuan MS.
 *
 * Bekerja di XML mentah (PizZip), bukan membaca-lalu-menulis ulang lewat
 * pustaka spreadsheet: isi lain berkas — format, rumus, foto yang sudah ada,
 * lembar tersembunyi — keluar persis seperti masuk. Yang berubah hanya:
 *   · satu berkas gambar baru di xl/media/
 *   · satu jangkar gambar di drawing lembar itu, kolom Dokumentasi (I),
 *     pada baris temuannya, di bawah foto yang sudah ada di sel itu
 *   · tinggi baris itu, bila fotonya tidak muat
 *   · (lembar tanpa drawing sama sekali) drawing baru beserta relasinya
 *
 * Ukuran foto dihitung sendiri dari lebar kolom I, jadi foto selalu pas kolom
 * tanpa perlu diatur tangan di spreadsheet.
 */
import PizZip from "pizzip";

const EMU = 9525;                 // 1 px = 9525 EMU
const KOLOM_DOK = 8;              // kolom I, 0-based
const TEPI = 4;                   // px jarak foto dari tepi sel
const JARAK = 6;                  // px jarak antar foto bertumpuk
const TINGGI_MAKS = 360;          // px — foto potret tidak boleh memanjangkan baris berlebihan

const atribut = (tag: string) => {
  const o: Record<string, string> = {};
  for (const m of Array.from(tag.matchAll(/([\w:]+)="([^"]*)"/g))) o[m[1]] = m[2];
  return o;
};
const xmlEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function gabungJalur(dasar: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const bagian = dasar.split("/").filter(Boolean);
  for (const k of target.split("/")) {
    if (k === "..") bagian.pop();
    else if (k && k !== ".") bagian.push(k);
  }
  return bagian.join("/");
}
const dir = (p: string) => p.slice(0, p.lastIndexOf("/"));
const base = (p: string) => p.slice(p.lastIndexOf("/") + 1);
const jalurRels = (p: string) => `${dir(p)}/_rels/${base(p)}.rels`;

function bacaRels(zip: PizZip, p: string): { id: string; type: string; target: string }[] {
  const f = zip.file(p);
  if (!f) return [];
  return Array.from(f.asText().matchAll(/<Relationship\b[^>]*>/g)).map((m) => {
    const a = atribut(m[0]);
    return { id: a.Id, type: a.Type || "", target: a.Target || "" };
  });
}
const rIdBaru = (rels: { id: string }[]) =>
  `rId${rels.reduce((n, r) => Math.max(n, Number(/^rId(\d+)$/.exec(r.id)?.[1] || 0)), 0) + 1}`;

/** lebar kolom (satuan Excel) dari <cols>, 1-based */
function lebarKolom(sheetXml: string, kolom1: number): number {
  for (const m of Array.from(sheetXml.matchAll(/<col\b[^>]*\/?>/g))) {
    const a = atribut(m[0]);
    if (Number(a.min) <= kolom1 && kolom1 <= Number(a.max) && a.width) return Number(a.width);
  }
  const d = /<sheetFormatPr\b[^>]*defaultColWidth="([\d.]+)"/.exec(sheetXml);
  return d ? Number(d[1]) : 8.43;
}

/** tinggi baris (pt) yang tertulis, atau tinggi bawaan lembar */
function tinggiBaris(sheetXml: string, r1: number): number {
  const m = new RegExp(`<row\\b[^>]*\\br="${r1}"[^>]*>`).exec(sheetXml);
  const ht = m ? atribut(m[0]).ht : undefined;
  if (ht) return Number(ht);
  const d = /<sheetFormatPr\b[^>]*defaultRowHeight="([\d.]+)"/.exec(sheetXml);
  return d ? Number(d[1]) : 15;
}

/** pasang tinggi baris (pt); baris yang belum ada dibuat di urutan yang benar */
function aturTinggiBaris(sheetXml: string, r1: number, pt: number): string {
  const pola = new RegExp(`<row\\b[^>]*\\br="${r1}"[^>]*?(/?)>`);
  const m = pola.exec(sheetXml);
  const ht = pt.toFixed(2);
  if (m) {
    let tag = m[0];
    tag = /\bht="/.test(tag) ? tag.replace(/\bht="[^"]*"/, `ht="${ht}"`) : tag.replace(/^<row\b/, `<row ht="${ht}"`);
    if (!/\bcustomHeight="/.test(tag)) tag = tag.replace(/^<row\b/, `<row customHeight="1"`);
    else tag = tag.replace(/\bcustomHeight="[^"]*"/, `customHeight="1"`);
    return sheetXml.slice(0, m.index) + tag + sheetXml.slice(m.index + m[0].length);
  }
  const baru = `<row r="${r1}" ht="${ht}" customHeight="1"/>`;
  // sisipkan sebelum baris pertama yang nomornya lebih besar
  for (const x of Array.from(sheetXml.matchAll(/<row\b[^>]*\br="(\d+)"/g))) {
    if (Number(x[1]) > r1) return sheetXml.slice(0, x.index) + baru + sheetXml.slice(x.index!);
  }
  if (/<sheetData\/>/.test(sheetXml)) return sheetXml.replace("<sheetData/>", `<sheetData>${baru}</sheetData>`);
  return sheetXml.replace("</sheetData>", `${baru}</sheetData>`);
}

const SETELAH_DRAWING = ["<legacyDrawing", "<legacyDrawingHF", "<drawingHF", "<picture", "<oleObjects", "<controls",
  "<webPublishItems", "<tableParts", "<extLst", "</worksheet>"];

export interface HasilSisip {
  buf: Buffer;
  /** nama media baru di dalam xlsx, mis. "image78.jpg" */
  id: string;
  lebarPx: number;
  tinggiPx: number;
  /** foto ke berapa di sel itu (1 = yang pertama) */
  urutan: number;
}

export function sisipFoto(xlsx: Buffer, p: {
  lembar: string; barisKe: number; gambar: Buffer; ekstensi: "jpg" | "png"; w: number; h: number;
}): HasilSisip {
  const zip = new PizZip(xlsx);
  const wbXml = zip.file("xl/workbook.xml")?.asText() || "";
  const relWb = bacaRels(zip, "xl/_rels/workbook.xml.rels");

  // ── lembar kapal ──
  const tagSheet = Array.from(wbXml.matchAll(/<sheet\b[^>]*>/g)).map((m) => atribut(m[0]))
    .find((a) => (a.name || "").replace(/&amp;/g, "&").trim() === p.lembar.trim());
  if (!tagSheet) throw new Error(`Lembar "${p.lembar}" tidak ada di spreadsheet`);
  const relSheet = relWb.find((r) => r.id === tagSheet["r:id"]);
  if (!relSheet) throw new Error("Relasi lembar tidak ditemukan");
  const jalurSheet = gabungJalur("xl", relSheet.target);
  let sheetXml = zip.file(jalurSheet)?.asText();
  if (!sheetXml) throw new Error("Isi lembar tidak ditemukan");

  // ── drawing lembar (dibuat bila belum ada) ──
  const relsSheetPath = jalurRels(jalurSheet);
  const relsSheet = bacaRels(zip, relsSheetPath);
  let relDr = relsSheet.find((r) => /\/drawing$/.test(r.type));
  let jalurDr: string;
  let ctXml = zip.file("[Content_Types].xml")!.asText();
  if (relDr) {
    jalurDr = gabungJalur(dir(jalurSheet), relDr.target);
  } else {
    let n = 1;
    while (zip.file(`xl/drawings/drawing${n}.xml`)) n++;
    jalurDr = `xl/drawings/drawing${n}.xml`;
    zip.file(jalurDr, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" '
      + 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
      + 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"></xdr:wsDr>');
    const rid = rIdBaru(relsSheet);
    const relsTeks = zip.file(relsSheetPath)?.asText()
      || '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
    zip.file(relsSheetPath, relsTeks.replace("</Relationships>",
      `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/${base(jalurDr)}"/></Relationships>`));
    const posisi = SETELAH_DRAWING.map((t) => sheetXml!.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0];
    sheetXml = sheetXml.slice(0, posisi) + `<drawing r:id="${rid}"/>` + sheetXml.slice(posisi);
    if (!/xmlns:r="/.test(sheetXml.slice(0, 600))) {
      sheetXml = sheetXml.replace(/<worksheet\b/, '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
    }
    ctXml = ctXml.replace("</Types>",
      `<Override PartName="/${jalurDr}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);
    relDr = { id: rid, type: "drawing", target: `../drawings/${base(jalurDr)}` };
  }
  let drXml = zip.file(jalurDr)!.asText();
  const relsDrPath = jalurRels(jalurDr);
  const relsDr = bacaRels(zip, relsDrPath);

  // ── ukuran: lebar kolom I dikurangi tepi, tinggi mengikuti rasio foto ──
  const lebarSelPx = Math.round(lebarKolom(sheetXml, KOLOM_DOK + 1) * 7 + 5);
  let lebar = Math.max(60, lebarSelPx - TEPI * 2);
  let tinggi = Math.round(lebar * (p.h / Math.max(1, p.w)));
  if (tinggi > TINGGI_MAKS) { lebar = Math.round(lebar * (TINGGI_MAKS / tinggi)); tinggi = TINGGI_MAKS; }

  // ── posisi: di bawah foto yang sudah ada di sel yang sama ──
  let bawah = 0;
  let urutan = 1;
  let idMaks = 0;
  for (const blok of drXml.split(/<xdr:(?=oneCellAnchor|twoCellAnchor)/).slice(1)) {
    const id = Number(/<xdr:cNvPr\b[^>]*\bid="(\d+)"/.exec(blok)?.[1] || 0);
    idMaks = Math.max(idMaks, id);
    const dari = /<xdr:from>([\s\S]*?)<\/xdr:from>/.exec(blok)?.[1] || "";
    const kol = Number(/<xdr:col>(\d+)<\/xdr:col>/.exec(dari)?.[1] ?? -1);
    const brs = Number(/<xdr:row>(\d+)<\/xdr:row>/.exec(dari)?.[1] ?? -1);
    if (kol !== KOLOM_DOK || brs !== p.barisKe) continue;
    const rowOff = Number(/<xdr:rowOff>(\d+)<\/xdr:rowOff>/.exec(dari)?.[1] || 0);
    const cy = Number(/<(?:xdr|a):ext cx="\d+" cy="(\d+)"/.exec(blok)?.[1] || 0);
    bawah = Math.max(bawah, Math.round((rowOff + cy) / EMU));
    urutan++;
  }
  const atas = bawah > 0 ? bawah + JARAK : TEPI;

  // ── media baru ──
  let nomor = 1;
  for (const nama of Object.keys(zip.files)) {
    const m = /^xl\/media\/image(\d+)\.\w+$/.exec(nama);
    if (m) nomor = Math.max(nomor, Number(m[1]) + 1);
  }
  const id = `image${nomor}.${p.ekstensi}`;
  zip.file(`xl/media/${id}`, p.gambar, { binary: true });
  const ekstCt = p.ekstensi === "png" ? "png" : "jpg";
  if (!new RegExp(`<Default\\b[^>]*Extension="${ekstCt}"`, "i").test(ctXml)) {
    ctXml = ctXml.replace(/<Types\b[^>]*>/, (t) =>
      `${t}<Default Extension="${ekstCt}" ContentType="${ekstCt === "png" ? "image/png" : "image/jpeg"}"/>`);
  }

  const rid = rIdBaru(relsDr);
  const relsDrTeks = zip.file(relsDrPath)?.asText()
    || '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';
  zip.file(relsDrPath, relsDrTeks.replace("</Relationships>",
    `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${id}"/></Relationships>`));

  const jangkar = `<xdr:oneCellAnchor><xdr:from><xdr:col>${KOLOM_DOK}</xdr:col><xdr:colOff>${TEPI * EMU}</xdr:colOff>`
    + `<xdr:row>${p.barisKe}</xdr:row><xdr:rowOff>${atas * EMU}</xdr:rowOff></xdr:from>`
    + `<xdr:ext cx="${lebar * EMU}" cy="${tinggi * EMU}"/>`
    + `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${idMaks + 1}" name="${xmlEsc(id)}" title="Dokumentasi"/>`
    + `<xdr:cNvPicPr preferRelativeResize="0"/></xdr:nvPicPr>`
    + `<xdr:blipFill><a:blip cstate="print" r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>`
    + `<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></xdr:spPr></xdr:pic>`
    + `<xdr:clientData fLocksWithSheet="0"/></xdr:oneCellAnchor>`;
  drXml = drXml.includes("</xdr:wsDr>") ? drXml.replace("</xdr:wsDr>", `${jangkar}</xdr:wsDr>`)
    : drXml.replace(/<xdr:wsDr\b([^>]*)\/>/, `<xdr:wsDr$1>${jangkar}</xdr:wsDr>`);
  zip.file(jalurDr, drXml);

  // ── tinggi baris: cukup untuk semua foto di sel itu ──
  const perluPt = (atas + tinggi + TEPI) * 0.75;
  if (perluPt > tinggiBaris(sheetXml, p.barisKe + 1)) sheetXml = aturTinggiBaris(sheetXml, p.barisKe + 1, perluPt);

  zip.file(jalurSheet, sheetXml);
  zip.file("[Content_Types].xml", ctXml);
  const buf = zip.generate({ type: "nodebuffer", compression: "DEFLATE" }) as Buffer;
  return { buf, id, lebarPx: lebar, tinggiPx: tinggi, urutan };
}
