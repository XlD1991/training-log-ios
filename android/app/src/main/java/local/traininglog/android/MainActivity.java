package local.traininglog.android;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.util.Log;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.JsPromptResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Locale;

/**
 * 无限进步 Android 壳：WebView 加载打包进 assets 的同源网页（ios/www），
 * 通过文档开始时注入的 bridge.js + prompt 通道，复刻 iOS 端 TLStorage / TLFileOps /
 * TLHttpBridge 的原生能力，网页代码无需为 Android 单独改一份。
 */
public class MainActivity extends Activity {
    private static final String TAG = "TrainingLogAndroid";
    private static final String BRIDGE_TAG = "__TLSTORE__";
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final int REQ_FILE = 1001;

    private WebView webView;
    private StorageStore store;
    private ValueCallback<Uri[]> fileCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        store = new StorageStore(this);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0E1014"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " TrainingLogAndroid/1.1.0");

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                try {
                    WebResourceResponse r = loader.shouldInterceptRequest(request.getUrl());
                    if (r != null) return r;
                } catch (Exception ignored) {
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (u == null) return false;
                String scheme = u.getScheme();
                if ("https".equals(scheme) && ASSET_HOST.equals(u.getHost())) return false;
                if ("about".equals(scheme) || "javascript".equals(scheme) || "data".equals(scheme)) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (Exception ignored) {
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, JsPromptResult result) {
                if (message != null && BRIDGE_TAG.equals(message)) {
                    String r = handlePrompt(defaultValue == null ? "" : defaultValue);
                    result.confirm(r == null ? "" : r);
                    return true;
                }
                /* 非桥接 prompt 不给系统弹窗，按取消处理 */
                result.confirm("");
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) {
                    try {
                        fileCallback.onReceiveValue(null);
                    } catch (Exception ignored) {
                    }
                }
                fileCallback = callback;
                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                    if (params != null && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    }
                    startActivityForResult(Intent.createChooser(intent, "选择备份文件"), REQ_FILE);
                    return true;
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                if (cm != null) {
                    Log.d("TrainingLogWeb", cm.message() + " @" + cm.sourceId() + ":" + cm.lineNumber());
                }
                return true;
            }
        });

        /* 注入顺序：bridge.js 必须在页面任何脚本之前执行（与 iOS WKUserScript AtDocumentStart 对齐） */
        String bridge = readAssetText("bridge.js");
        if (bridge != null && bridge.length() > 0) {
            try {
                if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
                    WebViewCompat.addDocumentStartJavaScript(webView, bridge,
                            Collections.singleton("https://" + ASSET_HOST));
                }
            } catch (Exception e) {
                Log.w(TAG, "addDocumentStartJavaScript failed", e);
            }
        }

        webView.loadUrl("https://" + ASSET_HOST + "/assets/www/index.html");
    }

    private String readAssetText(String name) {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            return new String(bos.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }

    private String handlePrompt(String payload) {
        try {
            JSONObject q = new JSONObject(payload);
            String op = q.optString("op", "");
            String k = q.optString("k", "");
            String v = q.optString("v", "");

            if ("saveFile".equals(op)) {
                boolean ok = writeBase64Export(k, v);
                if (ok) shareExported(k);
                return ok ? "1" : "0";
            }
            if ("savePDF".equals(op)) {
                /* Android 首版未实现离线 HTML→PDF；返回 0 让网页走失败提示，不谎报成功 */
                return "0";
            }
            if ("copyText".equals(op)) {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("无限进步", v));
                    return v.length() > 0 ? "1" : "0";
                } catch (Exception e) {
                    return "0";
                }
            }
            if ("haptic".equals(op)) {
                try {
                    webView.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                } catch (Exception ignored) {
                }
                return "1";
            }
            if ("http".equals(op)) {
                try {
                    HttpBridge.request(webView, new JSONObject(v));
                    return "1";
                } catch (Exception e) {
                    return "0";
                }
            }
            return store.handle(payload);
        } catch (Exception e) {
            return "";
        }
    }

    private File exportsDir() {
        File dir = new File(getFilesDir(), "Exports");
        //noinspection ResultOfMethodCallIgnored
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private static String safeName(String filename) {
        String base = filename == null ? "" : filename;
        int i = base.lastIndexOf('/');
        if (i >= 0) base = base.substring(i + 1);
        i = base.lastIndexOf('\\');
        if (i >= 0) base = base.substring(i + 1);
        StringBuilder sb = new StringBuilder();
        for (int j = 0; j < base.length(); j++) {
            char ch = base.charAt(j);
            if (ch >= 32 && ch != 127) sb.append(ch);
        }
        String out = sb.toString().trim();
        return out.isEmpty() ? "export.bin" : out;
    }

    private boolean writeBase64Export(String filename, String b64) {
        if (b64 == null || b64.isEmpty()) return false;
        try {
            byte[] data = Base64.decode(b64, Base64.DEFAULT);
            File f = new File(exportsDir(), safeName(filename));
            try (FileOutputStream fo = new FileOutputStream(f)) {
                fo.write(data);
                fo.getFD().sync();
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static String mimeOf(String name) {
        String n = name.toLowerCase(Locale.ROOT);
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".csv")) return "text/csv";
        if (n.endsWith(".pdf")) return "application/pdf";
        if (n.endsWith(".zip")) return "application/zip";
        if (n.endsWith(".html") || n.endsWith(".htm")) return "text/html";
        if (n.endsWith(".tcx")) return "application/vnd.garmin.tcx+xml";
        if (n.endsWith(".txt")) return "text/plain";
        if (n.endsWith(".png")) return "image/png";
        return "*/*";
    }

    private void shareExported(String filename) {
        final String name = safeName(filename);
        webView.post(new Runnable() {
            @Override
            public void run() {
                try {
                    File f = new File(exportsDir(), name);
                    if (!f.exists()) {
                        toastSimple("导出文件不存在，请重试");
                        return;
                    }
                    Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", f);
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType(mimeOf(name));
                    send.putExtra(Intent.EXTRA_STREAM, uri);
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    Intent chooser = Intent.createChooser(send, "保存或分享 " + name);
                    chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(chooser);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "文件已保存，但分享面板打开失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
                }
            }
        });
    }

    private void toastSimple(String msg) {
        try {
            Toast.makeText(this, msg, Toast.LENGTH_SHORT).show();
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            ValueCallback<Uri[]> cb = fileCallback;
            fileCallback = null;
            if (cb == null) return;
            Uri[] out = null;
            if (resultCode == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    out = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) out[i] = clip.getItemAt(i).getUri();
                } else if (data.getData() != null) {
                    out = new Uri[]{data.getData()};
                }
            }
            cb.onReceiveValue(out);
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        if (webView.canGoBack()) {
            webView.goBack();
            return;
        }
        /* 无历史可退：若网页正开着确认框 / 弹层，先按 Esc 关闭它；否则退出 */
        String js = "(function(){try{"
                + "var c=document.getElementById('confirm');"
                + "if(c&&!c.classList.contains('hidden')){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));return '1';}"
                + "var m=document.getElementById('modal');"
                + "if(m&&!m.classList.contains('hidden')){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));return '1';}"
                + "return '';}catch(e){return '';}})()";
        webView.evaluateJavascript(js, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                boolean handled = value != null && value.contains("1");
                if (!handled) finish();
            }
        });
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (fileCallback != null) {
            try {
                fileCallback.onReceiveValue(null);
            } catch (Exception ignored) {
            }
            fileCallback = null;
        }
        if (webView != null) {
            ViewGroup p = (ViewGroup) webView.getParent();
            if (p != null) p.removeView(webView);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
