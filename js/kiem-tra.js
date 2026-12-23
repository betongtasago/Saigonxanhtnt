// =====================================================================
// js/kiem-tra.js
// Kiểm tra cú pháp và cấu trúc toàn bộ file JavaScript + HTML của dự án.
//
// Chạy:  node js/kiem-tra.js
// Không cần cài gì. Chỉ dùng thư viện chuẩn của Node.
//
// Mục đích: bắt lỗi cú pháp trước khi mở trình duyệt, và bắt các lỗi
// hay gặp khác mà trình duyệt chỉ báo bằng màn hình trắng.
// =====================================================================

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const GOC = path.resolve(process.cwd());

let soLoi = 0;
let soCanhBao = 0;

function loi(msg) {
  console.log('  ✗ LỖI   ' + msg);
  soLoi++;
}
function canhBao(msg) {
  console.log('  ! CẢNH BÁO ' + msg);
  soCanhBao++;
}
function dat(msg) {
  console.log('  ✓ ' + msg);
}

function docDuongDanTuongDoi(p) {
  return path.relative(GOC, p).replace(/\\/g, '/');
}

// ---------------------------------------------------------------------
// 1. KIỂM TRA CÚ PHÁP JAVASCRIPT
// Dùng vm.Script để parse. Với ES module, bọc trong hàm async để
// import/export hợp lệ về mặt cú pháp.
// ---------------------------------------------------------------------
function kiemTraJs(duongDan) {
  const ma = fs.readFileSync(duongDan, 'utf8');
  const ten = docDuongDanTuongDoi(duongDan);

  // Bỏ các câu import/export để parse được như script thường,
  // nhưng vẫn giữ nguyên phần thân để bắt lỗi cú pháp thật.
  // Lưu ý: có 2 dạng export không kèm function/class, phải bỏ riêng:
  //   export { a, b } from './file.js';   (re-export)
  //   export { a, b };                    (export tên)
  const daBoc = ma
    .replace(/^\s*import\s+[^;]+;?\s*$/gm, '')
    .replace(/^\s*export\s*\{[^}]*\}\s*from\s*[^;]+;\s*$/gm, '')
    .replace(/^\s*export\s*\{[^}]*\};\s*$/gm, '')
    .replace(/^\s*export\s+(default\s+)?/gm, '');

  try {
    new vm.Script('(async () => {\n' + daBoc + '\n})', { filename: ten });
    dat(ten);
  } catch (e) {
    loi(ten + ' → ' + e.message);
  }

  // Kiểm tra import có trỏ đúng file không
  const dsImport = [...ma.matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map((m) => m[1]);
  for (const d of dsImport) {
    const dich = path.resolve(path.dirname(duongDan), d);
    if (!fs.existsSync(dich)) {
      loi(ten + ' → import không tồn tại: ' + d);
    }
  }

  // Kiểm tra tên hàm/hằng được import có thật trong file đích không
  for (const m of ma.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"](\.[^'"]+)['"]/g)) {
    const tenImport = m[1].split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean);
    const dich = path.resolve(path.dirname(duongDan), m[2]);
    if (!fs.existsSync(dich)) continue;

    const noiDungDich = fs.readFileSync(dich, 'utf8');
    for (const t of tenImport) {
      const coExport =
        new RegExp('export\\s+(async\\s+)?(function|const|let|class)\\s+' + t + '\\b').test(noiDungDich) ||
        new RegExp('export\\s*\\{[^}]*\\b' + t + '\\b').test(noiDungDich);
      if (!coExport) {
        loi(ten + ' → import "' + t + '" nhưng ' + m[2] + ' không export tên này');
      }
    }
  }
}

// ---------------------------------------------------------------------
// 2. KIỂM TRA HTML
// Bắt các lỗi hay gặp: id trùng, tham chiếu tới id không tồn tại trong JS,
// thẻ không đóng, thiếu script module.
// ---------------------------------------------------------------------
function kiemTraHtml(duongDan) {
  const ma = fs.readFileSync(duongDan, 'utf8');
  const ten = docDuongDanTuongDoi(duongDan);

  // --- id trùng ---
  const dsId = [...ma.matchAll(/\sid=["']([^"']+)["']/g)].map((m) => m[1]);
  const dem = {};
  for (const id of dsId) dem[id] = (dem[id] || 0) + 1;
  const trung = Object.entries(dem).filter(([, n]) => n > 1);
  if (trung.length) {
    loi(ten + ' → id trùng: ' + trung.map(([id, n]) => id + ' (×' + n + ')').join(', '));
  } else {
    dat(ten + ' — ' + dsId.length + ' id, không trùng');
  }

  // --- script module ---
  const scriptSrc = [...ma.matchAll(/<script[^>]*src=["']([^"']+)["']/g)].map((m) => m[1]);
  for (const s of scriptSrc) {
    const dich = path.resolve(path.dirname(duongDan), s);
    if (!fs.existsSync(dich)) {
      loi(ten + ' → script không tồn tại: ' + s);
    }
  }

  // --- link css ---
  const cssHref = [...ma.matchAll(/<link[^>]*href=["']([^"']+\.css)["']/g)].map((m) => m[1]);
  for (const c of cssHref) {
    const dich = path.resolve(path.dirname(duongDan), c);
    if (!fs.existsSync(dich)) {
      loi(ten + ' → css không tồn tại: ' + c);
    }
  }

  // --- getElementById trong JS của trang có id tương ứng không ---
  for (const s of scriptSrc) {
    const dichJs = path.resolve(path.dirname(duongDan), s);
    if (!fs.existsSync(dichJs)) continue;

    const js = fs.readFileSync(dichJs, 'utf8');
    const dsGoi = [...js.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
    const thieu = [...new Set(dsGoi)].filter((id) => !dsId.includes(id));
    if (thieu.length) {
      canhBao(
        docDuongDanTuongDoi(dichJs) + ' → getElementById cho id không có trong ' + ten + ': ' + thieu.join(', ')
      );
    } else if (dsGoi.length) {
      dat(docDuongDanTuongDoi(dichJs) + ' — ' + new Set(dsGoi).size + ' id đều có trong HTML');
    }
  }
}

// ---------------------------------------------------------------------
// 3. KIỂM TRA CSS
// ---------------------------------------------------------------------
function kiemTraCss(duongDan) {
  const ma = fs.readFileSync(duongDan, 'utf8');
  const ten = docDuongDanTuongDoi(duongDan);

  const mo = (ma.match(/\{/g) || []).length;
  const dong = (ma.match(/\}/g) || []).length;

  if (mo !== dong) {
    loi(ten + ' → ngoặc nhọn lệch: ' + mo + ' mở / ' + dong + ' đóng');
  } else {
    dat(ten + ' — ' + mo + ' khối, ngoặc cân');
  }

  // Biến CSS dùng mà không khai báo
  // Biến có thể khai báo ở file CSS khác (style.css giữ :root), nên phải
  // gom khai báo của TẤT CẢ file css/ trước khi kết luận là thiếu.
  const khaiBao = new Set([...ma.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const suDung = new Set([...ma.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
  const thieu = [...suDung].filter((v) => !khaiBaoToanCuc.has(v));
  if (thieu.length) {
    canhBao(ten + ' → dùng biến chưa khai báo ở bất kỳ file css nào: ' + thieu.join(', '));
  }
}

// ---------------------------------------------------------------------
// 4b. KIỂM TRA NỀN TẢNG
// Nhắc khi một file trong js/ gọi thẳng API của trình duyệt
// (localStorage, window.open, window.print, window.close, window.opener,
// navigator.onLine) — nên gọi qua js/nen-tang.js (hoặc js/mang.js cho
// mạng) để sau này đóng gói thành app PC / iOS / Android không phải sửa.
// ---------------------------------------------------------------------
function kiemTraNenTang(duongDan) {
  const ten = docDuongDanTuongDoi(duongDan);
  const file = path.basename(duongDan);
  if (file === 'nen-tang.js' || file === 'mang.js' || file === 'kiem-tra.js') return;

  const ma = fs.readFileSync(duongDan, 'utf8');
  const dong = ma.split(/\r?\n/);

  const mau = [
    { ten: 'localStorage', re: /\blocalStorage\s*(\.|\[)/ },
    { ten: 'window.open', re: /\bwindow\.open\s*\(/ },
    { ten: 'window.print', re: /\bwindow\.print\s*\(/ },
    { ten: 'window.close', re: /\bwindow\.close\s*\(/ },
    { ten: 'window.opener', re: /\bwindow\.opener\b/ },
    { ten: 'navigator.onLine', re: /\bnavigator\.onLine\b/ },
  ];

  const thay = [];
  dong.forEach((noiDung, i) => {
    const t = noiDung.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
    for (const m of mau) {
      if (m.re.test(noiDung)) thay.push(m.ten + ' (dòng ' + (i + 1) + ')');
    }
  });

  if (thay.length) {
    canhBao(ten + ' → gọi thẳng API web: ' + thay.join(', ') + ' — nên qua js/nen-tang.js');
  }
}

// ---------------------------------------------------------------------
// 4. KIỂM TRA SQL
// ---------------------------------------------------------------------
function kiemTraSql(duongDan) {
  const ma = fs.readFileSync(duongDan, 'utf8');
  const ten = docDuongDanTuongDoi(duongDan);

  const dollar = (ma.match(/\$\$/g) || []).length;
  if (dollar % 2 !== 0) {
    loi(ten + ' → số $$ lẻ (' + dollar + '): có hàm chưa đóng');
  }

  const mo = (ma.match(/\(/g) || []).length;
  const dong = (ma.match(/\)/g) || []).length;
  if (mo !== dong) {
    loi(ten + ' → ngoặc tròn lệch: ' + mo + ' / ' + dong);
  }

  // create table không có primary key
  for (const m of ma.matchAll(/create table if not exists public\.(\w+)\s*\(([\s\S]*?)\n\);/g)) {
    if (!/primary key/i.test(m[2])) {
      canhBao(ten + ' → bảng ' + m[1] + ' không có primary key');
    }
  }

  dat(ten + ' — cú pháp cơ bản ổn');
}

// ---------------------------------------------------------------------
// CHẠY
// ---------------------------------------------------------------------
console.log('\n=== KIỂM TRA DỰ ÁN ===\n');

// JavaScript
console.log('[1] Cú pháp JavaScript');
const thuMucJs = path.join(GOC, 'js');
if (fs.existsSync(thuMucJs)) {
  for (const f of fs.readdirSync(thuMucJs).sort()) {
    if (f.endsWith('.js') && f !== 'kiem-tra.js') {
      kiemTraJs(path.join(thuMucJs, f));
      kiemTraNenTang(path.join(thuMucJs, f));
    }
  }
}

// HTML
console.log('\n[2] HTML và liên kết');
for (const f of fs.readdirSync(GOC).sort()) {
  if (f.endsWith('.html')) {
    kiemTraHtml(path.join(GOC, f));
  }
}

// CSS
console.log('\n[3] CSS');
const thuMucCss = path.join(GOC, 'css');
const khaiBaoToanCuc = new Set();
if (fs.existsSync(thuMucCss)) {
  const cacFileCss = fs.readdirSync(thuMucCss).sort().filter((f) => f.endsWith('.css'));

  // Lượt 1: gom mọi biến CSS khai báo ở bất kỳ file nào.
  // style.css giữ :root, các file khác dùng lại — nên phải biết toàn bộ
  // trước khi kết luận một file dùng biến chưa khai báo.
  for (const f of cacFileCss) {
    const ma = fs.readFileSync(path.join(thuMucCss, f), 'utf8');
    for (const m of ma.matchAll(/(--[\w-]+)\s*:/g)) khaiBaoToanCuc.add(m[1]);
  }

  // Lượt 2: kiểm tra từng file
  for (const f of cacFileCss) {
    kiemTraCss(path.join(thuMucCss, f));
  }
}

// SQL
console.log('\n[4] SQL');
const thuMucSql = path.join(GOC, 'sql');
if (fs.existsSync(thuMucSql)) {
  for (const f of fs.readdirSync(thuMucSql).sort()) {
    if (f.endsWith('.sql')) kiemTraSql(path.join(thuMucSql, f));
  }
}

// Tổng kết
console.log('\n=== KẾT QUẢ ===');
if (soLoi === 0) {
  console.log('Không có lỗi. ' + soCanhBao + ' cảnh báo cần xem.');
  process.exit(0);
} else {
  console.log(soLoi + ' LỖI, ' + soCanhBao + ' cảnh báo. Sửa lỗi trước khi mở trình duyệt.');
  process.exit(1);
}
