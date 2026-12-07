const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');

const templateEngine = require('../services/templateEngine');
const gradleBuilder = require('../services/gradleBuilder');
const fastApkBuilder = require('../services/fastApkBuilder');
const { SigningKey, getOrCreateDefaultSigningKey } = require('../services/apkSigningKey');
const historyStore = require('../services/historyStore');

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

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

// POST /api/signing-key/generate
router.post('/signing-key/generate', (req, res) => {
  try {
    const key = SigningKey.generate('LinkToApp');
    res.json(key.toJSON());
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate signing key: ' + err.message });
  }
});

// POST /api/signing-key/inspect
router.post('/signing-key/inspect', (req, res) => {
  try {
    const { signingKey } = req.body || {};
    const key = SigningKey.fromJSON(signingKey);
    res.json({
      valid: true,
      sha256: key.certificateSha256,
      cert: key.certificateDer.toString('base64'),
    });
  } catch (err) {
    res.status(400).json({ valid: false, error: err.message });
  }
});

// POST /api/build-instant — Atomic <1s pure-Node APK generation (Vercel & Local compatible)
router.post('/build-instant', async (req, res) => {
  const {
    url,
    appName,
    packageName,
    iconUrl,
    themeColor,
    permissions,
    enableWidget = true,
    enablePullToRefresh = true,
    enableImmersiveMode = false,
    enableDeepLinking = true,
    orientation = 'auto',
    darkMode = 'off',
    externalLinks = false,
    progressBar = true,
    offlinePage = true,
    keepScreenOn = false,
    pinchZoom = true,
    loadingColor = false,
    desktopMode = false,
    userAgent = '',
    versionName = '1.0.0',
    signingKey = null,
  } = req.body || {};

  if (!url || !appName) {
    return res.status(400).json({ error: 'url and appName are required' });
  }

  const jobId = uuidv4();
  const logs = [`[${new Date().toLocaleTimeString()}] Instant Binary Engine started: ${appName}`];
  const appendLog = (line) => {
    if (line && line.trim()) logs.push(line.trim());
  };

  try {
    appendLog(`[InstantBuilder] Downloading application launcher icon...`);
    const iconBuffer = await templateEngine.downloadIcon(iconUrl);

    const result = await fastApkBuilder.buildInstantApk(
      {
        url,
        appName,
        packageName,
        themeColor,
        iconBuffer,
        permissions,
        enableWidget,
        enablePullToRefresh,
        enableImmersiveMode,
        enableDeepLinking,
        orientation,
        darkMode,
        externalLinks,
        progressBar,
        offlinePage,
        keepScreenOn,
        pinchZoom,
        loadingColor,
        desktopMode,
        userAgent,
        versionName,
      },
      {
        onLog: appendLog,
        signingKeyJson: signingKey || null,
      }
    );

    const apkFilename = `${jobId}.apk`;
    const sizeInMb = (result.apkBuffer.length / (1024 * 1024)).toFixed(2) + ' MB';
    const apkName = `${result.appName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'app'}.apk`;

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
          url,
          themeColor,
          apkName,
          downloadUrl,
          apkPath: finalApkPath,
          apkSize: sizeInMb,
          certSha256: result.certSha256,
          engine: 'instant',
          status: 'done',
          createdAt: Date.now(),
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
      apkName,
      apkSize: sizeInMb,
      elapsedMs: result.elapsedMs,
      certSha256: result.certSha256,
      downloadUrl,
      qrCode: qrCodeDataUrl,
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
router.post('/build', async (req, res) => {
  const {
    url,
    appName,
    packageName,
    iconUrl,
    themeColor,
    permissions,
    enableWidget = true,
    enablePullToRefresh = true,
    enableImmersiveMode = false,
    enableDeepLinking = true,
    orientation = 'auto',
    darkMode = 'off',
    externalLinks = false,
    progressBar = true,
    offlinePage = true,
    keepScreenOn = false,
    pinchZoom = true,
    loadingColor = false,
    desktopMode = false,
    userAgent = '',
    versionName = '1.0.0',
    buildType = 'debug',
    engine = 'instant',
    signingKey = null,
  } = req.body;

  if (!url || !appName) {
    return res.status(400).json({ error: 'url and appName are required' });
  }

  const jobId = uuidv4();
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
    config: { url, appName, packageName, themeColor, enableWidget, enablePullToRefresh, enableImmersiveMode, buildType, engine },
  };

  res.json({ jobId, status: 'queued' });

  runBuild(jobId, {
    url,
    appName,
    packageName,
    iconUrl,
    themeColor,
    permissions,
    enableWidget,
    enablePullToRefresh,
    enableImmersiveMode,
    enableDeepLinking,
    orientation,
    darkMode,
    externalLinks,
    progressBar,
    offlinePage,
    keepScreenOn,
    pinchZoom,
    loadingColor,
    desktopMode,
    userAgent,
    versionName,
    buildType,
    engine,
    signingKey,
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
        { onLog: appendLog, signingKeyJson: config.signingKey || null }
      );
      fs.writeFileSync(finalApkPath, res.apkBuffer);
      job.certSha256 = res.certSha256;
    } else {
      setStep('Validating website availability & SSL...', 25);
      await templateEngine.validateUrl(config.url);

      setStep('Generating native Android project scaffold...', 35);
      const buildDir = await templateEngine.copyTemplate(jobId);

      setStep('Injecting permissions, widgets, and WebView engine...', 50);
      await templateEngine.applyConfig(buildDir, { ...config, iconBuffer });

      setStep('Compiling native APK with Android Gradle...', 65);
      const builtPath = await gradleBuilder.build(buildDir, jobId, {
        buildType: config.buildType || 'debug',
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
      qrCodeDataUrl = await QRCode.toDataURL(downloadUrl, {
        width: 220,
        margin: 2,
        color: { dark: '#000000', light: '#ffffff' },
      });
    } catch { }

    job.status = 'done';
    job.step = 'APK Ready for Installation!';
    job.progress = 100;
    job.apkPath = finalApkPath;
    job.downloadUrl = downloadUrl;
    job.apkName = `${(config.appName || 'app').replace(/[^a-zA-Z0-9]/g, '_')}.apk`;
    job.apkSize = sizeInMb;
    job.qrCode = qrCodeDataUrl;
    appendLog(`[${new Date().toLocaleTimeString()}] Build successful! APK size: ${sizeInMb}`);

    historyStore.addBuild({
      jobId,
      appName: config.appName,
      packageName: config.packageName,
      url: config.url,
      themeColor: config.themeColor,
      apkName: job.apkName,
      downloadUrl,
      apkPath: finalApkPath,
      apkSize: sizeInMb,
      certSha256: job.certSha256,
      engine: config.engine || 'instant',
      status: 'done',
      createdAt: Date.now(),
    });
  } catch (err) {
    console.error(`[${jobId}] Build failed:`, err.message);
    job.status = 'failed';
    job.error = err.message;
    job.step = 'Build failed: ' + err.message;
    appendLog(`[BUILD FAILED] ${err.message}`);

    historyStore.addBuild({
      jobId,
      appName: config.appName,
      packageName: config.packageName,
      url: config.url,
      themeColor: config.themeColor,
      status: 'failed',
      error: err.message,
      createdAt: Date.now(),
    });
  }
}

module.exports = router;
