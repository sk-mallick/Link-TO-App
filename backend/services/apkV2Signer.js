const crypto = require('crypto');

const ALG_RSA_PKCS1_SHA256 = 0x0103;
const V2_BLOCK_ID = 0x7109871a;
const CHUNK_SIZE = 1024 * 1024;
const EOCD_SIG = 0x06054b50;
const MAGIC = Buffer.from('APK Sig Block 42', 'ascii');

function u32(v) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(v >>> 0, 0);
  return b;
}

function u64(v) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(v), 0);
  return b;
}

function lp(data) {
  return Buffer.concat([u32(data.length), data]);
}

function findEocd(zip) {
  const minPos = Math.max(0, zip.length - 22 - 0xffff);
  for (let i = zip.length - 22; i >= minPos; i--) {
    if (zip.readUInt32LE(i) === EOCD_SIG && zip.readUInt16LE(i + 20) === zip.length - i - 22) {
      return i;
    }
  }
  throw new Error('APK ZIP EOCD record not found');
}

/**
 * APK Signature Scheme v2 top-level content digest:
 * 1 MiB chunked SHA-256 (0xa5 || u32 len || chunk),
 * wrapped in SHA-256 (0x5a || u32 count || chunk digests).
 */
function computeV2ContentDigest(sections) {
  const chunkDigests = [];
  for (const s of sections) {
    for (let off = 0; off < s.length; off += CHUNK_SIZE) {
      const end = Math.min(s.length, off + CHUNK_SIZE);
      const chunk = s.subarray(off, end);
      const h = crypto.createHash('sha256');
      h.update(Buffer.from([0xa5]));
      h.update(u32(chunk.length));
      h.update(chunk);
      chunkDigests.push(h.digest());
    }
  }
  const top = crypto.createHash('sha256');
  top.update(Buffer.from([0x5a]));
  top.update(u32(chunkDigests.length));
  for (const d of chunkDigests) {
    top.update(d);
  }
  return top.digest();
}

/**
 * Signs an unsigned 4-byte-aligned APK buffer with APK Signature Scheme v2.
 * Pure Node.js implementation adapted from devilAPI/web2apk v2_signer.dart.
 */
function signApkV2(zipInput, signingKey) {
  const zip = Buffer.isBuffer(zipInput) ? zipInput : Buffer.from(zipInput);
  const eocdOffset = findEocd(zip);
  const cdSize = zip.readUInt32LE(eocdOffset + 12);
  const cdOffset = zip.readUInt32LE(eocdOffset + 16);

  if (cdOffset + cdSize !== eocdOffset) {
    throw new Error('Central Directory is not immediately followed by EOCD');
  }

  if (cdOffset >= MAGIC.length && zip.subarray(cdOffset - MAGIC.length, cdOffset).equals(MAGIC)) {
    throw new Error('APK already contains an APK Signing Block');
  }

  const contentDigest = computeV2ContentDigest([
    zip.subarray(0, cdOffset),
    zip.subarray(cdOffset, eocdOffset),
    zip.subarray(eocdOffset),
  ]);

  const signedData = lp(
    Buffer.concat([
      lp(lp(Buffer.concat([u32(ALG_RSA_PKCS1_SHA256), lp(contentDigest)]))),
      lp(lp(signingKey.certificateDer)),
      lp(Buffer.alloc(0)),
    ])
  );

  // Signature covers signedData excluding its outer u32 length prefix
  const toBeSigned = signedData.subarray(4);
  const signature = signingKey.signRsaSha256(toBeSigned);

  const signer = Buffer.concat([
    signedData,
    lp(lp(Buffer.concat([u32(ALG_RSA_PKCS1_SHA256), lp(signature)]))),
    lp(signingKey.publicKeyDer),
  ]);

  const pairValue = lp(lp(signer));
  const pair = Buffer.concat([u64(4 + pairValue.length), u32(V2_BLOCK_ID), pairValue]);
  const blockSize = pair.length + 8 + MAGIC.length;
  const sigBlock = Buffer.concat([u64(blockSize), pair, u64(blockSize), MAGIC]);

  const newEocd = Buffer.from(zip.subarray(eocdOffset));
  newEocd.writeUInt32LE((cdOffset + sigBlock.length) >>> 0, 16);

  return Buffer.concat([
    zip.subarray(0, cdOffset),
    sigBlock,
    zip.subarray(cdOffset, eocdOffset),
    newEocd,
  ]);
}

module.exports = { signApkV2 };
