const zlib = require('zlib');

// Precomputed IEEE 802.3 CRC-32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;

// Deterministic DOS timestamp (1981-01-01 00:00)
const DOS_TIME = 0;
const DOS_DATE = (1 << 5) | 1;

class ZipEntry {
  constructor({ name, method, rawData, crc, uncompressedSize }) {
    this.name = name;
    this.method = method; // 0 = STORED, 8 = DEFLATED
    this.rawData = rawData;
    this.crc32 = crc >>> 0;
    this.uncompressedSize = uncompressedSize;
  }

  static stored(name, data) {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    return new ZipEntry({
      name,
      method: 0,
      rawData: buf,
      crc: crc32(buf),
      uncompressedSize: buf.length,
    });
  }

  static deflated(name, data) {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const compressed = zlib.deflateRawSync(buf, { level: 6 });
    return new ZipEntry({
      name,
      method: 8,
      rawData: compressed,
      crc: crc32(buf),
      uncompressedSize: buf.length,
    });
  }

  getData() {
    if (this.method === 0) return Buffer.from(this.rawData);
    if (this.method === 8) return zlib.inflateRawSync(this.rawData);
    throw new Error(`Unsupported ZIP compression method ${this.method} for ${this.name}`);
  }
}

/**
 * Reads an APK / ZIP archive via its Central Directory.
 */
function readZip(buffer) {
  const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  let eocd = -1;
  const minPos = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (bytes.readUInt32LE(i) === SIG_EOCD && bytes.readUInt16LE(i + 20) === bytes.length - i - 22) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    throw new Error('ZIP End-Of-Central-Directory (EOCD) not found');
  }

  const count = bytes.readUInt16LE(eocd + 10);
  let pos = bytes.readUInt32LE(eocd + 16);
  if (pos > eocd) {
    throw new Error('ZIP Central Directory offset out of range');
  }

  const entries = [];
  for (let n = 0; n < count; n++) {
    if (pos + 46 > eocd || bytes.readUInt32LE(pos) !== SIG_CENTRAL) {
      throw new Error('Corrupt ZIP Central Directory entry');
    }
    const method = bytes.readUInt16LE(pos + 10);
    const crc = bytes.readUInt32LE(pos + 16);
    const compSize = bytes.readUInt32LE(pos + 20);
    const size = bytes.readUInt32LE(pos + 24);
    const nameLen = bytes.readUInt16LE(pos + 28);
    const extraLen = bytes.readUInt16LE(pos + 30);
    const commentLen = bytes.readUInt16LE(pos + 32);
    const localOffset = bytes.readUInt32LE(pos + 42);

    if (pos + 46 + nameLen + extraLen + commentLen > eocd) {
      throw new Error('Truncated ZIP Central Directory entry');
    }
    const name = bytes.slice(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    if (localOffset + 30 > bytes.length || bytes.readUInt32LE(localOffset) !== SIG_LOCAL) {
      throw new Error(`Invalid ZIP local header for ${name}`);
    }
    const localNameLen = bytes.readUInt16LE(localOffset + 26);
    const localExtraLen = bytes.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compSize > bytes.length) {
      throw new Error(`Truncated ZIP entry payload for ${name}`);
    }

    entries.push(
      new ZipEntry({
        name,
        method,
        rawData: bytes.subarray(dataStart, dataStart + compSize),
        crc,
        uncompressedSize: size,
      })
    );
  }

  return entries;
}

/**
 * Writes an APK ZIP archive with 4-byte alignment on every STORED entry
 * (required by Android 11+ R+ for resources.arsc and fast native mmap).
 */
function writeZip(entries, alignment = 4) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;

  for (const e of entries) {
    const nameBytes = Buffer.from(e.name, 'utf8');
    let extraLen = 0;
    if (e.method === 0 && alignment > 1) {
      extraLen = (alignment - ((offset + 30 + nameBytes.length) % alignment)) % alignment;
    }

    // Bit 11 = UTF-8 filenames
    const flags = 0x0800;
    const local = Buffer.alloc(30 + nameBytes.length + extraLen);
    local.writeUInt32LE(SIG_LOCAL, 0);
    local.writeUInt16LE(20, 4); // version needed: 2.0
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(e.method, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(e.crc32 >>> 0, 14);
    local.writeUInt32LE(e.rawData.length >>> 0, 18);
    local.writeUInt32LE(e.uncompressedSize >>> 0, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(extraLen, 28);
    nameBytes.copy(local, 30);

    localChunks.push(local, e.rawData);

    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(SIG_CENTRAL, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(e.method, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(e.crc32 >>> 0, 16);
    central.writeUInt32LE(e.rawData.length >>> 0, 20);
    central.writeUInt32LE(e.uncompressedSize >>> 0, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30); // extra len
    central.writeUInt16LE(0, 32); // comment len
    central.writeUInt16LE(0, 34); // disk start
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE(0, 38); // external attrs
    central.writeUInt32LE(offset >>> 0, 42);
    nameBytes.copy(central, 46);

    centralChunks.push(central);
    offset += local.length + e.rawData.length;
  }

  const centralBuf = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(SIG_EOCD, 0);
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // central dir disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length >>> 0, 12);
  eocd.writeUInt32LE(offset >>> 0, 16);
  eocd.writeUInt16LE(0, 20); // comment len

  return Buffer.concat([...localChunks, centralBuf, eocd]);
}

module.exports = { ZipEntry, readZip, writeZip, crc32 };
