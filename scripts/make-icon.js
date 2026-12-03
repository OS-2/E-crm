// يرسم أيقونة التطبيق (1024x1024) من اللوجو SVG
const sharp = require('sharp');
sharp('assets/logo.svg', { density: 300 }).resize(1024, 1024).png().toFile('assets/icon.png')
  .then(() => console.log('icon.png created'))
  .catch((e) => { console.error(e); process.exit(1); });
