# -*- coding: utf-8 -*-
"""肩中束加量（计划 v4）迁移 E2E 运行器（真实浏览器 · 包内真实资源）。

把 ios/www 复制到临时目录，在 index.html 末尾注入 e2e_shoulder.js，
用无头 Edge 加载 file:// 页面，从 document.title 读回断言结果。

用法：python ios/e2e_shoulder.py
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.abspath(__file__))
WWW = os.path.join(ROOT, "www")
TEST_JS = os.path.join(ROOT, "e2e_shoulder.js")

EDGE_CANDIDATES = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"),
]


def find_edge():
    for p in EDGE_CANDIDATES:
        if os.path.isfile(p):
            return p
    raise SystemExit("找不到 msedge.exe")


def main():
    edge = find_edge()
    width = 390
    height = 844
    for a in sys.argv[1:]:
        m = re.match(r"^--width=(\d+)$", a)
        if m:
            width = int(m.group(1))
            height = int(round(width * 2.16))
    tmp = tempfile.mkdtemp(prefix="tl_shoulder_")
    try:
        work = os.path.join(tmp, "www")
        shutil.copytree(WWW, work)
        with open(os.path.join(work, "index.html"), encoding="utf-8") as f:
            html = f.read()
        with open(TEST_JS, encoding="utf-8") as f:
            js = f.read()
        html = html.replace("</body>", "<script>\n" + js + "\n</script>\n</body>")
        with open(os.path.join(work, "index.html"), "w", encoding="utf-8") as f:
            f.write(html)

        profile = os.path.join(tmp, "profile")
        url = "file:///" + os.path.join(work, "index.html").replace("\\", "/")
        cmd = [
            edge, "--headless=new", "--disable-gpu", "--no-sandbox",
            "--allow-file-access-from-files",
            "--window-size=%d,%d" % (width, height),
            "--force-device-scale-factor=1",
            "--virtual-time-budget=30000",
            "--user-data-dir=" + profile,
            "--dump-dom", url,
        ]
        out = subprocess.run(cmd, capture_output=True, timeout=240)
        dom = out.stdout.decode("utf-8", "replace")
        m = re.search(r"RESULT:(\{.*?\})</title>", dom, re.S)
        if not m:
            m = re.search(r'data-result="(RESULT:.*?)"', dom, re.S)
        if not m:
            title = re.search(r"<title>(.*?)</title>", dom, re.S)
            print("未拿到测试结果。title =", (title.group(1) if title else "")[:300])
            print("DOM 字节:", len(dom))
            return 2
        raw = m.group(1).replace("&quot;", '"').replace("&amp;", "&")
        data = json.loads(raw)
        print("肩中束加量 E2E（%dpt）：%d 通过，%d 失败" % (width, data["pass"], data["fail"]))
        for f in data.get("fails", []):
            print("  ✗ " + f)
        for e in data.get("errs", []):
            print("  ! 页面错误: " + e)
        return 0 if data["fail"] == 0 and not data.get("errs") else 1
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
