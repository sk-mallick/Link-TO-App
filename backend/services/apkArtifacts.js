const sharp = require('sharp');
const { readXmlStrings } = require('./axmlPatcher');
const { readZip } = require('./apkZip');

const SIG_MAGIC = Buffer.from('APK Sig Block 42', 'ascii');
const SIG_EOCD = 0x06054b50;

/**
 * Generates multi-density launcher PNG icons (48..192px) cleanly.
 * If no iconBuffer is given, renders a crisp rounded-square gradient monogram SVG -> PNG.
 */
async function renderLauncherIcons(iconBuffer, iconPaths, fallbackOptions = {}) {
  let source = iconBuffer;
  if (!source) {
    const appName = fallbackOptions.appName || 'A';
    const color = fallbackOptions.themeColor || '#6C63FF';
    const letter = (appName.trim()[0] || 'A').toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <rect width="512" height="512" rx="112" fill="${color}"/>
      <text x="256" y="290" font-family="Arial, sans-serif" font-size="260" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${letter}</text>
    </svg>`;
    source = Buffer.from(svg);
  }

  const sizeMap = {
    mdpi: 48,
    hdpi: 72,
    xhdpi: 96,
    xxhdpi: 144,
    xxxhdpi: 192,
  };

  const results = {};
  for (const zipPath of iconPaths) {
    let targetPx = 192;
    for (const [density, px] of Object.entries(sizeMap)) {
      if (zipPath.includes(`mipmap-${density}`)) {
        targetPx = px;
        break;
      }
    }

    try {
      results[zipPath] = await sharp(source)
        .resize(targetPx, targetPx, {
          fit: 'contain',
          background: { r: 255, g: 255, b: 255, alpha: 0 },
        })
        .png()
        .toBuffer();
    } catch {
      // Fallback monogram if iconBuffer was corrupt or an unsupported format (e.g. odd ICO)
      const appName = fallbackOptions.appName || 'A';
      const color = fallbackOptions.themeColor || '#6C63FF';
      const letter = (appName.trim()[0] || 'A').toUpperCase();
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${targetPx}" height="${targetPx}" viewBox="0 0 100 100">
        <rect width="100" height="100" rx="22" fill="${color}"/>
        <text x="50" y="64" font-family="Arial, sans-serif" font-size="52" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${letter}</text>
      </svg>`;
      results[zipPath] = await sharp(Buffer.from(svg)).png().toBuffer();
    }
  }

  return results;
}

/**
 * Verifies generated APK artifact structural integrity, manifest patching,
 * Android R+ 4-byte alignment of stored resources, and APK Signature Scheme v2 presence.
 * Inspired by shiaho777/web-to-app ApkArtifactVerifier.
 */
function verifyApkArtifact(apkBuffer, expected = {}) {
  const issues = [];
  const bytes = Buffer.isBuffer(apkBuffer) ? apkBuffer : Buffer.from(apkBuffer);

  let entries;
  try {
    entries = readZip(bytes);
  } catch (err) {
    return { passed: false, issues: [`Invalid ZIP archive: ${err.message}`] };
  }

  const entryMap = new Map(entries.map((e) => [e.name, e]));
  const requiredFiles = ['AndroidManifest.xml', 'resources.arsc', 'classes.dex', 'assets/config.json'];
  for (const req of requiredFiles) {
    if (!entryMap.has(req)) {
      issues.push(`Missing required APK entry: ${req}`);
    }
  }

  // Check resources.arsc uncompressed + 4-byte aligned data offset
  if (entryMap.has('resources.arsc')) {
    const arscEntry = entryMap.get('resources.arsc');
    if (arscEntry.method !== 0) {
      issues.push('resources.arsc must be stored uncompressed (method 0) for Android 11+');
    } else {
      // Find its exact payload offset in bytes to confirm 4-byte alignment
      const nameBytesLen = Buffer.byteLength('resources.arsc', 'utf8');
      const eocdPos = findEocdOffset(bytes);
      const cdOffset = bytes.readUInt32LE(eocdPos + 16);
      const count = bytes.readUInt16LE(eocdPos + 10);
      let pos = cdOffset;
      for (let i = 0; i < count; i++) {
        const nLen = bytes.readUInt16LE(pos + 28);
        const eLen = bytes.readUInt16LE(pos + 30);
        const cLen = bytes.readUInt16LE(pos + 32);
        const name = bytes.subarray(pos + 46, pos + 46 + nLen).toString('utf8');
        if (name === 'resources.arsc') {
          const localOff = bytes.readUInt32LE(pos + 42);
          const lName = bytes.readUInt16LE(localOff + 26);
          const lExtra = bytes.readUInt16LE(localOff + 28);
          const payloadOff = localOff + 30 + lName + lExtra;
          if (payloadOff % 4 !== 0) {
            issues.push(`resources.arsc payload offset (${payloadOff}) is not 4-byte aligned`);
          }
          break;
        }
        pos += 46 + nLen + eLen + cLen;
      }
    }
  }

  // Check patched AndroidManifest strings
  if (entryMap.has('AndroidManifest.xml')) {
    try {
      const xmlStrings = readXmlStrings(entryMap.get('AndroidManifest.xml').getData());
      if (expected.packageName && !xmlStrings.includes(expected.packageName)) {
        issues.push(`Expected packageName '${expected.packageName}' not found in AndroidManifest.xml`);
      }
      if (expected.appName && !xmlStrings.includes(expected.appName)) {
        issues.push(`Expected appName '${expected.appName}' not found in AndroidManifest.xml`);
      }
      if (
        xmlStrings.includes('com.linktoapp.template') ||
        xmlStrings.includes('com.linktoapp.template.fileprovider') ||
        xmlStrings.includes('com.linktoapp.template.androidx-startup') ||
        xmlStrings.includes('LINKTOAPP_TEMPLATE_LABEL')
      ) {
        issues.push('Unpatched template placeholder string left in AndroidManifest.xml');
      }
    } catch (err) {
      issues.push(`Failed to parse AndroidManifest.xml: ${err.message}`);
    }
  }

  // Check v2 APK Signing Block
  try {
    const eocdPos = findEocdOffset(bytes);
    const cdOffset = bytes.readUInt32LE(eocdPos + 16);
    if (cdOffset < SIG_MAGIC.length || !bytes.subarray(cdOffset - SIG_MAGIC.length, cdOffset).equals(SIG_MAGIC)) {
      issues.push('Missing APK Signature Scheme v2 Signing Block');
    }
  } catch (err) {
    issues.push(`Signature check failed: ${err.message}`);
  }

  return {
    passed: issues.length === 0,
    entryCount: entries.length,
    issues,
  };
}

function findEocdOffset(bytes) {
  const minPos = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (bytes.readUInt32LE(i) === SIG_EOCD && bytes.readUInt16LE(i + 20) === bytes.length - i - 22) {
      return i;
    }
  }
  throw new Error('EOCD not found');
}

module.exports = { renderLauncherIcons, verifyApkArtifact };
