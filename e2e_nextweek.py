# -*- coding: utf-8 -*-
"""下周安排预览 E2E 运行器（真实浏览器 · 包内真实资源）。

把 ios/www 复制到临时目录，按 390px 宽模拟手机（Edge 无头窗口最小约 496px，
不注入宽度就会用 496 排版再裁切，量出来的布局结论是假的），
在 index.html 末尾注入 e2e_nextweek.js，用无头 Edge 加载 file:// 页面，
从 document.title 读回断言结果。

用法：python ios/e2e_nextweek.py
"""
import json
import os
import re
import shutil
import subprocess
import tempfile

ROOT = os.path.dirname(os.path.abspath(__file__))
WWW = os.path.join(ROOT, "www")
TEST_JS = os.path.join(ROOT, "e2e_nextweek.js")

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
    tmp = tempfile.mkdtemp(prefix="tl_nw_")
    try:
        work = os.path.join(tmp, "www")
        shutil.copytree(WWW, work)
        with open(os.path.join(work, "index.html"), encoding="utf-8") as f:
            html = f.read()
        with open(TEST_JS, encoding="utf-8") as f:
            js = f.read()
        sim = ("<style>html,body{width:390px!important;overflow-x:hidden}"
               ".modal{left:0!important;right:auto!important;width:390px!important}</style>")
        html = html.replace("</body>", sim + "<script>\n" + js + "\n</script>\n</body>")
        with open(os.path.join(work, "index.html"), "w", encoding="utf-8") as f:
            f.write(html)

        profile = os.path.join(tmp, "profile")
        url = "file:///" + os.path.join(work, "index.html").replace("\\", "/")
        cmd = [
            edge, "--headless=new", "--disable-gpu", "--no-sandbox",
            "--allow-file-access-from-files",
            "--window-size=496,900",
            "--force-device-scale-factor=1",
            "--virtual-time-budget=30000",
            "--user-data-dir=" + profile,
            "--dump-dom", url,
        ]
        out = subprocess.run(cmd, capture_output=True, timeout=240)
        dom = out.stdout.decode("utf-8", "replace")
        m = re.search(r"RESULT:(\{.*?\})</title>", dom, re.S)
        if not m:
            print("未拿到结果。DOM 片段：")
            print(dom[:1500])
            raise SystemExit(1)
        r = json.loads(m.group(1))
        print("下周安排预览 E2E：%d 通过，%d 失败" % (r["pass"], r["fail"]))
        for f in r["fails"]:
            print("  ✗", f)
        raise SystemExit(0 if r["fail"] == 0 else 1)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
