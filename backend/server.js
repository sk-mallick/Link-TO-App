const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const os = require('os');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const metadataRouter = require('./routes/metadata');
const buildRouter = require('./routes/build');
const proxyRouter = require('./routes/proxy');
const historyRouter = require('./routes/history');

const app = express();
const PORT = process.env.PORT || 3001;
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

// Ensure build/apk/data directories exist cleanly without failing on read-only serverless FS
const BUILD_DIR = IS_SERVERLESS ? path.join(os.tmpdir(), 'lta-builds') : path.join(__dirname, 'builds');
const APK_DIR = IS_SERVERLESS ? path.join(os.tmpdir(), 'lta-apks') : path.join(__dirname, 'apks');
const DATA_DIR = IS_SERVERLESS ? path.join(os.tmpdir(), 'lta-data') : path.join(__dirname, 'data');

[BUILD_DIR, APK_DIR, DATA_DIR].forEach((d) => {
  try {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  } catch { }
});

app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Serve frontend static assets
app.use(express.static(path.join(__dirname, '../frontend')));

// API routes
app.use('/api/metadata', metadataRouter);
app.use('/api/proxy', proxyRouter);
app.use('/api/history', historyRouter);
app.use('/api', buildRouter);

// Serve APKs for direct download (when stored on local disk)
app.use('/download', express.static(APK_DIR));

// Catch-all route to serve SPA
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// Start server only when executed directly (not when imported by Vercel serverless)
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`\n🚀 LinkToApp Studio Server running at http://localhost:${PORT}`);
    console.log(`   Mode:        Instant Binary APK Engine (<1s) + Local Gradle Fallback`);
    console.log(`   Android SDK: ${process.env.ANDROID_HOME || 'Not configured (Binary Engine Active)'}\n`);
  });
}

module.exports = app;
