/* 超级组「解除入口」E2E（真实浏览器 · 真点击）
   由 ios/e2e_supersetui.py 注入运行，结果写进 document.title。

   背景：旧版解除入口只是弹层底部一行 12px 红字，滚动后看不见，用户找不到怎么取消。
   现在改为三层入口，逐项验证：
     ① 卡片按钮进入配对状态后变绿、文案变「↔ 配对中 A1」；
     ② 弹层顶部「当前超级组」状态卡右侧有大号「✕ 解除」；
     ③ 列表里当前搭档项写「点此解除」，点它直接解除；
     ④ 底部全宽 danger 按钮兜底；
     ⑤ 解除后可 6 秒内撤销。 */
(function () {
  var PASS = 0, FAIL = 0, FAILS = [];
  function ok(c, m) { if (c) PASS++; else { FAIL++; FAILS.push(m); } }
  function eq(a, b, m) { ok(a === b, m + '（实际 ' + JSON.stringify(a) + ' / 期望 ' + JSON.stringify(b) + '）'); }
  function q(s, r) { return (r || document).querySelector(s); }
  function qa(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function click(el) { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); }
  function cs(s, m) {
    var el = q(s);
    if (!el) { ok(false, '找不到元素：' + s + (m ? ' [' + m + ']' : '')); return false; }
    click(el); return true;
  }
  function modalOpen() { return !q('#modal').classList.contains('hidden'); }

  var A = 'fri-3', B = 'fri-4';

  try {
    /* 固定到周五的力量训练页，清掉历史与已有配对，保证从零开始 */
    state.records = [];
    state.supersets = {};
    state.overrides = {};
    blockCache = {}; rotCache = {};
    ui.tab = 'today'; ui.day = 'fri'; ui.reviewDate = ''; ui.offDay = false;
    ui.today = (function () {
      var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); };
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    })();
    render();

    /* ---- 1. 未配对：按钮是中性态 ---- */
    var btn = q('.card[data-ex="' + A + '"] [data-act="superset-open"]');
    ok(!!btn, '卡片上有超级组按钮');
    ok(btn && btn.textContent.indexOf('超级组') >= 0, '未配对时按钮写「⊕ 超级组」');
    ok(btn && !btn.classList.contains('paired'), '未配对时按钮没有 paired 状态色');

    /* ---- 2. 打开弹层：未配对不出现解除区 ---- */
    cs('.card[data-ex="' + A + '"] [data-act="superset-open"]', '打开超级组弹层');
    ok(modalOpen(), '弹层已打开');
    ok(!q('#modal .pair-state'), '未配对时没有「当前超级组」状态卡');
    ok(!q('#modal .ss-clear'), '未配对时没有底部解除按钮');

    /* ---- 3. 配对后：状态卡 + 显眼解除按钮 ---- */
    cs('#modal [data-act="superset-pick"][data-pair="' + B + '"]', '配对 ' + A + ' ↔ ' + B);
    eq(state.supersets[A], B, '配对写入状态');
    eq(state.supersets[B], A, '配对是双向的');
    ok(!modalOpen(), '配对后弹层关闭');

    btn = q('.card[data-ex="' + A + '"] [data-act="superset-open"]');
    ok(btn && btn.classList.contains('paired'), '卡片按钮变成已配对状态色');
    ok(btn && btn.textContent.indexOf('配对') >= 0 && btn.textContent.indexOf('A1') >= 0,
      '卡片按钮文案改为已配对态（实际：' + (btn ? btn.textContent : '') + '）');

    cs('.card[data-ex="' + A + '"] [data-act="superset-open"]', '重新打开已配对弹层');
    var ps = q('#modal .pair-state');
    ok(!!ps, '已配对时顶部出现「当前超级组」状态卡');
    var off = q('#modal .ps-off');
    ok(!!off, '状态卡里有解除按钮');
    ok(off && off.textContent.indexOf('解除') >= 0, '解除按钮写明「解除」');
    ok(off && off.offsetHeight >= 36, '解除按钮够大（高度 ' + (off ? off.offsetHeight : 0) + 'px，可点）');
    ok(off && off.offsetWidth >= 56, '解除按钮够宽（宽度 ' + (off ? off.offsetWidth : 0) + 'px）');
    var offColor = off ? getComputedStyle(off).color : '';
    ok(/192,\s*57,\s*43/.test(offColor), '解除按钮用红色强调（' + offColor + '）');
    var psText = ps ? ps.textContent : '';
    ok(psText.indexOf((findEx(A) || {}).name) >= 0 && psText.indexOf((findEx(B) || {}).name) >= 0,
      '状态卡同时显示两个动作名');

    /* 列表里的当前搭档项：文案改成「点此解除」 */
    var cur = q('#modal .swap-item.current');
    ok(!!cur, '列表里当前搭档项有 current 标记');
    ok(cur && cur.textContent.indexOf('点此解除') >= 0, '当前项提示「点此解除」');

    /* 底部兜底按钮 */
    var foot = q('#modal .ss-clear');
    ok(!!foot, '弹层底部还有全宽解除按钮');
    ok(foot && foot.textContent.indexOf('解除超级组配对') >= 0, '底部按钮文案完整');
    ok(foot && foot.offsetHeight >= 40, '底部按钮高度 ' + (foot ? foot.offsetHeight : 0) + 'px');

    /* ---- 4. 点状态卡解除 ---- */
    cs('#modal .ps-off', '点状态卡解除');
    ok(!state.supersets[A] && !state.supersets[B], '解除后双向都清空');
    ok(!modalOpen(), '解除后弹层关闭');
    var toast = q('#toast');
    ok(toast && !toast.classList.contains('hidden'), '解除后给出提示');
    ok(toast && toast.textContent.indexOf('已解除配对') >= 0, '提示写明已解除配对');
    ok(toast && !!q('#toast .toast-btn'), '提示里带「撤销」按钮');

    /* ---- 5. 撤销恢复配对 ---- */
    cs('#toast .toast-btn', '点撤销');
    eq(state.supersets[A], B, '撤销后配对恢复');
    eq(state.supersets[B], A, '撤销后反向指针也恢复');
    var btn2 = q('.card[data-ex="' + A + '"] [data-act="superset-open"]');
    ok(btn2 && btn2.classList.contains('paired'), '撤销后卡片按钮回到已配对状态');

    /* ---- 6. 点列表当前项 = 解除（不用再找按钮） ---- */
    cs('.card[data-ex="' + A + '"] [data-act="superset-open"]', '再次打开弹层');
    cs('#modal .swap-item.current', '点当前搭档项');
    ok(!state.supersets[A] && !state.supersets[B], '点当前项直接解除，不会重复绑定');
    var btn3 = q('.card[data-ex="' + A + '"] [data-act="superset-open"]');
    ok(btn3 && !btn3.classList.contains('paired'), '解除后卡片按钮回到中性色');
    ok(btn3 && btn3.textContent.indexOf('超级组') >= 0, '解除后按钮文案回到「⊕ 超级组」');

    /* ---- 7. 底部按钮同样能解除 ---- */
    state.supersets = {}; render();
    cs('.card[data-ex="' + A + '"] [data-act="superset-open"]', '打开弹层');
    cs('#modal [data-act="superset-pick"][data-pair="' + B + '"]', '重新配对');
    cs('.card[data-ex="' + A + '"] [data-act="superset-open"]', '打开已配对弹层');
    cs('#modal .ss-clear', '点底部解除按钮');
    ok(!state.supersets[A] && !state.supersets[B], '底部按钮解除同样生效');

    /* ---- 8. 配对状态不影响备份结构 ---- */
    state.supersets = {}; render();
    var bk = JSON.stringify(Object.assign({ version: 7 }, state));
    ok(typeof bk === 'string' && bk.indexOf('supersets') >= 0, '备份仍包含 supersets 字段');
    var parsed = JSON.parse(bk);
    ok(parsed.supersets && typeof parsed.supersets === 'object', 'supersets 仍是对象，没有新增字段');
    ok(Object.keys(parsed).indexOf('pairUI') < 0, '没有为这次改版新增 state 字段');
  } catch (e) {
    FAIL++; FAILS.push('脚本抛错：' + (e && e.message));
  }

  document.title = 'RESULT:' + JSON.stringify({ pass: PASS, fail: FAIL, fails: FAILS });
})();
