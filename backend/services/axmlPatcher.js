const XML_TYPE = 0x0003;
const POOL_TYPE = 0x0001;
const RES_MAP_TYPE = 0x0180;
const START_ELEMENT_TYPE = 0x0102;
const END_ELEMENT_TYPE = 0x0103;
const UTF8_FLAG = 0x0100;
const SORTED_FLAG = 0x0001;

/**
 * Parses the Android Binary XML (AXML) String Pool chunk.
 */
function parseStringPool(axml) {
  if (!Buffer.isBuffer(axml)) axml = Buffer.from(axml);
  if (axml.length < 8 + 28) throw new Error('AXML too short');
  if (axml.readUInt16LE(0) !== XML_TYPE) throw new Error('Not a valid binary XML file');

  const poolStart = axml.readUInt16LE(2); // outer header size
  if (poolStart + 28 > axml.length) throw new Error('Bad AXML outer header');
  if (axml.readUInt16LE(poolStart) !== POOL_TYPE) {
    throw new Error('AXML string pool is not the first chunk');
  }

  const headerSize = axml.readUInt16LE(poolStart + 2);
  const size = axml.readUInt32LE(poolStart + 4);
  const count = axml.readUInt32LE(poolStart + 8);
  const styleCount = axml.readUInt32LE(poolStart + 12);
  const flags = axml.readUInt32LE(poolStart + 16);
  const stringsStart = axml.readUInt32LE(poolStart + 20);
  const stylesStart = axml.readUInt32LE(poolStart + 24);
  const poolEnd = poolStart + size;

  if (headerSize < 28 || poolEnd > axml.length) {
    throw new Error('Invalid AXML string pool bounds');
  }

  const isUtf8 = (flags & UTF8_FLAG) !== 0;
  const offsetsAt = poolStart + headerSize;
  const styleOffsetsAt = offsetsAt + 4 * count;
  if (styleOffsetsAt + 4 * styleCount > poolEnd) {
    throw new Error('Bad AXML string pool offset tables');
  }

  const strings = [];
  for (let i = 0; i < count; i++) {
    let p = poolStart + stringsStart + axml.readUInt32LE(offsetsAt + 4 * i);
    if (p >= poolEnd) throw new Error('String offset out of range');

    if (isUtf8) {
      const readLen = () => {
        let l = axml[p++];
        if ((l & 0x80) !== 0) {
          l = ((l & 0x7f) << 8) | axml[p++];
        }
        return l;
      };
      readLen(); // UTF-16 code units length (unused)
      const byteLen = readLen();
      if (p + byteLen > poolEnd) throw new Error('UTF-8 string overflow');
      strings.push(axml.subarray(p, p + byteLen).toString('utf8'));
    } else {
      let charLen = axml.readUInt16LE(p);
      p += 2;
      if ((charLen & 0x8000) !== 0) {
        charLen = ((charLen & 0x7fff) << 16) | axml.readUInt16LE(p);
        p += 2;
      }
      if (p + 2 * charLen > poolEnd) throw new Error('UTF-16 string overflow');
      strings.push(axml.subarray(p, p + 2 * charLen).toString('utf16le'));
    }
  }

  return {
    start: poolStart,
    end: poolEnd,
    headerSize,
    flags,
    isUtf8,
    strings,
    styleOffsets: axml.subarray(styleOffsetsAt, styleOffsetsAt + 4 * styleCount),
    styleData: styleCount === 0 ? Buffer.alloc(0) : axml.subarray(poolStart + stylesStart, poolEnd),
  };
}

function readXmlStrings(axml) {
  return parseStringPool(axml).strings;
}

function encodeUtf8PoolString(str) {
  const utf8Bytes = Buffer.from(str, 'utf8');
  const utf16Len = str.length;

  const encodeLen = (l) => {
    if (l > 0x7fff) throw new Error('AXML string exceeds maximum length');
    if (l > 0x7f) return Buffer.from([0x80 | (l >> 8), l & 0xff]);
    return Buffer.from([l]);
  };

  return Buffer.concat([
    encodeLen(utf16Len),
    encodeLen(utf8Bytes.length),
    utf8Bytes,
    Buffer.from([0]),
  ]);
}

function encodeUtf16PoolString(str) {
  const utf16Bytes = Buffer.from(str, 'utf16le');
  const charLen = str.length;
  let lenBuf;
  if (charLen > 0x7fff) {
    lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt16LE(0x8000 | (charLen >> 16), 0);
    lenBuf.writeUInt16LE(charLen & 0xffff, 2);
  } else {
    lenBuf = Buffer.alloc(2);
    lenBuf.writeUInt16LE(charLen, 0);
  }
  return Buffer.concat([lenBuf, utf16Bytes, Buffer.from([0, 0])]);
}

/**
 * Replaces exact strings in the AXML String Pool cleanly regardless of string length,
 * rebuilding offset tables, chunk headers, and total file size.
 * Adapted from devilAPI/web2apk axml.dart.
 */
function replaceXmlStrings(axml, replacements) {
  const buf = Buffer.isBuffer(axml) ? axml : Buffer.from(axml);
  const pool = parseStringPool(buf);

  const blobParts = [];
  let currentOffset = 0;
  const offsetsBuf = Buffer.alloc(4 * pool.strings.length);

  for (let i = 0; i < pool.strings.length; i++) {
    offsetsBuf.writeUInt32LE(currentOffset, 4 * i);
    const original = pool.strings[i];
    const nextStr = Object.prototype.hasOwnProperty.call(replacements, original)
      ? replacements[original]
      : original;
    const encoded = pool.isUtf8
      ? encodeUtf8PoolString(nextStr)
      : encodeUtf16PoolString(nextStr);
    blobParts.push(encoded);
    currentOffset += encoded.length;
  }

  const padLen = (4 - (currentOffset % 4)) % 4;
  if (padLen > 0) {
    blobParts.push(Buffer.alloc(padLen));
    currentOffset += padLen;
  }

  const strBytes = Buffer.concat(blobParts);
  const stringsStart = pool.headerSize + offsetsBuf.length + pool.styleOffsets.length;
  const hasStyles = pool.styleOffsets.length > 0;
  const stylesStart = hasStyles ? stringsStart + strBytes.length : 0;
  const poolSize = stringsStart + strBytes.length + pool.styleData.length;

  const head = Buffer.from(buf.subarray(pool.start, pool.start + pool.headerSize));
  head.writeUInt32LE(poolSize, 4);
  head.writeUInt32LE(pool.flags & ~SORTED_FLAG, 16);
  head.writeUInt32LE(stringsStart, 20);
  head.writeUInt32LE(stylesStart, 24);

  const result = Buffer.concat([
    buf.subarray(0, pool.start),
    head,
    offsetsBuf,
    pool.styleOffsets,
    strBytes,
    pool.styleData,
    buf.subarray(pool.end),
  ]);
  result.writeUInt32LE(result.length, 4);
  return result;
}

/**
 * Prunes disabled <uses-permission> elements and optionally disabled <receiver>
 * or inert deep-link <intent-filter> blocks from binary AXML.
 */
function pruneManifestComponents(axml, options = {}) {
  const {
    allowedPermissions = new Set(),
    prunablePermissions = new Set(),
    disableWidgetClass = null,
    disableDeepLinkHost = null,
  } = options;

  const buf = Buffer.isBuffer(axml) ? axml : Buffer.from(axml);
  const pool = parseStringPool(buf);
  const strings = pool.strings;

  const outChunks = [];
  outChunks.push(buf.subarray(0, pool.end));

  let pos = pool.end;
  let skipping = false;
  let skipDepth = 0;

  const readAttrValue = (chunk, targetAttrName) => {
    const attrStart = chunk.readUInt16LE(24);
    const attrSize = chunk.readUInt16LE(26);
    const attrCount = chunk.readUInt16LE(28);
    const attrsOffset = 16 + attrStart;
    for (let a = 0; a < attrCount; a++) {
      const ap = attrsOffset + a * attrSize;
      if (ap + 20 <= chunk.length) {
        const attrNameIdx = chunk.readInt32LE(ap + 4);
        const attrValIdx = chunk.readInt32LE(ap + 8);
        const attrName = attrNameIdx >= 0 && attrNameIdx < strings.length ? strings[attrNameIdx] : '';
        if (attrName === targetAttrName && attrValIdx >= 0 && attrValIdx < strings.length) {
          return strings[attrValIdx];
        }
      }
    }
    return null;
  };

  while (pos + 8 <= buf.length) {
    const chunkType = buf.readUInt16LE(pos);
    const chunkSize = buf.readUInt32LE(pos + 4);
    if (chunkSize < 8 || pos + chunkSize > buf.length) {
      outChunks.push(buf.subarray(pos));
      break;
    }

    const chunk = buf.subarray(pos, pos + chunkSize);

    if (chunkType === RES_MAP_TYPE) {
      outChunks.push(chunk);
      pos += chunkSize;
      continue;
    }

    if (skipping) {
      if (chunkType === START_ELEMENT_TYPE) skipDepth++;
      else if (chunkType === END_ELEMENT_TYPE) {
        skipDepth--;
        if (skipDepth <= 0) skipping = false;
      }
      pos += chunkSize;
      continue;
    }

    if (chunkType === START_ELEMENT_TYPE && chunkSize >= 36) {
      const nameIdx = chunk.readInt32LE(20);
      const tagName = nameIdx >= 0 && nameIdx < strings.length ? strings[nameIdx] : '';

      if (tagName === 'uses-permission') {
        const permName = readAttrValue(chunk, 'name');
        if (permName && prunablePermissions.has(permName) && !allowedPermissions.has(permName)) {
          skipping = true;
          skipDepth = 1;
          pos += chunkSize;
          continue;
        }
      } else if (tagName === 'receiver' && disableWidgetClass) {
        const cls = readAttrValue(chunk, 'name');
        if (cls === disableWidgetClass) {
          skipping = true;
          skipDepth = 1;
          pos += chunkSize;
          continue;
        }
      } else if (tagName === 'data' && disableDeepLinkHost) {
        const host = readAttrValue(chunk, 'host');
        if (host === disableDeepLinkHost) {
          skipping = true;
          skipDepth = 1;
          pos += chunkSize;
          continue;
        }
      }
    }

    outChunks.push(chunk);
    pos += chunkSize;
  }

  const pruned = Buffer.concat(outChunks);
  pruned.writeUInt32LE(pruned.length, 4);
  return pruned;
}

function prunePermissionsXml(axml, allowedSet, prunableSet) {
  return pruneManifestComponents(axml, {
    allowedPermissions: allowedSet,
    prunablePermissions: prunableSet,
  });
}

/**
 * Updates integer android:versionCode on the root <manifest> tag in binary AXML.
 */
function patchManifestVersionCode(axml, versionCode) {
  const code = parseInt(versionCode, 10);
  if (!Number.isFinite(code) || code < 1 || code > 2100000000) return axml;

  const buf = Buffer.from(axml);
  const pool = parseStringPool(buf);
  const strings = pool.strings;
  let pos = pool.end;

  while (pos + 8 <= buf.length) {
    const chunkType = buf.readUInt16LE(pos);
    const chunkSize = buf.readUInt32LE(pos + 4);
    if (chunkSize < 8 || pos + chunkSize > buf.length) break;

    if (chunkType === START_ELEMENT_TYPE && chunkSize >= 36) {
      const nameIdx = buf.readInt32LE(pos + 20);
      const tagName = nameIdx >= 0 && nameIdx < strings.length ? strings[nameIdx] : '';
      if (tagName === 'manifest') {
        const attrStart = buf.readUInt16LE(pos + 24);
        const attrSize = buf.readUInt16LE(pos + 26);
        const attrCount = buf.readUInt16LE(pos + 28);
        const attrsOffset = pos + 16 + attrStart;
        for (let a = 0; a < attrCount; a++) {
          const ap = attrsOffset + a * attrSize;
          if (ap + 20 <= pos + chunkSize) {
            const attrNameIdx = buf.readInt32LE(ap + 4);
            const attrName = attrNameIdx >= 0 && attrNameIdx < strings.length ? strings[attrNameIdx] : '';
            const valType = buf[ap + 15];
            // dataType 0x10 = TYPE_INT_DEC
            if (attrName === 'versionCode' && valType === 0x10) {
              buf.writeInt32LE(code, ap + 16);
              return buf;
            }
          }
        }
      }
    }
    pos += chunkSize;
  }

  return buf;
}

module.exports = {
  readXmlStrings,
  replaceXmlStrings,
  prunePermissionsXml,
  pruneManifestComponents,
  patchManifestVersionCode,
};
