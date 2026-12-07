package com.linktoapp.runtime;

import android.app.Activity;
import android.app.DownloadManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.URLUtil;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.core.app.NotificationCompat;
import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * Handles standard HTTP(S), client-side blob:, and data: URI downloads safely.
 * Inspired by web2apk's one-time token verification + MediaStore scoped storage.
 */
final class Downloads {
    private static final String BRIDGE = "ltaDownloads";

    /**
     * Captures <a download="..."> filenames and delays URL.revokeObjectURL so
     * the WebView JS bridge always has time to read in-memory PDFs/exports.
     */
    static final String TRACK_SCRIPT = "(function() {"
            + "  try {"
            + "    var h = (location.hostname || '').toLowerCase();"
            + "    if (h === 'challenges.cloudflare.com' || h.endsWith('.challenges.cloudflare.com') ||"
            + "        h === 'hcaptcha.com' || h.endsWith('.hcaptcha.com') ||"
            + "        h === 'recaptcha.net' || h.endsWith('.recaptcha.net')) return;"
            + "  } catch(e) {}"
            + "  if (window.__ltaDownloadHelperInstalled) return;"
            + "  window.__ltaDownloadHelperInstalled = true;"
            + "  var origRevoke = window.URL && window.URL.revokeObjectURL;"
            + "  if (origRevoke) {"
            + "    window.URL.revokeObjectURL = function(u) {"
            + "      setTimeout(function() {"
            + "        try { origRevoke.call(window.URL, u); } catch(e) {}"
            + "      }, 60000);"
            + "    };"
            + "  }"
            + "  var remember = function(el) {"
            + "    if (el && (el.getAttribute('download') || el.download)) {"
            + "      window.__ltaLastDownloadName = el.getAttribute('download') || el.download;"
            + "    }"
            + "  };"
            + "  var origClick = HTMLAnchorElement.prototype.click;"
            + "  HTMLAnchorElement.prototype.click = function() {"
            + "    try { remember(this); } catch(e) {}"
            + "    return origClick.apply(this, arguments);"
            + "  };"
            + "  document.addEventListener('click', function(e) {"
            + "    try {"
            + "      var el = e.target && e.target.closest ? e.target.closest('a') : null;"
            + "      if (el) remember(el);"
            + "    } catch(ex) {}"
            + "  }, true);"
            + "})();";

    private final Activity activity;
    private final WebView webView;
    private final String appName;
    private final String channelId;

    // One-time tokens issued per WebView DownloadListener event so arbitrary JS cannot spam storage
    private final Set<String> pendingTokens = Collections.synchronizedSet(new HashSet<>());

    Downloads(Activity activity, WebView webView, String appName, String channelId) {
        this.activity = activity;
        this.webView = webView;
        this.appName = appName;
        this.channelId = channelId;
    }

    void attach() {
        webView.addJavascriptInterface(this, BRIDGE);
        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) ->
                handle(url, userAgent, contentDisposition, mimetype));
    }

    void trackNames() {
        if (webView != null) {
            webView.evaluateJavascript(TRACK_SCRIPT, null);
        }
    }

    void handle(String url, String userAgent, String contentDisposition, String mimetype) {
        if (url == null || url.isEmpty()) return;

        if (url.startsWith("blob:")) {
            readBlobInPage(url, contentDisposition, mimetype);
            return;
        }
        if (url.startsWith("data:")) {
            String token = UUID.randomUUID().toString();
            pendingTokens.add(token);
            save(token, url, mimetype, resolveFilename(null, contentDisposition, mimetype, url));
            return;
        }
        enqueueHttpDownload(url, userAgent, contentDisposition, mimetype);
    }

    private void enqueueHttpDownload(String url, String userAgent, String contentDisposition, String mimetype) {
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            if (mimetype != null && !mimetype.isEmpty()) {
                request.setMimeType(mimetype);
            }
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null) {
                request.addRequestHeader("Cookie", cookies);
            }
            if (userAgent != null) {
                request.addRequestHeader("User-Agent", userAgent);
            }
            request.setDescription("Downloading from " + appName);
            String filename = resolveFilename(null, contentDisposition, mimetype, url);
            request.setTitle(filename);
            request.allowScanningByMediaScanner();
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);

            DownloadManager dm = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm != null) {
                dm.enqueue(request);
                toast("Downloading " + filename + "...");
            }
        } catch (Exception e) {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (ActivityNotFoundException ignored) {
                toast("Download failed: " + e.getMessage());
            }
        }
    }

    private void readBlobInPage(String url, String contentDisposition, String mimetype) {
        activity.runOnUiThread(() -> {
            toast("Downloading file...");
            String token = UUID.randomUUID().toString();
            pendingTokens.add(token);
            String fallbackName = resolveFilename(null, contentDisposition, mimetype, url);
            String safeMime = mimetype != null ? mimetype : "";

            String js = "(function() {"
                    + "  try {"
                    + "    var blobUrl = " + JSONObject.quote(url) + ";"
                    + "    var name = window.__ltaLastDownloadName || " + JSONObject.quote(fallbackName) + ";"
                    + "    window.__ltaLastDownloadName = '';"
                    + "    function pipe(b, mime) {"
                    + "      var r = new FileReader();"
                    + "      r.onloadend = function() { " + BRIDGE + ".save(" + JSONObject.quote(token) + ", r.result, mime || b.type, name); };"
                    + "      r.onerror = function() { " + BRIDGE + ".failed(" + JSONObject.quote(token) + "); };"
                    + "      r.readAsDataURL(b);"
                    + "    }"
                    + "    fetch(blobUrl)"
                    + "      .then(function(res) { return res.blob().then(function(b) { pipe(b, res.headers.get('content-type') || " + JSONObject.quote(safeMime) + "); }); })"
                    + "      .catch(function() {"
                    + "        var x = new XMLHttpRequest();"
                    + "        x.open('GET', blobUrl, true);"
                    + "        x.responseType = 'blob';"
                    + "        x.onload = function() {"
                    + "          if (x.status === 200 || x.status === 0) pipe(x.response, x.response.type || " + JSONObject.quote(safeMime) + ");"
                    + "          else " + BRIDGE + ".failed(" + JSONObject.quote(token) + ");"
                    + "        };"
                    + "        x.onerror = function() { " + BRIDGE + ".failed(" + JSONObject.quote(token) + "); };"
                    + "        x.send();"
                    + "      });"
                    + "  } catch(e) { " + BRIDGE + ".failed(" + JSONObject.quote(token) + "); }"
                    + "})();";

            webView.evaluateJavascript(js, null);
        });
    }

    @JavascriptInterface
    public void failed(String token) {
        if (pendingTokens.remove(token)) {
            toast("Download failed");
        }
    }

    @JavascriptInterface
    public void save(String token, String dataUrl, String mimeType, String filename) {
        if (!pendingTokens.remove(token)) {
            return;
        }
        new Thread(() -> {
            try {
                if (dataUrl == null || dataUrl.isEmpty()) {
                    toast("Empty file received");
                    return;
                }

                String cleanMime = mimeType;
                String pureBase64 = dataUrl;
                if (pureBase64.contains(",")) {
                    int commaIdx = pureBase64.indexOf(',');
                    String header = pureBase64.substring(0, commaIdx);
                    if (header.contains(":") && header.contains(";")) {
                        String detected = header.substring(header.indexOf(':') + 1, header.indexOf(';')).trim();
                        if (!detected.isEmpty() && (cleanMime == null || cleanMime.isEmpty() || "application/octet-stream".equals(cleanMime))) {
                            cleanMime = detected;
                        }
                    }
                    pureBase64 = pureBase64.substring(commaIdx + 1);
                }

                byte[] fileBytes = Base64.decode(pureBase64, Base64.DEFAULT);
                if (fileBytes == null || fileBytes.length == 0) {
                    toast("Invalid file data");
                    return;
                }

                final String finalMime = (cleanMime != null && !cleanMime.isEmpty()) ? cleanMime : "application/pdf";
                final String finalFilename = resolveFilename(filename, null, finalMime, null);

                Uri savedUri = null;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = activity.getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, finalFilename);
                    values.put(MediaStore.Downloads.MIME_TYPE, finalMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    savedUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (savedUri != null) {
                        try (OutputStream os = resolver.openOutputStream(savedUri)) {
                            if (os != null) {
                                os.write(fileBytes);
                                os.flush();
                            }
                        }
                        values.clear();
                        values.put(MediaStore.Downloads.IS_PENDING, 0);
                        resolver.update(savedUri, values, null, null);
                    }
                } else {
                    File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!downloadsDir.exists()) downloadsDir.mkdirs();
                    File targetFile = new File(downloadsDir, finalFilename);
                    int counter = 1;
                    String stem = finalFilename.contains(".") ? finalFilename.substring(0, finalFilename.lastIndexOf('.')) : finalFilename;
                    String ext = finalFilename.contains(".") ? finalFilename.substring(finalFilename.lastIndexOf('.')) : "";
                    while (targetFile.exists()) {
                        targetFile = new File(downloadsDir, stem + " (" + counter + ")" + ext);
                        counter++;
                    }
                    try (FileOutputStream fos = new FileOutputStream(targetFile)) {
                        fos.write(fileBytes);
                        fos.flush();
                    }
                    MediaScannerConnection.scanFile(activity, new String[]{targetFile.getAbsolutePath()}, new String[]{finalMime}, null);
                    try {
                        savedUri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", targetFile);
                    } catch (Exception e) {
                        savedUri = Uri.fromFile(targetFile);
                    }
                }

                final Uri notifUri = savedUri;
                activity.runOnUiThread(() -> {
                    toast("Saved " + finalFilename + " to Downloads");
                    postNotification(finalFilename, notifUri, finalMime);
                });
            } catch (Exception | OutOfMemoryError e) {
                toast("Download failed");
            }
        }).start();
    }

    private static String resolveFilename(String suggestedName, String contentDisposition, String mimeType, String url) {
        String name = suggestedName;
        if (name == null || name.trim().isEmpty() || "downloadfile.bin".equalsIgnoreCase(name)) {
            if (contentDisposition != null && !contentDisposition.isEmpty() && url != null) {
                name = URLUtil.guessFileName(url, contentDisposition, mimeType);
            }
        }

        String ext = "";
        if (mimeType != null && !mimeType.isEmpty()) {
            ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType);
            if (ext == null || ext.isEmpty()) {
                if ("application/pdf".equalsIgnoreCase(mimeType)) ext = "pdf";
                else if ("image/png".equalsIgnoreCase(mimeType)) ext = "png";
                else if ("image/jpeg".equalsIgnoreCase(mimeType)) ext = "jpg";
                else if ("text/csv".equalsIgnoreCase(mimeType)) ext = "csv";
                else if ("application/json".equalsIgnoreCase(mimeType)) ext = "json";
            }
        }

        if (name == null || name.trim().isEmpty() || "downloadfile.bin".equalsIgnoreCase(name)) {
            String timeStamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.getDefault()).format(new Date());
            name = "Document_" + timeStamp + (ext.isEmpty() ? ".pdf" : "." + ext);
        } else {
            name = name.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
            if (!name.contains(".") && !ext.isEmpty()) {
                name = name + "." + ext;
            } else if (name.endsWith(".bin") && !ext.isEmpty() && !"bin".equals(ext)) {
                name = name.substring(0, name.length() - 4) + "." + ext;
            }
        }
        return name;
    }

    private void postNotification(String filename, Uri fileUri, String mimeType) {
        try {
            NotificationManager nm = (NotificationManager) activity.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            PendingIntent pendingIntent = null;
            if (fileUri != null) {
                Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                viewIntent.setDataAndType(fileUri, mimeType);
                viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
                pendingIntent = PendingIntent.getActivity(activity, (int) System.currentTimeMillis(), viewIntent, flags);
            }

            NotificationCompat.Builder builder = new NotificationCompat.Builder(activity, channelId)
                    .setSmallIcon(android.R.drawable.stat_sys_download_done)
                    .setContentTitle("Download Complete")
                    .setContentText(filename)
                    .setAutoCancel(true)
                    .setPriority(NotificationCompat.PRIORITY_HIGH);

            if (pendingIntent != null) {
                builder.setContentIntent(pendingIntent);
            }

            nm.notify((int) (System.currentTimeMillis() % 100000), builder.build());
        } catch (Exception ignored) {
        }
    }

    private void toast(String message) {
        activity.runOnUiThread(() -> Toast.makeText(activity, message, Toast.LENGTH_LONG).show());
    }
}
