/* E-CRM — تطبيق متابعة زيارات المندوبين (متعدد الشركات) */
(function () {
'use strict';

const C = window.ECRM_CONFIG || {};
const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storage: window.localStorage }
});
const $app = document.getElementById('app');

const ROLES = {
  rep: 'مندوب طبي', district_manager: 'District Manager', area_manager: 'Area Manager',
  line_manager: 'Line Manager', business_unit: 'Business Unit'
};
const RANK = { rep: 1, district_manager: 2, area_manager: 3, line_manager: 4, business_unit: 5 };
const TYPES = { doctor: 'طبيب', pharmacy: 'صيدلية', hospital: 'مستشفى', warehouse: 'مخزن' };
const TICON = { doctor: '🩺', pharmacy: '💊', hospital: '🏥', warehouse: '📦' };
const OUTCOMES = ['تمت الزيارة', 'طلبية', 'الدكتور مش موجود', 'مغلق', 'مؤجلة'];
const PSTAT = { pending: ['بانتظار الموافقة', 'warn'], approved: ['معتمدة', 'ok'], rejected: ['مرفوضة', 'bad'] };
const PERIOD = { daily: 'يومية', weekly: 'أسبوعية', monthly: 'شهرية' };

const S = { user: null, me: null, sub: null, tab: 'today', clients: null, clientFilter: 'all', q: '' };

/* ---------- أدوات ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root) => (root || document).querySelector(sel);
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const rank = () => RANK[S.me?.role] || 0;
const isMgr = () => rank() >= 2;

const ERR = {
  invalid_code: 'كود الدعوة غير صحيح أو مستخدم أو منتهي',
  user_limit: 'الشركة وصلت للحد الأقصى من المستخدمين في باقتها',
  already_registered: 'الحساب ده مسجل بالفعل',
  name_required: 'اكتب اسمك',
  subscription_inactive: 'اشتراك الشركة منتهي أو موقوف',
  not_allowed: 'غير مسموح',
  role_not_allowed: 'الدور ده غير مسموح',
  bad_parent: 'المدير المباشر غير مناسب',
  cannot_manage_self: 'مينفعش تعدل نفسك',
  'Invalid login credentials': 'الإيميل أو كلمة السر غلط',
  'User already registered': 'الإيميل ده مسجل قبل كده'
};
const errMsg = (e) => {
  const m = (e && (e.message || e.error_description)) || String(e || '');
  for (const k in ERR) if (m.includes(k)) return ERR[k];
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'مفيش اتصال بالإنترنت';
  return m;
};

let toastT;
function toast(msg) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 3200);
}
function modal(html) {
  closeModal();
  const m = document.createElement('div'); m.className = 'modal'; m.id = 'modal';
  m.innerHTML = '<div>' + html + '</div>';
  m.addEventListener('click', (e) => { if (e.target === m) closeModal(); });
  document.body.appendChild(m);
}
function closeModal() { const m = $('#modal'); if (m) m.remove(); }
async function run(btn, fn) {
  if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { toast(errMsg(e)); } finally { if (btn) btn.disabled = false; }
}
const val = (id) => ($('#' + id)?.value ?? '').trim();
function getPos() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('الموقع غير مدعوم'));
    navigator.geolocation.getCurrentPosition((p) => res(p.coords), () => rej(new Error('مقدرتش أحدد الموقع، فعّل الـ GPS')),
      { enableHighAccuracy: true, timeout: 15000 });
  });
}

/* ---------- البداية ---------- */
async function init() {
  const { data } = await sb.auth.getSession();
  S.user = data.session?.user || null;
  sb.auth.onAuthStateChange((ev, sess) => { if (ev === 'SIGNED_OUT') { S.user = null; S.me = null; showAuth(); } });
  if (!S.user) return showAuth();
  await loadMe();
}

async function loadMe() {
  $app.innerHTML = '<div class="center"><img src="logo.svg" width="80" alt=""></div>';
  const { data: me } = await sb.from('profiles').select('*').eq('id', S.user.id).maybeSingle();
  if (!me) {
    const pend = safeGet('ecrm_pending');
    if (pend) {
      try {
        const p = JSON.parse(pend);
        const { error } = await sb.rpc('redeem_invite', { p_code: p.code, p_name: p.name });
        if (!error) { safeDel('ecrm_pending'); return loadMe(); }
        toast(errMsg(error));
      } catch (_) { /* يكمل لشاشة الانضمام */ }
    }
    return showJoin();
  }
  S.me = me;
  const { data: sub } = await sb.rpc('my_subscription');
  S.sub = sub;
  if (!sub || !sub.is_active || !me.active) return showBlocked();
  S.clients = null;
  shell();
}
function safeGet(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
function safeDel(k) { try { localStorage.removeItem(k); } catch (_) {} }

/* ---------- الدخول والتسجيل ---------- */
function showAuth(mode) {
  mode = mode || 'login';
  const su = mode === 'signup';
  $app.innerHTML = `
  <div class="center"><div class="auth">
    <img class="logo" src="logo.svg" alt="E-CRM">
    <h2>E-CRM</h2>
    <p class="muted" style="text-align:center;margin:0 0 14px">${su ? 'إنشاء حساب بكود دعوة من شركتك' : 'تسجيل الدخول'}</p>
    <div class="card">
      ${su ? `<label>الاسم</label><input id="a_name" autocomplete="name">
              <label>كود الدعوة</label><input id="a_code" autocapitalize="characters" style="text-transform:uppercase;letter-spacing:2px">
              <div id="a_co" class="muted" style="margin-top:4px"></div>` : ''}
      <label>الإيميل</label><input id="a_email" type="email" autocomplete="email" inputmode="email" dir="ltr">
      <label>كلمة السر</label><input id="a_pass" type="password" autocomplete="${su ? 'new-password' : 'current-password'}" dir="ltr">
      <button class="btn block" style="margin-top:14px" id="a_go">${su ? 'إنشاء الحساب' : 'دخول'}</button>
    </div>
    <button class="btn sec block" id="a_sw">${su ? 'عندي حساب — دخول' : 'معايا كود دعوة — حساب جديد'}</button>
  </div></div>`;
  $('#a_sw').onclick = () => showAuth(su ? 'login' : 'signup');
  if (su) {
    $('#a_code').addEventListener('change', async () => {
      const { data } = await sb.rpc('check_invite', { p_code: val('a_code') });
      $('#a_co').textContent = data?.valid ? '✔ ' + data.company_name + ' — ' + (ROLES[data.role] || '') : '✖ الكود غير صحيح';
    });
  }
  $('#a_go').onclick = (e) => run(e.target, async () => {
    const email = val('a_email'), pass = $('#a_pass').value;
    if (!email || !pass) throw new Error('اكتب الإيميل وكلمة السر');
    if (!su) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password: pass });
      if (error) throw error;
      S.user = data.user; return loadMe();
    }
    const name = val('a_name'), code = val('a_code').toUpperCase();
    if (!name || !code) throw new Error('اكتب الاسم وكود الدعوة');
    if (pass.length < 6) throw new Error('كلمة السر لازم 6 حروف على الأقل');
    const chk = await sb.rpc('check_invite', { p_code: code });
    if (!chk.data?.valid) throw new Error('invalid_code');
    const { data, error } = await sb.auth.signUp({ email, password: pass });
    if (error) throw error;
    if (!data.session) {
      safeSet('ecrm_pending', JSON.stringify({ code, name }));
      toast('اتبعت لك إيميل تأكيد، أكده وبعدين سجل دخول');
      return showAuth('login');
    }
    S.user = data.user;
    const r = await sb.rpc('redeem_invite', { p_code: code, p_name: name });
    if (r.error) throw r.error;
    await loadMe();
  });
}

function showJoin() {
  $app.innerHTML = `
  <div class="center"><div class="auth">
    <img class="logo" src="logo.svg" alt="">
    <h2>إكمال التسجيل</h2>
    <p class="muted" style="text-align:center">حسابك لسه مش مربوط بشركة. اكتب كود الدعوة.</p>
    <div class="card">
      <label>الاسم</label><input id="j_name">
      <label>كود الدعوة</label><input id="j_code" style="text-transform:uppercase;letter-spacing:2px">
      <button class="btn block" style="margin-top:14px" id="j_go">انضمام</button>
    </div>
    <button class="btn sec block" id="j_out">تسجيل خروج</button>
  </div></div>`;
  $('#j_out').onclick = logout;
  $('#j_go').onclick = (e) => run(e.target, async () => {
    const { error } = await sb.rpc('redeem_invite', { p_code: val('j_code'), p_name: val('j_name') });
    if (error) throw error;
    await loadMe();
  });
}
async function logout() { await sb.auth.signOut(); }

/* ---------- الاشتراك منتهي / موقوف ---------- */
async function showBlocked() {
  const sub = S.sub || {};
  const suspended = sub.status === 'suspended';
  const owner = S.me && S.me.role === 'business_unit';
  let plansHtml = '', reqHtml = '', openReq = null;
  if (owner) {
    const { data: plans } = await sb.from('plans').select('*').eq('active', true).order('sort');
    plansHtml = `<h3 style="margin:14px 0 6px">اختار الباقة المناسبة</h3>` + (plans || []).map((p) => `
      <div class="card"><div class="row">
        <div class="grow"><b>${esc(p.name)}</b><div class="muted">${p.months} شهر${p.max_users ? ' • حتى ' + p.max_users + ' مستخدم' : ''}</div></div>
        <div style="text-align:left"><b>${Number(p.price).toLocaleString('ar-EG')}</b> <span class="muted">ج.م</span></div>
      </div>
      <button class="btn sm block" style="margin-top:8px" data-plan="${p.id}">اشترك في هذه الباقة</button></div>`).join('');
    openReq = await window.ECRM_PAY.openRequest();
    reqHtml = await window.ECRM_PAY.statusHtml(openReq);
  }
  $app.innerHTML = `
  <div class="center"><div class="auth">
    <img class="logo" src="logo.svg" alt="">
    <h2>${suspended ? 'الاشتراك موقوف' : 'انتهى الاشتراك'}</h2>
    <p class="muted" style="text-align:center">${esc(sub.company_name || '')}${sub.expires_at ? ' — انتهى في ' + fmtDate(sub.expires_at) : ''}</p>
    <div class="card" style="text-align:center">
      ${owner ? 'اختار الباقة وبعد الدفع هيتم التفعيل. بياناتك محفوظة ومش هتتمسح.'
              : 'اتواصل مع مدير الشركة لتجديد الاشتراك. بياناتك محفوظة.'}
    </div>
    ${reqHtml}
    ${plansHtml}
    <button class="btn sec block" id="b_re">تحديث</button>
    <button class="btn sec block" id="b_out" style="margin-top:8px">تسجيل خروج</button>
  </div></div>`;
  $('#b_out').onclick = logout;
  $('#b_re').onclick = loadMe;
  if (owner) window.ECRM_PAY.bindStatus(openReq, showBlocked);
  document.querySelectorAll('[data-plan]').forEach((b) => b.onclick = () => window.ECRM_PAY.open(b.dataset.plan, showBlocked));
}

/* ---------- الهيكل ---------- */
const IC = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  today: IC('<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-5.5h4V20"/>'),
  clients: IC('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M16 5.2a3 3 0 0 1 0 5.6"/><path d="M18 14.8c1.8.7 3 2.4 3 5.2"/>'),
  plans: IC('<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/>'),
  stats: IC('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'),
  team: IC('<rect x="9" y="3" width="6" height="5" rx="1.2"/><rect x="3" y="16" width="6" height="5" rx="1.2"/><rect x="15" y="16" width="6" height="5" rx="1.2"/><path d="M12 8v4M6 16v-4h12v4"/>'),
  me: IC('<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>')
};
const TABS = () => [
  ['today', 'الرئيسية'], ['clients', 'العملاء'], ['plans', 'الخطط'],
  ['stats', 'إحصائيات'], ...(isMgr() ? [['team', 'الفريق']] : []), ['me', 'حسابي']
];
function shell() {
  $app.innerHTML = `
    <div class="topbar"><img src="logo.svg" alt=""><h1 id="ttl">E-CRM</h1><span class="chip">${esc(S.me.full_name)}</span></div>
    <div class="page" id="view"></div>
    <nav class="tabs">${TABS().map(([k, l]) => `<button data-t="${k}"><span>${ICONS[k]}</span><em>${l}</em></button>`).join('')}</nav>`;
  document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => go(b.dataset.t));
  go(S.tab);
}
function banner() {
  const s = S.sub; if (!s) return '';
  if (s.days_left < 0) return `<div class="banner">⚠️ الاشتراك منتهي — فترة سماح ${s.grace_days} أيام، جدّد قبل ما يتوقف.</div>`;
  if (s.days_left <= 7) return `<div class="banner">⏳ الاشتراك هينتهي بعد ${s.days_left} يوم${s.status === 'trial' ? ' (فترة تجريبية)' : ''}.</div>`;
  return '';
}
async function go(tab) {
  S.tab = tab;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
  const v = $('#view'); v.innerHTML = '<p class="empty">جاري التحميل…</p>';
  const titles = { today: 'زيارات اليوم', clients: 'العملاء', plans: 'الخطط', stats: 'الإحصائيات', team: 'الفريق', me: 'حسابي' };
  $('#ttl').textContent = titles[tab];
  try {
    await ({ today: vToday, clients: vClients, plans: vPlans, stats: vStats, team: vTeam, me: vMe }[tab])(v);
  } catch (e) {
    v.innerHTML = `<div class="card">${esc(errMsg(e))}</div>`;
    if (/subscription|JWT|permission/i.test(String(e.message))) loadMe();
  }
}

/* ---------- العملاء (مشترك) ---------- */
async function loadClients(force) {
  if (S.clients && !force) return S.clients;
  const all = []; let from = 0;
  for (;;) {
    const { data, error } = await sb.from('clients').select('*').order('name').range(from, from + 999);
    if (error) throw error;
    all.push(...data); if (data.length < 1000) break; from += 1000;
  }
  return (S.clients = all);
}
const mine = (c) => c.owner_id === S.me.id;

/* ---------- اليوم ---------- */
async function vToday(v) {
  const d = today();
  const [{ data: visits, error }, { data: rep }] = await Promise.all([
    sb.from('visits').select('*').eq('user_id', S.me.id).eq('visit_date', d).order('created_at'),
    sb.from('daily_reports').select('*').eq('user_id', S.me.id).eq('report_date', d).maybeSingle()
  ]);
  if (error) throw error;
  const text = rep?.summary || composeReport(d, visits);
  v.innerHTML = `
    ${banner()}
    <div class="row" style="margin-bottom:12px">
      <div class="grow"><b>${new Date(d + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</b>
      <div class="muted">${visits.length} زيارة اليوم</div></div>
      <button class="btn" id="addv">+ زيارة</button>
    </div>
    <div class="card">
      ${visits.length ? visits.map((x) => `
        <div class="item"><div class="ic">${TICON[x.client_type] || '📍'}</div>
          <div class="grow"><b>${esc(x.client_name || '—')}</b>
            <div class="muted">${esc(x.outcome || '')}${x.notes ? ' • ' + esc(x.notes) : ''}</div></div>
          <button class="btn sec sm" data-del="${x.id}">حذف</button></div>`).join('')
        : '<div class="empty">لسه مفيش زيارات النهاردة</div>'}
    </div>
    <div class="card"><h3>تقرير اليوم ${rep ? '<span class="chip ok">اتبعت</span>' : ''}</h3>
      <textarea id="rep" style="min-height:200px">${esc(text)}</textarea>
      <div class="row" style="margin-top:8px">
        <button class="btn grow" id="sendrep">${rep ? 'تحديث التقرير' : 'إرسال التقرير'}</button>
        <button class="btn sec" id="regen">توليد</button>
        <button class="btn sec" id="cprep">نسخ</button>
      </div>
    </div>`;
  $('#addv').onclick = () => visitModal();
  v.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => run(b, async () => {
    if (!confirm('حذف الزيارة؟')) return;
    const { error } = await sb.from('visits').delete().eq('id', b.dataset.del); if (error) throw error; go('today');
  }));
  $('#regen').onclick = () => { $('#rep').value = composeReport(d, visits); };
  $('#cprep').onclick = async () => { try { await navigator.clipboard.writeText($('#rep').value); toast('تم النسخ'); } catch (_) { toast('مقدرتش أنسخ'); } };
  $('#sendrep').onclick = (e) => run(e.target, async () => {
    const { error } = await sb.from('daily_reports').upsert({
      company_id: S.me.company_id, user_id: S.me.id, report_date: d, summary: $('#rep').value, visits_count: visits.length, submitted_at: new Date().toISOString()
    }, { onConflict: 'user_id,report_date' });
    if (error) throw error; toast('تم إرسال التقرير ✔'); go('today');
  });
}
function composeReport(d, visits) {
  const day = new Date(d + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  let t = `تقرير زيارات ${day}\nالمندوب: ${S.me.full_name}\nعدد الزيارات: ${visits.length}\n`;
  const groups = {};
  visits.forEach((x) => { (groups[x.client_type || 'other'] = groups[x.client_type || 'other'] || []).push(x); });
  Object.keys(groups).forEach((k) => {
    t += `\n${TICON[k] || '📍'} ${TYPES[k] || 'أخرى'} (${groups[k].length}):\n`;
    groups[k].forEach((x, i) => { t += `${i + 1}- ${x.client_name || ''}${x.outcome ? ' — ' + x.outcome : ''}${x.notes ? ' — ' + x.notes : ''}\n`; });
  });
  return t.trim();
}
async function visitModal(prefClient) {
  const clients = (await loadClients()).filter(mine);
  modal(`
    <h3>زيارة جديدة</h3>
    <label>العميل</label>
    <input id="v_q" placeholder="ابحث بالاسم…" autocomplete="off">
    <select id="v_c" size="5" style="margin-top:6px;height:auto"></select>
    <label>أو اسم يدوي</label><input id="v_n" placeholder="لو مش في القائمة">
    <label>نوع العميل (للزيارة اليدوي)</label>
    <select id="v_t">${Object.entries(TYPES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
    <label>النتيجة</label>
    <select id="v_o">${OUTCOMES.map((o) => `<option>${o}</option>`).join('')}</select>
    <label>ملاحظات</label><textarea id="v_notes"></textarea>
    <label>الزيارة الجاية (اختياري)</label><input id="v_next" type="date">
    <label class="row" style="gap:8px"><input type="checkbox" id="v_loc" style="width:auto" checked> تسجيل موقعي</label>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="v_save">حفظ</button><button class="btn sec" onclick="document.getElementById('modal').remove()">إلغاء</button></div>`);
  const fill = () => {
    const q = val('v_q').toLowerCase();
    $('#v_c').innerHTML = clients.filter((c) => !q || c.name.toLowerCase().includes(q)).slice(0, 80)
      .map((c) => `<option value="${c.id}" ${prefClient === c.id ? 'selected' : ''}>${TICON[c.type]} ${esc(c.name)}${c.city ? ' — ' + esc(c.city) : ''}</option>`).join('');
  };
  fill(); $('#v_q').oninput = fill;
  $('#v_save').onclick = (e) => run(e.target, async () => {
    const cid = $('#v_c').value; const c = clients.find((x) => x.id === cid);
    const manual = val('v_n');
    if (!manual && !c) throw new Error('اختار عميل أو اكتب الاسم');
    const row = {
      company_id: S.me.company_id, user_id: S.me.id,
      client_id: manual ? null : c.id, client_name: manual || c.name, client_type: manual ? val('v_t') : c.type,
      visit_date: today(), visit_time: new Date().toTimeString().slice(0, 8),
      outcome: val('v_o'), notes: val('v_notes') || null, next_visit_date: val('v_next') || null
    };
    if ($('#v_loc').checked) { try { const p = await getPos(); row.lat = p.latitude; row.lng = p.longitude; } catch (er) { toast(er.message); } }
    const { error } = await sb.from('visits').insert(row); if (error) throw error;
    closeModal(); toast('تم حفظ الزيارة ✔'); go('today');
  });
}

/* ---------- العملاء ---------- */
async function vClients(v) {
  const list = await loadClients();
  const ownerNames = {};
  if (isMgr()) { const { data } = await sb.from('profiles').select('id,full_name'); (data || []).forEach((p) => ownerNames[p.id] = p.full_name); }
  const draw = () => {
    const q = S.q.toLowerCase();
    const rows = list.filter((c) => (S.clientFilter === 'all' || c.type === S.clientFilter)
      && (!q || (c.name + ' ' + (c.city || '') + ' ' + (c.area || '') + ' ' + (c.specialty || '') + ' ' + (c.governorate || '')).toLowerCase().includes(q)));
    $('#cl').innerHTML = rows.length ? rows.slice(0, 200).map((c) => `
      <div class="item" data-id="${c.id}"><div class="ic">${TICON[c.type]}</div>
        <div class="grow"><b>${esc(c.name)}</b>
          <div class="muted">${[c.specialty, c.governorate, c.city, c.area].filter(Boolean).map(esc).join(' • ')}${!mine(c) ? ' • 👤 ' + esc(ownerNames[c.owner_id] || '') : ''}</div></div>
        ${c.phone ? `<a class="btn sec sm" href="tel:${esc(c.phone)}" onclick="event.stopPropagation()">📞</a>` : ''}
        ${mine(c) ? `<button class="btn sm" data-visit="${c.id}">زيارة</button>` : ''}</div>`).join('')
      + (rows.length > 200 ? `<div class="empty">عرض أول 200 من ${rows.length} — استخدم البحث</div>` : '')
      : '<div class="empty">مفيش عملاء</div>';
    $('#cl').querySelectorAll('.item').forEach((it) => it.onclick = () => { const c = list.find((x) => x.id === it.dataset.id); if (mine(c)) clientModal(c); });
    $('#cl').querySelectorAll('[data-visit]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); visitModal(b.dataset.visit); });
  };
  v.innerHTML = `
    ${banner()}
    <div class="row" style="margin-bottom:10px"><input id="cq" placeholder="🔍 بحث…" value="${esc(S.q)}" class="grow">
      <button class="btn" id="addc">+ عميل</button></div>
    <div class="row" style="margin-bottom:10px"><button class="btn sec sm grow" id="xl">📥 رفع إكسيل</button></div>
    <div class="seg">${[['all', 'الكل'], ...Object.entries(TYPES)].map(([k, n]) => `<button data-f="${k}" class="${S.clientFilter === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="card" id="cl"></div>`;
  $('#cq').oninput = (e) => { S.q = e.target.value; draw(); };
  v.querySelectorAll('.seg button').forEach((b) => b.onclick = () => { S.clientFilter = b.dataset.f; v.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b)); draw(); });
  $('#addc').onclick = () => clientModal();
  $('#xl').onclick = excelModal;
  draw();
}
function clientModal(c) {
  c = c || {};
  modal(`
    <h3>${c.id ? 'تعديل عميل' : 'عميل جديد'}</h3>
    <label>النوع</label><select id="c_t">${Object.entries(TYPES).map(([k, n]) => `<option value="${k}" ${c.type === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label>الاسم</label><input id="c_n" value="${esc(c.name)}">
    <label>التخصص</label><input id="c_s" value="${esc(c.specialty)}">
    <div class="row"><div class="grow"><label>المحافظة</label><input id="c_g" value="${esc(c.governorate)}"></div>
      <div class="grow"><label>المدينة</label><input id="c_ci" value="${esc(c.city)}"></div></div>
    <label>المنطقة</label><input id="c_a" value="${esc(c.area)}">
    <label>العنوان</label><input id="c_ad" value="${esc(c.address)}">
    <div class="row"><div class="grow"><label>التليفون</label><input id="c_p" value="${esc(c.phone)}" inputmode="tel" dir="ltr"></div>
      <div class="grow"><label>الفئة</label><input id="c_cl" value="${esc(c.class)}" placeholder="A / B / C"></div></div>
    <label>ملاحظات</label><textarea id="c_no">${esc(c.notes)}</textarea>
    <div class="muted" id="c_loc">${c.lat ? '📍 الموقع محفوظ' : 'الموقع غير محدد'}</div>
    <button class="btn sec sm" id="c_gps" style="margin-top:6px">📍 تحديد موقعي الحالي للعميل</button>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="c_save">حفظ</button>
      ${c.id ? '<button class="btn bad" id="c_del">حذف</button>' : ''}<button class="btn sec" onclick="document.getElementById('modal').remove()">إلغاء</button></div>`);
  let lat = c.lat || null, lng = c.lng || null;
  $('#c_gps').onclick = (e) => run(e.target, async () => { const p = await getPos(); lat = p.latitude; lng = p.longitude; $('#c_loc').textContent = '📍 تم تحديد الموقع'; });
  $('#c_save').onclick = (e) => run(e.target, async () => {
    if (!val('c_n')) throw new Error('اكتب الاسم');
    const row = { type: val('c_t'), name: val('c_n'), specialty: val('c_s') || null, governorate: val('c_g') || null, city: val('c_ci') || null,
      area: val('c_a') || null, address: val('c_ad') || null, phone: val('c_p') || null, class: val('c_cl') || null, notes: val('c_no') || null, lat, lng };
    const q = c.id ? sb.from('clients').update(row).eq('id', c.id)
                   : sb.from('clients').insert({ ...row, company_id: S.me.company_id, owner_id: S.me.id });
    const { error } = await q; if (error) throw error;
    closeModal(); S.clients = null; toast('تم الحفظ ✔'); go('clients');
  });
  const del = $('#c_del');
  if (del) del.onclick = (e) => run(e.target, async () => {
    if (!confirm('حذف العميل؟')) return;
    const { error } = await sb.from('clients').delete().eq('id', c.id); if (error) throw error;
    closeModal(); S.clients = null; go('clients');
  });
}

/* رفع إكسيل */
function loadXlsx() {
  return new Promise((res, rej) => {
    if (window.XLSX) return res(window.XLSX);
    const load = (src, fail) => { const s = document.createElement('script'); s.src = src; s.onload = () => res(window.XLSX); s.onerror = fail; document.head.appendChild(s); };
    load('vendor/xlsx.full.min.js', () => load('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', () => rej(new Error('مقدرتش أحمّل مكتبة الإكسيل'))));
  });
}
const HDR = {
  name: ['الاسم', 'اسم', 'name', 'الدكتور', 'اسم الدكتور', 'اسم العميل', 'الصيدلية', 'اسم الصيدلية', 'المستشفى', 'اسم المستشفى'],
  specialty: ['التخصص', 'specialty', 'speciality'], city: ['المدينة', 'city', 'المركز'], area: ['المنطقة', 'area', 'الحي'],
  address: ['العنوان', 'address'], phone: ['التليفون', 'الهاتف', 'الموبايل', 'رقم التليفون', 'phone', 'mobile', 'تليفون'],
  class: ['الفئة', 'class', 'category', 'التصنيف']
};
function excelModal() {
  modal(`
    <h3>رفع عملاء من إكسيل</h3>
    <p class="muted">أول صف = العناوين (الاسم، التخصص، المدينة، المنطقة، العنوان، التليفون، الفئة). الاسم إجباري.</p>
    <label>النوع</label><select id="x_t">${Object.entries(TYPES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
    <label>المحافظة</label><input id="x_g" placeholder="مثال: القاهرة">
    <label>الملف</label><input id="x_f" type="file" accept=".xlsx,.xls,.csv">
    <div id="x_s" class="muted" style="margin-top:8px"></div>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="x_go">رفع</button><button class="btn sec" onclick="document.getElementById('modal').remove()">إلغاء</button></div>`);
  $('#x_go').onclick = (e) => run(e.target, async () => {
    const f = $('#x_f').files[0]; if (!f) throw new Error('اختار ملف');
    if (!val('x_g')) throw new Error('اكتب المحافظة');
    const X = await loadXlsx();
    const wb = X.read(await f.arrayBuffer(), { type: 'array' });
    const rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
    const pick = (r, keys) => { for (const k of Object.keys(r)) if (keys.includes(String(k).trim().toLowerCase()) || keys.includes(String(k).trim())) return String(r[k]).trim(); return ''; };
    const type = val('x_t'), gov = val('x_g');
    const out = rows.map((r) => ({
      company_id: S.me.company_id, owner_id: S.me.id, type, governorate: gov, name: pick(r, HDR.name),
      specialty: pick(r, HDR.specialty) || null, city: pick(r, HDR.city) || null, area: pick(r, HDR.area) || null,
      address: pick(r, HDR.address) || null, phone: pick(r, HDR.phone) || null, class: pick(r, HDR.class) || null
    })).filter((r) => r.name);
    if (!out.length) throw new Error('مفيش صفوف فيها اسم — راجع عناوين الأعمدة');
    for (let i = 0; i < out.length; i += 200) {
      $('#x_s').textContent = `جاري الرفع… ${Math.min(i + 200, out.length)} / ${out.length}`;
      const { error } = await sb.from('clients').insert(out.slice(i, i + 200)); if (error) throw error;
    }
    closeModal(); S.clients = null; toast(`تم رفع ${out.length} عميل ✔`); go('clients');
  });
}

/* ---------- الخطط ---------- */
async function vPlans(v) {
  const from = today();
  const { data, error } = await sb.from('visit_plans').select('*').gte('planned_date', addDays(from, -7)).order('planned_date');
  if (error) throw error;
  const names = {};
  if (isMgr()) { const { data: ps } = await sb.from('profiles').select('id,full_name'); (ps || []).forEach((p) => names[p.id] = p.full_name); }
  const myPlans = data.filter((p) => p.user_id === S.me.id);
  const pend = data.filter((p) => p.user_id !== S.me.id && p.status === 'pending');
  const card = (p, mgr) => `
    <div class="item"><div class="ic">${TICON[p.client_type] || '📍'}</div>
      <div class="grow"><b>${esc(p.client_name || '—')}</b>
        <div class="muted">${fmtDate(p.planned_date)} • ${PERIOD[p.period]}${mgr ? ' • 👤 ' + esc(names[p.user_id] || '') : ''}${p.manager_note ? ' • ' + esc(p.manager_note) : ''}</div></div>
      ${mgr ? `<button class="btn ok sm" data-d="approved" data-id="${p.id}">✔</button><button class="btn bad sm" data-d="rejected" data-id="${p.id}">✖</button>`
            : `<span class="chip ${PSTAT[p.status][1]}">${PSTAT[p.status][0]}</span>${p.status === 'pending' ? `<button class="btn sec sm" data-x="${p.id}">حذف</button>` : ''}`}
    </div>`;
  v.innerHTML = `
    ${banner()}
    ${pend.length ? `<div class="card"><h3>خطط بانتظار موافقتك (${pend.length})</h3>${pend.map((p) => card(p, true)).join('')}</div>` : ''}
    <div class="row" style="margin-bottom:10px"><b class="grow">خططي</b><button class="btn" id="addp">+ خطة</button></div>
    <div class="card">${myPlans.length ? myPlans.map((p) => card(p, false)).join('') : '<div class="empty">مفيش خطط</div>'}</div>`;
  $('#addp').onclick = planModal;
  v.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => run(b, async () => {
    const note = b.dataset.d === 'rejected' ? (prompt('سبب الرفض (اختياري)') || null) : null;
    const { error } = await sb.rpc('decide_plan', { p_id: b.dataset.id, p_status: b.dataset.d, p_note: note }); if (error) throw error; go('plans');
  }));
  v.querySelectorAll('[data-x]').forEach((b) => b.onclick = () => run(b, async () => {
    const { error } = await sb.from('visit_plans').delete().eq('id', b.dataset.x); if (error) throw error; go('plans');
  }));
}
async function planModal() {
  const clients = (await loadClients()).filter(mine);
  modal(`
    <h3>خطة زيارة</h3>
    <label>العميل</label><input id="p_q" placeholder="ابحث…"><select id="p_c" size="5" style="margin-top:6px;height:auto"></select>
    <label>التاريخ</label><input id="p_d" type="date" value="${addDays(today(), 1)}">
    <label>النوع</label><select id="p_p"><option value="daily">يومية</option><option value="weekly">أسبوعية</option><option value="monthly">شهرية</option></select>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="p_save">حفظ</button><button class="btn sec" onclick="document.getElementById('modal').remove()">إلغاء</button></div>`);
  const fill = () => { const q = val('p_q').toLowerCase();
    $('#p_c').innerHTML = clients.filter((c) => !q || c.name.toLowerCase().includes(q)).slice(0, 80).map((c) => `<option value="${c.id}">${TICON[c.type]} ${esc(c.name)}</option>`).join(''); };
  fill(); $('#p_q').oninput = fill;
  $('#p_save').onclick = (e) => run(e.target, async () => {
    const c = clients.find((x) => x.id === $('#p_c').value); if (!c) throw new Error('اختار عميل');
    if (!val('p_d')) throw new Error('اختار التاريخ');
    const { error } = await sb.from('visit_plans').insert({ company_id: S.me.company_id, user_id: S.me.id, client_id: c.id, client_name: c.name,
      client_type: c.type, planned_date: val('p_d'), period: val('p_p'), status: 'pending' });
    if (error) throw error; closeModal(); toast('اتبعتت للموافقة ✔'); go('plans');
  });
}

/* ---------- الإحصائيات ---------- */
async function vStats(v) {
  const t = today();
  const ranges = { day: ['اليوم', t, t], week: ['الأسبوع', addDays(t, -6), t], month: ['الشهر', addDays(t, -29), t] };
  const key = S.statRange || 'week'; const [, f, to] = ranges[key];
  const { data, error } = await sb.rpc('team_stats', { p_from: f, p_to: to }); if (error) throw error;
  const sum = (k) => data.reduce((a, r) => a + Number(r[k] || 0), 0);
  const max = Math.max(1, ...data.map((r) => Number(r.n_visits)));
  v.innerHTML = `
    ${banner()}
    <div class="seg">${Object.entries(ranges).map(([k, r]) => `<button data-r="${k}" class="${k === key ? 'on' : ''}">${r[0]}</button>`).join('')}</div>
    <div class="card"><div class="stat">
      <div><b>${sum('n_visits')}</b><span class="muted">زيارات</span></div>
      <div><b>${sum('n_doctors')}</b><span class="muted">أطباء</span></div>
      <div><b>${sum('n_pharmacies')}</b><span class="muted">صيدليات</span></div>
      <div><b>${sum('n_hospitals')}</b><span class="muted">مستشفيات</span></div>
      <div><b>${sum('n_warehouses')}</b><span class="muted">مخازن</span></div>
      <div><b>${sum('n_reports')}</b><span class="muted">تقارير</span></div></div></div>
    ${data.length > 1 ? `<div class="card"><h3>الأداء</h3>${data.map((r) => `
      <div style="margin-bottom:10px"><div class="row"><span class="grow">${esc(r.name)} <span class="muted">${ROLES[r.role_key] || ''}</span></span><b>${r.n_visits}</b></div>
      <div class="bar"><i style="width:${(Number(r.n_visits) / max) * 100}%"></i></div></div>`).join('')}</div>` : ''}`;
  v.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { S.statRange = b.dataset.r; vStats(v); });
}

/* ---------- الفريق ---------- */
async function vTeam(v) {
  const { data: people, error } = await sb.from('profiles').select('*').order('created_at'); if (error) throw error;
  const byId = Object.fromEntries(people.map((p) => [p.id, p]));
  const others = people.filter((p) => p.id !== S.me.id).sort((a, b) => RANK[b.role] - RANK[a.role]);
  v.innerHTML = `
    ${banner()}
    <div class="row" style="margin-bottom:10px"><b class="grow">فريقي (${others.length})</b><button class="btn" id="inv">+ دعوة</button></div>
    <div class="card">${others.length ? others.map((p) => `
      <div class="item"><div class="ic">👤</div>
        <div class="grow"><b>${esc(p.full_name)}</b><div class="muted">${ROLES[p.role]} • يتبع: ${esc(byId[p.parent_id]?.full_name || '—')}</div></div>
        ${p.active ? '' : '<span class="chip bad">موقوف</span>'}
        <button class="btn sec sm" data-v="${p.id}">زياراته</button>
        <button class="btn sec sm" data-m="${p.id}">⚙️</button></div>`).join('') : '<div class="empty">ادعُ أول عضو في فريقك</div>'}</div>`;
  $('#inv').onclick = () => inviteModal(people);
  v.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => manageModal(byId[b.dataset.m], people));
  v.querySelectorAll('[data-v]').forEach((b) => b.onclick = () => userVisitsModal(byId[b.dataset.v]));
}
function inviteModal(people) {
  const roles = Object.keys(RANK).filter((r) => RANK[r] < rank());
  modal(`
    <h3>دعوة عضو جديد</h3>
    <label>الدور</label><select id="i_r">${roles.map((r) => `<option value="${r}">${ROLES[r]}</option>`).join('')}</select>
    <label>المدير المباشر</label><select id="i_p"></select>
    <div id="i_out"></div>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="i_go">إنشاء الكود</button><button class="btn sec" onclick="document.getElementById('modal').remove()">إغلاق</button></div>`);
  const fillP = () => {
    const r = RANK[val('i_r')];
    $('#i_p').innerHTML = people.filter((p) => p.active && RANK[p.role] > r).map((p) => `<option value="${p.id}" ${p.id === S.me.id ? 'selected' : ''}>${esc(p.full_name)} — ${ROLES[p.role]}</option>`).join('');
  };
  fillP(); $('#i_r').onchange = fillP;
  $('#i_go').onclick = (e) => run(e.target, async () => {
    const { data, error } = await sb.rpc('create_invite', { p_role: val('i_r'), p_parent: $('#i_p').value || null }); if (error) throw error;
    $('#i_out').innerHTML = `<div class="card" style="text-align:center;margin-top:12px"><div class="muted">كود الدعوة (صالح 14 يوم، استخدام مرة واحدة)</div>
      <div style="font-size:30px;letter-spacing:4px;font-weight:700;margin:6px 0" dir="ltr">${data}</div>
      <button class="btn sm" id="i_cp">نسخ الكود</button></div>`;
    $('#i_cp').onclick = async () => { try { await navigator.clipboard.writeText(data); toast('تم النسخ'); } catch (_) {} };
  });
}
function manageModal(p, people) {
  const roles = Object.keys(RANK).filter((r) => RANK[r] < rank());
  modal(`
    <h3>${esc(p.full_name)}</h3>
    <label>الدور</label><select id="m_r">${roles.map((r) => `<option value="${r}" ${p.role === r ? 'selected' : ''}>${ROLES[r]}</option>`).join('')}</select>
    <label>المدير المباشر</label><select id="m_p"></select>
    <label class="row" style="gap:8px"><input type="checkbox" id="m_a" style="width:auto" ${p.active ? 'checked' : ''}> مفعّل</label>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="m_go">حفظ</button><button class="btn sec" onclick="document.getElementById('modal').remove()">إلغاء</button></div>`);
  const fillP = () => {
    const r = RANK[val('m_r')];
    $('#m_p').innerHTML = people.filter((x) => x.active && x.id !== p.id && RANK[x.role] > r)
      .map((x) => `<option value="${x.id}" ${x.id === p.parent_id ? 'selected' : ''}>${esc(x.full_name)} — ${ROLES[x.role]}</option>`).join('');
  };
  fillP(); $('#m_r').onchange = fillP;
  $('#m_go').onclick = (e) => run(e.target, async () => {
    const { error } = await sb.rpc('manage_user', { p_user: p.id, p_role: val('m_r'), p_parent: $('#m_p').value || null, p_active: $('#m_a').checked });
    if (error) throw error; closeModal(); go('team');
  });
}
async function userVisitsModal(p) {
  const { data, error } = await sb.from('visits').select('*').eq('user_id', p.id).gte('visit_date', addDays(today(), -14)).order('visit_date', { ascending: false }).order('created_at', { ascending: false });
  if (error) return toast(errMsg(error));
  const { data: reps } = await sb.from('daily_reports').select('*').eq('user_id', p.id).order('report_date', { ascending: false }).limit(1);
  modal(`<h3>زيارات ${esc(p.full_name)} (آخر 14 يوم)</h3>
    ${reps && reps[0] ? `<div class="card"><b>آخر تقرير — ${fmtDate(reps[0].report_date)}</b><pre style="white-space:pre-wrap;font:inherit;margin:6px 0 0">${esc(reps[0].summary)}</pre></div>` : ''}
    <div class="card">${data.length ? data.map((x) => `<div class="item"><div class="ic">${TICON[x.client_type] || '📍'}</div>
      <div class="grow"><b>${esc(x.client_name || '')}</b><div class="muted">${fmtDate(x.visit_date)} • ${esc(x.outcome || '')}${x.notes ? ' • ' + esc(x.notes) : ''}</div></div>
      ${x.lat ? `<a class="btn sec sm" target="_blank" href="https://maps.google.com/?q=${x.lat},${x.lng}">📍</a>` : ''}</div>`).join('') : '<div class="empty">مفيش زيارات</div>'}</div>
    <button class="btn sec block" onclick="document.getElementById('modal').remove()">إغلاق</button>`);
}

/* ---------- حسابي ---------- */
async function vMe(v) {
  const { data: sub } = await sb.rpc('my_subscription'); S.sub = sub || S.sub;
  const s = S.sub;
  let extra = '', openReq = null;
  if (S.me.role === 'business_unit') {
    const [{ data: plans }, { data: pays }, req] = await Promise.all([
      sb.from('plans').select('*').eq('active', true).order('sort'),
      sb.from('payments').select('*').order('created_at', { ascending: false }).limit(10),
      window.ECRM_PAY.openRequest()]);
    openReq = req;
    extra = (await window.ECRM_PAY.statusHtml(req)) + `<div class="card"><h3>تجديد / تغيير الباقة</h3>${(plans || []).map((p) => `
      <div class="item"><div class="grow"><b>${esc(p.name)}</b><div class="muted">${p.months} شهر${p.max_users ? ' • حتى ' + p.max_users + ' مستخدم' : ''}</div></div>
      <b>${Number(p.price).toLocaleString('ar-EG')} ج.م</b>
      <button class="btn sm" data-plan="${p.id}">اشتراك</button></div>`).join('')}
      <p class="muted">اختار الباقة وطريقة الدفع، وبعد التحويل بتأكد عبر واتساب ويتم التفعيل.</p></div>
      ${pays && pays.length ? `<div class="card"><h3>سجل المدفوعات</h3>${pays.map((x) => `<div class="item"><div class="grow"><b>${esc(x.plan_name || '')}</b>
      <div class="muted">${fmtDate(x.created_at)} → حتى ${fmtDate(x.period_end)}</div></div><b>${Number(x.amount).toLocaleString('ar-EG')}</b></div>`).join('')}</div>` : ''}`;
  }
  v.innerHTML = `
    <div class="card"><h3>${esc(S.me.full_name)}</h3>
      <div class="muted">${ROLES[S.me.role]} • ${esc(S.me.email || '')}</div></div>
    <div class="card"><h3>اشتراك ${esc(s.company_name)}</h3>
      <div class="row wrap"><span class="chip ${s.status === 'active' ? 'ok' : s.status === 'trial' ? 'warn' : 'bad'}">${s.status === 'active' ? 'نشط' : s.status === 'trial' ? 'تجريبي' : 'موقوف'}</span>
      ${s.plan_name ? `<span class="chip">${esc(s.plan_name)}</span>` : ''}</div>
      <p style="margin:8px 0 0">ينتهي: <b>${fmtDate(s.expires_at)}</b> <span class="muted">(${s.days_left >= 0 ? 'باقي ' + s.days_left + ' يوم' : 'منتهي'})</span></p></div>
    ${extra}
    <button class="btn sec block" id="lo">تسجيل خروج</button>
    <p class="muted" style="text-align:center;margin-top:14px">E-CRM</p>`;
  $('#lo').onclick = logout;
  window.ECRM_PAY.bindStatus(openReq, () => vMe(v));
  v.querySelectorAll('[data-plan]').forEach((b) => b.onclick = () => window.ECRM_PAY.open(b.dataset.plan, () => vMe(v)));
}

window.ECRM_PAY.init({ sb, S, esc, toast, modal, closeModal, run, errMsg });
init();
})();
