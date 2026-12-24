import zlib from 'node:zlib';

// Minimal streaming ZIP writer (stored, no compression: photos are already
// compressed). Files are streamed one by one with data descriptors, so nothing
// is held in memory. Keep each archive under 4 GB (no ZIP64).
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32js(buf, crc = 0) {
  let c = crc ^ 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
// Native (much faster) on Node >= 22.2 / 20.15.
const crc32 = typeof zlib.crc32 === 'function' ? (buf, crc = 0) => zlib.crc32(buf, crc) >>> 0 : crc32js;

function dosTime(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

// out: a writable (e.g. an Express response). entries: [{ name, open: async () => Readable }]
export async function writeZip(out, entries) {
  let offset = 0;
  const central = [];
  const write = (buf) =>
    new Promise((resolve, reject) => {
      offset += buf.length;
      if (out.destroyed) return reject(new Error('client disconnected'));
      if (out.write(buf)) return resolve();
      const done = (err) => {
        out.off('drain', onDrain);
        out.off('error', done);
        out.off('close', onClose);
        err ? reject(err) : resolve();
      };
      const onDrain = () => done();
      const onClose = () => done(new Error('client disconnected'));
      out.on('drain', onDrain);
      out.on('error', done);
      out.on('close', onClose);
    });
  const { time, date } = dosTime(new Date());
  const used = new Set();

  for (const entry of entries) {
    let stream;
    try {
      stream = await entry.open();
    } catch (err) {
      console.error('[zip] skipped', entry.name, err.message);
      continue;
    }
    // Unique file names inside the archive.
    let name = entry.name.replace(/[\\/:*?"<>|]+/g, '_');
    for (let n = 2; used.has(name.toLowerCase()); n++) name = entry.name.replace(/(\.[^.]*)?$/, ` (${n})$1`);
    used.add(name.toLowerCase());
    const nameBuf = Buffer.from(name, 'utf8');
    const start = offset;
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0808, 6); // data descriptor + UTF-8 names
    header.writeUInt16LE(0, 8); // stored
    header.writeUInt16LE(time, 10);
    header.writeUInt16LE(date, 12);
    header.writeUInt16LE(nameBuf.length, 26);
    await write(Buffer.concat([header, nameBuf]));

    let crc = 0;
    let size = 0;
    for await (const chunk of stream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      crc = crc32(buf, crc);
      size += buf.length;
      await write(buf);
    }
    const desc = Buffer.alloc(16);
    desc.writeUInt32LE(0x08074b50, 0);
    desc.writeUInt32LE(crc, 4);
    desc.writeUInt32LE(size, 8);
    desc.writeUInt32LE(size, 12);
    await write(desc);
    central.push({ nameBuf, crc, size, start });
  }

  const cdStart = offset;
  for (const c of central) {
    const h = Buffer.alloc(46);
    h.writeUInt32LE(0x02014b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(20, 6);
    h.writeUInt16LE(0x0808, 8);
    h.writeUInt16LE(0, 10);
    h.writeUInt16LE(time, 12);
    h.writeUInt16LE(date, 14);
    h.writeUInt32LE(c.crc, 16);
    h.writeUInt32LE(c.size, 20);
    h.writeUInt32LE(c.size, 24);
    h.writeUInt16LE(c.nameBuf.length, 28);
    h.writeUInt32LE(c.start, 42);
    await write(Buffer.concat([h, c.nameBuf]));
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(offset - cdStart, 12);
  end.writeUInt32LE(cdStart, 16);
  await write(end);
  out.end();
}
