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

const moneyFor = (s) => (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: s.currency || 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(n || 0);

const tableLayout = {
  hLineWidth: (i, node) => (i === 0 || i === 1 || i === node.table.body.length ? 0.8 : 0.4),
  hLineColor: (i) => (i <= 1 ? '#a8a29e' : '#e7e5e4'),
  vLineWidth: () => 0,
  paddingTop: () => 7,
  paddingBottom: () => 7,
  paddingLeft: (i) => (i === 0 ? 0 : 6),
  paddingRight: (i, node) => (i === node.table.widths.length - 1 ? 0 : 6),
};
const head = (cols) => cols.map((t, i) => ({ text: t.toUpperCase(), fontSize: 7.5, characterSpacing: 1, color: MUTED, bold: true, alignment: i ? 'right' : 'left' }));

// Shared A4 layout: letterhead, document number, two party columns, an items
// table, totals, extra content and text blocks.
function buildDoc(s, logo, { kind, number, meta = [], parties = [], items, itemsTable, totalRows = [], extra = [], blocks = [], thanks, title }) {
  const money = moneyFor(s);
  const name = s.legalName || s.siteName || '';
  const contact = [s.businessAddress, [s.phone, s.email].filter(Boolean).join('  ·  '), s.gstin ? `GSTIN: ${s.gstin}` : ''].filter(Boolean).join('\n');
  const brand = logo
    ? { stack: [{ image: `data:image/${logo[0] === 0x89 ? 'png' : 'jpeg'};base64,${logo.toString('base64')}`, fit: [170, 60] }, { text: contact, fontSize: 8.5, color: MUTED, lineHeight: 1.35, margin: [0, 8, 0, 0] }] }
    : { stack: [{ text: name.toUpperCase(), fontSize: 17, characterSpacing: 4, color: INK }, { text: contact, fontSize: 8.5, color: MUTED, lineHeight: 1.35, margin: [0, 8, 0, 0] }] };
  const row = (l, v, bold) => [{ text: l, color: bold ? INK : MUTED, bold, fontSize: bold ? 11 : 9.5 }, { text: v, alignment: 'right', bold, fontSize: bold ? 11 : 9.5 }];
  const block = (t, body) => (body ? [{ ...label(t), margin: [0, 18, 0, 4] }, { text: body, fontSize: 9.5, lineHeight: 1.35, color: '#44403c' }] : []);

  const doc = {
    pageSize: 'A4',
    pageMargins: [46, 46, 46, 56],
    info: { title: `${title || kind} ${number}`, author: name },
    defaultStyle: { font: 'Roboto', fontSize: 10, color: INK },
    footer: (page, pages) => ({
      columns: [{ text: name, color: MUTED }, { text: pages > 1 ? `${number}  ·  page ${page} of ${pages}` : number, alignment: 'right', color: MUTED }],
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
              { text: kind, fontSize: 8, characterSpacing: 3, color: MUTED },
              { text: number, fontSize: 15, bold: true, margin: [0, 3, 0, 4] },
              ...meta.filter(Boolean).map((m) => ({ text: m, fontSize: 8.5, color: MUTED })),
            ],
          },
        ],
      },
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 503, y2: 0, lineWidth: 0.6, lineColor: LINE }], margin: [0, 16, 0, 16] },
      {
        columns: parties.map(([l, t, lines]) => ({ stack: [label(l), { text: t || '', bold: true }, { text: lines.filter(Boolean).join('\n'), fontSize: 9.5, color: '#57534e', lineHeight: 1.3 }] })),
        columnGap: 24,
        margin: [0, 0, 0, 20],
      },
      itemsTable,
      items && {
        table: {
          headerRows: 1,
          widths: ['*', 34, 80, 86],
          body: [
            head(['Description', 'Qty', 'Rate', 'Amount']),
            ...items.map((i) => [{ text: i.description || '' }, { text: String(i.qty), alignment: 'right' }, { text: money(i.rate), alignment: 'right' }, { text: money(i.qty * i.rate), alignment: 'right' }]),
          ],
        },
        layout: tableLayout,
      },
      totalRows.length && {
        columns: [
          { width: '*', text: '' },
          {
            width: 220,
            table: { widths: ['*', 'auto'], body: totalRows.map(([l, v, b]) => row(l, v, b)) },
            layout: {
              hLineWidth: (i, node) => (node.table.body[i]?.[0]?.bold ? 1.4 : 0),
              hLineColor: () => INK,
              vLineWidth: () => 0,
              paddingTop: (i, node) => (node.table.body[i]?.[0]?.bold ? 7 : 3),
              paddingBottom: () => 3,
              paddingLeft: () => 0,
              paddingRight: () => 0,
            },
          },
        ],
        margin: [0, 12, 0, 0],
        unbreakable: true,
      },
      ...extra,
      ...blocks.flatMap(([t, body]) => block(t, body)),
      thanks && { text: thanks, italics: true, alignment: 'center', color: GOLD, fontSize: 11, margin: [0, 34, 0, 0] },
    ].filter(Boolean),
  };
  return pdfmake.createPdf(doc).getBuffer();
}

function totalsRows(money, totals, taxRate, opts = {}) {
  const rows = [['Subtotal', money(totals.subtotal)]];
  if (totals.discount > 0) rows.push(['Discount', `− ${money(totals.discount)}`]);
  if (taxRate > 0) rows.push([`GST ${taxRate}%`, money(totals.tax)]);
  rows.push(['Total', money(totals.total), !opts.paid]);
  if (opts.paid !== undefined) {
    rows.push(['Paid', `− ${money(opts.paid)}`]);
    rows.push(['Balance due', money(Math.max(0, totals.total - opts.paid)), true]);
  }
  return rows;
}

// Quotation table grouped by section, at the detail level the studio chose
// (every price, a price per section, or the total only).
function quoteTable(cq, money) {
  const priced = cq.view === 'items';
  const cols = priced ? 4 : 2;
  const heading = (t, amount) => {
    const row = [{ text: t.toUpperCase(), bold: true, fontSize: 8.5, characterSpacing: 1, color: GOLD, colSpan: priced ? 4 : 1, margin: [0, 4, 0, 0] }];
    if (priced) row.push('', '', '');
    else row.push({ text: amount != null ? money(amount) : '', alignment: 'right', bold: true, margin: [0, 4, 0, 0] });
    return row;
  };
  const body = [priced ? head(['Description', 'Qty', 'Rate', 'Amount']) : head(['Description', cq.view === 'sections' ? 'Amount' : ''])];
  for (const sec of cq.sections) {
    if (cq.sections.length > 1 || sec.name !== 'Services') body.push(heading(sec.name, sec.amount));
    for (const l of sec.lines)
      body.push(priced
        ? [{ text: l.description || '' }, { text: String(l.qty), alignment: 'right' }, { text: money(l.rate), alignment: 'right' }, { text: money(l.amount), alignment: 'right' }]
        : [{ text: `•  ${l.description || ''}`, color: '#44403c' }, '']);
  }
  return { table: { headerRows: 1, widths: priced ? ['*', 34, 80, 86] : ['*', 100], body: body.map((r) => r.slice(0, cols)) }, layout: tableLayout };
}

// cq: clientQuote(q), the client-safe view (no costs or margin).
export function quotePdf(q, cq, s, logo) {
  const money = moneyFor(s);
  return buildDoc(s, logo, {
    kind: 'QUOTATION',
    title: 'Quotation',
    number: q.number,
    meta: [`Issued ${shortDate(q.issueDate)}`, q.validUntil && `Valid until ${shortDate(q.validUntil)}`, q.acceptedAt && `Accepted ${shortDate(q.acceptedAt.slice(0, 10))}${q.acceptedBy ? ` by ${q.acceptedBy}` : ''}`],
    parties: [
      ['Prepared for', q.client.name, [q.client.address, q.client.phone, q.client.email]],
      ['Event', q.title, [q.eventDate && shortDate(q.eventDate)]],
    ],
    itemsTable: quoteTable(cq, money),
    totalRows: totalsRows(money, cq.totals, q.taxRate),
    blocks: [['Notes', q.notes], ['Terms', q.terms], ['Payment details', s.bankDetails]],
    thanks: 'Thank you for considering us for your celebration.',
  });
}

// inv: { number, date, booking, items, totals, taxRate, payments: [{date, amount, method, receiptNo}] }
export function invoicePdf(inv, s, logo) {
  const money = moneyFor(s);
  const b = inv.booking;
  const paid = inv.payments.reduce((sum, p) => sum + p.amount, 0);
  const events = b.events.filter((e) => e.date).map((e) => `${e.name}: ${shortDate(e.date)}${e.venue ? `, ${e.venue}` : ''}`);
  return buildDoc(s, logo, {
    kind: 'INVOICE',
    title: 'Invoice',
    number: inv.number,
    meta: [`Date ${shortDate(inv.date)}`, `Booking ${b.code}`],
    parties: [
      ['Billed to', b.client.name, [b.client.address, b.client.phone, b.client.email]],
      ['For', b.title, events],
    ],
    items: inv.items,
    totalRows: totalsRows(money, inv.totals, inv.taxRate, { paid }),
    extra: inv.payments.length
      ? [
          { ...label('Payments received'), margin: [0, 22, 0, 6] },
          {
            table: {
              headerRows: 1,
              widths: ['*', 90, 90, 86],
              body: [head(['Date', 'Method', 'Receipt', 'Amount']), ...inv.payments.map((p) => [shortDate(p.date), { text: p.method || '', alignment: 'right' }, { text: p.receiptNo || '', alignment: 'right' }, { text: money(p.amount), alignment: 'right' }])],
            },
            layout: tableLayout,
          },
        ]
      : [],
    blocks: [['Payment details', s.bankDetails]],
    thanks: 'Thank you for letting us be part of your celebration.',
  });
}

export function receiptPdf(t, b, s, logo, balanceAfter) {
  const money = moneyFor(s);
  return buildDoc(s, logo, {
    kind: 'PAYMENT RECEIPT',
    title: 'Receipt',
    number: t.receiptNo,
    meta: [`Date ${shortDate(t.date)}`, b && `Booking ${b.code}`],
    parties: [
      ['Received from', b?.client.name || '', [b?.client.phone, b?.client.email]],
      ['For', b?.title || t.note || 'Payment', [t.method && `Paid by ${t.method}`, t.note && t.note !== b?.title ? t.note : '']],
    ],
    totalRows: [['Amount received', money(t.amount), true], ...(b ? [['Balance remaining', money(balanceAfter)]] : [])],
    thanks: 'Thank you!',
  });
}
