// =====================================================================
// scripts/dong-goi-app.mjs
// Gom những file webapp đọc lúc chạy vào thư mục www/ — để đóng gói thành
// ứng dụng PC (Electron / Tauri) và điện thoại iOS / Android (Capacitor).
//
// Chạy:  node scripts/dong-goi-app.mjs     (hoặc: npm run dong-goi)
//
// Vì sao cần: project còn chứa sql/, HUONG-DAN.md, PRO-VIP.md, docs/,
// scripts/... không cần đưa vào app. www/ chỉ có đúng những file app đọc
// lúc chạy, nên app nhỏ và không lộ tài liệu / câu SQL.
//
// Sau khi gom (khi làm app — xem docs/APP-DA-NEN-TANG.md):
//   npx cap sync
//   npx cap open android   (hoặc: npx cap open ios)
// =====================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GOC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DI = path.join(GOC, 'www');

// Thư mục và file app đọc lúc chạy.
const THU_MUC = ['css', 'js', 'assets', 'vendor'];
const FILE = [
  'index.html',
  'don-hang.html',
  'bao-cao.html',
  'cap-hang.html',
  'cong-trinh.html',
  'cong-ty.html',
  'du-lieu-chuyen.html',
  'in-phieu.html',
  'in-can-xe.html',
  'quan-tri.html',
  'manifest.webmanifest',
  'sw.js',
];

let dem = 0;

function saoChep(nguon, dich) {
  const thongTin = fs.statSync(nguon);
  if (thongTin.isDirectory()) {
    fs.mkdirSync(dich, { recursive: true });
    for (const ten of fs.readdirSync(nguon)) {
      if (ten === '.DS_Store' || ten === 'Thumbs.db' || ten === 'desktop.ini') continue;
      saoChep(path.join(nguon, ten), path.join(dich, ten));
    }
    return;
  }
  if (nguon.endsWith('.map') || nguon.endsWith('.md') || nguon.endsWith('.sql')) return;
  fs.mkdirSync(path.dirname(dich), { recursive: true });
  fs.copyFileSync(nguon, dich);
  dem++;
}

fs.rmSync(DI, { recursive: true, force: true });
fs.mkdirSync(DI, { recursive: true });

for (const ten of THU_MUC) {
  const nguon = path.join(GOC, ten);
  if (!fs.existsSync(nguon)) {
    console.warn('  ! thiếu thư mục ' + ten + ' — bỏ qua');
    continue;
  }
  saoChep(nguon, path.join(DI, ten));
}
for (const ten of FILE) {
  const nguon = path.join(GOC, ten);
  if (!fs.existsSync(nguon)) {
    console.warn('  ! thiếu file ' + ten + ' — bỏ qua');
    continue;
  }
  saoChep(nguon, path.join(DI, ten));
}

console.log('');
console.log('  Đã gom ' + dem + ' file vào www/');
console.log('');
console.log('  Bước sau (khi làm app — xem docs/APP-DA-NEN-TANG.md):');
console.log('    npx cap sync');
console.log('    npx cap open android  /  npx cap open ios');
console.log('');
