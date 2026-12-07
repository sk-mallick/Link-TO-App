package com.linktoapp.runtime;

import android.Manifest;
import android.annotation.SuppressLint;
import android.annotation.TargetApi;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.RelativeLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public class MainActivity extends AppCompatActivity {

    private static final String DEFAULT_WEBSITE_URL = "WEBSITE_URL_PLACEHOLDER";
    private static final String CHANNEL_ID = "linktoapp_notifications";

    private static final int FILE_CHOOSER_REQUEST_CODE = 1001;
    private static final int PERMISSION_REQUEST_CODE = 2001;
    private static final int LEGACY_IMMERSIVE_FLAGS = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;

    private WebView webView;
    private ProgressBar progressBar;
    private SwipeRefreshLayout swipeRefreshLayout;
    private RelativeLayout splashOverlay;
    private ImageView splashLogo;
    private TextView splashTitle;
    private LinearLayout offlineLayout;
    private Button btnRetry;

    private Downloads downloads;
    private ValueCallback<Uri[]> filePathCallback;
    private String cameraPhotoPath;
    private GeolocationPermissions.Callback pendingGeoCallback;
    private String pendingGeoOrigin;

    // Fullscreen video state (from web2apk)
    private View videoView;
    private WebChromeClient.CustomViewCallback videoCallback;

    // Runtime Configuration loaded from assets/config.json
    private String websiteUrl;
    private String appName;
    private int themeColor = Color.parseColor("#6C63FF");
    private boolean enablePullToRefresh = true;
    private boolean enableImmersiveMode = false;
    private boolean externalLinks = false;
    private boolean showProgressBar = true;
    private boolean enableOfflinePage = true;
    private boolean keepScreenOn = false;
    private boolean pinchZoom = true;
    private boolean loadingColor = false;
    private boolean desktopMode = false;
    private boolean cloudflareCompat = true;
    private boolean webNotifications = true;
    private String customUserAgent = "";
    private String darkMode = "off";
    private boolean darkActive = false;
    private int orientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;

    // Host tracking for same-site redirect handling
    private String startHost;
    private String loadedHost;
    private String failedUrl;

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        JSONObject config = readConfig();
        loadConfigFields(config);

        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        // Bind Views
        webView = findViewById(R.id.webView);
        progressBar = findViewById(R.id.progressBar);
        swipeRefreshLayout = findViewById(R.id.swipeRefreshLayout);
        splashOverlay = findViewById(R.id.splashOverlay);
        splashLogo = findViewById(R.id.splashLogo);
        splashTitle = findViewById(R.id.splashTitle);
        offlineLayout = findViewById(R.id.offlineLayout);
        btnRetry = findViewById(R.id.btnRetry);

        // Apply dynamic runtime branding
        if (splashTitle != null) {
            splashTitle.setText(appName);
        }
        if (progressBar != null) {
            progressBar.setProgressTintList(ColorStateList.valueOf(themeColor));
            if (!showProgressBar) {
                progressBar.setVisibility(View.GONE);
            }
        }
        if (btnRetry != null) {
            btnRetry.setBackgroundTintList(ColorStateList.valueOf(themeColor));
            int btnTextColor = Color.luminance(themeColor) < 0.5f ? Color.WHITE : Color.BLACK;
            btnRetry.setTextColor(btnTextColor);
        }

        applyOrientationAndScreenFlags();
        setupSystemBars();
        setupKeyboardInsetsForImmersive();

        // Notification Channel & Android 13+ permission
        setupNotificationChannel();
        requestAndroid13NotificationPermission();

        // Splash Animation
        if (splashLogo != null) {
            splashLogo.setAlpha(0f);
            splashLogo.setScaleX(0.85f);
            splashLogo.setScaleY(0.85f);
            splashLogo.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(450).start();
        }

        // Loading color until first paint (from web2apk)
        if (loadingColor) {
            getWindow().setBackgroundDrawable(new ColorDrawable(themeColor));
            webView.setBackgroundColor(themeColor);
        }

        configureWebView();
        setupConnectivityMonitoring();
        if (btnRetry != null) {
            btnRetry.setOnClickListener(v -> retryLoading());
        }

        // Pull-to-Refresh
        swipeRefreshLayout.setEnabled(enablePullToRefresh);
        swipeRefreshLayout.setColorSchemeColors(themeColor);
        swipeRefreshLayout.setOnRefreshListener(() -> {
            if (isNetworkAvailable()) {
                webView.reload();
            } else {
                swipeRefreshLayout.setRefreshing(false);
                if (enableOfflinePage) showOfflineScreen(true);
            }
        });

        webView.getViewTreeObserver().addOnScrollChangedListener(() -> {
            if (enablePullToRefresh) {
                swipeRefreshLayout.setEnabled(webView.getScrollY() == 0);
            }
        });

        // Handle deep link launch intent or default websiteUrl
        String initialUrl = resolveIntentUrl(getIntent());
        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
            hideSplashScreen();
        } else if (isNetworkAvailable()) {
            webView.loadUrl(initialUrl);
        } else {
            if (enableOfflinePage) showOfflineScreen(true);
            hideSplashScreen();
        }
    }

    private JSONObject readConfig() {
        try (InputStream in = getAssets().open("config.json")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[1024];
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
            }
            return new JSONObject(out.toString("UTF-8"));
        } catch (Exception ignored) {
            return new JSONObject();
        }
    }

    private void loadConfigFields(JSONObject config) {
        String cfgUrl = config.optString("url", "").trim();
        if (!cfgUrl.isEmpty()) {
            websiteUrl = cfgUrl;
        } else if (!"WEBSITE_URL_PLACEHOLDER".equals(DEFAULT_WEBSITE_URL)) {
            websiteUrl = DEFAULT_WEBSITE_URL;
        } else {
            websiteUrl = "https://example.com";
        }
        startHost = Uri.parse(websiteUrl).getHost();

        String cfgName = config.optString("appName", "").trim();
        appName = cfgName.isEmpty() ? getString(R.string.app_name) : cfgName;

        try {
            String hex = config.optString("color", "").trim();
            if (!hex.isEmpty()) {
                themeColor = Color.parseColor(hex);
            } else {
                themeColor = ContextCompat.getColor(this, R.color.themeColor);
            }
        } catch (Exception e) {
            themeColor = ContextCompat.getColor(this, R.color.themeColor);
        }

        enablePullToRefresh = config.optBoolean("pullToRefresh", true);
        enableImmersiveMode = config.optBoolean("immersiveMode", false) || config.optBoolean("hideSystemBars", false);
        externalLinks = config.optBoolean("externalLinks", false);
        showProgressBar = config.optBoolean("progressBar", true);
        enableOfflinePage = config.optBoolean("offlinePage", true);
        keepScreenOn = config.optBoolean("keepScreenOn", false);
        pinchZoom = config.optBoolean("pinchZoom", true);
        loadingColor = config.optBoolean("loadingColor", false);
        desktopMode = config.optBoolean("desktopMode", false);
        cloudflareCompat = config.optBoolean("cloudflareCompat", true);
        webNotifications = config.optBoolean("webNotifications", true);
        customUserAgent = config.optString("userAgent", "").trim();
        darkMode = config.optString("darkMode", "off");
        darkActive = Build.VERSION.SDK_INT >= 33
                && ("always".equals(darkMode) || ("system".equals(darkMode) && systemIsDark()));

        String wantedOrientation = config.optString("orientation", "auto");
        if ("portrait".equals(wantedOrientation)) {
            orientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
        } else if ("landscape".equals(wantedOrientation)) {
            orientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE;
        } else {
            orientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
        }
    }

    private String resolveIntentUrl(Intent intent) {
        if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData() != null) {
            Uri data = intent.getData();
            String scheme = data.getScheme();
            if ("http".equals(scheme) || "https".equals(scheme)) {
                return data.toString();
            }
        }
        return websiteUrl;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String target = resolveIntentUrl(intent);
        if (webView != null && target != null && !target.equals(websiteUrl)) {
            webView.loadUrl(target);
        }
    }

    private void applyOrientationAndScreenFlags() {
        setRequestedOrientation(orientation);
        if (keepScreenOn) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
    }

    private void setupSystemBars() {
        setBarsHidden(enableImmersiveMode);
        if (!enableImmersiveMode) {
            Window window = getWindow();
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            int statusColor = Color.rgb(
                    (int) (Color.red(themeColor) * 0.85f),
                    (int) (Color.green(themeColor) * 0.85f),
                    (int) (Color.blue(themeColor) * 0.85f));
            window.setStatusBarColor(statusColor);
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
            if (controller != null) {
                controller.setAppearanceLightStatusBars(Color.luminance(statusColor) > 0.55f);
            }
        }
    }

    private void setBarsHidden(boolean hidden) {
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            WindowCompat.setDecorFitsSystemWindows(window, !hidden);
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                if (hidden) {
                    controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    controller.hide(WindowInsets.Type.systemBars());
                } else {
                    controller.show(WindowInsets.Type.systemBars());
                }
            }
        } else {
            window.getDecorView().setSystemUiVisibility(hidden ? LEGACY_IMMERSIVE_FLAGS : View.SYSTEM_UI_FLAG_VISIBLE);
        }
    }

    private void setupKeyboardInsetsForImmersive() {
        if (swipeRefreshLayout == null) return;
        swipeRefreshLayout.setOnApplyWindowInsetsListener((view, insets) -> {
            if (enableImmersiveMode && Build.VERSION.SDK_INT >= 30) {
                int bottom = insets.getInsets(WindowInsets.Type.ime()).bottom;
                view.setPadding(0, 0, 0, bottom);
            }
            return insets;
        });
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && enableImmersiveMode && Build.VERSION.SDK_INT < 30) {
            getWindow().getDecorView().setSystemUiVisibility(LEGACY_IMMERSIVE_FLAGS);
        }
    }

    @Override
    public void onConfigurationChanged(@NonNull Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (Build.VERSION.SDK_INT >= 33 && "system".equals(darkMode) && systemIsDark() != darkActive) {
            darkActive = systemIsDark();
            webView.getSettings().setAlgorithmicDarkeningAllowed(darkActive);
        }
    }

    private boolean systemIsDark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(pinchZoom);
        settings.setBuiltInZoomControls(pinchZoom);
        settings.setDisplayZoomControls(false);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setGeolocationEnabled(true);

        if (Build.VERSION.SDK_INT >= 33) {
            settings.setAlgorithmicDarkeningAllowed(darkActive);
        }

        // User-Agent configuration: strip "; wv" marker (from CloudflareCompat) for OAuth/Cloudflare compatibility
        String ua = settings.getUserAgentString();
        if (cloudflareCompat && ua != null) {
            ua = ua.replace("; wv)", ")").replace(";wv)", ")").replace(" wv)", ")");
        }
        if (desktopMode && ua != null) {
            ua = ua.replaceAll("\\(Linux; Android[^)]*\\)", "(X11; Linux x86_64)")
                    .replace(" Mobile", "")
                    .replace("Version/4.0 ", "");
        }
        if (!customUserAgent.isEmpty()) {
            ua = customUserAgent;
        }
        settings.setUserAgentString(ua);

        // Enable 1st & 3rd-party cookies
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        // Native JS Bridge + Secure Downloads Handler
        webView.addJavascriptInterface(new AppNativeBridge(this), "AndroidApp");
        downloads = new Downloads(this, webView, appName, CHANNEL_ID);
        downloads.attach();

        webView.setWebViewClient(new CustomWebViewClient());
        webView.setWebChromeClient(new CustomWebChromeClient());
    }

    private static boolean sameSite(String host, String site) {
        if (host == null || site == null) return false;
        String a = host.startsWith("www.") ? host.substring(4) : host;
        String b = site.startsWith("www.") ? site.substring(4) : site;
        return a.equalsIgnoreCase(b) || a.endsWith("." + b) || b.endsWith("." + a);
    }

    private class CustomWebViewClient extends WebViewClient {
        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            failedUrl = null;
            if (showProgressBar && progressBar != null) {
                progressBar.setVisibility(View.VISIBLE);
            }
            if (downloads != null) {
                downloads.trackNames();
            }
            injectWebBridges(view);
        }

        @Override
        public void onPageCommitVisible(WebView view, String url) {
            if (failedUrl != null) return;
            if (loadedHost == null && url != null) {
                loadedHost = Uri.parse(url).getHost();
            }
            if (loadingColor && webView != null) {
                webView.setBackgroundColor(darkActive ? Color.BLACK : Color.WHITE);
            }
            hideSplashScreen();
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (progressBar != null) progressBar.setVisibility(View.GONE);
            swipeRefreshLayout.setRefreshing(false);
            if (failedUrl == null) showOfflineScreen(false);
            hideSplashScreen();
            if (downloads != null) {
                downloads.trackNames();
            }
            injectWebBridges(view);
            CookieManager.getInstance().flush();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
                failedUrl = request.getUrl().toString();
                if (progressBar != null) progressBar.setVisibility(View.GONE);
                swipeRefreshLayout.setRefreshing(false);
                if (enableOfflinePage) showOfflineScreen(true);
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return handleNavigation(request.getUrl().toString(), request.isForMainFrame());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return handleNavigation(url, true);
        }

        private boolean handleNavigation(String url, boolean isMainFrame) {
            if (url == null) return false;

            if (url.startsWith("blob:") || url.startsWith("data:")) {
                if (downloads != null) downloads.handle(url, null, null, null);
                return true;
            }

            Uri uri = Uri.parse(url);
            String scheme = uri.getScheme();
            if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    return true;
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "No supported app found for this action", Toast.LENGTH_SHORT).show();
                    return true;
                }
            }

            if (externalLinks && loadedHost != null && isMainFrame) {
                String host = uri.getHost();
                if (!sameSite(host, startHost) && !sameSite(host, loadedHost)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                        return true;
                    } catch (ActivityNotFoundException ignored) {
                    }
                }
            }

            return false;
        }
    }

    private void injectWebBridges(WebView view) {
        if (view == null) return;
        StringBuilder js = new StringBuilder();
        js.append("(function(){");
        // Never mutate anti-bot challenge frames (from shiaho777/web-to-app CloudflareCompat)
        js.append("try{var h=(location.hostname||'').toLowerCase();");
        js.append("if(h==='challenges.cloudflare.com'||h.endsWith('.challenges.cloudflare.com')||h==='cf-turnstile.com'||h.endsWith('.cf-turnstile.com')||h==='hcaptcha.com'||h.endsWith('.hcaptcha.com')||h==='recaptcha.net'||h.endsWith('.recaptcha.net'))return;}catch(e){}");
        // Web Share API polyfill
        js.append("if(!navigator.share && window.AndroidApp && window.AndroidApp.share){");
        js.append("navigator.share=function(d){return new Promise(function(ok,err){try{window.AndroidApp.share((d&&d.title)||'',(d&&d.text)||'',(d&&d.url)||location.href);ok();}catch(e){err(e);}});};}");
        // Web Notification API polyfill (from WebNotificationBridge)
        if (webNotifications) {
            js.append("if(window.AndroidApp && window.AndroidApp.notify && !window.__ltaNotifBridged){window.__ltaNotifBridged=true;");
            js.append("function LtaNotif(title,opts){opts=opts||{};window.AndroidApp.notify(String(title||''),String(opts.body||''),String(opts.tag||''));this.close=function(){};}");
            js.append("LtaNotif.permission='granted';LtaNotif.requestPermission=function(cb){var r='granted';if(typeof cb==='function')cb(r);return Promise.resolve(r);};");
            js.append("try{window.Notification=LtaNotif;}catch(e){}");
            js.append("}");
        }
        js.append("})();");
        view.evaluateJavascript(js.toString(), null);
    }

    private class CustomWebChromeClient extends WebChromeClient {
        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            if (showProgressBar && progressBar != null) {
                progressBar.setProgress(newProgress);
                progressBar.setVisibility(newProgress < 100 ? View.VISIBLE : View.GONE);
            }
        }

        // Fullscreen HTML5 Video support (from web2apk)
        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (videoView != null) {
                callback.onCustomViewHidden();
                return;
            }
            videoView = view;
            videoCallback = callback;
            ((ViewGroup) getWindow().getDecorView()).addView(view, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            setBarsHidden(true);
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_USER);
        }

        @Override
        public void onHideCustomView() {
            if (videoView == null) return;
            ((ViewGroup) getWindow().getDecorView()).removeView(videoView);
            videoView = null;
            setBarsHidden(enableImmersiveMode);
            setRequestedOrientation(orientation);
            if (videoCallback != null) {
                videoCallback.onCustomViewHidden();
                videoCallback = null;
            }
        }

        // Native Multi-File + Camera Picker
        @Override
        public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback,
                                         FileChooserParams fileChooserParams) {
            if (MainActivity.this.filePathCallback != null) {
                MainActivity.this.filePathCallback.onReceiveValue(null);
            }
            MainActivity.this.filePathCallback = filePathCallback;

            Intent takePictureIntent = null;
            if (hasPermission(Manifest.permission.CAMERA)) {
                takePictureIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                File photoFile = null;
                try {
                    photoFile = createImageFile();
                } catch (IOException ignored) {
                }
                if (photoFile != null) {
                    Uri photoURI = FileProvider.getUriForFile(
                            MainActivity.this,
                            getPackageName() + ".fileprovider",
                            photoFile
                    );
                    takePictureIntent.putExtra(MediaStore.EXTRA_OUTPUT, photoURI);
                } else {
                    takePictureIntent = null;
                }
            }

            Intent contentSelectionIntent = fileChooserParams != null
                    ? fileChooserParams.createIntent()
                    : new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            if (fileChooserParams != null && fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                contentSelectionIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }

            Intent[] intentArray = takePictureIntent != null ? new Intent[]{takePictureIntent} : new Intent[0];
            Intent chooserIntent = new Intent(Intent.ACTION_CHOOSER);
            chooserIntent.putExtra(Intent.EXTRA_INTENT, contentSelectionIntent);
            chooserIntent.putExtra(Intent.EXTRA_TITLE, "Choose File or Snap Photo");
            chooserIntent.putExtra(Intent.EXTRA_INITIAL_INTENTS, intentArray);

            try {
                startActivityForResult(chooserIntent, FILE_CHOOSER_REQUEST_CODE);
                return true;
            } catch (ActivityNotFoundException e) {
                MainActivity.this.filePathCallback = null;
                return false;
            }
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            if (hasPermission(Manifest.permission.ACCESS_FINE_LOCATION) ||
                    hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)) {
                callback.invoke(origin, true, false);
            } else {
                pendingGeoCallback = callback;
                pendingGeoOrigin = origin;
                ActivityCompat.requestPermissions(
                        MainActivity.this,
                        new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION},
                        PERMISSION_REQUEST_CODE
                );
            }
        }

        @Override
        @TargetApi(Build.VERSION_CODES.LOLLIPOP)
        public void onPermissionRequest(PermissionRequest request) {
            request.grant(request.getResources());
        }
    }

    private File createImageFile() throws IOException {
        String timeStamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.getDefault()).format(new Date());
        File storageDir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        File image = File.createTempFile("IMG_" + timeStamp + "_", ".jpg", storageDir);
        cameraPhotoPath = "file:" + image.getAbsolutePath();
        return image;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, @Nullable Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != FILE_CHOOSER_REQUEST_CODE || filePathCallback == null) return;

        List<Uri> results = new ArrayList<>();
        if (resultCode == Activity.RESULT_OK) {
            if (data != null && data.getClipData() != null) {
                ClipData clip = data.getClipData();
                for (int i = 0; i < clip.getItemCount(); i++) {
                    Uri u = clip.getItemAt(i).getUri();
                    if (u != null) results.add(u);
                }
            } else if (data != null && data.getData() != null) {
                results.add(data.getData());
            } else if (cameraPhotoPath != null) {
                results.add(Uri.parse(cameraPhotoPath));
            }
        }
        filePathCallback.onReceiveValue(results.isEmpty() ? null : results.toArray(new Uri[0]));
        filePathCallback = null;
        cameraPhotoPath = null;
    }

    private void setupNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    appName + " Notifications",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Alerts and updates from " + appName);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(channel);
        }
    }

    private void requestAndroid13NotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (!hasPermission(Manifest.permission.POST_NOTIFICATIONS)) {
                ActivityCompat.requestPermissions(this,
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        PERMISSION_REQUEST_CODE + 1);
            }
        }
    }

    private void setupConnectivityMonitoring() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            cm.registerDefaultNetworkCallback(new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(@NonNull Network network) {
                    runOnUiThread(() -> {
                        if (offlineLayout != null && offlineLayout.getVisibility() == View.VISIBLE) {
                            retryLoading();
                        }
                    });
                }

                @Override
                public void onLost(@NonNull Network network) {
                    runOnUiThread(() -> {
                        if (enableOfflinePage && (webView.getUrl() == null || webView.getUrl().isEmpty())) {
                            showOfflineScreen(true);
                        }
                    });
                }
            });
        }
    }

    private boolean isNetworkAvailable() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        Network network = cm.getActiveNetwork();
        if (network == null) return false;
        NetworkCapabilities cap = cm.getNetworkCapabilities(network);
        return cap != null && (
                cap.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                        || cap.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                        || cap.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
    }

    private void retryLoading() {
        if (isNetworkAvailable()) {
            showOfflineScreen(false);
            if (showProgressBar && progressBar != null) progressBar.setVisibility(View.VISIBLE);
            String target = failedUrl != null ? failedUrl : (webView.getUrl() != null && !webView.getUrl().isEmpty() ? null : websiteUrl);
            if (target != null) {
                webView.loadUrl(target);
            } else {
                webView.reload();
            }
        } else {
            Toast.makeText(this, "Still offline. Please check connection.", Toast.LENGTH_SHORT).show();
        }
    }

    private void showOfflineScreen(boolean show) {
        if (offlineLayout != null) offlineLayout.setVisibility(show ? View.VISIBLE : View.GONE);
        if (webView != null) webView.setVisibility(show ? View.GONE : View.VISIBLE);
    }

    private void hideSplashScreen() {
        if (splashOverlay != null && splashOverlay.getVisibility() == View.VISIBLE) {
            splashOverlay.animate()
                    .alpha(0f)
                    .setDuration(350)
                    .withEndAction(() -> splashOverlay.setVisibility(View.GONE))
                    .start();
        }
    }

    private boolean hasPermission(String perm) {
        return ContextCompat.checkSelfPermission(this, perm) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == PERMISSION_REQUEST_CODE && pendingGeoCallback != null && pendingGeoOrigin != null) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            pendingGeoCallback.invoke(pendingGeoOrigin, granted, false);
            pendingGeoCallback = null;
            pendingGeoOrigin = null;
        }
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    public void onBackPressed() {
        if (videoView != null && webView != null && webView.getWebChromeClient() != null) {
            webView.getWebChromeClient().onHideCustomView();
        } else if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    public class AppNativeBridge {
        private final MainActivity activity;

        public AppNativeBridge(MainActivity activity) {
            this.activity = activity;
        }

        @JavascriptInterface
        public void share(String title, String text, String url) {
            activity.runOnUiThread(() -> {
                Intent shareIntent = new Intent(Intent.ACTION_SEND);
                shareIntent.setType("text/plain");
                shareIntent.putExtra(Intent.EXTRA_SUBJECT, title);
                shareIntent.putExtra(Intent.EXTRA_TEXT, (text != null && !text.isEmpty() ? text + "\n" : "") + url);
                activity.startActivity(Intent.createChooser(shareIntent, "Share via"));
            });
        }

        @JavascriptInterface
        public void notify(String title, String body, String tag) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !activity.hasPermission(Manifest.permission.POST_NOTIFICATIONS)) {
                    return;
                }
                NotificationManager nm = (NotificationManager) activity.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm == null) return;
                Intent intent = new Intent(activity, MainActivity.class);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent pi = PendingIntent.getActivity(activity, (tag + title).hashCode(), intent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                NotificationCompat.Builder b = new NotificationCompat.Builder(activity, CHANNEL_ID)
                        .setSmallIcon(activity.getApplicationInfo().icon)
                        .setContentTitle(title.isEmpty() ? appName : title)
                        .setContentText(body)
                        .setAutoCancel(true)
                        .setContentIntent(pi)
                        .setPriority(NotificationCompat.PRIORITY_HIGH);
                nm.notify((tag.isEmpty() ? title : tag).hashCode(), b.build());
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void showToast(String message) {
            activity.runOnUiThread(() -> Toast.makeText(activity, message, Toast.LENGTH_SHORT).show());
        }

        @JavascriptInterface
        public String getAppVersion() {
            return "2.0";
        }
    }
}
