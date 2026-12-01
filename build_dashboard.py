# -*- coding: utf-8 -*-
"""从 iOS IPA 的 index.html 提取内联云 SDK，生成电脑端只读看板 HTML。

用法：python build_dashboard.py
输出：C:/Users/z/WorkBuddy/2026-11-19-16-04-37/训练数据看板.html
"""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "www" / "index.html"
OUT = Path("C:/Users/z/WorkBuddy/2026-11-19-16-04-37/训练数据看板.html")

html = SRC.read_text(encoding="utf-8")
m = re.search(r'<script data-cloud-sdk="1">([\s\S]*?)</script>', html)
if not m:
    raise SystemExit("未找到内联云 SDK 代码块，无法生成看板")
sdk = m.group(1)
if "createWorkBuddyCloud" not in sdk:
    raise SystemExit("提取到的脚本不像云 SDK，已停止")

TPL = r"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>无限进步 · 电脑看板</title>
<style>
:root{--bg:#f4f6fa;--card:#fff;--text:#1f2430;--muted:#6b7482;--line:#e5e9f0;--accent:#3b6fe0;--accent2:#7aa2f7;--ok:#1a9d63;--err:#d64545;--warn:#d97706}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;line-height:1.6}
.hidden{display:none!important}
.top{display:flex;align-items:center;gap:14px;padding:14px 26px;background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:9}
.brand{font-size:18px;font-weight:800;letter-spacing:.5px}
.brand span{font-size:13px;font-weight:500;color:var(--muted);margin-left:8px}
.spacer{flex:1}
.conn{display:flex;align-items:center;gap:7px;font-size:13px;color:var(--muted)}
.conn i{width:9px;height:9px;border-radius:50%;background:#b6bdc9;display:block}
.conn.ok i{background:var(--ok);box-shadow:0 0 0 3px rgba(26,157,99,.15)}
.conn.err i{background:var(--err)}
.conn.busy i{background:var(--warn)}
.updated{font-size:12px;color:var(--muted)}
.btn{border:1px solid var(--line);background:#fff;color:var(--text);border-radius:8px;padding:7px 14px;font-size:13px;cursor:pointer}
.btn:hover{border-color:var(--accent);color:var(--accent)}
.btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}
.btn.primary:hover{opacity:.9;color:#fff}
.btn.ghost{background:transparent}
.wrap{max-width:1180px;margin:0 auto;padding:22px 26px 60px}
.err{margin:14px 26px 0;padding:11px 14px;border-radius:10px;background:#fff4f4;border:1px solid #f4cccc;color:#a33;font-size:13px}
.login{max-width:430px;margin:70px auto;background:#fff;border:1px solid var(--line);border-radius:16px;padding:30px 28px;box-shadow:0 10px 34px rgba(30,45,80,.06)}
.login h1{margin:0 0 8px;font-size:21px}
.login p{color:var(--muted);font-size:13px;margin:0 0 20px}
.field{display:flex;flex-direction:column;gap:6px;margin-bottom:14px}
.field label{font-size:12px;color:var(--muted)}
.field input{border:1px solid var(--line);border-radius:9px;padding:11px 12px;font-size:14px;outline:none}
.field input:focus{border-color:var(--accent);box-shadow:0 0 0 3px rgba(59,111,224,.1)}
.row{display:flex;gap:10px}
.row .btn{flex:1;padding:11px}
.msg{font-size:13px;min-height:20px;color:var(--muted);margin-top:6px}
.msg.ok{color:var(--ok)}.msg.err{color:var(--err)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px}
.stat{background:#fff;border:1px solid var(--line);border-radius:13px;padding:16px 18px}
.stat b{display:block;font-size:26px;line-height:1.2;color:var(--accent)}
.stat span{font-size:12px;color:var(--muted)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px}
@media(max-width:860px){.grid2{grid-template-columns:1fr}}
.card{background:#fff;border:1px solid var(--line);border-radius:13px;padding:18px 20px;min-width:0}
.card h2{margin:0 0 14px;font-size:15px;font-weight:700}
.card h2 small{font-weight:400;color:var(--muted);font-size:11px;margin-left:8px}
svg{display:block;width:100%;height:auto;overflow:visible}
.axis{fill:var(--muted);font-size:10px}
.bar{fill:var(--accent)}
.day{cursor:default}
.day.d1{fill:#c9d9f8}.day.d2{fill:#7aa2f7}.day.d3{fill:#3b6fe0}
.day0{fill:#edf0f5}
.dlist{display:flex;flex-direction:column;gap:11px;max-height:390px;overflow:auto;padding-right:4px}
.dgroup{border:1px solid var(--line);border-radius:10px;padding:10px 12px}
.dhead{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-bottom:6px}
.dhead b{color:var(--text);font-size:13px}
.exline{font-size:13px;padding:2px 0;border-bottom:1px dashed #f0f2f6}
.exline:last-child{border-bottom:0}
.exline .nm{font-weight:600}
.exline .dt{color:var(--muted);font-size:12px}
.citem{border-bottom:1px dashed #f0f2f6;padding:8px 0;font-size:13px}
.citem:last-child{border-bottom:0}
.citem .t{color:var(--muted);font-size:12px}
.empty{color:var(--muted);font-size:13px;padding:14px 0}
.foot{font-size:11px;color:var(--muted);text-align:center;margin-top:20px}
</style>
</head>
<body>
<div class="top">
  <div class="brand">无限进步 <span>电脑看板</span></div>
  <div class="spacer"></div>
  <div id="conn" class="conn"><i></i><span id="connText">未连接</span></div>
  <span class="updated" id="updated"></span>
  <button class="btn" id="refreshBtn">刷新</button>
  <button class="btn ghost hidden" id="logoutBtn">退出</button>
</div>
<div id="err" class="err hidden"></div>

<div class="wrap">
  <div class="login" id="login">
    <h1>连接云端训练数据</h1>
    <p>使用与 iPhone「云同步」相同的邮箱登录。看板只读展示，不会修改任何训练记录。</p>
    <div class="field"><label>邮箱地址</label><input type="email" id="email" autocomplete="email" placeholder="you@example.com"></div>
    <div class="row"><button class="btn" id="sendBtn">发送验证码</button></div>
    <div class="field" style="margin-top:14px"><label>邮箱里的验证码</label><input type="text" id="code" inputmode="numeric" autocomplete="one-time-code" placeholder="6 位验证码"></div>
    <div class="row"><button class="btn primary" id="loginBtn">登录并查看</button></div>
    <div class="msg" id="loginMsg"></div>
  </div>

  <div class="dash hidden" id="dash">
    <div class="stats" id="stats"></div>
    <div class="grid2">
      <section class="card"><h2>近 8 周训练容量<small>重量 × 次数，单位 kg</small></h2><div id="volume"></div></section>
      <section class="card"><h2>训练热力图<small>近 12 周 · 颜色越深练得越多</small></h2><div id="heat"></div></section>
    </div>
    <div class="grid2">
      <section class="card"><h2>最近训练<small>按日期倒序</small></h2><div class="dlist" id="recent"></div></section>
      <section class="card"><h2>有氧记录<small>最近 8 条</small></h2><div class="dlist" id="cardio"></div></section>
    </div>
    <div class="foot">每 15 秒自动检查云端更新 · 只读，不回写 · 数据在 iPhone 上开启云同步后自动上传</div>
  </div>
</div>

<script>/*__CLOUD_SDK__*/</script>
<script>
/* 本机代理：浏览器直连云端时，带自定义认证头的请求会被跨域预检拦下。
   通过 dashboard_server.py 打开时，把云请求改写成同源路径由本机转发。 */
(function(){
  if(location.protocol!=='http:'&&location.protocol!=='https:')return;
  if(location.hostname!=='127.0.0.1'&&location.hostname!=='localhost')return;
  if(location.port&&location.port!=='8765')return;   /* 其它本地静态预览不代发 */
  var CLOUD='https://strength-workout-log.app.workbuddy.host';
  var RELAY='https://www.workbuddy.cn';
  var orig=window.fetch?window.fetch.bind(window):null;
  if(!orig)return;
  window.fetch=function(input,init){
    var u=typeof input==='string'?input:(input&&input.url)?String(input.url):String(input||'');
    if(u.indexOf(CLOUD)===0)u='/api'+u.slice(CLOUD.length);
    else if(u.indexOf(RELAY)===0)u='/relay'+u.slice(RELAY.length);
    return orig(u,init);
  };
})();
</script>
<script>
(function(){
'use strict';
var CFG={
  endpoint:'https://strength-workout-log.app.workbuddy.host',
  oauthRelayBaseUrl:'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey:'wbpk_p8G6wWsZv2ix71l9460dP0_W0gu32Ff4W9kPKXDXxe9478gFUl8gSjA'
};
var cloud=null, lastRev=0, otp=null, busy=false, timer=null;
function el(id){return document.getElementById(id);}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function setConn(t,s){el('conn').className='conn '+t;el('connText').textContent=s;}
function setErr(s){var e=el('err');if(!s){e.classList.add('hidden');return;}e.textContent=s;e.classList.remove('hidden');}
function loginMsg(s,t){var m=el('loginMsg');m.textContent=s;m.className='msg '+(t||'');}
function init(){
  if(cloud)return true;
  if(!window.WorkBuddyCloud||typeof window.WorkBuddyCloud.createWorkBuddyCloud!=='function'){
    setErr('云组件未加载：请重新打开本文件，或确认文件完整。');setConn('err','组件未加载');return false;
  }
  try{cloud=window.WorkBuddyCloud.createWorkBuddyCloud(CFG);return true;}
  catch(e){setErr('云组件初始化失败：'+e.message);setConn('err','初始化失败');return false;}
}
function pad(n){return n<10?'0'+n:''+n;}
function ymd(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
function monday(d){var x=new Date(d.getFullYear(),d.getMonth(),d.getDate());var w=(x.getDay()+6)%7;x.setDate(x.getDate()-w);return x;}
function wdLabel(s){var p=s.split('-');if(p.length!==3)return '';var d=new Date(+p[0],+p[1]-1,+p[2]);return ['周日','周一','周二','周三','周四','周五','周六'][d.getDay()];}

async function tick(){
  if(busy)return;
  if(!init())return;
  busy=true;setConn('busy','同步中');
  try{
    var sess=await cloud.auth.getSession();
    if(!sess||sess.error||!sess.data){showLogin();setConn('','未连接');return;}
    var r=await cloud.database.from('workout_state').select('id,data,rev,updated_at').maybeSingle();
    if(r.error)throw new Error(r.error.message||'云端读取失败');
    var row=r.data;
    if(!row){setErr('云端还没有训练数据。请先在 iPhone 设置 → 备份 → 云同步 登录同一邮箱，等待一次上传后再刷新。');setConn('err','无云端数据');return;}
    setErr('');
    el('login').classList.add('hidden');el('dash').classList.remove('hidden');el('logoutBtn').classList.remove('hidden');
    var revNo=Number(row.rev)||0;
    if(revNo!==lastRev){lastRev=revNo;render(row.data);}
    setConn('ok','实时');
    if(row.updated_at){var dt=new Date(row.updated_at);if(!isNaN(dt))el('updated').textContent='更新于 '+dt.toLocaleString('zh-CN',{hour12:false});}
  }catch(e){
    setConn('err','连接失败');
    setErr('读取失败：'+(e&&e.message?e.message:e)+'。请运行同目录下的 dashboard_server.py，然后访问 http://127.0.0.1:8765/');
  }finally{busy=false;}
}
function showLogin(){el('login').classList.remove('hidden');el('dash').classList.add('hidden');el('logoutBtn').classList.add('hidden');el('updated').textContent='';}

async function sendCode(){
  if(!init())return;
  var email=(el('email').value||'').trim();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){loginMsg('请先填写正确的邮箱地址','err');return;}
  loginMsg('正在发送…');
  try{
    var r=await cloud.auth.sendOtp({email:email});
    if(r.error){loginMsg(r.error.message||'发送失败','err');return;}
    otp={email:email,verificationId:r.data.verificationId,isExistingUser:r.data.isExistingUser};
    loginMsg('验证码已发送到 '+email+'，请填入下方','ok');
  }catch(e){loginMsg('发送失败：'+e.message,'err');}
}
async function verify(){
  if(!init())return;
  if(!otp){loginMsg('请先点「发送验证码」','err');return;}
  var code=(el('code').value||'').trim();
  if(!code){loginMsg('请填写验证码','err');return;}
  loginMsg('正在验证…');
  try{
    var r=await cloud.auth.verifyOtp({email:otp.email,verificationId:otp.verificationId,isExistingUser:otp.isExistingUser,token:code});
    if(r.error){loginMsg(r.error.message||'验证失败','err');return;}
    loginMsg('登录成功，正在读取云端数据…','ok');
    await tick();
  }catch(e){loginMsg('验证失败：'+e.message,'err');}
}
async function logout(){
  try{if(cloud&&cloud.auth&&cloud.auth.signOut)await cloud.auth.signOut();}catch(e){}
  lastRev=0;otp=null;showLogin();setConn('','未连接');setErr('');
  el('email').value='';el('code').value='';
}

function render(d){
  d=d||{};
  var recs=Array.isArray(d.records)?d.records:[];
  var cardio=(d.cardio&&typeof d.cardio==='object')?d.cardio:{};
  var dates={},names={};
  recs.forEach(function(r){if(r&&r.date)dates[r.date]=(dates[r.date]||0)+1;if(r&&(r.exName||r.exKey))names[r.exName||r.exKey]=1;});
  var cList=Object.keys(cardio).map(function(k){return cardio[k];}).filter(function(c){return c&&c.date;});
  cList.forEach(function(c){dates[c.date]=(dates[c.date]||0)+1;});
  var cDone=cList.filter(function(c){return c.done;}).length;
  var stat=[['累计组数',recs.length],['训练天数',Object.keys(dates).length],['练过的动作',Object.keys(names).length],['有氧记录',cDone]];
  el('stats').innerHTML=stat.map(function(s){return '<div class="stat"><b>'+esc(s[1])+'</b><span>'+esc(s[0])+'</span></div>';}).join('');
  drawVolume(recs);
  drawHeat(recs,cardio);
  drawRecent(recs);
  drawCardio(cList);
  el('login').classList.add('hidden');
  el('dash').classList.remove('hidden');
  el('logoutBtn').classList.remove('hidden');
}
function drawVolume(recs){
  var weeks=[],base=monday(new Date()),idx={};
  for(var i=7;i>=0;i--){var m=new Date(base);m.setDate(m.getDate()-i*7);var k=ymd(m);idx[k]=weeks.length;weeks.push({k:k,v:0});}
  recs.forEach(function(r){
    var k=ymd(monday(new Date(r.ts||r.date.replace(/-/g,'/'))));
    if(idx[k]!==undefined&&Number(r.weight)>0)weeks[idx[k]].v+=Number(r.weight)*Number(r.reps||0);
  });
  var max=Math.max.apply(null,weeks.map(function(w){return w.v;}).concat([1]));
  var W=560,H=190,padL=44,padB=30,bw=(W-padL-12)/weeks.length;
  var s='<svg viewBox="0 0 '+W+' '+H+'">';
  for(var g=0;g<=2;g++){var y=18+(H-18-padB)*g/2;s+='<line x1="'+padL+'" y1="'+y+'" x2="'+(W-6)+'" y2="'+y+'" stroke="#eef1f6"/><text class="axis" x="4" y="'+(y+3)+'">'+Math.round(max*(1-g/2))+'</text>';}
  weeks.forEach(function(w,i){
    var h=(H-18-padB)*(w.v/max),x=padL+i*bw+5,y=18+(H-18-padB)-h;
    s+='<rect class="bar" x="'+x+'" y="'+y+'" width="'+(bw-10)+'" height="'+Math.max(h,1)+'" rx="4"><title>'+esc(w.k)+' · '+Math.round(w.v)+' kg</title></rect>';
    s+='<text class="axis" x="'+(x+(bw-10)/2)+'" y="'+(H-8)+'" text-anchor="middle">'+esc(w.k.slice(5))+'</text>';
  });
  el('volume').innerHTML=s+'</svg>';
}
function drawHeat(recs,cardio){
  var cnt={};
  recs.forEach(function(r){if(r&&r.date)cnt[r.date]=(cnt[r.date]||0)+1;});
  Object.keys(cardio||{}).forEach(function(k){var c=cardio[k];if(c&&c.date)cnt[c.date]=(cnt[c.date]||0)+1;});
  var end=monday(new Date()),start=new Date(end);start.setDate(start.getDate()-11*7);
  var cell=13,gap=3,left=32,top=18,cols=12,rows=7;
  var W=left+cols*(cell+gap)+8,H=top+rows*(cell+gap)+26;
  var s='<svg viewBox="0 0 '+W+' '+H+'">';
  ['一','三','五'].forEach(function(t,i){s+='<text class="axis" x="0" y="'+(top+(i*2+1)*(cell+gap)+10)+'">'+t+'</text>';});
  for(var c=0;c<cols;c++){
    var wk=new Date(start);wk.setDate(wk.getDate()+c*7);
    for(var r=0;r<rows;r++){
      var d=new Date(wk);d.setDate(d.getDate()+r);
      var k=ymd(d),n=cnt[k]||0,lv=d>new Date()?-1:(n===0?0:(n<=3?1:(n<=6?2:3)));
      var cls=lv===-1?'':(lv===0?'day0':'day d'+lv);
      s+='<rect class="'+cls+'" x="'+(left+c*(cell+gap))+'" y="'+(top+r*(cell+gap))+'" width="'+cell+'" height="'+cell+'" rx="3"><title>'+esc(k)+' · '+(n||'休息')+'</title></rect>';
    }
    if(c%2===0)s+='<text class="axis" x="'+(left+c*(cell+gap))+'" y="'+(H-6)+'">'+esc(ymd(wk).slice(5))+'</text>';
  }
  el('heat').innerHTML=s+'</svg>';
}
function drawRecent(recs){
  if(!recs.length){el('recent').innerHTML='<div class="empty">云端暂无力量记录</div>';return;}
  var byDate={};
  recs.forEach(function(r){if(!r||!r.date)return;(byDate[r.date]=byDate[r.date]||[]).push(r);});
  var ds=Object.keys(byDate).sort().reverse().slice(0,6);
  el('recent').innerHTML=ds.map(function(d){
    var rows=byDate[d],agg={};
    rows.forEach(function(r){var k=r.exName||r.exKey||'未命名';var a=agg[k]||(agg[k]={n:0,w:[],p:[]});a.n++;if(Number(r.weight)>0)a.w.push(Number(r.weight));if(r.reps)a.p.push(r.reps);});
    var lines=Object.keys(agg).map(function(k){
      var a=agg[k],w=a.w.length?(Math.min.apply(null,a.w)===Math.max.apply(null,a.w)?Math.min.apply(null,a.w)+'kg':Math.min.apply(null,a.w)+'–'+Math.max.apply(null,a.w)+'kg'):'自重';
      return '<div class="exline"><span class="nm">'+esc(k)+'</span> <span class="dt">'+a.n+' 组 · '+esc(w)+(a.p.length?' × '+esc(a.p.join('/')):'')+'</span></div>';
    }).join('');
    return '<div class="dgroup"><div class="dhead"><b>'+esc(d)+' '+esc(wdLabel(d))+'</b><span>'+rows.length+' 组</span></div>'+lines+'</div>';
  }).join('');
}
function drawCardio(list){
  if(!list.length){el('cardio').innerHTML='<div class="empty">云端暂无有氧记录</div>';return;}
  list.sort(function(a,b){return (Number(b.ts)||0)-(Number(a.ts)||0);});
  el('cardio').innerHTML=list.slice(0,8).map(function(c){
    var bits=[];
    if(c.minutes)bits.push(c.minutes+' 分钟');
    if(c.hrAvg)bits.push('均心率 '+esc(c.hrAvg));
    if(c.name&&c.metricLabel&&c.metricLabel!=='—')bits.push(c.metricLabel+' '+esc(c.name));
    return '<div class="citem"><b>'+esc(c.date)+' '+esc(wdLabel(c.date))+'</b> · '+esc(c.name||'有氧')+'<div class="t">'+bits.join(' · ')+(c.note?'<br>'+esc(c.note):'')+'</div></div>';
  }).join('');
}

el('sendBtn').addEventListener('click',sendCode);
el('loginBtn').addEventListener('click',verify);
el('refreshBtn').addEventListener('click',tick);
el('logoutBtn').addEventListener('click',logout);
el('code').addEventListener('keydown',function(e){if(e.key==='Enter')verify();});
el('email').addEventListener('keydown',function(e){if(e.key==='Enter')sendCode();});
tick();
timer=setInterval(tick,15000);
window.__dashboardTest={render:render,tick:tick,state:function(){return {rev:lastRev,cloud:!!cloud};}};
})();
</script>
</body>
</html>
"""

out = TPL.replace("/*__CLOUD_SDK__*/", sdk)
OUT.write_text(out, encoding="utf-8")
print("生成成功：%s（%d 字节）" % (OUT, OUT.stat().st_size))
