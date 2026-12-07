const fs = require('fs');
const path = require('path');
const { ZipEntry, readZip, writeZip } = require('./apkZip');
const { replaceXmlStrings, pruneManifestComponents } = require('./axmlPatcher');
const { getOrCreateDefaultSigningKey, SigningKey } = require('./apkSigningKey');
const { signApkV2 } = require('./apkV2Signer');
const { renderLauncherIcons, verifyApkArtifact } = require('./apkArtifacts');

const TEMPLATE_APK_PATH = path.join(__dirname, '../templates/prebuilt/base-template.apk');

const TEMPLATE_PACKAGE = 'com.linktoapp.template';
const TEMPLATE_LABEL = 'LINKTOAPP_TEMPLATE_LABEL';
const TEMPLATE_VERSION = '1.0.0-lta';
const TEMPLATE_DEEPLINK_HOST = 'linktoapp-host.invalid';

const OLD_SIGNATURE_RE = /^META-INF\/(.*\.(SF|RSA|DSA|EC)|MANIFEST\.MF)$/i;
const ICON_PATH_RE = /^res\/mipmap-(mdpi|hdpi|xhdpi|xxhdpi|xxxhdpi)(-v4)?\/ic_launcher\.png$/;

// Optional permissions present in base-template.apk that can be pruned selectively
const PRUNABLE_PERMISSIONS = new Set([
  'android.permission.CAMERA',
  'android.permission.RECORD_AUDIO',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.POST_NOTIFICATIONS',
]);

let cachedTemplateBuffer = null;

function getBaseTemplateBuffer() {
  if (!cachedTemplateBuffer) {
    if (!fs.existsSync(TEMPLATE_APK_PATH)) {
      throw new Error(`Prebuilt template APK missing at ${TEMPLATE_APK_PATH}`);
    }
    cachedTemplateBuffer = fs.readFileSync(TEMPLATE_APK_PATH);
  }
  return cachedTemplateBuffer;
}

function isValidPackageId(pkg) {
  return /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(pkg || '');
}

function sanitizePackageId(pkg, fallbackAppName) {
  let candidate = (pkg || '').toLowerCase().replace(/[^a-z0-9_.]/g, '');
  if (!isValidPackageId(candidate)) {
    const clean = (fallbackAppName || 'myapp').toLowerCase().replace(/[^a-z0-9]/g, '') || 'myapp';
    candidate = `com.webtoapp.${clean}`;
  }
  return candidate.substring(0, 60);
}

/**
 * Pure-Node Instant Binary APK Builder (Zero-Gradle, < 1s, Vercel-compatible).
 * Architecture combines devilAPI/web2apk binary AXML/ZIP/v2 signing with
 * shiaho777/web-to-app permission pruning and artifact verification.
 */
async function buildInstantApk(config, options = {}) {
  const { onLog = null, signingKeyJson = null } = options;
  const log = (msg) => {
    if (typeof onLog === 'function') onLog(msg);
  };

  const t0 = Date.now();
  const safeAppName = ((config.appName || 'My App').trim() || 'My App').substring(0, 50);
  const safePkg = sanitizePackageId(config.packageName, safeAppName);
  const safeUrl = (config.url || 'https://example.com').trim();
  const safeColor = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test((config.themeColor || '').trim())
    ? config.themeColor.trim()
    : '#6C63FF';
  const versionName = ((config.versionName || '1.0.0').trim() || '1.0.0').substring(0, 24);

  let hostDomain = 'example.com';
  try {
    hostDomain = new URL(safeUrl).hostname;
  } catch { }

  log(`[InstantBuilder] Loading prebuilt Android shell template...`);
  const templateBytes = getBaseTemplateBuffer();
  const entries = readZip(templateBytes).filter((e) => !OLD_SIGNATURE_RE.test(e.name));

  // 1. Patch AndroidManifest.xml (string pool replacement + selective permission pruning)
  log(`[InstantBuilder] Patching binary AndroidManifest.xml (${safePkg}, "${safeAppName}")...`);
  const manifestIdx = entries.findIndex((e) => e.name === 'AndroidManifest.xml');
  if (manifestIdx < 0) throw new Error('Template APK is missing AndroidManifest.xml');

  const manifestEntry = entries[manifestIdx];
  let manifestData = manifestEntry.getData();

  const replacements = {
    [TEMPLATE_PACKAGE]: safePkg,
    [`${TEMPLATE_PACKAGE}.fileprovider`]: `${safePkg}.fileprovider`,
    [`${TEMPLATE_PACKAGE}.androidx-startup`]: `${safePkg}.androidx-startup`,
    [`${TEMPLATE_PACKAGE}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`]: `${safePkg}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`,
    [TEMPLATE_LABEL]: safeAppName,
    [TEMPLATE_VERSION]: versionName,
  };
  if (config.enableDeepLinking !== false && hostDomain) {
    replacements[TEMPLATE_DEEPLINK_HOST] = hostDomain;
  }

  manifestData = replaceXmlStrings(manifestData, replacements);

  // Prune unselected optional permissions
  const allowedPerms = new Set(['android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE']);
  if (Array.isArray(config.permissions)) {
    for (const p of config.permissions) {
      if (typeof p === 'string') allowedPerms.add(p);
      else if (p && p.permission && p.enabled !== false) allowedPerms.add(p.permission);
    }
  }
  manifestData = pruneManifestComponents(manifestData, {
    allowedPermissions: allowedPerms,
    prunablePermissions: PRUNABLE_PERMISSIONS,
    disableWidgetClass: config.enableWidget === false ? 'com.linktoapp.runtime.WebToAppWidget' : null,
    disableDeepLinkHost: config.enableDeepLinking === false ? TEMPLATE_DEEPLINK_HOST : null,
  });

  entries[manifestIdx] = manifestEntry.method === 0
    ? ZipEntry.stored('AndroidManifest.xml', manifestData)
    : ZipEntry.deflated('AndroidManifest.xml', manifestData);

  // 2. Inject assets/config.json runtime configuration
  log(`[InstantBuilder] Writing runtime config (WebView bridges, darkMode=${config.darkMode || 'off'})...`);
  const runtimeConfig = {
    url: safeUrl,
    appName: safeAppName,
    color: safeColor,
    pullToRefresh: config.enablePullToRefresh !== false,
    immersiveMode: !!config.enableImmersiveMode,
    fullscreen: !!config.enableImmersiveMode,
    orientation: config.orientation || 'auto',
    darkMode: config.darkMode || 'off',
    externalLinks: !!config.externalLinks,
    progressBar: config.progressBar !== false,
    offlinePage: config.offlinePage !== false,
    keepScreenOn: !!config.keepScreenOn,
    pinchZoom: config.pinchZoom !== false,
    loadingColor: !!config.loadingColor,
    desktopMode: !!config.desktopMode,
    userAgent: (config.userAgent || '').trim(),
    deepLinkHost: config.enableDeepLinking !== false ? hostDomain : '',
    cloudflareCompat: config.cloudflareCompat !== false,
    webNotifications: config.webNotifications !== false,
    enableWidget: config.enableWidget !== false,
  };

  const configEntry = ZipEntry.deflated(
    'assets/config.json',
    Buffer.from(JSON.stringify(runtimeConfig), 'utf8')
  );
  const cfgIdx = entries.findIndex((e) => e.name === 'assets/config.json');
  if (cfgIdx < 0) entries.push(configEntry);
  else entries[cfgIdx] = configEntry;

  // 3. Render & pack multi-density launcher icons (4-byte aligned STORED entries)
  const iconPaths = entries.map((e) => e.name).filter((n) => ICON_PATH_RE.test(n));
  if (iconPaths.length > 0) {
    log(`[InstantBuilder] Encoding ${iconPaths.length} launcher icons (mdpi–xxxhdpi)...`);
    const renderedIcons = await renderLauncherIcons(config.iconBuffer || null, iconPaths, {
      appName: safeAppName,
      themeColor: safeColor,
    });
    for (const p of iconPaths) {
      const idx = entries.findIndex((e) => e.name === p);
      if (idx >= 0) {
        entries[idx] = ZipEntry.stored(p, renderedIcons[p]);
      }
    }
  }

  // Ensure resources.arsc remains STORED (method 0) so writeZip aligns it to 4 bytes
  const arscIdx = entries.findIndex((e) => e.name === 'resources.arsc');
  if (arscIdx >= 0 && entries[arscIdx].method !== 0) {
    entries[arscIdx] = ZipEntry.stored('resources.arsc', entries[arscIdx].getData());
  }

  // 4. Write aligned unsigned APK
  log(`[InstantBuilder] Packing 4-byte aligned APK archive...`);
  const unsignedApk = writeZip(entries, 4);

  // 5. Sign APK with APK Signature Scheme v2
  const key = signingKeyJson ? SigningKey.fromJSON(signingKeyJson) : getOrCreateDefaultSigningKey();
  log(`[InstantBuilder] Signing with APK Signature Scheme v2 (SHA-256: ${key.certificateSha256.substring(0, 23)}...)...`);
  const signedApk = signApkV2(unsignedApk, key);

  // 6. Verify structural & signature integrity
  const verification = verifyApkArtifact(signedApk, {
    packageName: safePkg,
    appName: safeAppName,
  });
  if (!verification.passed) {
    throw new Error(`APK verification failed: ${verification.issues.join('; ')}`);
  }

  const elapsedMs = Date.now() - t0;
  log(`[InstantBuilder] Build verified & signed in ${elapsedMs}ms (${verification.entryCount} entries).`);

  return {
    apkBuffer: signedApk,
    packageName: safePkg,
    appName: safeAppName,
    certSha256: key.certificateSha256,
    signingKeyJson: key.toJSON(),
    elapsedMs,
    verification,
  };
}

function isPrebuiltTemplateReady() {
  return fs.existsSync(TEMPLATE_APK_PATH);
}

module.exports = {
  buildInstantApk,
  isPrebuiltTemplateReady,
  isValidPackageId,
  sanitizePackageId,
};
