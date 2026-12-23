// =====================================================================
// server.js
// Máy chủ tĩnh siêu nhỏ để chạy webapp trên máy của bạn.
//
// VÌ SAO CẦN: webapp dùng ES modules (import/export). Trình duyệt chặn
// ES module khi mở file bằng cách bấm đúp (file:///...). Phải chạy qua
// http:// thì mới hoạt động. Đây là quy định bảo mật của trình duyệt,
// không phải lỗi của code.
//
// CÁCH CHẠY:  node server.js
// Rồi mở:     http://localhost:8080
//
// Không cần cài thêm gì. Chỉ dùng thư viện chuẩn của Node.
// =====================================================================

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GOC = path.dirname(fileURLToPath(import.meta.url));
const CONG = Number(process.env.PORT) || 8080;

// Bảng loại nội dung. Thiếu cái này thì trình duyệt tải .js dưới dạng
// text/plain và từ chối chạy module.
const LOAI = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.sql': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

const mayChu = http.createServer((yeuCau, traLoi) => {
  // Bỏ phần query string, giải mã %20 trong tên file
  let duongDan = decodeURIComponent(yeuCau.url.split('?')[0]);

  if (duongDan === '/') duongDan = '/index.html';

  // Chặn thoát ra ngoài thư mục dự án: ../../etc/passwd
  const dayDu = path.join(GOC, duongDan);
  const chuanHoa = path.resolve(dayDu);

  if (!chuanHoa.startsWith(GOC)) {
    traLoi.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    traLoi.end('Không được phép truy cập ngoài thư mục dự án.');
    return;
  }

  fs.readFile(chuanHoa, (loi, duLieu) => {
    if (loi) {
      traLoi.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      traLoi.end(
        '<!DOCTYPE html><html lang="vi"><meta charset="utf-8">' +
          '<body style="font-family:sans-serif;padding:40px;max-width:600px;margin:auto">' +
          '<h1>Không tìm thấy trang</h1>' +
          '<p>Đường dẫn <code>' + duongDan.replace(/</g, '&lt;') + '</code> không tồn tại.</p>' +
          '<p><a href="/">Về trang đăng nhập</a></p></body></html>'
      );
      return;
    }

    const duoi = path.extname(chuanHoa).toLowerCase();
    traLoi.writeHead(200, {
      'Content-Type': LOAI[duoi] || 'application/octet-stream',
      // Không cache: sửa file là thấy ngay khi tải lại, khỏi phải Ctrl+F5
      'Cache-Control': 'no-store',
    });
    traLoi.end(duLieu);
  });
});

mayChu.listen(CONG, () => {
  console.log('');
  console.log('  Webapp cấp hàng bê tông TSGTNT đang chạy');
  console.log('');
  console.log('  Mở trình duyệt và vào:  http://localhost:' + CONG);
  console.log('');
  console.log('  Trên điện thoại cùng mạng wifi, dùng địa chỉ IP của máy tính này');
  console.log('  (ví dụ http://192.168.1.10:' + CONG + ') — xem bằng lệnh ipconfig');
  console.log('');
  console.log('  Dừng server: bấm Ctrl+C');
  console.log('');
});
