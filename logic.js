'use strict';
/* English Journey — 纯计算层。无 DOM、无存储，可被 app.js 与 Node 测试共用。 */
const EJ = (function () {
  const WEEKS = 8;
  const GTOPICS = [
    '基本句型、句子成分', '时态、被动语态', '名词性从句', '定语从句',
    '状语从句', '非谓语动词', '分词短语、同位语', '综合长难句分析'
  ];
  const ORIGINAL = ['简单原版新闻', '普通原版新闻'];

  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = s => { const p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const todayStr = () => ymd(new Date());
  const mondayOf = s => { const d = parse(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };
  const isWeekend = s => [0, 6].includes(parse(s).getDay());
  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const ratio = (a, b) => (b > 0 ? a / b : null);
  const sum = (a, f) => a.reduce((s, r) => s + num(f(r)), 0);
  const uniq = a => [...new Set(a.filter(Boolean))];
  const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const round1 = n => Math.round(n * 10) / 10;

  function weekOf(date, start) {
    if (!date || !start) return null;
    const diff = Math.round((parse(date) - parse(start)) / 864e5);
    if (diff < 0) return null;
    const w = Math.floor(diff / 7) + 1;
    return w >= 1 && w <= WEEKS ? w : null;
  }
  const weekDates = (start, week) => Array.from({ length: 7 }, (_, i) => addDays(start, (week - 1) * 7 + i));
  const planDates = start => Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i));

  /* ── 状态 ── */
  function emptyState(start) {
    return { v: 1, start: start || mondayOf(todayStr()),
      settings: { newWords: null },
      vocab: {}, grammar: {}, listening: [], reading: [], tests: [], assess: null };
  }

  /* 校验导入数据：只挡会破坏统计或丢数据的形态 */
  function validate(s) {
    if (!s || typeof s !== 'object') throw new Error('文件内容不是 JSON 对象');
    if (s.v !== 1) throw new Error('版本不兼容（需要 v1）');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.start || '')) throw new Error('start 日期格式错误');
    ['vocab', 'grammar', 'listening', 'reading', 'tests'].forEach(k => {
      if (s[k] == null) s[k] = k === 'vocab' || k === 'grammar' ? {} : [];
      if (k === 'vocab' || k === 'grammar') { if (typeof s[k] !== 'object') throw new Error(k + ' 必须是对象'); }
      else if (!Array.isArray(s[k])) throw new Error(k + ' 必须是数组');
    });
    s.listening.forEach(r => { if (!r.id) r.id = uid(); });
    s.reading.forEach(r => { if (!r.id) r.id = uid(); });
    // 旧版语法只记「当天主干对不对」一个勾，迁移成句数
    Object.values(s.grammar).forEach(g => {
      if (g && g.trunkCorrect == null && g.trunkOk != null) {
        g.trunkCorrect = g.trunkOk ? num(g.sentences) : 0;
        delete g.trunkOk;
      }
    });
    s.settings = s.settings || { newWords: null };
    return s;
  }

  let seq = 0;
  function uid() { return Date.now().toString(36) + '-' + (seq++).toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ── 每日任务（完成状态由记录推导，不另设打卡） ── */
  function newWordTarget(state, week) {
    if (state.settings && state.settings.newWords) return num(state.settings.newWords);
    return week >= 3 ? 20 : 15;
  }

  function tasks(state, date) {
    const week = weekOf(date, state.start);
    const v = (state.vocab && state.vocab[date]) || {};
    const g = (state.grammar && state.grammar[date]) || {};
    const ls = (state.listening || []).filter(r => r.date === date);
    const rs = (state.reading || []).filter(r => r.date === date);
    const orig = rs.some(r => ORIGINAL.includes(r.difficulty));

    if (!week) {
      if (isWeekend(date)) {
        return { week: null, weekend: true, morning: [
          { name: '听力回听（15—20 分钟）', mod: 'listening', done: ls.length > 0 },
          { name: '旧词复习或兴趣阅读', mod: 'vocab', done: num(v.doneReview) > 0 || rs.length > 0 }
        ], evening: [] };
      }
      return { week: null, weekend: false, morning: [], evening: [] };
    }

    if (isWeekend(date)) {
      return { week, weekend: true, morning: [
        { name: '听力回听（15—20 分钟）', mod: 'listening', done: ls.length > 0 },
        { name: '旧词复习或兴趣阅读', mod: 'vocab', done: num(v.doneReview) > 0 || rs.length > 0 }
      ], evening: [] };
    }

    const morning = [
      { name: '旧词复习', time: '7:30—7:42', mod: 'vocab', done: num(v.doneReview) > 0 },
      { name: '新词学习', time: '7:42—7:55', mod: 'vocab', done: num(v.doneNew) > 0 },
      { name: 'All Ears English 听力', time: '7:55—8:10', mod: 'listening', done: ls.some(r => (r.kind || 'podcast') === 'podcast') },
      { name: '听力复述', time: '8:10—8:15', mod: 'listening', done: ls.some(r => r.canRetell) }
    ];
    const evening = [
      { name: '语法及长难句', time: '18:00—18:10', mod: 'grammar', done: num(g.sentences) > 0 },
      { name: 'LearnAndRecord 阅读', time: '18:10—18:35', mod: 'reading', done: rs.length > 0 },
      { name: '词汇整理', time: '18:35—18:45', mod: 'reading', done: rs.some(r => r.expressions) },
      { name: '文章总结', time: '18:35—18:45', mod: 'reading', done: rs.some(r => r.mainIdea) }
    ];
    if (week >= 5) {
      morning.push({ name: '短篇新闻听力（BBC / VOA）', mod: 'listening', done: ls.some(r => r.kind === 'news'), tag: '第5周起' });
      evening.push({ name: '原版短文阅读', mod: 'reading', done: orig, tag: '第5周起' });
    }
    return { week, weekend: false, morning, evening };
  }

  function progress(state, date) {
    const t = tasks(state, date);
    const all = t.morning.concat(t.evening);
    const out = {};
    ['vocab', 'listening', 'reading', 'grammar'].forEach(m => {
      const g = all.filter(x => x.mod === m);
      out[m] = g.length ? g.filter(x => x.done).length / g.length : null;
    });
    return out;
  }

  /* ── 周统计 ── */
  function weekMetrics(state, week) {
    const days = weekDates(state.start, week);
    const ls = (state.listening || []).filter(r => weekOf(r.date, state.start) === week);
    const rs = (state.reading || []).filter(r => weekOf(r.date, state.start) === week);

    const vocab = { planReview: 0, doneReview: 0, planNew: 0, doneNew: 0, sample: 0, correct: 0, backlogDays: 0, days: 0 };
    const grammar = { days: 0, sentences: 0, trunkCorrect: 0, clauseOk: 0 };
    days.forEach(d => {
      const v = state.vocab && state.vocab[d];
      if (v) {
        if (num(v.doneReview) || num(v.doneNew) || num(v.sample)) vocab.days++;
        vocab.planReview += num(v.planReview); vocab.doneReview += num(v.doneReview);
        vocab.planNew += num(v.planNew); vocab.doneNew += num(v.doneNew);
        vocab.sample += num(v.sample); vocab.correct += num(v.correct);
        if (v.backlog) vocab.backlogDays++;
      }
      const g = state.grammar && state.grammar[d];
      if (g) {
        if (num(g.sentences) > 0) grammar.days++;
        grammar.sentences += num(g.sentences);
        grammar.trunkCorrect += Math.min(num(g.trunkCorrect), num(g.sentences));
        if (g.clausesOk) grammar.clauseOk++;
      }
    });
    vocab.reviewRate = ratio(vocab.doneReview, vocab.planReview);
    vocab.checkRate = ratio(vocab.correct, vocab.sample);

    const levels = ls.map(r => num(r.level)).filter(n => n > 0);
    const listening = {
      sessions: ls.length,
      minutes: sum(ls, r => r.minutes),
      retold: ls.filter(r => r.canRetell).length,
      level: levels.length ? round1(avg(levels)) : null,
      titles: uniq(ls.map(r => r.title)),
      retoldTitles: uniq(ls.filter(r => r.canRetell).map(r => r.title)),
      news: ls.filter(r => r.kind === 'news').length,
      noScript: ls.filter(r => !r.script).length
    };

    const rlv = rs.map(r => num(r.level)).filter(n => n > 0);
    const reading = {
      sessions: rs.length,
      words: sum(rs, r => r.words),
      minutes: sum(rs, r => r.minutes),
      lookups: sum(rs, r => r.lookups),
      level: rlv.length ? round1(avg(rlv)) : null,
      translated: rs.filter(r => r.translation).length,
      intensive: rs.filter(r => r.intensive).length,
      original: rs.filter(r => ORIGINAL.includes(r.difficulty)).length
    };
    reading.wpm = reading.minutes > 0 ? Math.round(reading.words / reading.minutes) : null;
    reading.translationRate = ratio(reading.translated, reading.sessions);
    reading.lookupAvg = reading.sessions ? round1(reading.lookups / reading.sessions) : null;

    grammar.trunkRate = ratio(grammar.trunkCorrect, grammar.sentences);

    const activeDays = days.filter(d =>
      (state.vocab && state.vocab[d] && (num(state.vocab[d].doneReview) || num(state.vocab[d].doneNew) || num(state.vocab[d].sample))) ||
      (state.grammar && state.grammar[d] && num(state.grammar[d].sentences) > 0) ||
      ls.some(r => r.date === d) || rs.some(r => r.date === d)
    ).length;

    return { week, days, activeDays, vocab, listening, reading, grammar,
      tests: testsOf(state, week), recorded: ls.length + rs.length + vocab.days + grammar.days };
  }

  function testsOf(state, week) {
    const pick = k => (state.tests || []).find(t => t.week === week && t.kind === k) || null;
    return { reading: pick('reading'), listening: pick('listening') };
  }

  /* ── 周报：概览 / 能力变化 / 证据 / 建议 ── */
  function report(state, week) {
    const m = weekMetrics(state, week);
    const base = week === 1 ? null : weekMetrics(state, 1);
    const b = base || m;

    // dir = 数值本身的走向（箭头），good = 这个走向是不是进步（颜色）。两者不能混用。
    const cmp = (now, prev, fmt, higherBetter) => {
      if (now == null) return { now: '—', delta: null, dir: 'flat', good: null };
      if (prev == null || !base) return { now: fmt(now), delta: null, dir: 'flat', good: null };
      const d = now - prev;
      if (d === 0) return { now: fmt(now), delta: null, dir: 'flat', good: null };
      return { now: fmt(now), delta: fmt(Math.abs(d)), dir: d > 0 ? 'up' : 'down', good: (d > 0) === higherBetter };
    };
    const pct = n => Math.round(n * 100) + '%';
    const f1 = n => round1(n).toString();
    const mi = n => n + ' 分钟';

    const change = [
      { k: '听力自评', mod: 'listening', bar: true, max: 5, now: m.listening.level, prev: b.listening.level, fmt: f1, hint: '自评 1—5 级，仅作趋势' },
      { k: '听力周测', mod: 'listening', bar: true, max: 1, now: scoreOf(m.tests.listening), prev: scoreOf(b.tests.listening), fmt: s2, hint: '固定测试题，硬证据' },
      { k: '阅读自评', mod: 'reading', bar: true, max: 5, now: m.reading.level, prev: b.reading.level, fmt: f1, hint: '自评 1—5 级，仅作趋势' },
      { k: '阅读周测', mod: 'reading', bar: true, max: 1, now: scoreOf(m.tests.reading), prev: scoreOf(b.tests.reading), fmt: s2, hint: '固定测试题，硬证据' },
      { k: '阅读速度 WPM', now: m.reading.wpm, prev: b.reading.wpm, fmt: n => n + ' 词/分', hint: '必须与理解评分一起看' },
      { k: '中文翻译依赖率', now: m.reading.translationRate, prev: b.reading.translationRate, fmt: pct, higherBetter: false, hint: '越低越好' },
      { k: '词汇七日抽查正确率', now: m.vocab.checkRate, prev: b.vocab.checkRate, fmt: pct, hint: '抽查样本 ' + m.vocab.sample + ' 个' },
      { k: '语法主干正确率', now: m.grammar.trunkRate, prev: b.grammar.trunkRate, fmt: pct, hint: '按句统计' }
    ].map(x => {
      const c = cmp(x.now, x.prev, x.fmt, x.higherBetter !== false);
      const frac = v => Math.round(Math.max(0, Math.min(1, v / x.max)) * 100);
      return Object.assign(c, {
        k: x.k, mod: x.mod || null, bar: !!x.bar, hint: x.hint,
        pct: x.bar && x.now != null ? frac(x.now) : null,
        basePct: x.bar && week > 1 && x.prev != null ? frac(x.prev) : null
      });
    });

    const evidence = {
      tests: m.tests,
      hasTest: !!(m.tests.reading || m.tests.listening),
      retold: m.listening.retoldTitles,
      intensiveCount: (state.reading || []).filter(r => weekOf(r.date, state.start) === week && r.intensive).length
    };

    return { week, range: [m.days[0], m.days[6]], m, base, change, evidence,
      overview: {
        vocab: m.vocab, listening: m.listening, reading: m.reading, grammar: m.grammar,
        activeDays: m.activeDays
      },
      advice: adviceFor(m, week, state)
    };
  }
  const scoreOf = t => (t && num(t.total) > 0 ? num(t.score) / num(t.total) : null);
  const s2 = n => Math.round(n * 100) + '%';

  function adviceFor(m, week, state) {
    const list = [];
    const push = (w, weak, act) => list.push({ w, weak, act });
    if (m.reading.sessions && m.reading.translationRate > 0.5)
      push(4, '阅读仍有一半以上的文章要依赖中文翻译。', '下周挑 2 篇只用英文原文：先限时读完再查词，查词前写下自己猜的意思。');
    if (m.listening.level != null && m.listening.level < 3)
      push(4, '听力多数停留在「能听出部分单词」，还不能理解完整内容。', '选一集节目，盲听后只做一件事：写出 3 个关键信息点，再拿文字稿核对，标出猜错的地方。');
    if (m.listening.sessions && m.listening.retold === 0)
      push(3, '本周没有一次完整的听力复述记录。', '周五花 3 分钟口述节目内容并写 3 句话摘要，能写出来才算听懂。');
    if (m.vocab.sample >= 5 && m.vocab.checkRate < 0.8)
      push(3, '词汇七日抽查正确率低于 80%，新增词汇可能压过了巩固。', '下周新增词先不增加，把抽查改成每周两次、每次 10 个。');
    if (m.vocab.backlogDays >= 2)
      push(3, '本周有 2 天以上出现复习积压。', '下周把复习放在新增之前，先清完当天到期词再学新词。');
    if (week >= 5 && m.reading.original === 0)
      push(3, '本周没有记录原版（无中文翻译）阅读。', '第 5 周起每周至少 1 篇原版短文，篇幅可以只 200 词。');
    if (week >= 5 && m.listening.news === 0)
      push(3, '本周没有记录新闻听力训练。', '每周加 1 次 5 分钟 BBC / VOA 短新闻，只听一遍，记 2 个信息点。');
    if (m.grammar.sentences === 0)
      push(2, '本周没有长难句分析记录。', '每天至少分析 1 句，只写主干和从句两项，不需要写完整赏析。');
    if (m.activeDays <= 2)
      push(2, '本周只有 ' + m.activeDays + ' 天留下记录，数据太少，趋势不可用。', '先把记录补齐（可在「记录」里补录），再看趋势。');

    if (!list.length) return { weak: '本周各项记录比较均衡，没有明显短板。', act: '保持当前节奏，周五按时完成固定测试题。' };
    list.sort((a, b) => b.w - a.w);
    return { weak: list[0].weak, act: list[0].act };
  }

  /* ── 第 8 周阶段考核 ── */
  const TARGETS = { vocab: 0.8, reading: 0.75 };
  function assessment(state) {
    const a = state.assess || {};
    const readable = num(a.readingTotal) > 0 ? num(a.readingScore) / num(a.readingTotal) : null;
    return {
      vocab: { correct: num(a.vocabCorrect), need: Math.ceil(20 * TARGETS.vocab), total: 20,
        ok: num(a.vocabCorrect) >= Math.ceil(20 * TARGETS.vocab) },
      listening: { main: !!a.listeningMain, retell: !!a.listeningRetell, ok: !!a.listeningMain && !!a.listeningRetell },
      reading: { score: num(a.readingScore), total: num(a.readingTotal), rate: readable,
        need: TARGETS.reading, ok: readable != null && readable >= TARGETS.reading,
        minutes: num(a.readingMinutes) },
      finished: !!(a.vocabCorrect || a.readingTotal || a.listeningMain)
    };
  }

  /* ── 第 8 周阶段总结：八周整体汇总 ── */
  function phaseSummary(state) {
    const weeks = Array.from({ length: WEEKS }, (_, i) => weekMetrics(state, i + 1));
    const firstLvl = weeks.map(w => w.listening.level).find(v => v != null) ?? null;
    const lastLvl = [...weeks].reverse().map(w => w.listening.level).find(v => v != null) ?? null;
    const firstRl = weeks.map(w => w.reading.level).find(v => v != null) ?? null;
    const lastRl = [...weeks].reverse().map(w => w.reading.level).find(v => v != null) ?? null;
    const words = sum(weeks, w => w.reading.words);
    const minutes = sum(weeks, w => w.reading.minutes);
    const s = {
      activeDays: sum(weeks, w => w.activeDays),
      newWords: sum(weeks, w => w.vocab.doneNew),
      reviewWords: sum(weeks, w => w.vocab.doneReview),
      checkRate: ratio(sum(weeks, w => w.vocab.correct), sum(weeks, w => w.vocab.sample)),
      episodes: uniq((state.listening || []).map(r => r.title)).length,
      retoldTitles: uniq((state.listening || []).filter(r => r.canRetell).map(r => r.title)).length,
      listenMinutes: sum((state.listening || []), r => r.minutes),
      readRecords: (state.reading || []).length,
      words,
      minutes,
      wpm: minutes > 0 ? Math.round(words / minutes) : null,
      listenStart: firstLvl, listenEnd: lastLvl,
      readStart: firstRl, readEnd: lastRl,
      sentences: sum(weeks, w => w.grammar.sentences),
      trunkRate: ratio(sum(weeks, w => w.grammar.trunkCorrect), sum(weeks, w => w.grammar.sentences))
    };
    const norm = {
      '词汇': s.checkRate, '听力': s.listenEnd == null ? null : s.listenEnd / 5,
      '阅读': s.readEnd == null ? null : s.readEnd / 5, '语法': s.trunkRate
    };
    const rated = Object.entries(norm).filter(([, v]) => v != null);
    s.weakest = rated.length ? rated.sort((a, b) => a[1] - b[1])[0][0] : null;
    return s;
  }

  /* ── 导出 ── */
  function toCSV(state) {
    const esc = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const out = [];
    const row = a => out.push(a.map(esc).join(','));
    row(['type', 'date', 'week', 'a', 'b', 'c', 'd', 'e', 'f', 'g']);
    Object.keys(state.vocab).sort().forEach(d => {
      const v = state.vocab[d];
      row(['vocab', d, weekOf(d, state.start), v.planReview, v.doneReview, v.planNew, v.doneNew, v.sample, v.correct, v.backlog ? 1 : 0]);
    });
    (state.listening || []).forEach(r => row(['listening', r.date, weekOf(r.date, state.start), r.kind || 'podcast', r.title, r.minutes, r.level, r.canRetell ? 1 : 0, r.script ? 1 : 0, '']));
    (state.reading || []).forEach(r => row(['reading', r.date, weekOf(r.date, state.start), r.difficulty, r.title, r.words, r.minutes, r.level, r.lookups, r.translation ? 1 : 0]));
    (state.tests || []).forEach(t => row(['test', '', t.week, t.kind, t.score, t.total, t.usedHelp ? 1 : 0, '', '', '']));
    Object.keys(state.grammar).sort().forEach(d => {
      const g = state.grammar[d];
      row(['grammar', d, weekOf(d, state.start), g.topic, g.sentences, g.trunkCorrect, g.clausesOk ? 1 : 0, '', '', '']);
    });
    return out.join('\n');
  }

  /* ── 示例数据：只用于演示与自测，用户点按钮才写入 ── */
  function demo(start) {
    const s = emptyState(start || mondayOf(todayStr()));
    const D = (w, i) => addDays(s.start, (w - 1) * 7 + i);
    const eps = ['Episode 2001: Small Talk at Work', 'Episode 2002: How to Sound Natural', 'Episode 2003: Asking for Help'];
    const arts = ['Why Cities Are Getting Quieter', 'The Return of the Night Train', 'What Coffee Does to Your Sleep'];
    for (let w = 1; w <= 3; w++) {
      for (let i = 0; i < 5; i++) {
        const d = D(w, i);
        s.vocab[d] = {
          planReview: 40, doneReview: 40 - (i === 4 ? 6 : 0), planNew: w >= 3 ? 20 : 15, doneNew: w >= 3 ? 18 : 15,
          backlog: i === 4 && w === 2, sample: 10, correct: Math.min(10, 6 + w), note: ''
        };
        s.grammar[d] = { topic: GTOPICS[w - 1], sentences: 2, trunkCorrect: (w > 1 || i > 2) ? 2 : 1, clausesOk: i % 2 === 0, note: '' };
      }
      // 每周一集节目，周一~周五五个 session
      for (let i = 0; i < 5; i++) {
        s.listening.push({
          id: uid(), date: D(w, i), week: w, kind: 'podcast', show: 'All Ears English', title: eps[w - 1],
          minutes: 15, blind: i === 0, script: i >= 2 && i <= 3, level: Math.min(5, 2 + w - 1 + (i === 4 ? 1 : 0)),
          hardest: i === 0 ? '语速和连读' : '', expressions: 'hit it off\nin the loop\ntouch base', canRetell: i === 4, note: ''
        });
      }
      const a1 = { id: uid(), date: D(w, 0), week: w, title: arts[w - 1], source: 'LearnAndRecord', url: '', topic: '城市 / 生活',
        words: 420, minutes: 8, unknown: 18 - w * 2, lookups: 12 - w, translation: w === 1, intensive: true,
        level: Math.min(5, 2 + w), mainIdea: '城市噪音在下降，原因是交通与建筑方式改变。', facts: '1. 夜间噪音下降\n2. 电动车更安静\n3. 居民抱怨减少',
        expressions: 'traffic noise\nquiet down\nurban planning', difficulty: w >= 3 ? '简单原版新闻' : '中级分级材料' };
      s.reading.push(a1);
      const a2 = { id: uid(), date: D(w, 2), week: w, title: arts[w % 3] + ' (B)', source: 'LearnAndRecord', url: '', topic: '交通',
        words: 380, minutes: 9, unknown: 15 - w * 2, lookups: 10 - w, translation: w <= 1, intensive: w > 1,
        level: Math.min(5, 2 + w), mainIdea: '夜班火车在欧洲重新流行。', facts: '1. 夜间列车线路增加\n2. 碳排放低于飞机\n3. 票价仍偏高',
        expressions: 'sleeper train\ncomeback\nshort-haul', difficulty: '中级分级材料' };
      s.reading.push(a2);
      s.tests.push({ id: uid(), week: w, kind: 'reading', score: 2 + w, total: 5, usedHelp: w === 1 });
      s.tests.push({ id: uid(), week: w, kind: 'listening', score: w, total: 3, usedHelp: w === 1 });
    }
    return s;
  }

  return { WEEKS, GTOPICS, ORIGINAL, TARGETS,
    ymd, parse, addDays, todayStr, mondayOf, isWeekend, num, ratio, round1, uniq, avg,
    weekOf, weekDates, planDates, emptyState, validate, uid,
    tasks, progress, newWordTarget, weekMetrics, testsOf, report, adviceFor, assessment, phaseSummary, toCSV, demo };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = EJ;
