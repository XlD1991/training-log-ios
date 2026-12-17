/* PR 判定统一（v55）E2E：真实浏览器里直接调 app.js 的判定函数
   覆盖：e1RM 新纪录 / 假次数纪录（跨重量）/ 同重量次数 / 自重 / 最佳组 tie-break /
        同一天多组只报一条 / 今日总结与回看页标数 / 基线边界。
   由 ios/e2e_pr.py 注入 index.html 末尾运行，结果写进 document.title。 */
(function () {
  var PASS = 0, FAIL = 0, FAILS = [], ERRS = [];
  window.addEventListener('error', function (e) { ERRS.push(String(e.message)); });
  function ok(c, m) { if (c) { PASS++; } else { FAIL++; FAILS.push(m); } }
  function eq(a, b, m) { ok(a === b, m + '（实际 ' + JSON.stringify(a) + ' / 期望 ' + JSON.stringify(b) + '）'); }
  function sec(name, fn) {
    try { fn(); } catch (e) { FAIL++; FAILS.push('【' + name + '】抛错：' + (e && e.message)); }
  }
  function rec(date, exKey, w, r, idx) {
    state.records.push({
      date: date, day: 'mon', exKey: exKey, exName: '历史', setIndex: idx || 1,
      weight: w, reps: r, rir: 2, ts: 1,
    });
  }
  function fresh() {
    state = blank(); applyMode('ppl'); save();
    ui.today = '2026-11-21'; ui.day = 'sat'; ui.offDay = false; ui.reviewDate = '';
    ui.tab = 'today'; ui.confirmYes = null; ui.confirmNo = null; ui.lastCompleteAt = 0;
    blockCache = {}; render();
  }
  function count(hay, needle) { return hay.split(needle).length - 1; }

  sec('1 e1RM 新纪录（同重量加次数）', function () {
    fresh();
    rec('2026-11-20', 'wed-1', 60, 11);
    var ev = prJudge('wed-1', '2026-11-21', 60, 12, '');
    eq(ev.kind, 'e1rm', '60×11 → 60×12 应判力量新纪录');
    ok(prLine('杠铃深蹲', 60, 12, ev).indexOf('力量新纪录') > 0, '文案含「力量新纪录」');
    ok(prLine('杠铃深蹲', 60, 12, ev).indexOf('undefined') < 0, '文案无 undefined');
  });

  sec('2 假次数纪录：跨重量不比次数', function () {
    fresh();
    rec('2026-11-20', 'wed-1', 60, 10);
    var ev = prJudge('wed-1', '2026-11-21', 50, 12, '');
    eq(ev.kind, '', '60×10 之后 50×12 不算任何 PR（e1RM 70 < 80）');
    /* 旧口径会把这条判成「次数新纪录」 */
    var base = prBaseline('wed-1', '2026-11-21', '');
    eq(base.maxW, 60, '基线最大重量 60');
    eq(base.bestE, 80, '基线最佳 e1RM 80');
  });

  sec('3 同重量次数（高次组不进 e1RM 轨道）', function () {
    fresh();
    rec('2026-11-20', 'wed-6', 30, 18);
    var ev = prJudge('wed-6', '2026-11-21', 30, 20, '');
    eq(ev.kind, 'reps', '30×18 → 30×20 应判同重量次数新纪录');
    eq(ev.prev, 18, '此前同重量最多 18 次');
    var other = prJudge('wed-6', '2026-11-21', 25, 20, '');
    eq(other.kind, '', '换到更轻的 25×20 不算次数新纪录');
  });

  sec('4 自重动作只走次数轨', function () {
    fresh();
    rec('2026-11-20', 'fri-3', 0, 10);
    var ev = prJudge('fri-3', '2026-11-21', 0, 12, '');
    eq(ev.kind, 'reps', '自重 10 → 12 次应判次数新纪录');
  });

  sec('5 最重一组（e1RM 未超时）', function () {
    fresh();
    rec('2026-11-20', 'wed-1', 60, 5);          /* e1RM 70 */
    var ev = prJudge('wed-1', '2026-11-21', 70, 4, '');  /* e1RM 79.3 > 70 → e1rm */
    eq(ev.kind, 'e1rm', '加重量且 e1RM 更高时优先力量轨道');
    var ev2 = prJudge('wed-1', '2026-11-21', 62, 8, ''); /* e1RM 78.5 > 70 也是 e1rm */
    eq(ev2.kind, 'e1rm', '同动作继续提升 e1RM 仍走力量轨道');
  });

  sec('6 个人最佳取最佳组（同重量不取先出现的）', function () {
    fresh();
    rec('2026-11-01', 'wed-1', 42, 11);
    rec('2026-11-08', 'wed-1', 42, 13);
    eq(bestSetFor('wed-1').reps, 13, '个人最佳取 42×13 而不是 42×11');
  });

  sec('7 同一天多组只报一条', function () {
    fresh();
    rec('2026-11-20', 'wed-1', 55, 8);
    rec('2026-11-21', 'wed-1', 60, 8, 1);
    rec('2026-11-21', 'wed-1', 60, 8, 2);
    rec('2026-11-21', 'wed-1', 60, 8, 3);
    var prs = prEventsForDate('2026-11-21');
    eq(prs.length, 1, '一个动作当天只报 1 条 PR');
    eq(prs[0].setIndex, 1, '取当天最佳组（三组同分取先出现）');
  });

  sec('8 今日总结与回看页标数一致', function () {
    fresh();
    rec('2026-11-20', 'wed-1', 55, 8);
    rec('2026-11-21', 'wed-1', 60, 8, 1);
    rec('2026-11-21', 'wed-1', 60, 8, 2);
    var sum = sessionSummaryHTML();
    eq(count(sum, 'class="ss-pr"'), 1, '今日总结只渲染 1 条 PR');
    var done = doneSummaryHTML();
    eq(count(done, '项新纪录'), 1, '完成条只出现一处「项新纪录」');
    ok(done.indexOf('<b>1</b><span>项新纪录') > 0, '完成条的新纪录计数为 1');
    var rv = reviewHTML('2026-11-21');
    eq(count(rv, 'rv-pr'), 1, '回看页只标 1 个 PR');
  });

  sec('9 首次记录不报 PR，当天记录不当历史', function () {
    fresh();
    var ev = prJudge('wed-1', '2026-11-21', 100, 5, '');
    eq(ev.kind, '', '没有历史记录时不报 PR');
    rec('2026-11-21', 'wed-1', 100, 5);
    eq(prJudge('wed-1', '2026-11-21', 110, 5, '').kind, '', '当天自己的记录不算历史基线');
  });

  sec('10 区间新纪录走同一套判定', function () {
    fresh();
    rec('2026-10-01', 'wed-1', 60, 10);
    rec('2026-11-18', 'wed-1', 60, 12);
    var html = reportHTML('2026-11-16', '2026-11-22', { stats: true }) || '';
    ok(html.indexOf('新纪录') >= 0, '区间报告出现新纪录段落');
    ok(html.indexOf('力量新纪录') >= 0, '区间新纪录用统一文案');
    ok(html.indexOf('undefined') < 0, '区间报告无 undefined');
  });

  var res = { pass: PASS, fail: FAIL, fails: FAILS, errs: ERRS };
  document.title = 'RESULT:' + JSON.stringify(res);
})();
