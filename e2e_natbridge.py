# -*- coding: utf-8 -*-
"""原生网络桥 E2E：把 bridge.js 注入页面，模拟原生 prompt 通道，
验证 httpRequest → __TL_HTTP_DONE__ → nativeFetch → 云 SDK fetch 注入全链路。

用法：python ios/e2e_natbridge.py
不发真实网络请求、不登录账号。
"""
import json
import os
import re
import shutil
import subprocess
import tempfile

ROOT = os.path.dirname(os.path.abspath(__file__))
WWW = os.path.join(ROOT, "www")
BRIDGE = os.path.join(ROOT, "Resources", "bridge.js")

EDGE_CANDIDATES = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"),
]

# 必须先于 bridge.js 注入：app.js 一加载就会读写 localStorage，
# 若此时还是真实 window.prompt，无头浏览器会弹模态框直接挂死。
MOCK_PROMPT = r"""
<script>
window.__TL_TEST_SPEC__=null;
window.prompt=function(tag,payload){
  if(tag!=='__TLSTORE__')return '';
  var q;try{q=JSON.parse(payload);}catch(e){return '';}
  if(q.op==='http'){
    var spec=JSON.parse(q.v);
    window.__TL_TEST_SPEC__=spec;
    setTimeout(function(){
      window.__TL_HTTP_DONE__(JSON.stringify({
        id:spec.id,status:200,
        headers:{'content-type':'application/json','x-custom':'v'},
        body:'{"ok":true}'
      }));
    },10);
    return '1';
  }
  return '__TL_NULL__';
};
</script>
"""

TEST_JS = r"""
(function(){
  document.title='RUNNING';
  var R={pass:0,fail:0,fails:[]};
  window.addEventListener('error',function(e){R.fail++;R.fails.push('页面错误：'+e.message);});
  function ok(c,m){if(c)R.pass++;else{R.fail++;R.fails.push(m);}}
  function done(){document.title='RESULT:'+JSON.stringify(R);}
  var lastSpec=null;
  try{
    ok(typeof window.__TL_NATIVE__==='object','bridge.js 已加载');
    ok(typeof window.__TL_NATIVE__.httpRequest==='function','httpRequest 已暴露');
    ok(typeof window.__TL_HTTP_DONE__==='function','异步回调入口已暴露');
    ok(typeof nativeFetch==='function','nativeFetch 适配器存在');
    ok(nativeFetchAvailable()===true,'检测到原生网络桥可用');

    window.__TL_NATIVE__.httpRequest('https://example.workbuddy.cn/x','POST',{'Content-Type':'application/json'},'{}')
    .then(function(r){
      lastSpec=window.__TL_TEST_SPEC__;
      ok(r.status===200,'原生响应状态回传正确');
      ok(r.body==='{"ok":true}','原生响应体回传正确');
      ok(!!lastSpec&&lastSpec.method==='POST','请求方法传给原生');
      ok(!!lastSpec&&lastSpec.url.indexOf('workbuddy.cn')>=0,'请求 URL 传给原生');
      ok(!!lastSpec&&lastSpec.headers['Content-Type']==='application/json','请求头传给原生');
      return nativeFetch('https://example.workbuddy.cn/y',{method:'GET',headers:{'Accept':'application/json'}});
    })
    .then(function(resp){
      ok(resp.ok===true,'nativeFetch ok 正确');
      ok(resp.status===200,'nativeFetch status 正确');
      ok(typeof resp.text==='function','nativeFetch text 方法存在');
      ok(typeof resp.headers.get==='function','nativeFetch headers.get 存在');
      ok(resp.headers.get('CONTENT-TYPE')==='application/json','响应头大小写不敏感读取');
      return resp.text();
    })
    .then(function(t){
      ok(t==='{"ok":true}','nativeFetch text 返回响应体');
      cloudClient=null;
      var c=getCloud();
      ok(!!c,'getCloud 返回客户端');
      ok(!!c&&!!c.config,'云客户端暴露运行时配置');
      ok(!!c&&!!c.config&&c.config.fetch===nativeFetch,'自定义 fetch 已注入云 SDK');
      ok(!!c&&!!c.config&&c.config.endpoint.indexOf('workbuddy.host')>=0,'endpoint 保持原配置');
      done();
    })
    .catch(function(e){R.fail++;R.fails.push('Promise 异常：'+e.message);done();});
  }catch(e){R.fail++;R.fails.push('脚本异常：'+e.message);done();}
})();
"""


def main():
    edge = next((p for p in EDGE_CANDIDATES if os.path.isfile(p)), None)
    if not edge:
        raise SystemExit("找不到 msedge.exe")
    tmp = tempfile.mkdtemp(prefix="tl_nat_")
    try:
        work = os.path.join(tmp, "www")
        shutil.copytree(WWW, work)
        with open(os.path.join(work, "index.html"), encoding="utf-8") as f:
            html = f.read()
        with open(BRIDGE, encoding="utf-8") as f:
            bridge = f.read()
        needle = '<script src="app.js"></script>'
        if needle not in html:
            raise SystemExit("找不到 app.js 引用")
        html = html.replace(needle, MOCK_PROMPT + "<script>\n" + bridge + "\n</script>\n" + needle, 1)
        html = html.replace("</body>", "<script>\n" + TEST_JS + "\n</script>\n</body>")
        page = os.path.join(work, "index.html")
        with open(page, "w", encoding="utf-8") as f:
            f.write(html)
        url = "file:///" + page.replace("\\", "/")
        cmd = [
            edge, "--headless=new", "--disable-gpu", "--no-sandbox",
            "--allow-file-access-from-files", "--virtual-time-budget=25000",
            "--user-data-dir=" + os.path.join(tmp, "profile"), "--dump-dom", url,
        ]
        out = subprocess.run(cmd, capture_output=True, timeout=150)
        dom = out.stdout.decode("utf-8", "replace")
        m = re.search(r"RESULT:(\{.*?\})</title>", dom, re.S)
        if not m:
            t = re.search(r"<title>(.*?)</title>", dom, re.S)
            print("未拿到测试结果。title =", (t.group(1) if t else "")[:300])
            print("DOM 字节:", len(dom))
            return 2
        data = json.loads(m.group(1))
        print("原生网络桥 E2E：%d 通过，%d 失败" % (data["pass"], data["fail"]))
        for f in data.get("fails", []):
            print("  ✗ " + f)
        return 0 if data["fail"] == 0 else 1
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
