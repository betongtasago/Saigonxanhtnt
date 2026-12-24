// =====================================================================
// bot/index.js
// Máy chủ Node của bot Zalo:
//   1. Chạy máy chủ Rust hiện có (tsgtnt) ở cổng nội bộ.
//   2. Nghe cổng công khai PORT; phục vụ trang điều khiển /bot + API.
//   3. Chuyển tiếp mọi đường dẫn khác sang webapp Rust như bình thường.
//
// Vì sao Node đứng trước: bot Zalo cần Node (zca-js), còn webapp là Rust.
// Một container chỉ mở một cổng công khai, nên Node làm cổng vào.
// =====================================================================

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID, timingSafeEqual } from 'node:crypto';

import { BOT_DIR, ROOT_DIR, CAU_HINH, SESSION_FILE } from './config.js';
import { taoBot } from './zalo-bot.js';

const LOAI_TINH = {
  'index.html': 'text/html; charset=utf-8',
  'app.js': 'text/javascript; charset=utf-8',
  'style.css': 'text/css; charset=utf-8',
};

const TEP_TRANG_BOT = {
  '/bot': 'index.html',
  '/bot/': 'index.html',
  '/bot/app.js': 'app.js',
  '/bot/style.css': 'style.css',
};

const bot = taoBot({
  sessionFile: SESSION_FILE,
  geminiKey: CAU_HINH.geminiKey,
  geminiModel: CAU_HINH.geminiModel,
  maxImages: CAU_HINH.maxImages,
  aiRpm: CAU_HINH.aiRpm,
  supabaseUrl: CAU_HINH.supabaseUrl,
  supabaseAnonKey: CAU_HINH.supabaseAnonKey,
});

// ---------------------------------------------------------------------
// Tiện ích HTTP
// ---------------------------------------------------------------------
function guiJson(res, ma, obj) {
  if (res.headersSent) return;
  const than = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(ma, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': than.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(than);
}

function soSanhMatKhau(nhap, dung) {
  const a = Buffer.from(String(nhap ?? ''), 'utf8');
  const b = Buffer.from(String(dung ?? ''), 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function coQuyen(req) {
  if (!CAU_HINH.botPassword) return true;
  const h = req.headers['x-bot-password'];
  return typeof h === 'string' && soSanhMatKhau(h, CAU_HINH.botPassword);
}

function docJson(req, gioiHan = 200000) {
  return new Promise((resolve, reject) => {
    let tong = 0;
    const ds = [];
    req.on('data', (c) => {
      tong += c.length;
      if (tong > gioiHan) {
        reject(new Error('Dữ liệu gửi lên quá lớn'));
        req.destroy();
        return;
      }
      ds.push(c);
    });
    req.on('end', () => {
      if (!tong) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(ds).toString('utf8')));
      } catch {
        reject(new Error('Dữ liệu JSON không hợp lệ'));
      }
    });
    req.on('error', reject);
  });
}

function thongTinTrangThai() {
  return {
    ok: true,
    ...bot.trangThai(),
    canMatKhau: !!CAU_HINH.botPassword,
  };
}

async function phucVuTrangBot(res, pathname) {
  const ten = TEP_TRANG_BOT[pathname];
  if (!ten) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(
      '<!DOCTYPE html><html lang="vi"><meta charset="utf-8"><body style="font-family:sans-serif;padding:40px;max-width:600px;margin:auto"><h1>Không tìm thấy trang</h1><p><a href="/bot/">Mở trang bot Zalo</a></p></body></html>',
    );
    return;
  }
  try {
    const duLieu = await fsp.readFile(path.join(BOT_DIR, 'public', ten));
    res.writeHead(200, {
      'Content-Type': LOAI_TINH[ten] || 'application/octet-stream',
      'Content-Length': duLieu.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(duLieu);
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('Không đọc được tệp giao diện: ' + String(e?.message || e));
  }
}

// ---------------------------------------------------------------------
// Việc lập báo cáo chạy nền (trang /bot hỏi tiến độ theo jobId).
// ---------------------------------------------------------------------
const jobs = new Map();

function donJobCu() {
  const bayGio = Date.now();
  for (const [id, j] of jobs) {
    if (j.ketThuc && bayGio - j.ketThuc > 60 * 60 * 1000) jobs.delete(id);
  }
}

function taoJobBaoCao({ groupId, dateKey, boLoc, send }) {
  donJobCu();
  const id = randomUUID();
  const job = {
    id,
    trangThai: 'dang_chay',
    buoc: 'tim_tin',
    xong: 0,
    tong: 0,
    batDau: Date.now(),
    ketThuc: null,
    vanBan: null,
    daGui: false,
    loi: null,
    groupId,
    dateKey,
    boLoc,
  };
  jobs.set(id, job);

  (async () => {
    try {
      const kq = await bot.lapBaoCaoNhom({
        groupId,
        dateKey,
        boLoc,
        onTienDo: (t) => {
          if (!t || typeof t !== 'object') return;
          if (typeof t.buoc === 'string') job.buoc = t.buoc;
          if (Number.isFinite(t.xong)) job.xong = t.xong;
          if (Number.isFinite(t.tong)) job.tong = t.tong;
        },
      });
      job.vanBan = kq.vanBan;
      if (send) {
        job.buoc = 'gui';
        await bot.guiBaoCaoVaoNhom(groupId, kq.vanBan);
        job.daGui = true;
      }
      job.trangThai = 'xong';
    } catch (e) {
      job.trangThai = 'loi';
      job.loi = bot.moTaLoi(e);
    } finally {
      job.ketThuc = Date.now();
    }
  })();

  return id;
}

// ---------------------------------------------------------------------
// API của trang /bot
// ---------------------------------------------------------------------
async function xuLyApiBot(req, res, pathname) {
  if (!coQuyen(req)) {
    return guiJson(res, 401, { ok: false, loi: 'can_mat_khau', error: 'Cần mật khẩu trang bot.' });
  }
  const method = req.method || 'GET';

  if (pathname === '/bot/api/status' && method === 'GET') {
    return guiJson(res, 200, thongTinTrangThai());
  }

  if (pathname === '/bot/api/login/start' && method === 'POST') {
    await bot.batDauDangNhapQR();
    return guiJson(res, 200, thongTinTrangThai());
  }

  if (pathname === '/bot/api/login/cancel' && method === 'POST') {
    await bot.huyDangNhapQR();
    return guiJson(res, 200, thongTinTrangThai());
  }

  if (pathname === '/bot/api/logout' && method === 'POST') {
    await bot.dangXuat();
    return guiJson(res, 200, thongTinTrangThai());
  }

  if (pathname === '/bot/api/connect' && method === 'POST') {
    await bot.ketNoiLai();
    return guiJson(res, 200, thongTinTrangThai());
  }

  if (pathname === '/bot/api/groups' && method === 'GET') {
    if (!bot.coApi()) return guiJson(res, 409, { ok: false, error: 'Bot chưa đăng nhập Zalo.' });
    try {
      const groups = await bot.layNhom();
      return guiJson(res, 200, { ok: true, groups });
    } catch (e) {
      return guiJson(res, 502, {
        ok: false,
        error: 'Không lấy được danh sách nhóm: ' + bot.moTaLoi(e),
      });
    }
  }

  if (pathname === '/bot/api/report' && method === 'POST') {
    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
      return guiJson(res, 415, { ok: false, error: 'Cần gửi dữ liệu dạng JSON.' });
    }
    let than;
    try {
      than = await docJson(req);
    } catch (e) {
      return guiJson(res, 400, { ok: false, error: bot.moTaLoi(e) });
    }
    const groupId = typeof than.groupId === 'string' ? than.groupId.trim() : '';
    const dateKey = typeof than.date === 'string' ? than.date.trim() : '';
    const boLoc = typeof than.boLoc === 'string' ? than.boLoc.trim().slice(0, 80) : '';
    const send = than.send === true;

    if (!groupId) return guiJson(res, 400, { ok: false, error: 'Chưa chọn nhóm Zalo.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      return guiJson(res, 400, { ok: false, error: 'Ngày không hợp lệ (cần dạng YYYY-MM-DD).' });
    }
    if (!bot.coApi()) {
      return guiJson(res, 409, {
        ok: false,
        error: 'Bot chưa đăng nhập Zalo. Hãy đăng nhập bằng mã QR ở phía trên.',
      });
    }
    if (!CAU_HINH.geminiKey) {
      return guiJson(res, 409, {
        ok: false,
        error: 'Chưa có khoá Gemini API (GEMINI_API_KEY). Hãy nhập khoá trong ứng dụng rồi thử lại.',
      });
    }

    const jobId = taoJobBaoCao({ groupId, dateKey, boLoc, send });
    return guiJson(res, 200, { ok: true, jobId });
  }

  const mJob = /^\/bot\/api\/job\/([0-9a-fA-F-]+)$/.exec(pathname);
  if (mJob && method === 'GET') {
    const job = jobs.get(mJob[1]);
    if (!job) {
      return guiJson(res, 404, {
        ok: false,
        error: 'Không thấy báo cáo này (có thể đã quá hạn hoặc máy chủ vừa khởi động lại).',
      });
    }
    return guiJson(res, 200, { ok: true, job });
  }

  if (pathname === '/bot/api/join' && method === 'POST') {
    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
      return guiJson(res, 415, { ok: false, error: 'Cần gửi dữ liệu dạng JSON.' });
    }
    let than;
    try {
      than = await docJson(req);
    } catch (e) {
      return guiJson(res, 400, { ok: false, error: bot.moTaLoi(e) });
    }
    if (!bot.coApi()) {
      return guiJson(res, 409, { ok: false, error: 'Bot chưa đăng nhập Zalo.' });
    }
    try {
      await bot.vaoNhomBangLink(than.link);
      return guiJson(res, 200, { ok: true });
    } catch (e) {
      return guiJson(res, 400, { ok: false, error: bot.moTaLoi(e) });
    }
  }

  return guiJson(res, 404, { ok: false, error: 'Không có chức năng này.' });
}

// ---------------------------------------------------------------------
// Chuyển tiếp sang máy chủ Rust (webapp TSGTNT hiện có)
// ---------------------------------------------------------------------
function chuyenTiepRust(req, res) {
  const header = { ...req.headers };
  header.host = `127.0.0.1:${CAU_HINH.rustPort}`;
  if (req.headers.host) header['x-forwarded-host'] = req.headers.host;
  header['x-forwarded-proto'] = 'https';
  if (req.socket.remoteAddress) header['x-forwarded-for'] = req.socket.remoteAddress;

  const yeuCau = http.request(
    {
      host: '127.0.0.1',
      port: CAU_HINH.rustPort,
      method: req.method,
      path: req.url,
      headers: header,
    },
    (traLoi) => {
      const ma = traLoi.statusCode || 502;
      if (traLoi.statusMessage) res.writeHead(ma, traLoi.statusMessage, traLoi.headers);
      else res.writeHead(ma, traLoi.headers);
      traLoi.pipe(res);
    },
  );

  yeuCau.on('error', () => {
    if (res.headersSent) {
      res.end();
      return;
    }
    res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(
      '<!DOCTYPE html><html lang="vi"><meta charset="utf-8"><body style="font-family:sans-serif;padding:40px;max-width:600px;margin:auto"><h1>Ứng dụng chưa sẵn sàng</h1><p>Máy chủ Rust chưa chạy hoặc đang khởi động. Thử tải lại sau vài giây.</p><p><a href="/bot/">Mở trang bot Zalo</a> · <a href="/">Về ứng dụng TSGTNT</a></p></body></html>',
    );
  });

  req.pipe(yeuCau);
}

// ---------------------------------------------------------------------
// Chạy máy chủ Rust phía sau
// ---------------------------------------------------------------------
let tienTrinhRust = null;

function timBinaryRust() {
  const ungVien = [
    process.env.TSGTNT_BIN,
    '/usr/local/bin/tsgtnt',
    path.join(ROOT_DIR, 'target', 'release', 'tsgtnt'),
    path.join(ROOT_DIR, 'target', 'debug', 'tsgtnt'),
  ].filter(Boolean);
  for (const p of ungVien) {
    try {
      fs.accessSync(p, fs.constants.X_OK);
      return p;
    } catch {
      /* thử tiếp */
    }
  }
  return null;
}

function chayRust() {
  const bin = timBinaryRust();
  if (!bin) {
    console.warn('[bot] Không thấy binary Rust của webapp. Trang /bot vẫn chạy; trang chính TSGTNT sẽ báo chưa sẵn sàng.');
    return;
  }
  tienTrinhRust = spawn(bin, [], {
    cwd: ROOT_DIR,
    env: { ...process.env, PORT: String(CAU_HINH.rustPort) },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  tienTrinhRust.on('error', (e) => {
    console.error('[bot] Không chạy được máy chủ Rust:', e?.message || e);
  });
  tienTrinhRust.on('exit', (ma, tinHieu) => {
    if (ma !== 0 && !dangTat) {
      console.warn(`[bot] Máy chủ Rust đã dừng (mã ${ma ?? tinHieu ?? '?'}).`);
    }
  });
}

// ---------------------------------------------------------------------
// Khởi động
// ---------------------------------------------------------------------
let dangTat = false;
let mayChu = null;

function tatMayChu() {
  if (dangTat) return;
  dangTat = true;
  try {
    tienTrinhRust?.kill('SIGTERM');
  } catch {
    /* đã dừng */
  }
  if (mayChu) {
    mayChu.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  } else {
    process.exit(0);
  }
}

process.on('SIGTERM', tatMayChu);
process.on('SIGINT', tatMayChu);

mayChu = http.createServer((req, res) => {
  (async () => {
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;

    if (pathname === '/bot' || pathname.startsWith('/bot/')) {
      if (pathname.startsWith('/bot/api/')) {
        return await xuLyApiBot(req, res, pathname);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return guiJson(res, 405, { ok: false, error: 'Không hỗ trợ phương thức này.' });
      }
      return await phucVuTrangBot(res, pathname);
    }

    chuyenTiepRust(req, res);
  })().catch((e) => {
    console.error('[bot] Lỗi máy chủ:', e?.message || e);
    if (!res.headersSent) {
      guiJson(res, 500, { ok: false, error: 'Lỗi máy chủ: ' + bot.moTaLoi(e) });
    } else {
      res.end();
    }
  });
});

chayRust();

mayChu.listen(CAU_HINH.port, '0.0.0.0', () => {
  console.log('');
  console.log(`[bot] Máy chủ chạy trên cổng ${CAU_HINH.port}`);
  console.log(`[bot] Trang bot Zalo: http://localhost:${CAU_HINH.port}/bot/`);
  console.log(`[bot] Webapp TSGTNT:  http://localhost:${CAU_HINH.port}/  (Rust ở cổng nội bộ ${CAU_HINH.rustPort})`);
  if (!CAU_HINH.geminiKey) {
    console.warn('[bot] Chưa có GEMINI_API_KEY — bot chưa đọc được ảnh cho tới khi nhập khoá.');
  }
  if (!CAU_HINH.botPassword) {
    console.warn('[bot] Chưa đặt BOT_PASSWORD — trang /bot không được bảo vệ bằng mật khẩu.');
  }
  console.log('');
});

// Đăng nhập lại bằng phiên Zalo đã lưu (nếu có) sau khi máy chủ đã mở cổng.
bot.khoiDong().catch((e) => {
  console.warn('[bot] Lỗi khởi động phiên Zalo:', bot.moTaLoi(e));
});
