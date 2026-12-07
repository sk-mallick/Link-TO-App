/* LinkToApp — Minimalist Builder Controller */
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
      themeColor: '#10B981',
      statusBarColor: '',
      navigationBarColor: '#0F172A',
      iconUrl: '',
      detectedFavicon: '',
      iconBgColor: '',
      iconShape: 'rounded',
      splashEnabled: true,
      splashColor: '#FFFFFF',
      splashDuration: 450,
      offlineHeading: 'No Internet Connection',
      offlineDescription: 'Please check your internet connection and try again.',
      offlineRetryText: 'Retry',
      ...getDefaultSettings(),
    };
  }

  const state = {
    view: 'builder',
    settingsTab: 'general',
    previewLayer: 'live',
    previewOrientation: 'portrait',
    previewDarkSurface: false,
    previewExpanded: false,

    project: getDefaultProject(),
    savedSettingsSnapshot: null,
    userOverrides: { appName: false, packageName: false, themeColor: false, icon: false },
    engineInfo: { instantAvailable: true, gradleAvailable: false, isServerless: false },
    signingMeta: { certSha256: '', subjectDn: 'CN=LinkToApp', algorithm: 'RSA-2048' },

    lastAnalysis: null,
    analyzing: false,
    building: false,
    lastBuildResult: null,
    historyItems: [],
    savedApps: [],
    blobDownloadUrl: null,

    // Icon cropper state
    cropZoom: 1,
    cropPanX: 0,
    cropPanY: 0,
    draggingCrop: false,
    dragStartX: 0,
    dragStartY: 0,
    cropImageObj: null,
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    brandHomeLink: $('brandHomeLink'),
    openMyAppsBtn: $('openMyAppsBtn'),
    openHeaderSettingsBtn: $('openHeaderSettingsBtn'),
    headerUnsavedDot: $('headerUnsavedDot'),
    views: { builder: $('view-builder'), apps: $('view-apps') },

    mobileSwitchBtns: document.querySelectorAll('.mobile-switch-btn'),
    configCol: $('configCol'),
    previewCol: $('previewCol'),

    urlInput: $('urlInput'),
    pasteUrlBtn: $('pasteUrlBtn'),
    clearUrlBtn: $('clearUrlBtn'),
    analyseBtn: $('analyseBtn'),
    urlStatusText: $('urlStatusText'),
    openWebsiteDetailsBtn: $('openWebsiteDetailsBtn'),

    iconPreviewTrigger: $('iconPreviewTrigger'),
    openIconEditorBtn: $('openIconEditorBtn'),
    mainIconFallback: $('mainIconFallback'),
    mainIconImg: $('mainIconImg'),
    appNameInput: $('appNameInput'),
    mainPackageInput: $('mainPackageInput'),
    mainAutoPkgBtn: $('mainAutoPkgBtn'),
    mainVersionInput: $('mainVersionInput'),
    mainOrientationSelect: $('mainOrientationSelect'),
    mainThemePicker: $('mainThemePicker'),
    mainThemeDot: $('mainThemeDot'),
    mainThemeHexLabel: $('mainThemeHexLabel'),
    identityWarningMsg: $('identityWarningMsg'),
    basicSettingChecks: document.querySelectorAll('[data-basic-setting]'),
    mainToggleDark: $('mainToggleDark'),

    openAppSettingsBtn: $('openAppSettingsBtn'),
    openCompatModalBtn: $('openCompatModalBtn'),
    compatDot: $('compatDot'),
    compatSummaryText: $('compatSummaryText'),

    generateApkBtn: $('generateApkBtn'),
    buildProgressBox: $('buildProgressBox'),
    progressHeadingText: $('progressHeadingText'),
    progressElapsedText: $('progressElapsedText'),
    viewBuildLogsBtn: $('viewBuildLogsBtn'),
    progressBarFill: $('progressBarFill'),
    progressStageText: $('progressStageText'),
    retryBuildBtn: $('retryBuildBtn'),

    // Preview
    previewRefreshBtn: $('previewRefreshBtn'),
    previewOrientationBtn: $('previewOrientationBtn'),
    previewExpandBtn: $('previewExpandBtn'),
    previewOverflowBtn: $('previewOverflowBtn'),
    previewOverflowMenu: $('previewOverflowMenu'),
    togglePreviewDarkBtn: $('togglePreviewDarkBtn'),
    previewCanvas: $('previewCanvas'),
    phoneFrame: $('phoneFrame'),
    phoneStatusBar: $('phoneStatusBar'),
    phoneToolbar: $('phoneToolbar'),
    phoneToolbarTitle: $('phoneToolbarTitle'),
    phoneBackBtn: $('phoneBackBtn'),
    phoneReloadBtn: $('phoneReloadBtn'),
    phoneLoadingBar: $('phoneLoadingBar'),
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
    phoneSysBackBtn: $('phoneSysBackBtn'),
    phoneSysHomeBtn: $('phoneSysHomeBtn'),

    expandedPreviewModal: $('expandedPreviewModal'),
    expandedStage: $('expandedStage'),
    expandedOrientBtn: $('expandedOrientBtn'),
    expandedRefreshBtn: $('expandedRefreshBtn'),
    closeExpandedPreviewBtn: $('closeExpandedPreviewBtn'),

    // Settings Modal
    appSettingsModal: $('appSettingsModal'),
    settingsTabs: document.querySelectorAll('.settings-tab'),
    settingsPanes: document.querySelectorAll('.settings-pane'),
    packageNameInput: $('packageNameInput'),
    autoPackageBtn: $('autoPackageBtn'),
    packageErrorMsg: $('packageErrorMsg'),
    versionNameInput: $('versionNameInput'),
    versionCodeInput: $('versionCodeInput'),
    appDescriptionInput: $('appDescriptionInput'),
    openIconFromSettingsBtn: $('openIconFromSettingsBtn'),
    themeColorPicker: $('themeColorPicker'),
    themeColorHex: $('themeColorHex'),
    statusBarColorPicker: $('statusBarColorPicker'),
    statusBarColorHex: $('statusBarColorHex'),
    matchStatusColorBtn: $('matchStatusColorBtn'),
    navBarColorPicker: $('navBarColorPicker'),
    navBarColorHex: $('navBarColorHex'),
    splashEnabledCheck: $('splashEnabledCheck'),
    splashColorPicker: $('splashColorPicker'),
    splashColorHex: $('splashColorHex'),
    splashDurationRange: $('splashDurationRange'),
    splashDurationVal: $('splashDurationVal'),
    offlineHeadingInput: $('offlineHeadingInput'),
    offlineDescriptionInput: $('offlineDescriptionInput'),
    offlineRetryTextInput: $('offlineRetryTextInput'),
    gradleEngineOption: $('gradleEngineOption'),
    systemInfoText: $('systemInfoText'),
    signingInfoText: $('signingInfoText'),
    exampleUrlSelect: $('exampleUrlSelect'),
    templateSelect: $('templateSelect'),
    importConfigBtn: $('importConfigBtn'),
    exportConfigBtn: $('exportConfigBtn'),
    importConfigFileInput: $('importConfigFileInput'),
    resetSettingsBtn: $('resetSettingsBtn'),
    saveSettingsBtn: $('saveSettingsBtn'),

    // Icon Modal
    iconCropCanvas: $('iconCropCanvas'),
    previewShapeRounded: $('previewShapeRounded'),
    previewShapeSquare: $('previewShapeSquare'),
    previewShapeAdaptive: $('previewShapeAdaptive'),
    uploadIconBtn: $('uploadIconBtn'),
    fetchFaviconBtn: $('fetchFaviconBtn'),
    resetIconBtn: $('resetIconBtn'),
    iconFileInput: $('iconFileInput'),
    shapeSegBtns: document.querySelectorAll('[data-icon-shape]'),
    iconBgColorPicker: $('iconBgColorPicker'),
    iconBgColorHex: $('iconBgColorHex'),
    clearIconBgBtn: $('clearIconBgBtn'),
    iconZoomRange: $('iconZoomRange'),
    iconZoomValue: $('iconZoomValue'),
    resetIconCropBtn: $('resetIconCropBtn'),
    saveIconDialogBtn: $('saveIconDialogBtn'),

    // Details / Compat / Success / Apps Modals
    websiteDetailsBody: $('websiteDetailsBody'),
    compatModalSubtitle: $('compatModalSubtitle'),
    compatChecksList: $('compatChecksList'),
    rerunCompatBtn: $('rerunCompatBtn'),

    successAppIconBox: $('successAppIconBox'),
    successAppChar: $('successAppChar'),
    successAppImg: $('successAppImg'),
    successAppName: $('successAppName'),
    successAppMeta: $('successAppMeta'),
    downloadApkBtn: $('downloadApkBtn'),
    toggleQrBtn: $('toggleQrBtn'),
    copyApkLinkBtn: $('copyApkLinkBtn'),
    toggleBuildDetailsBtn: $('toggleBuildDetailsBtn'),
    successQrSection: $('successQrSection'),
    successQrImg: $('successQrImg'),
    successQrNote: $('successQrNote'),
    successDetailsSection: $('successDetailsSection'),
    successDetailsList: $('successDetailsList'),
    openLogsFromSuccessBtn: $('openLogsFromSuccessBtn'),

    backToBuilderBtn: $('backToBuilderBtn'),
    newAppBtn: $('newAppBtn'),
    appsSearchInput: $('appsSearchInput'),
    myAppsList: $('myAppsList'),
    appBuildsListBody: $('appBuildsListBody'),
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
    const t = document.createElement('div');
    t.className = `toast is-${type}`;
    t.textContent = message;
    el.toastContainer.appendChild(t);
    setTimeout(() => t.remove(), 3500);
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
        return { valid: false, reason: 'Use http:// or https:// website URLs.' };
      }
      if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
        return { valid: false, reason: 'Enter a valid domain name (e.g. https://example.com).' };
      }
      return { valid: true, url: parsed.href, hostname: parsed.hostname };
    } catch {
      return { valid: false, reason: 'Enter a valid website URL (e.g. https://example.com).' };
    }
  }

  function isValidPackageId(pkg) {
    return /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(pkg || '');
  }

  function suggestPackageName(appName, rawUrl) {
    const cleanName = (appName || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 22);
    try {
      const u = new URL(normalizeUrlInput(rawUrl));
      const parts = u.hostname.replace(/^www\./, '').split('.').filter(Boolean);
      if (parts.length >= 2) {
        const tld = parts[parts.length - 1].replace(/[^a-z0-9]/g, '');
        const sld = parts[parts.length - 2].replace(/[^a-z0-9]/g, '');
        if (/^[a-z]/.test(tld) && /^[a-z]/.test(sld)) {
          return `${tld}.${sld}.${cleanName || 'app'}`.slice(0, 56);
        }
      }
    } catch { }
    const leaf = cleanName || 'myapp';
    return `com.webtoapp.${/^[a-z]/.test(leaf) ? leaf : 'app' + leaf}`.slice(0, 56);
  }

  function extractDomain(rawUrl) {
    try { return new URL(rawUrl).hostname.replace(/^www\./, ''); } catch { return rawUrl || ''; }
  }

  function saveDraft() {
    try {
      const copy = { ...state.project };
      if (copy.iconUrl && copy.iconUrl.length > 1500000) copy.iconUrl = '';
      if (copy.detectedFavicon && copy.detectedFavicon.length > 1500000) copy.detectedFavicon = '';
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

  function extractSettingsSnapshot(proj) {
    const keys = [
      'packageName', 'versionName', 'versionCode', 'description', 'themeColor', 'statusBarColor', 'navigationBarColor',
      'iconBgColor', 'iconShape', 'splashEnabled', 'splashColor', 'splashDuration',
      'offlineHeading', 'offlineDescription', 'offlineRetryText', ...Object.keys(getDefaultSettings()),
    ];
    const out = {};
    for (const k of keys) out[k] = proj[k];
    return JSON.stringify(out);
  }

  function updateUnsavedDot() {
    if (!state.savedSettingsSnapshot) return;
    const dirty = extractSettingsSnapshot(state.project) !== state.savedSettingsSnapshot;
    el.headerUnsavedDot.classList.toggle('hidden', !dirty);
  }

  // ==================== VIEWS & MODALS ====================
  function switchView(viewName) {
    state.view = viewName;
    Object.entries(el.views).forEach(([k, node]) => node.classList.toggle('is-active', k === viewName));
    if (viewName === 'apps') renderMyApps();
  }

  function switchSettingsTab(tab) {
    state.settingsTab = tab;
    el.settingsTabs.forEach((b) => {
      const active = b.dataset.stab === tab;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    el.settingsPanes.forEach((p) => p.classList.toggle('is-active', p.dataset.spane === tab));
  }

  function openModal(id) {
    const node = $(id);
    if (node) node.classList.remove('hidden');
  }

  function closeModal(id) {
    const node = $(id);
    if (node) node.classList.add('hidden');
  }

  function openExpandedPreview() {
    if (state.previewExpanded) return;
    state.previewExpanded = true;
    el.expandedStage.appendChild(el.phoneFrame);
    el.expandedPreviewModal.classList.remove('hidden');
  }

  function closeExpandedPreview() {
    if (!state.previewExpanded) return;
    state.previewExpanded = false;
    el.previewCanvas.appendChild(el.phoneFrame);
    el.expandedPreviewModal.classList.add('hidden');
  }

  function showActionDialog({ title, message, showInput = false, inputLabel = '', inputValue = '', confirmLabel = 'Confirm', danger = false, onConfirm }) {
    el.actionModalTitle.textContent = title;
    el.actionModalMessage.textContent = message;
    el.actionModalInputWrap.classList.toggle('hidden', !showInput);
    el.actionModalInputLabel.textContent = inputLabel;
    el.actionModalInput.value = inputValue;
    el.actionModalConfirmBtn.textContent = confirmLabel;
    el.actionModalConfirmBtn.className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;
    el.actionModalConfirmBtn.onclick = () => {
      const val = el.actionModalInput.value.trim();
      closeModal('actionModal');
      if (onConfirm) onConfirm(val);
    };
    openModal('actionModal');
    if (showInput) setTimeout(() => el.actionModalInput.focus(), 40);
  }

  // ==================== SYNC FORM <-> STATE ====================
  function syncFormFromProject() {
    const p = state.project;
    el.urlInput.value = p.url || '';
    el.clearUrlBtn.classList.toggle('hidden', !p.url);
    el.appNameInput.value = p.appName || '';
    el.mainPackageInput.value = p.packageName || '';
    el.mainVersionInput.value = p.versionName || '1.0.0';
    el.mainOrientationSelect.value = p.orientation || 'auto';

    el.packageNameInput.value = p.packageName || '';
    el.versionNameInput.value = p.versionName || '1.0.0';
    el.versionCodeInput.value = p.versionCode || 1;
    el.appDescriptionInput.value = p.description || '';

    el.themeColorPicker.value = normalizeHex(p.themeColor, '#10B981');
    el.themeColorHex.value = p.themeColor || '#10B981';
    el.statusBarColorPicker.value = normalizeHex(p.statusBarColor || p.themeColor, '#10B981');
    el.statusBarColorHex.value = p.statusBarColor || '';
    el.navBarColorPicker.value = normalizeHex(p.navigationBarColor, '#0F172A');
    el.navBarColorHex.value = p.navigationBarColor || '#0F172A';

    el.iconBgColorPicker.value = normalizeHex(p.iconBgColor, '#FFFFFF');
    el.iconBgColorHex.value = p.iconBgColor || '';
    el.shapeSegBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.iconShape === (p.iconShape || 'rounded')));

    el.splashEnabledCheck.checked = p.splashEnabled !== false;
    el.splashColorPicker.value = normalizeHex(p.splashColor, '#FFFFFF');
    el.splashColorHex.value = p.splashColor || '#FFFFFF';
    el.splashDurationRange.value = p.splashDuration ?? 450;
    el.splashDurationVal.textContent = `${el.splashDurationRange.value}ms`;

    el.offlineHeadingInput.value = p.offlineHeading || 'No Internet Connection';
    el.offlineDescriptionInput.value = p.offlineDescription || 'Please check your internet connection and try again.';
    el.offlineRetryTextInput.value = p.offlineRetryText || 'Retry';

    document.querySelectorAll('[data-setting]').forEach((ctrl) => {
      const k = ctrl.dataset.setting;
      if (ctrl.type === 'checkbox') ctrl.checked = Boolean(p[k]);
      else ctrl.value = p[k] ?? '';
    });

    const permSet = new Set(Array.isArray(p.permissions) ? p.permissions : []);
    document.querySelectorAll('[data-perm]').forEach((chk) => {
      chk.checked = permSet.has(chk.dataset.perm);
    });

    updateIdentityVisuals();
    updatePreviewChrome();
    updateBuildButtonState();
    updateUnsavedDot();
    redrawCropCanvas();
  }

  function updateIdentityVisuals() {
    const p = state.project;
    const color = normalizeHex(p.themeColor, '#10B981');
    const initial = ((p.appName || 'A').trim()[0] || 'A').toUpperCase();
    el.mainIconFallback.textContent = initial;
    if (p.iconUrl) {
      el.mainIconImg.src = p.iconUrl;
      el.mainIconImg.classList.remove('hidden');
      el.mainIconFallback.classList.add('hidden');
    } else {
      el.mainIconImg.classList.add('hidden');
      el.mainIconFallback.classList.remove('hidden');
    }
    el.iconPreviewTrigger.style.background = p.iconBgColor || (p.iconUrl ? '#FFFFFF' : color);
    el.iconPreviewTrigger.style.color = p.iconBgColor ? '#0F172A' : '#FFFFFF';
    el.mainThemePicker.value = color;
    el.mainThemeDot.style.background = color;
    el.mainThemeHexLabel.textContent = color;

    el.basicSettingChecks.forEach((chk) => {
      chk.checked = Boolean(p[chk.dataset.basicSetting]);
    });
    el.mainToggleDark.checked = p.darkMode === 'always' || p.darkMode === 'auto';

    const pkgValid = isValidPackageId(p.packageName);
    el.packageNameInput.classList.toggle('is-invalid', Boolean(p.packageName && !pkgValid));
    el.mainPackageInput.classList.toggle('is-invalid', Boolean(p.packageName && !pkgValid));
    el.packageErrorMsg.classList.toggle('hidden', !p.packageName || pkgValid);
    if (p.packageName && !pkgValid) {
      el.packageErrorMsg.textContent = 'Use reverse-domain format (e.g. com.company.app).';
    }

    if (p.packageName && !pkgValid) {
      el.identityWarningMsg.textContent = 'Invalid Package Name — use lowercase reverse-domain segments (e.g. com.company.app).';
      el.identityWarningMsg.classList.remove('hidden');
    } else if (!(p.appName || '').trim()) {
      el.identityWarningMsg.textContent = 'Application name is required.';
      el.identityWarningMsg.classList.remove('hidden');
    } else {
      el.identityWarningMsg.classList.add('hidden');
    }
  }

  function updatePreviewChrome() {
    const p = state.project;
    const theme = normalizeHex(p.themeColor, '#35D399');
    const statusBg = normalizeHex(p.statusBarColor || theme, theme);
    const navBg = normalizeHex(p.navigationBarColor, '#0D0E11');

    el.phoneStatusBar.style.background = statusBg;
    el.phoneStatusBar.classList.toggle('hidden', p.enableImmersiveMode || p.showStatusBar === false);

    el.phoneToolbar.style.background = theme;
    el.phoneToolbar.classList.toggle('hidden', !p.showToolbar);
    el.phoneToolbarTitle.textContent = p.appName || 'My App';

    el.phoneLoadingBar.style.background = theme;
    el.phoneNavBar.style.background = navBg;
    el.phoneNavBar.classList.toggle('hidden', p.enableImmersiveMode || p.showNavigationBar === false);

    el.phoneFrame.classList.toggle('is-landscape', state.previewOrientation === 'landscape');
    el.phoneFrame.classList.toggle('is-dark-surface', state.previewDarkSurface || p.darkMode === 'always');

    el.splashEmblemBox.style.background = p.iconBgColor || theme;
    el.splashEmblemChar.textContent = ((p.appName || 'A').trim()[0] || 'A').toUpperCase();
    el.splashSimName.textContent = p.appName || 'My App';
    if (p.iconUrl) {
      el.splashEmblemImg.src = p.iconUrl;
      el.splashEmblemImg.classList.remove('hidden');
      el.splashEmblemChar.classList.add('hidden');
    } else {
      el.splashEmblemImg.classList.add('hidden');
      el.splashEmblemChar.classList.remove('hidden');
    }
    el.phoneSplashLayer.style.background = normalizeHex(p.splashColor, '#0D0E11');
    el.offlineSimTitle.textContent = p.offlineHeading || 'No Internet Connection';
    el.offlineSimDesc.textContent = p.offlineDescription || 'Please check your internet connection and try again.';
    el.offlineSimRetryBtn.textContent = p.offlineRetryText || 'Retry';

    el.phoneSplashLayer.classList.toggle('hidden', state.previewLayer !== 'splash');
    el.phoneOfflineLayer.classList.toggle('hidden', state.previewLayer !== 'offline');
  }

  function setPreviewLayer(layer) {
    state.previewLayer = layer;
    document.querySelectorAll('[data-preview-mode]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.previewMode === layer);
    });
    updatePreviewChrome();
  }

  function updateBuildButtonState() {
    const urlOk = validateWebUrl(state.project.url).valid;
    const nameOk = Boolean((state.project.appName || '').trim());
    const pkgOk = isValidPackageId(state.project.packageName);
    const vcOk = Number(state.project.versionCode) >= 1;
    el.generateApkBtn.disabled = state.building || !(urlOk && nameOk && pkgOk && vcOk);
  }

  // ==================== WEBSITE ANALYSIS & PREVIEW ====================
  function showPreviewState(mode, details = {}) {
    setPreviewLayer('live');
    el.phoneLoadingBar.classList.toggle('hidden', mode !== 'loading');
    el.phoneIframe.classList.toggle('hidden', mode !== 'loaded');
    el.phoneStateOverlay.classList.toggle('hidden', mode === 'loaded');
    el.overlayActions.classList.add('hidden');
    el.overlayOpenWebsiteBtn.classList.add('hidden');
    el.overlayRetryBtn.classList.add('hidden');

    if (mode === 'waiting') {
      el.overlayTitle.textContent = 'Preview Ready';
      el.overlayDesc.textContent = 'Enter a website URL to preview the mobile app experience.';
    } else if (mode === 'loading') {
      el.overlayTitle.textContent = 'Loading preview...';
      el.overlayDesc.textContent = details.url || '';
    } else if (mode === 'restricted') {
      el.overlayTitle.textContent = 'Preview unavailable';
      el.overlayDesc.textContent = 'This website does not support browser embedding.';
      el.overlayActions.classList.remove('hidden');
      el.overlayOpenWebsiteBtn.href = details.url || '#';
      el.overlayOpenWebsiteBtn.classList.remove('hidden');
    } else if (mode === 'failed') {
      el.overlayTitle.textContent = 'Preview unavailable';
      el.overlayDesc.textContent = details.reason || 'Unable to load website preview.';
      el.overlayActions.classList.remove('hidden');
      if (details.url) {
        el.overlayOpenWebsiteBtn.href = details.url;
        el.overlayOpenWebsiteBtn.classList.remove('hidden');
      }
      el.overlayRetryBtn.classList.remove('hidden');
    }
  }

  async function loadWebsitePreview(targetUrl) {
    if (!targetUrl) {
      showPreviewState('waiting');
      return;
    }

    showPreviewState('loading', { url: targetUrl });
    const proxyUrl = `/api/proxy?url=${encodeURIComponent(targetUrl)}`;

    let settled = false;
    const timeoutId = setTimeout(() => {
      if (!settled) {
        settled = true;
        showPreviewState('loaded');
      }
    }, 8000);

    el.phoneIframe.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timeoutId);
        showPreviewState('loaded');
      }
    };
    el.phoneIframe.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timeoutId);
        showPreviewState('failed', { url: targetUrl, reason: 'Unable to load preview.' });
      }
    };
    el.phoneIframe.src = proxyUrl;
  }

  async function analyseWebsite(forceApply = false) {
    const check = validateWebUrl(el.urlInput.value);
    if (!check.valid) {
      el.urlInput.classList.add('is-invalid');
      el.urlStatusText.className = 'status-text is-err';
      el.urlStatusText.textContent = check.reason || 'Enter a valid website URL.';
      el.openWebsiteDetailsBtn.classList.add('hidden');
      return;
    }

    el.urlInput.classList.remove('is-invalid');
    el.urlInput.value = check.url;
    state.project.url = check.url;
    saveDraft();

    state.analyzing = true;
    el.analyseBtn.disabled = true;
    el.analyseBtn.textContent = 'Analysing...';
    el.urlStatusText.className = 'status-text';
    el.urlStatusText.textContent = 'Analysing website...';
    el.openWebsiteDetailsBtn.classList.add('hidden');
    showPreviewState('loading', { url: check.url });

    try {
      const res = await fetch(`/api/metadata?url=${encodeURIComponent(check.url)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

      state.lastAnalysis = data;
      el.urlStatusText.className = 'status-text is-ok';
      el.urlStatusText.textContent = 'Website connected';
      el.openWebsiteDetailsBtn.classList.remove('hidden');

      applyDetectedMetadata(data, forceApply);
      applyRecommendedPermissions(data.permissions || []);
      renderWebsiteDetailsModal(data);
      renderCompatibilitySummaryAndModal(data.compatibility);

      await loadWebsitePreview(data.url || check.url, data.embedding);
    } catch (err) {
      el.urlStatusText.className = 'status-text is-err';
      el.urlStatusText.textContent = err.message;
      showPreviewState('failed', { url: check.url, reason: err.message });
    } finally {
      state.analyzing = false;
      el.analyseBtn.disabled = false;
      el.analyseBtn.textContent = 'Analyse';
      updateBuildButtonState();
    }
  }

  function applyDetectedMetadata(data, force = false) {
    const p = state.project;
    if (force || !state.userOverrides.appName) p.appName = data.appName || data.title || 'My App';
    if (force || !state.userOverrides.packageName) p.packageName = data.packageName || suggestPackageName(p.appName, p.url);
    if (force || !state.userOverrides.themeColor) {
      p.themeColor = data.themeColor || '#35D399';
    }
    if (force || !state.userOverrides.appName) {
      p.description = data.description || '';
    }
    p.detectedFavicon = data.favicon || '';
    if (force || !state.userOverrides.icon) {
      p.iconUrl = data.favicon || '';
      loadCropImageSource(p.iconUrl);
    }
    syncFormFromProject();
    saveDraft();
  }

  function applyRecommendedPermissions(serverPerms) {
    if (!state.project.permissions || state.project.permissions.length === 0) {
      const optional = serverPerms
        .filter((x) => x.enabled !== false && ['android.permission.CAMERA', 'android.permission.RECORD_AUDIO', 'android.permission.ACCESS_FINE_LOCATION', 'android.permission.POST_NOTIFICATIONS'].includes(x.permission))
        .map((x) => x.permission);
      state.project.permissions = optional;
      syncFormFromProject();
      state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
      updateUnsavedDot();
    }
  }

  function renderWebsiteDetailsModal(data) {
    if (!data) {
      el.websiteDetailsBody.innerHTML = '<p class="secondary-text">Analyse a website first.</p>';
      return;
    }
    const rows = [
      ['Title', data.title || data.appName || '—'],
      ['Description', data.description || '—'],
      ['Theme Colour', data.themeColor || 'Default'],
      ['HTTPS', data.security?.isHttps ? (data.security.hsts ? 'HTTPS + HSTS' : 'HTTPS') : 'HTTP (Cleartext)'],
      ['Web App Manifest', data.pwa?.hasManifest ? (data.pwa.manifestDetails?.name || 'Detected') : 'Not found'],
      ['Mobile Viewport', data.mobile?.hasViewportMeta ? (data.mobile.isResponsive ? 'Responsive' : 'Configured') : 'Missing'],
    ];
    el.websiteDetailsBody.innerHTML = rows.map(([k, v]) => `
      <div class="detail-row">
        <span class="detail-key">${escapeHtml(k)}</span>
        <span class="detail-val">${escapeHtml(v)}</span>
      </div>
    `).join('');
  }

  function renderCompatibilitySummaryAndModal(report) {
    if (!report || !Array.isArray(report.checks)) {
      el.compatDot.className = 'compat-dot';
      el.compatSummaryText.textContent = 'Enter URL to check compatibility';
      el.compatChecksList.innerHTML = '<p class="secondary-text">Analyse a website to view compatibility diagnostics.</p>';
      return;
    }

    const s = report.summary || {};
    const failed = s.failed || 0;
    const warnings = s.warning || 0;
    const realIssuesOnly = report.checks.filter((c) => c.id !== 'preview_embedding');
    const buildBlockers = realIssuesOnly.filter((c) => c.status === 'Failed').length;

    if (buildBlockers > 0) {
      el.compatDot.className = 'compat-dot is-fail';
      el.compatSummaryText.textContent = `${buildBlockers} issue${buildBlockers > 1 ? 's' : ''} found`;
    } else if (warnings > 0) {
      el.compatDot.className = 'compat-dot is-warn';
      el.compatSummaryText.textContent = `Review ${warnings} warning${warnings > 1 ? 's' : ''}`;
    } else {
      el.compatDot.className = 'compat-dot is-pass';
      el.compatSummaryText.textContent = 'Ready to build';
    }

    el.compatModalSubtitle.textContent = `${s.passed || 0} passed · ${warnings} warnings · ${failed} failed`;
    el.compatChecksList.innerHTML = report.checks.map((item) => {
      const cls = item.status === 'Not Tested' ? 'NotTested' : item.status;
      return `
        <div class="compat-item">
          <div class="compat-item-top">
            <span class="compat-name">${escapeHtml(item.category)}</span>
            <span class="diag-badge ${cls}">${escapeHtml(item.status)}</span>
          </div>
          <p class="secondary-text">${escapeHtml(item.explanation)}${item.status !== 'Passed' && item.recommendation ? ' ' + escapeHtml(item.recommendation) : ''}</p>
        </div>
      `;
    }).join('');
  }

  // ==================== ICON CROPPER DIALOG ====================
  function loadCropImageSource(src) {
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
    img.onload = () => { state.cropImageObj = img; redrawCropCanvas(); };
    img.onerror = () => { state.cropImageObj = null; redrawCropCanvas(); };
    img.src = src;
  }

  function redrawCropCanvas() {
    const canvas = el.iconCropCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = state.project.iconBgColor || '#0D0E11';
    ctx.fillRect(0, 0, size, size);

    if (state.cropImageObj) {
      const img = state.cropImageObj;
      const baseScale = Math.min(size / img.width, size / img.height);
      const scale = baseScale * state.cropZoom;
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (size - w) / 2 + state.cropPanX, (size - h) / 2 + state.cropPanY, w, h);
    } else {
      ctx.fillStyle = normalizeHex(state.project.themeColor, '#35D399');
      ctx.fillRect(16, 16, size - 32, size - 32);
      ctx.fillStyle = '#071911';
      ctx.font = 'bold 54px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(((state.project.appName || 'A').trim()[0] || 'A').toUpperCase(), size / 2, size / 2 + 2);
    }

    const previewUrl = state.project.iconUrl || '';
    [el.previewShapeRounded, el.previewShapeSquare, el.previewShapeAdaptive].forEach((thumb) => {
      thumb.style.backgroundImage = previewUrl ? `url("${previewUrl}")` : 'none';
      thumb.style.backgroundColor = state.project.iconBgColor || normalizeHex(state.project.themeColor, '#35D399');
    });
  }

  function applyIconDialogChanges() {
    if (state.cropImageObj && (state.cropZoom !== 1 || state.cropPanX !== 0 || state.cropPanY !== 0)) {
      const off = document.createElement('canvas');
      off.width = 512;
      off.height = 512;
      const ctx = off.getContext('2d');
      if (state.project.iconBgColor) {
        ctx.fillStyle = state.project.iconBgColor;
        ctx.fillRect(0, 0, 512, 512);
      }
      const img = state.cropImageObj;
      const baseScale = Math.min(512 / img.width, 512 / img.height);
      const scale = baseScale * state.cropZoom;
      const ratio = 512 / el.iconCropCanvas.width;
      ctx.drawImage(
        img,
        (512 - img.width * scale) / 2 + state.cropPanX * ratio,
        (512 - img.height * scale) / 2 + state.cropPanY * ratio,
        img.width * scale,
        img.height * scale
      );
      state.project.iconUrl = off.toDataURL('image/png');
      state.userOverrides.icon = true;
    }
    syncFormFromProject();
    saveDraft();
    closeModal('iconEditorModal');
  }

  // ==================== BUILD PIPELINE ====================
  async function startBuild() {
    if (state.building) return;
    const urlCheck = validateWebUrl(state.project.url);
    if (!urlCheck.valid || !isValidPackageId(state.project.packageName) || !(state.project.appName || '').trim()) {
      showToast('Complete Website URL, Application Name, and valid Package Name.', 'error');
      return;
    }

    state.building = true;
    updateBuildButtonState();
    el.buildProgressBox.classList.remove('hidden');
    el.retryBuildBtn.classList.add('hidden');
    el.progressHeadingText.textContent = 'Building your app';
    el.progressStageText.textContent = 'Submitting build...';
    el.progressBarFill.classList.add('is-indeterminate');
    el.progressBarFill.style.width = '18%';
    el.modalLogsPre.textContent = '';

    const startMs = Date.now();
    const timer = setInterval(() => {
      el.progressElapsedText.textContent = `${((Date.now() - startMs) / 1000).toFixed(1)}s`;
    }, 100);

    const payload = { ...state.project, url: urlCheck.url };
    delete payload.detectedFavicon;
    const perms = new Set(payload.permissions || []);
    if (perms.has('android.permission.ACCESS_FINE_LOCATION')) perms.add('android.permission.ACCESS_COARSE_LOCATION');
    payload.permissions = Array.from(perms);

    try {
      if (payload.engine === 'gradle' && state.engineInfo.gradleAvailable) {
        await runGradleBuild(payload);
      } else {
        await runInstantBuild(payload);
      }
      await loadHistory();
      saveAppSnapshotToLocal();
      state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
      updateUnsavedDot();
    } catch (err) {
      el.progressBarFill.classList.remove('is-indeterminate');
      el.progressBarFill.style.width = '100%';
      el.progressHeadingText.textContent = 'Build failed';
      el.progressStageText.textContent = err.message;
      el.retryBuildBtn.classList.remove('hidden');
    } finally {
      clearInterval(timer);
      state.building = false;
      updateBuildButtonState();
    }
  }

  async function runInstantBuild(payload) {
    el.progressStageText.textContent = 'Compiling & signing APK...';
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
        if (Array.isArray(j.logs)) el.modalLogsPre.textContent = j.logs.join('\n');
      } catch { }
      throw new Error(msg);
    }

    let meta = {};
    const metaHeader = res.headers.get('X-LTA-Meta');
    if (metaHeader) {
      try { meta = JSON.parse(atob(metaHeader)); } catch { }
    }

    const blob = await res.blob();
    if (state.blobDownloadUrl) URL.revokeObjectURL(state.blobDownloadUrl);
    state.blobDownloadUrl = URL.createObjectURL(blob);

    el.buildProgressBox.classList.add('hidden');
    if (Array.isArray(meta.logs)) el.modalLogsPre.textContent = meta.logs.join('\n');
    showSuccessModal({ ...meta, blobUrl: state.blobDownloadUrl });
  }

  async function runGradleBuild(payload) {
    const startRes = await fetch('/api/build', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const startData = await startRes.json();
    if (!startRes.ok) throw new Error(startData.error || 'Failed to start build');

    const jobId = startData.jobId;
    while (true) {
      await new Promise((r) => setTimeout(r, 1200));
      const stRes = await fetch(`/api/status/${encodeURIComponent(jobId)}`);
      const job = await stRes.json();
      if (!stRes.ok) throw new Error(job.error || 'Status check failed');

      el.progressStageText.textContent = job.step || 'Compiling...';
      if (job.progress > 0) {
        el.progressBarFill.classList.remove('is-indeterminate');
        el.progressBarFill.style.width = `${Math.min(100, job.progress)}%`;
      }
      if (Array.isArray(job.logs)) el.modalLogsPre.textContent = job.logs.join('\n');

      if (job.status === 'done') {
        el.buildProgressBox.classList.add('hidden');
        showSuccessModal(job);
        return;
      }
      if (job.status === 'failed') {
        throw new Error(job.error || 'Gradle build failed');
      }
    }
  }

  function showSuccessModal(meta) {
    state.lastBuildResult = meta;
    el.successQrSection.classList.add('hidden');
    el.successDetailsSection.classList.add('hidden');

    el.successAppName.textContent = meta.appName || state.project.appName || 'App';
    el.successAppMeta.textContent = `v${meta.versionName || state.project.versionName} · ${meta.apkSize || 'APK'}`;
    el.successAppChar.textContent = ((el.successAppName.textContent.trim()[0]) || 'A').toUpperCase();
    el.successAppIconBox.style.background = state.project.iconBgColor || normalizeHex(state.project.themeColor, '#35D399');

    if (state.project.iconUrl) {
      el.successAppImg.src = state.project.iconUrl;
      el.successAppImg.classList.remove('hidden');
      el.successAppChar.classList.add('hidden');
    } else {
      el.successAppImg.classList.add('hidden');
      el.successAppChar.classList.remove('hidden');
    }

    if (meta.qrCode) {
      el.successQrImg.src = meta.qrCode;
      el.successQrImg.classList.remove('hidden');
      el.successQrNote.textContent = meta.isLocalUrl
        ? 'Local URL QR — device must be on same Wi-Fi/host'
        : 'Scan to download APK on Android';
    } else {
      el.successQrImg.classList.add('hidden');
      el.successQrNote.textContent = 'Direct browser download ready';
    }

    const detailRows = [
      ['Package Name', meta.packageName || state.project.packageName],
      ['Build ID', meta.jobId || '—'],
      ['Version Code', meta.versionCode || state.project.versionCode],
      ['Signed SHA-256', meta.certSha256 ? `${meta.certSha256.slice(0, 22)}...` : 'Verified v2'],
    ];
    el.successDetailsList.innerHTML = detailRows.map(([k, v]) => `
      <div class="detail-row">
        <span class="detail-key">${escapeHtml(k)}</span>
        <span class="detail-val mono">${escapeHtml(v)}</span>
      </div>
    `).join('');

    openModal('apkSuccessModal');
  }

  function downloadBuiltApk(result = state.lastBuildResult) {
    if (!result) return;
    const href = result.downloadUrl || result.blobUrl;
    if (!href) {
      showToast('Download artifact unavailable.', 'error');
      return;
    }
    const a = document.createElement('a');
    a.href = href;
    a.download = result.apkName || 'app.apk';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // ==================== MY APPS & PER-APP BUILD HISTORY ====================
  function saveAppSnapshotToLocal() {
    try {
      const list = JSON.parse(localStorage.getItem(APPS_KEY) || '[]');
      const snap = { ...state.project, updatedAt: Date.now() };
      delete snap.iconUrl;
      delete snap.detectedFavicon;
      const idx = list.findIndex((x) => x.packageName === snap.packageName);
      if (idx >= 0) list[idx] = snap;
      else list.unshift(snap);
      localStorage.setItem(APPS_KEY, JSON.stringify(list.slice(0, 40)));
    } catch { }
  }

  async function loadHistory() {
    try {
      const res = await fetch('/api/history');
      if (res.ok) state.historyItems = await res.json();
    } catch { }

    let savedConfigs = [];
    try { savedConfigs = JSON.parse(localStorage.getItem(APPS_KEY) || '[]'); } catch { }

    const byPkg = new Map();
    for (const h of state.historyItems) {
      const pkg = h.packageName || h.jobId;
      if (!byPkg.has(pkg)) {
        byPkg.set(pkg, {
          packageName: pkg,
          appName: h.appName || 'App',
          url: h.url || '',
          themeColor: h.themeColor || '#35D399',
          versionName: h.versionName || '1.0.0',
          latestJob: h,
          builds: [],
          savedConfig: savedConfigs.find((c) => c.packageName === pkg) || null,
        });
      }
      byPkg.get(pkg).builds.push(h);
    }

    state.savedApps = Array.from(byPkg.values());
    if (state.view === 'apps') renderMyApps();
  }

  function renderMyApps() {
    const q = (el.appsSearchInput.value || '').trim().toLowerCase();
    const list = state.savedApps.filter((a) => {
      if (!q) return true;
      return `${a.appName} ${a.packageName} ${a.url}`.toLowerCase().includes(q);
    });

    if (list.length === 0) {
      el.myAppsList.innerHTML = '<div class="empty-state">No generated apps yet.</div>';
      return;
    }

    el.myAppsList.innerHTML = list.map((app) => {
      const pkg = escapeHtml(app.packageName);
      const ch = escapeHtml(((app.appName || 'A').trim()[0] || 'A').toUpperCase());
      const bg = normalizeHex(app.themeColor, '#35D399');
      const dl = app.latestJob?.downloadUrl;
      return `
        <div class="app-row">
          <div class="app-row-left">
            <div class="app-row-icon" style="background:${bg}">${ch}</div>
            <div class="app-row-meta">
              <div class="app-row-name">${escapeHtml(app.appName)}</div>
              <div class="app-row-domain">${escapeHtml(extractDomain(app.url))}</div>
            </div>
          </div>

          <div class="app-row-right">
            <span class="version-tag">v${escapeHtml(app.versionName)}</span>
            ${dl ? `<a href="${escapeHtml(dl)}" class="btn btn-secondary btn-sm" download>Download</a>` : ''}
            <div class="overflow-wrap">
              <button type="button" class="preview-btn" data-app-menu-toggle="${pkg}" aria-label="App actions">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="1"></circle><circle cx="19" cy="12" r="1"></circle><circle cx="5" cy="12" r="1"></circle></svg>
              </button>
              <div class="popover-menu hidden" data-app-menu="${pkg}" role="menu">
                <button type="button" class="popover-item" data-app-action="edit" data-pkg="${pkg}">Edit</button>
                <button type="button" class="popover-item" data-app-action="rebuild" data-pkg="${pkg}">Rebuild</button>
                <button type="button" class="popover-item" data-app-action="builds" data-pkg="${pkg}">View previous builds</button>
                <hr class="popover-sep" />
                <button type="button" class="popover-item" style="color:var(--error)" data-app-action="delete" data-pkg="${pkg}">Delete</button>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function showAppPreviousBuilds(pkg) {
    const app = state.savedApps.find((a) => a.packageName === pkg);
    if (!app) return;
    $('appBuildsTitle').textContent = `${app.appName} — Builds`;
    el.appBuildsListBody.innerHTML = app.builds.map((b) => {
      const id = escapeHtml(b.jobId);
      const dateStr = b.createdAt ? new Date(b.createdAt).toLocaleString() : '—';
      const status = b.status === 'done' ? 'Ready' : 'Failed';
      return `
        <div class="detail-row" style="align-items:center;padding:10px 0">
          <div>
            <div style="font-weight:600">v${escapeHtml(b.versionName || '1.0.0')} (${b.versionCode || 1}) · ${status}</div>
            <div class="secondary-text">${escapeHtml(dateStr)}${b.apkSize ? ` · ${escapeHtml(b.apkSize)}` : ''}</div>
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-ghost btn-sm" data-hist-logs="${id}">Logs</button>
            ${b.downloadUrl ? `<a href="${escapeHtml(b.downloadUrl)}" class="btn btn-secondary btn-sm" download>Download</a>` : ''}
          </div>
        </div>
      `;
    }).join('');
    openModal('appBuildsModal');
  }

  function loadAppIntoBuilder(pkg, triggerBuild = false) {
    const app = state.savedApps.find((a) => a.packageName === pkg);
    if (!app) return;
    state.project = app.savedConfig ? { ...getDefaultProject(), ...app.savedConfig } : {
      ...getDefaultProject(),
      url: app.url,
      appName: app.appName,
      packageName: app.packageName,
      themeColor: app.themeColor,
      versionName: app.versionName,
    };
    state.userOverrides = { appName: true, packageName: true, themeColor: true, icon: false };
    state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
    syncFormFromProject();
    saveDraft();
    switchView('builder');
    if (triggerBuild) {
      startBuild();
    } else if (state.project.url) {
      loadWebsitePreview(state.project.url);
    }
  }

  // ==================== JSON IMPORT / EXPORT ====================
  function exportConfigJson() {
    const clean = { ...state.project };
    delete clean.iconUrl;
    delete clean.detectedFavicon;
    const blob = new Blob([JSON.stringify({ schema: 'linktoapp-project-v2', project: clean }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(clean.appName || 'linktoapp').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
  }

  function importConfigJson(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const src = parsed.project || parsed;
        if (!src || typeof src !== 'object') throw new Error('Invalid JSON');
        const next = getDefaultProject();
        for (const k of Object.keys(next)) {
          if (Object.prototype.hasOwnProperty.call(src, k) && typeof src[k] === typeof next[k]) {
            next[k] = src[k];
          }
        }
        if (next.url && !validateWebUrl(next.url).valid) throw new Error('Invalid URL scheme');
        if (next.packageName && !isValidPackageId(next.packageName)) next.packageName = suggestPackageName(next.appName, next.url);
        state.project = next;
        state.userOverrides = { appName: true, packageName: true, themeColor: true, icon: false };
        state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
        syncFormFromProject();
        saveDraft();
        showToast('Configuration imported', 'success');
        if (next.url) analyseWebsite(false);
      } catch (err) {
        showToast('Import failed: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
  }

  // ==================== EVENT BINDING ====================
  function bindEvents() {
    el.brandHomeLink.addEventListener('click', (e) => { e.preventDefault(); switchView('builder'); });
    el.openMyAppsBtn.addEventListener('click', () => switchView('apps'));
    el.backToBuilderBtn.addEventListener('click', () => switchView('builder'));
    el.newAppBtn.addEventListener('click', () => {
      state.project = getDefaultProject();
      state.lastAnalysis = null;
      state.userOverrides = { appName: false, packageName: false, themeColor: false, icon: false };
      state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
      syncFormFromProject();
      el.urlStatusText.textContent = '';
      el.openWebsiteDetailsBtn.classList.add('hidden');
      showPreviewState('waiting');
      renderCompatibilitySummaryAndModal(null);
      switchView('builder');
    });

    el.openHeaderSettingsBtn.addEventListener('click', () => openModal('appSettingsModal'));
    el.openAppSettingsBtn.addEventListener('click', () => openModal('appSettingsModal'));
    el.openWebsiteDetailsBtn.addEventListener('click', () => openModal('websiteDetailsModal'));
    el.openCompatModalBtn.addEventListener('click', () => openModal('compatModal'));
    el.openIconEditorBtn.addEventListener('click', () => openModal('iconEditorModal'));
    el.iconPreviewTrigger.addEventListener('click', () => openModal('iconEditorModal'));
    el.openIconFromSettingsBtn.addEventListener('click', () => openModal('iconEditorModal'));

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (state.previewExpanded) closeExpandedPreview();
        document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach((m) => m.classList.add('hidden'));
        el.previewOverflowMenu.classList.add('hidden');
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.overflow-wrap')) {
        el.previewOverflowMenu.classList.add('hidden');
        document.querySelectorAll('[data-app-menu]').forEach((m) => m.classList.add('hidden'));
      }
    });

    // Mobile switcher
    el.mobileSwitchBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mobilePane;
        el.mobileSwitchBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        el.configCol.classList.toggle('is-mobile-hidden', mode === 'preview');
        el.previewCol.classList.toggle('is-mobile-active', mode === 'preview');
      });
    });

    // URL controls (instant automatic analysis on any paste)
    let lastPasteAt = 0;
    let lastPastedUrl = '';
    function triggerAutoAnalyseOnPaste(candidateText) {
      const raw = (candidateText !== undefined ? candidateText : el.urlInput.value || '').trim();
      const check = validateWebUrl(raw);
      const now = Date.now();
      if (check.valid && !(lastPastedUrl === check.url && now - lastPasteAt < 500)) {
        lastPastedUrl = check.url;
        lastPasteAt = now;
        if (candidateText !== undefined) {
          el.urlInput.value = raw;
          el.clearUrlBtn.classList.remove('hidden');
        }
        analyseWebsite(false);
      }
    }
    el.urlInput.addEventListener('paste', (e) => {
      const clipText = e.clipboardData ? e.clipboardData.getData('text') : '';
      if (clipText && validateWebUrl(clipText).valid) {
        e.preventDefault();
        el.urlInput.value = clipText.trim();
        el.clearUrlBtn.classList.remove('hidden');
        triggerAutoAnalyseOnPaste(clipText);
      } else {
        setTimeout(() => triggerAutoAnalyseOnPaste(), 20);
      }
    });
    el.urlInput.addEventListener('input', (e) => {
      el.clearUrlBtn.classList.toggle('hidden', !el.urlInput.value);
      state.project.url = el.urlInput.value;
      updateBuildButtonState();
      saveDraft();
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') {
        setTimeout(() => triggerAutoAnalyseOnPaste(), 20);
      }
    });
    el.urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        lastPastedUrl = '';
        analyseWebsite(false);
      }
    });
    el.pasteUrlBtn.addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          el.urlInput.value = text.trim();
          el.clearUrlBtn.classList.remove('hidden');
          lastPastedUrl = '';
          analyseWebsite(false);
        }
      } catch {
        showToast('Clipboard access unavailable', 'warning');
      }
    });
    el.clearUrlBtn.addEventListener('click', () => {
      el.urlInput.value = '';
      state.project.url = '';
      lastPastedUrl = '';
      el.clearUrlBtn.classList.add('hidden');
      el.urlStatusText.className = 'status-text';
      el.urlStatusText.textContent = 'Paste a link to automatically analyse website metadata.';
      el.openWebsiteDetailsBtn.classList.add('hidden');
      showPreviewState('waiting');
      renderCompatibilitySummaryAndModal(null);
      updateBuildButtonState();
      saveDraft();
    });
    el.analyseBtn.addEventListener('click', () => analyseWebsite(false));
    el.rerunCompatBtn.addEventListener('click', () => analyseWebsite(false));

    // Main-screen Identity & Basic Settings Controls
    el.appNameInput.addEventListener('input', () => {
      state.userOverrides.appName = true;
      state.project.appName = el.appNameInput.value;
      updateIdentityVisuals();
      updatePreviewChrome();
      updateBuildButtonState();
      saveDraft();
    });
    el.mainPackageInput.addEventListener('input', () => {
      state.userOverrides.packageName = true;
      const val = el.mainPackageInput.value.toLowerCase();
      state.project.packageName = val;
      el.packageNameInput.value = val;
      updateIdentityVisuals();
      updateBuildButtonState();
      updateUnsavedDot();
      saveDraft();
    });
    el.mainAutoPkgBtn.addEventListener('click', () => {
      const suggested = suggestPackageName(state.project.appName, state.project.url);
      state.project.packageName = suggested;
      el.mainPackageInput.value = suggested;
      el.packageNameInput.value = suggested;
      updateIdentityVisuals();
      updateBuildButtonState();
      updateUnsavedDot();
      saveDraft();
    });
    el.mainVersionInput.addEventListener('input', () => {
      state.project.versionName = el.mainVersionInput.value;
      el.versionNameInput.value = el.mainVersionInput.value;
      updateUnsavedDot();
      saveDraft();
    });
    el.mainOrientationSelect.addEventListener('change', () => {
      state.project.orientation = el.mainOrientationSelect.value;
      syncFormFromProject();
      saveDraft();
    });
    el.mainThemePicker.addEventListener('input', () => {
      state.userOverrides.themeColor = true;
      const hex = el.mainThemePicker.value.toUpperCase();
      state.project.themeColor = hex;
      el.themeColorPicker.value = hex;
      el.themeColorHex.value = hex;
      updateIdentityVisuals();
      updatePreviewChrome();
      updateUnsavedDot();
      saveDraft();
    });
    el.basicSettingChecks.forEach((chk) => {
      chk.addEventListener('change', () => {
        state.project[chk.dataset.basicSetting] = chk.checked;
        syncFormFromProject();
        saveDraft();
      });
    });
    el.mainToggleDark.addEventListener('change', () => {
      state.project.darkMode = el.mainToggleDark.checked ? 'always' : 'off';
      syncFormFromProject();
      saveDraft();
    });

    // Build & Progress
    el.generateApkBtn.addEventListener('click', startBuild);
    el.retryBuildBtn.addEventListener('click', startBuild);
    el.viewBuildLogsBtn.addEventListener('click', () => openModal('logsModal'));
    el.openLogsFromSuccessBtn.addEventListener('click', () => openModal('logsModal'));
    el.downloadApkBtn.addEventListener('click', () => downloadBuiltApk());
    el.toggleQrBtn.addEventListener('click', () => el.successQrSection.classList.toggle('hidden'));
    el.toggleBuildDetailsBtn.addEventListener('click', () => el.successDetailsSection.classList.toggle('hidden'));
    el.copyApkLinkBtn.addEventListener('click', async () => {
      const rel = state.lastBuildResult?.downloadUrl;
      if (!rel) {
        showToast('Direct download only on serverless builds', 'warning');
        return;
      }
      const full = `${location.origin}${rel}`;
      try {
        await navigator.clipboard.writeText(full);
        showToast('Download link copied', 'success');
      } catch {
        showToast(full, 'success');
      }
    });

    // Preview controls
    el.previewRefreshBtn.addEventListener('click', () => loadWebsitePreview(state.project.url));
    el.expandedRefreshBtn.addEventListener('click', () => loadWebsitePreview(state.project.url));
    el.overlayRetryBtn.addEventListener('click', () => loadWebsitePreview(state.project.url));
    el.offlineSimRetryBtn.addEventListener('click', () => setPreviewLayer('live'));
    el.phoneReloadBtn.addEventListener('click', () => loadWebsitePreview(state.project.url));
    el.phoneSysHomeBtn.addEventListener('click', () => loadWebsitePreview(state.project.url));
    el.phoneBackBtn.addEventListener('click', () => { try { el.phoneIframe.contentWindow.history.back(); } catch { } });
    el.phoneSysBackBtn.addEventListener('click', () => { try { el.phoneIframe.contentWindow.history.back(); } catch { } });

    function toggleOrientation() {
      state.previewOrientation = state.previewOrientation === 'portrait' ? 'landscape' : 'portrait';
      el.previewOrientationBtn.classList.toggle('is-active', state.previewOrientation === 'landscape');
      updatePreviewChrome();
    }
    el.previewOrientationBtn.addEventListener('click', toggleOrientation);
    el.expandedOrientBtn.addEventListener('click', toggleOrientation);
    el.previewExpandBtn.addEventListener('click', openExpandedPreview);
    el.closeExpandedPreviewBtn.addEventListener('click', closeExpandedPreview);

    el.previewOverflowBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = el.previewOverflowMenu.classList.toggle('hidden');
      el.previewOverflowBtn.setAttribute('aria-expanded', String(!open));
    });
    document.querySelectorAll('[data-preview-mode]').forEach((item) => {
      item.addEventListener('click', () => {
        setPreviewLayer(item.dataset.previewMode);
        el.previewOverflowMenu.classList.add('hidden');
      });
    });
    el.togglePreviewDarkBtn.addEventListener('click', () => {
      state.previewDarkSurface = !state.previewDarkSurface;
      el.togglePreviewDarkBtn.classList.toggle('is-active', state.previewDarkSurface);
      el.previewOverflowMenu.classList.add('hidden');
      updatePreviewChrome();
    });

    // Settings Dialog Controls
    el.settingsTabs.forEach((t) => t.addEventListener('click', () => switchSettingsTab(t.dataset.stab)));
    el.packageNameInput.addEventListener('input', () => {
      state.userOverrides.packageName = true;
      state.project.packageName = el.packageNameInput.value.toLowerCase();
      el.mainPackageInput.value = state.project.packageName;
      updateIdentityVisuals();
      updateBuildButtonState();
      updateUnsavedDot();
      saveDraft();
    });
    el.autoPackageBtn.addEventListener('click', () => {
      state.project.packageName = suggestPackageName(state.project.appName, state.project.url);
      el.packageNameInput.value = state.project.packageName;
      el.mainPackageInput.value = state.project.packageName;
      updateIdentityVisuals();
      updateBuildButtonState();
      updateUnsavedDot();
      saveDraft();
    });
    el.versionNameInput.addEventListener('input', () => {
      state.project.versionName = el.versionNameInput.value;
      el.mainVersionInput.value = el.versionNameInput.value;
      updateUnsavedDot();
      saveDraft();
    });
    el.versionCodeInput.addEventListener('input', () => {
      state.project.versionCode = Math.max(1, parseInt(el.versionCodeInput.value, 10) || 1);
      updateBuildButtonState();
      updateUnsavedDot();
      saveDraft();
    });
    el.appDescriptionInput.addEventListener('input', () => {
      state.project.description = el.appDescriptionInput.value;
      updateUnsavedDot();
      saveDraft();
    });

    function bindColorPair(picker, hexInput, prop, allowEmpty = false) {
      picker.addEventListener('input', () => {
        if (prop === 'themeColor') state.userOverrides.themeColor = true;
        state.project[prop] = picker.value.toUpperCase();
        hexInput.value = state.project[prop];
        updateIdentityVisuals();
        updatePreviewChrome();
        updateUnsavedDot();
        saveDraft();
      });
      hexInput.addEventListener('input', () => {
        const val = hexInput.value.trim();
        if (allowEmpty && !val) {
          state.project[prop] = '';
          updatePreviewChrome();
          updateUnsavedDot();
          saveDraft();
          return;
        }
        if (isValidHex(val)) {
          if (prop === 'themeColor') state.userOverrides.themeColor = true;
          const norm = normalizeHex(val, '#35D399');
          state.project[prop] = norm;
          picker.value = norm;
          updateIdentityVisuals();
          updatePreviewChrome();
          updateUnsavedDot();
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
      updateUnsavedDot();
      saveDraft();
    });
    el.splashEnabledCheck.addEventListener('change', () => {
      state.project.splashEnabled = el.splashEnabledCheck.checked;
      updateUnsavedDot();
      saveDraft();
    });
    el.splashDurationRange.addEventListener('input', () => {
      state.project.splashDuration = Number(el.splashDurationRange.value);
      el.splashDurationVal.textContent = `${state.project.splashDuration}ms`;
      updateUnsavedDot();
      saveDraft();
    });
    el.offlineHeadingInput.addEventListener('input', () => {
      state.project.offlineHeading = el.offlineHeadingInput.value;
      updatePreviewChrome();
      updateUnsavedDot();
      saveDraft();
    });
    el.offlineDescriptionInput.addEventListener('input', () => {
      state.project.offlineDescription = el.offlineDescriptionInput.value;
      updatePreviewChrome();
      updateUnsavedDot();
      saveDraft();
    });
    el.offlineRetryTextInput.addEventListener('input', () => {
      state.project.offlineRetryText = el.offlineRetryTextInput.value;
      updatePreviewChrome();
      updateUnsavedDot();
      saveDraft();
    });

    document.querySelectorAll('[data-setting]').forEach((ctrl) => {
      const evt = ctrl.type === 'text' ? 'input' : 'change';
      ctrl.addEventListener(evt, () => {
        const k = ctrl.dataset.setting;
        state.project[k] = ctrl.type === 'checkbox' ? ctrl.checked : ctrl.value;
        if (k === 'orientation') el.mainOrientationSelect.value = state.project.orientation;
        updateIdentityVisuals();
        updatePreviewChrome();
        updateUnsavedDot();
        saveDraft();
      });
    });
    document.querySelectorAll('[data-perm]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const set = new Set(state.project.permissions || []);
        if (chk.checked) set.add(chk.dataset.perm);
        else set.delete(chk.dataset.perm);
        state.project.permissions = Array.from(set);
        updateUnsavedDot();
        saveDraft();
      });
    });

    el.exampleUrlSelect.addEventListener('change', () => {
      if (el.exampleUrlSelect.value) {
        el.urlInput.value = el.exampleUrlSelect.value;
        el.clearUrlBtn.classList.remove('hidden');
        el.exampleUrlSelect.value = '';
        closeModal('appSettingsModal');
        analyseWebsite(false);
      }
    });
    el.templateSelect.addEventListener('change', () => {
      const preset = TEMPLATES[el.templateSelect.value];
      if (preset) {
        Object.assign(state.project, preset);
        syncFormFromProject();
        saveDraft();
        showToast('Preset applied', 'success');
      }
    });
    el.exportConfigBtn.addEventListener('click', exportConfigJson);
    el.importConfigBtn.addEventListener('click', () => el.importConfigFileInput.click());
    el.importConfigFileInput.addEventListener('change', (e) => {
      importConfigJson(e.target.files[0]);
      e.target.value = '';
    });

    el.resetSettingsBtn.addEventListener('click', () => {
      Object.assign(state.project, getDefaultSettings());
      syncFormFromProject();
      saveDraft();
      showToast('Settings reset to defaults', 'success');
    });
    el.saveSettingsBtn.addEventListener('click', () => {
      state.savedSettingsSnapshot = extractSettingsSnapshot(state.project);
      updateUnsavedDot();
      saveDraft();
      closeModal('appSettingsModal');
      showToast('Settings saved', 'success');
    });

    // Icon Dialog Controls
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
      };
      reader.readAsDataURL(file);
      e.target.value = '';
    });
    el.fetchFaviconBtn.addEventListener('click', () => {
      if (state.project.detectedFavicon) {
        state.project.iconUrl = state.project.detectedFavicon;
        loadCropImageSource(state.project.iconUrl);
        updateIdentityVisuals();
      } else {
        analyseWebsite(true);
      }
    });
    el.resetIconBtn.addEventListener('click', () => {
      state.userOverrides.icon = false;
      state.project.iconUrl = '';
      state.project.iconBgColor = '';
      el.iconBgColorHex.value = '';
      loadCropImageSource('');
      updateIdentityVisuals();
    });
    el.shapeSegBtns.forEach((b) => b.addEventListener('click', () => {
      state.project.iconShape = b.dataset.iconShape;
      el.shapeSegBtns.forEach((x) => x.classList.toggle('is-active', x === b));
      updateUnsavedDot();
    }));
    el.iconBgColorPicker.addEventListener('input', () => {
      state.project.iconBgColor = el.iconBgColorPicker.value.toUpperCase();
      el.iconBgColorHex.value = state.project.iconBgColor;
      redrawCropCanvas();
      updateIdentityVisuals();
    });
    el.iconBgColorHex.addEventListener('input', () => {
      const val = el.iconBgColorHex.value.trim();
      if (!val) state.project.iconBgColor = '';
      else if (isValidHex(val)) state.project.iconBgColor = normalizeHex(val, '#15171B');
      redrawCropCanvas();
      updateIdentityVisuals();
    });
    el.clearIconBgBtn.addEventListener('click', () => {
      state.project.iconBgColor = '';
      el.iconBgColorHex.value = '';
      redrawCropCanvas();
      updateIdentityVisuals();
    });
    el.iconZoomRange.addEventListener('input', () => {
      state.cropZoom = parseFloat(el.iconZoomRange.value) || 1;
      el.iconZoomValue.textContent = `${state.cropZoom.toFixed(1)}x`;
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
    el.saveIconDialogBtn.addEventListener('click', applyIconDialogChanges);

    // My Apps Delegation
    el.appsSearchInput.addEventListener('input', renderMyApps);
    el.myAppsList.addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('[data-app-menu-toggle]');
      if (toggleBtn) {
        e.stopPropagation();
        const pkg = toggleBtn.dataset.appMenuToggle;
        document.querySelectorAll('[data-app-menu]').forEach((menu) => {
          if (menu.dataset.appMenu === pkg) menu.classList.toggle('hidden');
          else menu.classList.add('hidden');
        });
        return;
      }

      const actionBtn = e.target.closest('[data-app-action]');
      if (!actionBtn) return;
      const pkg = actionBtn.dataset.pkg;
      const action = actionBtn.dataset.appAction;
      document.querySelectorAll('[data-app-menu]').forEach((m) => m.classList.add('hidden'));

      if (action === 'edit') loadAppIntoBuilder(pkg, false);
      else if (action === 'rebuild') loadAppIntoBuilder(pkg, true);
      else if (action === 'builds') showAppPreviousBuilds(pkg);
      else if (action === 'delete') {
        showActionDialog({
          title: 'Delete App',
          message: `Remove builds for ${pkg} from My Apps?`,
          confirmLabel: 'Delete',
          danger: true,
          onConfirm: async () => {
            const matching = state.historyItems.filter((h) => h.packageName === pkg);
            for (const h of matching) {
              await fetch(`/api/history/${encodeURIComponent(h.jobId)}`, { method: 'DELETE' });
            }
            await loadHistory();
            showToast('App removed', 'success');
          },
        });
      }
    });

    el.appBuildsListBody.addEventListener('click', (e) => {
      const logBtn = e.target.closest('[data-hist-logs]');
      if (!logBtn) return;
      const item = state.historyItems.find((h) => h.jobId === logBtn.dataset.histLogs);
      if (!item) return;
      el.modalLogsPre.textContent = (item.logs || []).join('\n') || item.error || 'No logs recorded.';
      openModal('logsModal');
    });
  }

  // ==================== BOOT ====================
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
        el.systemInfoText.textContent = eng.gradleAvailable
          ? 'Instant Binary + Local Gradle SDK'
          : eng.instantAvailable
            ? 'Instant Binary Ready'
            : 'Local Gradle Only';
        if (!eng.gradleAvailable) {
          el.gradleEngineOption.disabled = true;
          el.gradleEngineOption.textContent = 'Local Gradle SDK (Unavailable)';
          if (state.project.engine === 'gradle') state.project.engine = 'instant';
        }
      }
      if (sigRes.ok) {
        state.signingMeta = await sigRes.json();
        const fp = state.signingMeta.certSha256 ? `${state.signingMeta.certSha256.slice(0, 18)}...` : 'Server-managed';
        el.signingInfoText.textContent = `${state.signingMeta.subjectDn} (${fp})`;
      }
    } catch {
      el.systemInfoText.textContent = 'Offline';
    }

    await loadHistory();
    if (state.project.url && validateWebUrl(state.project.url).valid) {
      analyseWebsite(false);
    } else {
      showPreviewState('waiting');
    }
  }

  init();
})();
