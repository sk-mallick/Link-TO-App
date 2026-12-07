const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');

const templateEngine = require('../services/templateEngine');
const gradleBuilder = require('../services/gradleBuilder');
const fastApkBuilder = require('../services/fastApkBuilder');
const { getOrCreateDefaultSigningKey } = require('../services/apkSigningKey');
const historyStore = require('../services/historyStore');
const { assertSafeExternalUrl, createRateLimiter } = require('../utils/urlValidator');

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const buildLimiter = createRateLimiter({ windowMs: 60000, max: 20 });

function isLocalHostHeader(hostHeader) {
  const host = (hostHeader || '').split(':')[0].trim().toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host === '::1' ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  );
}

// In-memory job store (for polling Local Gradle builds)
const jobs = {};

function hasLocalAndroidSdk() {
  if (IS_SERVERLESS) return false;
  const sdk = process.env.ANDROID_HOME || 'C:\\Users\\skmal\\AppData\\Local\\Android\\Sdk';
  return fs.existsSync(sdk);
}

// GET /api/engine-info
router.get('/engine-info', (req, res) => {
  let defaultFingerprint = '';
  try {
    defaultFingerprint = getOrCreateDefaultSigningKey().certificateSha256;
  } catch { }

  res.json({
    instantAvailable: fastApkBuilder.isPrebuiltTemplateReady(),
    gradleAvailable: hasLocalAndroidSdk(),
    isServerless: IS_SERVERLESS,
    defaultCertSha256: defaultFingerprint,
  });
});

// GET /api/signing-key — Expose ONLY public certificate metadata (never private keys)
router.get('/signing-key', (req, res) => {
  try {
    const key = getOrCreateDefaultSigningKey();
    res.json({
      certSha256: key.certificateSha256,
      subjectDn: 'CN=LinkToApp',
      algorithm: 'RSA-2048',
      mode: 'server-managed',
    });
  } catch (err) {
    res.status(500).json({ error: 'Signing key unavailable: ' + err.message });
  }
});

// POST /api/build-instant — Atomic <1s pure-Node APK generation (Vercel & Local compatible)
router.post('/build-instant', buildLimiter, async (req, res) => {
  const {
    url,
    appName,
    packageName,
    description = '',
    iconUrl,
    iconBgColor = null,
    iconShape = 'rounded',
    themeColor,
    statusBarColor = '',
    navigationBarColor = '#0C0D10',
    showToolbar = false,
    showStatusBar = true,
    showNavigationBar = true,
    splashEnabled = true,
    splashColor = '#0C0D10',
    splashDuration = 450,
    offlineHeading = '',
    offlineDescription = '',
    offlineRetryText = '',
    permissions,
    enableWidget = true,
    enablePullToRefresh = true,
    enableImmersiveMode = false,
    enableDeepLinking = true,
    orientation = 'auto',
    darkMode = 'off',
    backBehavior = 'history_exit',
    externalLinks = false,
    allowedDomains = '',
    progressBar = true,
    offlinePage = true,
    keepScreenOn = false,
    pinchZoom = true,
    loadingColor = false,
    desktopMode = false,
    javascriptEnabled = true,
    domStorageEnabled = true,
    cookiesEnabled = true,
    fileUploadEnabled = true,
    fileDownloadEnabled = true,
    cacheMode = 'default',
    userAgent = '',
    versionName = '1.0.0',
    versionCode = 1,
    cloudflareCompat = true,
    webNotifications = true,
  } = req.body || {};

  if (!url || !appName) {
    return res.status(400).json({ error: 'url and appName are required' });
  }

  let safeUrl;
  try {
    safeUrl = (await assertSafeExternalUrl(url)).toString();
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const jobId = uuidv4();
  const logs = [`[${new Date().toLocaleTimeString()}] Build started: ${appName} (${packageName || 'auto'})`];
  const appendLog = (line) => {
    if (line && line.trim()) logs.push(line.trim());
  };

  try {
    appendLog(`[assets] Fetching application launcher icon...`);
    const iconBuffer = await templateEngine.downloadIcon(iconUrl);

    const result = await fastApkBuilder.buildInstantApk(
      {
        url: safeUrl,
        appName,
        packageName,
        description,
        themeColor,
        iconBuffer,
        iconBgColor,
        iconShape,
        statusBarColor,
        navigationBarColor,
        showToolbar,
        showStatusBar,
        showNavigationBar,
        splashEnabled,
        splashColor,
        splashDuration,
        offlineHeading,
        offlineDescription,
        offlineRetryText,
        permissions,
        enableWidget,
        enablePullToRefresh,
        enableImmersiveMode,
        enableDeepLinking,
        orientation,
        darkMode,
        backBehavior,
        externalLinks,
        allowedDomains,
        progressBar,
        offlinePage,
        keepScreenOn,
        pinchZoom,
        loadingColor,
        desktopMode,
        javascriptEnabled,
        domStorageEnabled,
        cookiesEnabled,
        fileUploadEnabled,
        fileDownloadEnabled,
        cacheMode,
        userAgent,
        versionName,
        versionCode,
        cloudflareCompat,
        webNotifications,
      },
      { onLog: appendLog }
    );

    const apkFilename = `${jobId}.apk`;
    const sizeInMb = (result.apkBuffer.length / (1024 * 1024)).toFixed(2) + ' MB';
    const apkName = `${result.appName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'app'}.apk`;
    const completedAt = new Date().toISOString();
    const isLocalUrl = isLocalHostHeader(req.get('host'));

    let downloadUrl = null;
    let qrCodeDataUrl = null;

    if (!IS_SERVERLESS) {
      try {
        const apkDir = path.join(__dirname, '../apks');
        if (!fs.existsSync(apkDir)) fs.mkdirSync(apkDir, { recursive: true });
        const finalApkPath = path.join(apkDir, apkFilename);
        fs.writeFileSync(finalApkPath, result.apkBuffer);
        downloadUrl = `/download/${apkFilename}`;

        try {
          const origin = `${req.protocol}://${req.get('host')}`;
          qrCodeDataUrl = await QRCode.toDataURL(`${origin}${downloadUrl}`, {
            width: 220,
            margin: 2,
            color: { dark: '#000000', light: '#ffffff' },
          });
        } catch { }

        historyStore.addBuild({
          jobId,
          appName: result.appName,
          packageName: result.packageName,
          versionName: result.versionName,
          versionCode: result.versionCode,
          url: safeUrl,
          themeColor,
          apkName,
          downloadUrl,
          apkPath: finalApkPath,
          apkSize: sizeInMb,
          certSha256: result.certSha256,
          signingVerified: true,
          elapsedMs: result.elapsedMs,
          logs,
          engine: 'instant',
          status: 'done',
          createdAt: Date.now(),
          completedAt,
        });
      } catch (diskErr) {
        console.warn('Non-fatal disk save warning:', diskErr.message);
      }
    }

    const metaPayload = {
      jobId,
      status: 'done',
      progress: 100,
      step: 'APK Ready for Installation!',
      appName: result.appName,
      packageName: result.packageName,
      versionName: result.versionName,
      versionCode: result.versionCode,
      apkName,
      apkSize: sizeInMb,
      elapsedMs: result.elapsedMs,
      completedAt,
      certSha256: result.certSha256,
      signingVerified: true,
      downloadUrl,
      qrCode: qrCodeDataUrl,
      isLocalUrl,
      logs,
    };

    if (req.query.format === 'binary') {
      const encodedMeta = Buffer.from(JSON.stringify(metaPayload), 'utf8').toString('base64');
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${apkName}"`);
      res.setHeader('X-LTA-Meta', encodedMeta);
      res.setHeader('Access-Control-Expose-Headers', 'X-LTA-Meta, Content-Disposition');
      return res.status(200).send(result.apkBuffer);
    }

    return res.json({
      ...metaPayload,
      apkBase64: result.apkBuffer.toString('base64'),
    });
  } catch (err) {
    console.error(`[${jobId}] Instant build failed:`, err);
    return res.status(500).json({ error: err.message, logs });
  }
});

// POST /api/build — Async job endpoint (Local Gradle SDK or Instant fallback)
router.post('/build', buildLimiter, async (req, res) => {
  const {
    url,
    appName,
    packageName,
    description = '',
    iconUrl,
    iconBgColor = null,
    iconShape = 'rounded',
    themeColor,
    statusBarColor = '',
    navigationBarColor = '#0C0D10',
    showToolbar = false,
    showStatusBar = true,
    showNavigationBar = true,
    splashEnabled = true,
    splashColor = '#0C0D10',
    splashDuration = 450,
    offlineHeading = '',
    offlineDescription = '',
    offlineRetryText = '',
    permissions,
    enableWidget = true,
    enablePullToRefresh = true,
    enableImmersiveMode = false,
    enableDeepLinking = true,
    orientation = 'auto',
    darkMode = 'off',
    backBehavior = 'history_exit',
    externalLinks = false,
    allowedDomains = '',
    progressBar = true,
    offlinePage = true,
    keepScreenOn = false,
    pinchZoom = true,
    loadingColor = false,
    desktopMode = false,
    javascriptEnabled = true,
    domStorageEnabled = true,
    cookiesEnabled = true,
    fileUploadEnabled = true,
    fileDownloadEnabled = true,
    cacheMode = 'default',
    userAgent = '',
    versionName = '1.0.0',
    versionCode = 1,
    cloudflareCompat = true,
    webNotifications = true,
    buildType = 'release',
    engine = 'instant',
  } = req.body || {};

  if (!url || !appName) {
    return res.status(400).json({ error: 'url and appName are required' });
  }

  let safeUrl;
  try {
    safeUrl = (await assertSafeExternalUrl(url)).toString();
  } catch (err) {
    return res.status(400).json({ error: err.message });
  }

  const jobId = uuidv4();
  const isLocalUrl = isLocalHostHeader(req.get('host'));
  const origin = `${req.protocol}://${req.get('host')}`;

  jobs[jobId] = {
    jobId,
    status: 'queued',
    step: 'Queued for build...',
    progress: 0,
    logs: [`[${new Date().toLocaleTimeString()}] Build queued: ${appName}`],
    apkPath: null,
    downloadUrl: null,
    qrCode: null,
    error: null,
    createdAt: Date.now(),
    isLocalUrl,
    versionName,
    versionCode,
    config: { url: safeUrl, appName, packageName, themeColor, enableWidget, enablePullToRefresh, enableImmersiveMode, buildType, engine },
  };

  res.json({ jobId, status: 'queued' });

  runBuild(jobId, {
    url: safeUrl,
    appName,
    packageName,
    description,
    iconUrl,
    iconBgColor,
    iconShape,
    themeColor,
    statusBarColor,
    navigationBarColor,
    showToolbar,
    showStatusBar,
    showNavigationBar,
    splashEnabled,
    splashColor,
    splashDuration,
    offlineHeading,
    offlineDescription,
    offlineRetryText,
    permissions,
    enableWidget,
    enablePullToRefresh,
    enableImmersiveMode,
    enableDeepLinking,
    orientation,
    darkMode,
    backBehavior,
    externalLinks,
    allowedDomains,
    progressBar,
    offlinePage,
    keepScreenOn,
    pinchZoom,
    loadingColor,
    desktopMode,
    javascriptEnabled,
    domStorageEnabled,
    cookiesEnabled,
    fileUploadEnabled,
    fileDownloadEnabled,
    cacheMode,
    userAgent,
    versionName,
    versionCode,
    cloudflareCompat,
    webNotifications,
    buildType,
    engine,
    origin,
  }).catch((err) => {
    console.error(`Build ${jobId} failed:`, err);
    jobs[jobId].status = 'failed';
    jobs[jobId].error = err.message;
    jobs[jobId].step = 'Build failed: ' + err.message;
    jobs[jobId].logs.push(`[ERROR] ${err.message}`);
  });
});

// GET /api/status/:jobId
router.get('/status/:jobId', (req, res) => {
  const job = jobs[req.params.jobId];
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

async function runBuild(jobId, config) {
  const job = jobs[jobId];

  function appendLog(line) {
    if (!line) return;
    const clean = line.trim();
    if (clean) {
      job.logs.push(clean);
      if (job.logs.length > 500) job.logs.shift();
    }
  }

  function setStep(step, progress) {
    job.step = step;
    job.progress = progress;
    job.status = 'building';
    appendLog(`[${new Date().toLocaleTimeString()}] ${step}`);
  }

  try {
    setStep('Fetching & preparing application assets...', 15);
    const iconBuffer = await templateEngine.downloadIcon(config.iconUrl);

    const apkDir = path.join(__dirname, '../apks');
    if (!fs.existsSync(apkDir)) fs.mkdirSync(apkDir, { recursive: true });
    const apkFilename = `${jobId}.apk`;
    const finalApkPath = path.join(apkDir, apkFilename);

    if (config.engine !== 'gradle' && fastApkBuilder.isPrebuiltTemplateReady()) {
      setStep('Patching binary manifest, resources & v2 signature...', 55);
      const res = await fastApkBuilder.buildInstantApk(
        { ...config, iconBuffer },
        { onLog: appendLog }
      );
      fs.writeFileSync(finalApkPath, res.apkBuffer);
      job.certSha256 = res.certSha256;
      job.signingVerified = true;
    } else {
      setStep('Validating website availability & SSL...', 25);
      await templateEngine.validateUrl(config.url);

      setStep('Generating native Android project scaffold...', 35);
      const buildDir = await templateEngine.copyTemplate(jobId);

      setStep('Injecting permissions, widgets, and WebView engine...', 50);
      await templateEngine.applyConfig(buildDir, { ...config, iconBuffer });

      setStep('Compiling native APK with Android Gradle...', 65);
      const builtPath = await gradleBuilder.build(buildDir, jobId, {
        buildType: config.buildType || 'release',
        onLog: appendLog,
      });
      fs.copyFileSync(builtPath, finalApkPath);

      setTimeout(() => {
        try { fs.rmSync(buildDir, { recursive: true, force: true }); } catch { }
      }, 15 * 60 * 1000);
    }

    setStep('Packaging & generating QR installation code...', 90);
    const stat = fs.statSync(finalApkPath);
    const sizeInMb = (stat.size / (1024 * 1024)).toFixed(2) + ' MB';
    const downloadUrl = `/download/${apkFilename}`;

    let qrCodeDataUrl = null;
    try {
      const fullUrl = config.origin ? `${config.origin}${downloadUrl}` : downloadUrl;
      qrCodeDataUrl = await QRCode.toDataURL(fullUrl, {
        width: 220,
        margin: 2,
        color: { dark: '#000000', light: '#ffffff' },
      });
    } catch { }

    const completedAt = new Date().toISOString();
    job.status = 'done';
    job.step = 'APK Ready for Installation!';
    job.progress = 100;
    job.apkPath = finalApkPath;
    job.downloadUrl = downloadUrl;
    job.apkName = `${(config.appName || 'app').replace(/[^a-zA-Z0-9._-]/g, '_')}.apk`;
    job.apkSize = sizeInMb;
    job.qrCode = qrCodeDataUrl;
    job.completedAt = completedAt;
    job.elapsedMs = Date.now() - job.createdAt;
    appendLog(`[${new Date().toLocaleTimeString()}] Build successful! APK size: ${sizeInMb}`);

    historyStore.addBuild({
      jobId,
      appName: config.appName,
      packageName: config.packageName,
      versionName: config.versionName,
      versionCode: config.versionCode,
      url: config.url,
      themeColor: config.themeColor,
      apkName: job.apkName,
      downloadUrl,
      apkPath: finalApkPath,
      apkSize: sizeInMb,
      certSha256: job.certSha256,
      signingVerified: !!job.signingVerified,
      elapsedMs: job.elapsedMs,
      logs: job.logs,
      engine: config.engine || 'instant',
      status: 'done',
      createdAt: job.createdAt,
      completedAt,
    });
  } catch (err) {
    console.error(`[${jobId}] Build failed:`, err.message);
    job.status = 'failed';
    job.error = err.message;
    job.step = 'Build failed: ' + err.message;
    job.completedAt = new Date().toISOString();
    appendLog(`[BUILD FAILED] ${err.message}`);

    historyStore.addBuild({
      jobId,
      appName: config.appName,
      packageName: config.packageName,
      versionName: config.versionName,
      versionCode: config.versionCode,
      url: config.url,
      themeColor: config.themeColor,
      logs: job.logs,
      status: 'failed',
      error: err.message,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
    });
  }
}

module.exports = router;
