'use strict';
/* ---------- العملاء ---------- */
async function vClients(v) {
  const list = await loadClients();
  let extra = [];
  try { const r = await sb.from('client_cities').select('*'); extra = r.data || []; } catch (_) { /* أوفلاين */ }
  S.cities = extra;
  if (S.cg === undefined) { S.cg = null; S.cc = null; }
  const ownerNames = {};
  if (isMgr()) { try { const { data } = await sb.from('profiles').select('id,full_name'); (data || []).forEach((p) => ownerNames[p.id] = p.full_name); } catch (_) {} }
  const lab = (x) => x || 'غير محدد';
  const itemHtml = (c) => `
      <div class="item" data-id="${c.id}"><div class="ic">${TICON[c.type]}</div>
        <div class="grow"><b>${esc(c.name)}</b>
          <div class="muted">${[c.specialty, c.governorate, c.city, c.area].filter(Boolean).map(esc).join(' • ')}${!mine(c) ? ' • 👤 ' + esc(ownerNames[c.owner_id] || '') : ''}</div></div>
        ${c.phone ? `<a class="btn sec sm" href="tel:${esc(c.phone)}" onclick="event.stopPropagation()">📞</a>` : ''}
        ${mine(c) ? `<button class="btn sm" data-visit="${c.id}">زيارة</button>` : ''}</div>`;
  const bindItems = (box, rows) => {
    box.querySelectorAll('.item[data-id]').forEach((it) => it.onclick = () => { const c = rows.find((x) => x.id === it.dataset.id); if (mine(c)) clientModal(c); else clientInfoModal(c); });
    box.querySelectorAll('[data-visit]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); visitModal(b.dataset.visit); });
  };
  const draw = () => {
    const q = S.q.toLowerCase(), box = $('#cl'), bc = $('#bc');
    const base = list.filter((c) => S.clientFilter === 'all' || c.type === S.clientFilter);
    const flat = q || S.clientFilter !== 'all';
    if (flat && q) {
      const rows = base.filter((c) => (c.name + ' ' + (c.city || '') + ' ' + (c.area || '') + ' ' + (c.specialty || '') + ' ' + (c.governorate || '')).toLowerCase().includes(q));
      bc.innerHTML = '';
      box.innerHTML = rows.length ? rows.slice(0, 200).map(itemHtml).join('') + (rows.length > 200 ? `<div class="empty">عرض أول 200 من ${rows.length} — استخدم البحث</div>` : '') : '<div class="empty">مفيش عملاء</div>';
      return bindItems(box, rows);
    }
    // مسار: محافظة › مدينة › عملاء
    bc.innerHTML = `<div class="row wrap" style="margin-bottom:8px">
      <button class="btn sec sm" data-bc="root">كل المحافظات</button>
      ${S.cg !== null ? `<button class="btn sec sm" data-bc="gov">› ${esc(lab(S.cg))}</button>` : ''}
      ${S.cc !== null ? `<span class="chip">› ${esc(lab(S.cc))}</span>` : ''}</div>`;
    bc.querySelectorAll('[data-bc]').forEach((b) => b.onclick = () => { if (b.dataset.bc === 'root') { S.cg = null; S.cc = null; } else S.cc = null; draw(); });
    if (S.cg === null) {
      const gs = new Map();
      base.forEach((c) => { const g = c.governorate || ''; const o = gs.get(g) || { n: 0, cities: new Set() }; o.n++; o.cities.add(c.city || ''); gs.set(g, o); });
      extra.forEach((x) => { const o = gs.get(x.governorate) || { n: 0, cities: new Set() }; if (x.city) o.cities.add(x.city); gs.set(x.governorate, o); });
      const arr = [...gs.entries()].sort((a, b) => (a[0] === '') - (b[0] === '') || a[0].localeCompare(b[0], 'ar'));
      box.innerHTML = (arr.map(([g, o], i) => `<div class="item" data-gi="${i}"><div class="ic">🗺️</div><div class="grow"><b>${esc(lab(g))}</b><div class="muted">${o.n} عميل • ${[...o.cities].filter(Boolean).length} مدينة</div></div>
        ${o.n === 0 && g ? `<button class="btn bad sm" data-dg="${i}">حذف</button>` : ''}</div>`).join('') || '<div class="empty">مفيش عملاء — ضيف محافظة أو ارفع إكسيل</div>')
        + `<button class="btn sec block" id="addg" style="margin-top:8px">＋ محافظة</button>`;
      box.querySelectorAll('[data-gi]').forEach((it) => it.onclick = () => { S.cg = arr[+it.dataset.gi][0]; S.cc = null; draw(); });
      box.querySelectorAll('[data-dg]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); run(b, async () => {
        const g = arr[+b.dataset.dg][0]; if (!confirm('حذف المحافظة ' + g + '؟')) return;
        const { error } = await sb.from('client_cities').delete().eq('governorate', g); if (error) throw error;
        extra = extra.filter((x) => x.governorate !== g); S.cities = extra; draw();
      }); });
      $('#addg').onclick = (e) => run(e.target, async () => {
        const g = (prompt('اسم المحافظة') || '').trim(); if (!g) return;
        const { data, error } = await sb.from('client_cities').insert({ company_id: S.me.company_id, governorate: g, city: '' }).select();
        if (error) throw error; extra = extra.concat(data || []); S.cities = extra; S.cg = g; S.cc = null; draw();
      });
    } else if (S.cc === null) {
      const gl = base.filter((c) => (c.governorate || '') === S.cg), cs = new Map();
      gl.forEach((c) => cs.set(c.city || '', (cs.get(c.city || '') || 0) + 1));
      extra.filter((x) => x.governorate === S.cg && x.city).forEach((x) => { if (!cs.has(x.city)) cs.set(x.city, 0); });
      const arr = [...cs.entries()].sort((a, b) => (a[0] === '') - (b[0] === '') || a[0].localeCompare(b[0], 'ar'));
      box.innerHTML = (arr.map(([c, n], i) => `<div class="item" data-ci="${i}"><div class="ic">🏙️</div><div class="grow"><b>${esc(lab(c))}</b><div class="muted">${n} عميل</div></div>
        ${n === 0 && c ? `<button class="btn bad sm" data-dc="${i}">حذف</button>` : ''}</div>`).join('') || '<div class="empty">مفيش مدن</div>')
        + (S.cg ? `<button class="btn sec block" id="addcity" style="margin-top:8px">＋ مدينة في ${esc(S.cg)}</button>` : '');
      box.querySelectorAll('[data-ci]').forEach((it) => it.onclick = () => { S.cc = arr[+it.dataset.ci][0]; draw(); });
      box.querySelectorAll('[data-dc]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); run(b, async () => {
        const c = arr[+b.dataset.dc][0]; if (!confirm('حذف المدينة ' + c + '؟')) return;
        const { error } = await sb.from('client_cities').delete().eq('governorate', S.cg).eq('city', c); if (error) throw error;
        extra = extra.filter((x) => !(x.governorate === S.cg && x.city === c)); S.cities = extra; draw();
      }); });
      const ac = $('#addcity');
      if (ac) ac.onclick = (e) => run(e.target, async () => {
        const c = (prompt('اسم المدينة') || '').trim(); if (!c) return;
        const { data, error } = await sb.from('client_cities').insert({ company_id: S.me.company_id, governorate: S.cg, city: c }).select();
        if (error) { if (error.code === '23505') throw new Error('المدينة موجودة'); throw error; }
        extra = extra.concat(data || []); S.cities = extra; draw();
      });
    } else {
      const rows = base.filter((c) => (c.governorate || '') === S.cg && (c.city || '') === S.cc);
      box.innerHTML = rows.length ? rows.map(itemHtml).join('') : '<div class="empty">مفيش عملاء هنا</div>';
      bindItems(box, rows);
    }
  };
  v.innerHTML = `
    ${banner()}
    <div class="row" style="margin-bottom:10px"><input id="cq" placeholder="🔍 بحث…" value="${esc(S.q)}" class="grow">
      <button class="btn" id="addc">+ عميل</button></div>
    <div class="row" style="margin-bottom:10px"><button class="btn sec sm grow" id="xl">📥 رفع إكسيل</button></div>
    <div class="seg">${[['all', 'الكل'], ...Object.entries(TYPES)].map(([k, n]) => `<button data-f="${k}" class="${S.clientFilter === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div id="bc"></div>
    <div class="card" id="cl"></div>`;
  $('#cq').oninput = (e) => { S.q = e.target.value; draw(); };
  v.querySelectorAll('.seg button').forEach((b) => b.onclick = () => { S.clientFilter = b.dataset.f; v.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b)); draw(); });
  $('#addc').onclick = () => clientModal();
  $('#xl').onclick = excelModal;
  draw();
}
function citiesDatalists() {
  const gs = new Set(), cs = new Set();
  (S.clients || []).forEach((c) => { if (c.governorate) gs.add(c.governorate); if (c.city) cs.add(c.city); });
  (S.cities || []).forEach((x) => { if (x.governorate) gs.add(x.governorate); if (x.city) cs.add(x.city); });
  const o = (set) => [...set].sort((a, b) => a.localeCompare(b, 'ar')).map((x) => `<option value="${esc(x)}">`).join('');
  return `<datalist id="dl_g">${o(gs)}</datalist><datalist id="dl_c">${o(cs)}</datalist>`;
}
function clientModal(c) {
  c = c || {};
  modal(`
    <h3>${c.id ? 'تعديل عميل' : 'عميل جديد'}</h3>
    <label>النوع</label><select id="c_t">${Object.entries(TYPES).map(([k, n]) => `<option value="${k}" ${c.type === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label>الاسم</label><input id="c_n" value="${esc(c.name)}">
    <label>التخصص</label><input id="c_s" value="${esc(c.specialty)}">
    <div class="row"><div class="grow"><label>المحافظة</label><input id="c_g" list="dl_g" value="${esc(c.governorate || (S.cg || ''))}"></div>
      <div class="grow"><label>المدينة</label><input id="c_ci" list="dl_c" value="${esc(c.city || (c.id ? '' : (S.cc || '')))}"></div></div>
    ${citiesDatalists()}
    <label>المنطقة</label><input id="c_a" value="${esc(c.area)}">
    <label>العنوان</label><input id="c_ad" value="${esc(c.address)}">
    <div class="row"><div class="grow"><label>التليفون</label><input id="c_p" value="${esc(c.phone)}" inputmode="tel" dir="ltr"></div>
      <div class="grow"><label>الفئة</label><input id="c_cl" value="${esc(c.class)}" placeholder="A / B / C"></div></div>
    <label>ملاحظات</label><textarea id="c_no">${esc(c.notes)}</textarea>
    ${c.id ? locsHtml(c, false) : ''}
    <div class="muted" id="c_loc">${c.lat ? '' : (c.id ? 'الموقع هيتسجل تلقائي في أول زيارة.' : 'الموقع هيتسجل تلقائي في أول زيارة، أو حدده دلوقتي.')}</div>
    ${c.id && c.lat ? '<button class="btn sec sm" id="c_gps2" style="margin-top:6px">➕ إضافة موقع تاني</button>' : (!c.lat ? '<button class="btn sec sm" id="c_gps" style="margin-top:6px">📍 تحديد موقعي الحالي للعميل</button>' : '')}
    <div class="row" style="margin-top:12px"><button class="btn grow" id="c_save">حفظ</button>
      ${c.id ? '<button class="btn bad" id="c_del">حذف</button>' : ''}<button class="btn sec" onclick="document.getElementById('modal').remove()">إلغاء</button></div>`);
  let lat = c.lat || null, lng = c.lng || null;
  const g1 = $('#c_gps');
  if (g1) g1.onclick = (e) => run(e.target, async () => {
    const p = await getPos();
    if (c.id) { const { error } = await sb.rpc('add_client_location', { p_client: c.id, p_lat: p.latitude, p_lng: p.longitude, p_label: null }); if (error) throw error; S.clients = null; closeModal(); toast('تم تحديد الموقع ✔'); go('clients'); }
    else { lat = p.latitude; lng = p.longitude; $('#c_loc').textContent = '📍 تم تحديد الموقع'; }
  });
  const g2 = $('#c_gps2');
  if (g2) g2.onclick = (e) => run(e.target, async () => {
    const label = prompt('اسم المكان (مثال: العيادة التانية)') || null;
    const p = await getPos();
    const { error } = await sb.rpc('add_client_location', { p_client: c.id, p_lat: p.latitude, p_lng: p.longitude, p_label: label }); if (error) throw error;
    S.clients = null; closeModal(); toast('تمت إضافة الموقع ✔'); go('clients');
  });
  $('#c_save').onclick = (e) => run(e.target, async () => {
    if (!val('c_n')) throw new Error('اكتب الاسم');
    const row = { type: val('c_t'), name: val('c_n'), specialty: val('c_s') || null, governorate: val('c_g') || null, city: val('c_ci') || null,
      area: val('c_a') || null, address: val('c_ad') || null, phone: val('c_p') || null, class: val('c_cl') || null, notes: val('c_no') || null };
    if (!c.id) { row.lat = lat; row.lng = lng; }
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

const mapLink = (la, ln) => `https://maps.google.com/?q=${la},${ln}`;
function locsHtml(c, canRemove) {
  const items = [];
  if (c.lat != null) items.push({ idx: -1, label: 'الموقع الأساسي', lat: c.lat, lng: c.lng });
  (c.locs || []).forEach((l, i) => items.push({ idx: i, label: l.label || 'موقع إضافي', lat: l.lat, lng: l.lng }));
  if (!items.length) return '<div class="muted">الموقع لسه متسجلش.</div>';
  return `<div class="card" style="margin:8px 0">${items.map((l) => `<div class="row" style="padding:4px 0"><span class="grow">📍 ${esc(l.label)}</span>
    <a class="btn sec sm" target="_blank" rel="noopener" href="${mapLink(l.lat, l.lng)}">خريطة</a>
    ${canRemove ? `<button class="btn bad sm" data-rl="${l.idx}">حذف</button>` : ''}</div>`).join('')}</div>`;
}
function clientInfoModal(c) {
  modal(`
    <h3>${TICON[c.type]} ${esc(c.name)}</h3>
    <div class="muted">${[c.specialty, c.governorate, c.city, c.area, c.address].filter(Boolean).map(esc).join(' • ')}</div>
    ${c.phone ? `<p><a class="btn sec sm" href="tel:${esc(c.phone)}">📞 ${esc(c.phone)}</a></p>` : ''}
    <label>المواقع</label>${locsHtml(c, true)}
    <button class="btn sec block" style="margin-top:8px" onclick="document.getElementById('modal').remove()">إغلاق</button>`);
  document.querySelectorAll('[data-rl]').forEach((b) => b.onclick = () => run(b, async () => {
    if (!confirm('حذف الموقع؟')) return;
    const { error } = await sb.rpc('remove_client_location', { p_client: c.id, p_idx: Number(b.dataset.rl) }); if (error) throw error;
    S.clients = null; closeModal(); toast('تم الحذف'); go('clients');
  }));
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
  gov: ['المحافظة', 'محافظة', 'governorate'],
  specialty: ['التخصص', 'specialty', 'speciality'], city: ['المدينة', 'city', 'المركز'], area: ['المنطقة', 'area', 'الحي'],
  address: ['العنوان', 'address'], phone: ['التليفون', 'الهاتف', 'الموبايل', 'رقم التليفون', 'phone', 'mobile', 'تليفون'],
  class: ['الفئة', 'class', 'category', 'التصنيف']
};
function excelModal() {
  modal(`
    <h3>رفع عملاء من إكسيل</h3>
    <p class="muted">أول صف = العناوين: الاسم (إجباري)، المحافظة، المدينة، المنطقة، التخصص، العنوان، التليفون، الفئة.</p>
    <button class="btn sec sm" id="x_tpl">⬇️ تحميل نموذج جاهز</button>
    <label>النوع</label><select id="x_t">${Object.entries(TYPES).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
    <label>المحافظة (لو مش مكتوبة في الملف)</label><input id="x_g" list="dl_g" placeholder="مثال: القاهرة" value="${esc(S.cg || '')}">${citiesDatalists()}
    <label>الملف</label><input id="x_f" type="file" accept=".xlsx,.xls,.csv">
    <label class="row" style="gap:8px;margin:8px 0 0;color:var(--ink)"><input type="checkbox" id="x_skip" checked style="width:auto"> تخطي المكرر (نفس الاسم والمدينة)</label>
    <div id="x_s" class="muted" style="margin-top:8px"></div>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="x_go" disabled>رفع</button><button class="btn sec" onclick="document.getElementById('modal').remove()">إلغاء</button></div>`);
  let parsed = [];
  const key = (n, c) => (n + '|' + (c || '')).toLowerCase().replace(/\s+/g, ' ').trim();
  const pick = (r, keys) => { for (const k of Object.keys(r)) if (keys.includes(String(k).trim().toLowerCase()) || keys.includes(String(k).trim())) return String(r[k]).trim(); return ''; };
  $('#x_tpl').onclick = (e) => run(e.target, async () => {
    const X = await loadXlsx();
    const ws = X.utils.aoa_to_sheet([['الاسم', 'المحافظة', 'المدينة', 'المنطقة', 'التخصص', 'العنوان', 'التليفون', 'الفئة'],
      ['د. أحمد علي', 'القاهرة', 'مدينة نصر', 'الحي السابع', 'باطنة', 'شارع مصطفى النحاس', '01000000000', 'A']]);
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'عملاء');
    await saveFile('نموذج-العملاء.xlsx', X.write(wb, { type: 'base64', bookType: 'xlsx' }));
  });
  const preview = async () => {
    parsed = []; $('#x_go').disabled = true;
    const f = $('#x_f').files[0]; if (!f) return;
    const X = await loadXlsx();
    const wb = X.read(await f.arrayBuffer(), { type: 'array' });
    const rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
    const type = val('x_t'), defG = val('x_g');
    const seen = new Set((S.clients || []).filter(mine).map((c) => key(c.name, c.city)));
    let noName = 0, noGov = 0, dup = 0; const ok = [];
    rows.forEach((r) => {
      const name = pick(r, HDR.name); if (!name) { noName++; return; }
      const gov = pick(r, HDR.gov) || defG; if (!gov) { noGov++; return; }
      const o = { company_id: S.me.company_id, owner_id: S.me.id, type, governorate: gov, name,
        specialty: pick(r, HDR.specialty) || null, city: pick(r, HDR.city) || null, area: pick(r, HDR.area) || null,
        address: pick(r, HDR.address) || null, phone: pick(r, HDR.phone) || null, class: pick(r, HDR.class) || null };
      const k = key(o.name, o.city); o._dup = seen.has(k); if (o._dup) dup++; seen.add(k); ok.push(o);
    });
    parsed = ok;
    const take = $('#x_skip').checked ? ok.filter((o) => !o._dup) : ok;
    const gset = new Set(take.map((o) => o.governorate + ' › ' + (o.city || '—')));
    $('#x_s').innerHTML = `<div class="card" style="margin:0"><b>معاينة</b>
      <div>صفوف في الملف: ${rows.length}</div>
      <div>هيترفع: <b>${take.length}</b> عميل في ${gset.size} مدينة</div>
      ${dup ? `<div>مكرر: ${dup}${$('#x_skip').checked ? ' (هيتخطى)' : ' (هيترفع)'}</div>` : ''}
      ${noName ? `<div style="color:var(--bad,#b3261e)">من غير اسم (هيتخطى): ${noName}</div>` : ''}
      ${noGov ? `<div style="color:var(--bad,#b3261e)">من غير محافظة (هيتخطى): ${noGov} — اكتب المحافظة فوق أو في عمود</div>` : ''}
      <div style="margin-top:6px;overflow:auto"><table style="width:100%;font-size:12px">${take.slice(0, 5).map((o) => `<tr><td>${esc(o.name)}</td><td>${esc(o.governorate)}</td><td>${esc(o.city || '')}</td><td dir="ltr">${esc(o.phone || '')}</td></tr>`).join('')}</table></div>
      ${take.length > 5 ? `<div class="muted">… و ${take.length - 5} كمان</div>` : ''}</div>`;
    $('#x_go').disabled = !take.length; $('#x_go').textContent = take.length ? 'رفع ' + take.length + ' عميل' : 'مفيش حاجة تترفع';
  };
  $('#x_f').onchange = (e) => run(null, preview).catch(() => {});
  ['x_t', 'x_g', 'x_skip'].forEach((id) => { $('#' + id).onchange = () => { if ($('#x_f').files[0]) run(null, preview); }; });
  $('#x_go').onclick = (e) => run(e.target, async () => {
    const out = (($('#x_skip').checked) ? parsed.filter((o) => !o._dup) : parsed).map(({ _dup, ...r }) => r);
    if (!out.length) throw new Error('مفيش صفوف صالحة');
    for (let i = 0; i < out.length; i += 200) {
      $('#x_s').textContent = `جاري الرفع… ${Math.min(i + 200, out.length)} / ${out.length}`;
      const { error } = await sb.from('clients').insert(out.slice(i, i + 200)); if (error) throw error;
    }
    closeModal(); S.clients = null; toast(`تم رفع ${out.length} عميل ✔`); go('clients');
  });
}

