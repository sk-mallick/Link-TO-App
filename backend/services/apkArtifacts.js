const sharp = require('sharp');
const { readXmlStrings } = require('./axmlPatcher');
const { readZip } = require('./apkZip');

const SIG_MAGIC = Buffer.from('APK Sig Block 42', 'ascii');
const SIG_EOCD = 0x06054b50;

/**
 * Generates multi-density launcher PNG icons (48..192px) cleanly.
 * If no iconBuffer is given, renders a crisp rounded-square gradient monogram SVG -> PNG.
 */
async function renderLauncherIcons(iconBuffer, iconPaths, options = {}) {
  const {
    appName = 'A',
    themeColor = '#34D399',
    iconBgColor = null,
    iconShape = 'rounded',
  } = options;

  let source = iconBuffer;
  if (!source) {
    const letter = (appName.trim()[0] || 'A').toUpperCase();
    const bg = iconBgColor || themeColor || '#34D399';
    const rx = iconShape === 'square' ? 64 : iconShape === 'adaptive' ? 256 : 112;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <rect width="512" height="512" rx="${rx}" fill="${bg}"/>
      <text x="256" y="295" font-family="Arial, sans-serif" font-size="256" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${letter}</text>
    </svg>`;
    source = Buffer.from(svg);
  }

  const sizeMap = {
    mdpi: 64,
    hdpi: 96,
    xhdpi: 144,
    xxhdpi: 256,
    xxxhdpi: 384,
  };

  const results = {};
  for (const zipPath of iconPaths) {
    let targetPx = 256;
    for (const [density, px] of Object.entries(sizeMap)) {
      if (zipPath.includes(`mipmap-${density}`)) {
        targetPx = px;
        break;
      }
    }

    try {
      const innerPx = iconBgColor ? Math.round(targetPx * 0.8) : targetPx;
      const fgPng = await sharp(source)
        .resize(innerPx, innerPx, {
          fit: 'contain',
          kernel: sharp.kernel.lanczos3,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .png({ compressionLevel: 6, quality: 100 })
        .toBuffer();

      const rx = iconShape === 'square'
        ? Math.round(targetPx * 0.12)
        : iconShape === 'adaptive'
          ? Math.round(targetPx * 0.5)
          : Math.round(targetPx * 0.22);

      const bgFill = iconBgColor || 'transparent';
      const frameSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${targetPx}" height="${targetPx}">
        ${iconBgColor ? `<rect width="${targetPx}" height="${targetPx}" rx="${rx}" fill="${bgFill}"/>` : ''}
      </svg>`;

      if (iconBgColor || iconShape !== 'square') {
        const maskSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${targetPx}" height="${targetPx}">
          <rect width="${targetPx}" height="${targetPx}" rx="${rx}" fill="#ffffff"/>
        </svg>`;
        const base = iconBgColor
          ? await sharp(Buffer.from(frameSvg))
              .composite([{ input: fgPng, gravity: 'center' }])
              .png()
              .toBuffer()
          : fgPng;
        results[zipPath] = await sharp(base)
          .composite([{ input: Buffer.from(maskSvg), blend: 'dest-in' }])
          .png()
          .toBuffer();
      } else {
        results[zipPath] = fgPng;
      }
    } catch {
      const letter = (appName.trim()[0] || 'A').toUpperCase();
      const bg = iconBgColor || themeColor || '#34D399';
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${targetPx}" height="${targetPx}" viewBox="0 0 100 100">
        <rect width="100" height="100" rx="22" fill="${bg}"/>
        <text x="50" y="64" font-family="Arial, sans-serif" font-size="52" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${letter}</text>
      </svg>`;
      results[zipPath] = await sharp(Buffer.from(svg)).png().toBuffer();
    }
  }

  return results;
}

/**
 * Renders a crisp high-resolution splash screen PNG (512..768px) for assets/splash_icon.png.
 * Avoids density downscaling blur when displayed at large 216dp splash dimensions.
 */
async function renderSplashIcon(iconBuffer, options = {}) {
  const {
    appName = 'A',
    themeColor = '#34D399',
    iconBgColor = null,
    iconShape = 'rounded',
  } = options;

  let source = iconBuffer;
  if (!source) {
    const letter = (appName.trim()[0] || 'A').toUpperCase();
    const bg = iconBgColor || themeColor || '#34D399';
    const rx = iconShape === 'square' ? 64 : iconShape === 'adaptive' ? 256 : 112;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <rect width="512" height="512" rx="${rx}" fill="${bg}"/>
      <text x="256" y="295" font-family="Arial, sans-serif" font-size="256" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${letter}</text>
    </svg>`;
    source = Buffer.from(svg);
  }

  try {
    const meta = await sharp(source).metadata();
    const srcSize = Math.max(meta.width || 0, meta.height || 0);
    const targetPx = Math.max(512, Math.min(768, srcSize || 512));
    const innerPx = iconBgColor ? Math.round(targetPx * 0.8) : targetPx;

    let fg = sharp(source).resize(innerPx, innerPx, {
      fit: 'contain',
      kernel: sharp.kernel.lanczos3,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    });
    if (srcSize > 0 && srcSize < 260) {
      fg = fg.sharpen({ sigma: 0.7 });
    }
    const fgPng = await fg.png({ compressionLevel: 6, quality: 100 }).toBuffer();

    if (!iconBgColor) {
      return fgPng;
    }

    const rx = iconShape === 'square'
      ? Math.round(targetPx * 0.12)
      : iconShape === 'adaptive'
        ? Math.round(targetPx * 0.5)
        : Math.round(targetPx * 0.22);
    const frameSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${targetPx}" height="${targetPx}">
      <rect width="${targetPx}" height="${targetPx}" rx="${rx}" fill="${iconBgColor}"/>
    </svg>`;
    return await sharp(Buffer.from(frameSvg))
      .composite([{ input: fgPng, gravity: 'center' }])
      .png({ compressionLevel: 6, quality: 100 })
      .toBuffer();
  } catch {
    return source;
  }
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

module.exports = { renderLauncherIcons, renderSplashIcon, verifyApkArtifact };
