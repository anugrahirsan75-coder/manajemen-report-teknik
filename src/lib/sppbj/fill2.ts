import { SppbjRequest, SppbjItem, kapalUnik, tahunDari, hargaSpbjOf, bdLines, ketLines, fullNoKontrak, tanggalKontrak, noBappOf } from "./types";
import { STAF_TEKNIK } from "./db";
import { pimpinanVendor } from "./vendorBapp";
import { tanggalIndo, rupiah } from "@/lib/format";
import { genWorkbook, genWorkbookSiap, butuhBaris, pastikanBaris, buildSppbjEdits, Edit, openTpl, sheetXmlPath, applyEdits, aturTinggi, saveZip } from "./fill";
import type PizZip from "pizzip";

const storLoc = (kapal: string) => kapal.replace(/KMP\.?/i, "").trim().toLowerCase();
const itemsKapal = (req: SppbjRequest, kapal: string) => req.items.filter((i) => i.kapal.trim() === kapal);
// Nomor SPBJ untuk BSTB/BAPP = angka dari noSpbjNum
const nomorSPBJ = (req: SppbjRequest) => (req.noSpbjNum || "").trim();

// ---------- BSTB ----------
// kapal diberikan -> 1 kapal; kapal null -> semua item (sub-header per kapal di kolom B)
export function buildBstbEdits(req: SppbjRequest, kapal: string | null, akhirTabel = 33): Edit[] {
  const tahun = tahunDari(req.tanggal);
  const noNum = nomorSPBJ(req);
  const itemRow = (r: number, it: SppbjItem, no: number) => {
    const e: Edit[] = [
      { ref: `A${r}`, kind: "num", value: no },
      { ref: `B${r}`, kind: "str", value: it.nama },
      { ref: `E${r}`, kind: "str", value: it.spesifikasi || "" },
      { ref: `G${r}`, kind: "str", value: it.satuan },
      { ref: `H${r}`, kind: "num", value: it.jumlah },
      { ref: `I${r}`, kind: "str", value: rupiah(hargaSpbjOf(it)) },
      { ref: `J${r}`, kind: "str", value: "Baik" },
    ];
    return e;
  };
  const edits: Edit[] = [
    { ref: "C7", kind: "str", value: kapal ? (req.penerima?.[kapal] || `Nakhoda ${kapal}`) : "" },
    { ref: "C9", kind: "str", value: kapal ?? "Semua Kapal" },
    { ref: "H7", kind: "str", value: `${noNum}/BSTB-LOG//${tahun}` },
    { ref: "H9", kind: "str", value: req.tanggalSPBJ ? tanggalIndo(req.tanggalSPBJ) : "" },
    { ref: "C12", kind: "str", value: fullNoKontrak(req) ? `SPBJ No. ${fullNoKontrak(req)}` : "" },
  ];
  for (let r = 21; r <= akhirTabel; r++) ["A", "B", "E", "G", "H", "I", "J"].forEach((c) => edits.push({ ref: `${c}${r}`, kind: "clear" }));
  let r = 21, no = 1;
  const groups = kapal ? [{ kapal, items: itemsKapal(req, kapal) }] : kapalUnik(req.items).map((k) => ({ kapal: k, items: itemsKapal(req, k) }));
  for (const g of groups) {
    if (r > akhirTabel) break;
    if (!kapal) { edits.push({ ref: `B${r}`, kind: "str", value: g.kapal }); r++; } // sub-header kapal (mode semua)
    let prevKet = "";
    for (const it of g.items) {
      if (r > akhirTabel) break;
      if ((it.keterangan || "") !== prevKet) {
        for (const kl of ketLines(it)) { if (r > akhirTabel) break; edits.push({ ref: `B${r}`, kind: "str", value: kl }); r++; }
        prevKet = it.keterangan || "";
      }
      if (r > akhirTabel) break;
      itemRow(r, it, no).forEach((e) => edits.push(e));
      no++; r++;
      for (const bl of bdLines(it)) { if (r > akhirTabel) break; edits.push({ ref: `B${r}`, kind: "str", value: bl }); r++; }
    }
  }
  return edits;
}
export function fillBstb(req: SppbjRequest, kapal: string): Buffer {
  return genWorkbookSiap((zip) => {
    const groups = kapal
      ? [{ kapal, items: itemsKapal(req, kapal) }]
      : kapalUnik(req.items).map((k) => ({ kapal: k, items: itemsKapal(req, k) }));
    const butuh = butuhBaris(groups, { headerKapal: !kapal });
    const akhir = pastikanBaris(zip, "BSTB", 21, 33, butuh, 30);
    return [{ sheet: "BSTB", edits: buildBstbEdits(req, kapal, akhir) }];
  });
}

// ---------- BAPP (form C.SCM.3.3.01.00.02-HR) ----------
// Band item templat 15..32 (kolom A No, B Uraian, E Spesifikasi, F Satuan, G Jumlah,
// H Nilai, J Keterangan), di bawahnya 3 baris rumus Jumlah/PPN 11%/Total lalu tanda tangan.
// Semua sel di bawah band bergeser sebanyak baris yang disisipkan.
const BAPP_AWAL = 15, BAPP_AKHIR = 32, BAPP_GAYA = 30;

/** perkiraan jumlah baris teks terbungkus dalam lebar `muat` karakter */
function barisTeks(s: string, muat: number): number {
  return (s || "").split("\n").reduce((n, par) => {
    let baris = 1, isi = 0;
    for (const kata of par.split(/\s+/).filter(Boolean)) {
      const p = kata.length;
      if (isi === 0) isi = p;
      else if (isi + 1 + p <= muat) isi += 1 + p;
      else { baris++; isi = p; }
      while (isi > muat) { baris++; isi -= muat; }
    }
    return n + baris;
  }, 0);
}

export function isiBapp(req: SppbjRequest, akhirTabel = BAPP_AKHIR): { edits: Edit[]; tinggi: Record<number, number> } {
  const geser = akhirTabel - BAPP_AKHIR;
  const R = (r: number) => r + geser;
  const tglBapp = req.tanggalBAPP || "";
  const jasa = (req.jenisPengadaan ?? (/jasa/i.test(req.namaPengadaan) ? "jasa" : "barang")) === "jasa";
  const ttd = (req.ttdVendor || "").trim() || pimpinanVendor(req.vendor)?.pimpinan || "";
  const pemeriksa = Array.from(new Set([req.stafTeknik, ...STAF_TEKNIK].map((n) => (n || "").trim()).filter(Boolean)))
    .filter((n, i, a) => a.findIndex((m) => m.toLowerCase() === n.toLowerCase()) === i).slice(0, 3);

  const edits: Edit[] = [
    { ref: "D6", kind: "str", value: req.vendor || "" },
    { ref: "J6", kind: "str", value: noBappOf(req) },
    { ref: "D7", kind: "str", value: fullNoKontrak(req) || "" },
    { ref: "J7", kind: "str", value: tglBapp ? tanggalIndo(tglBapp) : "" },
    { ref: "D8", kind: "str", value: tanggalKontrak(req) ? tanggalIndo(tanggalKontrak(req)) : "" },
    { ref: "J8", kind: "str", value: (req.tanggalSelesaiKerja || tglBapp) ? tanggalIndo(req.tanggalSelesaiKerja || tglBapp) : "" },
    { ref: "D9", kind: "str", value: req.tanggalAkhirSPBJ ? tanggalIndo(req.tanggalAkhirSPBJ) : "" },
    { ref: "A11", kind: "str", value: `Bersama ini telah dilakukan pemeriksaan ${jasa ? "jasa" : "barang"} dengan perincian sebagai berikut :` },
    // tanda tangan
    { ref: `I${R(37)}`, kind: "str", value: `Ternate, ${tglBapp ? tanggalIndo(tglBapp) : "............................"}` },
    { ref: `A${R(40)}`, kind: "str", value: `Penyedia Barang dan/atau Jasa\n${req.vendor || "(PT. / CV. ….)"}` },
    { ref: `A${R(45)}`, kind: "str", value: `( ${ttd ? ttd.toUpperCase() : "…........................"} )` },
    { ref: `J${R(40)}`, kind: "str", value: "Dept. Head Operasional dan Teknik" },
    { ref: `J${R(43)}`, kind: "str", value: `( ${(req.deptHead || "…........................").toUpperCase()} )` },
  ];
  [41, 43, 45].forEach((r, i) => {
    if (pemeriksa[i]) edits.push({ ref: `E${R(r)}`, kind: "str", value: `${i + 1}.  ${pemeriksa[i]}` });
  });

  const tinggi: Record<number, number> = {};
  const baris = (r: number, b: string, e = "", j = "") => {
    const n = Math.max(barisTeks(b, 31), barisTeks(e, 15), barisTeks(j, 14), 1);
    tinggi[r] = n === 1 ? 15.75 : Math.round(n * 15.6 + 2);
  };
  for (let r = BAPP_AWAL; r <= akhirTabel; r++) {
    ["A", "B", "E", "F", "G", "H", "J"].forEach((c) => edits.push({ ref: `${c}${r}`, kind: "clear" }));
    tinggi[r] = 15.75;
  }
  let r = BAPP_AWAL, no = 1;
  const teks = (t: string) => { if (r > akhirTabel) return; edits.push({ ref: `B${r}`, kind: "str", value: t }); baris(r, t); r++; };
  for (const kapal of kapalUnik(req.items)) {
    teks(kapal);
    let prevKet = "";
    for (const it of itemsKapal(req, kapal)) {
      if (r > akhirTabel) break;
      if ((it.keterangan || "") !== prevKet) { ketLines(it).forEach(teks); prevKet = it.keterangan || ""; }
      if (r > akhirTabel) break;
      edits.push({ ref: `A${r}`, kind: "num", value: no });
      edits.push({ ref: `B${r}`, kind: "str", value: it.nama });
      edits.push({ ref: `E${r}`, kind: "str", value: it.spesifikasi || "" });
      edits.push({ ref: `F${r}`, kind: "str", value: it.satuan });
      edits.push({ ref: `G${r}`, kind: "num", value: it.jumlah });
      edits.push({ ref: `H${r}`, kind: "num", value: hargaSpbjOf(it) * it.jumlah });
      edits.push({ ref: `J${r}`, kind: "str", value: "SELESAI" });
      baris(r, it.nama, it.spesifikasi || "");
      no++; r++;
      bdLines(it).forEach(teks);
    }
  }
  return { edits, tinggi };
}
export function fillBapp(req: SppbjRequest): Buffer {
  return genWorkbookSiap((zip) => {
    const groups = kapalUnik(req.items).map((k) => ({ kapal: k, items: itemsKapal(req, k) }));
    const butuh = butuhBaris(groups, { headerKapal: true });
    const akhir = pastikanBaris(zip, "BAPP", BAPP_AWAL, BAPP_AKHIR, butuh, BAPP_GAYA);
    return [{ sheet: "BAPP", ...isiBapp(req, akhir) }];
  });
}

// ---------- FORMAT SAP ----------
// tanggal + 30 hari -> "dd.mm.yyyy"
function plus30Dot(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso); d.setDate(d.getDate() + 30);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}

export function buildSapEdits(req: SppbjRequest, akhirTabel = 40): Edit[] {
  const jasa = (req.jenisPengadaan ?? (/jasa/i.test(req.namaPengadaan) ? "jasa" : "barang")) === "jasa";
  const dDate = plus30Dot(req.tanggal);
  const matl = req.matlGroup || "";
  const edits: Edit[] = [];
  const allCols = ["B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q"];
  for (let r = 4; r <= akhirTabel; r++) allCols.forEach((c) => edits.push({ ref: `${c}${r}`, kind: "clear" }));
  let r = 4, no = 1;
  for (const it of req.items) {
    if (r > akhirTabel) break;
    edits.push({ ref: `B${r}`, kind: "num", value: no });
    edits.push({ ref: `D${r}`, kind: "str", value: "K" });
    edits.push({ ref: `E${r}`, kind: "str", value: jasa ? "D" : "" });
    edits.push({ ref: `G${r}`, kind: "str", value: it.nama });
    edits.push({ ref: `H${r}`, kind: "num", value: it.jumlah });
    edits.push({ ref: `I${r}`, kind: "str", value: it.satuan });
    edits.push({ ref: `J${r}`, kind: "str", value: "D" });
    edits.push({ ref: `K${r}`, kind: "str", value: dDate });
    edits.push({ ref: `L${r}`, kind: "str", value: matl });
    edits.push({ ref: `M${r}`, kind: "str", value: "520" });
    edits.push({ ref: `N${r}`, kind: "str", value: storLoc(it.kapal) });
    edits.push({ ref: `O${r}`, kind: "str", value: "B61" });
    edits.push({ ref: `P${r}`, kind: "num", value: 1 });
    edits.push({ ref: `Q${r}`, kind: "num", value: Math.round(it.harga / 100) });
    no++; r++;
  }
  return edits;
}

export function fillFormatSap(req: SppbjRequest): Buffer {
  return genWorkbookSiap((zip) => {
    const akhir = pastikanBaris(zip, "FORMAT SAP", 4, 40, req.items.length, 20);
    return [{ sheet: "FORMAT SAP", edits: buildSapEdits(req, akhir) }];
  });
}

// ---------- FASE 1: 1 file Excel berisi sheet SPPBJ + FORMAT SAP ----------
export function fillFase1(req: SppbjRequest): Buffer {
  return genWorkbookSiap((zip) => {
    const groups = kapalUnik(req.items).map((k) => ({ kapal: k, items: itemsKapal(req, k) }));
    const aSppbj = pastikanBaris(zip, "SPPBJ", 17, 35,
      butuhBaris(groups, { headerKapal: true, spasiAntarKapal: true }), 30);
    const aSap = pastikanBaris(zip, "FORMAT SAP", 4, 40, req.items.length, 20);
    return [
      { sheet: "SPPBJ", edits: buildSppbjEdits(req, aSppbj) },
      { sheet: "FORMAT SAP", edits: buildSapEdits(req, aSap) },
    ];
  });
}

// ---------- LENGKAP: 1 file Excel; SPPBJ + FORMAT SAP + BAPP + BSTB (sheet per kapal) ----------
const maxIdx = (zip: PizZip, re: RegExp) =>
  Math.max(0, ...Object.keys(zip.files).map((f) => { const m = f.match(re); return m ? +m[1] : 0; }));

function cloneBstb(zip: PizZip, srcSheetXml: string, srcRelsXml: string, drawingXml: string, drawingRelsXml: string, ctOverride: { sheet: string; drawing: string }, edits: Edit[], sheetName: string) {
  const sN = maxIdx(zip, /worksheets\/sheet(\d+)\.xml$/) + 1;
  const dN = maxIdx(zip, /drawings\/drawing(\d+)\.xml$/) + 1;
  zip.file(`xl/worksheets/sheet${sN}.xml`, applyEdits(srcSheetXml, edits));
  zip.file(`xl/worksheets/_rels/sheet${sN}.xml.rels`, srcRelsXml.replace(/Target="\.\.\/drawings\/drawing\d+\.xml"/, `Target="../drawings/drawing${dN}.xml"`));
  zip.file(`xl/drawings/drawing${dN}.xml`, drawingXml);
  zip.file(`xl/drawings/_rels/drawing${dN}.xml.rels`, drawingRelsXml);

  // Content_Types
  let ct = zip.file("[Content_Types].xml")!.asText();
  const ovSheet = `<Override ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml" PartName="/xl/worksheets/sheet${sN}.xml"/>`;
  const ovDraw = `<Override ContentType="application/vnd.openxmlformats-officedocument.drawing+xml" PartName="/xl/drawings/drawing${dN}.xml"/>`;
  ct = ct.replace("</Types>", `${ovSheet}${ovDraw}</Types>`);
  zip.file("[Content_Types].xml", ct);

  // workbook rels
  let rels = zip.file("xl/_rels/workbook.xml.rels")!.asText();
  const nextRId = Math.max(0, ...Array.from(rels.matchAll(/Id="rId(\d+)"/g)).map((m) => +m[1])) + 1;
  rels = rels.replace("</Relationships>", `<Relationship Id="rId${nextRId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sN}.xml"/></Relationships>`);
  zip.file("xl/_rels/workbook.xml.rels", rels);

  // workbook.xml <sheet>
  let wb = zip.file("xl/workbook.xml")!.asText();
  const nextSheetId = Math.max(0, ...Array.from(wb.matchAll(/sheetId="(\d+)"/g)).map((m) => +m[1])) + 1;
  const name = sheetName.replace(/[\\/?*\[\]:]/g, "").slice(0, 31);
  wb = wb.replace("</sheets>", `<sheet state="visible" name="${name}" sheetId="${nextSheetId}" r:id="rId${nextRId}"/></sheets>`);
  zip.file("xl/workbook.xml", wb);
}

export function fillLengkap(req: SppbjRequest): Buffer {
  const zip = openTpl();
  const apply = (sheet: string, edits: Edit[]) => { const p = sheetXmlPath(zip, sheet); zip.file(p, applyEdits(zip.file(p)!.asText(), edits)); };

  // Baris tabel disisipkan DULU untuk semua sheet — kalau tidak, item yang
  // melebihi jatah template terbuang diam-diam. BSTB disisipkan memakai jumlah
  // item kapal terbanyak karena lembarnya dikloning per kapal dari sumber yang
  // sama, jadi harus cukup untuk yang paling panjang.
  const kapals = kapalUnik(req.items);
  const grupSemua = kapals.map((k) => ({ kapal: k, items: itemsKapal(req, k) }));
  const aSppbj = pastikanBaris(zip, "SPPBJ", 17, 35,
    butuhBaris(grupSemua, { headerKapal: true, spasiAntarKapal: true }), 30);
  const aSap = pastikanBaris(zip, "FORMAT SAP", 4, 40, req.items.length, 20);
  const aBapp = pastikanBaris(zip, "BAPP", BAPP_AWAL, BAPP_AKHIR, butuhBaris(grupSemua, { headerKapal: true }), BAPP_GAYA);
  const butuhBstb = Math.max(1, ...grupSemua.map((g2) => butuhBaris([g2])));
  const aBstb = pastikanBaris(zip, "BSTB", 21, 33, butuhBstb, 30);

  apply("SPPBJ", buildSppbjEdits(req, aSppbj));
  apply("FORMAT SAP", buildSapEdits(req, aSap));
  const bapp = isiBapp(req, aBapp);
  apply("BAPP", bapp.edits);
  { const p = sheetXmlPath(zip, "BAPP"); zip.file(p, aturTinggi(zip.file(p)!.asText(), bapp.tinggi)); }
  const bstbPath = sheetXmlPath(zip, "BSTB");
  const origBstb = zip.file(bstbPath)!.asText();
  // sumber rels/drawing BSTB (utk kloning)
  const relsPath = bstbPath.replace("worksheets/", "worksheets/_rels/") + ".rels";
  const srcRels = zip.file(relsPath)?.asText() || "";
  const drawTarget = srcRels.match(/Target="\.\.\/drawings\/(drawing\d+\.xml)"/)?.[1];
  const drawPath = drawTarget ? `xl/drawings/${drawTarget}` : "";
  const drawXml = drawPath ? (zip.file(drawPath)?.asText() || "") : "";
  const drawRelsXml = drawPath ? (zip.file(drawPath.replace("drawings/", "drawings/_rels/") + ".rels")?.asText() || "") : "";

  // kapal pertama -> sheet BSTB asli
  zip.file(bstbPath, applyEdits(origBstb, buildBstbEdits(req, kapals[0] || null, aBstb)));
  // kapal selanjutnya -> sheet baru hasil clone
  for (let i = 1; i < kapals.length; i++) {
    cloneBstb(zip, origBstb, srcRels, drawXml, drawRelsXml, { sheet: "", drawing: "" }, buildBstbEdits(req, kapals[i], aBstb), `BSTB ${kapals[i].replace(/KMP\.?\s*/i, "")}`);
  }
  return saveZip(zip);
}
