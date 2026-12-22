// Quotation PDF (A4), generated on the server with pdfmake so it downloads as
// a real file with selectable text. Uses the logo from Settings when set.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT, UPLOAD_DIR } from './db.js';

const require = createRequire(import.meta.url);
const pdfmake = require('pdfmake');
const FONT_DIR = path.join(path.dirname(require.resolve('pdfmake/package.json')), 'fonts', 'Roboto');
pdfmake.setFonts({
  Roboto: {
    normal: path.join(FONT_DIR, 'Roboto-Regular.ttf'),
    bold: path.join(FONT_DIR, 'Roboto-Medium.ttf'),
    italics: path.join(FONT_DIR, 'Roboto-Italic.ttf'),
    bolditalics: path.join(FONT_DIR, 'Roboto-MediumItalic.ttf'),
  },
});
// The document only uses images we pass in as data, never files or URLs.
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((p) => p.startsWith(FONT_DIR));

const INK = '#1f1c18';
const MUTED = '#78716c';
const LINE = '#d6d3d1';
const GOLD = '#a8844f';

const isPngOrJpeg = (b) => b && b.length > 8 && ((b[0] === 0x89 && b[1] === 0x50) || (b[0] === 0xff && b[1] === 0xd8));

// Returns the logo as PNG/JPEG bytes, or null. Cloudinary logos are fetched as
// PNG; local files must already be PNG or JPEG.
export async function loadLogo(url) {
  if (!url) return null;
  try {
    let buf;
    if (/^https?:\/\//.test(url)) {
      const u = url.replace(/(res\.cloudinary\.com\/[^/]+\/image\/upload\/)/, '$1f_png,c_limit,w_600/');
      const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) return null;
      buf = Buffer.from(await r.arrayBuffer());
    } else if (url.startsWith('/uploads/')) {
      const f = path.resolve(UPLOAD_DIR, url.slice('/uploads/'.length));
      if (!f.startsWith(UPLOAD_DIR + path.sep)) return null;
      buf = await fs.promises.readFile(f);
    } else {
      const rel = url.replace(/^\/+/, '');
      const f = [path.join(ROOT, 'dist', rel), path.join(ROOT, 'public', rel)].find((x) => fs.existsSync(x));
      if (!f) return null;
      buf = await fs.promises.readFile(f);
    }
    return isPngOrJpeg(buf) ? buf : null;
  } catch {
    return null;
  }
}

const shortDate = (v) => (v ? new Date(v + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const label = (t) => ({ text: t.toUpperCase(), fontSize: 7.5, characterSpacing: 1.5, color: MUTED, margin: [0, 0, 0, 4] });

export async function quotePdf(q, totals, s, logo) {
  const money = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: s.currency || 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n || 0);
  const name = s.legalName || s.siteName || '';
  const contact = [s.businessAddress, [s.phone, s.email].filter(Boolean).join('  ·  '), s.gstin ? `GSTIN: ${s.gstin}` : ''].filter(Boolean).join('\n');

  const brand = logo
    ? { stack: [{ image: `data:image/${logo[0] === 0x89 ? 'png' : 'jpeg'};base64,${logo.toString('base64')}`, fit: [170, 60] }, { text: contact, fontSize: 8.5, color: MUTED, lineHeight: 1.35, margin: [0, 8, 0, 0] }] }
    : { stack: [{ text: name.toUpperCase(), fontSize: 17, characterSpacing: 4, color: INK }, { text: contact, fontSize: 8.5, color: MUTED, lineHeight: 1.35, margin: [0, 8, 0, 0] }] };

  const row = (l, v, opts = {}) => [{ text: l, color: opts.bold ? INK : MUTED, bold: opts.bold, fontSize: opts.bold ? 11 : 9.5 }, { text: v, alignment: 'right', bold: opts.bold, fontSize: opts.bold ? 11 : 9.5 }];
  const totalRows = [row('Subtotal', money(totals.subtotal))];
  if (totals.discount > 0) totalRows.push(row('Discount', `− ${money(totals.discount)}`));
  if (q.taxRate > 0) totalRows.push(row(`GST ${q.taxRate}%`, money(totals.tax)));
  totalRows.push(row('Total', money(totals.total), { bold: true }));

  const block = (title, body) => (body ? [{ ...label(title), margin: [0, 18, 0, 4] }, { text: body, fontSize: 9.5, lineHeight: 1.35, color: '#44403c' }] : []);

  const doc = {
    pageSize: 'A4',
    pageMargins: [46, 46, 46, 56],
    info: { title: `Quotation ${q.number}`, author: name, subject: q.title },
    defaultStyle: { font: 'Roboto', fontSize: 10, color: INK },
    footer: (page, pages) => ({
      columns: [{ text: name, color: MUTED }, { text: pages > 1 ? `${q.number}  ·  page ${page} of ${pages}` : q.number, alignment: 'right', color: MUTED }],
      fontSize: 7.5,
      margin: [46, 20, 46, 0],
    }),
    content: [
      {
        columns: [
          { width: '*', ...brand },
          {
            width: 'auto',
            alignment: 'right',
            stack: [
              { text: 'QUOTATION', fontSize: 8, characterSpacing: 3, color: MUTED },
              { text: q.number, fontSize: 15, bold: true, margin: [0, 3, 0, 4] },
              { text: `Issued ${shortDate(q.issueDate)}`, fontSize: 8.5, color: MUTED },
              q.validUntil ? { text: `Valid until ${shortDate(q.validUntil)}`, fontSize: 8.5, color: MUTED } : '',
            ],
          },
        ],
      },
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 503, y2: 0, lineWidth: 0.6, lineColor: LINE }], margin: [0, 16, 0, 16] },
      {
        columns: [
          { stack: [label('Prepared for'), { text: q.client.name || '', bold: true }, { text: [q.client.address, q.client.phone, q.client.email].filter(Boolean).join('\n'), fontSize: 9.5, color: '#57534e', lineHeight: 1.3 }] },
          { stack: [label('Event'), { text: q.title || '', bold: true }, q.eventDate ? { text: shortDate(q.eventDate), fontSize: 9.5, color: '#57534e' } : ''] },
        ],
        columnGap: 24,
        margin: [0, 0, 0, 20],
      },
      {
        table: {
          headerRows: 1,
          widths: ['*', 34, 80, 86],
          body: [
            ['Description', 'Qty', 'Rate', 'Amount'].map((t, i) => ({ text: t.toUpperCase(), fontSize: 7.5, characterSpacing: 1, color: MUTED, bold: true, alignment: i ? 'right' : 'left' })),
            ...q.items.map((i) => [
              { text: i.description || '' },
              { text: String(i.qty), alignment: 'right' },
              { text: money(i.rate), alignment: 'right' },
              { text: money(i.qty * i.rate), alignment: 'right' },
            ]),
          ],
        },
        layout: {
          hLineWidth: (i, node) => (i === 0 || i === 1 || i === node.table.body.length ? 0.8 : 0.4),
          hLineColor: (i) => (i <= 1 ? '#a8a29e' : '#e7e5e4'),
          vLineWidth: () => 0,
          paddingTop: () => 7,
          paddingBottom: () => 7,
          paddingLeft: (i) => (i === 0 ? 0 : 6),
          paddingRight: (i, node) => (i === node.table.widths.length - 1 ? 0 : 6),
        },
      },
      {
        columns: [
          { width: '*', text: '' },
          {
            width: 220,
            table: { widths: ['*', 'auto'], body: totalRows },
            layout: {
              hLineWidth: (i, node) => (i === node.table.body.length - 1 ? 1.4 : 0),
              hLineColor: () => INK,
              vLineWidth: () => 0,
              paddingTop: (i, node) => (i === node.table.body.length - 1 ? 7 : 3),
              paddingBottom: () => 3,
              paddingLeft: () => 0,
              paddingRight: () => 0,
            },
          },
        ],
        margin: [0, 12, 0, 0],
        unbreakable: true,
      },
      ...block('Notes', q.notes),
      ...block('Terms', q.terms),
      ...block('Payment details', s.bankDetails),
      { text: 'Thank you for considering us for your celebration.', italics: true, alignment: 'center', color: GOLD, fontSize: 11, margin: [0, 34, 0, 0] },
    ],
  };
  return pdfmake.createPdf(doc).getBuffer();
}
