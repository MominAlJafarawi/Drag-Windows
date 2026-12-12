// Small ZIP writer and reader (UTF-8 names), used for zip files, EPUB and Word documents.
const fs = require('fs');
const zlib = require('zlib');
const { fail } = require('./run');

const LIMIT = 0xffffffff;

// entries: [{name, data, store}]
function write(dest, entries) {
  if (entries.length > 0xffff) fail('الملفات كتير على zip واحد', 'Too many files for one zip');
  const fd = fs.openSync(dest, 'w');
  const central = [];
  let offset = 0;
  const put = (b) => { fs.writeSync(fd, b); offset += b.length; };
  try {
    for (const e of entries) {
      const data = e.data !== undefined ? Buffer.from(e.data) : e.file ? fs.readFileSync(e.file) : Buffer.alloc(0);
      const name = Buffer.from(e.name, 'utf8');
      const deflated = e.store || !data.length ? null : zlib.deflateRawSync(data);
      const body = deflated && deflated.length < data.length ? deflated : data;
      const method = body === deflated ? 8 : 0;
      const head = Buffer.alloc(30);
      head.writeUInt32LE(0x04034b50, 0);
      head.writeUInt16LE(20, 4);
      head.writeUInt16LE(0x0800, 6);
      head.writeUInt16LE(method, 8);
      head.writeUInt32LE(0x58210000, 10);
      head.writeUInt32LE(zlib.crc32(data), 14);
      head.writeUInt32LE(body.length, 18);
      head.writeUInt32LE(data.length, 22);
      head.writeUInt16LE(name.length, 26);
      const at = offset;
      if (at + body.length > LIMIT) fail('الحجم أكبر من 4GB', 'Larger than 4 GB');
      put(head); put(name); put(body);
      const record = Buffer.alloc(46);
      record.writeUInt32LE(0x02014b50, 0);
      record.writeUInt16LE(20, 4);
      head.copy(record, 6, 4, 30);
      record.writeUInt32LE(e.name.endsWith('/') ? 0x10 : 0, 38);
      record.writeUInt32LE(at, 42);
      central.push(record, name);
    }
    const start = offset;
    central.forEach(put);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(offset - start, 12);
    end.writeUInt32LE(start, 16);
    put(end);
  } finally {
    fs.closeSync(fd);
  }
}

// Returns a Map of name → () => Buffer.
function read(file) {
  const buf = fs.readFileSync(file);
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) fail('الملف مش zip سليم', 'Not a valid zip file');
  const out = new Map();
  let at = buf.readUInt32LE(end + 16);
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    const method = buf.readUInt16LE(at + 10);
    const packed = buf.readUInt32LE(at + 20);
    const nameLength = buf.readUInt16LE(at + 28);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLength);
    out.set(name, () => {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const body = buf.subarray(start, start + packed);
      return method === 8 ? zlib.inflateRawSync(body) : body;
    });
    at += 46 + nameLength + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return out;
}

module.exports = { write, read };
