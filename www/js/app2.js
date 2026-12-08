'use strict';
/* ---------- الهيكل ---------- */
const IC = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  today: IC('<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-5.5h4V20"/>'),
  clients: IC('<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><path d="M16 5.2a3 3 0 0 1 0 5.6"/><path d="M18 14.8c1.8.7 3 2.4 3 5.2"/>'),
  plans: IC('<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/>'),
  stats: IC('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'),
  team: IC('<rect x="9" y="3" width="6" height="5" rx="1.2"/><rect x="3" y="16" width="6" height="5" rx="1.2"/><rect x="15" y="16" width="6" height="5" rx="1.2"/><path d="M12 8v4M6 16v-4h12v4"/>'),
  products: IC('<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>'),
  me: IC('<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>')
};
ICONS.pstats = ICONS.stats;
const TABS = () => isPM() ? [['products', 'المنتجات'], ['pstats', 'إحصائيات'], ['me', 'حسابي']]
  : isAdminRole() ? [['today', 'الرئيسية'], ['stats', 'إحصائيات'], ['team', 'الفريق'], ['me', 'حسابي']] : [
  ['today', 'الرئيسية'], ['clients', 'العملاء'], ['plans', 'الخطط'],
  ['stats', 'إحصائيات'], ...(isMgr() ? [['team', 'الفريق']] : []), ['me', 'حسابي']
];
function shell() {
  navInit();
  if (isPM() && !['products', 'pstats', 'me'].includes(S.tab)) S.tab = 'products';
  if (isAdminRole() && S.tab === 'clients') S.tab = 'today';
  $app.innerHTML = `
    <div class="topbar"><img src="logo.svg" alt=""><h1 id="ttl">E-CRM</h1><span class="chip">${esc(S.me.full_name)}</span></div>
    <div class="page" id="view"></div>
    <nav class="tabs">${TABS().map(([k, l]) => `<button data-t="${k}"><span>${ICONS[k]}</span><em>${l}</em></button>`).join('')}</nav>`;
  document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => go(b.dataset.t));
  go(S.tab);
}
function banner() {
  const s = S.sub; if (!s || !s.show || s.days_left == null) return '';
  if (s.days_left < 0) return `<div class="banner">⚠️ الاشتراك منتهي — فترة سماح ${s.grace_days} أيام، جدّد قبل ما يتوقف.</div>`;
  if (s.days_left <= 7) return `<div class="banner">⏳ الاشتراك هينتهي بعد ${s.days_left} يوم${s.status === 'trial' ? ' (فترة تجريبية)' : ''}.</div>`;
  return '';
}
async function go(tab, fromPop) {
  S.tab = tab; S.rep = null;
  if (fromPop) curSnap = JSON.stringify(snap()); else navPush();
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
  const v = $('#view'); v.innerHTML = '<p class="empty">جاري التحميل…</p>';
  const titles = { products: 'المنتجات', pstats: 'إحصائيات المنتجات', attendance: 'الحضور', today: 'زيارات اليوم', clients: 'العملاء', plans: 'الخطط', stats: 'الإحصائيات', team: 'الفريق', me: 'حسابي' };
  $('#ttl').textContent = (tab === 'today' && isAdminRole()) ? 'نظرة عامة' : titles[tab];
  try {
    await ({ products: vProducts, pstats: vPStats, attendance: vAttendance, today: vToday, clients: vClients, plans: vPlans, stats: vStats, team: vTeam, me: vMe }[tab])(v);
  } catch (e) {
    v.innerHTML = `<div class="card">${esc(errMsg(e))}</div>`;
    if (/subscription|JWT|permission/i.test(String(e.message))) loadMe();
  }
}

/* ---------- العملاء (مشترك) ---------- */
async function loadClients(force) {
  if (S.clients && !force) return S.clients;
  const all = []; let from = 0;
  try {
    for (;;) {
      const { data, error } = await sb.from('clients').select('*').order('name').range(from, from + 999);
      if (error) throw error;
      all.push(...data); if (data.length < 1000) break; from += 1000;
    }
  } catch (e) {
    const c = safeGet('ecrm_cl_' + S.me.id);
    if (isNet(e) && c) return (S.clients = JSON.parse(c));
    throw e;
  }
  safeSet('ecrm_cl_' + S.me.id, JSON.stringify(all));
  return (S.clients = all);
}
const mine = (c) => c.owner_id === S.me.id;

/* كارت خطة النهاردة (بيتستخدم أونلاين وأوفلاين) */
function planCardHtml(aplans, cmap, doneToday, d) {
  const todayPlans = (aplans || []).map((p) => ({ p, day: planDays(p).find((x) => x.date === d) })).filter((x) => x.day && x.day.ids.length);
  if (!todayPlans.length) return '';
  return `<div class="card"><h3>خطتي النهاردة</h3>${todayPlans.map(({ p, day }) => `
      <div style="margin-bottom:8px"><div class="muted">${PERIOD[p.period]}${day.time ? ' • بداية ' + esc(day.time) : ''} • اتزار ${day.ids.filter((id) => doneToday.has(id)).length} من ${day.ids.length}</div>
      <div class="row wrap" style="margin-top:6px">${day.ids.map((id) => { const c = cmap[id]; return c ? `<button class="btn ${doneToday.has(id) ? 'ok' : 'sec'} sm" data-pv="${id}">${doneToday.has(id) ? '✔ ' : ''}${esc(c.name)}</button>` : ''; }).join('')}</div></div>`).join('')}</div>`;
}
/* ---------- اليوم ---------- */
async function vToday(v) {
  if (isAdminRole()) return vOwnerHome(v);
  const d = today();
  const queued = qGet().filter((x) => x.visit_date === d);
  const offView = async () => {
    const clist = await loadClients().catch(() => []);
    let c = null; try { c = JSON.parse(safeGet('ecrm_today_' + S.me.id) || 'null'); } catch (_) { c = null; }
    if (c && c.d !== d) c = null;
    const cvisits = c ? c.visits : [], caplans = c ? c.aplans : [];
    const cmap = Object.fromEntries(clist.map((x) => [x.id, x]));
    const doneToday = new Set([...cvisits, ...queued].map((x) => x.client_id).filter(Boolean));
    v.innerHTML = `<div class="card"><b>أنت أوفلاين</b><div class="muted">تقدر تسجل زيارات وهتترفع لوحدها لما النت يرجع.</div></div>
      <div class="row" style="margin-bottom:12px"><div class="grow muted">${cvisits.length} زيارة اتسجلت + ${queued.length} محفوظة على الموبايل</div><button class="btn" id="addv">+ زيارة</button></div>
      ${planCardHtml(caplans, cmap, doneToday, d)}
      <div class="card">${queued.map((x) => `<div class="item"><div class="ic">⏳</div><div class="grow"><b>${esc(x.client_name || '—')}</b><div class="muted">${esc(x.outcome || '')} • في انتظار الرفع</div></div></div>`).join('')
        + cvisits.map((x) => `<div class="item"><div class="ic">${TICON[x.client_type] || '📍'}</div><div class="grow"><b>${esc(x.client_name || '—')}</b><div class="muted">${esc(x.outcome || '')}</div></div></div>`).join('')
        || '<div class="empty">لسه مفيش</div>'}</div>`;
    $('#addv').onclick = () => visitModal();
    v.querySelectorAll('[data-pv]').forEach((bt) => bt.onclick = () => visitModal(bt.dataset.pv));
  };
  if (!navigator.onLine) return offView();
  let res;
  try {
    res = await Promise.all([
      sb.from('visits').select('*').eq('user_id', S.me.id).eq('visit_date', d).order('created_at'),
      sb.from('daily_reports').select('*').eq('user_id', S.me.id).eq('report_date', d).maybeSingle(),
      sb.from('visit_plans').select('*').eq('user_id', S.me.id).eq('status', 'approved').lte('date_from', d).gte('date_to', d),
      loadClients()
    ]);
    if (res[0].error) throw res[0].error;
  } catch (e) {
    if (isNet(e)) return offView();   // الواي فاي/الداتا شغالة بس مفيش نت فعلي
    throw e;
  }
  const [{ data: visits }, { data: rep }, { data: aplans }, clist] = res;
  const cmap = Object.fromEntries(clist.map((c) => [c.id, c]));
  const doneToday = new Set(visits.map((x) => x.client_id).filter(Boolean));
  safeSet('ecrm_today_' + S.me.id, JSON.stringify({ d, visits, aplans: aplans || [] }));
  const text = rep?.summary || composeReport(d, visits);
  v.innerHTML = `
    ${banner()}
    <div class="row" style="margin-bottom:12px">
      <div class="grow"><b>${new Date(d + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</b>
      <div class="muted">${visits.length} زيارة اليوم${queued.length ? ' • ⏳ ' + queued.length + ' في انتظار الرفع' : ''}</div></div>
      <button class="btn" id="addv">+ زيارة</button>
    </div>
    ${planCardHtml(aplans, cmap, doneToday, d)}
    ${queued.length ? `<div class="card">${queued.map((x) => `<div class="item"><div class="ic">⏳</div><div class="grow"><b>${esc(x.client_name || '—')}</b><div class="muted">${esc(x.outcome || '')} • محفوظة على الموبايل، هتترفع لما النت يرجع</div></div></div>`).join('')}</div>` : ''}
    <div class="card">
      ${visits.length ? visits.map((x) => `
        <div class="item"><div class="ic">${TICON[x.client_type] || '📍'}</div>
          <div class="grow"><b>${esc(x.client_name || '—')}</b>
            <div class="muted">${esc(x.outcome || '')}${x.visit_type && x.visit_type !== 'single' ? ' • زيارة ' + VTYPE[x.visit_type][0] : ''}${x.notes ? ' • ' + esc(x.notes) : ''}${x.followup ? ' • متابعة: ' + esc(x.followup) : ''}</div></div>
          <button class="btn sec sm" data-edit="${x.id}">تعديل</button></div>`).join('')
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
  v.querySelectorAll('[data-pv]').forEach((b) => b.onclick = () => visitModal(b.dataset.pv));
  v.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => editVisitModal(visits.find((x) => x.id === b.dataset.edit)));
  $('#regen').onclick = () => { $('#rep').value = composeReport(d, visits); };
  $('#cprep').onclick = async () => { try { await navigator.clipboard.writeText($('#rep').value); toast('تم النسخ'); } catch (_) { toast('مقدرتش أنسخ'); } };
  $('#sendrep').onclick = (e) => run(e.target, async () => {
    const { error } = await sb.from('daily_reports').upsert({
      company_id: S.me.company_id, user_id: S.me.id, report_date: d, summary: $('#rep').value, visits_count: visits.length, submitted_at: new Date().toISOString()
    }, { onConflict: 'user_id,report_date' });
    if (error) throw error; toast('تم إرسال التقرير ✔'); go('today');
  });
}
/* الرئيسية للـ Owner: نظرة عامة على الشركة بدل زيارات اليوم والتقرير */
async function vOwnerHome(v) {
  const t = today(), from = addDays(t, -6);
  const [visits, people, pr] = await Promise.all([
    pageAll(() => sb.rpc('team_visits', { p_from: from, p_to: t })),
    pageAll(() => sb.from('profiles').select('id,full_name,role,active,pending').order('created_at')),
    sb.rpc('my_pending_approvals')
  ]);
  const byId = Object.fromEntries(people.map((p) => [p.id, p]));
  const field = people.filter((p) => p.active && !p.pending && !NO_MGR.includes(p.role));
  const tv = visits.filter((x) => x.visit_date === t);
  const started = new Set(tv.map((x) => x.user_id));
  const idle = field.filter((p) => !started.has(p.id));
  const pendUsers = people.filter((p) => p.pending).length, pendPlans = (pr.data || []).length;
  const days = []; for (let i = 6; i >= 0; i--) days.push(addDays(t, -i));
  const cnt = Object.fromEntries(days.map((d) => [d, 0])); visits.forEach((x) => { if (x.visit_date in cnt) cnt[x.visit_date]++; });
  const mx = Math.max(1, ...Object.values(cnt));
  const dn = (d) => new Date(d + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'short' });
  v.innerHTML = `
    ${banner()}
    <div style="margin-bottom:12px"><b>${new Date(t + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</b>
      <div class="muted">${esc(S.sub?.company_name || '')}</div></div>
    <div class="card"><div class="stat">
      <div><b>${tv.length}</b><span class="muted">زيارات النهاردة</span></div>
      <div><b>${started.size} / ${field.length}</b><span class="muted">اشتغلوا النهاردة</span></div>
      ${S.me.role === 'business_unit' ? `<div><b>${pendPlans}</b><span class="muted">خطط منتظرة اعتمادك</span></div>` : `<div><b>${field.length}</b><span class="muted">أعضاء الفريق</span></div>`}
      <div><b>${pendUsers}</b><span class="muted">بانتظار التفعيل</span></div></div></div>
    <div class="row wrap" style="margin-bottom:12px">
      <button class="btn sec sm" data-g="team">👥 الفريق</button><button class="btn sec sm" data-g="stats">📊 إحصائيات</button>
      ${S.me.role === 'business_unit' ? '<button class="btn sec sm" data-g="plans">📅 خطط للاعتماد</button>' : ''}<button class="btn sec sm" data-g="attendance">🕒 الحضور</button></div>
    <div class="card"><h3>آخر 7 أيام</h3><div style="display:flex;align-items:flex-end;gap:6px;height:90px">${days.map((d) => `<div style="flex:1;text-align:center"><div title="${cnt[d]}" style="background:var(--brand);border-radius:3px 3px 0 0;height:${Math.max(3, (cnt[d] / mx) * 70)}px"></div><div class="muted" style="font-size:11px">${cnt[d]}<br>${dn(d)}</div></div>`).join('')}</div></div>
    <div class="card"><h3>آخر زيارات النهاردة</h3>${tv.length ? tv.slice(0, 12).map((x) => `<div class="item"><div class="ic">${TICON[x.client_type] || '📍'}</div>
      <div class="grow"><b>${esc(x.client_name || '—')}</b><div class="muted">${esc(byId[x.user_id]?.full_name || '')}${x.visit_time ? ' • ' + x.visit_time.slice(0, 5) : ''} • ${esc(x.outcome || '')}</div></div></div>`).join('') : '<div class="empty">لسه مفيش زيارات النهاردة</div>'}</div>
    ${idle.length && field.length ? `<div class="card"><h3>ماسجلوش زيارات لسه (${idle.length})</h3><div class="muted">${idle.slice(0, 15).map((p) => esc(p.full_name)).join(' • ')}${idle.length > 15 ? ' …' : ''}</div></div>` : ''}`;
  v.querySelectorAll('[data-g]').forEach((b) => b.onclick = () => go(b.dataset.g));
}
function composeReport(d, visits) {
  const day = new Date(d + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  let t = `تقرير زيارات ${day}\nالمندوب: ${S.me.full_name}\nعدد الزيارات: ${visits.length}\n`;
  const groups = {};
  visits.forEach((x) => { (groups[x.client_type || 'other'] = groups[x.client_type || 'other'] || []).push(x); });
  Object.keys(groups).forEach((k) => {
    t += `\n${TICON[k] || '📍'} ${TYPES[k] || 'أخرى'} (${groups[k].length}):\n`;
    groups[k].forEach((x, i) => { t += `${i + 1}- ${x.client_name || ''}${x.outcome ? ' — ' + x.outcome : ''}${x.visit_type && x.visit_type !== 'single' ? ' — زيارة ' + VTYPE[x.visit_type][0] : ''}${x.notes ? ' — ' + x.notes : ''}${x.followup ? ' — متابعة: ' + x.followup : ''}\n`; });
  });
  return t.trim();
}
/* تعديل زيارة (نفس يوم التسجيل بس): النتيجة والملاحظات والمتابعة والمنتجات */
async function editVisitModal(x) {
  if (!x) return;
  const prods = (await loadProducts().catch(() => [])).filter((p) => p.active || (x.products || []).includes(p.id));
  const chosen = new Set(x.products || []);
  modal(`
    <h3>تعديل زيارة — ${esc(x.client_name || '')}</h3>
    <label>النتيجة</label>
    <select id="e_o">${OUTCOMES.map((o) => `<option ${o === x.outcome ? 'selected' : ''}>${o}</option>`).join('')}</select>
    <label>ملاحظات</label><textarea id="e_notes">${esc(x.notes)}</textarea>
    ${prods.length ? `<label>المنتجات اللي اتعرضت</label><div class="row wrap">${prods.map((p) => `<button type="button" class="btn ${chosen.has(p.id) ? '' : 'sec'} sm" data-ep="${p.id}">${esc(p.name)}</button>`).join('')}</div>` : ''}
    <label>متابعة مطلوبة</label><input id="e_fu" value="${esc(x.followup)}">
    <label>تاريخ المتابعة / الزيارة الجاية</label><input id="e_next" type="date" value="${esc(x.next_visit_date || '')}">
    <p class="muted">الوقت والعميل والموقع مش بيتعدلوا. التعديل متاح في نفس اليوم بس.</p>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="e_save">حفظ</button><button class="btn sec" data-close>إلغاء</button></div>`);
  document.querySelectorAll('[data-ep]').forEach((b) => b.onclick = () => {
    const id = b.dataset.ep; chosen.has(id) ? chosen.delete(id) : chosen.add(id); b.classList.toggle('sec', !chosen.has(id));
  });
  $('#e_save').onclick = (e) => run(e.target, async () => {
    const { error } = await sb.from('visits').update({ outcome: val('e_o'), notes: val('e_notes') || null, followup: val('e_fu') || null,
      next_visit_date: val('e_next') || null, products: [...chosen] }).eq('id', x.id);
    if (error) throw error; closeModal(); toast('تم التعديل ✔'); go('today');
  });
}
async function visitModal(prefClient) {
  const clients = (await loadClients()).filter(mine);
  const prods = (await loadProducts().catch(() => [])).filter((x) => x.active);
  const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  modal(`
    <h3>زيارة جديدة</h3>
    <label>العميل</label>
    <input id="v_q" placeholder="ابحث بالاسم…" autocomplete="off">
    <select id="v_c" size="5" style="margin-top:6px;height:auto"></select>
    <label>أو اسم يدوي (لازم الـ GPS يكون مفعّل)</label><input id="v_n" placeholder="لو مش في القائمة">
    <label>نوع العميل (للزيارة اليدوي)</label>
    <select id="v_t">${Object.entries(TYPES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
    <label>وقت الزيارة</label><input id="v_when" type="datetime-local" value="${nowLocal()}" max="${nowLocal()}">
    <label>نوع الزيارة</label>
    <select id="v_vt">${Object.entries(VTYPE).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join('')}</select>
    <div id="v_partners"></div>
    <label>النتيجة</label>
    <select id="v_o">${OUTCOMES.map((o) => `<option>${o}</option>`).join('')}</select>
    <label>ملاحظات</label><textarea id="v_notes"></textarea>
    ${prods.length ? `<label>المنتجات اللي اتعرضت</label><div class="row wrap" id="v_prods">${prods.map((x) => `<button type="button" class="btn sec sm" data-pp="${x.id}">${esc(x.name)}</button>`).join('')}</div><div id="v_pnote"></div>` : ''}
    <label>متابعة مطلوبة (اختياري)</label><input id="v_fu" placeholder="مثال: أبعت عينات الأسبوع الجاي">
    <label>تاريخ المتابعة / الزيارة الجاية (اختياري)</label><input id="v_next" type="date">
    <div class="row" style="margin-top:12px"><button class="btn grow" id="v_save">حفظ</button><button class="btn sec" data-close>إلغاء</button></div>`);
  const fill = () => {
    const q = val('v_q').toLowerCase();
    $('#v_c').innerHTML = clients.filter((c) => !q || c.name.toLowerCase().includes(q)).slice(0, 80)
      .map((c) => `<option value="${c.id}" ${prefClient === c.id ? 'selected' : ''}>${TICON[c.type]} ${esc(c.name)}${c.city ? ' — ' + esc(c.city) : ''}</option>`).join('');
  };
  fill(); $('#v_q').oninput = fill;
  const chosen = new Set();
  document.querySelectorAll('[data-pp]').forEach((b) => b.onclick = () => {
    const id = b.dataset.pp; chosen.has(id) ? chosen.delete(id) : chosen.add(id);
    b.classList.toggle('sec', !chosen.has(id));
    const notes = prods.filter((x) => chosen.has(x.id) && x.rep_note);
    $('#v_pnote').innerHTML = notes.map((x) => `<div class="card" style="margin:6px 0"><b>${esc(x.name)}</b><div class="muted">📝 ${esc(x.rep_note)}</div></div>`).join('');
  });
  let colleagues = null;
  $('#v_vt').onchange = async () => {
    const need = VTYPE[val('v_vt')][1], box = $('#v_partners');
    if (!need) { box.innerHTML = ''; return; }
    if (!colleagues) { const { data } = await sb.rpc('colleagues'); colleagues = data || []; }
    box.innerHTML = `<label>مع مين من الشركة؟ (اختار ${need})</label><div class="card" style="max-height:24vh;overflow:auto;margin:0">${colleagues.map((c) => `
      <label class="row" style="gap:8px;margin:0;padding:5px 0;color:var(--ink)"><input type="checkbox" style="width:auto" data-pc="${c.id}">${esc(c.full_name)} <span class="muted">${esc(ROLES[c.role] || '')}</span></label>`).join('') || '<div class="empty">مفيش زملاء</div>'}</div>`;
  };
  $('#v_save').onclick = (e) => run(e.target, async () => {
    const cid = $('#v_c').value; const c = clients.find((x) => x.id === cid);
    const manual = val('v_n');
    if (!manual && !c) throw new Error('اختار عميل أو اكتب الاسم');
    const vt = val('v_vt'), need = VTYPE[vt][1];
    const partners = [...document.querySelectorAll('[data-pc]:checked')].map((x) => x.dataset.pc);
    if (partners.length !== need) throw new Error(need ? 'اختار ' + need + ' من الزملاء' : 'bad_partners');
    const when = val('v_when') || nowLocal();
    const row = {
      company_id: S.me.company_id, user_id: S.me.id,
      client_id: manual ? null : c.id, client_name: manual || c.name, client_type: manual ? val('v_t') : c.type,
      visit_date: when.slice(0, 10), visit_time: when.slice(11, 16) + ':00', visit_type: vt, partners, products: [...chosen],
      outcome: val('v_o'), notes: val('v_notes') || null, followup: val('v_fu') || null, next_visit_date: val('v_next') || null
    };
    try { const pos = await getPos(); row.lat = pos.latitude; row.lng = pos.longitude; }
    catch (er) { throw new Error('location_required'); }
    row.id = newId();
    let error = null;
    if (navigator.onLine) ({ error } = await sb.from('visits').insert(row));
    if (!navigator.onLine || (error && isNet(error))) {
      const q = qGet(); q.push(row); qSet(q); updQ();
      closeModal(); toast('مفيش نت — الزيارة اتحفظت على الموبايل وهتترفع لوحدها'); go('today'); return;
    }
    if (error) throw error;
    S.clients = null; closeModal(); toast('تم حفظ الزيارة ✔'); go('today');
  });
}

