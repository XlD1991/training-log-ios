package local.traininglog.android;

import android.webkit.WebView;

import org.json.JSONObject;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.Headers;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;

/**
 * 原生网络桥：对应 iOS 的 TLHttpBridge。
 * 网页侧 bridge.js 的 __TL_NATIVE__.httpRequest 走 prompt('__TLSTORE__', {op:'http'})，
 * 这里异步发请求，完成后 evaluateJavascript 回传 window.__TL_HTTP_DONE__(json)。
 * 白名单与 iOS 保持一致：只放行 WorkBuddy 云端与佳明 Personal API 的官方域名。
 */
final class HttpBridge {
    private static final Set<String> METHODS = new HashSet<>(Arrays.asList(
            "GET", "POST", "PUT", "DELETE", "PATCH", "HEAD"));
    private static final Set<String> SKIP_HEADERS = new HashSet<>(Arrays.asList(
            "host", "connection", "content-length", "transfer-encoding",
            "accept-encoding", "upgrade", "keep-alive", "proxy-connection", "te", "trailer"));

    private static final ExecutorService POOL = Executors.newCachedThreadPool();
    private static final OkHttpClient CLIENT = new OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .writeTimeout(20, TimeUnit.SECONDS)
            .followRedirects(true)
            .build();

    private HttpBridge() {
    }

    static boolean hostAllowed(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        return h.equals("strength-workout-log.app.workbuddy.host")
                || h.endsWith(".app.workbuddy.host")
                || h.equals("www.workbuddy.cn")
                || h.endsWith(".workbuddy.cn")
                || h.equals("personal.connectapi.garmin.cn")
                || h.equals("personal.connectapi.garmin.com");
    }

    private static String sanitizeName(String name) {
        if (name == null) return null;
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < name.length(); i++) {
            char ch = name.charAt(i);
            if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')
                    || (ch >= '0' && ch <= '9') || ch == '-' || ch == '_') {
                sb.append(ch);
            }
        }
        return sb.length() == 0 ? null : sb.toString();
    }

    private static String sanitizeValue(String v) {
        if (v == null) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < v.length(); i++) {
            char ch = v.charAt(i);
            if (ch >= 32 && ch != 127) sb.append(ch);
        }
        return sb.toString();
    }

    /** 响应体按 UTF-8 严格解码；不是合法 UTF-8（二进制）时退回 base64，与 iOS 端一致。 */
    private static String decodeText(byte[] raw) {
        if (raw == null || raw.length == 0) return "";
        try {
            CharsetDecoder dec = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT);
            return dec.decode(ByteBuffer.wrap(raw)).toString();
        } catch (CharacterCodingException e) {
            return android.util.Base64.encodeToString(raw, android.util.Base64.NO_WRAP);
        }
    }

    static void request(WebView webView, JSONObject spec) {
        final String reqId = spec.optString("id", "");
        final String urlStr = spec.optString("url", "");
        String m = spec.optString("method", "GET").toUpperCase(Locale.ROOT);
        if (!METHODS.contains(m)) m = "GET";
        final String method = m;
        final JSONObject headers = spec.optJSONObject("headers");
        final String body = spec.optString("body", "");

        POOL.execute(new Runnable() {
            @Override
            public void run() {
                int status = 0;
                JSONObject respHeaders = new JSONObject();
                String text = "";
                String err = null;
                try {
                    String lower = urlStr.toLowerCase(Locale.ROOT);
                    if (!lower.startsWith("https://") && !lower.startsWith("http://")) {
                        err = "host not allowed";
                    } else {
                        String host = android.net.Uri.parse(urlStr).getHost();
                        if (!hostAllowed(host)) {
                            err = "host not allowed";
                        } else {
                            Request.Builder rb = new Request.Builder().url(urlStr);
                            if (headers != null) {
                                Iterator<String> it = headers.keys();
                                while (it.hasNext()) {
                                    String rawKey = it.next();
                                    String key = sanitizeName(rawKey);
                                    if (key == null) continue;
                                    if (SKIP_HEADERS.contains(key.toLowerCase(Locale.ROOT))) continue;
                                    try {
                                        rb.header(key, sanitizeValue(headers.optString(rawKey, "")));
                                    } catch (Exception ignored) {
                                    }
                                }
                            }
                            if ("GET".equals(method) || "HEAD".equals(method)) {
                                rb.method(method, null);
                            } else {
                                RequestBody reqBody = RequestBody.create(null, body.getBytes(StandardCharsets.UTF_8));
                                rb.method(method, reqBody);
                            }
                            Response resp = CLIENT.newCall(rb.build()).execute();
                            try {
                                status = resp.code();
                                Headers hs = resp.headers();
                                for (int i = 0; i < hs.size(); i++) {
                                    String n = hs.name(i);
                                    if (n == null) continue;
                                    if (!respHeaders.has(n)) respHeaders.put(n, hs.value(i));
                                }
                                ResponseBody rb2 = resp.body();
                                byte[] raw = rb2 == null ? new byte[0] : rb2.bytes();
                                text = decodeText(raw);
                            } finally {
                                resp.close();
                            }
                        }
                    }
                } catch (Exception e) {
                    String msg = e.getMessage();
                    err = (msg == null || msg.isEmpty()) ? e.toString() : msg;
                }

                JSONObject payload = new JSONObject();
                try {
                    payload.put("id", reqId);
                    payload.put("status", status);
                    payload.put("headers", respHeaders);
                    payload.put("body", text == null ? "" : text);
                    if (err != null && err.length() > 0) payload.put("error", err);
                } catch (Exception ignored) {
                }
                final String payloadJson = payload.toString();
                final WebView wv = webView;
                if (wv == null) return;
                wv.post(new Runnable() {
                    @Override
                    public void run() {
                        try {
                            String js = "window.__TL_HTTP_DONE__ && window.__TL_HTTP_DONE__("
                                    + JSONObject.quote(payloadJson) + ")";
                            wv.evaluateJavascript(js, null);
                        } catch (Exception ignored) {
                        }
                    }
                });
            }
        });
    }
}
