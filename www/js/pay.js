/* E-CRM — شاشة الدفع (اختيار طريقة الدفع ثم التأكيد عبر واتساب) */
(function () {
'use strict';
let H = null;            // helpers من app.js
let waCache = null;

const STATUS = { pending: ['بانتظار الدفع', 'warn'], sent: ['بانتظار تأكيد الإدارة', 'warn'], confirmed: ['تم التفعيل', 'ok'] };
const money = (n) => Number(n || 0).toLocaleString('ar-EG');

function init(helpers) { H = helpers; }

async function whatsapp() {
  // بيتجاب من السيرفر في كل مرة عشان أي تغيير في لوحة الأدمن يظهر فوراً
  try {
    const { data } = await H.sb.from('platform_settings').select('value').eq('key', 'whatsapp').maybeSingle();
    waCache = normalizePhone(data?.value || '');
  } catch (_) { /* أوفلاين: نستخدم آخر رقم معروف */ }
  return waCache || '';
}
function normalizePhone(p) {
  let d = String(p || '').replace(/[^\d]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '20' + d.slice(1);
  return d;
}
function waLink(number, r) {
  const msg = [
    'السلام عليكم، أنا دفعت اشتراك E-CRM وعايز أأكد الدفع:',
    'الشركة: ' + (H.S.sub?.company_name || ''),
    'الباقة: ' + (r.plan_name || ''),
    'المبلغ: ' + money(r.amount) + ' ج.م',
    'طريقة الدفع: ' + (r.method_name || ''),
    'كود الطلب: ' + r.code,
    'الإيميل: ' + (H.S.me?.email || '')
  ].join('\n');
  return 'https://wa.me/' + number + '?text=' + encodeURIComponent(msg);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); H.toast('تم النسخ'); } catch (_) { H.toast('مقدرتش أنسخ، انسخه بإيدك'); }
}

/* آخر طلب مفتوح للشركة (بانتظار الدفع أو بانتظار التأكيد) */
async function openRequest() {
  const { data } = await H.sb.from('payment_requests').select('*').in('status', ['pending', 'sent'])
    .order('created_at', { ascending: false }).limit(1);
  return (data && data[0]) || null;
}

/* كارت حالة الطلب (يظهر في حسابي وفي شاشة انتهاء الاشتراك) */
async function statusHtml(req) {
  if (!req) return '';
  const st = STATUS[req.status] || [req.status, ''];
  const n = await whatsapp();
  return `<div class="card" id="pay_status">
    <h3>طلب الاشتراك <span class="chip ${st[1]}">${st[0]}</span></h3>
    <div class="muted">${H.esc(req.plan_name || '')} • ${money(req.amount)} ج.م • ${H.esc(req.method_name || '')}</div>
    <div style="font-size:22px;font-weight:700;letter-spacing:2px;margin:8px 0" dir="ltr">${H.esc(req.code)}</div>
    <div class="row wrap">
      ${req.status === 'pending' ? '<button class="btn sm" id="pay_resume">كمّل الدفع</button>' : ''}
      ${n ? '<a class="btn ok sm" id="pay_wa" href="' + H.esc(waLink(n, req)) + '" target="_blank" rel="noopener">تأكيد عبر واتساب</a>' : ''}
    </div></div>`;
}
function bindStatus(req, onDone) {
  const b = document.getElementById('pay_resume');
  if (b && req) b.onclick = () => resume(req, onDone);
  const wa = document.getElementById('pay_wa');
  if (wa && req && req.status === 'pending') wa.addEventListener('click', () => { H.sb.rpc('mark_payment_sent', { p_id: req.id }); });
}

/* فتح شاشة الدفع لباقة */
async function open(planId, onDone) {
  H.modal('<p class="empty">جاري التحميل…</p>');
  try {
    const [{ data: plan }, { data: methods }] = await Promise.all([
      H.sb.from('plans').select('*').eq('id', planId).maybeSingle(),
      H.sb.from('payment_methods').select('*').eq('active', true).order('sort')
    ]);
    const n = await whatsapp();
    if (!plan) throw new Error('الباقة غير متاحة');
    if (!methods || !methods.length) {
      H.modal(`<h3>${H.esc(plan.name)}</h3>
        <div class="card">طرق الدفع لسه مش متاحة. تواصل مع الإدارة لإتمام الاشتراك.</div>
        ${n ? '<a class="btn ok block" target="_blank" rel="noopener" href="https://wa.me/' + n + '">تواصل عبر واتساب</a>' : ''}
        <button class="btn sec block" style="margin-top:8px" id="pay_x">إغلاق</button>`);
      document.getElementById('pay_x').onclick = () => { H.closeModal(); if (onDone) onDone(); };
      return;
    }
    let chosen = null;
    H.modal(`
      <h3>الدفع — ${H.esc(plan.name)}</h3>
      <div class="card"><div class="row"><div class="grow muted">${plan.months} شهر${plan.max_users ? ' • حتى ' + plan.max_users + ' مستخدم' : ''}</div>
        <b style="font-size:20px">${money(plan.price)} <span class="muted">ج.م</span></b></div></div>
      <label>اختار طريقة الدفع</label>
      <div id="pay_methods">${methods.map((m) => `
        <button class="btn sec block" style="margin-bottom:8px;text-align:right" data-m="${m.id}">${H.esc(m.name)}</button>`).join('')}</div>
      <div class="row" style="margin-top:8px"><button class="btn grow" id="pay_go" disabled>متابعة</button>
        <button class="btn sec" id="pay_x">إلغاء</button></div>`);
    document.getElementById('pay_x').onclick = () => H.closeModal();
    document.querySelectorAll('#pay_methods [data-m]').forEach((b) => b.onclick = () => {
      chosen = b.dataset.m;
      document.querySelectorAll('#pay_methods [data-m]').forEach((x) => { x.className = 'btn block' + (x === b ? '' : ' sec'); x.style.marginBottom = '8px'; x.style.textAlign = 'right'; });
      document.getElementById('pay_go').disabled = false;
    });
    document.getElementById('pay_go').onclick = (e) => H.run(e.target, async () => {
      const { data, error } = await H.sb.rpc('create_payment_request', { p_plan: planId, p_method: chosen });
      if (error) throw error;
      showInstructions(data, onDone);
    });
  } catch (e) { H.closeModal(); H.toast(H.errMsg(e)); }
}

/* استكمال طلب معلّق */
async function resume(req, onDone) {
  const { data: m } = await H.sb.from('payment_methods').select('*').eq('id', req.method_id).maybeSingle();
  showInstructions({
    id: req.id, code: req.code, amount: req.amount, plan_name: req.plan_name, method_name: req.method_name,
    account: m?.account || '', holder: m?.holder || '', instructions: m?.instructions || ''
  }, onDone);
}

/* خطوة 2: بيانات التحويل */
function showInstructions(r, onDone) {
  H.modal(`
    <h3>حوّل المبلغ</h3>
    <div class="card" style="text-align:center">
      <div class="muted">المبلغ المطلوب</div>
      <div style="font-size:28px;font-weight:700">${money(r.amount)} <span class="muted" style="font-size:15px">ج.م</span></div>
      <div class="muted" style="margin-top:6px">${H.esc(r.plan_name || '')} — ${H.esc(r.method_name || '')}</div>
    </div>
    <div class="card">
      <div class="muted">${H.esc(r.method_name || 'الحساب')}</div>
      <div style="font-size:24px;font-weight:700;letter-spacing:1px;margin:4px 0;word-break:break-all" dir="ltr">${H.esc(r.account || '—')}</div>
      ${r.holder ? '<div class="muted">باسم: ' + H.esc(r.holder) + '</div>' : ''}
      ${r.instructions ? '<p style="margin:8px 0 0">' + H.esc(r.instructions) + '</p>' : ''}
      <button class="btn sec sm" id="pay_cp" style="margin-top:8px">نسخ الرقم</button>
    </div>
    <div class="card" style="text-align:center"><div class="muted">كود طلبك (اكتبه في ملاحظة التحويل لو أمكن)</div>
      <div style="font-size:24px;font-weight:700;letter-spacing:3px" dir="ltr">${H.esc(r.code)}</div></div>
    <button class="btn ok block" id="pay_done">✔ دفعت</button>
    <button class="btn sec block" style="margin-top:8px" id="pay_later">هدفع بعدين</button>`);
  document.getElementById('pay_cp').onclick = () => copy(r.account || '');
  document.getElementById('pay_later').onclick = () => { H.closeModal(); if (onDone) onDone(); };
  document.getElementById('pay_done').onclick = async () => {
    const pending = H.sb.rpc('mark_payment_sent', { p_id: r.id });   // بيتسجل في الخلفية والرسالة التالية تظهر فوراً
    await showWhatsApp(r, onDone);
    try { const { error } = await pending; if (error) throw error; } catch (e) { H.toast(H.errMsg(e)); }
  };
}

/* خطوة 3: التأكيد عبر واتساب */
async function showWhatsApp(r, onDone) {
  const n = await whatsapp();
  H.modal(`
    <h3>تم تسجيل طلبك ✔</h3>
    <div class="card" style="text-align:center">
      ${n ? 'ابعت تأكيد الدفع (ومعاه صورة التحويل) على الواتساب، وهيتم تفعيل اشتراكك بعد التأكد من وصول المبلغ.'
          : 'هتتواصل معاك الإدارة لتأكيد الدفع. خلي كود الطلب معاك:'}
      <div style="font-size:22px;font-weight:700;letter-spacing:3px;margin-top:8px" dir="ltr">${H.esc(r.code)}</div>
    </div>
    ${n ? '<a class="btn ok block" id="pay_wa2" target="_blank" rel="noopener" href="' + H.esc(waLink(n, r)) + '">تأكيد الدفع عبر واتساب</a>' : ''}
    <button class="btn sec block" style="margin-top:8px" id="pay_close">إغلاق</button>`);
  document.getElementById('pay_close').onclick = () => { H.closeModal(); if (onDone) onDone(); };
}

window.ECRM_PAY = { init, open, openRequest, statusHtml, bindStatus };
})();
