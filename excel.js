// excel.js — GST Login Helper v5
//
// CRITICAL: For syncToLinked and exportToDownload we bypass SheetJS entirely.
// SheetJS CE rewrites styles.xml with only 3 empty xf entries, destroying all
// cell colours and borders. Instead, we patch the xlsx as a raw zip:
//   1. Read the bundled template.xlsx
//   2. Decompress xl/worksheets/sheet1.xml
//   3. Rebuild only the data rows using inline strings (t="inlineStr"),
//      keeping all s= style attributes from the template's known style pattern
//   4. Leave styles.xml, sharedStrings.xml, and every other file untouched
//   5. Repack and write
//
// SheetJS is ONLY used for importing (reading xlsx files from the user).

import { idbSet, idbGet, idbDelete } from "./db.js";

const HANDLE_KEY   = "linkedExcelHandle";
const FILENAME_KEY = "linkedExcelName";

// ── SheetJS guard (import only) ───────────────────────────────────────────────
function requireXLSX() {
  if (typeof window.XLSX === "undefined") {
    throw new Error(
      "SheetJS not loaded.\nDownload xlsx.full.min.js into the lib/ folder.\n" +
      "URL: https://cdn.sheetjs.com/xlsx-latest/package/dist/xlsx.full.min.js"
    );
  }
  return window.XLSX;
}

function genId(i) {
  return `ent-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`;
}

// ── IMPORT helpers (SheetJS-based) ────────────────────────────────────────────
function findHeaderRi(ws, XLSX) {
  const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
  const SIGS  = ["entity name", "gstin", "user id", "group name", "password"];
  for (let ri = 0; ri <= Math.min(range.e.r, 9); ri++) {
    const cells = [];
    for (let ci = 0; ci <= 6; ci++) {
      cells.push(String(ws[XLSX.utils.encode_cell({ r: ri, c: ci })]?.v || "").toLowerCase().trim());
    }
    if (SIGS.filter(s => cells.some(c => c.includes(s))).length >= 3) return ri;
  }
  return 1;
}

function buildColMap(ws, XLSX, headerRi) {
  const map = { group: 1, entity: 2, gstin: 3, user: 4, pass: 5 };
  for (let ci = 0; ci <= 6; ci++) {
    const v = String(ws[XLSX.utils.encode_cell({ r: headerRi, c: ci })]?.v || "").toLowerCase().trim();
    if (v.includes("group"))  map.group  = ci;
    if (v.includes("entity")) map.entity = ci;
    if (v.includes("gstin"))  map.gstin  = ci;
    if (v.includes("user"))   map.user   = ci;
    if (v.includes("pass"))   map.pass   = ci;
  }
  return map;
}

function findSummaryRi(ws, XLSX) {
  const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
  for (let ri = range.e.r; ri >= 0; ri--) {
    const cell = ws[XLSX.utils.encode_cell({ r: ri, c: 0 })];
    const raw  = String(cell?.f || cell?.v || "").toLowerCase();
    if (raw.includes("total") || raw.includes("countif")) return ri;
  }
  return -1;
}

export function parseRows(arrayBuffer) {
  const XLSX = requireXLSX();
  const wb   = XLSX.read(arrayBuffer, { type: "array" });
  const ws   = wb.Sheets[wb.SheetNames[0]];
  const headerRi  = findHeaderRi(ws, XLSX);
  const summaryRi = findSummaryRi(ws, XLSX);
  const colMap    = buildColMap(ws, XLSX, headerRi);
  const range     = XLSX.utils.decode_range(ws["!ref"] || "A1");
  const dataEnd   = summaryRi >= 0 ? summaryRi : range.e.r + 1;
  const records   = [];
  for (let ri = headerRi + 1; ri < dataEnd; ri++) {
    const get = ci => {
      if (ci < 0) return "";
      return String(ws[XLSX.utils.encode_cell({ r: ri, c: ci })]?.v || "").trim();
    };
    const entityName = get(colMap.entity);
    const gstin      = get(colMap.gstin).toUpperCase();
    if (!entityName || !gstin) continue;
    records.push({
      id:        genId(ri),
      groupName: get(colMap.group),
      entityName,
      gstin,
      username:  get(colMap.user),
      password:  get(colMap.pass),
    });
  }
  return records;
}

// ── ZIP utilities (no external library) ───────────────────────────────────────
// Uses DecompressionStream / CompressionStream (Chrome 80+).

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 8; j > 0; j--) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c;
  }
  return t;
})();

function crc32(data) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function r16(b, o) { return b[o] | (b[o+1] << 8); }
function r32(b, o) { return (b[o] | (b[o+1]<<8) | (b[o+2]<<16) | (b[o+3]<<24)) >>> 0; }
function w16(b, o, v) { b[o] = v & 0xFF; b[o+1] = (v >> 8) & 0xFF; }
function w32(b, o, v) { b[o]=v&0xFF; b[o+1]=(v>>8)&0xFF; b[o+2]=(v>>16)&0xFF; b[o+3]=(v>>24)&0xFF; }

async function streamTransform(input, stream) {
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  writer.write(input);
  writer.close();
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const total = chunks.reduce((a, c) => a + c.length, 0);
  const out   = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

const inflate = data => streamTransform(data, new DecompressionStream("deflate-raw"));
const deflate = data => streamTransform(data, new CompressionStream("deflate-raw"));

async function parseZip(buf) {
  // Find end of central directory
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf[i]===0x50 && buf[i+1]===0x4B && buf[i+2]===0x05 && buf[i+3]===0x06) { eocd=i; break; }
  }
  if (eocd < 0) throw new Error("Not a valid zip");
  const cdCount  = r16(buf, eocd + 8);
  const cdOffset = r32(buf, eocd + 16);
  const entries  = [];
  let pos = cdOffset;
  for (let i = 0; i < cdCount; i++) {
    if (r32(buf, pos) !== 0x02014B50) throw new Error("Bad CD signature");
    const method     = r16(buf, pos + 10);
    const crc        = r32(buf, pos + 16);
    const cSize      = r32(buf, pos + 20);
    const uSize      = r32(buf, pos + 24);
    const nLen       = r16(buf, pos + 28);
    const xLen       = r16(buf, pos + 30);
    const cmLen      = r16(buf, pos + 32);
    const lOff       = r32(buf, pos + 42);
    const name       = new TextDecoder().decode(buf.slice(pos+46, pos+46+nLen));
    pos += 46 + nLen + xLen + cmLen;
    // Read local file data
    const lnLen = r16(buf, lOff + 26);
    const lxLen = r16(buf, lOff + 28);
    const dStart = lOff + 30 + lnLen + lxLen;
    const compData = buf.slice(dStart, dStart + cSize);
    entries.push({ name, method, crc, cSize, uSize, compData });
  }
  return entries;
}

async function buildZip(entries, patches) {
  const enc   = new TextEncoder();
  const built = [];
  let offset  = 0;
  const parts = [];

  for (const entry of entries) {
    if (entry.name.endsWith("/")) {
      built.push({ entry, compData: new Uint8Array(0), crc: 0, method: 0, uSize: 0, offset });
      const nameB = enc.encode(entry.name);
      const lh    = new Uint8Array(30 + nameB.length);
      // Fix: write ALL required local header fields for directory entries
      w32(lh, 0, 0x04034B50); // local file header signature
      w16(lh, 4, 20);          // version needed
      w16(lh, 6, 0);           // general purpose bit flag
      w16(lh, 8, 0);           // compression method (stored)
      w16(lh, 10, 0);          // last mod file time
      w16(lh, 12, 0);          // last mod file date
      w32(lh, 14, 0);          // crc-32
      w32(lh, 18, 0);          // compressed size
      w32(lh, 22, 0);          // uncompressed size
      w16(lh, 26, nameB.length); // file name length
      w16(lh, 28, 0);          // extra field length
      lh.set(nameB, 30);
      parts.push(lh);
      offset += lh.length;
      continue;
    }

    let compData, crc, method, uSize;
    if (patches[entry.name] !== undefined) {
      const raw  = enc.encode(patches[entry.name]);
      const comp = await deflate(raw);
      crc        = crc32(raw);
      uSize      = raw.length;
      // Use deflate if smaller, else store
      if (comp.length < raw.length) { compData = comp; method = 8; }
      else { compData = raw; method = 0; }
    } else {
      compData = entry.compData;
      crc      = entry.crc;
      method   = entry.method;
      uSize    = entry.uSize;
    }

    built.push({ entry, compData, crc, method, uSize, offset });
    const nameB = enc.encode(entry.name);
    const lh    = new Uint8Array(30 + nameB.length);
    w32(lh, 0, 0x04034B50); w16(lh, 4, 20); w16(lh, 6, 0);
    w16(lh, 8, method);     w16(lh, 10, 0); w16(lh, 12, 0);
    w32(lh, 14, crc);       w32(lh, 18, compData.length); w32(lh, 22, uSize);
    w16(lh, 26, nameB.length); w16(lh, 28, 0);
    lh.set(nameB, 30);
    parts.push(lh);
    parts.push(compData);
    offset += lh.length + compData.length;
  }

  // Central directory
  const cdStart = offset;
  for (const b of built) {
    const nameB = enc.encode(b.entry.name);
    const cd    = new Uint8Array(46 + nameB.length);
    w32(cd, 0, 0x02014B50); w16(cd, 4, 20); w16(cd, 6, 20); w16(cd, 8, 0);
    w16(cd, 10, b.method);  w16(cd, 12, 0); w16(cd, 14, 0);
    w32(cd, 16, b.crc);     w32(cd, 20, b.compData.length); w32(cd, 24, b.uSize);
    w16(cd, 28, nameB.length); w16(cd, 30, 0); w16(cd, 32, 0);
    w16(cd, 34, 0); w16(cd, 36, 0); w32(cd, 38, 0); w32(cd, 42, b.offset);
    cd.set(nameB, 46);
    parts.push(cd);
    offset += cd.length;
  }

  // End of central directory
  const eocd = new Uint8Array(22);
  w32(eocd, 0, 0x06054B50); w16(eocd, 4, 0); w16(eocd, 6, 0);
  w16(eocd, 8, built.length); w16(eocd, 10, built.length);
  w32(eocd, 12, offset - cdStart); w32(eocd, 16, cdStart); w16(eocd, 20, 0);
  parts.push(eocd);

  const total = parts.reduce((a, p) => a + p.length, 0);
  const out   = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out.buffer;
}

// ── Sheet XML patcher ─────────────────────────────────────────────────────────
// Keeps rows 1 (title) and 2 (headers) verbatim from the template.
// Regenerates data rows (3+) using inline strings (t="inlineStr") so that
// sharedStrings.xml is never touched.
//
// Style indices from bundled template.xlsx (openpyxl-generated):
//   Odd data rows  (3, 5, 7 …): colA s="3", colsBF s="4"  → white fill + border
//   Even data rows (4, 6, 8 …): colA s="5", colsBF s="6"  → light-blue fill + border
//
// Row format: <row r="N" ht="19.5" customHeight="1"> (no x14ac:dyDescent)
// Col A:      <c r="AN" s="S"><f>IF(CN&lt;&gt;"",ROW()-2,"")</f><v></v></c>

function patchSheetXml(sheetXml, records) {
  const xmlEsc = s => String(s || "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");

  // ── Detect style indices dynamically from the template's own rows 3 & 4 ───
  // This makes the function work with ANY template version, regardless of
  // how many entries the styles table has internally.
  const m3a  = sheetXml.match(/<c r="A3"\s[^>]*s="(\d+)"/);
  const m3bf = sheetXml.match(/<c r="B3"\s[^>]*s="(\d+)"/);
  const m4a  = sheetXml.match(/<c r="A4"\s[^>]*s="(\d+)"/);
  const m4bf = sheetXml.match(/<c r="B4"\s[^>]*s="(\d+)"/);
  // Fallback to known indices if the template doesn't have B3/B4 cells
  const sA_odd  = m3a  ? m3a[1]  : "3";
  const sBF_odd = m3bf ? m3bf[1] : (m3a ? m3a[1] : "4");
  const sA_even = m4a  ? m4a[1]  : "5";
  const sBF_even = m4bf ? m4bf[1] : (m4a ? m4a[1] : "6");

  const cell = (ref, s, v) => v
    ? `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`
    : `<c r="${ref}" s="${s}"/>`;

  const dataRow = (rowNum, rec) => {
    const offset = rowNum - 3;
    const sA  = offset % 2 === 0 ? sA_odd   : sA_even;
    const sBF = offset % 2 === 0 ? sBF_odd  : sBF_even;
    const R   = rowNum;
    const fCell = `<c r="A${R}" s="${sA}"><f>IF(C${R}&lt;&gt;"",ROW()-2,"")</f><v></v></c>`;
    if (!rec) {
      return `<row r="${R}" ht="19.5" customHeight="1">${fCell}` +
             `${cell(`B${R}`,sBF,"")}${cell(`C${R}`,sBF,"")}${cell(`D${R}`,sBF,"")}${cell(`E${R}`,sBF,"")}${cell(`F${R}`,sBF,"")}</row>`;
    }
    return `<row r="${R}" ht="19.5" customHeight="1">${fCell}` +
           `${cell(`B${R}`,sBF,rec.groupName)}${cell(`C${R}`,sBF,rec.entityName)}` +
           `${cell(`D${R}`,sBF,rec.gstin)}${cell(`E${R}`,sBF,rec.username)}${cell(`F${R}`,sBF,rec.password)}</row>`;
  };

  // Extract rows 1 and 2 verbatim (title + headers, with their styles)
  const row1 = (sheetXml.match(/<row r="1"[^>]*>[\s\S]*?<\/row>/) || [""])[0];
  const row2 = (sheetXml.match(/<row r="2"[^>]*>[\s\S]*?<\/row>/) || [""])[0];

  // Build all data rows — at least 32 (matching template default)
  const MIN_ROWS  = 32;
  const totalRows = Math.max(records.length, MIN_ROWS);
  const dataRows  = [];
  for (let i = 0; i < totalRows; i++) dataRows.push(dataRow(3 + i, records[i]));

  // Fix: split sheetXml ONCE to avoid double-regex bug
  const lastRow     = 2 + totalRows;
  const sdMatch     = sheetXml.match(/^([\s\S]*?)<sheetData>[\s\S]*?<\/sheetData>([\s\S]*)$/);
  if (!sdMatch) throw new Error("sheet1.xml: could not locate <sheetData>");
  // Fix: update <dimension> ref reliably on the captured before-section
  const beforeSD = sdMatch[1].replace(/ref="A1:F\d+"/, `ref="A1:F${lastRow}"`);
  const afterSD  = sdMatch[2];

  return beforeSD +
    `<sheetData>${row1}${row2}${dataRows.join("")}</sheetData>` +
    afterSD;
}

// ── applyRecordsToBuffer (core) ───────────────────────────────────────────────
// Reads the template, patches only sheet1.xml, leaves styles.xml untouched.
async function applyRecordsToBuffer(templateArrayBuffer, records) {
  const buf     = new Uint8Array(templateArrayBuffer);
  const entries = await parseZip(buf);

  // Get and decompress sheet1.xml
  const sheetEntry = entries.find(e => e.name === "xl/worksheets/sheet1.xml");
  if (!sheetEntry) throw new Error("template.xlsx: sheet1.xml not found");
  const sheetBytes = sheetEntry.method === 8
    ? await inflate(sheetEntry.compData)
    : sheetEntry.compData;
  const sheetXml = new TextDecoder().decode(sheetBytes);

  // Patch sheet XML — all new data rows use inlineStr (t="inlineStr")
  const patchedXml = patchSheetXml(sheetXml, records);

  // Fix: also patch sharedStrings.xml to be empty so it doesn't conflict
  // with inlineStr cells. Rows 1 & 2 kept verbatim use shared string refs
  // which remain valid as long as sharedStrings.xml still exists.
  // We do NOT remove sharedStrings.xml (that would require updating [Content_Types].xml
  // and xl/_rels/workbook.xml.rels) — instead we leave it untouched since rows 1 & 2
  // are preserved verbatim from the template and still reference valid shared string indices.
  const patches = { "xl/worksheets/sheet1.xml": patchedXml };

  return buildZip(entries, patches);
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function importFromFile(file) {
  return parseRows(await file.arrayBuffer());
}

// Export: fetch bundled template → patch data → download
export async function exportToDownload(records) {
  const url      = chrome.runtime.getURL("template.xlsx");
  const response = await fetch(url);
  if (!response.ok) throw new Error("Could not load template.xlsx");
  const buf  = await applyRecordsToBuffer(await response.arrayBuffer(), records);
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a    = Object.assign(document.createElement("a"), {
    href:     URL.createObjectURL(blob),
    download: `GST_Credentials_${new Date().toISOString().slice(0, 10)}.xlsx`,
  });
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ── Official template validation ─────────────────────────────────────────────
// Requires: exact sheet name, title row, ALL 6 headers matched, file size < 5MB.
const MAX_TEMPLATE_SIZE = 5 * 1024 * 1024; // 5MB

function isOfficialTemplate(arrayBuffer) {
  try {
    if (arrayBuffer.byteLength > MAX_TEMPLATE_SIZE) return false;
    const XLSX = requireXLSX();
    const wb   = XLSX.read(arrayBuffer, { type: "array" });
    const ws   = wb.Sheets[wb.SheetNames[0]];
    if (!ws) return false;
    if (wb.SheetNames[0] !== "GST Credentials") return false;
    const title = String(ws[XLSX.utils.encode_cell({r:0,c:0})]?.v || "").toLowerCase();
    if (!title.includes("gst login helper")) return false;
    const headerRi = findHeaderRi(ws, XLSX);
    const required = ["sr", "group", "entity", "gstin", "user", "pass"];
    let matched = 0;
    for (let ci = 0; ci <= 5; ci++) {
      const v = String(ws[XLSX.utils.encode_cell({r:headerRi,c:ci})]?.v || "").toLowerCase();
      if (required.some(r => v.includes(r))) matched++;
    }
    return matched >= 6;
  } catch { return false; }
}

export async function linkFile() {
  if (!("showOpenFilePicker" in window)) throw new Error("File System Access API not supported.");
  const [handle] = await window.showOpenFilePicker({
    types: [{ description: "Excel Files", accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] } }],
    multiple: false,
  });

  // Validate: only official extension template allowed
  const file = await handle.getFile();
  const buf  = await file.arrayBuffer();
  if (!isOfficialTemplate(buf)) {
    throw new Error(
      "This file is not the official GST Login Helper template.\n\n" +
      "Only the bundled template.xlsx can be linked. " +
      "Please use the template provided with the extension."
    );
  }

  await idbSet(HANDLE_KEY, handle);
  await idbSet(FILENAME_KEY, handle.name);
  return { records: await importFromFile(file), name: handle.name };
}

export async function getLinkedFileName() { return idbGet(FILENAME_KEY); }

async function getReadHandle() {
  const handle = await idbGet(HANDLE_KEY);
  if (!handle) throw new Error("No linked file.");
  let perm = await handle.queryPermission({ mode: "read" });
  if (perm !== "granted") perm = await handle.requestPermission({ mode: "read" });
  if (perm !== "granted") throw new Error("File read permission denied.");
  return handle;
}

async function getWriteHandle() {
  const handle = await idbGet(HANDLE_KEY);
  if (!handle) throw new Error("No linked file.");
  let perm = await handle.queryPermission({ mode: "readwrite" });
  if (perm !== "granted") perm = await handle.requestPermission({ mode: "readwrite" });
  if (perm !== "granted") throw new Error("File access permission denied.");
  return handle;
}

export async function refreshFromLinked() {
  const handle = await getReadHandle();
  return importFromFile(await handle.getFile());
}

// Save Changes: read actual linked file first, merge by GSTIN, write back.
// Never overwrites rows that exist in Excel but not in extension.
export async function syncToLinked(extensionRecords) {
  const handle = await getWriteHandle();
  const file   = await handle.getFile();

  // Step 1: Parse current Excel rows into a GSTIN-keyed map (preserves order)
  let excelRecords = [];
  try { excelRecords = await importFromFile(file); } catch { excelRecords = []; }
  const excelMap = new Map(excelRecords.map(r => [r.gstin, r]));

  // Step 2: Merge extension records into Excel map by GSTIN
  for (const extRec of extensionRecords) {
    if (!extRec.gstin) continue;
    if (excelMap.has(extRec.gstin)) {
      // Update only changed fields — keep Excel row identity
      const existing = excelMap.get(extRec.gstin);
      excelMap.set(extRec.gstin, {
        ...existing,
        groupName:  extRec.groupName  ?? existing.groupName,
        entityName: extRec.entityName ?? existing.entityName,
        username:   extRec.username   ?? existing.username,
        password:   extRec.password   ?? existing.password,
      });
    } else {
      // GSTIN not in Excel yet — append as new row at bottom
      excelMap.set(extRec.gstin, extRec);
    }
  }

  // Step 3: Write merged list back using template as style base
  const mergedRecords = [...excelMap.values()];
  const url      = chrome.runtime.getURL("template.xlsx");
  const response = await fetch(url);
  if (!response.ok) throw new Error("Could not load template.xlsx");
  const buf      = await applyRecordsToBuffer(await response.arrayBuffer(), mergedRecords);
  const writable = await handle.createWritable();
  await writable.write(buf);
  await writable.close();
}

export async function unlinkFile() {
  await idbDelete(HANDLE_KEY);
  await idbDelete(FILENAME_KEY);
}
