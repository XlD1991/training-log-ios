# -*- coding: utf-8 -*-
"""电脑看板 E2E：无头 Edge 加载 file:// 看板，验证 SDK 就绪与只读渲染。

用法：python ios/e2e_dashboard.py
不会登录真实账号、不会发送验证码、不会写入云端。
"""
import json
import os
import re
import shutil
import subprocess
import tempfile

ROOT = os.path.dirname(os.path.abspath(__file__))
DASH = "C:/Users/z/WorkBuddy/2026-11-19-16-04-37/训练数据看板.html"

EDGE_CANDIDATES = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"),
]

TEST_JS = r"""
(function(){
  var R={pass:0,fail:0,fails:[],errs:[]};
  window.addEventListener('error',function(e){R.errs.push(String(e.message));});
  function ok(c,m){if(c)R.pass++;else{R.fail++;R.fails.push(m);}}
  function q(s){return document.querySelector(s);}
  try{
    ok(!!window.WorkBuddyCloud,'云 SDK 全局对象已加载');
    ok(typeof window.WorkBuddyCloud.createWorkBuddyCloud==='function','工厂方法可用');
    ok(!!q('#login')&&!q('#login').classList.contains('hidden'),'未登录时显示登录表单');
    ok(!!q('#email')&&!!q('#code'),'邮箱与验证码输入框存在');
    ok(!!window.__dashboardTest,'看板测试钩子已暴露');

    var mock={records:[
      {date:'2026-11-13',day:'fri',exName:'塔式推胸',reps:14,rir:1,weight:20,setIndex:1,ts:1794523044626},
      {date:'2026-11-13',day:'fri',exName:'塔式推胸',reps:12,rir:2,weight:20,setIndex:2,ts:1794523044627},
      {date:'2026-11-20',day:'fri',exName:'哑铃弯举',reps:10,rir:1,weight:8,setIndex:1,ts:1795120000000}
    ],cardio:{'2026-11-15|sun-1':{date:'2026-11-15',name:'室内骑行（坐姿稳态）',minutes:'30',hrAvg:'138',ts:1794733790249,done:true}}};
    window.__dashboardTest.render(mock);
    var st=q('#stats').textContent;
    ok(st.indexOf('累计组数')>=0&&st.indexOf('3')>=0,'统计卡显示累计组数 3');
    ok(st.indexOf('训练天数')>=0&&st.indexOf('3')>=0,'统计卡显示训练天数 3');
    ok(st.indexOf('练过的动作')>=0&&st.indexOf('2')>=0,'统计卡显示动作数 2');
    ok(st.indexOf('有氧记录')>=0&&st.indexOf('1')>=0,'统计卡显示有氧 1');
    ok(!!q('#volume svg'),'容量柱状图已绘制');
    ok(!!q('#heat svg'),'热力图已绘制');
    ok(q('#recent').textContent.indexOf('塔式推胸')>=0,'最近训练显示动作名');
    ok(q('#cardio').textContent.indexOf('室内骑行')>=0,'有氧列表显示名称');
    ok(q('#cardio').textContent.indexOf('138')>=0,'有氧列表显示心率');
    ok(!q('#dash').classList.contains('hidden'),'有数据时切到看板视图');
    ok(q('#stats').innerHTML.indexOf('undefined')<0,'渲染无 undefined 脏值');
    ok(q('#stats').innerHTML.indexOf('NaN')<0,'渲染无 NaN 脏值');
    ok(q('#stats').innerHTML.indexOf('[object Object]')<0,'渲染无对象脏值');
    ok(q('#conn')!==null,'连接状态栏存在');
    ok(q('#refreshBtn')!==null,'刷新按钮存在');
  }catch(e){R.fail++;R.fails.push('脚本异常：'+e.message+'\n'+e.stack);}
  R.errs.forEach(function(m){R.fail++;R.fails.push('页面错误：'+m);});
  document.title='RESULT:'+JSON.stringify(R);
})();
"""


def main():
    edge = next((p for p in EDGE_CANDIDATES if os.path.isfile(p)), None)
    if not edge:
        raise SystemExit("找不到 msedge.exe")
    tmp = tempfile.mkdtemp(prefix="tl_dash_")
    try:
        work = os.path.join(tmp, "dash.html")
        with open(DASH, encoding="utf-8") as f:
            html = f.read()
        html = html.replace("</body>", "<script>\n" + TEST_JS + "\n</script>\n</body>")
        with open(work, "w", encoding="utf-8") as f:
            f.write(html)
        url = "file:///" + work.replace("\\", "/")
        cmd = [
            edge, "--headless=new", "--disable-gpu", "--no-sandbox",
            "--allow-file-access-from-files", "--window-size=1280,900",
            "--force-device-scale-factor=1", "--virtual-time-budget=12000",
            "--user-data-dir=" + os.path.join(tmp, "profile"), "--dump-dom", url,
        ]
        out = subprocess.run(cmd, capture_output=True, timeout=120)
        dom = out.stdout.decode("utf-8", "replace")
        m = re.search(r"RESULT:(\{.*?\})</title>", dom, re.S)
        if not m:
            t = re.search(r"<title>(.*?)</title>", dom, re.S)
            print("未拿到测试结果。title =", (t.group(1) if t else "")[:300])
            print("DOM 字节:", len(dom))
            return 2
        data = json.loads(m.group(1))
        print("看板 E2E：%d 通过，%d 失败" % (data["pass"], data["fail"]))
        for f in data.get("fails", []):
            print("  ✗ " + f)
        return 0 if data["fail"] == 0 else 1
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
