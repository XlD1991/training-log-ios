# -*- coding: utf-8 -*-
"""诊断：浏览器（file:// / Origin: null）下云接口是否被 CORS 预检拦住。

用法：python ios/net_probe.py
只发一个无效邮箱的探测请求，不会真的发送验证码邮件。
"""
import json
import os
import re
import shutil
import subprocess
import tempfile

EDGE_CANDIDATES = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"),
]
BASE = "https://strength-workout-log.app.workbuddy.host/.cloud/auth/v1/verification"
KEY = "wbpk_p8G6wWsZv2ix71l9460dP0_W0gu32Ff4W9kPKXDXxe9478gFUl8gSjA"

TEST_JS = """
(async function(){
  var R={};
  async function probe(name,opt){
    try{
      var r=await fetch('%s',opt);
      var t=await r.text();
      R[name]={status:r.status,body:t.slice(0,200)};
    }catch(e){R[name]={error:String(e)};}
  }
  await probe('simpleGet',{method:'GET'});
  await probe('textPlain',{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({email:'probe@example.invalid',usage:'email'})});
  await probe('formUrl',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'email=probe%%40example.invalid&usage=email'});
  await probe('jsonOnly',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'probe@example.invalid',usage:'email'})});
  await probe('withKey',{method:'POST',headers:{'Content-Type':'application/json','x-wb-webapp-access-key':'%s'},body:JSON.stringify({email:'probe@example.invalid',usage:'email'})});
  await probe('getWithKey',{method:'GET',headers:{'x-wb-webapp-access-key':'%s'}});
  document.title='NET:'+JSON.stringify(R);
})();
""" % (BASE, KEY, KEY)


def main():
    edge = next((p for p in EDGE_CANDIDATES if os.path.isfile(p)), None)
    if not edge:
        raise SystemExit("找不到 msedge.exe")
    tmp = tempfile.mkdtemp(prefix="tl_net_")
    try:
        page = os.path.join(tmp, "probe.html")
        with open(page, "w", encoding="utf-8") as f:
            f.write("<!doctype html><meta charset='utf-8'><title>probe</title><script>\n" + TEST_JS + "\n</script>")
        url = "file:///" + page.replace("\\", "/")
        cmd = [
            edge, "--headless=new", "--disable-gpu", "--no-sandbox",
            "--allow-file-access-from-files", "--virtual-time-budget=90000",
            "--user-data-dir=" + os.path.join(tmp, "profile"), "--dump-dom", url,
        ]
        out = subprocess.run(cmd, capture_output=True, timeout=180)
        dom = out.stdout.decode("utf-8", "replace")
        m = re.search(r"NET:(\{.*?\})</title>", dom, re.S)
        if not m:
            t = re.search(r"<title>(.*?)</title>", dom, re.S)
            print("未拿到结果。title =", (t.group(1) if t else "")[:300])
            return 2
        data = json.loads(m.group(1))
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
