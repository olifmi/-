/* ===========================================================
   早睡打卡 · 网页版
   - 纯前端，无依赖，数据存 localStorage
   - 睡眠日：凌晨 4 点前打卡算前一天
   - 早睡达标：打卡时间 ≤ 目标时间 + 15 分钟
   =========================================================== */
(() => {
  'use strict';

  const STORAGE_KEY = 'sleepcheckin.v1';
  const FIRED_KEY = 'sleepcheckin.fired';
  const GRACE_MINUTES = 15;
  const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

  const DEFAULT_SETTINGS = {
    reminder: '22:45',
    target: '23:00',
    advance: 30,
    advanceOn: true,
    notifyOn: true
  };

  /* ---------------- 时间工具 ---------------- */

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  function startOfDay(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  /** 睡眠日锚点：凌晨 4 点前算前一天 */
  function sleepAnchor(date = new Date()) {
    const d = startOfDay(date);
    if (date.getHours() < 4) d.setDate(d.getDate() - 1);
    return d;
  }

  /** 某条记录所属的睡眠日 key */
  const recordKey = (date) => ymd(sleepAnchor(date));

  /** 日历格子用的普通日期 key */
  const calKey = (date) => ymd(startOfDay(date));

  const toMinutes = (hhmm) => {
    const [h, m] = String(hhmm || '00:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };

  const fmtClock = (mins) => {
    const v = ((mins % 1440) + 1440) % 1440;
    return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`;
  };

  const addDays = (date, n) => {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
  };

  const isSameDay = (a, b) => calKey(a) === calKey(b);

  /* ---------------- 读写状态 ---------------- */

  function loadState() {
    const fallback = { records: {}, settings: { ...DEFAULT_SETTINGS } };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return {
        records: parsed && typeof parsed.records === 'object' && parsed.records ? parsed.records : {},
        settings: { ...DEFAULT_SETTINGS, ...((parsed && parsed.settings) || {}) }
      };
    } catch (e) {
      return fallback;
    }
  }

  let db = loadState();

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (e) {
      toast('保存失败：浏览器存储不可用');
    }
  }

  /* ---------------- 计算 ---------------- */

  const todayKey = () => recordKey(new Date());

  const recordOf = (key) => db.records[key] || null;

  function isEarly(date) {
    const h = date.getHours();
    if (!(h >= 18 || h < 4)) return false;
    let mins = h * 60 + date.getMinutes();
    if (h < 4) mins += 1440;
    return mins <= toMinutes(db.settings.target) + GRACE_MINUTES;
  }

  /** 打卡时刻换算成「下午 6 点之后」的分钟数，用来算平均 */
  function bedtimeMinutes(date) {
    const h = date.getHours();
    if (!(h >= 12 || h < 4)) return null;
    let mins = h * 60 + date.getMinutes();
    if (h < 4) mins += 1440;
    return mins;
  }

  function currentStreak() {
    let cursor = sleepAnchor(new Date());
    if (!recordOf(ymd(cursor))) cursor = addDays(cursor, -1);
    let streak = 0;
    while (recordOf(ymd(cursor))) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  function longestStreak() {
    const days = Object.keys(db.records).sort();
    if (!days.length) return 0;
    let best = 1;
    let run = 1;
    for (let i = 1; i < days.length; i += 1) {
      const gap = (new Date(days[i]) - new Date(days[i - 1])) / 86400000;
      if (Math.round(gap) === 1) {
        run += 1;
        best = Math.max(best, run);
      } else {
        run = 1;
      }
    }
    return best;
  }

  function totalCount() { return Object.keys(db.records).length; }

  function earlyRate() {
    const all = Object.values(db.records);
    if (!all.length) return 0;
    const early = all.filter((r) => r.isEarly).length;
    return early / all.length;
  }

  function monthCount(monthDate = new Date()) {
    const prefix = ymd(monthDate).slice(0, 7);
    return Object.keys(db.records).filter((k) => k.startsWith(prefix)).length;
  }

  function averageBedtime() {
    const mins = Object.values(db.records)
      .map((r) => bedtimeMinutes(new Date(r.checkedAt)))
      .filter((v) => v !== null);
    if (!mins.length) return '--:--';
    return fmtClock(Math.round(mins.reduce((a, b) => a + b, 0) / mins.length));
  }

  function recentDays(n) {
    const base = sleepAnchor(new Date());
    return Array.from({ length: n }, (_, i) => addDays(base, i - (n - 1)));
  }

  /* ---------------- 打卡 ---------------- */

  function checkIn() {
    const key = todayKey();
    if (recordOf(key)) return;
    const now = new Date();
    db.records[key] = { dayKey: key, checkedAt: now.toISOString(), isEarly: isEarly(now) };
    save();
    renderAll();
    const box = document.getElementById('checkin-btn');
    box.classList.remove('pop');
    void box.offsetWidth;
    box.classList.add('pop');
    toast(isEarly(now) ? '打卡成功，今晚算早睡 ✓' : '打卡成功，明天早一点');
  }

  function undoCheckIn() {
    const key = todayKey();
    if (!recordOf(key)) return;
    if (!window.confirm('撤销今天的打卡？连续天数会相应变化。')) return;
    delete db.records[key];
    save();
    renderAll();
    toast('已撤销今天的打卡');
  }

  /* ---------------- 渲染：打卡页 ---------------- */

  function greeting() {
    const h = new Date().getHours();
    if (h < 4) return '夜深了，该休息了';
    if (h < 11) return '早上好，昨晚睡得好吗';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    if (h < 21) return '晚上好';
    if (h < 22) return '睡前时间，慢慢收尾';
    return '该准备睡觉了';
  }

  function dateTitle() {
    const d = new Date();
    return `${d.getMonth() + 1}月${d.getDate()}日 星期${WEEKDAYS[d.getDay()]}`;
  }

  const CIRCUMFERENCE = 2 * Math.PI * 104;

  function renderHome() {
    const streak = currentStreak();
    const today = recordOf(todayKey());

    document.getElementById('greet').textContent = greeting();
    document.getElementById('today-title').textContent = dateTitle();
    document.getElementById('head-streak').textContent = streak;

    const ring = document.getElementById('checkin-btn');
    ring.classList.toggle('is-checked', !!today);

    const days = recentDays(7);
    const done = days.filter((d) => recordOf(ymd(d))).length;
    const progress = done / 7;

    const circle = document.getElementById('ring-progress');
    circle.classList.toggle('is-empty', progress === 0);
    circle.style.strokeDashoffset = progress === 0 ? CIRCUMFERENCE : String(CIRCUMFERENCE * (1 - progress));

    document.getElementById('ring-num').textContent = streak;
    document.getElementById('ring-cta').textContent = today ? '已打卡 · 点击可撤销' : '点一下，打卡去睡';

    // 近 7 天
    document.getElementById('week-count').textContent = `${done}/7`;
    document.getElementById('week').innerHTML = days.map((d) => {
      const rec = recordOf(ymd(d));
      const cls = ['day'];
      if (isSameDay(d, new Date())) cls.push('today');
      if (rec) cls.push('done', rec.isEarly ? 'early' : 'late');
      return `<div class="${cls.join(' ')}">
          <span>${WEEKDAYS[d.getDay()]}</span>
          <i><svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" fill="currentColor"/></svg></i>
        </div>`;
    }).join('');

    // 三个数字
    document.getElementById('home-stats').innerHTML = [
      { v: monthCount(), u: '天', t: '本月打卡' },
      { v: Math.round(earlyRate() * 100), u: '%', t: '早睡率' },
      { v: averageBedtime(), u: '', t: '平均入睡' }
    ].map((s) => `<div class="stat"><b>${s.v}${s.u ? `<small>${s.u}</small>` : ''}</b><span>${s.t}</span></div>`).join('');

    // 今晚计划
    const remind = toMinutes(db.settings.reminder);
    const plan = [
      {
        icon: 'M3 18v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5M3 18h18M6 11V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4',
        label: '今晚目标',
        value: db.settings.target
      },
      {
        icon: 'M18 8a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7M10.5 20a1.8 1.8 0 0 0 3 0',
        label: '每日提醒',
        value: db.settings.notifyOn
          ? `${db.settings.reminder}${db.settings.advanceOn ? ` · 提前 ${db.settings.advance} 分钟` : ''}`
          : '已关闭'
      }
    ].map((row) => `<div class="row">
        <span class="row-ic"><svg viewBox="0 0 24 24" class="ic"><path d="${row.icon}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        <span class="row-label">${row.label}</span>
        <span class="value">${row.value}</span>
      </div>`).join('');

    const warn = db.settings.notifyOn ? '' : `<div class="warn">
        <svg viewBox="0 0 24 24"><path d="M12 4l9 16H3l9-16Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 10v4M12 17v.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        提醒已关闭，去「设置」里重新打开
      </div>`;
    document.getElementById('plan').innerHTML = plan + warn;

    updateCountdown();
  }

  function updateCountdown() {
    const el = document.getElementById('countdown');
    const today = recordOf(todayKey());
    const targetMins = toMinutes(db.settings.target);
    const targetText = db.settings.target;

    if (today) {
      const at = new Date(today.checkedAt);
      const clock = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
      const mins = bedtimeMinutes(at);
      el.classList.remove('late');
      el.classList.add('ok');
      if (mins === null) {
        el.textContent = `今天 ${clock} 完成打卡`;
        return;
      }
      const diff = targetMins - mins;
      if (today.isEarly) {
        el.textContent = diff > 0
          ? `今天 ${clock} 打卡 · 比目标早了 ${fmtDuration(diff)}`
          : `今天 ${clock} 打卡 · 刚好卡在目标线上`;
      } else {
        el.textContent = `今天 ${clock} 打卡 · 比目标晚了 ${fmtDuration(Math.abs(diff))}`;
      }
      return;
    }

    el.classList.remove('ok');
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const diff = targetMins - nowMins;
    if (diff > 0) {
      el.classList.remove('late');
      el.textContent = `距离 ${targetText} 还有 ${fmtDuration(diff)}`;
    } else {
      el.classList.add('late');
      el.textContent = `已经超过 ${targetText} ／ ${fmtDuration(Math.abs(diff))}，早点收工吧`;
    }
  }

  function fmtDuration(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h > 0) return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`;
    return `${m} 分钟`;
  }

  /* ---------------- 渲染：记录页 ---------------- */

  let calAnchor = new Date();

  function renderStats() {
    const total = totalCount();
    document.getElementById('stats-sub').textContent = total
      ? `累计 ${total} 天，最长连续 ${longestStreak()} 天`
      : '还没有记录，从今晚开始';

    document.getElementById('summary').innerHTML = [
      { v: currentStreak(), u: '天', t: '当前连续', c: 'var(--moon)' },
      { v: longestStreak(), u: '天', t: '最长连续', c: 'var(--accent)' },
      { v: Math.round(earlyRate() * 100), u: '%', t: '早睡达标率', c: 'var(--mint)' },
      { v: averageBedtime(), u: '', t: '平均打卡时间', c: 'var(--text)' }
    ].map((s) => `<div class="cell"><b style="color:${s.c}">${s.v}${s.u ? `<small>${s.u}</small>` : ''}</b><span>${s.t}</span></div>`).join('');

    renderCalendar();
    renderRecords();
  }

  function renderCalendar() {
    const y = calAnchor.getFullYear();
    const m = calAnchor.getMonth();
    document.getElementById('cal-month').textContent = `${y}年${m + 1}月`;

    const first = new Date(y, m, 1);
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const leading = (first.getDay() + 6) % 7; // 周一为一周开始

    const today = new Date();
    const todayAnchor = sleepAnchor(today);
    const cells = [];

    for (let i = 0; i < leading; i += 1) cells.push('<div class="cal-day empty"></div>');

    for (let day = 1; day <= daysInMonth; day += 1) {
      const d = new Date(y, m, day);
      const rec = recordOf(ymd(d));
      const cls = ['cal-day'];
      if (rec) cls.push(rec.isEarly ? 'early' : 'late');
      else if (d > todayAnchor) cls.push('future');
      if (isSameDay(d, today)) cls.push('today');
      cells.push(`<div class="${cls.join(' ')}">${day}</div>`);
    }

    while (cells.length % 7 !== 0) cells.push('<div class="cal-day empty"></div>');
    document.getElementById('cal-grid').innerHTML = cells.join('');

    const isCurrent = y === today.getFullYear() && m === today.getMonth();
    const nextBtn = document.getElementById('cal-next');
    nextBtn.disabled = isCurrent;
    nextBtn.style.opacity = isCurrent ? '.3' : '';
  }

  function renderRecords() {
    const list = Object.values(db.records)
      .sort((a, b) => (a.dayKey < b.dayKey ? 1 : -1))
      .slice(0, 8);
    const box = document.getElementById('records');

    if (!list.length) {
      box.innerHTML = '<p class="empty-hint">今晚打完卡，这里会出现你的第一条记录。</p>';
      return;
    }

    box.innerHTML = list.map((r) => {
      const at = new Date(r.checkedAt);
      const [, mm, dd] = r.dayKey.split('-');
      return `<div class="rec">
          <span class="rec-date">${Number(mm)}/${Number(dd)}</span>
          <span class="rec-time">${pad(at.getHours())}:${pad(at.getMinutes())}</span>
          <span class="rec-tag ${r.isEarly ? 'early' : 'late'}">${r.isEarly ? '早睡' : '晚睡'}</span>
        </div>`;
    }).join('');
  }

  /* ---------------- 渲染：设置页 ---------------- */

  function renderSettings() {
    document.getElementById('in-reminder').value = db.settings.reminder;
    document.getElementById('in-target').value = db.settings.target;
    document.getElementById('in-notify').checked = !!db.settings.notifyOn;
    document.getElementById('in-advance').checked = !!db.settings.advanceOn;
    document.getElementById('in-advance-min').value = String(db.settings.advance);
    document.getElementById('row-advance-min').style.display = db.settings.advanceOn ? '' : 'none';
    document.getElementById('row-advance').style.opacity = db.settings.notifyOn ? '' : '.45';
    document.getElementById('clear-label').textContent = `清空打卡记录（${totalCount()} 天）`;
    renderNotifyStatus();
  }

  function renderNotifyStatus() {
    const dot = document.getElementById('notify-dot');
    const text = document.getElementById('notify-status');
    const count = document.getElementById('notify-count');
    dot.className = 'dot';
    count.textContent = '';

    if (!('Notification' in window)) {
      text.textContent = '这个浏览器不支持通知';
      dot.classList.add('bad');
      count.textContent = '仅页面内提醒';
      return;
    }
    switch (Notification.permission) {
      case 'granted':
        text.textContent = '通知已开启';
        dot.classList.add('ok');
        count.textContent = '页面打开时生效';
        break;
      case 'denied':
        text.textContent = '通知被拒绝';
        dot.classList.add('bad');
        count.textContent = '去浏览器设置里改';
        break;
      default:
        text.textContent = '还没允许通知';
        count.textContent = '点下面开启';
    }
  }

  /* ---------------- 通知 ---------------- */

  function notify(title, body) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    try {
      new Notification(title, {
        body,
        icon: 'icons/icon-192.png',
        badge: 'icons/icon-192.png',
        tag: 'sleepcheckin'
      });
    } catch (e) {
      /* 某些浏览器（如 iOS Safari 非 PWA）会抛错，忽略 */
    }
  }

  const MESSAGES = [
    '别刷了，明天清醒的你一定会感谢现在的决定。',
    '手机放下，屏幕调暗，给自己一个真正的收尾。',
    '今天到这儿就够了，剩下的明天再说。',
    '早睡不是自律表演，是把明天的精力先存起来。',
    '睡前不要再看工作消息了，世界可以等你八小时。'
  ];

  function firedToday(kind, key) {
    try {
      const s = JSON.parse(localStorage.getItem(FIRED_KEY) || '{}');
      return !!s[key] && s[key].includes(kind);
    } catch (e) {
      return false;
    }
  }

  function markFired(kind, key) {
    try {
      const s = JSON.parse(localStorage.getItem(FIRED_KEY) || '{}');
      s[key] = s[key] || [];
      if (!s[key].includes(kind)) s[key].push(kind);
      localStorage.setItem(FIRED_KEY, JSON.stringify(s));
    } catch (e) { /* ignore */ }
  }

  function checkReminder() {
    if (!db.settings.notifyOn) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;

    const now = new Date();
    const key = todayKey();
    if (recordOf(key)) return;

    const nowMins = now.getHours() * 60 + now.getMinutes();
    const remind = toMinutes(db.settings.reminder);
    const streak = currentStreak();
    const inWindow = (at) => nowMins >= at && nowMins <= at + 5;

    if (db.settings.advanceOn) {
      const adv = remind - db.settings.advance;
      if (inWindow(adv) && !firedToday('advance', key)) {
        markFired('advance', key);
        notify(`还有 ${db.settings.advance} 分钟就该睡了`, `连续 ${Math.max(streak, 1)} 天的记录别断在今天。`);
        toast(`还有 ${db.settings.advance} 分钟就该睡了`);
      }
    }

    if (inWindow(remind) && !firedToday('main', key)) {
      markFired('main', key);
      const msg = MESSAGES[new Date().getDate() % MESSAGES.length];
      notify('该睡觉啦 🌙', msg);
      toast('该睡觉啦，别忘打卡');
    }
  }

  /* ---------------- 交互 ---------------- */

  let toastTimer = null;
  function toast(text) {
    const el = document.getElementById('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function switchTab(name) {
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.tab === name));
    document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('is-active', p.id === `panel-${name}`));
    if (name === 'stats') renderStats();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderAll() {
    renderHome();
    renderSettings();
    if (document.getElementById('panel-stats').classList.contains('is-active')) renderStats();
  }

  function bind() {
    // 标签栏
    document.querySelectorAll('.tab').forEach((tab) => {
      tab.addEventListener('click', () => switchTab(tab.dataset.tab));
    });

    // 打卡
    document.getElementById('checkin-btn').addEventListener('click', () => {
      if (recordOf(todayKey())) undoCheckIn();
      else checkIn();
    });

    // 日历翻月
    document.getElementById('cal-prev').addEventListener('click', () => {
      calAnchor = new Date(calAnchor.getFullYear(), calAnchor.getMonth() - 1, 1);
      renderCalendar();
    });
    document.getElementById('cal-next').addEventListener('click', () => {
      const now = new Date();
      const next = new Date(calAnchor.getFullYear(), calAnchor.getMonth() + 1, 1);
      if (next > new Date(now.getFullYear(), now.getMonth(), 1)) return;
      calAnchor = next;
      renderCalendar();
    });

    // 设置项
    document.getElementById('in-reminder').addEventListener('change', (e) => {
      if (!e.target.value) return;
      db.settings.reminder = e.target.value;
      save(); renderAll();
      toast('提醒时间已更新');
    });

    document.getElementById('in-target').addEventListener('change', (e) => {
      if (!e.target.value) return;
      db.settings.target = e.target.value;
      save(); renderAll();
      toast('目标睡觉时间已更新');
    });

    document.getElementById('in-advance-min').addEventListener('change', (e) => {
      db.settings.advance = Number(e.target.value);
      save(); renderAll();
    });

    document.getElementById('in-advance').addEventListener('change', (e) => {
      db.settings.advanceOn = e.target.checked;
      save(); renderAll();
    });

    document.getElementById('in-notify').addEventListener('change', async (e) => {
      if (e.target.checked) {
        const ok = await ensurePermission();
        if (!ok) {
          e.target.checked = false;
          db.settings.notifyOn = false;
          save(); renderAll();
          toast('浏览器没有授予通知权限');
          return;
        }
      }
      db.settings.notifyOn = e.target.checked;
      save(); renderAll();
    });

    // 通知权限
    document.getElementById('btn-notify').addEventListener('click', async () => {
      const ok = await ensurePermission();
      toast(ok ? '通知已开启' : '没有拿到通知权限');
      renderNotifyStatus();
    });

    document.getElementById('btn-test').addEventListener('click', async () => {
      const ok = await ensurePermission();
      if (!ok) { toast('先允许通知才能测试'); return; }
      notify('该睡觉啦 🌙', MESSAGES[0]);
      toast('已发出一条测试通知');
    });

    // 导出
    document.getElementById('btn-export').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sleep-checkin-${ymd(new Date())}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('已导出 JSON');
    });

    // 清空
    document.getElementById('btn-clear').addEventListener('click', () => {
      if (!totalCount()) { toast('还没有记录'); return; }
      if (!window.confirm(`清空全部 ${totalCount()} 天记录？无法恢复。`)) return;
      db.records = {};
      save(); renderAll();
      toast('记录已清空');
    });
  }

  async function ensurePermission() {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    const result = await Notification.requestPermission();
    renderNotifyStatus();
    return result === 'granted';
  }

  /* ---------------- 星点背景 ---------------- */

  function paintStars() {
    const box = document.getElementById('stars');
    let seed = 20261127;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 44; i += 1) {
      const s = document.createElement('i');
      const size = 1 + rnd() * 2.1;
      s.style.cssText = `left:${(rnd() * 100).toFixed(2)}%;top:${(rnd() * 72).toFixed(2)}%;` +
        `width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;` +
        `opacity:${(0.2 + rnd() * 0.5).toFixed(2)};` +
        `animation-delay:${(rnd() * 6).toFixed(2)}s;`;
      frag.appendChild(s);
    }
    box.appendChild(frag);
  }

  /* ---------------- 启动 ---------------- */

  function init() {
    paintStars();
    bind();
    renderAll();

    // 每秒刷一次倒计时（只在打卡页可见时）
    setInterval(() => {
      if (document.getElementById('panel-home').classList.contains('is-active')) updateCountdown();
    }, 10000);

    // 提醒轮询
    setInterval(checkReminder, 20000);
    checkReminder();

    // 从后台切回来时重算（可能跨天了）
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        calAnchor = new Date();
        renderAll();
        checkReminder();
      }
    });

    // 注册 Service Worker（仅 http/https 下有效）
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(() => {});
      });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
