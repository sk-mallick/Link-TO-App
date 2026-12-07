// ── STORAGE KEYS ──────────────────────────────────────────────
const LS_SIGNING_KEY = 'lta_signing_key_v1';
const LS_MY_APPS = 'lta_my_apps_v1';

// ── APPLICATION STATE ─────────────────────────────────────────
const state = {
  url: '',
  appName: 'My App',
  packageName: 'com.webtoapp.myapp',
  favicon: '',
  themeColor: '#6C63FF',
  description: '',
  customIconBase64: null,
  analysis: null,
  permissions: [],

  // App & Native Settings
  engine: 'instant',
  versionName: '1.0.0',
  orientation: 'auto',
  darkMode: 'off',
  enableWidget: true,
  enablePullToRefresh: true,
  enableImmersive: false,
  externalLinks: false,
  offlinePage: true,
  pinchZoom: true,
  loadingColor: false,
  keepScreenOn: false,
  desktopMode: false,
  cloudflareCompat: true,
  enableDeepLink: true,
  userAgent: '',

  // Runtime / Engine / Key state
  engineInfo: { instantAvailable: true, gradleAvailable: false, isServerless: false },
  signingKey: null,
  activeBlobUrl: null,
  jobId: null,
  pollTimer: null,
  debounceTimer: null,
};

// ── DOM READY ──────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initClock();
  onThemeColorChange(state.themeColor, false);
  setupPhoneViewportScale();
  setupUrlListeners();
  fetchEngineInfo();
  initSigningKey();
  loadHistoryCounter();
});

function setupPhoneViewportScale() {
  const screenArea = document.getElementById('phoneScreenArea');
  const frame = document.getElementById('phoneIframe');
  if (!screenArea || !frame) return;

  const LOGICAL_WIDTH = 375;
  const sync = () => {
    const rect = screenArea.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scale = rect.width / LOGICAL_WIDTH;
    frame.style.width = `${LOGICAL_WIDTH}px`;
    frame.style.height = `${Math.ceil(rect.height / scale)}px`;
    frame.style.transform = `scale(${scale})`;
  };

  sync();
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(sync).observe(screenArea);
  }
  window.addEventListener('resize', sync);
  frame.dataset.hasScaler = '1';
  frame._syncScale = sync;
}

function initClock() {
  const clock = document.getElementById('phoneClock');
  if (!clock) return;
  const update = () => {
    const d = new Date();
    clock.textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  };
  update();
  setInterval(update, 30000);
}

async function fetchEngineInfo() {
  try {
    const res = await fetch('/api/engine-info');
    if (!res.ok) return;
    const info = await res.json();
    state.engineInfo = info;

    const badge = document.getElementById('engineStatusText');
    if (badge && info.instantAvailable) {
      badge.textContent = 'Instant Binary Engine • APK v2';
    }
  } catch { }
}

// ── SIGNING KEY MANAGEMENT (PERSISTENT CLIENT STORAGE) ─────────
async function initSigningKey() {
  try {
    const saved = localStorage.getItem(LS_SIGNING_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && parsed.privateKeyPem && parsed.cert) {
        state.signingKey = parsed;
        updateKeyModalUi();
        return;
      }
    }
  } catch { }

  // Generate fresh RSA-2048 key automatically on first visit
  await generateAndSaveNewKey(false);
}

async function generateAndSaveNewKey(notify = true) {
  try {
    const res = await fetch('/api/signing-key/generate', { method: 'POST' });
    if (!res.ok) return;
    const keyJson = await res.json();
    state.signingKey = keyJson;
    localStorage.setItem(LS_SIGNING_KEY, JSON.stringify(keyJson));
    updateKeyModalUi();
    if (notify) alert('New RSA-2048 signing key generated and saved locally.');
  } catch { }
}

function updateKeyModalUi() {
  const box = document.getElementById('keyFingerprintBox');
  if (!box) return;
  box.textContent = state.signingKey && state.signingKey.sha256
    ? state.signingKey.sha256
    : 'No local signing key loaded';
}

function openKeyModal() {
  updateKeyModalUi();
  document.getElementById('keyModal').classList.remove('hidden');
}

function closeKeyModal() {
  document.getElementById('keyModal').classList.add('hidden');
}

function backupSigningKey() {
  if (!state.signingKey) return;
  const blob = new Blob([JSON.stringify(state.signingKey, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'linktoapp-signing-key.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function triggerKeyRestore() {
  document.getElementById('keyRestoreInput').click();
}

function handleKeyRestoreFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const json = JSON.parse(e.target.result);
      const res = await fetch('/api/signing-key/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signingKey: json }),
      });
      const check = await res.json();
      if (!res.ok || !check.valid) throw new Error(check.error || 'Invalid key file');
      json.sha256 = check.sha256;
      state.signingKey = json;
      localStorage.setItem(LS_SIGNING_KEY, JSON.stringify(json));
      updateKeyModalUi();
      alert('Signing key restored! SHA-256: ' + check.sha256.substring(0, 23) + '...');
    } catch (err) {
      alert('Could not restore signing key: ' + err.message);
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

async function regenerateSigningKey() {
  if (!confirm('Generate a brand-new signing key? Apps previously built with your old key cannot update in place unless you restore the old key.')) {
    return;
  }
  await generateAndSaveNewKey(true);
}

// ── AUTOMATED SCRAPING ON PASTE & INPUT ────────────────────────
function setupUrlListeners() {
  const input = document.getElementById('urlInput');
  const clearBtn = document.getElementById('clearBtn');

  input.addEventListener('paste', () => {
    setTimeout(() => {
      const pasted = input.value.trim();
      if (pasted) {
        clearBtn.classList.remove('hidden');
        scrapeAndPopulate(pasted);
      }
    }, 20);
  });

  input.addEventListener('input', () => {
    clearTimeout(state.debounceTimer);
    const val = input.value.trim();
    clearBtn.classList.toggle('hidden', val.length === 0);

    if (val.length >= 5 && val.includes('.')) {
      state.debounceTimer = setTimeout(() => scrapeAndPopulate(val), 650);
    }
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      clearTimeout(state.debounceTimer);
      const val = input.value.trim();
      if (val) scrapeAndPopulate(val);
    }
  });
}

function clearInput() {
  const input = document.getElementById('urlInput');
  input.value = '';
  document.getElementById('clearBtn').classList.add('hidden');
  resetScrapeIndicator();
  input.focus();
}

function loadSample(url) {
  const input = document.getElementById('urlInput');
  input.value = url.replace(/^https?:\/\//, '');
  document.getElementById('clearBtn').classList.remove('hidden');
  scrapeAndPopulate(url);
}

// ── CORE SCRAPER FUNCTION ──────────────────────────────────────
async function scrapeAndPopulate(rawUrl, preserveOverrides = null) {
  let target = rawUrl.trim();
  if (!/^https?:\/\//i.test(target)) {
    target = 'https://' + target;
  }

  showUrlError(null);
  setScrapingState('scraping', 'Auto-scraping...');

  try {
    const res = await fetch(`/api/metadata?url=${encodeURIComponent(target)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to inspect website');

    state.url = data.url;
    state.appName = (preserveOverrides && preserveOverrides.appName) || data.appName || 'My App';
    state.packageName = (preserveOverrides && preserveOverrides.packageName) || data.packageName || 'com.webtoapp.myapp';
    state.favicon = data.favicon || '';
    state.themeColor = (preserveOverrides && preserveOverrides.themeColor) || data.themeColor || '#6C63FF';
    state.description = data.description || '';
    state.customIconBase64 = (preserveOverrides && preserveOverrides.customIconBase64) || null;
    state.analysis = data;
    state.permissions = data.permissions || [];

    updateAppDetailsCard({
      ...data,
      appName: state.appName,
      packageName: state.packageName,
      themeColor: state.themeColor,
      favicon: state.customIconBase64 || state.favicon,
    });
    loadPhoneSandbox(data.url);
    setScrapingState('done', 'Scraped ✓');
  } catch (err) {
    setScrapingState('error', 'Scrape failed');
    showUrlError(err.message);
  }
}

function setScrapingState(status, text) {
  const indicator = document.getElementById('scrapeStatusIndicator');
  const spinner = document.getElementById('scrapeSpinner');
  const textEl = document.getElementById('scrapeStatusText');
  textEl.textContent = text;

  if (status === 'scraping') {
    spinner.classList.remove('hidden');
    indicator.classList.remove('scraped');
  } else if (status === 'done') {
    spinner.classList.add('hidden');
    indicator.classList.add('scraped');
  } else {
    spinner.classList.add('hidden');
    indicator.classList.remove('scraped');
  }
}

function resetScrapeIndicator() {
  document.getElementById('scrapeSpinner').classList.add('hidden');
  document.getElementById('scrapeStatusIndicator').classList.remove('scraped');
  document.getElementById('scrapeStatusText').textContent = 'Ready';
}

function showUrlError(msg) {
  const el = document.getElementById('urlErrorBar');
  if (msg) {
    el.textContent = msg;
    el.classList.remove('hidden');
  } else {
    el.classList.add('hidden');
  }
}

// ── POPULATE APP DETAILS CARD ──────────────────────────────────
function updateAppDetailsCard(data) {
  document.getElementById('appNameInput').value = data.appName;
  document.getElementById('appUrlDisplay').textContent = data.url;
  document.getElementById('appPkgInput').value = data.packageName;

  const iconImg = document.getElementById('appIconPreview');
  const fallback = document.getElementById('appIconFallback');

  if (data.favicon) {
    iconImg.src = data.favicon;
    iconImg.classList.remove('hidden');
    fallback.classList.add('hidden');
    iconImg.onerror = () => {
      iconImg.classList.add('hidden');
      fallback.textContent = (data.appName || 'A')[0].toUpperCase();
      fallback.classList.remove('hidden');
    };
  } else {
    iconImg.classList.add('hidden');
    fallback.textContent = (data.appName || 'A')[0].toUpperCase();
    fallback.classList.remove('hidden');
  }

  onThemeColorChange(data.themeColor || '#6C63FF', true);

  const capBar = document.getElementById('capabilitiesBar');
  if (capBar) capBar.classList.remove('hidden');

  const dot = document.getElementById('sandboxDot');
  if (dot) dot.classList.add('live');

  const score = data.mobile ? data.mobile.score : 90;
  const grade = data.mobile ? data.mobile.grade : 'A+';
  document.getElementById('pillScore').textContent = `Grade ${grade} • ${score}`;

  const pwaPill = document.getElementById('pillPwa');
  pwaPill.textContent = data.pwa && data.pwa.isPWA ? 'PWA Offline' : 'HTTP Cache';

  const sslPill = document.getElementById('pillSsl');
  sslPill.textContent = data.security && data.security.isHttps ? 'HTTPS Secure' : 'HTTP Cleartext';
}

// ── THEME COLOR, NAME, PACKAGE & ICON INTERACTIONS ─────────────
function onThemeColorChange(hex, updatePhoneBar = true) {
  if (!hex) return;
  state.themeColor = hex;

  document.getElementById('themeColorPicker').value = hex;
  document.getElementById('themeSwatchBox').style.backgroundColor = hex;
  document.getElementById('themeColorCode').textContent = hex.toUpperCase();

  if (!updatePhoneBar) return;

  // Dynamic darker Android status bar tint + automatic icon contrast
  const bar = document.getElementById('phoneStatusBar');
  if (bar) {
    const rgb = hexToRgb(hex);
    if (rgb) {
      const darkR = Math.round(rgb.r * 0.85);
      const darkG = Math.round(rgb.g * 0.85);
      const darkB = Math.round(rgb.b * 0.85);
      bar.style.backgroundColor = `rgb(${darkR}, ${darkG}, ${darkB})`;
      const luminance = (0.299 * darkR + 0.587 * darkG + 0.114 * darkB) / 255;
      bar.style.color = luminance > 0.6 ? '#0F172A' : '#FFFFFF';
    } else {
      bar.style.backgroundColor = hex;
    }
  }
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (clean.length === 6) {
    return {
      r: parseInt(clean.substring(0, 2), 16),
      g: parseInt(clean.substring(2, 4), 16),
      b: parseInt(clean.substring(4, 6), 16),
    };
  }
  return null;
}

function onAppNameInput(val) {
  state.appName = val.trim() || 'My App';
}

function onPackageInput(val) {
  const clean = val.toLowerCase().replace(/[^a-z0-9_.]/g, '');
  state.packageName = clean || 'com.webtoapp.myapp';
}

function triggerIconUpload() {
  document.getElementById('iconFileInput').click();
}

function handleCustomIcon(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    state.customIconBase64 = e.target.result;
    const img = document.getElementById('appIconPreview');
    const fallback = document.getElementById('appIconFallback');
    img.src = state.customIconBase64;
    img.classList.remove('hidden');
    fallback.classList.add('hidden');
  };
  reader.readAsDataURL(file);
}

// ── SMARTPHONE SANDBOX ─────────────────────────────────────────
function loadPhoneSandbox(url) {
  const frame = document.getElementById('phoneIframe');
  const empty = document.getElementById('phoneEmptyState');
  const blocked = document.getElementById('phoneBlocked');
  const hostLabel = document.getElementById('sandboxHostLabel');

  empty.classList.add('hidden');
  blocked.classList.add('hidden');
  frame.classList.remove('hidden');
  if (typeof frame._syncScale === 'function') frame._syncScale();

  try {
    hostLabel.textContent = new URL(url).hostname;
  } catch {
    hostLabel.textContent = 'Mobile Preview';
  }

  frame.src = '/api/proxy?url=' + encodeURIComponent(url);
}

function reloadPhoneIframe() {
  const frame = document.getElementById('phoneIframe');
  if (frame && frame.src) {
    const s = frame.src;
    frame.src = '';
    setTimeout(() => { frame.src = s; }, 100);
  }
}

// ── NATIVE SETTINGS MODAL ──────────────────────────────────────
function openSettingsModal() {
  renderPermissionsInModal(state.permissions);
  document.getElementById('cfgVersionName').value = state.versionName;
  document.getElementById('cfgOrientation').value = state.orientation;
  document.getElementById('cfgDarkMode').value = state.darkMode;
  document.getElementById('cfgWidget').checked = state.enableWidget;
  document.getElementById('cfgRefresh').checked = state.enablePullToRefresh;
  document.getElementById('cfgImmersive').checked = state.enableImmersive;
  document.getElementById('cfgExternalLinks').checked = state.externalLinks;

  document.getElementById('settingsModal').classList.remove('hidden');
}

function closeSettingsModal() {
  state.versionName = document.getElementById('cfgVersionName').value.trim() || '1.0.0';
  state.orientation = document.getElementById('cfgOrientation').value || 'auto';
  state.darkMode = document.getElementById('cfgDarkMode').value || 'off';
  state.enableWidget = document.getElementById('cfgWidget').checked;
  state.enablePullToRefresh = document.getElementById('cfgRefresh').checked;
  state.enableImmersive = document.getElementById('cfgImmersive').checked;
  state.externalLinks = document.getElementById('cfgExternalLinks').checked;

  const pill = document.getElementById('pillWidget');
  if (pill) pill.textContent = state.enableWidget ? 'Widget Ready' : 'No Widget';

  // Live reflect immersive preview on phone frame
  const statusBar = document.getElementById('phoneStatusBar');
  const homeBar = document.getElementById('phoneHomeBar');
  if (statusBar) statusBar.style.display = state.enableImmersive ? 'none' : 'flex';
  if (homeBar) homeBar.style.display = state.enableImmersive ? 'none' : 'flex';

  document.getElementById('settingsModal').classList.add('hidden');
}

function renderPermissionsInModal(perms) {
  const list = document.getElementById('settingsPermList');
  list.innerHTML = '';

  (perms || []).forEach((p, idx) => {
    const card = document.createElement('div');
    card.className = 'switch-card';

    const meta = document.createElement('div');
    meta.className = 'switch-meta';

    const name = document.createElement('span');
    name.className = 'switch-name';
    name.textContent = p.label || p.permission;

    const hint = document.createElement('span');
    hint.className = 'switch-hint';
    hint.textContent = p.reason;

    meta.appendChild(name);
    meta.appendChild(hint);

    const sw = document.createElement('label');
    sw.className = 'toggle-switch';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = p.enabled !== false;
    input.disabled = p.required === true;
    input.onchange = () => { state.permissions[idx].enabled = input.checked; };

    const track = document.createElement('span');
    track.className = 'toggle-track';

    sw.appendChild(input);
    sw.appendChild(track);
    card.appendChild(meta);
    card.appendChild(sw);
    list.appendChild(card);
  });
}

// ── COMPATIBILITY MODAL ────────────────────────────────────────
function openCompatModal() {
  const modal = document.getElementById('compatModal');
  const grid = document.getElementById('compatCardsGrid');
  grid.innerHTML = '';

  if (state.analysis && state.analysis.compatibility) {
    const c = state.analysis.compatibility;
    const score = state.analysis.mobile ? state.analysis.mobile.score : 90;
    const grade = state.analysis.mobile ? state.analysis.mobile.grade : 'A+';

    document.getElementById('modalScoreVal').textContent = score;
    document.getElementById('modalScoreTitle').textContent = `Grade ${grade} • Mobile Readiness`;
    document.getElementById('modalScoreDesc').textContent = state.analysis.mobile
      ? state.analysis.mobile.summary
      : 'Compatible with Android WebView.';

    const allItems = [
      ...(c.fullySupported || []).map(i => ({ ...i, tag: 'Fully Supported', color: '#10B981' })),
      ...(c.nativeIntegrated || []).map(i => ({ ...i, tag: 'Native Integrated', color: '#06B6D4' })),
      ...(c.requiresConfig || []).map(i => ({ ...i, tag: 'Needs Config', color: '#F59E0B' })),
      ...(c.partiallySupported || []).map(i => ({ ...i, tag: 'Partial', color: '#A855F7' })),
    ];

    allItems.forEach(item => {
      const card = document.createElement('div');
      card.className = 'switch-card';

      const meta = document.createElement('div');
      meta.className = 'switch-meta';

      const title = document.createElement('span');
      title.className = 'switch-name';
      title.textContent = item.feature;

      const desc = document.createElement('span');
      desc.className = 'switch-hint';
      desc.textContent = item.detail;

      meta.appendChild(title);
      meta.appendChild(desc);

      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.style.backgroundColor = item.color + '26';
      badge.style.color = item.color;
      badge.textContent = item.status || item.tag;

      card.appendChild(meta);
      card.appendChild(badge);
      grid.appendChild(card);
    });
  }

  modal.classList.remove('hidden');
}

function closeCompatModal() {
  document.getElementById('compatModal').classList.add('hidden');
}

// ── BUILD EXECUTION (SINGLE INSTANT BINARY ENGINE) ─────────────
function collectBuildPayload() {
  state.appName = document.getElementById('appNameInput').value.trim() || state.appName;
  state.packageName = document.getElementById('appPkgInput').value.trim().toLowerCase() || state.packageName;

  return {
    url: state.url,
    appName: state.appName,
    packageName: state.packageName,
    iconUrl: state.customIconBase64 || state.favicon,
    themeColor: state.themeColor,
    permissions: state.permissions.filter(p => p.enabled !== false).map(p => p.permission),
    enableWidget: state.enableWidget,
    enablePullToRefresh: state.enablePullToRefresh,
    enableImmersiveMode: state.enableImmersive,
    orientation: state.orientation,
    darkMode: state.darkMode,
    externalLinks: state.externalLinks,
    versionName: state.versionName,
    // Always use the optimal production WebView defaults under the hood
    enableDeepLinking: true,
    progressBar: true,
    offlinePage: true,
    pinchZoom: true,
    loadingColor: true,
    cloudflareCompat: true,
    webNotifications: true,
    keepScreenOn: false,
    desktopMode: false,
    userAgent: '',
    engine: 'instant',
    signingKey: state.signingKey,
  };
}

async function startApkGeneration() {
  if (!state.url) {
    showUrlError('Please paste or enter a website URL first');
    return;
  }

  const payload = collectBuildPayload();

  document.getElementById('buildAppNameDisplay').textContent = payload.appName;
  document.getElementById('buildProgressBar').style.width = '15%';
  document.getElementById('buildPctNum').textContent = '15%';
  document.getElementById('buildStageName').textContent = 'Assembling & signing binary APK...';
  document.getElementById('consoleLogOutput').textContent =
    `[${new Date().toLocaleTimeString()}] Starting Instant Binary APK Engine...\n`;
  resetPipelineNodes();
  document.getElementById('buildProgressModal').classList.remove('hidden');

  try {
    updateProgressUI({ progress: 45, step: 'Patching AXML, aligning ZIP & v2 signing...' });
    const res = await fetch('/api/build-instant?format=binary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Build failed (HTTP ${res.status})`);
    }

    const metaHeader = res.headers.get('X-LTA-Meta');
    const meta = metaHeader ? JSON.parse(atob(metaHeader)) : {};
    const apkBlob = await res.blob();

    if (state.activeBlobUrl) URL.revokeObjectURL(state.activeBlobUrl);
    state.activeBlobUrl = URL.createObjectURL(apkBlob);

    const finalJob = {
      ...meta,
      progress: 100,
      status: 'done',
      step: 'APK Ready for Installation!',
      blobDownloadUrl: state.activeBlobUrl,
    };
    updateProgressUI(finalJob);
    saveProjectToLocalHistory(payload, finalJob);

    setTimeout(() => openDownloadModal(finalJob), 300);
  } catch (err) {
    closeBuildModal();
    alert('Build Error: ' + err.message);
  }
}

function pollBuildStatus(jobId, payload) {
  if (state.pollTimer) clearInterval(state.pollTimer);
  state.pollTimer = setInterval(async () => {
    try {
      const res = await fetch(`/api/status/${jobId}`);
      if (!res.ok) return;
      const job = await res.json();
      updateProgressUI(job);

      if (job.status === 'done') {
        clearInterval(state.pollTimer);
        state.pollTimer = null;
        saveProjectToLocalHistory(payload, job);
        setTimeout(() => openDownloadModal(job), 400);
      } else if (job.status === 'failed') {
        clearInterval(state.pollTimer);
        state.pollTimer = null;
        closeBuildModal();
        alert('Build Failed: ' + (job.error || 'Unknown error'));
      }
    } catch { }
  }, 1500);
}

const STAGE_PERCENTAGES = [5, 25, 45, 65, 85, 95];

function updateProgressUI(job) {
  const pct = job.progress || 0;
  document.getElementById('buildProgressBar').style.width = pct + '%';
  document.getElementById('buildPctNum').textContent = pct + '%';
  document.getElementById('buildStageName').textContent = job.step || 'Compiling...';

  STAGE_PERCENTAGES.forEach((t, i) => {
    const node = document.getElementById(`node-${i}`);
    if (!node) return;
    if (pct >= 100 || pct > t) {
      node.classList.add('done');
      node.classList.remove('active');
    } else if (pct === t || (pct > (STAGE_PERCENTAGES[i - 1] || 0) && pct <= t)) {
      node.classList.add('active');
      node.classList.remove('done');
    }
  });

  if (Array.isArray(job.logs) && job.logs.length > 0) {
    const consoleBody = document.getElementById('consoleLogOutput');
    consoleBody.textContent = job.logs.join('\n');
    consoleBody.scrollTop = consoleBody.scrollHeight;
  }
}

function resetPipelineNodes() {
  for (let i = 0; i < 6; i++) {
    const n = document.getElementById(`node-${i}`);
    if (n) n.classList.remove('done', 'active');
  }
}

function toggleConsoleSize() {
  const box = document.querySelector('.console-box');
  const btn = document.getElementById('consoleToggleBtn');
  box.classList.toggle('expanded');
  btn.textContent = box.classList.contains('expanded') ? 'Collapse' : 'Expand';
}

function closeBuildModal() {
  document.getElementById('buildProgressModal').classList.add('hidden');
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
}

// ── DOWNLOAD MODAL & QR CODE ───────────────────────────────────
function openDownloadModal(job) {
  closeBuildModal();
  const modal = document.getElementById('downloadModal');
  modal.classList.remove('hidden');

  document.getElementById('dlTitleText').textContent = job.appName || state.appName;
  document.getElementById('dlPkgText').textContent = job.packageName || state.packageName;
  document.getElementById('dlSizeBadge').textContent = job.apkSize || '0.8 MB';
  document.getElementById('dlTimeBadge').textContent = job.elapsedMs ? `${job.elapsedMs}ms` : 'Instant';

  const iconEl = document.getElementById('dlIconPreview');
  iconEl.src = state.customIconBase64 || state.favicon || '';

  const dlLink = document.getElementById('apkDownloadLink');
  dlLink.href = job.blobDownloadUrl || job.downloadUrl;
  dlLink.download = job.apkName || `${state.appName}.apk`;

  const qrBox = document.getElementById('dlQrBox');
  const qrEl = document.getElementById('dlQrImage');
  const splitGrid = document.getElementById('dlSplitGrid');
  if (job.qrCode) {
    qrEl.src = job.qrCode;
    qrBox.classList.remove('hidden');
    splitGrid.style.gridTemplateColumns = '1fr 128px';
  } else {
    qrBox.classList.add('hidden');
    splitGrid.style.gridTemplateColumns = '1fr';
  }

  loadHistoryCounter();
}

function closeDownloadModal() {
  document.getElementById('downloadModal').classList.add('hidden');
}

// ── MY APPS & LOCAL/SERVER HISTORY SYNC ────────────────────────
function getLocalApps() {
  try {
    return JSON.parse(localStorage.getItem(LS_MY_APPS) || '[]');
  } catch {
    return [];
  }
}

function saveProjectToLocalHistory(payload, job) {
  const list = getLocalApps();
  const record = {
    jobId: job.jobId || ('local-' + Date.now()),
    appName: job.appName || payload.appName,
    packageName: job.packageName || payload.packageName,
    url: payload.url,
    themeColor: payload.themeColor,
    apkName: job.apkName,
    downloadUrl: job.downloadUrl || null,
    apkSize: job.apkSize,
    createdAt: Date.now(),
    savedSettings: {
      orientation: payload.orientation,
      darkMode: payload.darkMode,
      enableWidget: payload.enableWidget,
      enablePullToRefresh: payload.enablePullToRefresh,
      enableImmersive: payload.enableImmersiveMode,
      externalLinks: payload.externalLinks,
      versionName: payload.versionName,
    },
  };
  const next = [record, ...list.filter(x => x.packageName !== record.packageName)].slice(0, 30);
  try {
    localStorage.setItem(LS_MY_APPS, JSON.stringify(next));
  } catch { }
}

function loadProjectIntoEditor(item) {
  closeHistoryModal();
  const input = document.getElementById('urlInput');
  input.value = (item.url || '').replace(/^https?:\/\//, '');
  document.getElementById('clearBtn').classList.remove('hidden');

  if (item.savedSettings) {
    Object.assign(state, item.savedSettings);
  }
  scrapeAndPopulate(item.url, {
    appName: item.appName,
    packageName: item.packageName,
    themeColor: item.themeColor,
  });
}

async function openHistoryModal() {
  const modal = document.getElementById('historyModal');
  const listEl = document.getElementById('historyItemsList');
  const empty = document.getElementById('historyEmptyBox');
  listEl.innerHTML = '';

  let serverItems = [];
  try {
    const res = await fetch('/api/history');
    if (res.ok) serverItems = await res.json();
  } catch { }

  const localItems = getLocalApps();
  const merged = [...localItems];
  for (const s of serverItems || []) {
    if (!merged.some(m => m.jobId === s.jobId)) {
      merged.push(s);
    }
  }
  merged.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  if (merged.length === 0) {
    empty.classList.remove('hidden');
  } else {
    empty.classList.add('hidden');
    merged.forEach(b => {
      const row = document.createElement('div');
      row.className = 'history-row';

      const info = document.createElement('div');
      info.className = 'hrow-info';

      const icon = document.createElement('img');
      icon.className = 'hrow-icon';
      icon.src = b.themeColor
        ? `data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><rect width=%22100%22 height=%22100%22 rx=%2220%22 fill=%22${encodeURIComponent(b.themeColor)}%22/><text x=%2250%%22 y=%2255%%22 font-size=%2250%22 font-family=%22Arial%22 font-weight=%22bold%22 fill=%22white%22 text-anchor=%22middle%22 dominant-baseline=%22middle%22>${(b.appName || 'A')[0]}</text></svg>`
        : '';
      icon.alt = b.appName || 'App';

      const titles = document.createElement('div');
      const name = document.createElement('div');
      name.className = 'hrow-name';
      name.textContent = `${b.appName || 'App'} (${b.apkSize || '0.8 MB'})`;

      const date = document.createElement('div');
      date.className = 'hrow-date';
      date.textContent = `${b.packageName || ''} • ${new Date(b.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`;

      titles.appendChild(name);
      titles.appendChild(date);
      info.appendChild(icon);
      info.appendChild(titles);

      const actions = document.createElement('div');
      actions.className = 'hrow-actions';

      if (b.url) {
        const loadBtn = document.createElement('button');
        loadBtn.className = 'hrow-load-btn';
        loadBtn.textContent = 'Load';
        loadBtn.title = 'Load into Studio to rebuild & update';
        loadBtn.onclick = () => loadProjectIntoEditor(b);
        actions.appendChild(loadBtn);
      }

      if (b.downloadUrl) {
        const dl = document.createElement('a');
        dl.className = 'hrow-dl-btn';
        dl.href = b.downloadUrl;
        dl.download = b.apkName || `${b.appName}.apk`;
        dl.textContent = 'Download';
        actions.appendChild(dl);
      }

      const del = document.createElement('button');
      del.className = 'hrow-del-btn';
      del.textContent = '✕';
      del.onclick = async () => {
        if (confirm(`Remove ${b.appName} from list?`)) {
          const nextLocal = getLocalApps().filter(x => x.jobId !== b.jobId && x.packageName !== b.packageName);
          localStorage.setItem(LS_MY_APPS, JSON.stringify(nextLocal));
          await fetch(`/api/history/${b.jobId}`, { method: 'DELETE' }).catch(() => {});
          openHistoryModal();
          loadHistoryCounter();
        }
      };

      actions.appendChild(del);
      row.appendChild(info);
      row.appendChild(actions);
      listEl.appendChild(row);
    });
  }

  modal.classList.remove('hidden');
}

function closeHistoryModal() {
  document.getElementById('historyModal').classList.add('hidden');
}

async function loadHistoryCounter() {
  const localCount = getLocalApps().length;
  let total = localCount;
  try {
    const res = await fetch('/api/history');
    if (res.ok) {
      const items = await res.json();
      const mergedIds = new Set([...getLocalApps().map(x => x.jobId), ...(items || []).map(x => x.jobId)]);
      total = mergedIds.size;
    }
  } catch { }
  const pill = document.getElementById('historyCounter');
  if (pill) pill.textContent = total;
}
