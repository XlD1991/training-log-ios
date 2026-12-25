package local.traininglog.android;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 与 iOS 端 TLStorage 同语义的键值存储：整份 Map 写入 filesDir/storage.json。
 * 由网页注入的 bridge.js 通过 window.prompt('__TLSTORE__', json) 同步调用，
 * 因此网页里的 localStorage 读写与 iOS 版逐字节一致（同一个 storage.json 结构）。
 */
final class StorageStore {
    private final Map<String, String> dict = new LinkedHashMap<>();
    private final File file;

    StorageStore(Context ctx) {
        file = new File(ctx.getFilesDir(), "storage.json");
        load();
    }

    private static byte[] readAll(File f) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
        }
        return bos.toByteArray();
    }

    private synchronized void load() {
        dict.clear();
        if (!file.exists()) return;
        try {
            byte[] raw = readAll(file);
            JSONObject o = new JSONObject(new String(raw, StandardCharsets.UTF_8));
            Iterator<String> it = o.keys();
            while (it.hasNext()) {
                String k = it.next();
                if (o.isNull(k)) continue;
                dict.put(k, o.optString(k, ""));
            }
        } catch (Exception e) {
            /* 文件损坏：先把原文件另存一份，再从空表开始，避免直接覆盖掉可抢救的数据 */
            try {
                File bak = new File(file.getParentFile(), "storage.corrupt.json");
                if (file.exists() && !bak.exists()) {
                    byte[] raw = readAll(file);
                    try (FileOutputStream fo = new FileOutputStream(bak)) {
                        fo.write(raw);
                    }
                }
            } catch (Exception ignored) {
            }
            dict.clear();
        }
    }

    private synchronized void persist() {
        try {
            JSONObject o = new JSONObject();
            for (Map.Entry<String, String> e : dict.entrySet()) o.put(e.getKey(), e.getValue());
            byte[] raw = o.toString().getBytes(StandardCharsets.UTF_8);
            File tmp = new File(file.getParentFile(), "storage.json.tmp");
            try (FileOutputStream fo = new FileOutputStream(tmp)) {
                fo.write(raw);
                fo.getFD().sync();
            }
            if (!tmp.renameTo(file)) {
                try (FileOutputStream fo = new FileOutputStream(file)) {
                    fo.write(raw);
                }
                //noinspection ResultOfMethodCallIgnored
                tmp.delete();
            }
        } catch (Exception ignored) {
        }
    }

    /** payload 是 bridge.js 传来的 {"op":..,"k":..,"v":..}；返回字符串直接回给 window.prompt。 */
    synchronized String handle(String payload) {
        try {
            JSONObject q = new JSONObject(payload);
            String op = q.optString("op", "");
            String k = q.optString("k", "");
            if ("get".equals(op)) {
                return dict.containsKey(k) ? dict.get(k) : "__TL_NULL__";
            }
            if ("set".equals(op)) {
                dict.put(k, q.optString("v", ""));
                persist();
                return "";
            }
            if ("remove".equals(op)) {
                dict.remove(k);
                persist();
                return "";
            }
            if ("clear".equals(op)) {
                dict.clear();
                persist();
                return "";
            }
            if ("length".equals(op)) {
                return String.valueOf(dict.size());
            }
            if ("key".equals(op)) {
                int i;
                try {
                    i = Integer.parseInt(k.trim());
                } catch (Exception e) {
                    i = -1;
                }
                List<String> keys = new ArrayList<>(dict.keySet());
                return (i >= 0 && i < keys.size()) ? keys.get(i) : "";
            }
            return "";
        } catch (Exception e) {
            return "";
        }
    }
}
