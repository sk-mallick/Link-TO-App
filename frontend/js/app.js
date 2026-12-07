/* LinkToApp — Production UI Controller */
(() => {
  'use strict';

  const DRAFT_KEY = 'lta_project_draft_v2';
  const APPS_KEY = 'lta_saved_apps_v2';

  const TEMPLATES = {
    webapp: {
      orientation: 'auto',
      showToolbar: false,
      enablePullToRefresh: true,
      pinchZoom: true,
      progressBar: true,
      keepScreenOn: false,
      cacheMode: 'default',
      externalLinks: false,
      enableDeepLinking: true,
    },
    saas: {
      orientation: 'auto',
      showToolbar: true,
      enablePullToRefresh: false,
      pinchZoom: true,
      progressBar: true,
      keepScreenOn: true,
      cacheMode: 'default',
      externalLinks: true,
      enableDeepLinking: true,
    },
    docs: {
      orientation: 'auto',
      showToolbar: true,
      enablePullToRefresh: true,
      pinchZoom: true,
      progressBar: true,
      keepScreenOn: false,
      cacheMode: 'cache_else_network',
      externalLinks: true,
      enableDeepLinking: true,
    },
    reader: {
      orientation: 'portrait',
      showToolbar: false,
      enablePullToRefresh: true,
      pinchZoom: true,
      progressBar: true,
      keepScreenOn: true,
      cacheMode: 'default',
      externalLinks: true,
      enableDeepLinking: true,
    },
    storefront: {
      orientation: 'portrait',
      showToolbar: false,
      enablePullToRefresh: true,
      pinchZoom: false,
      progressBar: true,
      keepScreenOn: false,
      cacheMode: 'no_cache',
      externalLinks: false,
      enableDeepLinking: true,
    },
  };

  function getDefaultSettings() {
    return {
      orientation: 'auto',
      enableImmersiveMode: false,
      keepScreenOn: false,
      backBehavior: 'history_exit',
      enableWidget: true,
      showToolbar: false,
      showStatusBar: true,
      showNavigationBar: true,
      progressBar: true,
      loadingColor: true,
      darkMode: 'off',
      javascriptEnabled: true,
      domStorageEnabled: true,
      cookiesEnabled: true,
      cacheMode: 'default',
      enablePullToRefresh: true,
      pinchZoom: true,
      fileUploadEnabled: true,
      fileDownloadEnabled: true,
      externalLinks: false,
      offlinePage: true,
      cloudflareCompat: true,
      webNotifications: true,
      engine: 'instant',
      enableDeepLinking: true,
      desktopMode: false,
      allowedDomains: '',
      userAgent: '',
      permissions: [],
    };
  }

  function getDefaultProject() {
    return {
      url: '',
      appName: 'My App',
      packageName: 'com.webtoapp.myapp',
      versionName: '1.0.0',
      versionCode: 1,
      description: '',
      themeColor: '#34D399',
      statusBarColor: '',
      navigationBarColor: '#0C0D10',
      iconUrl: '',
      detectedFavicon: '',
      iconBgColor: '',
      iconShape: 'rounded',
      splashEnabled: true,
      splashColor: '#0C0D10',
      splashDuration: 450,
      offlineHeading: 'No Internet Connection',
      offlineDescription: 'Please check your Wi-Fi or mobile data connection and try again.',
      offlineRetryText: 'Retry Connection',
      ...getDefaultSettings(),
    };
  }

  const state = {
    view: 'builder',
    step: 1,
    settingsTab: 'general',
    previewLayer: 'live',
    previewOrientation: 'portrait',
    previewSize: 'md',
    previewZoom: 1,
    previewDarkSurface: false,
    previewFullscreen: false,
    drawerOpen: false,

    project: getDefaultProject(),
    savedSettingsSnapshot: null,
    userOverrides: { appName: false, packageName: false, themeColor: false, icon: false },
    engineInfo: { instantAvailable: true, gradleAvailable: false, isServerless: false, defaultCertSha256: '' },

    lastAnalysis: null,
    analyzing: false,
    building: false,
    lastBuildResult: null,
    historyItems: [],
    savedApps: [],
    blobDownloadUrl: null,

    // Icon cropper state
    rawCropSource: '',
    cropZoom: 1,
    cropPanX: 0,
    cropPanY: 0,
    draggingCrop: false,
    dragStartX: 0,
    dragStartY: 0,
    cropImageObj: null,
  };

  // ==================== DOM CACHE ====================
  const $ = (id) => document.getElementById(id);
  const el = {
    navTabs: document.querySelectorAll('.nav-tab'),
    views: { builder: $('view-builder'), apps: $('view-apps'), history: $('view-history') },
    navAppsCount: $('navAppsCount'),
    navHistoryCount: $('navHistoryCount'),
    engineStatusDot: $('engineStatusDot'),
    engineStatusText: $('engineStatusText'),
    openDocsBtn: $('openDocsBtn'),
    openSettingsShortcutBtn: $('openSettingsShortcutBtn'),
    headerUnsavedDot: $('headerUnsavedDot'),
    brandHomeLink: $('brandHomeLink'),

    mobileModeBtns: document.querySelectorAll('.mobile-mode-btn'),
    workspaceConfigPane: $('workspaceConfigPane'),
    workspacePreviewPane: $('workspacePreviewPane'),
    mobileStickySummary: $('mobileStickySummary'),
    mobileBuildCtaBtn: $('mobileBuildCtaBtn'),

    importConfigBtn: $('importConfigBtn'),
    exportConfigBtn: $('exportConfigBtn'),
    importConfigFileInput: $('importConfigFileInput'),

    stepPills: document.querySelectorAll('.step-pill'),
    stepPanels: document.querySelectorAll('.step-panel'),
    stepPrevBtn: $('stepPrevBtn'),
    stepNextBtn: $('stepNextBtn'),
    stepSettingsUnsavedDot: $('stepSettingsUnsavedDot'),

    // Step 1
    urlInput: $('urlInput'),
    pasteUrlBtn: $('pasteUrlBtn'),
    clearUrlBtn: $('clearUrlBtn'),
    analyzeBtn: $('analyzeBtn'),
    urlValidationMsg: $('urlValidationMsg'),
    urlConnBadge: $('urlConnBadge'),
    exampleUrlSelect: $('exampleUrlSelect'),
    templateSelect: $('templateSelect'),
    metadataSkeleton: $('metadataSkeleton'),
    detectedMetaCard: $('detectedMetaCard'),
    syncDetectedBtn: $('syncDetectedBtn'),
    sigTitle: $('sigTitle'),
    sigThemeColor: $('sigThemeColor'),
    sigHttps: $('sigHttps'),
    sigViewport: $('sigViewport'),
    sigManifest: $('sigManifest'),
    sigDescription: $('sigDescription'),

    // Step 2
    identityIconImg: $('identityIconImg'),
    identityIconFallback: $('identityIconFallback'),
    identityIconBox: $('identityIconBox'),
    identityNameText: $('identityNameText'),
    identityVersionText: $('identityVersionText'),
    identityPkgText: $('identityPkgText'),
    identityColorDot: $('identityColorDot'),
    identityColorText: $('identityColorText'),

    appNameInput: $('appNameInput'),
    packageNameInput: $('packageNameInput'),
    autoPackageBtn: $('autoPackageBtn'),
    packageErrorMsg: $('packageErrorMsg'),
    versionNameInput: $('versionNameInput'),
    versionCodeInput: $('versionCodeInput'),
    appDescriptionInput: $('appDescriptionInput'),

    themeColorPicker: $('themeColorPicker'),
    themeColorHex: $('themeColorHex'),
    statusBarColorPicker: $('statusBarColorPicker'),
    statusBarColorHex: $('statusBarColorHex'),
    matchStatusColorBtn: $('matchStatusColorBtn'),
    navBarColorPicker: $('navBarColorPicker'),
    navBarColorHex: $('navBarColorHex'),

    uploadIconBtn: $('uploadIconBtn'),
    fetchFaviconBtn: $('fetchFaviconBtn'),
    resetIconBtn: $('resetIconBtn'),
    iconFileInput: $('iconFileInput'),
    iconCropCanvas: $('iconCropCanvas'),
    previewShapeRounded: $('previewShapeRounded'),
    previewShapeSquare: $('previewShapeSquare'),
    previewShapeAdaptive: $('previewShapeAdaptive'),
    shapeSegBtns: document.querySelectorAll('[data-icon-shape]'),
    iconBgColorPicker: $('iconBgColorPicker'),
    iconBgColorHex: $('iconBgColorHex'),
    clearIconBgBtn: $('clearIconBgBtn'),
    iconZoomRange: $('iconZoomRange'),
    iconZoomValue: $('iconZoomValue'),
    applyIconCropBtn: $('applyIconCropBtn'),
    resetIconCropBtn: $('resetIconCropBtn'),

    splashEnabledCheck: $('splashEnabledCheck'),
    splashColorPicker: $('splashColorPicker'),
    splashColorHex: $('splashColorHex'),
    splashDurationRange: $('splashDurationRange'),
    splashDurationVal: $('splashDurationVal'),
    splashSummaryTag: $('splashSummaryTag'),
    previewSplashBtn: $('previewSplashBtn'),

    offlinePageCheck: $('offlinePageCheck'),
    offlineHeadingInput: $('offlineHeadingInput'),
    offlineRetryTextInput: $('offlineRetryTextInput'),
    offlineDescriptionInput: $('offlineDescriptionInput'),
    offlineSummaryTag: $('offlineSummaryTag'),
    previewOfflineBtn: $('previewOfflineBtn'),

    // Step 3 Settings
    settingsDrawerBackdrop: $('settingsDrawerBackdrop'),
    settingsShellCard: $('settingsShellCard'),
    closeSettingsDrawerBtn: $('closeSettingsDrawerBtn'),
    unsavedSettingsBadge: $('unsavedSettingsBadge'),
    settingsTabs: document.querySelectorAll('.settings-tab'),
    settingsPanes: document.querySelectorAll('.settings-pane'),
    settingsFooterNote: $('settingsFooterNote'),
    resetSettingsBtn: $('resetSettingsBtn'),
    saveSettingsBtn: $('saveSettingsBtn'),
    gradleEngineOption: $('gradleEngineOption'),
    advancedSignerMeta: $('advancedSignerMeta'),
    offlineNetworkCheck: $('offlineNetworkCheck'),

    // Step 4 Build & Diagnostics
    rerunCompatBtn: $('rerunCompatBtn'),
    statPassed: $('statPassed'),
    statWarning: $('statWarning'),
    statFailed: $('statFailed'),
    statUntested: $('statUntested'),
    compatChecksList: $('compatChecksList'),

    signingFingerprintSummary: $('signingFingerprintSummary'),
    readyUrlCheck: $('readyUrlCheck'),
    readyNameCheck: $('readyNameCheck'),
    readyPkgCheck: $('readyPkgCheck'),
    readyVersionCheck: $('readyVersionCheck'),
    buildTargetSummary: $('buildTargetSummary'),
    buildEngineSummary: $('buildEngineSummary'),
    buildApkBtn: $('buildApkBtn'),

    buildProgressCard: $('buildProgressCard'),
    buildProgressTitle: $('buildProgressTitle'),
    buildProgressStep: $('buildProgressStep'),
    buildElapsedBadge: $('buildElapsedBadge'),
    buildProgressFill: $('buildProgressFill'),
    buildLogsPre: $('buildLogsPre'),

    buildResultCard: $('buildResultCard'),
    resultSubtitle: $('resultSubtitle'),
    resBuildId: $('resBuildId'),
    resCompletedAt: $('resCompletedAt'),
    resVersion: $('resVersion'),
    resSize: $('resSize'),
    resSha256: $('resSha256'),
    resultQrImg: $('resultQrImg'),
    resultQrNote: $('resultQrNote'),
    downloadApkBtn: $('downloadApkBtn'),
    copyDownloadLinkBtn: $('copyDownloadLinkBtn'),
    viewResultLogsBtn: $('viewResultLogsBtn'),
    openInstallGuideBtn: $('openInstallGuideBtn'),

    // Preview
    previewShell: $('previewShell'),
    orientPortraitBtn: $('orientPortraitBtn'),
    orientLandscapeBtn: $('orientLandscapeBtn'),
    previewSizeSelect: $('previewSizeSelect'),
    previewZoomSelect: $('previewZoomSelect'),
    previewLayerBtns: document.querySelectorAll('[data-preview-layer]'),
    previewThemeToggleBtn: $('previewThemeToggleBtn'),
    previewRefreshBtn: $('previewRefreshBtn'),
    previewFullscreenBtn: $('previewFullscreenBtn'),
    phoneDevice: $('phoneDevice'),
    phoneStatusBar: $('phoneStatusBar'),
    phoneNativeToolbar: $('phoneNativeToolbar'),
    phoneToolbarBack: $('phoneToolbarBack'),
    phoneToolbarTitle: $('phoneToolbarTitle'),
    phoneToolbarRefresh: $('phoneToolbarRefresh'),
    phoneProgressBar: $('phoneProgressBar'),
    phoneIframe: $('phoneIframe'),
    phoneStateOverlay: $('phoneStateOverlay'),
    overlayTitle: $('overlayTitle'),
    overlayDesc: $('overlayDesc'),
    overlayActions: $('overlayActions'),
    overlayOpenWebsiteBtn: $('overlayOpenWebsiteBtn'),
    overlayRetryBtn: $('overlayRetryBtn'),
    phoneSplashLayer: $('phoneSplashLayer'),
    splashEmblemBox: $('splashEmblemBox'),
    splashEmblemImg: $('splashEmblemImg'),
    splashEmblemChar: $('splashEmblemChar'),
    splashSimName: $('splashSimName'),
    phoneOfflineLayer: $('phoneOfflineLayer'),
    offlineSimTitle: $('offlineSimTitle'),
    offlineSimDesc: $('offlineSimDesc'),
    offlineSimRetryBtn: $('offlineSimRetryBtn'),
    phoneNavBar: $('phoneNavBar'),
    phoneNavBackBtn: $('phoneNavBackBtn'),
    phoneNavHomeBtn: $('phoneNavHomeBtn'),

    // Dashboards & Modals
    myAppsGrid: $('myAppsGrid'),
    appsSearchInput: $('appsSearchInput'),
    appsFilterSelect: $('appsFilterSelect'),
    appsSortSelect: $('appsSortSelect'),
    newAppFromDashBtn: $('newAppFromDashBtn'),

    historyTableBody: $('historyTableBody'),
    historySearchInput: $('historySearchInput'),
    historyStatusFilter: $('historyStatusFilter'),
    refreshHistoryBtn: $('refreshHistoryBtn'),

    modalLogsPre: $('modalLogsPre'),
    actionModalTitle: $('actionModalTitle'),
    actionModalMessage: $('actionModalMessage'),
    actionModalInputWrap: $('actionModalInputWrap'),
    actionModalInputLabel: $('actionModalInputLabel'),
    actionModalInput: $('actionModalInput'),
    actionModalConfirmBtn: $('actionModalConfirmBtn'),
    toastContainer: $('toastContainer'),
  };

  // ==================== HELPERS ====================
  function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast is-${type}`;
    toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
    el.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3600);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isValidHex(val) {
    return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test((val || '').trim());
  }

  function normalizeHex(val, fallback) {
    const clean = (val || '').trim();
    if (!clean) return fallback;
    if (/^[0-9a-f]{6}$/i.test(clean)) return '#' + clean.toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(clean)) {
      return '#' + clean.slice(1).split('').map((c) => c + c).join('').toUpperCase();
    }
    return isValidHex(clean) ? clean.toUpperCase() : fallback;
  }

  function normalizeUrlInput(raw) {
    const trimmed = (raw || '').trim();
    if (!trimmed) return '';
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;
    return 'https://' + trimmed;
  }

  function validateWebUrl(raw) {
    if (!raw || !raw.trim()) return { valid: false, reason: '' };
    const candidate = normalizeUrlInput(raw);
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { valid: false, reason: 'Only http:// and https:// website protocols are supported.' };
      }
      if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
        return { valid: false, reason: 'Enter a valid domain name (for example https://example.com).' };
      }
      return { valid: true, url: parsed.href, hostname: parsed.hostname };
    } catch {
      return { valid: false, reason: 'Enter a valid website URL (for example https://example.com).' };
    }
  }

  function isValidPackageId(pkg) {
    return /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(pkg || '');
  }

  function suggestPackageName(appName, rawUrl) {
    const cleanName = (appName || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 22);
    let hostLabel = 'webtoapp';
    try {
      const u = new URL(normalizeUrlInput(rawUrl));
      const parts = u.hostname.replace(/^www\./, '').split('.').filter(Boolean);
      if (parts.length >= 2) {
        const tld = parts[parts.length - 1].replace(/[^a-z0-9]/g, '');
        const sld = parts[parts.length - 2].replace(/[^a-z0-9]/g, '');
        if (/^[a-z]/.test(tld) && /^[a-z]/.test(sld)) {
          hostLabel = `${tld}.${sld}`;
          const tail = cleanName || 'app';
          return `${hostLabel}.${tail}`.slice(0, 56);
        }
      }
    } catch { }
    const leaf = cleanName || 'myapp';
    return `com.webtoapp.${/^[a-z]/.test(leaf) ? leaf : 'app' + leaf}`.slice(0, 56);
  }

  function saveDraft() {
    try {
      // Never persist sensitive or giant ephemeral objects blindly
      const copy = { ...state.project };
      if (copy.iconUrl && copy.iconUrl.length > 250000) copy.iconUrl = '';
      if (copy.detectedFavicon && copy.detectedFavicon.length > 250000) copy.detectedFavicon = '';
      localStorage.setItem(DRAFT_KEY, JSON.stringify(copy));
    } catch { }
  }

  function loadDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state.project = { ...getDefaultProject(), ...parsed };
      }
    } catch { }
  }

  // ==================== NAVIGATION & MODALS ====================
  function switchView(viewName) {
    state.view = viewName;
    el.navTabs.forEach((btn) => {
      const active = btn.dataset.view === viewName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    Object.entries(el.views).forEach(([name, node]) => {
      if (node) node.classList.toggle('is-active', name === viewName);
    });
    if (viewName === 'apps') renderMyApps();
    if (viewName === 'history') renderBuildHistory();
  }

  function switchStep(stepNumber) {
    const n = Math.max(1, Math.min(4, Number(stepNumber) || 1));
    state.step = n;
    el.stepPills.forEach((p) => {
      const active = Number(p.dataset.step) === n;
      p.classList.toggle('is-active', active);
      p.setAttribute('aria-selected', String(active));
    });
    el.stepPanels.forEach((panel, idx) => {
      panel.classList.toggle('is-active', idx + 1 === n);
    });
    el.stepPrevBtn.disabled = n === 1;
    const labels = ['', 'Continue to Appearance', 'Continue to Settings', 'Review & Build APK', 'Build APK Now'];
    el.stepNextBtn.textContent = labels[n] || 'Continue';
    el.stepNextBtn.classList.toggle('hidden', n === 4);
    if (n === 4) updateBuildReadiness();
  }

  function switchSettingsTab(tabName) {
    state.settingsTab = tabName;
    el.settingsTabs.forEach((t) => {
      const active = t.dataset.stab === tabName;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
    });
    el.settingsPanes.forEach((p) => {
      p.classList.toggle('is-active', p.dataset.spane === tabName);
    });
  }

  function openSettingsDrawer() {
    if (state.view !== 'builder') switchView('builder');
    if (state.step === 3) {
      el.settingsShellCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    state.drawerOpen = true;
    el.views.builder.querySelector('#step-3').classList.add('is-active');
    el.settingsDrawerBackdrop.classList.remove('hidden');
    el.settingsShellCard.classList.add('is-drawer');
    el.closeSettingsDrawerBtn.classList.remove('hidden');
  }

  function closeSettingsDrawer() {
    if (!state.drawerOpen) return;
    state.drawerOpen = false;
    el.settingsDrawerBackdrop.classList.add('hidden');
    el.settingsShellCard.classList.remove('is-drawer');
    el.closeSettingsDrawerBtn.classList.add('hidden');
    if (state.step !== 3) {
      el.views.builder.querySelector('#step-3').classList.remove('is-active');
    }
  }

  function openModal(id) {
    const node = $(id);
    if (node) node.classList.remove('hidden');
  }

  function closeModal(id) {
    const node = $(id);
    if (node) node.classList.add('hidden');
  }

  function showActionDialog({ title, message, showInput = false, inputLabel = '', inputValue = '', confirmLabel = 'Confirm', danger = false, onConfirm }) {
    el.actionModalTitle.textContent = title;
    el.actionModalMessage.textContent = message;
    el.actionModalInputWrap.classList.toggle('hidden', !showInput);
    el.actionModalInputLabel.textContent = inputLabel;
    el.actionModalInput.value = inputValue;
    el.actionModalConfirmBtn.textContent = confirmLabel;
    el.actionModalConfirmBtn.className = `btn btn-sm ${danger ? 'btn-danger' : 'btn-primary'}`;

    const handler = () => {
      const val = el.actionModalInput.value.trim();
      closeModal('actionModal');
      el.actionModalConfirmBtn.removeEventListener('click', handler);
      if (onConfirm) onConfirm(val);
    };
    el.actionModalConfirmBtn.onclick = handler;
    openModal('actionModal');
    if (showInput) setTimeout(() => el.actionModalInput.focus(), 40);
  }

  // ==================== SETTINGS SYNC & UNSAVED TRACKING ====================
  function extractSettingsSnapshot(proj) {
    const keys = Object.keys(getDefaultSettings());
    const out = {};
    for (const k of keys) out[k] = proj[k];
    return JSON.stringify(out);
  }

  function updateUnsavedIndicator() {
    if (!state.savedSettingsSnapshot) return;
    const dirty = extractSettingsSnapshot(state.project) !== state.savedSettingsSnapshot;
    el.unsavedSettingsBadge.classList.toggle('hidden', !dirty);
    el.headerUnsavedDot.classList.toggle('hidden', !dirty);
    el.stepSettingsUnsavedDot.classList.toggle('hidden', !dirty);
    el.settingsFooterNote.textContent = dirty ? 'Pending changes active in preview & build' : 'All settings synchronized';
  }

  // ==================== IDENTITY & UI BINDING ====================
  function syncFormFromProject() {
    const p = state.project;
    el.urlInput.value = p.url || '';
    el.clearUrlBtn.classList.toggle('hidden', !p.url);

    el.appNameInput.value = p.appName || '';
    el.packageNameInput.value = p.packageName || '';
    el.versionNameInput.value = p.versionName || '1.0.0';
    el.versionCodeInput.value = p.versionCode || 1;
    el.appDescriptionInput.value = p.description || '';

    el.themeColorPicker.value = normalizeHex(p.themeColor, '#34D399');
    el.themeColorHex.value = p.themeColor || '#34D399';

    el.statusBarColorPicker.value = normalizeHex(p.statusBarColor || p.themeColor, '#34D399');
    el.statusBarColorHex.value = p.statusBarColor || '';

    el.navBarColorPicker.value = normalizeHex(p.navigationBarColor, '#0C0D10');
    el.navBarColorHex.value = p.navigationBarColor || '#0C0D10';

    el.iconBgColorPicker.value = normalizeHex(p.iconBgColor, '#15171C');
    el.iconBgColorHex.value = p.iconBgColor || '';

    el.shapeSegBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.iconShape === (p.iconShape || 'rounded')));

    el.splashEnabledCheck.checked = p.splashEnabled !== false;
    el.splashColorPicker.value = normalizeHex(p.splashColor, '#0C0D10');
    el.splashColorHex.value = p.splashColor || '#0C0D10';
    el.splashDurationRange.value = p.splashDuration ?? 450;
    el.splashDurationVal.textContent = `${el.splashDurationRange.value}ms`;
    el.splashSummaryTag.textContent = p.splashEnabled ? `Enabled · ${p.splashDuration}ms` : 'Disabled';

    el.offlinePageCheck.checked = p.offlinePage !== false;
    el.offlineNetworkCheck.checked = p.offlinePage !== false;
    el.offlineHeadingInput.value = p.offlineHeading || 'No Internet Connection';
    el.offlineDescriptionInput.value = p.offlineDescription || 'Please check your Wi-Fi or mobile data connection and try again.';
    el.offlineRetryTextInput.value = p.offlineRetryText || 'Retry Connection';
    el.offlineSummaryTag.textContent = p.offlinePage ? 'Native Fallback On' : 'Disabled';

    // Sync [data-setting] controls
    document.querySelectorAll('[data-setting]').forEach((ctrl) => {
      const key = ctrl.dataset.setting;
      if (ctrl.type === 'checkbox') ctrl.checked = Boolean(p[key]);
      else ctrl.value = p[key] ?? '';
    });

    // Sync permissions checkboxes
    const permSet = new Set(Array.isArray(p.permissions) ? p.permissions : []);
    document.querySelectorAll('[data-perm]').forEach((chk) => {
      chk.checked = permSet.has(chk.dataset.perm);
    });

    updateIdentityVisuals();
    updatePreviewChrome();
    updateBuildReadiness();
    updateUnsavedIndicator();
    redrawCropCanvas();
  }

  function updateIdentityVisuals() {
    const p = state.project;
    el.identityNameText.textContent = p.appName || 'My App';
    el.identityPkgText.textContent = p.packageName || 'com.webtoapp.myapp';
    el.identityVersionText.textContent = `v${p.versionName || '1.0.0'} (${p.versionCode || 1})`;
    const color = normalizeHex(p.themeColor, '#34D399');
    el.identityColorDot.style.background = color;
    el.identityColorText.textContent = color;

    const initial = ((p.appName || 'A').trim()[0] || 'A').toUpperCase();
    el.identityIconFallback.textContent = initial;
    if (p.iconUrl) {
      el.identityIconImg.src = p.iconUrl;
      el.identityIconImg.classList.remove('hidden');
      el.identityIconFallback.classList.add('hidden');
    } else {
      el.identityIconImg.classList.add('hidden');
      el.identityIconFallback.classList.remove('hidden');
    }
    el.identityIconBox.style.background = p.iconBgColor || (p.iconUrl ? '#15171C' : color);
    el.identityIconBox.style.color = p.iconBgColor ? '#F4F4F5' : '#071710';

    el.mobileStickySummary.textContent = p.url ? `${p.appName || 'App'} · ${p.packageName}` : 'Enter a URL to begin';

    const pkgOk = isValidPackageId(p.packageName);
    el.packageNameInput.classList.toggle('is-invalid', Boolean(p.packageName && !pkgOk));
    el.packageErrorMsg.classList.toggle('hidden', !p.packageName || pkgOk);
    if (p.packageName && !pkgOk) {
      el.packageErrorMsg.textContent = 'Must use lowercase reverse-domain segments (e.g. com.company.app).';
    }
  }

  function updatePreviewChrome() {
    const p = state.project;
    const theme = normalizeHex(p.themeColor, '#34D399');
    const statusBg = normalizeHex(p.statusBarColor || theme, theme);
    const navBg = normalizeHex(p.navigationBarColor, '#0C0D10');

    el.phoneStatusBar.style.background = statusBg;
    el.phoneStatusBar.classList.toggle('hidden', p.enableImmersiveMode || p.showStatusBar === false);

    el.phoneNativeToolbar.style.background = theme;
    el.phoneNativeToolbar.classList.toggle('hidden', !p.showToolbar);
    el.phoneToolbarTitle.textContent = p.appName || 'My App';

    el.phoneProgressBar.style.background = theme;
    el.phoneNavBar.style.background = navBg;
    el.phoneNavBar.classList.toggle('hidden', p.enableImmersiveMode || p.showNavigationBar === false);

    // Orientation, size, zoom, dark preview
    el.phoneDevice.classList.toggle('is-landscape', state.previewOrientation === 'landscape');
    el.phoneDevice.classList.remove('size-sm', 'size-md', 'size-lg');
    el.phoneDevice.classList.add(`size-${state.previewSize}`);
    el.phoneDevice.classList.toggle('is-dark-preview', state.previewDarkSurface || p.darkMode === 'always');
    el.phoneDevice.style.transform = `scale(${state.previewZoom})`;

    // Splash & Offline Layers
    el.phoneSplashLayer.style.background = normalizeHex(p.splashColor, '#0C0D10');
    el.splashSimName.textContent = p.appName || 'My App';
    el.splashEmblemBox.style.background = p.iconBgColor || theme;
    el.splashEmblemChar.textContent = ((p.appName || 'A').trim()[0] || 'A').toUpperCase();
    if (p.iconUrl) {
      el.splashEmblemImg.src = p.iconUrl;
      el.splashEmblemImg.classList.remove('hidden');
      el.splashEmblemChar.classList.add('hidden');
    } else {
      el.splashEmblemImg.classList.add('hidden');
      el.splashEmblemChar.classList.remove('hidden');
    }

    el.offlineSimTitle.textContent = p.offlineHeading || 'No Internet Connection';
    el.offlineSimDesc.textContent = p.offlineDescription || 'Please check your Wi-Fi or mobile data connection and try again.';
    el.offlineSimRetryBtn.textContent = p.offlineRetryText || 'Retry Connection';

    el.phoneSplashLayer.classList.toggle('hidden', state.previewLayer !== 'splash');
    el.phoneOfflineLayer.classList.toggle('hidden', state.previewLayer !== 'offline');
  }

  function setPreviewLayer(layer) {
    state.previewLayer = layer;
    el.previewLayerBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.previewLayer === layer));
    updatePreviewChrome();
  }

  function updateBuildReadiness() {
    const p = state.project;
    const urlCheck = validateWebUrl(p.url);
    const nameOk = Boolean((p.appName || '').trim());
    const pkgOk = isValidPackageId(p.packageName);
    const vcOk = Number(p.versionCode) >= 1;

    el.readyUrlCheck.className = `ready-item ${urlCheck.valid ? 'is-ready' : 'is-missing'}`;
    el.readyUrlCheck.textContent = urlCheck.valid ? 'URL Valid' : 'URL Missing';

    el.readyNameCheck.className = `ready-item ${nameOk ? 'is-ready' : 'is-missing'}`;
    el.readyNameCheck.textContent = nameOk ? 'Name Ready' : 'Name Missing';

    el.readyPkgCheck.className = `ready-item ${pkgOk ? 'is-ready' : 'is-missing'}`;
    el.readyPkgCheck.textContent = pkgOk ? 'Package Valid' : 'Invalid Package ID';

    el.readyVersionCheck.className = `ready-item ${vcOk ? 'is-ready' : 'is-missing'}`;
    el.readyVersionCheck.textContent = vcOk ? `v${p.versionName || '1.0.0'} (${p.versionCode || 1})` : 'Invalid Version Code';

    el.buildTargetSummary.textContent = urlCheck.valid ? `${p.appName} (${p.packageName}) -> ${urlCheck.url}` : 'Complete URL & App Identity before building';
    el.buildEngineSummary.textContent = p.engine === 'gradle'
      ? 'Engine: Local Android Gradle SDK (Native Java + Resource Compile)'
      : 'Engine: Instant Binary Builder (<1s R8 Release Patcher)';

    el.buildApkBtn.disabled = state.building || !(urlCheck.valid && nameOk && pkgOk && vcOk);
  }

  // ==================== WEBSITE ANALYSIS & PREVIEW LOADING ====================
  function showPreviewState(mode, details = {}) {
    setPreviewLayer('live');
    el.phoneProgressBar.classList.toggle('hidden', mode !== 'connecting' && mode !== 'loading');
    el.phoneIframe.classList.toggle('hidden', mode !== 'loaded');
    el.phoneStateOverlay.classList.toggle('hidden', mode === 'loaded');
    el.overlayActions.classList.add('hidden');
    el.overlayOpenWebsiteBtn.classList.add('hidden');
    el.overlayRetryBtn.classList.add('hidden');

    if (mode === 'waiting') {
      el.overlayTitle.textContent = 'Waiting for Website URL';
      el.overlayDesc.textContent = 'Enter a URL in Step 1 to inspect metadata and preview the mobile layout.';
    } else if (mode === 'connecting') {
      el.overlayTitle.textContent = 'Connecting to Website...';
      el.overlayDesc.textContent = 'Inspecting HTTP headers, manifest, and embedding policy.';
    } else if (mode === 'loading') {
      el.overlayTitle.textContent = 'Loading Website Preview...';
      el.overlayDesc.textContent = details.url || '';
    } else if (mode === 'restricted') {
      el.overlayTitle.textContent = 'Iframe Embedding Restricted';
      el.overlayDesc.textContent = `${details.reason || 'Security headers block third-party browser iframes.'} Native Android WebView loads this site normally inside the APK.`;
      el.overlayActions.classList.remove('hidden');
      el.overlayOpenWebsiteBtn.href = details.url || '#';
      el.overlayOpenWebsiteBtn.classList.remove('hidden');
      el.overlayRetryBtn.classList.remove('hidden');
    } else if (mode === 'failed') {
      el.overlayTitle.textContent = 'Preview Connection Failed';
      el.overlayDesc.textContent = details.reason || 'Could not retrieve the remote page for browser preview.';
      el.overlayActions.classList.remove('hidden');
      if (details.url) {
        el.overlayOpenWebsiteBtn.href = details.url;
        el.overlayOpenWebsiteBtn.classList.remove('hidden');
      }
      el.overlayRetryBtn.classList.remove('hidden');
    }
  }

  async function loadWebsitePreview(targetUrl, embeddingInfo = null) {
    if (!targetUrl) {
      showPreviewState('waiting');
      return;
    }

    if (embeddingInfo && embeddingInfo.embeddable === false) {
      showPreviewState('restricted', { url: targetUrl, reason: embeddingInfo.reason });
      return;
    }

    showPreviewState('loading', { url: targetUrl });
    const proxyUrl = `/api/proxy?url=${encodeURIComponent(targetUrl)}`;

    try {
      const probe = await fetch(proxyUrl, { method: 'GET' });
      if (probe.status === 403) {
        let info = {};
        try { info = await probe.json(); } catch { }
        showPreviewState('restricted', {
          url: targetUrl,
          reason: info.reason || 'Remote server sent X-Frame-Options or CSP frame-ancestors restriction.',
        });
        return;
      }
      if (!probe.ok) {
        showPreviewState('failed', { url: targetUrl, reason: `Proxy returned HTTP ${probe.status}` });
        return;
      }
    } catch (err) {
      showPreviewState('failed', { url: targetUrl, reason: err.message });
      return;
    }

    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        showPreviewState('loaded');
      }
    }, 5500);

    el.phoneIframe.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        showPreviewState('loaded');
      }
    };
    el.phoneIframe.src = proxyUrl;
  }

  async function analyzeWebsiteUrl(autoApplyAll = false) {
    const check = validateWebUrl(el.urlInput.value);
    if (!check.valid) {
      el.urlInput.classList.add('is-invalid');
      el.urlValidationMsg.textContent = check.reason || 'Enter a website URL to analyze.';
      el.urlValidationMsg.classList.remove('hidden');
      return;
    }

    el.urlInput.classList.remove('is-invalid');
    el.urlValidationMsg.classList.add('hidden');
    el.urlInput.value = check.url;
    state.project.url = check.url;
    saveDraft();

    state.analyzing = true;
    el.analyzeBtn.disabled = true;
    el.analyzeBtn.querySelector('.btn-label').textContent = 'Analyzing...';
    el.urlConnBadge.className = 'conn-badge';
    el.urlConnBadge.textContent = 'Connecting...';
    el.metadataSkeleton.classList.remove('hidden');
    el.detectedMetaCard.classList.add('hidden');
    showPreviewState('connecting');

    try {
      const res = await fetch(`/api/metadata?url=${encodeURIComponent(check.url)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

      state.lastAnalysis = data;
      el.metadataSkeleton.classList.add('hidden');
      el.detectedMetaCard.classList.remove('hidden');

      const restricted = data.embedding && data.embedding.embeddable === false;
      el.urlConnBadge.className = `conn-badge ${restricted ? 'is-warn' : 'is-ok'}`;
      el.urlConnBadge.textContent = restricted
        ? `Connected (${data.statusCode || 200} · Embed Restricted)`
        : `Connected (HTTP ${data.statusCode || 200})`;

      // Populate detected signals panel
      el.sigTitle.textContent = data.title || data.appName || '—';
      el.sigThemeColor.textContent = data.themeColor || 'Default';
      el.sigHttps.textContent = data.security?.isHttps
        ? `HTTPS${data.security.hsts ? ' + HSTS' : ''}`
        : 'HTTP (Cleartext)';
      el.sigViewport.textContent = data.mobile?.hasViewportMeta
        ? `${data.mobile.isResponsive ? 'Responsive' : 'Configured'} (${data.mobile.score}/100)`
        : 'Missing Viewport Meta';
      el.sigManifest.textContent = data.pwa?.hasManifest
        ? (data.pwa.manifestDetails?.name || 'Present')
        : 'Not Found';
      el.sigDescription.textContent = data.description || 'None detected';

      // Apply detected metadata unless user explicitly overrode them
      applyDetectedMetadata(data, autoApplyAll);
      applyRecommendedPermissions(data.permissions || []);
      renderCompatibilityDashboard(data.compatibility);

      await loadWebsitePreview(data.url || check.url, data.embedding);
      showToast('Website analyzed and preview updated', 'success');
    } catch (err) {
      el.metadataSkeleton.classList.add('hidden');
      el.urlConnBadge.className = 'conn-badge is-err';
      el.urlConnBadge.textContent = 'Connection Failed';
      el.urlValidationMsg.textContent = err.message;
      el.urlValidationMsg.classList.remove('hidden');
      showPreviewState('failed', { url: check.url, reason: err.message });
      showToast(err.message, 'error');
    } finally {
      state.analyzing = false;
      el.analyzeBtn.disabled = false;
      el.analyzeBtn.querySelector('.btn-label').textContent = 'Analyze';
      updateBuildReadiness();
    }
  }

  function applyDetectedMetadata(data, force = false) {
    const p = state.project;
    if (force || !state.userOverrides.appName) {
      p.appName = data.appName || data.title || 'My App';
    }
    if (force || !state.userOverrides.packageName) {
      p.packageName = data.packageName || suggestPackageName(p.appName, p.url);
    }
    if ((force || !state.userOverrides.themeColor) && data.themeColor) {
      p.themeColor = data.themeColor;
    }
    if (data.description && !p.description) {
      p.description = data.description;
    }
    if (data.favicon) {
      p.detectedFavicon = data.favicon;
      if (force || !state.userOverrides.icon) {
        p.iconUrl = data.favicon;
        loadCropImageSource(data.favicon);
      }
    }
    syncFormFromProject();
    saveDraft();
  }

  function applyRecommendedPermissions(serverPerms) {
    // Only mark detected badges and pre-enable when user hasn't edited permissions manually
    const names = new Set(serverPerms.filter((x) => x.enabled !== false).map((x) => x.permission));
    $('recPermCamera').classList.toggle('hidden', !names.has('android.permission.CAMERA'));
    $('recPermMic').classList.toggle('hidden', !names.has('android.permission.RECORD_AUDIO'));
    $('recPermLocation').classList.toggle('hidden', !names.has('android.permission.ACCESS_FINE_LOCATION'));
    $('recPermNotif').classList.toggle('hidden', !names.has('android.permission.POST_NOTIFICATIONS'));

    if (!state.project.permissions || state.project.permissions.length === 0) {
      const optional = Array.from(names).filter((perm) =>
        ['android.permission.CAMERA', 'android.permission.RECORD_AUDIO', 'android.permission.ACCESS_FINE_LOCATION', 'android.permission.POST_NOTIFICATIONS'].includes(perm)
      );
      state.project.permissions = optional;
      syncFormFromProject();
      state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
      updateUnsavedIndicator();
    }
  }

  // ==================== 11-CATEGORY COMPATIBILITY DASHBOARD ====================
  function renderCompatibilityDashboard(report) {
    if (!report || !Array.isArray(report.checks)) {
      el.compatChecksList.innerHTML = '<div class="empty-inline">Analyze a website in Step 1 to run all 11 WebView diagnostic checks.</div>';
      el.statPassed.textContent = '0';
      el.statWarning.textContent = '0';
      el.statFailed.textContent = '0';
      el.statUntested.textContent = '0';
      return;
    }

    const s = report.summary || {};
    el.statPassed.textContent = String(s.passed ?? 0);
    el.statWarning.textContent = String(s.warning ?? 0);
    el.statFailed.textContent = String(s.failed ?? 0);
    el.statUntested.textContent = String(s.notTested ?? 0);

    el.compatChecksList.innerHTML = report.checks.map((item) => {
      const cls = item.status === 'Not Tested' ? 'NotTested' : item.status;
      const scopeLabel = item.verificationScope === 'automated' ? 'Automated check' : 'Needs device test';
      const showRec = item.status !== 'Passed' && item.recommendation;
      return `
        <div class="compat-row">
          <div class="compat-row-top">
            <span class="compat-cat">${escapeHtml(item.category)}</span>
            <div class="compat-badges">
              <span class="scope-tag">${scopeLabel}</span>
              <span class="diag-pill ${cls}">${escapeHtml(item.status)}</span>
            </div>
          </div>
          <div class="compat-evidence">${escapeHtml(item.explanation)} <span class="mono">(${escapeHtml(item.evidence)})</span></div>
          ${showRec ? `<div class="compat-rec">Recommendation: ${escapeHtml(item.recommendation)}</div>` : ''}
        </div>
      `;
    }).join('');
  }

  // ==================== ICON CROPPER & EDITOR ====================
  function loadCropImageSource(src) {
    state.rawCropSource = src || '';
    state.cropZoom = 1;
    state.cropPanX = 0;
    state.cropPanY = 0;
    el.iconZoomRange.value = '1';
    el.iconZoomValue.textContent = '1.0x';
    if (!src) {
      state.cropImageObj = null;
      redrawCropCanvas();
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      state.cropImageObj = img;
      redrawCropCanvas();
    };
    img.onerror = () => {
      state.cropImageObj = null;
      redrawCropCanvas();
    };
    img.src = src;
  }

  function redrawCropCanvas() {
    const canvas = el.iconCropCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);

    const bg = state.project.iconBgColor;
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);
    } else {
      ctx.fillStyle = '#0C0D10';
      ctx.fillRect(0, 0, size, size);
    }

    if (state.cropImageObj) {
      const img = state.cropImageObj;
      const baseScale = Math.min(size / img.width, size / img.height);
      const scale = baseScale * state.cropZoom;
      const w = img.width * scale;
      const h = img.height * scale;
      const x = (size - w) / 2 + state.cropPanX;
      const y = (size - h) / 2 + state.cropPanY;
      ctx.drawImage(img, x, y, w, h);
    } else {
      ctx.fillStyle = normalizeHex(state.project.themeColor, '#34D399');
      ctx.fillRect(14, 14, size - 28, size - 28);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 48px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const ch = ((state.project.appName || 'A').trim()[0] || 'A').toUpperCase();
      ctx.fillText(ch, size / 2, size / 2 + 2);
    }

    const previewUrl = state.project.iconUrl || '';
    [el.previewShapeRounded, el.previewShapeSquare, el.previewShapeAdaptive].forEach((thumb) => {
      thumb.style.backgroundImage = previewUrl ? `url("${previewUrl}")` : 'none';
      thumb.style.backgroundColor = bg || normalizeHex(state.project.themeColor, '#34D399');
    });
  }

  function exportCroppedIconToProject() {
    const off = document.createElement('canvas');
    off.width = 512;
    off.height = 512;
    const ctx = off.getContext('2d');
    const bg = state.project.iconBgColor;
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 512);
    }
    if (state.cropImageObj) {
      const img = state.cropImageObj;
      const baseScale = Math.min(512 / img.width, 512 / img.height);
      const scale = baseScale * state.cropZoom;
      const ratio = 512 / el.iconCropCanvas.width;
      const w = img.width * scale;
      const h = img.height * scale;
      const x = (512 - w) / 2 + state.cropPanX * ratio;
      const y = (512 - h) / 2 + state.cropPanY * ratio;
      ctx.drawImage(img, x, y, w, h);
    } else {
      return;
    }
    state.project.iconUrl = off.toDataURL('image/png');
    state.userOverrides.icon = true;
    syncFormFromProject();
    saveDraft();
    showToast('Icon crop applied', 'success');
  }

  // ==================== BUILD EXECUTION ====================
  async function startBuild() {
    if (state.building) return;
    const urlCheck = validateWebUrl(state.project.url);
    if (!urlCheck.valid || !isValidPackageId(state.project.packageName) || !(state.project.appName || '').trim()) {
      showToast('Please complete valid URL, App Name, and Package ID before building.', 'error');
      return;
    }

    state.building = true;
    updateBuildReadiness();
    el.buildProgressCard.classList.remove('hidden');
    el.buildResultCard.classList.add('hidden');
    el.buildProgressTitle.textContent = 'Building Signed Android APK...';
    el.buildProgressStep.textContent = 'Submitting build payload...';
    el.buildLogsPre.textContent = '';
    el.buildProgressFill.style.width = '18%';
    el.buildProgressFill.classList.add('is-indeterminate');

    const startMs = Date.now();
    const timerInterval = setInterval(() => {
      el.buildElapsedBadge.textContent = `${((Date.now() - startMs) / 1000).toFixed(1)}s`;
    }, 100);

    const payload = { ...state.project, url: urlCheck.url };
    delete payload.detectedFavicon;

    // Normalize optional Location permissions pair cleanly
    const permList = new Set(payload.permissions || []);
    if (permList.has('android.permission.ACCESS_FINE_LOCATION')) {
      permList.add('android.permission.ACCESS_COARSE_LOCATION');
    }
    payload.permissions = Array.from(permList);

    try {
      if (payload.engine === 'gradle' && state.engineInfo.gradleAvailable) {
        await runGradleAsyncBuild(payload);
      } else {
        await runInstantBinaryBuild(payload);
      }
      await loadHistoryAndRefreshDashboards();
      saveAppSnapshotToLocal();
      state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
      updateUnsavedIndicator();
      showToast('Signed APK built successfully', 'success');
    } catch (err) {
      el.buildProgressFill.classList.remove('is-indeterminate');
      el.buildProgressFill.style.width = '100%';
      el.buildProgressTitle.textContent = 'Build Failed';
      el.buildProgressStep.textContent = err.message;
      showToast(err.message, 'error');
    } finally {
      clearInterval(timerInterval);
      state.building = false;
      updateBuildReadiness();
    }
  }

  async function runInstantBinaryBuild(payload) {
    el.buildProgressStep.textContent = 'Patching manifest, launcher icons, and signing with RSA-2048...';
    const res = await fetch('/api/build-instant?format=binary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      let msg = `Build failed (${res.status})`;
      try {
        const j = await res.json();
        if (j.error) msg = j.error;
        if (Array.isArray(j.logs)) el.buildLogsPre.textContent = j.logs.join('\n');
      } catch { }
      throw new Error(msg);
    }

    const metaHeader = res.headers.get('X-LTA-Meta');
    let meta = {};
    if (metaHeader) {
      try { meta = JSON.parse(atob(metaHeader)); } catch { }
    }

    const blob = await res.blob();
    if (state.blobDownloadUrl) URL.revokeObjectURL(state.blobDownloadUrl);
    state.blobDownloadUrl = URL.createObjectURL(blob);

    el.buildProgressFill.classList.remove('is-indeterminate');
    el.buildProgressFill.style.width = '100%';
    el.buildProgressTitle.textContent = 'APK Compilation Complete';
    el.buildProgressStep.textContent = meta.step || 'APK Ready for Installation!';
    if (Array.isArray(meta.logs)) {
      el.buildLogsPre.textContent = meta.logs.join('\n');
    }

    presentBuildResult({
      ...meta,
      blobUrl: state.blobDownloadUrl,
    });
  }

  async function runGradleAsyncBuild(payload) {
    const startRes = await fetch('/api/build', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const startData = await startRes.json();
    if (!startRes.ok) throw new Error(startData.error || 'Failed to queue Gradle build');

    const jobId = startData.jobId;
    while (true) {
      await new Promise((r) => setTimeout(r, 1200));
      const stRes = await fetch(`/api/status/${encodeURIComponent(jobId)}`);
      const job = await stRes.json();
      if (!stRes.ok) throw new Error(job.error || 'Status check failed');

      el.buildProgressStep.textContent = job.step || 'Building...';
      if (job.progress > 0) {
        el.buildProgressFill.classList.remove('is-indeterminate');
        el.buildProgressFill.style.width = `${Math.min(100, job.progress)}%`;
      }
      if (Array.isArray(job.logs)) {
        el.buildLogsPre.textContent = job.logs.join('\n');
      }

      if (job.status === 'done') {
        presentBuildResult(job);
        return;
      }
      if (job.status === 'failed') {
        throw new Error(job.error || 'Gradle compilation failed');
      }
    }
  }

  function presentBuildResult(meta) {
    state.lastBuildResult = meta;
    el.buildResultCard.classList.remove('hidden');
    el.resultSubtitle.textContent = `${meta.apkName || 'app.apk'} · Verified v2 Signature`;
    el.resBuildId.textContent = (meta.jobId || '').slice(0, 18) + '...';
    el.resCompletedAt.textContent = meta.completedAt ? new Date(meta.completedAt).toLocaleString() : new Date().toLocaleString();
    el.resVersion.textContent = `v${meta.versionName || state.project.versionName} (${meta.versionCode || state.project.versionCode})`;
    el.resSize.textContent = meta.apkSize || '—';
    el.resSha256.textContent = meta.certSha256 || '—';

    if (meta.qrCode) {
      el.resultQrImg.src = meta.qrCode;
      el.resultQrImg.classList.remove('hidden');
      el.resultQrNote.textContent = meta.isLocalUrl
        ? 'Local URL QR — phone must be on same Wi-Fi/host'
        : 'Scan on Android device to download APK';
    } else {
      el.resultQrImg.classList.add('hidden');
      el.resultQrNote.textContent = 'Direct browser download ready (serverless session artifact)';
    }
  }

  function triggerApkDownload(result = state.lastBuildResult) {
    if (!result) return;
    const href = result.downloadUrl || result.blobUrl;
    if (!href) {
      showToast('Download artifact unavailable for this build.', 'error');
      return;
    }
    const a = document.createElement('a');
    a.href = href;
    a.download = result.apkName || 'linktoapp.apk';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // ==================== MY APPS & BUILD HISTORY ====================
  function saveAppSnapshotToLocal() {
    try {
      const list = JSON.parse(localStorage.getItem(APPS_KEY) || '[]');
      const snapshot = { ...state.project, updatedAt: Date.now() };
      delete snapshot.iconUrl;
      delete snapshot.detectedFavicon;
      const idx = list.findIndex((x) => x.packageName === snapshot.packageName);
      if (idx >= 0) list[idx] = snapshot;
      else list.unshift(snapshot);
      localStorage.setItem(APPS_KEY, JSON.stringify(list.slice(0, 40)));
    } catch { }
  }

  async function loadHistoryAndRefreshDashboards() {
    try {
      const res = await fetch('/api/history');
      if (res.ok) {
        state.historyItems = await res.json();
      }
    } catch { }

    let savedConfigs = [];
    try { savedConfigs = JSON.parse(localStorage.getItem(APPS_KEY) || '[]'); } catch { }

    // Build project map keyed by packageName combining server build records + local configs
    const byPkg = new Map();
    for (const h of state.historyItems) {
      const pkg = h.packageName || h.jobId;
      if (!byPkg.has(pkg)) {
        byPkg.set(pkg, {
          packageName: pkg,
          appName: h.appName || 'Untitled App',
          url: h.url || '',
          themeColor: h.themeColor || '#34D399',
          versionName: h.versionName || '1.0.0',
          versionCode: h.versionCode || 1,
          latestStatus: h.status || 'done',
          latestJob: h,
          buildCount: 0,
          updatedAt: h.createdAt || 0,
          savedConfig: savedConfigs.find((c) => c.packageName === pkg) || null,
        });
      }
      byPkg.get(pkg).buildCount += 1;
    }

    state.savedApps = Array.from(byPkg.values());
    el.navAppsCount.textContent = String(state.savedApps.length);
    el.navHistoryCount.textContent = String(state.historyItems.length);

    if (state.view === 'apps') renderMyApps();
    if (state.view === 'history') renderBuildHistory();
  }

  function renderMyApps() {
    const query = (el.appsSearchInput.value || '').trim().toLowerCase();
    const filter = el.appsFilterSelect.value;
    const sort = el.appsSortSelect.value;

    let items = state.savedApps.filter((app) => {
      if (filter !== 'all' && app.latestStatus !== filter) return false;
      if (query) {
        const hay = `${app.appName} ${app.packageName} ${app.url}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    items.sort((a, b) => {
      if (sort === 'name') return a.appName.localeCompare(b.appName);
      if (sort === 'builds') return b.buildCount - a.buildCount;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    if (items.length === 0) {
      el.myAppsGrid.innerHTML = `<div class="empty-inline" style="grid-column:1/-1">No matching Android apps yet. Build an APK from the Builder tab to populate your workspace.</div>`;
      return;
    }

    el.myAppsGrid.innerHTML = items.map((app) => {
      const ch = escapeHtml(((app.appName || 'A').trim()[0] || 'A').toUpperCase());
      const bg = normalizeHex(app.themeColor, '#34D399');
      const hasDl = Boolean(app.latestJob?.downloadUrl);
      const pkgSafe = escapeHtml(app.packageName);
      const statusCls = app.latestStatus === 'done' ? 'Passed' : 'Failed';
      return `
        <article class="app-project-card" data-app-pkg="${pkgSafe}">
          <div class="app-card-top">
            <div class="app-avatar" style="background:${bg}">${ch}</div>
            <div class="app-card-titles">
              <div class="app-card-name">${escapeHtml(app.appName)}</div>
              <div class="app-card-pkg mono">${pkgSafe}</div>
            </div>
            <span class="diag-pill ${statusCls}">${app.latestStatus === 'done' ? 'Ready' : 'Failed'}</span>
          </div>
          <div class="app-card-url mono">${escapeHtml(app.url)}</div>
          <div class="app-card-meta">
            <span>v${escapeHtml(app.versionName)} (${app.versionCode})</span>
            <span>·</span>
            <span>${app.buildCount} build${app.buildCount === 1 ? '' : 's'}</span>
            ${app.latestJob?.apkSize ? `<span>· ${escapeHtml(app.latestJob.apkSize)}</span>` : ''}
          </div>
          <div class="app-card-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-app-action="edit" data-pkg="${pkgSafe}">Edit</button>
            <button type="button" class="btn btn-primary btn-sm" data-app-action="rebuild" data-pkg="${pkgSafe}">Rebuild</button>
            <button type="button" class="btn btn-ghost btn-sm" data-app-action="duplicate" data-pkg="${pkgSafe}">Duplicate</button>
            <button type="button" class="btn btn-ghost btn-sm" data-app-action="rename" data-pkg="${pkgSafe}">Rename</button>
            ${hasDl ? `<a href="${escapeHtml(app.latestJob.downloadUrl)}" class="btn btn-ghost btn-sm" download>Download</a>` : ''}
            <button type="button" class="btn btn-danger btn-sm" data-app-action="delete" data-pkg="${pkgSafe}">Delete</button>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderBuildHistory() {
    const query = (el.historySearchInput.value || '').trim().toLowerCase();
    const filter = el.historyStatusFilter.value;

    const rows = state.historyItems.filter((item) => {
      if (filter !== 'all' && item.status !== filter) return false;
      if (query) {
        const hay = `${item.jobId} ${item.appName} ${item.packageName} ${item.url}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    if (rows.length === 0) {
      el.historyTableBody.innerHTML = '<tr><td colspan="7"><div class="empty-inline">No build runs match the current filter.</div></td></tr>';
      return;
    }

    el.historyTableBody.innerHTML = rows.map((item) => {
      const id = escapeHtml(item.jobId);
      const statusCls = item.status === 'done' ? 'Passed' : 'Failed';
      const elapsed = item.elapsedMs ? `${(item.elapsedMs / 1000).toFixed(2)}s` : '—';
      const dateStr = item.createdAt ? new Date(item.createdAt).toLocaleString() : '—';
      return `
        <tr>
          <td>
            <div style="font-weight:600">${escapeHtml(item.appName || 'App')}</div>
            <div class="mono" style="font-size:11px;color:var(--text-secondary)">${escapeHtml(item.packageName || '')}</div>
          </td>
          <td>
            <div class="mono" style="font-size:12px">v${escapeHtml(item.versionName || '1.0.0')} (${item.versionCode || 1})</div>
            <div class="mono" style="font-size:11px;color:var(--text-secondary)">#${escapeHtml((item.jobId || '').slice(0, 12))}</div>
          </td>
          <td><span class="diag-pill ${statusCls}">${escapeHtml(item.status === 'done' ? 'Success' : 'Failed')}</span></td>
          <td>
            <div>${escapeHtml(item.engine === 'gradle' ? 'Gradle SDK' : 'Instant Binary')}</div>
            <div class="mono" style="font-size:11px;color:var(--text-secondary)">${elapsed}</div>
          </td>
          <td class="mono">${escapeHtml(item.apkSize || '—')}</td>
          <td style="font-size:12px;color:var(--text-secondary)">${escapeHtml(dateStr)}</td>
          <td class="text-right">
            <div class="btn-row justify-end">
              <button type="button" class="btn btn-ghost btn-sm" data-hist-action="logs" data-id="${id}">Logs</button>
              ${item.downloadUrl ? `<a href="${escapeHtml(item.downloadUrl)}" class="btn btn-secondary btn-sm" download>APK</a>` : ''}
              <button type="button" class="btn btn-ghost btn-sm" data-hist-action="retry" data-id="${id}">Load</button>
              <button type="button" class="btn btn-danger btn-sm" data-hist-action="delete" data-id="${id}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function loadAppIntoBuilder(pkg, { asDuplicate = false, triggerBuild = false } = {}) {
    const app = state.savedApps.find((a) => a.packageName === pkg);
    if (!app) return;
    const base = app.savedConfig ? { ...getDefaultProject(), ...app.savedConfig } : {
      ...getDefaultProject(),
      url: app.url,
      appName: app.appName,
      packageName: app.packageName,
      themeColor: app.themeColor,
      versionName: app.versionName,
      versionCode: app.versionCode,
    };
    if (asDuplicate) {
      base.appName = `${base.appName} Copy`.slice(0, 50);
      base.packageName = `${base.packageName}copy`.slice(0, 58);
      base.versionCode = 1;
    }
    state.project = base;
    state.userOverrides = { appName: true, packageName: true, themeColor: true, icon: false };
    state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
    syncFormFromProject();
    saveDraft();
    switchView('builder');
    if (triggerBuild) {
      switchStep(4);
      startBuild();
    } else {
      switchStep(asDuplicate ? 2 : 1);
      if (base.url) loadWebsitePreview(base.url);
    }
  }

  // ==================== JSON IMPORT / EXPORT ====================
  function exportProjectJson() {
    const clean = { ...state.project };
    delete clean.iconUrl;
    delete clean.detectedFavicon;
    const blob = new Blob([JSON.stringify({ schema: 'linktoapp-project-v2', project: clean }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(clean.appName || 'linktoapp').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    showToast('Project configuration exported', 'success');
  }

  function handleImportJsonFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const src = parsed.project || parsed;
        if (!src || typeof src !== 'object') throw new Error('Invalid JSON structure');
        const next = getDefaultProject();
        // Whitelist keys only
        for (const k of Object.keys(next)) {
          if (Object.prototype.hasOwnProperty.call(src, k) && typeof src[k] === typeof next[k]) {
            next[k] = src[k];
          }
        }
        if (next.url && !validateWebUrl(next.url).valid) {
          throw new Error('Imported URL must use http:// or https://');
        }
        if (next.packageName && !isValidPackageId(next.packageName)) {
          next.packageName = suggestPackageName(next.appName, next.url);
        }
        next.versionCode = Math.max(1, parseInt(next.versionCode, 10) || 1);
        state.project = next;
        state.userOverrides = { appName: true, packageName: true, themeColor: true, icon: false };
        state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
        syncFormFromProject();
        saveDraft();
        showToast('Project JSON imported and validated', 'success');
        if (next.url) analyzeWebsiteUrl(false);
      } catch (err) {
        showToast('Import failed: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
  }

  // ==================== EVENT BINDINGS ====================
  function bindEvents() {
    el.navTabs.forEach((btn) => btn.addEventListener('click', () => switchView(btn.dataset.view)));
    el.brandHomeLink.addEventListener('click', (e) => { e.preventDefault(); switchView('builder'); });
    el.newAppFromDashBtn.addEventListener('click', () => {
      state.project = getDefaultProject();
      state.lastAnalysis = null;
      state.userOverrides = { appName: false, packageName: false, themeColor: false, icon: false };
      state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
      syncFormFromProject();
      showPreviewState('waiting');
      renderCompatibilityDashboard(null);
      switchView('builder');
      switchStep(1);
    });

    el.openDocsBtn.addEventListener('click', () => openModal('docsModal'));
    el.openInstallGuideBtn.addEventListener('click', () => openModal('installModal'));
    el.openSettingsShortcutBtn.addEventListener('click', openSettingsDrawer);
    el.closeSettingsDrawerBtn.addEventListener('click', closeSettingsDrawer);
    el.settingsDrawerBackdrop.addEventListener('click', closeSettingsDrawer);

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    // Step Switcher
    el.stepPills.forEach((p) => p.addEventListener('click', () => {
      closeSettingsDrawer();
      switchStep(p.dataset.step);
    }));
    el.stepPrevBtn.addEventListener('click', () => switchStep(state.step - 1));
    el.stepNextBtn.addEventListener('click', () => switchStep(state.step + 1));

    // Mobile view toggles
    el.mobileModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mobilePane;
        el.mobileModeBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        el.workspaceConfigPane.classList.toggle('is-mobile-hidden', mode === 'preview');
        el.workspacePreviewPane.classList.toggle('is-mobile-visible', mode === 'preview');
      });
    });
    el.mobileBuildCtaBtn.addEventListener('click', () => {
      switchStep(4);
      startBuild();
    });

    // Import / Export
    el.exportConfigBtn.addEventListener('click', exportProjectJson);
    el.importConfigBtn.addEventListener('click', () => el.importConfigFileInput.click());
    el.importConfigFileInput.addEventListener('change', (e) => {
      handleImportJsonFile(e.target.files[0]);
      e.target.value = '';
    });

    // Step 1 URL controls
    el.urlInput.addEventListener('input', () => {
      el.clearUrlBtn.classList.toggle('hidden', !el.urlInput.value);
      state.project.url = el.urlInput.value;
      updateBuildReadiness();
      saveDraft();
    });
    el.urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') analyzeWebsiteUrl(false);
    });
    el.pasteUrlBtn.addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          el.urlInput.value = text.trim();
          el.clearUrlBtn.classList.remove('hidden');
          analyzeWebsiteUrl(false);
        }
      } catch {
        showToast('Clipboard access denied by browser', 'warning');
      }
    });
    el.clearUrlBtn.addEventListener('click', () => {
      el.urlInput.value = '';
      state.project.url = '';
      el.clearUrlBtn.classList.add('hidden');
      el.urlConnBadge.className = 'conn-badge';
      el.urlConnBadge.textContent = 'Waiting for URL';
      el.detectedMetaCard.classList.add('hidden');
      showPreviewState('waiting');
      updateBuildReadiness();
      saveDraft();
    });
    el.analyzeBtn.addEventListener('click', () => analyzeWebsiteUrl(false));
    el.syncDetectedBtn.addEventListener('click', () => {
      if (state.lastAnalysis) {
        applyDetectedMetadata(state.lastAnalysis, true);
        showToast('Applied detected website values', 'success');
      }
    });

    el.exampleUrlSelect.addEventListener('change', () => {
      if (el.exampleUrlSelect.value) {
        el.urlInput.value = el.exampleUrlSelect.value;
        el.clearUrlBtn.classList.remove('hidden');
        analyzeWebsiteUrl(false);
        el.exampleUrlSelect.value = '';
      }
    });

    el.templateSelect.addEventListener('change', () => {
      const preset = TEMPLATES[el.templateSelect.value];
      if (preset) {
        Object.assign(state.project, preset);
        syncFormFromProject();
        saveDraft();
        showToast(`Applied ${el.templateSelect.options[el.templateSelect.selectedIndex].text.split('(')[0].trim()} preset`, 'success');
      }
    });

    // Step 2 Identity & Color controls
    el.appNameInput.addEventListener('input', () => {
      state.userOverrides.appName = true;
      state.project.appName = el.appNameInput.value;
      updateIdentityVisuals();
      updatePreviewChrome();
      updateBuildReadiness();
      saveDraft();
    });
    el.packageNameInput.addEventListener('input', () => {
      state.userOverrides.packageName = true;
      state.project.packageName = el.packageNameInput.value.toLowerCase();
      updateIdentityVisuals();
      updateBuildReadiness();
      saveDraft();
    });
    el.autoPackageBtn.addEventListener('click', () => {
      state.project.packageName = suggestPackageName(state.project.appName, state.project.url);
      el.packageNameInput.value = state.project.packageName;
      updateIdentityVisuals();
      updateBuildReadiness();
      saveDraft();
    });
    el.versionNameInput.addEventListener('input', () => {
      state.project.versionName = el.versionNameInput.value;
      updateIdentityVisuals();
      updateBuildReadiness();
      saveDraft();
    });
    el.versionCodeInput.addEventListener('input', () => {
      state.project.versionCode = Math.max(1, parseInt(el.versionCodeInput.value, 10) || 1);
      updateIdentityVisuals();
      updateBuildReadiness();
      saveDraft();
    });
    el.appDescriptionInput.addEventListener('input', () => {
      state.project.description = el.appDescriptionInput.value;
      saveDraft();
    });

    // Color pickers
    function bindColorPair(picker, hexInput, prop, allowEmpty = false) {
      picker.addEventListener('input', () => {
        if (prop === 'themeColor') state.userOverrides.themeColor = true;
        state.project[prop] = picker.value.toUpperCase();
        hexInput.value = picker.value.toUpperCase();
        updateIdentityVisuals();
        updatePreviewChrome();
        saveDraft();
      });
      hexInput.addEventListener('input', () => {
        const val = hexInput.value.trim();
        if (allowEmpty && !val) {
          state.project[prop] = '';
          updatePreviewChrome();
          saveDraft();
          return;
        }
        if (isValidHex(val)) {
          if (prop === 'themeColor') state.userOverrides.themeColor = true;
          const norm = normalizeHex(val, '#34D399');
          state.project[prop] = norm;
          picker.value = norm;
          updateIdentityVisuals();
          updatePreviewChrome();
          saveDraft();
        }
      });
    }
    bindColorPair(el.themeColorPicker, el.themeColorHex, 'themeColor');
    bindColorPair(el.statusBarColorPicker, el.statusBarColorHex, 'statusBarColor', true);
    bindColorPair(el.navBarColorPicker, el.navBarColorHex, 'navigationBarColor');
    bindColorPair(el.splashColorPicker, el.splashColorHex, 'splashColor');

    el.matchStatusColorBtn.addEventListener('click', () => {
      state.project.statusBarColor = '';
      el.statusBarColorHex.value = '';
      updatePreviewChrome();
      saveDraft();
    });

    // Icon Editor
    el.uploadIconBtn.addEventListener('click', () => el.iconFileInput.click());
    el.iconFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        state.userOverrides.icon = true;
        state.project.iconUrl = String(reader.result || '');
        loadCropImageSource(state.project.iconUrl);
        updateIdentityVisuals();
        updatePreviewChrome();
        saveDraft();
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    });
    el.fetchFaviconBtn.addEventListener('click', () => {
      if (state.project.detectedFavicon) {
        state.project.iconUrl = state.project.detectedFavicon;
        loadCropImageSource(state.project.iconUrl);
        updateIdentityVisuals();
        updatePreviewChrome();
        saveDraft();
        showToast('Restored website favicon', 'success');
      } else {
        analyzeWebsiteUrl(true);
      }
    });
    el.resetIconBtn.addEventListener('click', () => {
      state.userOverrides.icon = false;
      state.project.iconUrl = '';
      state.project.iconBgColor = '';
      el.iconBgColorHex.value = '';
      loadCropImageSource('');
      updateIdentityVisuals();
      updatePreviewChrome();
      saveDraft();
    });
    el.shapeSegBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.project.iconShape = btn.dataset.iconShape;
        el.shapeSegBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        saveDraft();
      });
    });
    el.iconBgColorPicker.addEventListener('input', () => {
      state.project.iconBgColor = el.iconBgColorPicker.value.toUpperCase();
      el.iconBgColorHex.value = state.project.iconBgColor;
      redrawCropCanvas();
      updateIdentityVisuals();
      saveDraft();
    });
    el.iconBgColorHex.addEventListener('input', () => {
      const val = el.iconBgColorHex.value.trim();
      if (!val) state.project.iconBgColor = '';
      else if (isValidHex(val)) state.project.iconBgColor = normalizeHex(val, '#15171C');
      redrawCropCanvas();
      updateIdentityVisuals();
      saveDraft();
    });
    el.clearIconBgBtn.addEventListener('click', () => {
      state.project.iconBgColor = '';
      el.iconBgColorHex.value = '';
      redrawCropCanvas();
      updateIdentityVisuals();
      saveDraft();
    });
    el.iconZoomRange.addEventListener('input', () => {
      state.cropZoom = parseFloat(el.iconZoomRange.value) || 1;
      el.iconZoomValue.textContent = `${state.cropZoom.toFixed(2).replace(/\.00$/, '.0')}x`;
      redrawCropCanvas();
    });
    el.resetIconCropBtn.addEventListener('click', () => {
      state.cropZoom = 1;
      state.cropPanX = 0;
      state.cropPanY = 0;
      el.iconZoomRange.value = '1';
      el.iconZoomValue.textContent = '1.0x';
      redrawCropCanvas();
    });
    el.applyIconCropBtn.addEventListener('click', exportCroppedIconToProject);

    // Canvas Drag for Icon Crop
    el.iconCropCanvas.addEventListener('pointerdown', (e) => {
      state.draggingCrop = true;
      state.dragStartX = e.clientX - state.cropPanX;
      state.dragStartY = e.clientY - state.cropPanY;
      el.iconCropCanvas.setPointerCapture(e.pointerId);
    });
    el.iconCropCanvas.addEventListener('pointermove', (e) => {
      if (!state.draggingCrop) return;
      state.cropPanX = Math.max(-80, Math.min(80, e.clientX - state.dragStartX));
      state.cropPanY = Math.max(-80, Math.min(80, e.clientY - state.dragStartY));
      redrawCropCanvas();
    });
    el.iconCropCanvas.addEventListener('pointerup', () => { state.draggingCrop = false; });

    // Splash & Offline accordions
    el.splashEnabledCheck.addEventListener('change', () => {
      state.project.splashEnabled = el.splashEnabledCheck.checked;
      el.splashSummaryTag.textContent = state.project.splashEnabled ? `Enabled · ${state.project.splashDuration}ms` : 'Disabled';
      saveDraft();
    });
    el.splashDurationRange.addEventListener('input', () => {
      state.project.splashDuration = Number(el.splashDurationRange.value);
      el.splashDurationVal.textContent = `${state.project.splashDuration}ms`;
      el.splashSummaryTag.textContent = state.project.splashEnabled ? `Enabled · ${state.project.splashDuration}ms` : 'Disabled';
      saveDraft();
    });
    el.previewSplashBtn.addEventListener('click', () => setPreviewLayer('splash'));

    el.offlinePageCheck.addEventListener('change', () => {
      state.project.offlinePage = el.offlinePageCheck.checked;
      el.offlineNetworkCheck.checked = state.project.offlinePage;
      el.offlineSummaryTag.textContent = state.project.offlinePage ? 'Native Fallback On' : 'Disabled';
      updateUnsavedIndicator();
      saveDraft();
    });
    el.offlineHeadingInput.addEventListener('input', () => {
      state.project.offlineHeading = el.offlineHeadingInput.value;
      updatePreviewChrome();
      saveDraft();
    });
    el.offlineDescriptionInput.addEventListener('input', () => {
      state.project.offlineDescription = el.offlineDescriptionInput.value;
      updatePreviewChrome();
      saveDraft();
    });
    el.offlineRetryTextInput.addEventListener('input', () => {
      state.project.offlineRetryText = el.offlineRetryTextInput.value;
      updatePreviewChrome();
      saveDraft();
    });
    el.previewOfflineBtn.addEventListener('click', () => setPreviewLayer('offline'));

    // Step 3 Settings tabs & controls
    el.settingsTabs.forEach((tab) => tab.addEventListener('click', () => switchSettingsTab(tab.dataset.stab)));
    document.querySelectorAll('[data-setting]').forEach((ctrl) => {
      const evt = ctrl.type === 'text' ? 'input' : 'change';
      ctrl.addEventListener(evt, () => {
        const key = ctrl.dataset.setting;
        state.project[key] = ctrl.type === 'checkbox' ? ctrl.checked : ctrl.value;
        if (key === 'offlinePage') {
          el.offlinePageCheck.checked = state.project.offlinePage;
          el.offlineSummaryTag.textContent = state.project.offlinePage ? 'Native Fallback On' : 'Disabled';
        }
        updatePreviewChrome();
        updateBuildReadiness();
        updateUnsavedIndicator();
        saveDraft();
      });
    });
    document.querySelectorAll('[data-perm]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const set = new Set(state.project.permissions || []);
        if (chk.checked) set.add(chk.dataset.perm);
        else set.delete(chk.dataset.perm);
        state.project.permissions = Array.from(set);
        updateUnsavedIndicator();
        saveDraft();
      });
    });

    el.resetSettingsBtn.addEventListener('click', () => {
      const defaults = getDefaultSettings();
      Object.assign(state.project, defaults);
      syncFormFromProject();
      saveDraft();
      showToast('Settings restored to recommended defaults', 'success');
    });
    el.saveSettingsBtn.addEventListener('click', () => {
      state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
      updateUnsavedIndicator();
      saveDraft();
      showToast('Settings saved', 'success');
      if (state.drawerOpen) closeSettingsDrawer();
    });

    // Step 4 Diagnostics & Build
    el.rerunCompatBtn.addEventListener('click', () => analyzeWebsiteUrl(false));
    el.buildApkBtn.addEventListener('click', startBuild);
    el.downloadApkBtn.addEventListener('click', () => triggerApkDownload());
    el.copyDownloadLinkBtn.addEventListener('click', async () => {
      const rel = state.lastBuildResult?.downloadUrl;
      if (!rel) {
        showToast('Direct URL unavailable on ephemeral serverless builds; use Download APK.', 'warning');
        return;
      }
      const full = `${location.origin}${rel}`;
      try {
        await navigator.clipboard.writeText(full);
        showToast('Download URL copied to clipboard', 'success');
      } catch {
        showToast(full, 'success');
      }
    });
    el.viewResultLogsBtn.addEventListener('click', () => {
      el.modalLogsPre.textContent = (state.lastBuildResult?.logs || []).join('\n') || 'No logs recorded.';
      openModal('logsModal');
    });

    // Preview Toolbar
    el.orientPortraitBtn.addEventListener('click', () => {
      state.previewOrientation = 'portrait';
      el.orientPortraitBtn.classList.add('is-active');
      el.orientLandscapeBtn.classList.remove('is-active');
      updatePreviewChrome();
    });
    el.orientLandscapeBtn.addEventListener('click', () => {
      state.previewOrientation = 'landscape';
      el.orientLandscapeBtn.classList.add('is-active');
      el.orientPortraitBtn.classList.remove('is-active');
      updatePreviewChrome();
    });
    el.previewSizeSelect.addEventListener('change', () => {
      state.previewSize = el.previewSizeSelect.value;
      updatePreviewChrome();
    });
    el.previewZoomSelect.addEventListener('change', () => {
      state.previewZoom = parseFloat(el.previewZoomSelect.value) || 1;
      updatePreviewChrome();
    });
    el.previewLayerBtns.forEach((btn) => btn.addEventListener('click', () => setPreviewLayer(btn.dataset.previewLayer)));
    el.previewThemeToggleBtn.addEventListener('click', () => {
      state.previewDarkSurface = !state.previewDarkSurface;
      el.previewThemeToggleBtn.classList.toggle('is-active', state.previewDarkSurface);
      updatePreviewChrome();
    });
    el.previewRefreshBtn.addEventListener('click', () => loadWebsitePreview(state.project.url));
    el.overlayRetryBtn.addEventListener('click', () => loadWebsitePreview(state.project.url));
    el.offlineSimRetryBtn.addEventListener('click', () => setPreviewLayer('live'));
    el.previewFullscreenBtn.addEventListener('click', () => {
      state.previewFullscreen = !state.previewFullscreen;
      el.previewShell.classList.toggle('is-fullscreen', state.previewFullscreen);
      el.previewFullscreenBtn.classList.toggle('is-active', state.previewFullscreen);
    });

    function navigateBackPreview() {
      try { el.phoneIframe.contentWindow.history.back(); } catch { }
    }
    el.phoneToolbarBack.addEventListener('click', navigateBackPreview);
    el.phoneNavBackBtn.addEventListener('click', navigateBackPreview);
    el.phoneToolbarRefresh.addEventListener('click', () => loadWebsitePreview(state.project.url));
    el.phoneNavHomeBtn.addEventListener('click', () => loadWebsitePreview(state.project.url));

    // Dashboards filters & delegation
    el.appsSearchInput.addEventListener('input', renderMyApps);
    el.appsFilterSelect.addEventListener('change', renderMyApps);
    el.appsSortSelect.addEventListener('change', renderMyApps);

    el.myAppsGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-app-action]');
      if (!btn) return;
      const pkg = btn.dataset.pkg;
      const action = btn.dataset.appAction;
      if (action === 'edit') loadAppIntoBuilder(pkg);
      else if (action === 'duplicate') loadAppIntoBuilder(pkg, { asDuplicate: true });
      else if (action === 'rebuild') loadAppIntoBuilder(pkg, { triggerBuild: true });
      else if (action === 'rename') {
        const app = state.savedApps.find((a) => a.packageName === pkg);
        showActionDialog({
          title: 'Rename Application',
          message: `Update the project display name for ${pkg}.`,
          showInput: true,
          inputLabel: 'Application Name',
          inputValue: app?.appName || '',
          confirmLabel: 'Save Name',
          onConfirm: (newName) => {
            if (!newName) return;
            try {
              const saved = JSON.parse(localStorage.getItem(APPS_KEY) || '[]');
              const existing = saved.find((s) => s.packageName === pkg);
              if (existing) existing.appName = newName;
              else saved.unshift({ ...getDefaultProject(), packageName: pkg, appName: newName, url: app?.url || '' });
              localStorage.setItem(APPS_KEY, JSON.stringify(saved));
            } catch { }
            const target = state.savedApps.find((a) => a.packageName === pkg);
            if (target) target.appName = newName;
            renderMyApps();
            showToast('App name updated', 'success');
          },
        });
      } else if (action === 'delete') {
        showActionDialog({
          title: 'Delete App Builds',
          message: `Remove all build entries for ${pkg} from build history?`,
          confirmLabel: 'Delete Builds',
          danger: true,
          onConfirm: async () => {
            const matching = state.historyItems.filter((h) => h.packageName === pkg);
            for (const item of matching) {
              await fetch(`/api/history/${encodeURIComponent(item.jobId)}`, { method: 'DELETE' });
            }
            await loadHistoryAndRefreshDashboards();
            showToast('Removed app builds from history', 'success');
          },
        });
      }
    });

    el.historySearchInput.addEventListener('input', renderBuildHistory);
    el.historyStatusFilter.addEventListener('change', renderBuildHistory);
    el.refreshHistoryBtn.addEventListener('click', loadHistoryAndRefreshDashboards);

    el.historyTableBody.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-hist-action]');
      if (!btn) return;
      const id = btn.dataset.id;
      const action = btn.dataset.histAction;
      const item = state.historyItems.find((h) => h.jobId === id);
      if (!item) return;

      if (action === 'logs') {
        el.modalLogsPre.textContent = (item.logs || []).join('\n') || item.error || 'No logs saved for this run.';
        openModal('logsModal');
      } else if (action === 'retry') {
        loadAppIntoBuilder(item.packageName || item.jobId, { triggerBuild: false });
      } else if (action === 'delete') {
        showActionDialog({
          title: 'Delete Build Record',
          message: `Remove build #${id.slice(0, 10)} (${item.appName || 'App'})?`,
          confirmLabel: 'Delete',
          danger: true,
          onConfirm: async () => {
            await fetch(`/api/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
            await loadHistoryAndRefreshDashboards();
            showToast('Build record deleted', 'success');
          },
        });
      }
    });
  }

  // ==================== BOOTSTRAP ====================
  async function init() {
    loadDraft();
    state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
    bindEvents();
    syncFormFromProject();

    try {
      const [engRes, sigRes] = await Promise.all([
        fetch('/api/engine-info'),
        fetch('/api/signing-key'),
      ]);
      if (engRes.ok) {
        state.engineInfo = await engRes.json();
        const eng = state.engineInfo;
        el.engineStatusDot.className = `status-dot ${eng.instantAvailable ? 'is-ready' : 'is-warn'}`;
        el.engineStatusText.textContent = eng.gradleAvailable
          ? 'Instant + Local SDK'
          : eng.instantAvailable
            ? 'Instant Engine Ready'
            : 'Local SDK Only';
        if (!eng.gradleAvailable) {
          el.gradleEngineOption.disabled = true;
          el.gradleEngineOption.textContent = 'Local Android Gradle SDK (Unavailable on host)';
          if (state.project.engine === 'gradle') state.project.engine = 'instant';
        }
      }
      if (sigRes.ok) {
        const sig = await sigRes.json();
        const shortFp = sig.certSha256 ? `${sig.certSha256.slice(0, 16)}...` : 'Server-managed';
        el.signingFingerprintSummary.textContent = `${sig.subjectDn} · ${shortFp}`;
        el.advancedSignerMeta.textContent = `${sig.algorithm} (${shortFp})`;
      }
    } catch {
      el.engineStatusDot.className = 'status-dot is-error';
      el.engineStatusText.textContent = 'Server Offline';
    }

    await loadHistoryAndRefreshDashboards();
    if (state.project.url) {
      el.urlConnBadge.textContent = 'Draft Loaded';
      loadWebsitePreview(state.project.url);
    } else {
      showPreviewState('waiting');
    }
  }

  init();
})();
