/* 佳明晨间恢复同步 E2E（v58）：真实加载 app.js，拦截 window.fetch 模拟 Garmin Personal API。
   覆盖：解析器 → 首次连接(弹层/校验) → 1 次换令牌 + 3 个数据请求(路径/方法/头/日期) →
        写入 state.recovery[today] 5 项、不伪造另 2 项 → 区域回退 → 无效 Key →
        部分数据 + 保留手填 → 网络失败 → 每天自动一次 → 断开 → 320 窄屏不溢出。
   由 ios/e2e_garmin.py 注入 index.html 末尾运行，结果写进 document.title。 */
(async function () {
  var PASS = 0, FAIL = 0, FAILS = [], ERRS = [];
  window.addEventListener('error', function (e) {
    ERRS.push('onerror: ' + e.message + ' @' + String(e.filename || '').split('/').pop() + ':' + e.lineno);
  });
  window.addEventListener('unhandledrejection', function (e) {
    ERRS.push('rejection: ' + ((e.reason && e.reason.message) || e.reason));
  });

  function ok(c, m) { if (c) PASS++; else { FAIL++; FAILS.push(m); } }
  function eq(a, b, m) { ok(a === b, m + '（实际 ' + JSON.stringify(a) + ' / 期望 ' + JSON.stringify(b) + '）'); }
  function q(s, r) { return (r || document).querySelector(s); }
  function txt() {
    return ['#app', '#modal', '#confirm', '#toast', '#timer'].map(function (s) {
      var el = q(s); return el && !el.classList.contains('hidden') ? el.textContent : '';
    }).join(' ');
  }
  function cs(s, m) {
    var el = q(s);
    if (!el) { ok(false, '找不到元素：' + s + (m ? ' [' + m + ']' : '')); return false; }
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    return true;
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function waitIdle() {
    for (var i = 0; i < 3000; i++) {
      if (!garminSyncState.busy) break;
      await wait(10);
    }
    await wait(15);
  }

  var KEY = 'garmin-personal-key-1234567890';
  var TOKEN = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJl';
  var TD = todayStr(new Date());
  var WK = WEEKDAY_KEYS[new Date(TD + 'T00:00:00').getDay()];

  /* fetch 桩：记录 URL / 方法 / 头，handler 返回 {status, body} 或 rejected Promise */
  var FAKE = { calls: [], handler: null };
  window.fetch = function (url, init) {
    init = init || {};
    FAKE.calls.push({ url: String(url), method: String(init.method || 'GET').toUpperCase(), headers: init.headers || {} });
    var res = FAKE.handler(String(url), init);
    if (res && typeof res.then === 'function') return res;
    return Promise.resolve({
      status: res.status,
      text: function () { return Promise.resolve(res.body === undefined ? '' : String(res.body)); },
    });
  };
  function resp(status, obj) {
    return { status: status, body: obj === undefined ? '' : JSON.stringify(obj) };
  }
  function goodHandler(over) {
    over = over || {};
    return function (url, init) {
      if (url.indexOf('/personalapitoken-service/personal-api/personal-api-key/token') >= 0) {
        if (over.token) return over.token(url, init);
        return { status: 200, body: TOKEN };
      }
      if (url.indexOf('/usersummary-service/usersummary/daily') >= 0) {
        if (over.summary) return over.summary(url, init);
        return resp(200, { restingHeartRate: 51, bodyBatteryAtWakeTime: 68, bodyBatteryMostRecentValue: 55 });
      }
      if (url.indexOf('/hrv-service/hrv/') >= 0) {
        if (over.hrv) return over.hrv(url, init);
        return resp(200, { hrvSummary: { lastNightAvg: 62, status: 'BALANCED' } });
      }
      if (url.indexOf('/sleep-service/sleep/dailySleep') >= 0) {
        if (over.sleep) return over.sleep(url, init);
        return resp(200, { calendarDate: TD, sleepScores: { overall: { value: 81, qualifierKey: 'GOOD' } } });
      }
      return { status: 404, body: '' };
    };
  }
  function baseline() {
    localStorage.removeItem('tl_garmin_sync_v1');
    /* 默认把 histDone 置 true，让 G2–G10 只验证当天同步；历史回补由 G11/G12 单独覆盖 */
    garminCfgSave({ key: '', region: 'cn', lastSync: 0, lastTryDate: '', lastResult: '', histDone: true, histAt: 0 });
    state.recovery = {};
    garminSyncState.busy = false;
    ui.today = TD; ui.day = WK; ui.tab = 'today'; ui.offDay = false; ui.reviewDate = ''; ui.recOpen = true;
    ui.moreOpen = false;
    render();
  }
  function setCfg(o) {
    var c = garminCfgLoad();
    Object.keys(o).forEach(function (k) { c[k] = o[k]; });
    garminCfgSave(c);
  }

  var TESTS = [];
  function sec(name, fn) { TESTS.push([name, fn]); }

  /* ============ G1 解析器契约 ============ */
  sec('G1 解析器', function () {
    eq(garminParseHrv({ hrvSummary: { lastNightAvg: 62, status: 'BALANCED' } }).hrv, 62, 'HRV 取 hrvSummary.lastNightAvg');
    eq(garminParseHrv({ hrvSummary: { lastNightAvg: 62, status: 'BALANCED' } }).hrvStatus, 'balanced', 'BALANCED → balanced');
    eq(garminParseHrv({ hrvSummary: { lastNightAvg: 48, status: 'UNBALANCED' } }).hrvStatus, 'unbalanced', 'UNBALANCED → unbalanced');
    eq(garminParseHrv({ hrvSummary: { lastNightAvg: 31, status: 'LOW' } }).hrvStatus, 'low', 'LOW → low');
    eq(garminParseHrv({ hrvSummary: { lastNightAvg: 40, status: 'NONE' } }).hrvStatus, undefined, 'NONE 不写状态');
    eq(garminParseHrv(null).hrv, undefined, '空响应不写 HRV');
    var s1 = garminParseSummary({ restingHeartRate: 51, bodyBatteryAtWakeTime: 68, bodyBatteryMostRecentValue: 55 });
    eq(s1.rhr, 51, '静息心率取 restingHeartRate');
    eq(s1.battery, 68, '身体电量优先 bodyBatteryAtWakeTime');
    eq(garminParseSummary({ bodyBatteryAtWakeTime: null, bodyBatteryMostRecentValue: 42 }).battery, 42, '醒来值缺省回退 mostRecent');
    eq(garminParseSummary({ restingHeartRate: null, bodyBatteryAtWakeTime: null }).rhr, undefined, 'null 不写');
    eq(garminParseSummary({ restingHeartRate: 0, bodyBatteryAtWakeTime: 130 }).battery, undefined, '越界值不接受');
    eq(garminParseSleep({ sleepScores: { overall: { value: 81 } } }).sleep, 81, '睡眠得分取 sleepScores.overall.value');
    eq(garminParseSleep({ dailySleepDTO: { sleepScore: 74 } }).sleep, 74, '兼容 dailySleepDTO.sleepScore');
    eq(garminParseSleep({ calendarDate: TD }).sleep, undefined, '没有睡眠得分不瞎填');
    eq(garminParseSleep(null).sleep, undefined, '空睡眠不瞎填');
  });

  /* ============ G2 首次连接：空 Key 校验 → 保存并同步 → 5 项落库 ============ */
  sec('G2 首次连接并同步', async function () {
    baseline();
    FAKE.calls = [];
    FAKE.handler = goodHandler();
    ok(!!q('#garminRow'), '恢复卡片里有佳明同步条');
    ok(q('[data-act="garmin-sync"]').textContent.indexOf('连接佳明') >= 0, '未连接时按钮写「连接佳明」');
    cs('[data-act="garmin-sync"]', '无 Key 点同步');
    ok(!!q('#garminKeyInput'), '无 Key 时弹出配置弹层');
    var before = FAKE.calls.length;
    cs('[data-act="garmin-save"]', '空 Key 保存');
    ok(!!q('#garminKeyInput'), '空 Key 不关闭弹层');
    eq(FAKE.calls.length, before, '空 Key 不发任何请求');
    ok(txt().indexOf('请填写个人 API Key') >= 0, '提示请填写 Key');
    q('#garminKeyInput').value = KEY;
    q('#garminRegionSel').value = 'cn';
    cs('[data-act="garmin-save"]', '保存并同步');
    ok(!q('#garminKeyInput'), '保存后弹层关闭');
    await waitIdle();
    var r = (state.recovery || {})[TD] || {};
    eq(r.hrv, 62, 'HRV 写入 62');
    eq(r.hrvStatus, 'balanced', 'HRV 状态写入 balanced');
    eq(r.sleep, 81, '睡眠得分写入 81');
    eq(r.battery, 68, '身体电量写入 68');
    eq(r.rhr, 51, '静息心率写入 51');
    ok(r.recTime === undefined, '恢复时间不由同步伪造');
    ok(r.readiness === undefined, '训练准备程度不由同步伪造');
    eq(FAKE.calls.length, 4, '一次同步 = 1 次换令牌 + 3 个数据请求');
    var tok = FAKE.calls[0] || {};
    eq(tok.method, 'POST', '换令牌用 POST');
    eq((tok.headers || {}).Authorization, 'ApiKey ' + KEY, '换令牌带 ApiKey 头');
    ok(tok.url.indexOf('https://personal.connectapi.garmin.cn/personalapitoken-service/') === 0, '默认走中国区令牌地址');
    eq(FAKE.calls.slice(1).length, 3, '3 个数据请求');
    ok(FAKE.calls.slice(1).every(function (c) { return (c.headers || {}).Authorization === 'Bearer ' + TOKEN; }), '数据请求带 Bearer 令牌');
    ok(FAKE.calls.slice(1).every(function (c) { return c.method === 'GET'; }), '数据请求都是 GET');
    ok(FAKE.calls.some(function (c) { return c.url.indexOf('usersummary-service/usersummary/daily?calendarDate=' + TD) >= 0; }), '日摘要按当天日期请求');
    ok(FAKE.calls.some(function (c) { return c.url.indexOf('/hrv-service/hrv/' + TD) >= 0; }), 'HRV 按当天日期请求');
    ok(FAKE.calls.some(function (c) { return c.url.indexOf('/sleep-service/sleep/dailySleep?date=' + TD) >= 0; }), '睡眠按当天日期请求');
    var cfg = garminCfgLoad();
    eq(cfg.key, KEY, 'Key 存本机配置');
    eq(cfg.region, 'cn', '区域记为中国区');
    ok(cfg.lastSync > 0, '记录 lastSync');
    eq(cfg.lastTryDate, TD, '记录 lastTryDate 为今天');
    ok(JSON.stringify(state).indexOf(KEY) < 0, 'Key 不出现在 state（不进备份/云同步）');
    ok((localStorage.getItem('workout_log_v1') || '').indexOf(KEY) < 0, 'Key 不写入训练数据存储');
    eq(q('#app input[data-rf="hrv"]') && q('#app input[data-rf="hrv"]').value, '62', '界面 HRV 输入框显示 62');
    eq(q('#app select[data-rf="hrvStatus"]') && q('#app select[data-rf="hrvStatus"]').value, 'balanced', '界面 HRV 状态选中 balanced');
    eq(q('#app input[data-rf="sleep"]') && q('#app input[data-rf="sleep"]').value, '81', '界面睡眠得分显示 81');
    eq(q('#app input[data-rf="battery"]') && q('#app input[data-rf="battery"]').value, '68', '界面身体电量显示 68');
    eq(q('#app input[data-rf="rhr"]') && q('#app input[data-rf="rhr"]').value, '51', '界面静息心率显示 51');
    ok(q('#garminMsg') && q('#garminMsg').textContent.indexOf('上次同步') >= 0, '状态行显示上次同步时间');
    ok(q('[data-act="garmin-sync"]').textContent.indexOf('佳明同步') >= 0, '已连接后按钮写「佳明同步」');
    ok(txt().indexOf('佳明已同步 5 项') >= 0, '提示已同步 5 项');
  });

  /* ============ G3 区域回退：国际区 401 → 中国区成功 ============ */
  sec('G3 区域自动回退', async function () {
    baseline();
    setCfg({ key: KEY, region: 'global', lastTryDate: '' });
    FAKE.calls = [];
    FAKE.handler = goodHandler({
      token: function (url) {
        if (url.indexOf('personal.connectapi.garmin.com') >= 0) return { status: 401, body: '' };
        return { status: 200, body: TOKEN };
      },
    });
    cs('[data-act="garmin-sync"]', '国际区点同步');
    await waitIdle();
    ok(FAKE.calls[0].url.indexOf('personal.connectapi.garmin.com') >= 0, '先按所选国际区换令牌');
    ok(FAKE.calls.some(function (c) { return c.url.indexOf('personal.connectapi.garmin.cn/personalapitoken-service/') >= 0; }), '被拒后尝试中国区');
    eq(garminCfgLoad().region, 'cn', '成功后记住中国区');
    eq(((state.recovery || {})[TD] || {}).hrv, 62, '回退后仍写入 HRV');
  });

  /* ============ G4 无效 Key：两个区域都 401 ============ */
  sec('G4 无效 Key', async function () {
    baseline();
    setCfg({ key: KEY, region: 'cn', lastTryDate: '' });
    FAKE.calls = [];
    FAKE.handler = function () { return { status: 401, body: '' }; };
    cs('[data-act="garmin-sync"]', '无效 Key 点同步');
    await waitIdle();
    ok(!garminSyncState.busy, '失败后不卡在同步中');
    ok(!(state.recovery || {})[TD], '无效 Key 不写恢复数据');
    ok(txt().indexOf('Key 无效或已过期') >= 0, '提示 Key 无效或已过期');
    ok(q('#garminMsg') && q('#garminMsg').textContent.indexOf('Key 无效') >= 0, '卡片状态行显示 Key 无效');
    eq(garminCfgLoad().key, KEY, '失效的 Key 仍保留（用户可去改）');
    eq(FAKE.calls.filter(function (c) { return c.method === 'GET'; }).length, 0, '换不到令牌时不发数据请求');
  });

  /* ============ G5 部分数据 + 保留手填 + 204 ============ */
  sec('G5 部分数据', async function () {
    baseline();
    state.recovery[TD] = { recTime: 14, readiness: 62, battery: 30 };
    save(); render();
    setCfg({ key: KEY, region: 'cn', lastTryDate: '' });
    FAKE.calls = [];
    FAKE.handler = goodHandler({
      summary: function () { return resp(200, { restingHeartRate: null, bodyBatteryAtWakeTime: 70, bodyBatteryMostRecentValue: 50 }); },
      hrv: function () { return { status: 204, body: '' }; },
      sleep: function () { return resp(200, { calendarDate: TD, sleepTimeSeconds: 27000 }); },
    });
    cs('[data-act="garmin-sync"]', '部分数据点同步');
    await waitIdle();
    var r = (state.recovery || {})[TD] || {};
    eq(r.battery, 70, '用醒来时身体电量 70');
    eq(r.rhr, undefined, '空静息心率不写');
    eq(r.hrv, undefined, 'HRV 204 不写');
    eq(r.hrvStatus, undefined, 'HRV 状态不写');
    eq(r.sleep, undefined, '没有睡眠得分不写');
    eq(r.recTime, 14, '已手填的恢复时间保留');
    eq(r.readiness, 62, '已手填的训练准备程度保留');
    ok(txt().indexOf('佳明已同步 1 项') >= 0, '提示只同步 1 项');
    ok(txt().indexOf('身体电量') >= 0, '提示里点名身体电量');
    eq(q('#app input[data-rf="battery"]') && q('#app input[data-rf="battery"]').value, '70', '界面身体电量更新为 70');
    eq(q('#app input[data-rf="readiness"]') && q('#app input[data-rf="readiness"]').value, '62', '手填的训练准备程度仍在界面');
  });

  /* ============ G6 网络失败 ============ */
  sec('G6 网络失败', async function () {
    baseline();
    setCfg({ key: KEY, region: 'cn', lastTryDate: '' });
    FAKE.calls = [];
    FAKE.handler = function () { return Promise.reject(new TypeError('Failed to fetch')); };
    cs('[data-act="garmin-sync"]', '断网点同步');
    await waitIdle();
    ok(!garminSyncState.busy, '断网后不卡在同步中');
    ok(!(state.recovery || {})[TD], '断网不写恢复数据');
    ok(txt().indexOf('同步失败') >= 0, '提示同步失败');
    ok(txt().indexOf('网络不可用') >= 0, '区分网络失败（不误报 Key 无效）');
    ok(txt().indexOf('Key 无效') < 0, '网络失败不提示 Key 无效');
  });

  /* ============ G7 每天自动一次 ============ */
  sec('G7 每天自动一次', async function () {
    baseline();
    setCfg({ key: KEY, region: 'cn', lastTryDate: '' });
    FAKE.calls = [];
    FAKE.handler = goodHandler();
    garminAutoSync();
    await waitIdle();
    eq(FAKE.calls.length, 4, '自动同步发起 1 次（共 4 个请求）');
    eq(((state.recovery || {})[TD] || {}).hrv, 62, '自动同步写入 HRV');
    eq(garminCfgLoad().lastTryDate, TD, '自动同步后记录今天已尝试');
    var c1 = FAKE.calls.length;
    garminAutoSync();
    await waitIdle();
    eq(FAKE.calls.length, c1, '同一天再次自动同步不重复请求');
    setCfg({ lastTryDate: '2000-01-01' });
    garminAutoSync();
    await waitIdle();
    ok(FAKE.calls.length > c1, '换了一天会重新自动同步');
    ok(!garminSyncState.busy, '自动同步完成后不忙');
  });

  /* ============ G8 断开连接 ============ */
  sec('G8 断开佳明', async function () {
    baseline();
    setCfg({ key: KEY, region: 'cn', lastTryDate: '' });
    FAKE.calls = [];
    FAKE.handler = goodHandler();
    cs('[data-act="garmin-sync"]', '先同步一次');
    await waitIdle();
    eq(((state.recovery || {})[TD] || {}).hrv, 62, '同步写入 HRV');
    cs('[data-act="garmin-config"]', '打开 Key 弹层');
    ok(!!q('#garminKeyInput'), '设置弹层显示 Key 输入框');
    ok(q('#garminKeyInput').value === KEY, '弹层回填已存 Key');
    ok(!!q('[data-act="garmin-forget"]'), '已连接时有断开按钮');
    cs('[data-act="garmin-forget"]', '断开');
    eq(garminCfgLoad().key, '', '断开后 Key 清空');
    ok(!q('#modal') || q('#modal').classList.contains('hidden'), '断开后弹层关闭');
    ok(q('[data-act="garmin-sync"]').textContent.indexOf('连接佳明') >= 0, '断开后按钮回到「连接佳明」');
    ok(q('#garminMsg') && q('#garminMsg').textContent.indexOf('未连接') >= 0, '状态行显示未连接');
    eq(((state.recovery || {})[TD] || {}).hrv, 62, '断开不清已同步的恢复数据');
  });

  /* ============ G9 320 窄屏不溢出 ============ */
  sec('G9 320 窄屏布局', function () {
    baseline();
    setCfg({ key: KEY, region: 'cn' });
    render();
    var st = document.createElement('style');
    st.id = 'tl-shrink';
    st.textContent = 'html,body{width:320px!important;max-width:320px!important} #app{max-width:320px!important} .modal-panel{width:320px!important;right:auto!important}';
    document.head.appendChild(st);
    try {
      render();
      var row = q('#garminRow');
      ok(!!row, '320 宽同步条存在');
      if (row) ok(row.scrollWidth <= 321, '320 宽同步条不横向溢出：' + row.scrollWidth);
      ok(document.body.scrollWidth <= 321, '320 宽整页无横向溢出：' + document.body.scrollWidth);
      cs('[data-act="garmin-config"]', '320 宽打开配置弹层');
      ok(document.body.scrollWidth <= 321, '320 宽配置弹层无横向溢出：' + document.body.scrollWidth);
      ok(!!q('#garminKeyInput'), '320 宽弹层字段可见');
      cs('[data-act="close-modal"]', '关弹层');
    } finally {
      st.remove();
      render();
    }
  });

  /* ============ G10 App 内原生桥路径（NSURLSession 绕开网页 CORS） ============ */
  sec('G10 App 内原生桥同步', async function () {
    baseline();
    setCfg({ key: KEY, region: 'cn', lastTryDate: '', lastResult: '', lastSync: 0 });
    FAKE.calls = [];
    FAKE.handler = goodHandler();
    var bridgeCalls = [];
    window.__TL_NATIVE__ = {
      httpRequest: function (url, method, headers, body) {
        bridgeCalls.push({ url: String(url), method: String(method), headers: headers || {} });
        var res = goodHandler()(String(url), { method: method, headers: headers });
        return Promise.resolve({ status: res.status, body: res.body });
      }
    };
    try {
      ok(nativeFetchAvailable() === true, '原生桥被识别');
      garminRunSync(true);
      await waitIdle();
      eq(FAKE.calls.length, 0, '有原生桥时不走 fetch（不受网页跨域限制）');
      eq(bridgeCalls.length, 4, '原生桥发 1 次换令牌 + 3 个数据请求');
      ok(bridgeCalls[0].method === 'POST' && (bridgeCalls[0].headers || {}).Authorization === 'ApiKey ' + KEY, '原生桥令牌请求带 ApiKey 头');
      ok(bridgeCalls.slice(1).every(function (c) { return c.method === 'GET' && c.headers.Authorization === 'Bearer ' + TOKEN; }), '原生桥数据请求带 Bearer');
      ok(bridgeCalls[0].url.indexOf('personal.connectapi.garmin.cn') >= 0, '原生桥默认走中国区域名');
      var r = (state.recovery || {})[TD] || {};
      eq(r.hrv, 62, '原生桥同步写入 HRV');
      eq(r.hrvStatus, 'balanced', '原生桥同步写入 HRV 状态');
      eq(r.sleep, 81, '原生桥同步写入睡眠得分');
      eq(r.battery, 68, '原生桥同步写入身体电量');
      eq(r.rhr, 51, '原生桥同步写入静息心率');
      /* 原生桥拒绝（如域名未放行）时给 App 内文案，不再提「网页版」 */
      bridgeCalls = [];
      setCfg({ lastTryDate: '', lastResult: '' });
      window.__TL_NATIVE__.httpRequest = function () { return Promise.reject(new Error('host not allowed')); };
      garminRunSync(true);
      await waitIdle();
      ok(txt().indexOf('检查手机网络') >= 0, 'App 内网络失败给手机网络文案');
      ok(txt().indexOf('网页版受跨域') < 0, 'App 内网络失败不提网页版跨域');
    } finally {
      try { delete window.__TL_NATIVE__; } catch (e) { window.__TL_NATIVE__ = undefined; }
      garminSyncState.busy = false;
    }
  });

  /* ============ G11 首次连接补齐近 30 天历史（只补空白，不覆盖手填） ============ */
  sec('G11 历史回补', async function () {
    baseline();
    localStorage.removeItem('tl_garmin_sync_v1');
    garminCfgSave({ key: KEY, region: 'cn', lastSync: 0, lastTryDate: '', lastResult: '', histDone: false, histAt: 0 });
    state.recovery = {};
    var d1 = garminDateMinus(TD, 1), d3 = garminDateMinus(TD, 3), d30 = garminDateMinus(TD, 30);
    state.recovery[d1] = { battery: 33, recTime: 12 };
    save();
    FAKE.calls = [];
    FAKE.handler = goodHandler({
      summary: function () { return resp(200, { restingHeartRate: 50, bodyBatteryAtWakeTime: 60, bodyBatteryMostRecentValue: 40 }); },
      hrv: function () { return resp(200, { hrvSummary: { lastNightAvg: 55, status: 'BALANCED' } }); },
      sleep: function (url) {
        var m = /date=([\d-]+)/.exec(url); var d = m ? m[1] : TD;
        return resp(200, { calendarDate: d, sleepScores: { overall: { value: 72 } } });
      },
    });
    cs('[data-act="garmin-sync"]', '首次同步触发回补');
    await waitIdle();
    eq(FAKE.calls.length, 4 + 30 * 3, '同步 = 当天 4 个请求 + 30 天 × 3 个历史请求');
    ok(FAKE.calls.some(function (c) { return c.url.indexOf('usersummary-service/usersummary/daily?calendarDate=' + d1) >= 0; }), '历史日摘要按日期请求');
    ok(FAKE.calls.some(function (c) { return c.url.indexOf('/hrv-service/hrv/' + d30) >= 0; }), '历史 HRV 按日期请求');
    ok(FAKE.calls.some(function (c) { return c.url.indexOf('/sleep-service/sleep/dailySleep?date=' + d30) >= 0; }), '历史睡眠按日期请求');
    eq(((state.recovery || {})[d1] || {}).battery, 33, '手填的身体电量不被历史覆盖');
    eq(((state.recovery || {})[d1] || {}).recTime, 12, '手填的恢复时间保留');
    eq(((state.recovery || {})[d1] || {}).hrv, 55, '该天空白的 HRV 由历史补上');
    eq(((state.recovery || {})[d3] || {}).sleep, 72, '空白历史日补上睡眠得分');
    eq(((state.recovery || {})[d3] || {}).battery, 60, '空白历史日补上身体电量');
    eq(((state.recovery || {})[d30] || {}).rhr, 50, '第 30 天也补到');
    eq(((state.recovery || {})[TD] || {}).hrv, 55, '当天照常写入');
    ok(garminCfgLoad().histDone === true, '回补完成后 histDone=true');
    ok(garminCfgLoad().histAt > 0, '记录 histAt');
    ok(!garminSyncState.busy, '回补完成后不忙');
    ok(txt().indexOf('补齐近 30 天历史') >= 0, '提示补齐历史天数');
    var chart = recoveryTrendHTML();
    ok(chart.indexOf('<svg') >= 0, '回补后恢复趋势图能画出曲线');
    ok((chart.match(/<circle/g) || []).length >= 58, '恢复趋势图覆盖近 30 天：圆点数 ' + (chart.match(/<circle/g) || []).length);
    /* v61 恢复趋势细化：指标卡 / 今日刻度 / 缺测断线 */
    ok(chart.indexOf('tr-head') >= 0 && chart.indexOf('tr-chip') >= 0, 'v61 恢复趋势含标题与两指标卡');
    ok(chart.indexOf('今天 ') >= 0, 'v61 横轴标出今天');
    ok(chart.indexOf('7 日均') >= 0, 'v61 指标卡显示 7 日均');
    eq((chart.match(/<polyline/g) || []).length, 2, 'v61 连续 30 天画 2 条折线');
    delete state.recovery[garminDateMinus(TD, 5)];
    delete state.recovery[garminDateMinus(TD, 6)];
    var chartGap = recoveryTrendHTML();
    eq((chartGap.match(/<polyline/g) || []).length, 4, 'v61 连续缺测 2 天处断线（两条线各分 2 段）');
    var c1 = FAKE.calls.length;
    cs('[data-act="garmin-sync"]', '再次同步');
    await waitIdle();
    eq(FAKE.calls.length - c1, 4, 'histDone 后再次同步只拉当天 4 个请求');
  });

  /* ============ G12 历史回补遇限流：中止且不标记完成 ============ */
  sec('G12 回补遇限流中止', async function () {
    baseline();
    localStorage.removeItem('tl_garmin_sync_v1');
    garminCfgSave({ key: KEY, region: 'cn', lastSync: 0, lastTryDate: '', lastResult: '', histDone: false, histAt: 0 });
    state.recovery = {};
    FAKE.calls = [];
    var histReq = 0;
    FAKE.handler = goodHandler({
      summary: function (url) {
        if (url.indexOf('calendarDate=' + TD) >= 0) return resp(200, { restingHeartRate: 51, bodyBatteryAtWakeTime: 68 });
        histReq++;
        if (histReq > 2) return { status: 429, body: '' };
        return resp(200, { restingHeartRate: 50, bodyBatteryAtWakeTime: 60 });
      },
      hrv: function () { return { status: 204, body: '' }; },
      sleep: function () { return { status: 204, body: '' }; },
    });
    cs('[data-act="garmin-sync"]', '限流场景同步');
    await waitIdle();
    ok(!garminSyncState.busy, '限流后不卡在同步中');
    eq(garminCfgLoad().histDone, false, '没补完不标记 histDone');
    eq(((state.recovery || {})[TD] || {}).battery, 68, '当天的数据仍然写入');
    ok(FAKE.calls.length < 4 + 30 * 3, '限流后提前中止，不把 90 个请求打满');
    ok(txt().indexOf('历史没补完') >= 0, '提示历史没补完');
  });

  for (var i = 0; i < TESTS.length; i++) {
    try {
      await TESTS[i][1]();
    } catch (e) {
      FAIL++;
      FAILS.push('【' + TESTS[i][0] + '】抛错：' + ((e && e.message) || e));
    }
  }
  if (ERRS.length) { FAILS.push('运行期错误 ' + ERRS.length + ' 条：' + ERRS.slice(0, 5).join(' | ')); FAIL += ERRS.length; }
  document.title = 'RESULT:' + JSON.stringify({ pass: PASS, fail: FAIL, fails: FAILS.slice(0, 40), errs: ERRS.slice(0, 10) });
})();
