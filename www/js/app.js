/* E-CRM — تطبيق متابعة زيارات المندوبين (متعدد الشركات) */
'use strict';

const C = window.ECRM_CONFIG || {};
const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storage: window.localStorage }
});
const $app = document.getElementById('app');

const ROLES = {
  rep: 'مندوب طبي', senior_rep: 'Senior Medical Rep', district_manager: 'District Manager', area_manager: 'Area Manager',
  line_manager: 'Line Manager', national_sales_manager: 'National Sales Manager', business_unit: 'Owner', hr: 'HR', product_manager: 'Product Manager'
};
const RANK = { rep: 1, senior_rep: 2, district_manager: 3, area_manager: 4, line_manager: 5, national_sales_manager: 6, business_unit: 7, hr: 7, product_manager: 1 };
const JOIN_ROLES = ['rep', 'senior_rep', 'district_manager', 'area_manager', 'line_manager', 'national_sales_manager', 'hr', 'product_manager'];
const BIG_ROLES = ['line_manager', 'national_sales_manager', 'hr', 'product_manager'];   // محتاجة تفعيل من Owner أو HR
const NO_MGR = ['business_unit', 'hr', 'product_manager'];                                // مالهمش مدير ويشوفوا كل الشركة
const NOT_MGR = ['hr', 'senior_rep', 'product_manager'];                                  // مينفعش حد يختارهم مدير
const TYPES = { doctor: 'طبيب', pharmacy: 'صيدلية', hospital: 'مستشفى', warehouse: 'مخزن' };
const TICON = { doctor: '🩺', pharmacy: '💊', hospital: '🏥', warehouse: '📦' };
const OUTCOMES = ['تمت الزيارة', 'طلبية', 'الدكتور مش موجود', 'مغلق', 'مؤجلة'];
const PSTAT = { draft: ['مسودة', ''], pending: ['في انتظار الاعتماد', 'warn'], approved: ['معتمدة', 'ok'], rejected: ['مرفوضة', 'bad'] };
const VTYPE = { single: ['فردية', 0], double: ['مزدوجة', 1], triple: ['ثلاثية', 2], fourth: ['رباعية', 3] };
const PERIOD = { daily: 'يومية', weekly: 'أسبوعية', monthly: 'شهرية' };

const S = { user: null, me: null, sub: null, skipMgr: false, rep: null, target: null, tab: 'today', clients: null, clientFilter: 'all', q: '' };

/* ---------- أدوات ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root) => (root || document).querySelector(sel);
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const rank = () => RANK[S.me?.role] || 0;
const isMgr = () => rank() >= 3 || S.me?.role === 'hr';
const isAdminRole = () => ['business_unit', 'hr'].includes(S.me?.role);
const isPM = () => S.me?.role === 'product_manager';
const canProducts = () => ['product_manager', 'business_unit', 'hr'].includes(S.me?.role);
const needMgr = () => !S.me.parent_id && !NO_MGR.includes(S.me.role);
const mgrOptions = (people, role, selfId, exceptId) => people.filter((x) => x.active && !x.pending && x.id !== exceptId
  && !NOT_MGR.includes(x.role) && RANK[x.role] > RANK[role]);
const rolesICanSet = () => JOIN_ROLES.filter((r) => S.me.role === 'business_unit' || (S.me.role === 'hr' ? r !== 'hr' : (RANK[r] < rank() && r !== 'product_manager')));

const ERR = {
  invalid_code: 'كود الدعوة غير صحيح أو مستخدم أو منتهي',
  user_limit: 'الشركة وصلت للحد الأقصى من المستخدمين في باقتها',
  already_registered: 'الحساب ده مسجل بالفعل',
  name_required: 'اكتب اسمك',
  subscription_inactive: 'اشتراك الشركة منتهي أو موقوف',
  not_allowed: 'غير مسموح',
  bad_parent: 'المدير المباشر غير مناسب',
  cannot_manage_self: 'مينفعش تعدل نفسك',
  has_team: 'عنده فريق تحته، مينفعش تنزّل رتبته',
  manager_locked: 'المدير اتحدد قبل كده. اطلب من الـ Owner أو الـ HR يعدّله',
  plan_locked: 'الخطة دي اتقرر فيها أو متقفلة، اسحبها الأول لو عايز تعدّلها',
  location_required: 'لازم تفتح الـ GPS عشان تسجل الزيارة',
  wrong_location: 'ده مش موقع العميل (أبعد من 300 متر). لو عنده مكان تاني ضيفه من بيانات العميل',
  bad_partners: 'عدد الزملاء مش مظبوط مع نوع الزيارة',
  bad_date: 'تاريخ الزيارة لازم يكون خلال آخر 7 أيام',
  too_many_locations: 'وصلت للحد الأقصى من المواقع للعميل',
  plan_empty: 'اختار عميل واحد على الأقل قبل الإرسال',
  bad_plan: 'الخطة فيها بيانات غلط (عميل مش بتاعك أو تاريخ برة المدة)',
  no_profile: 'حسابك مش مكتمل',
  edit_locked: 'التعديل متاح في نفس يوم تسجيل الزيارة بس',
  role_not_allowed: 'التسجيل بكود الانضمام للمندوب أو Senior بس. للوظايف الإدارية اطلب دعوة شخصية من الـ Owner أو HR',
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
/* زرار الرجوع في الموبايل: يقفل النافذة أو يرجع للشاشة اللي قبلها بدل ما يطلع من التطبيق */
let modalPushed = false, staleCount = 0, curSnap = '';
const snap = () => ({ tab: S.tab, cg: S.cg ?? null, cc: S.cc ?? null, target: S.target || null });
function navPush() {
  const s = JSON.stringify(snap()); if (s === curSnap) return;
  curSnap = s; try { history.pushState(snap(), ''); } catch (_) {}
}
function navInit() { curSnap = JSON.stringify(snap()); try { history.replaceState(snap(), ''); } catch (_) {} }
window.addEventListener('popstate', (e) => {
  const m = document.getElementById('modal');
  if (m) { m.remove(); modalPushed = false; return; }
  if (staleCount > 0) { staleCount--; history.back(); return; }
  const st = e.state;
  if (!S.me || !st || !st.tab) return;
  S.cg = st.cg; S.cc = st.cc; S.target = st.target;
  go(st.tab, true);
});
document.addEventListener('click', (e) => {
  const t = e.target.closest ? e.target.closest('[data-close],[data-reload]') : null;
  if (!t) return;
  if (t.hasAttribute('data-reload')) location.reload(); else closeModal();
});
/* سحب الشاشة لتحت للتحديث */
async function refreshApp() {
  if (!S.me) { location.reload(); return; }
  try { if (navigator.onLine) { const { data } = await sb.rpc('my_subscription'); if (data) S.sub = data; await flushQueue(true); } } catch (_) { /* أوفلاين */ }
  S.clients = null;
  try { await go(S.tab, true); toast('تم التحديث ✔'); } catch (e) { toast(errMsg(e)); }
}
(function pullToRefresh() {
  let y0 = null, dy = 0, ind = null, busy = false;
  const el = () => {
    if (ind) return ind;
    ind = document.createElement('div');
    ind.style.cssText = 'position:fixed;top:0;left:0;right:0;text-align:center;z-index:30;pointer-events:none;transform:translateY(-70px);padding-top:calc(env(safe-area-inset-top) + 8px)';
    ind.innerHTML = '<span style="display:inline-block;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:6px 14px;font-size:13px;color:var(--ink)"></span>';
    document.body.appendChild(ind); return ind;
  };
  const hide = () => { if (ind) { ind.style.transition = 'transform .2s'; ind.style.transform = 'translateY(-70px)'; } };
  document.addEventListener('touchstart', (e) => {
    y0 = null; dy = 0;
    if (busy || window.scrollY > 0 || !S.me || e.touches.length !== 1 || document.getElementById('modal')) return;
    if (e.target.closest && e.target.closest('input,textarea,select')) return;
    y0 = e.touches[0].clientY;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    dy = e.touches[0].clientY - y0;
    if (window.scrollY > 0) { y0 = null; hide(); return; }
    if (dy <= 0) return;
    const i = el(); i.style.transition = 'none';
    i.style.transform = 'translateY(' + (Math.min(dy * 0.45, 70) - 70) + 'px)';
    i.firstChild.textContent = dy > 90 ? '↑ سيب للتحديث' : '↓ اسحب للتحديث';
  }, { passive: true });
  document.addEventListener('touchend', async () => {
    if (y0 === null) return;
    const go_ = dy > 90; y0 = null; dy = 0; hide();
    if (go_ && !busy) { busy = true; try { await refreshApp(); } finally { busy = false; } }
  }, { passive: true });
})();
function modal(html) {
  const old = $('#modal'); if (old) old.remove();
  const m = document.createElement('div'); m.className = 'modal'; m.id = 'modal';
  m.innerHTML = '<div>' + html + '</div>';
  m.addEventListener('click', (e) => { if (e.target === m) closeModal(); });
  document.body.appendChild(m);
  if (!modalPushed) { modalPushed = true; try { history.pushState({ m: 1 }, ''); } catch (_) {} }
}
function closeModal() {
  const m = $('#modal');
  if (m) { m.remove(); if (modalPushed) { modalPushed = false; staleCount++; } }
}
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
  sb.auth.onAuthStateChange((ev, sess) => { if (ev === 'SIGNED_OUT') { wipeCache(); S.user = null; S.me = null; S.skipMgr = false; S.rep = null; S.target = null; showAuth(); } });
  if (!S.user) return showAuth();
  await loadMe();
}

async function loadMe() {
  $app.innerHTML = '<div class="center"><img src="logo.svg" width="80" alt=""></div>';
  let me, offlineBoot = false;
  try {
    const r = await sb.from('profiles').select('*').eq('id', S.user.id).maybeSingle();
    if (r.error) throw r.error;
    me = r.data;
  } catch (e) {
    const c = safeGet('ecrm_me_' + S.user.id);
    if (!isNet(e) || !c) { $app.innerHTML = '<div class="center"><p>مفيش اتصال بالإنترنت</p><button class="btn" data-reload>إعادة المحاولة</button></div>'; return; }
    ({ me, sub: S.sub } = JSON.parse(c)); offlineBoot = true;
  }
  if (!me) {
    const pend = safeGet('ecrm_pending');
    if (pend) {
      try {
        const p = JSON.parse(pend);
        const { error } = await sb.rpc('redeem_invite', { p_code: p.code, p_name: p.name, p_role: p.role || null });
        if (!error) { safeDel('ecrm_pending'); return loadMe(); }
        toast(errMsg(error));
      } catch (_) { /* يكمل لشاشة الانضمام */ }
    }
    return showJoin();
  }
  S.me = me;
  let sub = S.sub;
  if (!offlineBoot) {
    ({ data: sub } = await sb.rpc('my_subscription'));
    S.sub = sub;
    safeSet('ecrm_me_' + S.user.id, JSON.stringify({ me, sub }));
  }
  if (me.pending) return showPending();
  if (!sub || !sub.is_active || !me.active) return showBlocked();
  if (needMgr() && !S.skipMgr) return showPickManager();
  S.clients = null;
  shell();
  updQ(); flushQueue();
}

/* حساب بانتظار التفعيل (الأدوار الكبيرة) */
async function showPending() {
  if (needMgr() && !S.skipMgr) return showPickManager();
  $app.innerHTML = `
  <div class="center"><div class="auth">
    <img class="logo" src="logo.svg" alt="">
    <h2>بانتظار التفعيل</h2>
    <p class="muted" style="text-align:center">${esc(S.sub?.company_name || '')}</p>
    <div class="card" style="text-align:center">حسابك (${esc(ROLES[S.me.role])}) محتاج تفعيل من الـ Owner أو الـ HR قبل ما تقدر تشتغل. هيتفعّل أول ما يوافقوا.</div>
    <button class="btn block" id="pd_re">تحديث</button>
    <button class="btn sec block" id="pd_out" style="margin-top:8px">تسجيل خروج</button>
  </div></div>`;
  $('#pd_re').onclick = loadMe; $('#pd_out').onclick = logout;
}

/* اختيار المدير المباشر */
async function showPickManager() {
  const { data: mgrs } = await sb.rpc('eligible_managers');
  const list = mgrs || [];
  $app.innerHTML = `
  <div class="center"><div class="auth">
    <img class="logo" src="logo.svg" alt="">
    <h2>اختار مديرك المباشر</h2>
    <p class="muted" style="text-align:center">خططك هتتبعت له عشان يوافق عليها.</p>
    <div class="card">
      ${list.length ? `<label>مديرك</label><select id="pm_s">${list.map((m) => `<option value="${m.id}">${esc(m.full_name)} — ${esc(ROLES[m.role])}</option>`).join('')}</select>
        <button class="btn block" style="margin-top:12px" id="pm_go">حفظ</button>`
        : '<div class="empty">مفيش مديرين متاحين لسه. تقدر تختار بعدين من "حسابي".</div>'}
    </div>
    <button class="btn sec block" id="pm_skip">لاحقًا</button>
  </div></div>`;
  $('#pm_skip').onclick = () => { S.skipMgr = true; loadMe(); };
  const go = $('#pm_go');
  if (go) go.onclick = (e) => run(e.target, async () => {
    const { error } = await sb.rpc('set_my_manager', { p_manager: $('#pm_s').value }); if (error) throw error;
    toast('تم اختيار المدير ✔'); await loadMe();
  });
}
function safeGet(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }
function safeDel(k) { try { localStorage.removeItem(k); } catch (_) {} }
/* عند تسجيل الخروج: مسح البيانات المحفوظة على الجهاز (القائمة والمنتجات والبروفايل). الزيارات غير المرفوعة بتفضل عشان ماتضيعش */
function wipeCache() {
  try { Object.keys(localStorage).filter((k) => /^ecrm_(cl|pr|me)_/.test(k) || k === 'ecrm_pending').forEach((k) => localStorage.removeItem(k)); } catch (_) {}
}

/* ---------- طابور الأوفلاين ---------- */
const qKey = () => 'ecrm_q_' + (S.user?.id || '');
function qGet() { try { return JSON.parse(safeGet(qKey()) || '[]'); } catch (_) { return []; } }
function qSet(a) { a.length ? safeSet(qKey(), JSON.stringify(a)) : safeDel(qKey()); }
const isNet = (e) => !e || (!e.code && /Failed to fetch|NetworkError|network|Load failed|fetch/i.test(String(e.message || e)));
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
let flushing = false;
async function flushQueue(quiet) {
  if (flushing || !S.me || !navigator.onLine) return 0;
  flushing = true; let sent = 0, dropped = 0;
  try {
    let q = qGet();
    for (const row of [...q]) {
      const { error } = await sb.from('visits').insert(row);
      if (error && isNet(error)) break;
      if (error && error.code !== '23505') { dropped++; toast(errMsg(error)); }
      else sent++;
      q = q.filter((x) => x.id !== row.id); qSet(q);
    }
  } finally { flushing = false; }
  if (sent) { S.clients = null; if (!quiet) toast('اترفع ' + sent + ' زيارة محفوظة ✔'); if (S.tab === 'today' && !$('#modal')) go('today'); }
  updQ();
  return sent;
}
function updQ() {
  const n = qGet().length; let b = $('#qbadge');
  if (!n) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('div'); b.id = 'qbadge'; b.className = 'banner'; b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:50;text-align:center;margin:0'; document.body.appendChild(b); }
  b.textContent = '⏳ ' + n + ' زيارة محفوظة على الموبايل — هتترفع لما النت يرجع';
}
window.addEventListener('online', () => flushQueue());
setInterval(() => flushQueue(true), 60000);

/* ---------- الدخول والتسجيل ---------- */
function showAuth(mode) {
  mode = mode || 'login';
  const su = mode === 'signup';
  $app.innerHTML = `
  <div class="center"><div class="auth">
    <img class="logo" src="logo.svg" alt="E-CRM">
    <h2>E-CRM</h2>
    <p class="muted" style="text-align:center;margin:0 0 14px">${su ? 'إنشاء حساب بكود الانضمام أو الدعوة من شركتك' : 'تسجيل الدخول'}</p>
    <div class="card">
      ${su ? `<label>الاسم</label><input id="a_name" autocomplete="name">
              <label>كود الانضمام / الدعوة</label><input id="a_code" autocapitalize="characters" style="text-transform:uppercase;letter-spacing:2px">
              <div id="a_co" class="muted" style="margin-top:4px"></div><div id="a_rolebox">${roleBoxHtml()}</div>` : ''}
      <label>الإيميل</label><input id="a_email" type="email" autocomplete="email" inputmode="email" dir="ltr">
      <label>كلمة السر</label><input id="a_pass" type="password" autocomplete="${su ? 'new-password' : 'current-password'}" dir="ltr">
      <button class="btn block" style="margin-top:14px" id="a_go">${su ? 'إنشاء الحساب' : 'دخول'}</button>
    </div>
    <button class="btn sec block" id="a_sw">${su ? 'عندي حساب — دخول' : 'معايا كود دعوة — حساب جديد'}</button>
  </div></div>`;
  $('#a_sw').onclick = () => showAuth(su ? 'login' : 'signup');
  if (su) {
    bindCode('a_code', 'a_co', 'a_rolebox');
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
    if (pass.length < 8) throw new Error('كلمة السر لازم 8 حروف على الأقل');
    const chk = await sb.rpc('check_invite', { p_code: code });
    if (!chk.data?.valid) throw new Error('invalid_code');
    const role = chk.data.kind === 'join' ? ($('#a_role')?.value || '') : null;
    if (chk.data.kind === 'join' && !role) { await showRoleBox('a_rolebox'); throw new Error('اختار وظيفتك'); }
    const { data, error } = await sb.auth.signUp({ email, password: pass });
    if (error) throw error;
    if (!data.session) {
      safeSet('ecrm_pending', JSON.stringify({ code, name, role }));
      toast('اتبعت لك إيميل تأكيد، أكده وبعدين سجل دخول');
      return showAuth('login');
    }
    S.user = data.user;
    const r = await sb.rpc('redeem_invite', { p_code: code, p_name: name, p_role: role });
    if (r.error) throw r.error;
    await loadMe();
  });
}

const SIGNUP_ROLES = ['rep', 'senior_rep'];   // كود الانضمام العام: مندوب أو Senior بس
const roleOpts = (list) => list.map((r) => `<option value="${r}">${esc(ROLES[r])}</option>`).join('');
function roleBoxHtml() {
  return `<label>وظيفتك</label><select id="a_role">${roleOpts(SIGNUP_ROLES)}</select>
    <div id="a_rnote" class="muted" style="margin-top:4px"></div>`;
}
async function showRoleBox(boxId) {
  const box = $('#' + boxId); if (!box || $('#a_role')) return;
  box.innerHTML = roleBoxHtml();
  const note = () => { $('#a_rnote').textContent = BIG_ROLES.includes($('#a_role').value) ? 'الوظيفة دي بتحتاج تفعيل من الـ Owner أو الـ HR قبل ما تشتغل.' : ''; };
  $('#a_role').onchange = note; note();
}
function roleNote() {
  const sel = $('#a_role'), n = $('#a_rnote'); if (!sel || !n) return;
  n.textContent = sel.disabled ? 'الوظيفة اتحددت من الدعوة.' : (BIG_ROLES.includes(sel.value) ? 'الوظيفة دي بتحتاج تفعيل من الـ Owner أو الـ HR قبل ما تشتغل.' : '');
}
function bindCode(codeId, coId, boxId) {
  const sel = $('#a_role'); if (sel) sel.onchange = roleNote; roleNote();
  $('#' + codeId).addEventListener('change', async () => {
    const { data } = await sb.rpc('check_invite', { p_code: val(codeId) });
    const r = $('#a_role');
    const reset = () => { if (r) { r.innerHTML = roleOpts(SIGNUP_ROLES); r.disabled = false; } };
    if (!data?.valid) { $('#' + coId).textContent = '✖ الكود غير صحيح'; reset(); roleNote(); return; }
    if (data.kind === 'join') { $('#' + coId).textContent = '✔ ' + data.company_name; reset(); }
    else { $('#' + coId).textContent = '✔ ' + data.company_name + ' — ' + (ROLES[data.role] || ''); if (r && data.role) { r.innerHTML = roleOpts([data.role]); r.value = data.role; r.disabled = true; } }
    roleNote();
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
      <label>كود الانضمام / الدعوة</label><input id="j_code" style="text-transform:uppercase;letter-spacing:2px">
      <div id="j_co" class="muted" style="margin-top:4px"></div><div id="a_rolebox">${roleBoxHtml()}</div>
      <button class="btn block" style="margin-top:14px" id="j_go">انضمام</button>
    </div>
    <button class="btn sec block" id="j_out">تسجيل خروج</button>
  </div></div>`;
  $('#j_out').onclick = logout;
  bindCode('j_code', 'j_co', 'a_rolebox');
  $('#j_go').onclick = (e) => run(e.target, async () => {
    const chk = await sb.rpc('check_invite', { p_code: val('j_code') });
    if (!chk.data?.valid) throw new Error('invalid_code');
    const role = chk.data.kind === 'join' ? ($('#a_role')?.value || '') : null;
    if (chk.data.kind === 'join' && !role) { await showRoleBox('a_rolebox'); throw new Error('اختار وظيفتك'); }
    const { error } = await sb.rpc('redeem_invite', { p_code: val('j_code'), p_name: val('j_name'), p_role: role });
    if (error) throw error;
    await loadMe();
  });
}
async function logout() { await sb.auth.signOut(); }

/* ---------- الاشتراك منتهي / موقوف ---------- */
async function showBlocked() {
  const sub = S.sub || {};
  const suspended = sub.status === 'suspended';
  const personOff = sub.company_active !== false && S.me && !S.me.active;
  const owner = S.me && S.me.role === 'business_unit' && !personOff;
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
    <h2>${personOff ? 'الحساب موقوف' : suspended ? 'الاشتراك موقوف' : 'انتهى الاشتراك'}</h2>
    <p class="muted" style="text-align:center">${esc(sub.company_name || '')}${sub.show && sub.expires_at && !personOff ? ' — انتهى في ' + fmtDate(sub.expires_at) : ''}</p>
    <div class="card" style="text-align:center">
      ${personOff ? 'حسابك موقوف. كلّم مديرك أو الـ HR.'
        : owner ? 'اختار الباقة وبعد الدفع هيتم التفعيل. بياناتك محفوظة ومش هتتمسح.'
        : 'اتواصل مع مدير الشركة. بيانات الشركة محفوظة.'}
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

