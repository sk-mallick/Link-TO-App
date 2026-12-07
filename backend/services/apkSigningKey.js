const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Minimal ASN.1 DER encoding helpers for self-signed X.509 certificate
function derLength(len) {
  if (len < 128) return Buffer.from([len]);
  const bytes = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag, content) {
  return Buffer.concat([Buffer.from([tag]), derLength(content.length), content]);
}

function derSeq(items) {
  return derTag(0x30, Buffer.concat(items));
}

function derSet(items) {
  return derTag(0x31, Buffer.concat(items));
}

function derInt(val) {
  let buf;
  if (Buffer.isBuffer(val)) {
    buf = val;
  } else if (typeof val === 'bigint' || typeof val === 'number') {
    let hex = BigInt(val).toString(16);
    if (hex.length % 2) hex = '0' + hex;
    buf = Buffer.from(hex, 'hex');
  } else {
    throw new Error('Unsupported integer value for DER');
  }
  // Ensure positive sign bit (prepend 0x00 if MSB >= 0x80)
  if (buf.length === 0 || (buf[0] & 0x80) !== 0) {
    buf = Buffer.concat([Buffer.from([0x00]), buf]);
  }
  return derTag(0x02, buf);
}

function derBitString(buf) {
  return derTag(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
}

function derNull() {
  return Buffer.from([0x05, 0x00]);
}

function derOid(oidBytes) {
  return derTag(0x06, Buffer.from(oidBytes));
}

function derUtf8(str) {
  return derTag(0x0c, Buffer.from(str, 'utf8'));
}

function formatUtcTime(date) {
  const two = (n) => String(n).padStart(2, '0');
  const yy = two(date.getUTCFullYear() % 100);
  const s = `${yy}${two(date.getUTCMonth() + 1)}${two(date.getUTCDate())}${two(date.getUTCHours())}${two(date.getUTCMinutes())}${two(date.getUTCSeconds())}Z`;
  return derTag(0x17, Buffer.from(s, 'ascii'));
}

function formatGenTime(date) {
  const two = (n) => String(n).padStart(2, '0');
  const s = `${String(date.getUTCFullYear()).padStart(4, '0')}${two(date.getUTCMonth() + 1)}${two(date.getUTCDate())}${two(date.getUTCHours())}${two(date.getUTCMinutes())}${two(date.getUTCSeconds())}Z`;
  return derTag(0x18, Buffer.from(s, 'ascii'));
}

// OIDs
const OID_RSA_ENCRYPTION = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01]; // 1.2.840.113549.1.1.1
const OID_SHA256_WITH_RSA = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b]; // 1.2.840.113549.1.1.11
const OID_COMMON_NAME = [0x55, 0x04, 0x03]; // 2.5.4.3

function algId(oidBytes) {
  return derSeq([derOid(oidBytes), derNull()]);
}

function buildName(commonName) {
  return derSeq([derSet([derSeq([derOid(OID_COMMON_NAME), derUtf8(commonName)])])]);
}

function buildSelfSignedCert(privateKey, publicKey, commonName = 'LinkToApp') {
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });

  // Random positive 63-bit serial
  const serialBuf = crypto.randomBytes(8);
  serialBuf[0] &= 0x7f;
  if (serialBuf.every((b) => b === 0)) serialBuf[7] = 1;

  const now = new Date();
  const notBefore = new Date(now.getTime() - 24 * 3600 * 1000);
  const notAfter = new Date(now.getTime());
  notAfter.setUTCFullYear(notAfter.getUTCFullYear() + 30);

  const versionTag = derTag(0xa0, derInt(2)); // v3
  const tbs = derSeq([
    versionTag,
    derInt(serialBuf),
    algId(OID_SHA256_WITH_RSA),
    buildName(commonName),
    derSeq([formatUtcTime(notBefore), formatGenTime(notAfter)]),
    buildName(commonName),
    spkiDer,
  ]);

  const signature = crypto.sign('RSA-SHA256', tbs, privateKey);
  return derSeq([tbs, algId(OID_SHA256_WITH_RSA), derBitString(signature)]);
}

class SigningKey {
  constructor({ privateKeyPem, certificateDer }) {
    this.privateKey = crypto.createPrivateKey(privateKeyPem);
    this.publicKey = crypto.createPublicKey(this.privateKey);
    this.privateKeyPem = privateKeyPem;
    this.certificateDer = Buffer.isBuffer(certificateDer)
      ? certificateDer
      : Buffer.from(certificateDer, 'base64');
    this.publicKeyDer = this.publicKey.export({ type: 'spki', format: 'der' });
  }

  static generate(commonName = 'LinkToApp') {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicExponent: 0x10001,
    });
    const certDer = buildSelfSignedCert(privateKey, publicKey, commonName);
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    return new SigningKey({ privateKeyPem: pem, certificateDer: certDer });
  }

  signRsaSha256(message) {
    return crypto.sign('RSA-SHA256', message, this.privateKey);
  }

  get certificateSha256() {
    const digest = crypto.createHash('sha256').update(this.certificateDer).digest();
    return Array.from(digest)
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join(':');
  }

  toJSON() {
    return {
      format: 'linktoapp-key-v1',
      privateKeyPem: this.privateKeyPem,
      cert: this.certificateDer.toString('base64'),
      sha256: this.certificateSha256,
    };
  }

  static fromJSON(json) {
    if (!json || typeof json !== 'object') {
      throw new Error('Invalid signing key JSON');
    }
    if (!json.privateKeyPem || !json.cert) {
      throw new Error('Signing key missing privateKeyPem or cert');
    }
    const certDer = Buffer.from(json.cert, 'base64');
    const key = new SigningKey({
      privateKeyPem: json.privateKeyPem,
      certificateDer: certDer,
    });
    // Sanity check: confirm X.509 cert parses and public key matches private key
    const x509 = new crypto.X509Certificate(certDer);
    const certSpki = x509.publicKey.export({ type: 'spki', format: 'der' });
    if (!certSpki.equals(key.publicKeyDer)) {
      throw new Error('Certificate public key does not match private key');
    }
    return key;
  }
}

const DEFAULT_KEY_PATH = path.join(__dirname, '../data/signing_key.json');
let cachedDefaultKey = null;

/**
 * Returns a persistent local signing key, or an env-configured / ephemeral one
 * when running on a read-only serverless filesystem (Vercel).
 */
function getOrCreateDefaultSigningKey() {
  if (process.env.LTA_SIGNING_KEY_JSON) {
    return SigningKey.fromJSON(JSON.parse(process.env.LTA_SIGNING_KEY_JSON));
  }

  if (cachedDefaultKey) return cachedDefaultKey;

  if (!process.env.VERCEL && fs.existsSync(DEFAULT_KEY_PATH)) {
    try {
      const data = JSON.parse(fs.readFileSync(DEFAULT_KEY_PATH, 'utf8'));
      cachedDefaultKey = SigningKey.fromJSON(data);
      return cachedDefaultKey;
    } catch {
      // Fall through to regenerate
    }
  }

  const generated = SigningKey.generate('LinkToApp');
  cachedDefaultKey = generated;

  if (!process.env.VERCEL) {
    try {
      fs.mkdirSync(path.dirname(DEFAULT_KEY_PATH), { recursive: true });
      fs.writeFileSync(DEFAULT_KEY_PATH, JSON.stringify(generated.toJSON(), null, 2), 'utf8');
    } catch {
      // Non-fatal on read-only FS
    }
  }

  return generated;
}

module.exports = { SigningKey, getOrCreateDefaultSigningKey };
