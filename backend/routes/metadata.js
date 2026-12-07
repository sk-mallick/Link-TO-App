const express = require('express');
const router = express.Router();
const { analyzeWebsite } = require('../services/analyzer');
const { generateCompatibilityReport } = require('../services/compatibility');
const { assertSafeExternalUrl, createRateLimiter } = require('../utils/urlValidator');

const metadataLimiter = createRateLimiter({ windowMs: 60000, max: 35 });

// GET /api/metadata?url=https://example.com
router.get('/', metadataLimiter, async (req, res) => {
  const { url } = req.query;

  if (!url) {
    return res.status(400).json({ error: 'Website URL is required' });
  }

  try {
    const safeParsed = await assertSafeExternalUrl(url);
    const analysis = await analyzeWebsite(safeParsed.href);
    const compatibility = generateCompatibilityReport(analysis);

    res.json({
      url: analysis.url,
      title: analysis.meta.title,
      appName: analysis.meta.appName,
      packageName: analysis.meta.packageName,
      description: analysis.meta.description,
      favicon: analysis.meta.favicon,
      allIcons: analysis.meta.allIcons,
      themeColor: analysis.meta.themeColor,
      statusCode: analysis.statusCode,
      embedding: analysis.embedding,
      tech: analysis.tech,
      mobile: analysis.mobile,
      pwa: analysis.pwa,
      capabilities: analysis.capabilities,
      formsAndAuth: analysis.formsAndAuth,
      security: analysis.security,
      permissions: analysis.permissions,
      compatibility,
    });
  } catch (err) {
    console.error('Website analysis error:', err.message);
    const isValidation = /protocol|resolve|private|Local|valid website/i.test(err.message);
    res.status(isValidation ? 400 : 502).json({ error: err.message });
  }
});

module.exports = router;
