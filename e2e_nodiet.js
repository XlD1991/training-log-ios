/* 饮食模块移除 E2E（真实浏览器 · 真点击）
   由 ios/e2e_nodiet.py 注入运行，结果写进 document.title。

   2026-12-05：网页版 / iOS 包内版本统一移除饮食界面。
   验收两条底线：
     ① 界面上再也找不到饮食入口（tab、更多面板、动作函数、食物库）；
     ② 历史饮食数据一个不丢 —— state.diet 仍按旧结构读入写出，旧备份导入后条目还在。 */
(function () {
  var PASS = 0, FAIL = 0, FAILS = [];
  function ok(c, m) { if (c) PASS++; else { FAIL++; FAILS.push(m); } }
  function eq(a, b, m) { ok(a === b, m + '（实际 ' + JSON.stringify(a) + ' / 期望 ' + JSON.stringify(b) + '）'); }
  function q(s, r) { return (r || document).querySelector(s); }
  function qa(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function click(el) { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); }
  function txt() {
    return ['#app', '#more', '#modal', '#toast'].map(function (s) {
      var el = q(s); return el && !el.classList.contains('hidden') ? el.textContent : '';
    }).join(' ');
  }

  try {
    /* ---- 1. 底部导航只剩 4 项，没有饮食 ---- */
    var tabs = qa('#tabbar [data-tab]');
    eq(tabs.length, 3, '带 data-tab 的主入口 3 个（今日 / 历史 / 计划）');
    eq(tabs.map(function (b) { return b.dataset.tab; }).join(','), 'today,history,plan', '主入口顺序正确');
    eq(qa('#tabbar button').length, 4, '底部共 4 个按钮（含「更多」）');
    eq(!!q('#tabbar [data-tab="diet"]'), false, '没有饮食 tab');
    ok(txt().indexOf('饮食') < 0, '当前页面文本不含「饮食」');

    /* ---- 2. 更多面板里也没有饮食入口 ---- */
    click(q('#moreBtn'));
    var more = q('#more');
    ok(more && !more.classList.contains('hidden'), '更多面板可以打开');
    var moreActs = qa('#more [data-tab]').map(function (b) { return b.dataset.tab; });
    eq(moreActs.join(','), 'gear,cardio,rules,body,backup', '更多面板 5 项：器械库 / 有氧 / 规则 / 身体 / 备份');
    ok(moreActs.indexOf('diet') < 0, '更多面板没有饮食');
    ok((more.textContent || '').indexOf('饮食') < 0, '更多面板文本不含「饮食」');
    click(q('#more [data-act="close-more"]') || q('#moreBtn'));

    /* ---- 3. 函数与食物库真的没了 ---- */
    eq(typeof window.dietHTML, 'undefined', 'dietHTML 已移除');
    eq(typeof window.openDietPicker, 'undefined', 'openDietPicker 已移除');
    eq(typeof window.foodById, 'undefined', 'foodById 已移除');
    eq(typeof window.FOOD_DB, 'undefined', '食物库 foods.js 未加载');

    /* ---- 4. 旧界面快照停在饮食页也不会卡住 ---- */
    ui.tab = 'today';
    try {
      localStorage.setItem(UI_KEY, JSON.stringify({ date: ui.today, tab: 'diet', day: 'fri' }));
      loadUI();
      eq(ui.tab, 'today', '旧快照 tab=diet 时回到今日页');
    } catch (e) { ok(false, '旧快照恢复不该抛错：' + e.message); }
    /* 今天不一定是周五：固定看周五，才谈得上「5 张卡片 / 15 组」 */
    ui.tab = 'today'; ui.day = 'fri'; state.records = []; state.supersets = {}; render();

    /* ---- 5. 强制切到已删除的 tab 不崩 ---- */
    try {
      ui.tab = 'diet'; render();
      ok(!!q('#app .card[data-ex]'), 'ui.tab=diet 时回落到今日页，仍能渲染动作卡片');
    } catch (e) { ok(false, 'ui.tab=diet 渲染抛错：' + e.message); }
    ui.tab = 'today'; render();

    /* ---- 6. 训练功能不受影响 ---- */
    eq(qa('#app .card[data-ex]').length, 5, '周五仍是 5 张动作卡片');
    ok(txt().indexOf('0 / 15 组') >= 0, '进度仍是 0 / 15 组');
    ok(!!q('#app [data-act="start-session"]'), '开始训练计时入口还在');
    ok(!!q('#app [data-act="superset-open"]'), '超级组按钮还在');

    /* ---- 7. 饮食数据仍在 state 里（只移除界面） ---- */
    ok(state.diet && typeof state.diet === 'object', 'state.diet 仍保留');
    ok(state.diet.log && typeof state.diet.log === 'object', 'diet.log 仍是对象');
    ok(Array.isArray(state.diet.favs), 'diet.favs 仍是数组');
    ok(state.diet.goal && typeof state.diet.goal === 'object', 'diet.goal 仍是对象');
    eq(typeof state.diet.goalSet, 'boolean', 'diet.goalSet 仍是布尔');

    /* ---- 8. 旧备份导进来，饮食记录原样保留 ---- */
    var ns = normalizeState({
      records: [],
      diet: {
        log: {
          '2026-12-01': [
            { fid: 'f01', name: '米饭', grams: 150, kcal: 174, p: 3.9, c: 38.7, f: 0.5, meal: 'lunch', ts: 1 },
            { fid: 'f02', name: '鸡胸', grams: 120, kcal: 158, p: 29, c: 0, f: 3.6, meal: 'lunch', ts: 2 },
          ],
        },
        favs: [{ id: 'fv1', name: '工作日午餐', items: [{ fid: 'f01', grams: 150, meal: 'lunch' }], ts: 3 }],
        goal: { sex: 'm', age: 35, height: 178, activity: 1.725, proteinPerKg: 1.8, fatPerKg: 0.9, rate: 0.25, targetWeight: 70 },
        goalSet: true,
      },
    });
    eq(Object.keys(ns.diet.log).length, 1, '旧备份的饮食日期保留');
    eq(ns.diet.log['2026-12-01'].length, 2, '旧备份当天两条食物都保留');
    eq(ns.diet.log['2026-12-01'][0].grams, 150, '食物克数没被改写');
    eq(ns.diet.favs.length, 1, '常吃组合保留');
    eq(ns.diet.goal.age, 35, '营养目标里的年龄保留');
    eq(ns.diet.goal.targetWeight, 70, '营养目标里的目标体重保留');
    eq(ns.diet.goalSet, true, 'goalSet 保留');

    /* 脏日期 / 坏条目仍按旧规则过滤，不影响训练数据 */
    var bad = normalizeState({ records: [], diet: { log: { 'bad-date': [{ fid: 'x' }], '2026-12-02': [null, { name: '没有 id' }] } } });
    eq(!!bad.diet.log['bad-date'], false, '非法日期被丢掉');
    eq((bad.diet.log['2026-12-02'] || []).length, 0, '缺 fid 的无效条目被过滤');

    /* ---- 9. 备份与云快照仍带着饮食数据 ---- */
    var bk = JSON.parse(JSON.stringify(Object.assign({ version: 7 }, state)));
    ok('diet' in bk, '导出备份仍有 diet 字段（旧数据可回迁）');
    var snap = cloudSnapshot();
    ok(snap && 'diet' in snap, '云同步快照仍带 diet，不会把云端旧数据抹掉');

    /* ---- 10. 页面不残留饮食样式与文案 ---- */
    var css = '';
    try {
      Array.prototype.forEach.call(document.styleSheets, function (sh) {
        try { Array.prototype.forEach.call(sh.cssRules, function (r) { css += r.cssText || ''; }); } catch (e) {}
      });
    } catch (e) {}
    ok(css.indexOf('.diet-') < 0, '样式表里没有 .diet-* 规则');
    ok((q('#tabbar').innerHTML + q('#app').innerHTML).indexOf('diet') < 0, '页面 DOM 里没有饮食残留');
  } catch (e) {
    FAIL++; FAILS.push('脚本抛错：' + (e && e.message));
  }

  document.title = 'RESULT:' + JSON.stringify({ pass: PASS, fail: FAIL, fails: FAILS });
})();
