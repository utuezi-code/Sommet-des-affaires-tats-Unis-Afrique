'use strict';
const path = require('path');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
// pdfkit est volontairement figé en 0.17.x : à partir de 0.18 il dépend de fontkit 3,
// un module ES que l'environnement Node de Vercel refuse de charger (ERR_REQUIRE_ESM).
// En 0.17, les polices standard sont lues dans node_modules/pdfkit/js/data
// (incluses dans la fonction Vercel via « includeFiles » dans vercel.json).

const TZ = 'Indian/Mauritius';
const ARMS = path.join(__dirname, '..', 'assets', 'armoiries.png');
const ORANGE = 'F77F00';
const NAVY = '15171D';

const COLUMNS = [
  { key: 'ref', label: 'Réf.', width: 11, pdf: 46 },
  { key: 'date', label: 'Date', width: 18, pdf: 70 },
  { key: 'nom', label: 'Nom', width: 20, pdf: 78 },
  { key: 'prenoms', label: 'Prénoms', width: 24, pdf: 88 },
  { key: 'pays', label: "Pays d'origine", width: 20, pdf: 78 },
  { key: 'secteur', label: "Secteur d'activité", width: 30, pdf: 110 },
  { key: 'fonction', label: 'Fonction', width: 26, pdf: 92 },
  { key: 'email', label: 'E-mail', width: 32, pdf: 130 },
  { key: 'tel', label: 'Téléphone', width: 18, pdf: 90 },
];

function fmtDate(iso) {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));
}

function rows(items) {
  return items.map((i) => ({ ...i, date: fmtDate(i.createdAt) }));
}

function tally(items, key) {
  const m = new Map();
  for (const i of items) m.set(i[key], (m.get(i[key]) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function stamp() {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, dateStyle: 'long', timeStyle: 'short' }).format(new Date());
}

/* ---------------------------------------------------------------- EXCEL */
async function toExcel(items) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Stand Côte d'Ivoire — Sommet des affaires États-Unis/Afrique";
  wb.created = new Date();

  const ws = wb.addWorksheet('Inscriptions', {
    views: [{ state: 'frozen', ySplit: 3 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });

  ws.mergeCells(1, 1, 1, COLUMNS.length);
  const title = ws.getCell(1, 1);
  title.value = "Stand Côte d'Ivoire — Sommet des affaires États-Unis / Afrique · Île Maurice, 06–09 déc. 2026";
  title.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + NAVY } };
  title.alignment = { vertical: 'middle', horizontal: 'left', indent: 8 };
  ws.getRow(1).height = 46;
  const armsId = wb.addImage({ filename: ARMS, extension: 'png' });
  ws.addImage(armsId, { tl: { col: 0.15, row: 0.08 }, ext: { width: 60, height: 53 }, editAs: 'oneCell' });

  ws.mergeCells(2, 1, 2, COLUMNS.length);
  const sub = ws.getCell(2, 1);
  sub.value = `Liste des visiteurs enregistrés — ${items.length} inscription(s) — export du ${stamp()}`;
  sub.font = { italic: true, size: 10, color: { argb: 'FF555555' } };
  sub.alignment = { indent: 1 };

  ws.columns = COLUMNS.map((c) => ({ key: c.key, width: c.width }));
  const header = ws.getRow(3);
  COLUMNS.forEach((c, idx) => { header.getCell(idx + 1).value = c.label; });
  header.height = 22;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2A2D35' } };
    cell.alignment = { vertical: 'middle' };
    cell.border = { bottom: { style: 'medium', color: { argb: 'FF' + ORANGE } } };
  });

  rows(items).forEach((r, idx) => {
    const row = ws.addRow(COLUMNS.map((c) => r[c.key]));
    if (idx % 2 === 1) {
      row.eachCell((cell) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F5F7' } }; });
    }
    const mail = row.getCell(COLUMNS.findIndex((c) => c.key === 'email') + 1);
    mail.value = { text: r.email, hyperlink: 'mailto:' + r.email };
    mail.font = { color: { argb: 'FF333333' }, underline: true };
  });
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: COLUMNS.length } };

  // Feuille statistiques
  const st = wb.addWorksheet('Statistiques');
  st.columns = [{ width: 38 }, { width: 12 }, { width: 4 }, { width: 38 }, { width: 12 }];
  st.addRow(['Total inscriptions', items.length]).font = { bold: true, size: 13 };
  st.addRow([]);
  const h = st.addRow(["Pays d'origine", 'Visiteurs', '', "Secteur d'activité", 'Visiteurs']);
  h.eachCell((c) => {
    if (!c.value) return;
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2A2D35' } };
  });
  const pays = tally(items, 'pays');
  const sect = tally(items, 'secteur');
  for (let i = 0; i < Math.max(pays.length, sect.length); i++) {
    st.addRow([pays[i]?.[0] ?? '', pays[i]?.[1] ?? '', '', sect[i]?.[0] ?? '', sect[i]?.[1] ?? '']);
  }

  return wb.xlsx.writeBuffer();
}

/* ------------------------------------------------------------------ PDF */
function toPdf(items, res) {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 28, bufferPages: true,
    info: { Title: "Inscriptions — Stand Côte d'Ivoire", Author: "Stand Côte d'Ivoire" } });
  doc.pipe(res);

  const W = doc.page.width;
  const M = 28;
  const tableW = COLUMNS.reduce((s, c) => s + c.pdf, 0);
  const scale = (W - 2 * M) / tableW;
  const cols = COLUMNS.map((c) => ({ ...c, w: c.pdf * scale }));
  const data = rows(items);

  const drawBanner = () => {
    doc.save();
    doc.rect(0, 0, W, 64).fill('#' + NAVY);
    doc.rect(0, 64, W, 3).fill('#' + ORANGE);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(16)
      .text("STAND CÔTE D'IVOIRE — Registre des visiteurs", M + 64, 16, { lineBreak: false });
    doc.font('Helvetica').fontSize(9.5).fillColor('#A9ADB8')
      .text('Sommet des affaires États-Unis / Afrique · Île Maurice · 06–09 décembre 2026', M + 64, 39, { lineBreak: false });
    doc.image(ARMS, M, 7, { height: 50 });
    doc.font('Helvetica-Bold').fontSize(22).fillColor('#' + ORANGE)
      .text(String(items.length), W - M - 160, 12, { width: 160, align: 'right' });
    doc.font('Helvetica').fontSize(8.5).fillColor('#A9ADB8')
      .text('inscription(s)', W - M - 160, 39, { width: 160, align: 'right' });
    doc.restore();
  };

  const drawHeader = (y) => {
    doc.rect(M, y, W - 2 * M, 20).fill('#2A2D35');
    let x = M;
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#FFFFFF');
    for (const c of cols) {
      doc.text(c.label.toUpperCase(), x + 4, y + 6, { width: c.w - 8, lineBreak: false, ellipsis: true });
      x += c.w;
    }
    return y + 20;
  };

  drawBanner();
  let y = drawHeader(84);
  const bottom = doc.page.height - 36;
  doc.font('Helvetica').fontSize(8);

  if (!data.length) {
    doc.fillColor('#666').fontSize(11).text('Aucune inscription pour le moment.', M, y + 20);
  }

  data.forEach((r, idx) => {
    doc.font('Helvetica').fontSize(8);
    const h = Math.max(...cols.map((c) => doc.heightOfString(String(r[c.key] ?? ''), { width: c.w - 8 }))) + 10;
    if (y + h > bottom) {
      doc.addPage();
      drawBanner();
      y = drawHeader(84);
      doc.font('Helvetica').fontSize(8);
    }
    if (idx % 2 === 1) doc.rect(M, y, W - 2 * M, h).fill('#F4F5F7');
    let x = M;
    for (const c of cols) {
      doc.fillColor(c.key === 'ref' ? '#' + ORANGE : '#1E2436')
        .font(c.key === 'nom' || c.key === 'ref' ? 'Helvetica-Bold' : 'Helvetica')
        .text(String(r[c.key] ?? ''), x + 4, y + 5, { width: c.w - 8 });
      x += c.w;
    }
    y += h;
    doc.moveTo(M, y).lineTo(W - M, y).lineWidth(0.4).strokeColor('#E3E6EE').stroke();
  });

  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(7.5).fillColor('#8A90A2');
    doc.text(`Exporté le ${stamp()}`, M, doc.page.height - 24, { lineBreak: false });
    doc.text(`Page ${i + 1} / ${range.count}`, W - M - 100, doc.page.height - 24, { width: 100, align: 'right', lineBreak: false });
  }
  doc.end();
}

// Anti « injection de formule » : une cellule commençant par = + - @ (hors numéro de téléphone)
// serait exécutée par Excel à l'ouverture du CSV. On la préfixe d'une apostrophe.
const PHONE_LIKE = /^[+-]?[\d\s().-]+$/;
function neutralize(v) {
  const s = String(v ?? '');
  if (/^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !PHONE_LIKE.test(s))) return "'" + s;
  return s;
}

function toCsv(items) {
  const esc = (v) => '"' + neutralize(v).replace(/"/g, '""') + '"';
  const lines = [COLUMNS.map((c) => esc(c.label)).join(';')];
  for (const r of rows(items)) lines.push(COLUMNS.map((c) => esc(r[c.key])).join(';'));
  return '﻿' + lines.join('\r\n');
}

module.exports = { toExcel, toPdf, toCsv, neutralize };
