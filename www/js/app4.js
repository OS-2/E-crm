'use strict';
/* ---------- الخطط ---------- */
const dShort = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric', month: 'short' });
const planFrom = (p) => p.date_from || p.planned_date;
const planTo = (p) => p.date_to || planFrom(p);
function planDays(p) {
  const di = p.day_items && Object.keys(p.day_items).length ? p.day_items : (p.client_id ? { [planFrom(p)]: [p.client_id] } : {});
  return Object.keys(di).sort().map((d) => ({ date: d, ids: di[d] || [], time: (p.day_starts || {})[d] || '' }));
}
const planItems = (p) => [...new Set(planDays(p).flatMap((d) => d.ids))];
const planTitle = (p) => PERIOD[p.period] + ' — ' + (planFrom(p) === planTo(p) ? dShort(planFrom(p)) : dShort(planFrom(p)) + ' → ' + dShort(planTo(p)));
function planDetails(p, cmap, visitedSet) {
  const days = planDays(p);
  if (!days.length) return '';
  return `<details style="margin-top:8px"><summary class="muted" style="cursor:pointer">تفاصيل الأيام (${days.length})</summary>${days.map((d) => `
    <div style="margin-top:8px"><b>${dShort(d.date)}</b>${d.time ? ` <span class="muted">• ${esc(d.time)}</span>` : ''}
      ${d.ids.map((id) => { const c = cmap[id]; const ok = visitedSet && visitedSet.has(id);
        return `<div class="muted">${ok ? '✔' : '•'} ${c ? TICON[c.type] + ' ' + esc(c.name) : 'عميل محذوف'}</div>`; }).join('')}</div>`).join('')}</details>`;
}
async function vPlans(v) {
  const clients = await loadClients();
  const cmap = Object.fromEntries(clients.map((c) => [c.id, c]));
  const { data: mineAll, error } = await sb.from('visit_plans').select('*').eq('user_id', S.me.id).order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  const { data: pendData } = await sb.rpc('my_pending_approvals');
  const pend = pendData || [];
  const names = {};
  if (pend.length) { const { data: ps } = await sb.from('profiles').select('id,full_name'); (ps || []).forEach((p) => names[p.id] = p.full_name); }
  const approved = mineAll.filter((p) => p.status === 'approved');
  let visited = new Set(), vrows = [];
  if (approved.length) {
    const minFrom = approved.map(planFrom).sort()[0];
    const { data: vs } = await sb.from('visits').select('client_id,visit_date').eq('user_id', S.me.id).gte('visit_date', minFrom);
    vrows = vs || [];
  }
  const progress = (p) => {
    const items = planItems(p), f = planFrom(p), t = planTo(p);
    const set = new Set(vrows.filter((x) => x.visit_date >= f && x.visit_date <= t && x.client_id).map((x) => x.client_id));
    const done = items.filter((id) => set.has(id)).length;
    return { set, done, total: items.length };
  };
  const flt = S.planFilter || 'all';
  const list = mineAll.filter((p) => flt === 'all' || p.period === flt);
  const mineCard = (p) => {
    const pr = p.status === 'approved' ? progress(p) : null;
    const n = planItems(p).length;
    return `<div class="card">
      <div class="row"><div class="grow"><b>${planTitle(p)}</b><div class="muted">${n} عميل • ${planDays(p).length} يوم</div></div>
        <span class="chip ${PSTAT[p.status][1]}">${PSTAT[p.status][0]}</span></div>
      ${pr ? `<div class="muted" style="margin-top:8px">اتزار ${pr.done} من ${pr.total}</div><div class="bar"><i style="width:${pr.total ? (pr.done / pr.total) * 100 : 0}%"></i></div>` : ''}
      ${p.status === 'rejected' && p.manager_note ? `<div class="banner" style="margin:8px 0 0">سبب الرفض: ${esc(p.manager_note)}</div>` : ''}
      ${planDetails(p, cmap, pr && pr.set)}
      <div class="row wrap" style="margin-top:10px">
        ${p.status === 'draft' || p.status === 'rejected' ? `<button class="btn ok sm" data-send="${p.id}">إرسال للاعتماد</button><button class="btn sec sm" data-edit="${p.id}">تعديل</button>` : ''}
        ${p.status === 'pending' ? `<button class="btn sec sm" data-wd="${p.id}">سحب الخطة</button>` : ''}
        ${p.status !== 'approved' ? `<button class="btn bad sm" data-x="${p.id}">حذف</button>` : ''}
      </div></div>`;
  };
  v.innerHTML = `
    ${banner()}
    ${pend.length ? `<div class="card"><h3>خطط بانتظار اعتمادك (${pend.length})</h3>${pend.map((p) => `
      <div style="padding:8px 0;border-bottom:1px dashed var(--line)">
        <div class="row"><div class="grow"><b>${esc(names[p.user_id] || '')}</b><div class="muted">${planTitle(p)} • ${planItems(p).length} عميل</div></div>
          <button class="btn ok sm" data-d="approved" data-id="${p.id}">اعتماد</button><button class="btn bad sm" data-d="rejected" data-id="${p.id}">رفض</button></div>
        ${planDetails(p, cmap, null)}</div>`).join('')}</div>` : ''}
    ${isAdminRole() ? (pend.length ? '' : '<div class="card"><div class="empty">مفيش خطط بانتظار اعتمادك</div></div>') : `    <div class="row" style="margin-bottom:10px"><b class="grow">خططي</b><button class="btn" id="addp">+ خطة</button></div>
    <div class="seg">${[['all', 'الكل'], ['daily', 'يومية'], ['weekly', 'أسبوعية'], ['monthly', 'شهرية']].map(([k, n]) => `<button data-f="${k}" class="${flt === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    ${list.length ? list.map(mineCard).join('') : '<div class="card"><div class="empty">مفيش خطط</div></div>'}`}`;
  const addp = $('#addp'); if (addp) addp.onclick = () => planModal();
  v.querySelectorAll('.seg button').forEach((b) => b.onclick = () => { S.planFilter = b.dataset.f; vPlans(v); });
  v.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => run(b, async () => {
    const note = b.dataset.d === 'rejected' ? (prompt('سبب الرفض (اختياري)') || null) : null;
    const { error } = await sb.rpc('decide_plan', { p_id: b.dataset.id, p_status: b.dataset.d, p_note: note }); if (error) throw error; go('plans');
  }));
  const setStatus = (b, id, st) => run(b, async () => {
    const { error } = await sb.from('visit_plans').update({ status: st }).eq('id', id); if (error) throw error;
    toast(st === 'pending' ? 'اتبعتت للاعتماد ✔' : 'اتسحبت'); go('plans');
  });
  v.querySelectorAll('[data-send]').forEach((b) => b.onclick = () => setStatus(b, b.dataset.send, 'pending'));
  v.querySelectorAll('[data-wd]').forEach((b) => b.onclick = () => setStatus(b, b.dataset.wd, 'draft'));
  v.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => planModal(mineAll.find((x) => x.id === b.dataset.edit)));
  v.querySelectorAll('[data-x]').forEach((b) => b.onclick = () => run(b, async () => {
    if (!confirm('حذف الخطة؟')) return;
    const { error } = await sb.from('visit_plans').delete().eq('id', b.dataset.x); if (error) throw error; go('plans');
  }));
}
const monthEnd = (iso) => { const d = new Date(iso + 'T12:00:00'); d.setMonth(d.getMonth() + 1, 0); return d.toISOString().slice(0, 10); };
function planRangeDays(period, from) {
  let to = from;
  if (period === 'weekly') to = addDays(from, 6);
  if (period === 'monthly') { to = monthEnd(from); if (to < from) to = from; }
  const days = []; for (let d = from; d <= to && days.length < 41; d = addDays(d, 1)) days.push(d);
  return days;
}
async function planModal(plan) {
  const clients = (await loadClients()).filter(mine);
  const st = { period: plan?.period || 'daily', from: plan ? planFrom(plan) : addDays(today(), 1), sel: {}, times: {}, cur: null, q: '' };
  if (plan) planDays(plan).forEach((d) => { st.sel[d.date] = [...d.ids]; if (d.time) st.times[d.date] = d.time; });
  let days = planRangeDays(st.period, st.from); st.cur = days.find((d) => (st.sel[d] || []).length) || days[0];
  modal(`
    <h3>${plan ? 'تعديل الخطة' : 'خطة زيارة جديدة'}</h3>
    <div class="row"><div class="grow"><label>النوع</label><select id="p_p"><option value="daily">يومية</option><option value="weekly">أسبوعية</option><option value="monthly">شهرية</option></select></div>
      <div class="grow"><label>تبدأ من</label><input id="p_d" type="date"></div></div>
    <div id="p_days" style="display:flex;gap:6px;overflow-x:auto;padding:10px 0"></div>
    <div id="p_day"></div>
    <div class="row" style="margin-top:12px"><button class="btn sec grow" id="p_draft">حفظ كمسودة</button><button class="btn ok grow" id="p_send">إرسال للاعتماد</button></div>
    <button class="btn sec block" style="margin-top:8px" data-close>إلغاء</button>`);
  $('#p_p').value = st.period; $('#p_d').value = st.from;
  const drawDays = () => {
    $('#p_days').innerHTML = days.map((d) => `<button class="btn ${d === st.cur ? '' : 'sec'} sm" style="white-space:nowrap" data-day="${d}">${dShort(d)}${(st.sel[d] || []).length ? ' (' + st.sel[d].length + ')' : ''}</button>`).join('');
    $('#p_days').querySelectorAll('[data-day]').forEach((b) => b.onclick = () => { st.cur = b.dataset.day; st.q = ''; drawDays(); drawDay(); });
  };
  const drawDay = () => {
    const sel = st.sel[st.cur] || [];
    const q = st.q.toLowerCase();
    const rows = clients.filter((c) => !q || (c.name + ' ' + (c.city || '') + ' ' + (c.governorate || '') + ' ' + (c.specialty || '')).toLowerCase().includes(q)).slice(0, 150);
    const groups = {};
    rows.forEach((c) => { const k = [c.governorate, c.city].filter(Boolean).join(' › ') || 'بدون منطقة'; (groups[k] = groups[k] || []).push(c); });
    $('#p_day').innerHTML = `
      <div class="row"><div class="grow"><label>ميعاد البداية (${dShort(st.cur)})</label><input id="p_t" type="time" value="${esc(st.times[st.cur] || '')}"></div>
        <button class="btn sec sm" id="p_tall" style="margin-top:22px">نفس الميعاد لكل الأيام</button></div>
      <label>العملاء (${sel.length} مختار)</label><input id="p_q" placeholder="🔍 بحث…" value="${esc(st.q)}">
      <div class="card" style="max-height:34vh;overflow:auto;margin-top:8px">${rows.length ? Object.entries(groups).map(([k, cs]) => `
        <div class="muted" style="margin:6px 0 2px">${esc(k)}</div>${cs.map((c) => `
        <label class="row" style="gap:8px;margin:0;padding:6px 0;color:var(--ink)"><input type="checkbox" style="width:auto" data-c="${c.id}" ${sel.includes(c.id) ? 'checked' : ''}>${TICON[c.type]} ${esc(c.name)}</label>`).join('')}`).join('')
        : '<div class="empty">مفيش عملاء</div>'}</div>`;
    $('#p_t').onchange = (e) => { st.times[st.cur] = e.target.value; };
    $('#p_tall').onclick = () => { const t = $('#p_t').value; if (!t) return toast('اختار الميعاد الأول'); days.forEach((d) => { st.times[d] = t; }); toast('اتطبق على كل الأيام'); };
    $('#p_q').oninput = (e) => { st.q = e.target.value; const pos = st.q.length; drawDay(); const i = $('#p_q'); i.focus(); i.setSelectionRange(pos, pos); };
    $('#p_day').querySelectorAll('[data-c]').forEach((cb) => cb.onchange = () => {
      const cur = new Set(st.sel[st.cur] || []); cb.checked ? cur.add(cb.dataset.c) : cur.delete(cb.dataset.c);
      st.sel[st.cur] = [...cur]; drawDays();
    });
  };
  const regen = () => {
    st.period = val('p_p'); st.from = val('p_d') || st.from;
    days = planRangeDays(st.period, st.from);
    if (!days.includes(st.cur)) st.cur = days[0];
    drawDays(); drawDay();
  };
  $('#p_p').onchange = regen; $('#p_d').onchange = regen;
  drawDays(); drawDay();
  const save = (status) => (e) => run(e.target, async () => {
    const tEl = $('#p_t'); if (tEl) st.times[st.cur] = tEl.value;
    const day_items = {}, day_starts = {};
    days.forEach((d) => { const ids = st.sel[d] || []; if (ids.length) { day_items[d] = ids; if (st.times[d]) day_starts[d] = st.times[d]; } });
    if (status === 'pending' && !Object.keys(day_items).length) throw new Error('plan_empty');
    const row = { period: st.period, planned_date: days[0], date_from: days[0], date_to: days[days.length - 1], day_items, day_starts, status };
    const q = plan ? sb.from('visit_plans').update(row).eq('id', plan.id)
                   : sb.from('visit_plans').insert({ ...row, company_id: S.me.company_id, user_id: S.me.id });
    const { error } = await q; if (error) throw error;
    closeModal(); toast(status === 'pending' ? 'اتبعتت للاعتماد ✔' : 'اتحفظت كمسودة ✔'); go('plans');
  });
  $('#p_draft').onclick = save('draft'); $('#p_send').onclick = save('pending');
}

/* ---------- الإحصائيات والتقارير ---------- */
const RANGES = { day: 'اليوم', week: 'الأسبوع', month: 'الشهر', last: 'الشهر اللي فات', custom: 'فترة' };
function rangeOf(key) {
  const t = today(), first = (iso) => iso.slice(0, 8) + '01';
  if (key === 'day') return [t, t];
  if (key === 'week') { const dow = new Date(t + 'T12:00:00').getDay(); return [addDays(t, -((dow + 1) % 7)), t]; }
  if (key === 'month') return [first(t), t];
  if (key === 'last') { const lm = addDays(first(t), -1); return [first(lm), lm]; }
  const f = S.cf || t, to = S.ct || t; return f <= to ? [f, to] : [to, f];
}
async function pageAll(build) {
  const all = []; let from = 0;
  for (;;) { const { data, error } = await build().range(from, from + 999); if (error) throw error; all.push(...(data || [])); if (!data || data.length < 1000) break; from += 1000; }
  return all;
}
async function loadReport(f, to) {
  const t = today(), vf = f < addDays(t, -95) ? f : addDays(t, -95), vt = to > t ? to : t, key = vf + '|' + vt;
  if (S.rep && S.rep.key === key && Date.now() - S.rep.at < 60000) return S.rep;
  const [visits, people, plans, clients] = await Promise.all([
    pageAll(() => sb.rpc('team_visits', { p_from: vf, p_to: vt })),
    pageAll(() => sb.from('profiles').select('id,full_name,role,parent_id,active,pending').order('created_at')),
    pageAll(() => sb.from('visit_plans').select('id,user_id,period,date_from,date_to,day_items,status').eq('status', 'approved').lte('date_from', vt).gte('date_to', vf).order('id')),
    loadClients()
  ]);
  const kids = {}; people.forEach((p) => { if (p.parent_id) (kids[p.parent_id] = kids[p.parent_id] || []).push(p.id); });
  const vmap = new Map();   // مندوب -> عميل -> تواريخ زياراته (شاملة الزيارات المشتركة)
  visits.forEach((v) => { if (!v.client_id) return;
    [v.user_id, ...(v.partners || [])].forEach((u) => { if (!vmap.has(u)) vmap.set(u, new Map()); const m = vmap.get(u); if (!m.has(v.client_id)) m.set(v.client_id, []); m.get(v.client_id).push(v.visit_date); }); });
  return (S.rep = { key, at: Date.now(), visits, people, plans, clients, kids, vmap, byId: Object.fromEntries(people.map((p) => [p.id, p])), cmap: Object.fromEntries(clients.map((c) => [c.id, c])) });
}
function subtree(R, id) {
  const out = new Set([id]), st = [id];
  while (st.length) { const x = st.pop(); for (const k of R.kids[x] || []) if (!out.has(k)) { out.add(k); st.push(k); } }
  return out;
}
function scopeOf(R, id) { return (id === S.me.id && isAdminRole()) ? new Set(R.people.map((p) => p.id)) : subtree(R, id); }
function directsOf(R, id) {
  if (id === S.me.id && isAdminRole()) return R.people.filter((p) => !NO_MGR.includes(p.role) && !p.pending && (!p.parent_id || NO_MGR.includes(R.byId[p.parent_id]?.role)));
  return (R.kids[id] || []).map((k) => R.byId[k]).filter((p) => p && !p.pending);
}
function computeStats(R, f, to, scope, gov) {
  const okGov = (c) => !gov || (c && c.governorate === gov);
  const inRange = R.visits.filter((v) => v.visit_date >= f && v.visit_date <= to);
  const credited = inRange.filter((v) => (scope.has(v.user_id) || (v.partners || []).some((x) => scope.has(x))) && (!gov || okGov(R.cmap[v.client_id])));
  const cs = R.clients.filter((c) => scope.has(c.owner_id) && okGov(c));
  const seen = new Set(inRange.filter((v) => v.client_id).map((v) => v.client_id));
  const covOf = (arr) => arr.length ? Math.round((arr.filter((c) => seen.has(c.id)).length / arr.length) * 100) : null;
  let planned = 0, done = 0;
  R.plans.forEach((p) => {
    if (!scope.has(p.user_id)) return;
    const a = p.date_from > f ? p.date_from : f, b = p.date_to < to ? p.date_to : to, m = R.vmap.get(p.user_id);
    planDays(p).forEach((d) => { if (d.date < f || d.date > to) return;
      d.ids.forEach((id) => { if (!okGov(R.cmap[id])) return; planned++; if ((m?.get(id) || []).some((x) => x >= a && x <= b)) done++; }); });
  });
  const withClient = credited.filter((v) => v.client_id), distinct = new Set(withClient.map((v) => v.client_id));
  const trend = {}; credited.forEach((v) => { trend[v.visit_date] = (trend[v.visit_date] || 0) + 1; });
  return { visits: credited.length, cov: covOf(cs), covA: covOf(cs.filter((c) => c.class === 'A')), adh: planned ? Math.round((done / planned) * 100) : null,
    freq: distinct.size ? (withClient.length / distinct.size).toFixed(1) : null, clients: cs.length, trend, credited, cs };
}
const pct = (x) => x == null ? '—' : x + '%';
async function saveFile(name, b64) {
  const cap = window.Capacitor, P = cap && cap.Plugins;
  if (cap && cap.isNativePlatform && cap.isNativePlatform() && P && P.Filesystem && P.Share) {
    const r = await P.Filesystem.writeFile({ path: name, data: b64, directory: 'CACHE' });
    await P.Share.share({ title: name, url: r.uri, dialogTitle: 'حفظ / مشاركة التقرير' });
    return;
  }
  const a = document.createElement('a'); a.href = 'data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,' + b64;
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
async function exportReport(R, f, to, target, gov) {
  const X = await loadXlsx();
  const scope = scopeOf(R, target), head = ['الاسم', 'الوظيفة', 'الزيارات', 'تغطية العملاء %', 'تغطية A %', 'التزام بالخطط %', 'عدد العملاء'];
  const rows = [target === S.me.id ? S.me : R.byId[target], ...directsOf(R, target)].filter(Boolean).map((p) => {
    const st = computeStats(R, f, to, p.id === target ? new Set([p.id]) : subtree(R, p.id), gov);
    return [p.full_name, ROLES[p.role] || '', st.visits, st.cov ?? '', st.covA ?? '', st.adh ?? '', st.clients];
  });
  const st = computeStats(R, f, to, scope, gov);
  const vrows = st.credited.map((v) => [v.visit_date, (v.visit_time || '').slice(0, 5), R.byId[v.user_id]?.full_name || '', v.client_name || '', TYPES[v.client_type] || '', v.outcome || '',
    VTYPE[v.visit_type] ? VTYPE[v.visit_type][0] : '', (v.partners || []).map((x) => R.byId[x]?.full_name || '').filter(Boolean).join('، '), v.notes || '', v.followup || '']);
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([head, ...rows]), 'الفريق');
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['التاريخ', 'الوقت', 'المندوب', 'العميل', 'النوع', 'النتيجة', 'نوع الزيارة', 'مع', 'ملاحظات', 'متابعة'], ...vrows]), 'الزيارات');
  wb.Workbook = { Views: [{ RTL: true }] };
  await saveFile('تقرير-' + f + (f === to ? '' : '_' + to) + '.xlsx', X.write(wb, { type: 'base64', bookType: 'xlsx' }));
}
async function vStats(v) {
  const key = S.rng || 'week', [f, to] = rangeOf(key), gov = S.gov || '', late = S.late || 14;
  const R = await loadReport(f, to);
  let target = S.target && (R.byId[S.target] || S.target === S.me.id) ? S.target : S.me.id;
  const scope = scopeOf(R, target), st = computeStats(R, f, to, scope, gov);
  const directs = directsOf(R, target);
  const govs = [...new Set(R.clients.filter((c) => scope.has(c.owner_id) && c.governorate).map((c) => c.governorate))].sort();
  const days = []; for (let d = to; d >= f && days.length < 62; d = addDays(d, -1)) days.unshift(d);
  const mx = Math.max(1, ...days.map((d) => st.trend[d] || 0));
  const rows = directs.map((p) => ({ p, s: computeStats(R, f, to, subtree(R, p.id), gov) })).sort((a, b) => b.s.visits - a.s.visits);
  const rmax = Math.max(1, ...rows.map((r) => r.s.visits));
  const t = today(), lastV = {}; R.visits.forEach((x) => { if (x.client_id && (!lastV[x.client_id] || x.visit_date > lastV[x.client_id])) lastV[x.client_id] = x.visit_date; });
  const lateList = st.cs.map((c) => ({ c, d: lastV[c.id] ? Math.round((new Date(t) - new Date(lastV[c.id])) / 864e5) : 9999 })).filter((x) => x.d >= late)
    .sort((a, b) => (a.c.class === 'A' ? 0 : 1) - (b.c.class === 'A' ? 0 : 1) || b.d - a.d);
  const shown = S.lateAll ? lateList : lateList.slice(0, 12);
  const tname = target === S.me.id ? 'كل اللي تحتي' : (R.byId[target]?.full_name || '');
  v.innerHTML = `
    ${banner()}
    ${target !== S.me.id ? `<div class="row" style="margin-bottom:10px"><button class="btn sec sm" id="st_back">← رجوع</button><b class="grow">${esc(tname)} <span class="muted">${esc(ROLES[R.byId[target]?.role] || '')}</span></b></div>` : ''}
    <div class="seg" style="overflow-x:auto">${Object.entries(RANGES).map(([k, n]) => `<button data-r="${k}" class="${k === key ? 'on' : ''}">${n}</button>`).join('')}</div>
    ${key === 'custom' ? `<div class="row" style="margin-bottom:10px"><input id="st_f" type="date" value="${f}"><input id="st_t" type="date" value="${to}"></div>` : ''}
    <div class="row" style="margin-bottom:10px">
      <select id="st_g" class="grow"><option value="">كل المحافظات</option>${govs.map((g) => `<option ${g === gov ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
      ${isMgr() ? '<button class="btn sec sm" id="st_x">📥 إكسيل</button>' : ''}</div>
    <div class="card"><div class="stat">
      <div><b>${st.visits}</b><span class="muted">زيارات</span></div>
      <div><b>${pct(st.cov)}</b><span class="muted">تغطية العملاء</span></div>
      <div><b>${pct(st.covA)}</b><span class="muted">تغطية A</span></div>
      <div><b>${pct(st.adh)}</b><span class="muted">التزام بالخطط</span></div>
      <div><b>${st.freq ?? '—'}</b><span class="muted">متوسط التكرار</span></div>
      <div><b>${st.clients}</b><span class="muted">العملاء</span></div></div></div>
    ${days.length > 1 ? `<div class="card"><h3>الزيارات يوم بيوم</h3><div style="display:flex;align-items:flex-end;gap:2px;height:80px">${days.map((d) => `<div title="${d}: ${st.trend[d] || 0}" style="flex:1;background:var(--brand);border-radius:3px 3px 0 0;height:${Math.max(2, ((st.trend[d] || 0) / mx) * 100)}%"></div>`).join('')}</div></div>` : ''}
    ${rows.length ? `<div class="card"><h3>مقارنة الفريق</h3>${rows.map(({ p, s }) => `
      <div style="margin-bottom:12px;cursor:pointer" data-t="${p.id}"><div class="row"><span class="grow"><b>${esc(p.full_name)}</b> <span class="muted">${esc(ROLES[p.role] || '')}</span></span><b>${s.visits}</b></div>
        <div class="bar"><i style="width:${(s.visits / rmax) * 100}%"></i></div>
        <div class="muted">تغطية ${pct(s.cov)} • تغطية A ${pct(s.covA)} • التزام ${pct(s.adh)}</div></div>`).join('')}</div>` : ''}
    <div class="card"><h3>عملاء متأخرين (${lateList.length})</h3>
      <div class="seg">${[14, 30, 60, 90].map((n) => `<button data-l="${n}" class="${n === late ? 'on' : ''}">${n} يوم</button>`).join('')}</div>
      ${shown.length ? shown.map(({ c, d }) => `<div class="item"><div class="ic">${TICON[c.type]}</div><div class="grow"><b>${esc(c.name)}</b>${c.class ? ` <span class="chip">${esc(c.class)}</span>` : ''}
        <div class="muted">${[c.governorate, c.city].filter(Boolean).map(esc).join(' • ')} • ${d >= 9999 ? 'ما اتزارش' : 'من ' + d + ' يوم'}${R.byId[c.owner_id] && c.owner_id !== S.me.id ? ' • 👤 ' + esc(R.byId[c.owner_id].full_name) : ''}</div></div></div>`).join('')
        : '<div class="empty">كله اتزار ✔</div>'}
      ${lateList.length > 12 ? `<button class="btn sec sm block" id="st_all">${S.lateAll ? 'عرض أقل' : 'عرض الكل (' + lateList.length + ')'}</button>` : ''}</div>
    <div id="st_drill"></div>`;
  v.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { S.rng = b.dataset.r; vStats(v); });
  v.querySelectorAll('[data-l]').forEach((b) => b.onclick = () => { S.late = Number(b.dataset.l); S.lateAll = false; vStats(v); });
  v.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => { S.target = b.dataset.t; navPush(); vStats(v); });
  $('#st_g').onchange = (e) => { S.gov = e.target.value; vStats(v); };
  const fi = $('#st_f'), ti = $('#st_t');
  if (fi) { fi.onchange = () => { S.cf = fi.value; vStats(v); }; ti.onchange = () => { S.ct = ti.value; vStats(v); }; }
  const all = $('#st_all'); if (all) all.onclick = () => { S.lateAll = !S.lateAll; vStats(v); };
  const back = $('#st_back'); if (back) back.onclick = () => { const par = R.byId[target]?.parent_id; S.target = (par && scopeOf(R, S.me.id).has(par) && par !== S.me.id) ? par : null; navPush(); vStats(v); };
  const x = $('#st_x'); if (x) x.onclick = (e) => run(e.target, () => exportReport(R, f, to, target, gov));
  if (target !== S.me.id) {
    const mine15 = R.visits.filter((q) => q.user_id === target || (q.partners || []).includes(target)).slice(0, 15);
    const { data: tp } = await sb.from('visit_plans').select('*').eq('user_id', target).neq('status', 'draft').order('created_at', { ascending: false }).limit(8);
    $('#st_drill').innerHTML = `<div class="card"><h3>آخر زياراته</h3>${mine15.length ? mine15.map((q) => `<div class="item"><div class="ic">${TICON[q.client_type] || '📍'}</div>
      <div class="grow"><b>${esc(q.client_name || '')}</b><div class="muted">${fmtDate(q.visit_date)} • ${esc(q.outcome || '')}${q.user_id !== target ? ' • مشترك' : ''}</div></div></div>`).join('') : '<div class="empty">مفيش زيارات</div>'}</div>
      <div class="card"><h3>خططه</h3>${(tp || []).length ? tp.map((p) => `<div class="item"><div class="grow"><b>${planTitle(p)}</b><div class="muted">${planItems(p).length} عميل</div></div><span class="chip ${PSTAT[p.status][1]}">${PSTAT[p.status][0]}</span></div>`).join('') : '<div class="empty">مفيش خطط</div>'}</div>`;
  }
}

