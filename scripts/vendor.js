// ينسخ مكتبات supabase و xlsx داخل www/vendor عشان التطبيق يشتغل من غير CDN
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, '..', 'www', 'vendor');
fs.mkdirSync(out, { recursive: true });
fs.copyFileSync(require.resolve('@supabase/supabase-js/dist/umd/supabase.js'), path.join(out, 'supabase.js'));
fs.copyFileSync(path.join(path.dirname(require.resolve('xlsx/package.json')), 'dist', 'xlsx.full.min.js'), path.join(out, 'xlsx.full.min.js'));
console.log('vendor files copied');
