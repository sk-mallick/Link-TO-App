/**
 * Website-to-APK Diagnostic & Compatibility Engine
 * Evaluates inspected website signals into 11 transparent diagnostic categories.
 */
function generateCompatibilityReport(analysis) {
  const {
    url = '',
    statusCode = 200,
    meta = {},
    embedding = {},
    mobile = {},
    pwa = {},
    capabilities = {},
    formsAndAuth = {},
    security = {},
  } = analysis || {};

  const checks = [];

  // 1. HTTPS Security
  checks.push({
    id: 'https_security',
    category: 'HTTPS Security',
    status: security.isHttps ? 'Passed' : 'Warning',
    verificationScope: 'automated',
    evidence: security.isHttps
      ? `TLS active${security.hsts ? ' with HSTS header' : ''}`
      : 'Plain HTTP origin detected (usesCleartextTraffic enabled)',
    explanation: security.isHttps
      ? 'Traffic is encrypted over HTTPS, which meets modern Android WebView security defaults.'
      : 'The website URL uses unencrypted HTTP instead of HTTPS. Sensitive login or form data could be intercepted.',
    recommendation: security.isHttps
      ? 'Keep TLS certificates renewed and avoid mixed HTTP subresources.'
      : 'Serve the site over HTTPS to satisfy Play Store requirements and unlock camera/geolocation APIs.',
  });

  // 2. Mobile Responsiveness
  const hasViewport = Boolean(mobile.hasViewportMeta);
  const mobileScore = typeof mobile.score === 'number' ? mobile.score : 80;
  checks.push({
    id: 'mobile_responsiveness',
    category: 'Mobile Responsiveness',
    status: mobile.isResponsive ? 'Passed' : hasViewport ? 'Warning' : 'Failed',
    verificationScope: 'automated',
    evidence: mobile.summary || `Responsive score ${mobileScore}/100`,
    explanation: mobile.isResponsive
      ? 'Responsive viewport configuration detected on the document.'
      : hasViewport
        ? 'Viewport tag is present, but mobile layout heuristics detected potential scaling issues.'
        : 'Missing <meta name="viewport"> tag. Pages may render zoomed-out as desktop layouts on phones.',
    recommendation: mobile.isResponsive
      ? 'Verify sticky toolbars and input zoom behavior inside the live phone preview.'
      : 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> to your HTML head.',
  });

  // 3. Website Availability
  const available = statusCode >= 200 && statusCode < 400;
  checks.push({
    id: 'website_availability',
    category: 'Website Availability',
    status: available ? 'Passed' : statusCode === 403 || statusCode === 429 ? 'Warning' : 'Failed',
    verificationScope: 'automated',
    evidence: `HTTP ${statusCode} from server analysis fetch`,
    explanation: available
      ? `The server responded with HTTP ${statusCode} during automated inspection.`
      : `The initial document request returned HTTP ${statusCode}, which may indicate access restrictions or downtime.`,
    recommendation: available
      ? 'Ensure public landing routes remain accessible without blocking mobile User-Agents.'
      : 'Verify the URL is publicly reachable and does not reject mobile WebView traffic.',
  });

  // 4. Web App Manifest
  checks.push({
    id: 'web_app_manifest',
    category: 'Web App Manifest',
    status: pwa.hasManifest ? 'Passed' : 'Warning',
    verificationScope: 'automated',
    evidence: pwa.hasManifest
      ? `Manifest found (${pwa.manifestDetails?.name || 'valid JSON'})`
      : 'No <link rel="manifest"> detected',
    explanation: pwa.hasManifest
      ? 'A Web App Manifest was discovered and used to enrich branding metadata.'
      : 'No manifest file was detected; LinkToApp used standard HTML title and meta tags instead.',
    recommendation: pwa.hasManifest
      ? 'Confirm display mode and icons in the Appearance step.'
      : 'Adding a manifest.json with 512x512 icons improves automatic brand extraction.',
  });

  // 5. Website Icon
  const hasExtractedIcon = Boolean(meta.iconBase64 || meta.favicon);
  checks.push({
    id: 'website_icon',
    category: 'Website Icon',
    status: hasExtractedIcon ? 'Passed' : 'Warning',
    verificationScope: 'automated',
    evidence: hasExtractedIcon
      ? `Extracted ${meta.iconBase64 ? 'embedded raster image' : 'icon URL'}`
      : 'No icon image could be fetched',
    explanation: hasExtractedIcon
      ? 'A website icon was retrieved and is ready for Android mipmap launcher scaling.'
      : 'No reachable icon was found; a generated monogram icon will be used unless you upload one.',
    recommendation: hasExtractedIcon
      ? 'Use the Icon Editor to adjust crop zoom, shape, or background fill if needed.'
      : 'Upload a square 512x512 PNG or WebP icon in the Appearance step for crisp launcher branding.',
  });

  // 6. WebView Compatibility Indicators
  const socialWarning = Boolean(formsAndAuth.socialAuth?.google || formsAndAuth.socialAuth?.apple);
  checks.push({
    id: 'webview_compatibility',
    category: 'WebView Compatibility',
    status: socialWarning ? 'Warning' : 'Not Tested',
    verificationScope: 'requires_device_testing',
    evidence: socialWarning
      ? 'Google/Apple OAuth pattern detected in markup'
      : 'Static DOM check complete; live JS/session execution requires on-device test',
    explanation: socialWarning
      ? 'Embedded OAuth providers (such as Google Sign-In) often block standard WebView agents unless Custom Tabs or stripped UA rules apply.'
      : 'Static HTML inspection cannot execute multi-step client hydration, checkout flows, or third-party scripts.',
    recommendation: socialWarning
      ? 'Keep Cloudflare / OAuth User-Agent compatibility enabled and test sign-in directly on an Android device.'
      : 'Install the built APK on an Android device to verify login, SPA routing, and keyboard resize behavior.',
  });

  // 7. Storage Requirements
  checks.push({
    id: 'storage_requirements',
    category: 'Storage Requirements',
    status: pwa.hasServiceWorker ? 'Passed' : 'Not Tested',
    verificationScope: pwa.hasServiceWorker ? 'automated' : 'requires_device_testing',
    evidence: pwa.hasServiceWorker
      ? 'Service Worker registration detected + DOM Storage/Cookies supported'
      : 'DOM Storage, Cookies & HTTP Cache enabled in APK config (runtime usage unverified)',
    explanation: pwa.hasServiceWorker
      ? 'The site registers a Service Worker alongside standard browser storage APIs.'
      : 'The generated Android WebView supports localStorage, IndexedDB, and cookies, but actual quota usage depends on runtime scripts.',
    recommendation: 'Verify login session persistence and offline caching under Settings -> WebView -> Cache & Storage.',
  });

  // 8. External Navigation
  const extCount = formsAndAuth.externalDomainsCount || 0;
  checks.push({
    id: 'external_navigation',
    category: 'External Navigation',
    status: extCount > 0 ? 'Warning' : 'Passed',
    verificationScope: 'automated',
    evidence: extCount > 0
      ? `${extCount} third-party domain link(s) detected (${(formsAndAuth.sampleExternalDomains || []).slice(0, 3).join(', ')})`
      : 'No external third-party outbound links detected on entry page',
    explanation: extCount > 0
      ? 'Links pointing outside the primary domain were detected in the page HTML.'
      : 'Navigation on the scanned document stays within the primary origin.',
    recommendation: extCount > 0
      ? 'Review "Open External Links in Browser" and "Allowed Navigation Domains" in Settings -> WebView & Advanced.'
      : 'Configure Allowed Domains in Settings if your login flow redirects to an auth subdomain.',
  });

  // 9. Media Requirements
  const needsMedia = Boolean(capabilities.camera || capabilities.microphone || capabilities.location);
  checks.push({
    id: 'media_requirements',
    category: 'Media & Sensor Requirements',
    status: needsMedia ? 'Warning' : 'Not Tested',
    verificationScope: 'requires_device_testing',
    evidence: needsMedia
      ? [capabilities.camera && 'Camera', capabilities.microphone && 'Microphone', capabilities.location && 'GPS'].filter(Boolean).join(', ') + ' API references detected'
      : 'No explicit camera/mic/GPS API markers in initial HTML; video playback untested on device',
    explanation: needsMedia
      ? 'References to hardware sensors or media capture were found in the HTML payload.'
      : 'HTML5 video, WebRTC, and runtime permission prompts depend on user actions inside the Android WebView.',
    recommendation: needsMedia
      ? 'Ensure matching permissions are enabled in Settings -> Permissions and test prompts on Android 13/14.'
      : 'Leave unused hardware permissions disabled unless your app explicitly invokes them.',
  });

  // 10. File Upload & Download Requirements
  const hasFiles = Boolean(capabilities.fileUpload || capabilities.fileDownload);
  checks.push({
    id: 'file_transfer',
    category: 'File Upload & Download',
    status: hasFiles ? 'Passed' : 'Not Tested',
    verificationScope: hasFiles ? 'automated' : 'requires_device_testing',
    evidence: hasFiles
      ? `${capabilities.fileUpload ? 'File input' : ''}${capabilities.fileUpload && capabilities.fileDownload ? ' & ' : ''}${capabilities.fileDownload ? `${capabilities.downloadCount || 1} download link(s)` : ''} found`
      : 'No file inputs or download links found on entry page',
    explanation: hasFiles
      ? 'File inputs or downloadable asset links were detected and map to the APK WebChromeClient and DownloadManager handlers.'
      : 'Runtime file pickers or blob downloads triggered after sign-in cannot be observed from the landing HTML alone.',
    recommendation: 'Toggle File Upload / File Download handlers under Settings -> WebView to match your app requirements.',
  });

  // 11. Preview Embedding Support
  const embedAllowed = embedding.embeddable !== false;
  checks.push({
    id: 'preview_embedding',
    category: 'Preview Embedding Support',
    status: embedAllowed ? 'Passed' : 'Warning',
    verificationScope: 'automated',
    evidence: embedAllowed
      ? 'No X-Frame-Options or restrictive CSP frame-ancestors header found'
      : (embedding.header || 'Frame embedding restricted by remote security policy'),
    explanation: embedAllowed
      ? 'The live browser preview iframe can render this origin without header-level frame restrictions.'
      : `${embedding.reason || 'Security headers restrict browser iframe embedding.'} Note: this restriction applies only to browser iframes — the compiled Android WebView APK loads the site directly.`,
    recommendation: embedAllowed
      ? 'Inspect visual layout across Portrait, Landscape, and Dark modes in the right-hand preview.'
      : 'Use "Open Website" in the preview pane to inspect the site directly; compiled APK builds are unaffected.',
  });

  const summary = {
    total: checks.length,
    passed: checks.filter((c) => c.status === 'Passed').length,
    warning: checks.filter((c) => c.status === 'Warning').length,
    failed: checks.filter((c) => c.status === 'Failed').length,
    notTested: checks.filter((c) => c.status === 'Not Tested').length,
  };

  // Derive legacy classification arrays succinctly for backwards compatibility
  const fullySupported = checks.filter((c) => c.status === 'Passed').map((c) => ({
    feature: c.category,
    status: c.status,
    detail: c.explanation,
  }));
  const nativeIntegrated = [];
  const requiresConfig = checks.filter((c) => c.status === 'Warning').map((c) => ({
    feature: c.category,
    status: c.status,
    requirement: c.evidence,
    detail: c.recommendation,
  }));
  const partiallySupported = checks.filter((c) => c.status === 'Not Tested').map((c) => ({
    feature: c.category,
    status: c.status,
    detail: c.explanation,
  }));
  const unsupported = checks.filter((c) => c.status === 'Failed').map((c) => ({
    feature: c.category,
    status: c.status,
    detail: c.explanation,
  }));

  return {
    url,
    checks,
    summary,
    overallScore: mobileScore,
    overallGrade: mobile.grade || (mobileScore >= 85 ? 'A' : mobileScore >= 70 ? 'B' : 'C'),
    fullySupported,
    nativeIntegrated,
    requiresConfig,
    partiallySupported,
    unsupported,
  };
}

module.exports = { generateCompatibilityReport };
