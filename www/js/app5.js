'use strict';
/* ---------- المنتجات ---------- */
async function loadProducts() {
  const key = 'ecrm_pr_' + S.me.company_id;
  try {
    const { data, error } = await sb.from('products').select('*').order('name'); if (error) throw error;
    safeSet(key, JSON.stringify(data)); return data;
  } catch (e) { const c = safeGet(key); if (c && isNet(e)) return JSON.parse(c); throw e; }
}
async function vProducts(v) {
  const list = await loadProducts(), can = canProducts();
  const shown = can ? list : list.filter((x) => x.active);
  v.innerHTML = `
    <div class="row" style="margin-bottom:10px"><b class="grow">المنتجات (${shown.length})</b>${can ? '<button class="btn" id="pr_add">+ منتج</button>' : ''}</div>
    ${isPM() ? '' : '<button class="btn sec block" id="pr_st" style="margin-bottom:10px">📊 إحصائيات المنتجات</button>'}
    <div class="card">${shown.length ? shown.map((x) => `
      <div class="item" data-id="${x.id}"><div class="ic">📦</div><div class="grow"><b>${esc(x.name)}</b>${x.active ? '' : ' <span class="chip bad">موقوف</span>'}
        ${x.description ? `<div class="muted">${esc(x.description)}</div>` : ''}
        ${x.rep_note ? `<div style="margin-top:4px">📝 ${esc(x.rep_note)}</div>` : ''}</div></div>`).join('') : '<div class="empty">لسه مفيش منتجات</div>'}</div>`;
  const st = $('#pr_st'); if (st) st.onclick = () => go('pstats');
  if (!can) return;
  $('#pr_add').onclick = () => productModal();
  v.querySelectorAll('.item[data-id]').forEach((it) => it.onclick = () => productModal(list.find((x) => x.id === it.dataset.id)));
}
function productModal(x) {
  x = x || {};
  modal(`
    <h3>${x.id ? 'تعديل منتج' : 'منتج جديد'}</h3>
    <label>الاسم</label><input id="p_n" value="${esc(x.name)}">
    <label>وصف</label><textarea id="p_d">${esc(x.description)}</textarea>
    <label>ملاحظة للمناديب (بتظهر وقت تسجيل الزيارة)</label><textarea id="p_r" placeholder="مثال: ركز على الجرعة الجديدة…">${esc(x.rep_note)}</textarea>
    <label class="row" style="gap:8px"><input type="checkbox" id="p_a" style="width:auto" ${x.id && !x.active ? '' : 'checked'}> متاح</label>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="p_save">حفظ</button>${x.id ? '<button class="btn bad" id="p_del">حذف</button>' : ''}<button class="btn sec" onclick="document.getElementById(\'modal\').remove()">إلغاء</button></div>`);
  $('#p_save').onclick = (e) => run(e.target, async () => {
    if (!val('p_n')) throw new Error('اكتب اسم المنتج');
    const row = { name: val('p_n'), description: val('p_d') || null, rep_note: val('p_r') || null, active: $('#p_a').checked };
    const { error } = x.id ? await sb.from('products').update(row).eq('id', x.id) : await sb.from('products').insert({ ...row, company_id: S.me.company_id });
    if (error) throw error; closeModal(); toast('تم الحفظ ✔'); go('products');
  });
  const d = $('#p_del');
  if (d) d.onclick = (e) => run(e.target, async () => {
    if (!confirm('حذف المنتج؟ (الزيارات القديمة هتفضل زي ما هي)')) return;
    const { error } = await sb.from('products').delete().eq('id', x.id); if (error) throw error;
    closeModal(); toast('تم الحذف'); go('products');
  });
}
async function vPStats(v) {
  const key = S.rng || 'week', [f, to] = rangeOf(key);
  const [prods, rows] = await Promise.all([loadProducts(), pageAll(() => sb.rpc('product_stats', { p_from: f, p_to: to }))]);
  const by = new Map(prods.map((x) => [x.id, { p: x, n: 0, cl: new Set(), reps: new Map() }]));
  rows.forEach((r) => { const o = by.get(r.product_id); if (!o) return; o.n++; if (r.client_id) o.cl.add(r.client_id); o.reps.set(r.user_name, (o.reps.get(r.user_name) || 0) + 1); });
  const arr = [...by.values()].sort((a, b) => b.n - a.n), mx = Math.max(1, ...arr.map((o) => o.n));
  v.innerHTML = `
    <div class="seg" style="overflow-x:auto">${Object.entries(RANGES).map(([k, n]) => `<button data-r="${k}" class="${k === key ? 'on' : ''}">${n}</button>`).join('')}</div>
    ${key === 'custom' ? `<div class="row" style="margin-bottom:10px"><input id="st_f" type="date" value="${f}"><input id="st_t" type="date" value="${to}"></div>` : ''}
    <div class="card"><div class="stat"><div><b>${rows.length}</b><span class="muted">مرات العرض</span></div>
      <div><b>${arr.filter((o) => o.n).length}</b><span class="muted">منتجات اتعرضت</span></div>
      <div><b>${new Set(rows.map((r) => r.client_id).filter(Boolean)).size}</b><span class="muted">عملاء</span></div></div></div>
    <div class="card">${arr.length ? arr.map((o, i) => `
      <div style="margin-bottom:12px;cursor:pointer" data-pd="${i}"><div class="row"><span class="grow"><b>${esc(o.p.name)}</b></span><b>${o.n}</b></div>
        <div class="bar"><i style="width:${(o.n / mx) * 100}%"></i></div>
        <div class="muted">${o.cl.size} عميل • ${o.reps.size} مندوب</div>
        <div class="muted" id="pd${i}" style="display:none">${[...o.reps.entries()].sort((a, b) => b[1] - a[1]).map(([n, c]) => esc(n) + ': ' + c).join(' • ') || '—'}</div></div>`).join('') : '<div class="empty">مفيش منتجات</div>'}</div>`;
  v.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { S.rng = b.dataset.r; vPStats(v); });
  v.querySelectorAll('[data-pd]').forEach((b) => b.onclick = () => { const d = $('#pd' + b.dataset.pd); d.style.display = d.style.display === 'none' ? '' : 'none'; });
  const fi = $('#st_f'), ti = $('#st_t');
  if (fi) { fi.onchange = () => { S.cf = fi.value; vPStats(v); }; ti.onchange = () => { S.ct = ti.value; vPStats(v); }; }
}

/* ---------- الحضور ---------- */
const hm = (t) => { const [h, m] = String(t).split(':'); return Number(h) * 60 + Number(m); };
async function vAttendance(v) {
  const key = S.rng || 'week'; let [f, to] = rangeOf(key); const t = today(); if (to > t) to = t;
  const [visits, people, plans] = await Promise.all([
    pageAll(() => sb.rpc('team_visits', { p_from: f, p_to: to })),
    pageAll(() => sb.from('profiles').select('id,full_name,role,active,pending').order('created_at')),
    pageAll(() => sb.from('visit_plans').select('id,user_id,date_from,date_to,day_items,day_starts').eq('status', 'approved').lte('date_from', to).gte('date_to', f).order('id'))
  ]);
  const days = []; for (let d = f; d <= to && days.length < 62; d = addDays(d, 1)) days.push(d);
  const first = new Map();  // user|date -> أول وقت زيارة (زياراته هو)
  visits.forEach((x) => { if (!x.visit_time) return; const k = x.user_id + '|' + x.visit_date; const m = hm(x.visit_time); if (!first.has(k) || m < first.get(k)) first.set(k, m); });
  const reps = people.filter((p) => p.active && !p.pending && !NO_MGR.includes(p.role) && p.id !== S.me.id);
  const fmt = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const TOL = 15;
  const res = reps.map((p) => {
    const rows = [];
    days.forEach((d) => {
      let start = null, planned = false;
      plans.filter((q) => q.user_id === p.id).forEach((q) => {
        const ids = (q.day_items || {})[d]; if (ids && ids.length) planned = true;
        const st = (q.day_starts || {})[d]; if (st && (start === null || hm(st) < start)) start = hm(st);
      });
      const fv = first.get(p.id + '|' + d);
      if (!planned && start === null && fv === undefined) return;
      let status, cls;
      if (fv !== undefined && start !== null) { const late = fv - start; if (late <= TOL) { status = 'في الميعاد'; cls = 'ok'; } else { status = 'متأخر ' + late + ' د'; cls = 'warn'; } }
      else if (fv !== undefined) { status = 'اشتغل'; cls = ''; }
      else if (d < t) { status = 'غياب'; cls = 'bad'; }
      else { status = 'لسه'; cls = ''; }
      rows.push({ d, start, fv, status, cls, late: (fv !== undefined && start !== null) ? Math.max(0, fv - start) : null });
    });
    const sum = { work: rows.filter((r) => r.fv !== undefined).length, ok: rows.filter((r) => r.cls === 'ok').length, late: rows.filter((r) => r.cls === 'warn').length, abs: rows.filter((r) => r.cls === 'bad').length };
    const ls = rows.filter((r) => r.cls === 'warn'); sum.avg = ls.length ? Math.round(ls.reduce((a, r) => a + r.late, 0) / ls.length) : 0;
    return { p, rows, sum };
  }).filter((x) => x.rows.length).sort((a, b) => b.sum.abs - a.sum.abs || b.sum.late - a.sum.late);
  v.innerHTML = `
    <div class="row" style="margin-bottom:10px"><button class="btn sec sm" id="at_b">← الفريق</button><b class="grow">الحضور</b></div>
    <div class="seg" style="overflow-x:auto">${Object.entries(RANGES).map(([k, n]) => `<button data-r="${k}" class="${k === key ? 'on' : ''}">${n}</button>`).join('')}</div>
    ${key === 'custom' ? `<div class="row" style="margin-bottom:10px"><input id="st_f" type="date" value="${f}"><input id="st_t" type="date" value="${to}"></div>` : ''}
    <p class="muted">الحضور = وقت أول زيارة في اليوم مقارنة بوقت البداية في الخطة المعتمدة (سماح ${TOL} دقايق). اليوم اللي فيه خطة ومفيهوش زيارة = غياب.</p>
    <div class="card">${res.length ? res.map(({ p, rows, sum }, i) => `
      <div style="margin-bottom:12px"><div class="row" data-ap="${i}" style="cursor:pointer"><span class="grow"><b>${esc(p.full_name)}</b> <span class="muted">${esc(ROLES[p.role] || '')}</span></span></div>
        <div class="row wrap" style="margin-top:4px"><span class="chip">اشتغل ${sum.work}</span><span class="chip ok">في الميعاد ${sum.ok}</span><span class="chip warn">متأخر ${sum.late}${sum.avg ? ' (متوسط ' + sum.avg + ' د)' : ''}</span><span class="chip bad">غياب ${sum.abs}</span></div>
        <div id="ad${i}" style="display:none;margin-top:6px">${rows.map((r) => `<div class="item"><div class="grow"><b>${dShort(r.d)}</b><div class="muted">بداية الخطة: ${r.start != null ? fmt(r.start) : '—'} • أول زيارة: ${r.fv !== undefined ? fmt(r.fv) : '—'}</div></div><span class="chip ${r.cls}">${r.status}</span></div>`).join('')}</div></div>`).join('') : '<div class="empty">مفيش بيانات في الفترة دي</div>'}</div>`;
  $('#at_b').onclick = () => go('team');
  v.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { S.rng = b.dataset.r; vAttendance(v); });
  v.querySelectorAll('[data-ap]').forEach((b) => b.onclick = () => { const d = $('#ad' + b.dataset.ap); d.style.display = d.style.display === 'none' ? '' : 'none'; });
  const fi = $('#st_f'), ti = $('#st_t');
  if (fi) { fi.onchange = () => { S.cf = fi.value; vAttendance(v); }; ti.onchange = () => { S.ct = ti.value; vAttendance(v); }; }
}

/* ---------- الفريق ---------- */
async function vTeam(v) {
  const { data: people, error } = await sb.from('profiles').select('*').order('created_at'); if (error) throw error;
  const byId = Object.fromEntries(people.map((p) => [p.id, p]));
  const others = people.filter((p) => p.id !== S.me.id).sort((a, b) => RANK[b.role] - RANK[a.role]);
  const adm = isAdminRole();
  const pend = adm ? others.filter((p) => p.pending) : [];
  const rest = others.filter((p) => !p.pending);
  let code = '';
  if (adm) { const r = await sb.rpc('get_join_code'); code = r.data || ''; }
  const canManage = (p) => p.role !== 'business_unit' && (adm ? !(S.me.role === 'hr' && p.role === 'hr') : RANK[p.role] < rank());
  const canActivate = (p) => S.me.role === 'business_unit' || p.role !== 'hr';
  v.innerHTML = `
    ${banner()}
    ${adm ? `<div class="card" style="text-align:center"><div class="muted">كود انضمام الفريق (أي حد معاه الكود يقدر يسجل)</div>
      <div style="font-size:28px;letter-spacing:4px;font-weight:700;margin:6px 0" dir="ltr" id="jc">${esc(code)}</div>
      <div class="row" style="justify-content:center"><button class="btn sm" id="jc_cp">نسخ</button><button class="btn sec sm" id="jc_new">كود جديد</button></div></div>` : ''}
    ${pend.length ? `<div class="card"><h3>بانتظار التفعيل (${pend.length})</h3>${pend.map((p) => `
      <div class="item"><div class="ic">⏳</div><div class="grow"><b>${esc(p.full_name)}</b><div class="muted">${esc(ROLES[p.role])} • ${esc(p.email || '')}</div></div>
      ${canActivate(p) ? `<button class="btn ok sm" data-act="${p.id}">تفعيل</button>` : '<span class="muted">Owner بس</span>'}</div>`).join('')}</div>` : ''}
    <div class="row" style="margin-bottom:10px"><b class="grow">فريقي (${rest.length})</b><button class="btn sec" id="att">🕒 الحضور</button><button class="btn" id="inv">+ دعوة</button></div>
    <div class="card">${rest.length ? rest.map((p) => `
      <div class="item"><div class="ic">👤</div>
        <div class="grow"><b>${esc(p.full_name)}</b><div class="muted">${esc(ROLES[p.role])}${NO_MGR.includes(p.role) ? '' : ' • يتبع: ' + esc(byId[p.parent_id]?.full_name || '—')}</div></div>
        ${p.active ? '' : '<span class="chip bad">موقوف</span>'}
        <button class="btn sec sm" data-v="${p.id}">زياراته</button>
        ${canManage(p) ? `<button class="btn sec sm" data-m="${p.id}">⚙️</button>` : ''}</div>`).join('') : '<div class="empty">ادعُ أول عضو في فريقك</div>'}</div>`;
  $('#inv').onclick = () => inviteModal(people);
  $('#att').onclick = () => go('attendance');
  v.querySelectorAll('[data-m]').forEach((b) => b.onclick = () => manageModal(byId[b.dataset.m], people));
  v.querySelectorAll('[data-v]').forEach((b) => b.onclick = () => userVisitsModal(byId[b.dataset.v]));
  v.querySelectorAll('[data-act]').forEach((b) => b.onclick = () => run(b, async () => {
    const { error } = await sb.rpc('manage_user', { p_user: b.dataset.act, p_role: null, p_parent: null, p_active: true }); if (error) throw error;
    toast('تم التفعيل ✔'); go('team');
  }));
  if (adm) {
    $('#jc_cp').onclick = async () => { try { await navigator.clipboard.writeText(code); toast('تم النسخ'); } catch (_) { toast('مقدرتش أنسخ'); } };
    $('#jc_new').onclick = (e) => run(e.target, async () => {
      if (!confirm('كود جديد؟ الكود القديم هيتوقف.')) return;
      const { data, error } = await sb.rpc('regen_join_code'); if (error) throw error;
      toast('تم إنشاء كود جديد'); go('team');
    });
  }
}
function inviteModal(people) {
  const roles = rolesICanSet();
  modal(`
    <h3>دعوة عضو جديد</h3>
    <p class="muted">الدعوة الشخصية بتشتغل على طول من غير تفعيل. ولو الشخص معاه كود الانضمام يقدر يسجل بنفسه.</p>
    <label>الدور</label><select id="i_r">${roles.map((r) => `<option value="${r}">${esc(ROLES[r])}</option>`).join('')}</select>
    <label>المدير المباشر</label><select id="i_p"></select>
    <div id="i_out"></div>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="i_go">إنشاء الكود</button><button class="btn sec" onclick="document.getElementById('modal').remove()">إغلاق</button></div>`);
  const adm = isAdminRole();
  const fillP = () => {
    const r = val('i_r');
    if (r === 'hr') { $('#i_p').innerHTML = '<option value="">— بدون مدير —</option>'; $('#i_p').disabled = true; return; }
    $('#i_p').disabled = false;
    $('#i_p').innerHTML = (adm ? '<option value="">(يختار بنفسه)</option>' : '')
      + mgrOptions(people, r).map((p) => `<option value="${p.id}" ${p.id === S.me.id ? 'selected' : ''}>${esc(p.full_name)} — ${esc(ROLES[p.role])}</option>`).join('');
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
  const roles = rolesICanSet();
  if (!roles.includes(p.role)) roles.unshift(p.role);
  modal(`
    <h3>${esc(p.full_name)}</h3>
    <label>الدور</label><select id="m_r">${roles.map((r) => `<option value="${r}" ${p.role === r ? 'selected' : ''}>${esc(ROLES[r])}</option>`).join('')}</select>
    <label>المدير المباشر</label><select id="m_p"></select>
    <label class="row" style="gap:8px"><input type="checkbox" id="m_a" style="width:auto" ${p.active ? 'checked' : ''}> مفعّل</label>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="m_go">حفظ</button><button class="btn sec" onclick="document.getElementById('modal').remove()">إلغاء</button></div>`);
  const fillP = () => {
    const r = val('m_r');
    if (r === 'hr') { $('#m_p').innerHTML = '<option value="">— بدون مدير —</option>'; $('#m_p').disabled = true; return; }
    $('#m_p').disabled = false;
    $('#m_p').innerHTML = '<option value="">(من غير تغيير)</option>' + mgrOptions(people, r, null, p.id)
      .map((x) => `<option value="${x.id}" ${x.id === p.parent_id ? 'selected' : ''}>${esc(x.full_name)} — ${esc(ROLES[x.role])}</option>`).join('');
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
  let extra = '', openReq = null, mgrHtml = '';
  if (!NO_MGR.includes(S.me.role)) {
    if (S.me.parent_id) {
      const { data: mg } = await sb.rpc('my_manager');
      mgrHtml = `<div class="muted">المدير المباشر: ${esc((mg && mg[0] && mg[0].full_name) || '—')}</div>`;
    } else {
      const { data: mgrs } = await sb.rpc('eligible_managers');
      mgrHtml = (mgrs && mgrs.length) ? `<div style="margin-top:8px"><label>اختار مديرك المباشر</label>
        <select id="me_m">${mgrs.map((m) => `<option value="${m.id}">${esc(m.full_name)} — ${esc(ROLES[m.role])}</option>`).join('')}</select>
        <button class="btn sm" id="me_mgo" style="margin-top:8px">حفظ المدير</button></div>`
        : '<div class="muted">لسه مفيش مدير مختار ومفيش مديرين متاحين.</div>';
    }
  }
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
      <div class="muted">${esc(ROLES[S.me.role])} • ${esc(S.me.email || '')}</div>${mgrHtml}</div>
    ${s.show ? `<div class="card"><h3>اشتراك ${esc(s.company_name)}</h3>
      <div class="row wrap"><span class="chip ${s.status === 'active' ? 'ok' : s.status === 'trial' ? 'warn' : 'bad'}">${s.status === 'active' ? 'نشط' : s.status === 'trial' ? 'تجريبي' : 'موقوف'}</span>
      ${s.plan_name ? `<span class="chip">${esc(s.plan_name)}</span>` : ''}</div>
      <p style="margin:8px 0 0">ينتهي: <b>${fmtDate(s.expires_at)}</b> <span class="muted">(${s.days_left >= 0 ? 'باقي ' + s.days_left + ' يوم' : 'منتهي'})</span></p></div>` : `<div class="card"><h3>${esc(s.company_name)}</h3></div>`}
    ${extra}
    ${isPM() ? '' : '<button class="btn sec block" id="me_pr" style="margin-bottom:8px">📦 المنتجات</button>'}
    <button class="btn sec block" id="lo">تسجيل خروج</button>
    <p class="muted" style="text-align:center;margin-top:14px">E-CRM</p>`;
  $('#lo').onclick = logout;
  const mpr = $('#me_pr'); if (mpr) mpr.onclick = () => go('products');
  const mgo = $('#me_mgo');
  if (mgo) mgo.onclick = (e) => run(e.target, async () => {
    const { error } = await sb.rpc('set_my_manager', { p_manager: $('#me_m').value }); if (error) throw error;
    S.me.parent_id = $('#me_m').value; toast('تم اختيار المدير ✔'); vMe(v);
  });
  window.ECRM_PAY.bindStatus(openReq, () => vMe(v));
  v.querySelectorAll('[data-plan]').forEach((b) => b.onclick = () => window.ECRM_PAY.open(b.dataset.plan, () => vMe(v)));
}

window.ECRM_PAY.init({ sb, S, esc, toast, modal, closeModal, run, errMsg });
init();
