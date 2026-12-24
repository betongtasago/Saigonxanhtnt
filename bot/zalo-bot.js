// =====================================================================
// bot/zalo-bot.js
// Bot Zalo cá nhân dùng thư viện zca-js (không chính thức):
//   - Đăng nhập bằng mã QR (hoặc phiên đã lưu)
//   - Nghe tin nhắn nhóm, nhận lệnh /baocao, /help, /vaonhom
//   - Đọc lịch sử nhóm theo ngày, tải ảnh, gọi Gemini đọc báo cáo
//   - Gửi báo cáo tổng hợp theo công ty – công trình vào nhóm
//
// CẢNH BÁO: zca-js mô phỏng Zalo Web bằng tài khoản cá nhân, KHÔNG
// phải API chính thức. Tài khoản có thể bị Zalo hạn chế/khoá.
// Nên dùng một tài khoản Zalo riêng (số phụ) làm bot.
// =====================================================================

import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { Zalo, ThreadType, LoginQRCallbackEventType } from 'zca-js';

import {
  chuanTs,
  dinhDangNgayVn,
  khungNgayVn,
  laLoiPhienZalo,
  phanTichLenh,
  chiaTinNhan,
  taoVanBanBaoCao,
} from './report.js';
import { laTinAnh, layDanhSachUrlAnh } from './image.js';
import { MODEL_MAC_DINH, modelGeminiDangDung, taiAnh, phanTichAnhGemini } from './gemini.js';
import {
  layBienSoTuTinNhan,
  taoVanBanTraCuuXe,
  traCuuXeTheoBienSo,
} from './chuyen.js';

const VAN_BAN_TRO_GIUP = `ℹ️ HƯỚNG DẪN DÙNG BOT BÁO CÁO SẢN XUẤT

Gõ lệnh trong nhóm (bắt đầu bằng / hoặc !):
• /baocao 24/12/2026 — đọc ảnh gửi trong ngày và gửi báo cáo vào nhóm
• /baocao 24/12 — tự lấy năm nay
• /baocao hôm nay  |  /baocao hôm qua
• /baocao 24/12 Cty ABC — chỉ lọc công ty/công trình khớp từ khoá
• /baocao — báo cáo hôm nay
• /kiemtra 24/12/2026 — xem Zalo trả về bao nhiêu tin/ảnh trong ngày
• /help — xem hướng dẫn này

Gửi biển số xe trong nhóm (không cần dấu /), ví dụ: 51M-93245
— bot tự tra Tổng chuyến, chuyến lớn/nhỏ, km, BTTD của xe đó.

Nhắn riêng cho bot:
• /vaonhom https://zalo.me/g/... — vào nhóm bằng link mời

Bot đọc ảnh báo cáo sản xuất / phiếu giao hàng / bảng khối lượng trong nhóm,
rồi tổng hợp theo từng công ty – công trình – ngày. Hình vẽ tay, ảnh chữ
nhỏ nên chụp rõ; ảnh không phải báo cáo sẽ được bỏ qua.`;

function ngu(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function moTaLoi(e) {
  const s = String(e?.message || e || 'Lỗi không rõ')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > 240 ? s.slice(0, 239) + '…' : s;
}

// Tải ảnh từ danh sách đường dẫn ứng viên (hdUrl, oriUrl, rawUrl, ...),
// thử lần lượt cho tới khi tải được một ảnh hợp lệ.
async function taiAnhDauTien(urls) {
  const ds = Array.isArray(urls) ? urls : [urls];
  let loiCuoi = 'Thiếu đường dẫn ảnh';
  for (const u of ds) {
    if (!u) continue;
    try {
      return await taiAnh(u);
    } catch (e) {
      loiCuoi = moTaLoi(e);
    }
  }
  throw new Error(loiCuoi);
}

function cookieHopLe(cookie) {
  const ds = Array.isArray(cookie) ? cookie : cookie?.cookies;
  return Array.isArray(ds) && ds.length > 0;
}

function taoBoDemRpm(rpm) {
  if (!rpm || rpm <= 0) return async () => {};
  const khoang = 60000 / rpm;
  let moc = 0;
  let hang = Promise.resolve();
  return () => {
    hang = hang.then(async () => {
      const bayGio = Date.now();
      const cho = Math.max(0, moc - bayGio);
      moc = Math.max(bayGio, moc) + khoang;
      if (cho > 0) await ngu(cho);
    });
    return hang;
  };
}

export function taoBot(cauHinh = {}) {
  const {
    sessionFile,
    geminiKey = '',
    geminiModel = MODEL_MAC_DINH,
    maxImages = 30,
    aiRpm = 0,
    supabaseUrl = '',
    supabaseAnonKey = '',
  } = cauHinh;

  const xinLuotAi = taoBoDemRpm(Number(aiRpm) || 0);

  let api = null;
  let listenerDaBat = false;
  let henMoLai = null;

  let promiseDangNhap = null;
  let hanhDongQR = null;
  let soLanDangNhap = 0;
  let boQuaIanDong = false;

  let cacheNhom = null;
  const dangXuLy = new Set();
  const daTraBienSo = new Map();
  // Ảnh bot nhận trực tiếp qua listener: groupId -> Map(khoá -> {url, msgId, ts}).
  // Dùng khi lịch sử đám mây của Zalo không trả ảnh (ảnh gửi trước phiên đăng nhập).
  const anhDaNhan = new Map();
  const HAN_ANH_MS = 30 * 86400000;
  const TOI_DA_ANH_MOI_NHOM = 2000;

  const tt = {
    trangThai: 'chua_dang_nhap',
    daDangNhap: false,
    daKetNoi: false,
    qrAnh: null,
    tenQuet: null,
    taiKhoan: null,
    loi: null,
  };

  const mucCa = (moTa) => console.log(`[bot] ${new Date().toISOString()} ${moTa}`);

  // ------------------------------------------------------------------
  // Phiên đăng nhập lưu trên đĩa (cookies Zalo). Không ghi log phiên.
  // ------------------------------------------------------------------
  async function docPhien() {
    try {
      const raw = await fs.readFile(sessionFile, 'utf8');
      const d = JSON.parse(raw);
      if (d && d.imei && d.userAgent && cookieHopLe(d.cookie)) return d;
    } catch {
      /* chưa có phiên */
    }
    return null;
  }

  async function luuPhien(d) {
    try {
      await fs.mkdir(path.dirname(sessionFile), { recursive: true });
      await fs.writeFile(sessionFile, JSON.stringify(d), { encoding: 'utf8', mode: 0o600 });
    } catch (e) {
      console.warn('[bot] Không lưu được phiên Zalo:', moTaLoi(e));
    }
  }

  async function luuPhienTuApi(apiMoi) {
    const ctx = apiMoi.getContext();
    const cookie = ctx.cookie?.toJSON ? ctx.cookie.toJSON().cookies : ctx.cookie;
    if (!ctx.imei || !ctx.userAgent || !cookieHopLe(cookie)) return;
    await luuPhien({
      cookie,
      imei: ctx.imei,
      userAgent: ctx.userAgent,
      language: 'vi',
    });
  }

  async function xoaPhien() {
    try {
      await fs.unlink(sessionFile);
    } catch {
      /* chưa có */
    }
  }

  // Phiên Zalo đã bị Zalo thu hồi / thay cookie (zpw_sek): dừng tài khoản
  // hiện tại, xoá phiên đã lưu và đưa trang về trạng thái đăng nhập QR.
  async function matPhienDoHetHan() {
    if (henMoLai) {
      clearTimeout(henMoLai);
      henMoLai = null;
    }
    const cu = api;
    api = null;
    listenerDaBat = false;
    try {
      cu?.listener?.stop();
    } catch {
      /* listener chưa bật */
    }
    cacheNhom = null;
    tt.trangThai = 'loi';
    tt.daDangNhap = false;
    tt.daKetNoi = false;
    tt.qrAnh = null;
    tt.tenQuet = null;
    tt.taiKhoan = null;
    tt.loi =
      'Phiên Zalo đã hết hiệu lực (lỗi zpw_sek) — thường do tài khoản bot vừa mở Zalo Web hoặc phiên bị Zalo thu hồi. Bấm “Đăng nhập bằng mã QR” để quét lại; không mở Zalo Web cùng tài khoản bot khi bot đang chạy.';
    await xoaPhien();
    mucCa('Phiên Zalo hết hiệu lực — đã xoá phiên để đăng nhập lại bằng QR.');
  }

  async function kiemTraLoiPhien(e) {
    if (!laLoiPhienZalo(e)) return false;
    await matPhienDoHetHan();
    return true;
  }

  // Lưu ảnh nhận được trực tiếp từ nhóm để báo cáo không phụ thuộc hoàn toàn
  // vào lịch sử đám mây (Zalo có thể không trả ảnh gửi trước phiên đăng nhập).
  function luuAnhNhanDuoc(message) {
    try {
      if (message?.type !== ThreadType.Group) return;
      const d = message.data;
      if (!d || !laTinAnh(d.msgType, d.content)) return;
      const urls = layDanhSachUrlAnh(d.content);
      if (!urls.length) return;
      const groupId = String(message.threadId || d.idTo || '');
      if (!groupId) return;

      const ts = chuanTs(d.ts) || Date.now();
      const khoa = String(d.msgId || d.cliMsgId || `${ts}|${urls[0]}`);
      let m = anhDaNhan.get(groupId);
      if (!m) {
        m = new Map();
        anhDaNhan.set(groupId, m);
      }
      m.set(khoa, { urls, msgId: String(d.msgId || ''), ts });

      const hetHan = Date.now() - HAN_ANH_MS;
      for (const [k, v] of m) {
        if (v.ts < hetHan) m.delete(k);
        else break;
      }
      while (m.size > TOI_DA_ANH_MOI_NHOM) m.delete(m.keys().next().value);
    } catch {
      /* ảnh lỗi thì bỏ qua */
    }
  }

  function layAnhTuBoNho(groupId, khung) {
    const gid = String(groupId || '').replace(/^g/, '');
    const ds = [];
    for (const [k, m] of anhDaNhan) {
      if (String(k).replace(/^g/, '') !== gid) continue;
      for (const a of m.values()) {
        if (a.ts >= khung.tu && a.ts < khung.den) ds.push(a);
      }
    }
    return ds.sort((a, b) => a.ts - b.ts);
  }

  // ------------------------------------------------------------------
  // Tài khoản + listener
  // ------------------------------------------------------------------
  async function taiThongTinTk(apiMoi) {
    try {
      const r = await apiMoi.fetchAccountInfo();
      const pf = r?.profile || r || {};
      const ten = pf.displayName || pf.zaloName || pf.username || pf.name || 'Tài khoản Zalo';
      const id = pf.userId || pf.id || '';
      tt.taiKhoan = { ten: String(ten), id: String(id) };
    } catch (e) {
      console.warn('[bot] Không đọc được tên tài khoản:', moTaLoi(e));
      tt.taiKhoan = { ten: 'Tài khoản Zalo', id: '' };
    }
  }

  function ganSuKienListener(apiMoi) {
    const l = apiMoi.listener;

    l.on('message', (message) => {
      luuAnhNhanDuoc(message);
      xuLyTinNhan(message).catch((e) => console.warn('[bot] Lỗi xử lý tin nhắn:', moTaLoi(e)));
    });

    l.on('connected', () => {
      if (api !== apiMoi) return;
      tt.daKetNoi = true;
      tt.trangThai = 'da_ket_noi';
      tt.loi = null;
      mucCa('Đã kết nối Zalo, bắt đầu nghe tin nhắn.');
    });

    l.on('disconnected', (code) => {
      if (api !== apiMoi) return;
      tt.daKetNoi = false;
      tt.trangThai = 'dang_ket_noi';
      console.warn(`[bot] Mất kết nối Zalo (mã ${code}).`);
    });

    l.on('closed', (code, reason) => {
      if (api !== apiMoi) return;
      listenerDaBat = false;
      if (boQuaIanDong) {
        // Do chính nút "Kết nối lại" chủ động đóng để mở kết nối mới.
        boQuaIanDong = false;
        return;
      }
      tt.daKetNoi = false;
      tt.trangThai = 'dang_ket_noi';

      if (code === 3000) {
        tt.loi =
          'Tài khoản bot đang mở Zalo Web ở nơi khác nên kết nối bị dừng. Đóng Zalo Web (trên máy tính) — không phải ứng dụng Zalo trên điện thoại — rồi bấm “Kết nối lại”.';
        console.warn('[bot] Kết nối bị thay thế bởi Zalo Web khác (mã 3000).');
        return;
      }

      tt.loi = `Mất kết nối Zalo (mã ${code}${reason ? ': ' + String(reason).slice(0, 80) : ''}). Bot sẽ tự thử kết nối lại…`;
      if (!henMoLai) {
        henMoLai = setTimeout(() => {
          henMoLai = null;
          if (api === apiMoi) batListener();
        }, 12000);
        if (henMoLai.unref) henMoLai.unref();
      }
    });

    l.on('error', (e) => {
      console.warn('[bot] Lỗi kết nối Zalo:', moTaLoi(e));
    });
  }

  function batListener() {
    if (!api || listenerDaBat) return;
    try {
      api.listener.start({ retryOnClose: true });
      listenerDaBat = true;
      tt.trangThai = 'dang_ket_noi';
      tt.loi = null;
    } catch (e) {
      const ms = String(e?.message || e);
      if (ms.includes('Already started')) {
        listenerDaBat = true;
        return;
      }
      tt.loi = 'Chưa mở được kết nối Zalo: ' + moTaLoi(e);
      console.warn('[bot] Không bật được listener:', moTaLoi(e));
    }
  }

  async function nhanApi(apiMoi, luuMoi) {
    if (henMoLai) {
      clearTimeout(henMoLai);
      henMoLai = null;
    }
    api = apiMoi;
    listenerDaBat = false;

    tt.trangThai = 'dang_ket_noi';
    tt.daDangNhap = true;
    tt.daKetNoi = false;
    tt.qrAnh = null;
    tt.tenQuet = null;
    tt.loi = null;

    if (luuMoi) {
      try {
        await luuPhienTuApi(apiMoi);
      } catch (e) {
        console.warn('[bot] Không lưu được phiên:', moTaLoi(e));
      }
    }

    await taiThongTinTk(apiMoi);
    ganSuKienListener(apiMoi);
    // api.listener.on('message') đã gắn trong ganSuKienListener; tránh gắn trùng.
    batListener();
    mucCa(`Đăng nhập Zalo thành công (${tt.taiKhoan?.ten || 'không rõ tên'}).`);
  }

  // ------------------------------------------------------------------
  // Đăng nhập QR
  // ------------------------------------------------------------------
  function suKienQR(ev, lan) {
    if (lan !== soLanDangNhap) return;
    try {
      switch (ev.type) {
        case LoginQRCallbackEventType.QRCodeGenerated:
          hanhDongQR = ev.actions || null;
          tt.trangThai = 'cho_quet_qr';
          tt.qrAnh = 'data:image/png;base64,' + ev.data.image;
          tt.loi = null;
          break;
        case LoginQRCallbackEventType.QRCodeScanned:
          hanhDongQR = ev.actions || null;
          tt.trangThai = 'da_quet';
          tt.tenQuet = ev.data?.display_name || '';
          tt.qrAnh = null;
          tt.loi = null;
          break;
        case LoginQRCallbackEventType.QRCodeExpired:
          hanhDongQR = ev.actions || null;
          tt.trangThai = 'het_han_qr';
          tt.qrAnh = null;
          tt.loi = 'Mã QR đã hết hạn. Bấm “Tạo mã QR mới” để tiếp tục.';
          break;
        case LoginQRCallbackEventType.QRCodeDeclined:
          hanhDongQR = ev.actions || null;
          tt.trangThai = 'tu_choi';
          tt.qrAnh = null;
          tt.loi = 'Đăng nhập bị từ chối trên điện thoại. Có thể thử lại.';
          break;
        case LoginQRCallbackEventType.GotLoginInfo:
          tt.trangThai = 'dang_ket_noi';
          break;
        default:
          break;
      }
    } catch (e) {
      console.warn('[bot] Lỗi xử lý sự kiện QR:', moTaLoi(e));
    }
  }

  async function chayDangNhapQR(lan) {
    try {
      const zalo = new Zalo({ selfListen: true, checkUpdate: false, logging: false });
      const apiMoi = await zalo.loginQR({ language: 'vi' }, (ev) => suKienQR(ev, lan));
      if (lan !== soLanDangNhap) {
        // Một lần đăng nhập mới hơn đã bắt đầu: bỏ kết quả cũ.
        try {
          apiMoi.listener.stop();
        } catch {
          /* chưa bật */
        }
        return;
      }
      await nhanApi(apiMoi, true);
    } catch (e) {
      if (lan !== soLanDangNhap) return;
      tt.trangThai = 'loi';
      tt.qrAnh = null;
      tt.loi = 'Đăng nhập Zalo thất bại: ' + moTaLoi(e);
      console.error('[bot] Lỗi đăng nhập QR:', moTaLoi(e));
    }
  }

  async function batDauDangNhapQR() {
    if (api) return;
    if (promiseDangNhap) {
      if (['het_han_qr', 'tu_choi', 'loi'].includes(tt.trangThai)) {
        await huyDangNhapQR();
      } else {
        return;
      }
    }
    const lan = ++soLanDangNhap;
    hanhDongQR = null;
    tt.trangThai = 'dang_tao_qr';
    tt.qrAnh = null;
    tt.tenQuet = null;
    tt.loi = null;
    const p = chayDangNhapQR(lan);
    promiseDangNhap = p;
    p.finally(() => {
      if (promiseDangNhap === p) promiseDangNhap = null;
    });
    // Chờ một chút cho mã QR đầu tiên kịp về (không chờ đến lúc quét xong).
    const batDau = Date.now();
    while (Date.now() - batDau < 4000 && promiseDangNhap && !tt.qrAnh && tt.trangThai === 'dang_tao_qr') {
      await ngu(150);
    }
  }

  async function huyDangNhapQR() {
    // Tăng số lần để mọi sự kiện / kết quả của lần đăng nhập cũ bị bỏ qua.
    soLanDangNhap++;
    try {
      hanhDongQR?.abort?.();
    } catch {
      /* không sao */
    }
    hanhDongQR = null;
    const p = promiseDangNhap;
    if (p) {
      try {
        // Không để việc đóng QR treo mãi nếu Zalo không phản hồi.
        await Promise.race([p, ngu(3000)]);
      } catch {
        /* đã xử lý trong chayDangNhapQR */
      }
    }
    if (promiseDangNhap === p) promiseDangNhap = null;
    if (!api) {
      tt.trangThai = 'chua_dang_nhap';
      tt.daDangNhap = false;
      tt.qrAnh = null;
      tt.tenQuet = null;
      tt.loi = null;
    }
  }

  async function khoiDong() {
    if (api || promiseDangNhap) return;
    const creds = await docPhien();
    if (!creds) return;
    tt.trangThai = 'dang_ket_noi';
    tt.loi = null;
    try {
      const zalo = new Zalo({ selfListen: true, checkUpdate: false, logging: false });
      const apiMoi = await zalo.login(creds);
      await nhanApi(apiMoi, false);
      mucCa('Đã đăng nhập lại bằng phiên đã lưu.');
    } catch (e) {
      tt.trangThai = 'loi';
      tt.daDangNhap = false;
      tt.daKetNoi = false;
      tt.loi =
        'Phiên Zalo đã lưu không dùng được (có thể đã hết hạn hoặc mất mạng). Bấm “Đăng nhập bằng mã QR” để đăng nhập lại.';
      console.warn('[bot] Phiên cũ không dùng được:', moTaLoi(e));
    }
  }

  async function ketNoiLai() {
    if (!api) return;
    if (henMoLai) {
      clearTimeout(henMoLai);
      henMoLai = null;
    }
    tt.loi = null;
    tt.trangThai = 'dang_ket_noi';
    tt.daKetNoi = false;
    listenerDaBat = false;

    // Đóng kết nối cũ rồi chờ sự kiện đóng xử lý xong mới mở kết nối mới
    // (Listener của zca-js dùng chung trạng thái ws; mở ngay sẽ bị reset nhầm).
    boQuaIanDong = true;
    try {
      api.listener.stop();
    } catch {
      /* listener chưa bật */
    }
    henMoLai = setTimeout(() => {
      henMoLai = null;
      boQuaIanDong = false;
      if (api) batListener();
    }, 800);
    if (henMoLai.unref) henMoLai.unref();
  }

  async function dangXuat() {
    try {
      if (promiseDangNhap) await huyDangNhapQR();
    } catch {
      /* không sao */
    }
    if (henMoLai) {
      clearTimeout(henMoLai);
      henMoLai = null;
    }
    const cu = api;
    api = null;
    listenerDaBat = false;
    if (cu) {
      try {
        await cu.logout();
      } catch (e) {
        console.warn('[bot] Logout Zalo lỗi (vẫn xoá phiên trên máy):', moTaLoi(e));
        try {
          cu.listener.stop();
        } catch {
          /* chưa bật */
        }
      }
    }
    await xoaPhien();
    tt.trangThai = 'chua_dang_nhap';
    tt.daDangNhap = false;
    tt.daKetNoi = false;
    tt.qrAnh = null;
    tt.tenQuet = null;
    tt.taiKhoan = null;
    tt.loi = null;
    cacheNhom = null;
  }

  // ------------------------------------------------------------------
  // Nhóm + tin nhắn
  // ------------------------------------------------------------------
  async function layTenNhom(groupId) {
    if (!api) return '';
    try {
      const gid = String(groupId || '').replace(/^g/, '');
      const r = await api.getGroupInfo(gid);
      const map = r?.gridInfoMap || {};
      const info = map[gid] || map[groupId] || map[String(groupId)] || Object.values(map)[0];
      return String(info?.name || '').trim();
    } catch {
      return '';
    }
  }

  async function layNhom() {
    if (!api) throw new Error('Bot chưa đăng nhập Zalo.');
    if (cacheNhom && Date.now() - cacheNhom.luc < 60000) return cacheNhom.ds;

    let r;
    try {
      r = await api.getAllGroups();
    } catch (e) {
      if (await kiemTraLoiPhien(e)) throw new Error(tt.loi);
      throw e;
    }
    const ids = Object.keys(r?.gridVerMap || {});
    const ten = new Map();
    for (let i = 0; i < ids.length; i += 20) {
      const lo = ids.slice(i, i + 20);
      try {
        const info = await api.getGroupInfo(lo);
        const map = info?.gridInfoMap || {};
        for (const id of lo) {
          const v = map[id] || map['g' + id] || map[String(id).replace(/^g/, '')];
          if (v?.name) ten.set(id, v.name);
        }
      } catch (e) {
        if (await kiemTraLoiPhien(e)) throw new Error(tt.loi);
        console.warn('[bot] Không đọc được tên một số nhóm:', moTaLoi(e));
      }
      if (i + 20 < ids.length) await ngu(120);
    }

    const ds = ids
      .map((id) => ({ id, ten: String(ten.get(id) || '').trim() || 'Nhóm ' + id }))
      .sort((a, b) => a.ten.localeCompare(b.ten, 'vi'));
    cacheNhom = { luc: Date.now(), ds };
    return ds;
  }

  // Lấy toàn bộ tin nhắn của nhóm trong một ngày (theo giờ Việt Nam)
  // bằng API tin nhắn đám mây của Zalo (getCloudMessage, lật trang tới cũ).
  // thongKe (tùy chọn) được điền số tin, loại tin và cờ lọc của Zalo.
  async function layTinNhanTrongNgay(groupId, khung, thongKe) {
    const gid = String(groupId || '').replace(/^g/, '');
    const theoId = new Map();
    let lastMsgId;
    let isOld = false;
    let soTrang = 0;

    while (soTrang < 40) {
      let trang;
      try {
        trang = await api.getCloudMessage(gid, lastMsgId, { isOld });
      } catch (e) {
        const code = Number(e?.code ?? e?.error_code ?? NaN);
        // -69: Zalo báo không còn tin cũ hơn để tải — kết thúc bình thường.
        if (code === -69) break;
        // Lỗi giữa chừng khi đã có tin: dùng phần đã lấy được thay vì mất hết.
        if (theoId.size > 0) {
          console.warn('[bot] Dừng tải lịch sử giữa chừng, giữ', theoId.size, 'tin:', moTaLoi(e));
          break;
        }
        throw e;
      }
      if (thongKe) {
        thongKe.trang = soTrang + 1;
        if (typeof trang?.isFiltered === 'number') thongKe.isFiltered = trang.isFiltered;
        if (typeof trang?.isFilteredByTimeJoin === 'number') {
          thongKe.isFilteredByTimeJoin = trang.isFilteredByTimeJoin;
        }
        if (trang?.tsJoinGroup !== undefined) thongKe.tsJoinGroup = trang.tsJoinGroup;
        if (typeof trang?.hasMore === 'number') thongKe.hasMore = trang.hasMore;
      }
      const msgs = Array.isArray(trang?.groupMsgs) ? trang.groupMsgs : [];
      if (msgs.length === 0) {
        // Zalo có thể trả trang rỗng nhưng vẫn còn trang cũ hơn (hasMore = 1):
        // chỉ dừng khi đã bị lọc, không còn trang sau, hoặc con trỏ không đổi.
        const hetTrang =
          !trang?.hasMore ||
          !!trang?.isFiltered ||
          !trang?.lastMsgId ||
          trang.lastMsgId === lastMsgId;
        if (hetTrang) break;
      }

      let nhoNhat = Infinity;
      for (const m of msgs) {
        const ts = chuanTs(m?.data?.ts);
        if (!Number.isFinite(ts)) continue;
        if (ts < nhoNhat) nhoNhat = ts;
        if (ts >= khung.tu && ts < khung.den) {
          const khoa = String(m.data.msgId || m.data.cliMsgId || `${ts}|${m.data.uidFrom}`);
          if (!theoId.has(khoa)) {
            theoId.set(khoa, m);
            if (thongKe) {
              thongKe.tongTin++;
              const mt = String(m.data.msgType || '(không rõ)');
              thongKe.loaiTin[mt] = (thongKe.loaiTin[mt] || 0) + 1;
            }
          }
        }
      }

      if (nhoNhat < khung.tu) break;
      if (!trang.hasMore) break;
      if (!trang.lastMsgId || trang.lastMsgId === lastMsgId) break;

      lastMsgId = trang.lastMsgId;
      isOld = !!trang.isOld;
      soTrang++;
      await ngu(120);
    }

    return [...theoId.values()].sort((a, b) => chuanTs(a.data.ts) - chuanTs(b.data.ts));
  }

  // Lập báo cáo cho một nhóm + ngày; dùng chung cho lệnh Zalo và trang /bot.
  async function lapBaoCaoNhom({ groupId, dateKey, boLoc = '', onTienDo } = {}) {
    if (!api) throw new Error('Bot chưa đăng nhập Zalo.');
    const khung = khungNgayVn(dateKey);
    if (!khung) {
      throw new Error('Ngày không hợp lệ. Cần dạng YYYY-MM-DD (ví dụ 2026-12-24).');
    }

    onTienDo?.({ buoc: 'tim_tin', xong: 0, tong: 0 });
    const thongKeLichSu = {
      tongTin: 0,
      loaiTin: {},
      trang: 0,
      isFiltered: 0,
      isFilteredByTimeJoin: 0,
      tsJoinGroup: null,
      hasMore: 0,
    };
    let tinNhan;
    let loiLichSu = null;
    try {
      tinNhan = await layTinNhanTrongNgay(groupId, khung, thongKeLichSu);
    } catch (e) {
      if (await kiemTraLoiPhien(e)) throw new Error(tt.loi);
      // Lịch sử Zalo lỗi vẫn có thể lập báo cáo từ ảnh bot đã nhận trực tiếp.
      loiLichSu = moTaLoi(e);
      tinNhan = [];
    }

    const dsAnh = [];
    const daThay = new Set();
    let anhLichSu = 0;
    let anhBoNho = 0;
    const themAnh = (urls, msgId, ts) => {
      const dsUrl = Array.isArray(urls) ? urls.filter(Boolean) : urls ? [urls] : [];
      if (!dsUrl.length) return false;
      const khoa = msgId ? 'm:' + msgId : 'u:' + dsUrl[0];
      if (daThay.has(khoa)) return false;
      daThay.add(khoa);
      dsAnh.push({ urls: dsUrl, msgId: String(msgId || ''), ts: Number.isFinite(ts) ? ts : 0 });
      return true;
    };

    for (const m of tinNhan) {
      const d = m?.data;
      if (!d || !laTinAnh(d.msgType, d.content)) continue;
      if (themAnh(layDanhSachUrlAnh(d.content), String(d.msgId || ''), chuanTs(d.ts))) anhLichSu++;
    }
    for (const a of layAnhTuBoNho(groupId, khung)) {
      if (themAnh(a.urls, a.msgId, a.ts)) anhBoNho++;
    }
    dsAnh.sort((a, b) => a.ts - b.ts);

    const chanDoan = {
      soTinNhan: tinNhan.length,
      loaiTin: thongKeLichSu.loaiTin,
      anhLichSu,
      anhBoNho,
      trang: thongKeLichSu.trang,
      isFiltered: thongKeLichSu.isFiltered,
      isFilteredByTimeJoin: thongKeLichSu.isFilteredByTimeJoin,
      tsJoinGroup: thongKeLichSu.tsJoinGroup,
      loiLichSu,
    };

    const tongAnh = dsAnh.length;
    const chon = dsAnh.slice(0, maxImages);
    const tenNhom = await layTenNhom(groupId);

    const ketQuaAnh = new Array(chon.length);
    let daXong = 0;
    if (chon.length > 0) {
      onTienDo?.({ buoc: 'phan_tich', xong: 0, tong: chon.length });
      let viTri = 0;
      const soLuong = Math.min(3, chon.length);
      const lamViec = async () => {
        while (true) {
          const i = viTri++;
          if (i >= chon.length) break;
          const a = chon[i];
          try {
            const anh = await taiAnhDauTien(a.urls);
            await xinLuotAi();
            const noiDung = await phanTichAnhGemini({
              apiKey: geminiKey,
              model: geminiModel,
              buffer: anh.buffer,
              mimeType: anh.mimeType,
            });
            ketQuaAnh[i] = { ok: true, data: noiDung, msgId: a.msgId, ts: a.ts };
          } catch (e) {
            ketQuaAnh[i] = {
              ok: false,
              error: moTaLoi(e),
              msgId: a.msgId,
              ts: a.ts,
            };
            console.warn('[bot] Không đọc được một ảnh:', moTaLoi(e));
          }
          daXong++;
          onTienDo?.({
            buoc: 'phan_tich',
            xong: daXong,
            tong: chon.length,
          });
        }
      };
      await Promise.all(Array.from({ length: soLuong }, () => lamViec()));
    }

    onTienDo?.({ buoc: 'tong_hop', xong: chon.length, tong: chon.length });

    const baoCao = taoVanBanBaoCao(ketQuaAnh, {
      dateKey,
      tenNhom,
      boLoc,
      soAnhTimThay: tongAnh,
      soAnhDaChon: chon.length,
      gioiHanAnh: maxImages,
      chanDoan,
    });

    return {
      vanBan: baoCao.text,
      thongKe: baoCao.stats,
      tenNhom,
      tongAnh,
      soAnhDaChon: chon.length,
    };
  }

  // Chẩn đoán nhanh: cho biết Zalo trả về bao nhiêu tin, loại tin gì,
  // có bao nhiêu ảnh và bao nhiêu ảnh lấy được đường dẫn. Không gửi nội dung ảnh.
  async function kiemTraNhom(groupId, dateKey) {
    if (!api) throw new Error('Bot chưa đăng nhập Zalo.');
    const khung = khungNgayVn(dateKey);
    if (!khung) throw new Error('Ngày không hợp lệ. Cần dạng YYYY-MM-DD.');

    const tk = {
      tongTin: 0,
      loaiTin: {},
      trang: 0,
      isFiltered: 0,
      isFilteredByTimeJoin: 0,
      tsJoinGroup: null,
      hasMore: 0,
    };
    let tinNhan;
    try {
      tinNhan = await layTinNhanTrongNgay(groupId, khung, tk);
    } catch (e) {
      if (await kiemTraLoiPhien(e)) throw new Error(tt.loi);
      throw e;
    }

    let anhLichSu = 0;
    let anhCoUrl = 0;
    let urlsAnhDau = [];
    for (const m of tinNhan) {
      const d = m?.data;
      if (!d || !laTinAnh(d.msgType, d.content)) continue;
      anhLichSu++;
      const dsUrl = layDanhSachUrlAnh(d.content);
      if (dsUrl.length) {
        anhCoUrl++;
        if (!urlsAnhDau.length) urlsAnhDau = dsUrl;
      }
    }
    const dsBoNho = layAnhTuBoNho(groupId, khung);
    const anhBoNho = dsBoNho.length;
    if (!urlsAnhDau.length && dsBoNho.length) urlsAnhDau = dsBoNho[0].urls || [];
    const tenNhom = await layTenNhom(groupId);
    const dsLoai =
      Object.entries(tk.loaiTin)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `${k}: ${v}`)
        .join(' · ') || '(không có)';

    let mocVao = '—';
    const msVao = chuanTs(tk.tsJoinGroup);
    if (Number.isFinite(msVao)) {
      try {
        mocVao = new Date(msVao).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      } catch {
        mocVao = String(tk.tsJoinGroup);
      }
    }

    const dong = [
      `🔎 KIỂM TRA NHÓM — NGÀY ${dinhDangNgayVn(dateKey)}`,
      `Nhóm: ${tenNhom || '(không rõ tên)'} · mã nhóm: ${groupId}`,
      `Tin nhắn lịch sử Zalo trong ngày: ${tinNhan.length}`,
      `Loại tin nhắn: ${dsLoai}`,
      `Tin nhắn ảnh: ${anhLichSu} — lấy được đường dẫn ảnh: ${anhCoUrl}`,
      `Ảnh bot nhận trực tiếp (bộ nhớ tạm): ${anhBoNho}`,
      `Trang lịch sử: ${tk.trang} · isFiltered: ${tk.isFiltered} · lọc theo lúc vào nhóm: ${tk.isFilteredByTimeJoin} · mốc vào nhóm: ${mocVao}`,
    ];
    if (urlsAnhDau.length) {
      try {
        const anhThu = await taiAnhDauTien(urlsAnhDau);
        dong.push(
          `Tải thử ảnh đầu: OK (${anhThu.mimeType}, ${Math.max(1, Math.round(anhThu.buffer.length / 1024))} KB).`,
        );
      } catch (e) {
        dong.push(`Tải thử ảnh đầu: LỖI — ${moTaLoi(e)}.`);
      }
    }
    dong.push(
      geminiKey
        ? `Khoá Gemini: đã có (mô hình ${modelGeminiDangDung() || geminiModel}).`
        : 'Khoá Gemini: CHƯA CÓ (GEMINI_API_KEY) — chưa đọc được ảnh.',
    );
    if (tinNhan.length === 0) {
      dong.push(
        '→ Zalo không trả tin nhắn nào của ngày này cho phiên hiện tại (thường do ảnh gửi trước khi bot đăng nhập hoặc trước khi bot vào nhóm). Hãy gửi ảnh mới sau khi bot đăng nhập để thử lại.',
      );
    }
    return dong.join('\n');
  }

  // ------------------------------------------------------------------
  // Gửi tin nhắn
  // ------------------------------------------------------------------
  async function guiTinNhan(threadId, type, text, quote) {
    if (!api) throw new Error('Bot chưa đăng nhập Zalo.');
    const msg = String(text ?? '').trim();
    if (!msg) return;
    const noiDung = quote && typeof quote === 'object' ? { msg, quote } : { msg };
    try {
      await api.sendMessage(noiDung, threadId, type);
    } catch (e) {
      if (await kiemTraLoiPhien(e)) throw new Error(tt.loi);
      throw e;
    }
  }

  async function guiBaoCaoVaoNhom(groupId, vanBan) {
    if (!api) throw new Error('Bot chưa đăng nhập Zalo.');
    const phan = chiaTinNhan(vanBan, 1800);
    for (const p of phan) {
      await guiTinNhan(groupId, ThreadType.Group, p);
      await ngu(800);
    }
  }

  // ------------------------------------------------------------------
  // Lệnh trong Zalo
  // ------------------------------------------------------------------
  async function vaoNhomBangLink(link) {
    if (!api) throw new Error('Bot chưa đăng nhập Zalo.');
    const s = String(link || '').trim();
    if (!/^https?:\/\/zalo\.me\/\S+$/i.test(s)) {
      throw new Error('Link không hợp lệ. Cần link mời nhóm dạng https://zalo.me/g/...');
    }
    try {
      await api.joinGroupLink(s);
      cacheNhom = null;
    } catch (e) {
      if (await kiemTraLoiPhien(e)) throw new Error(tt.loi);
      const ms = String(e?.message || e);
      if (ms.includes('240')) {
        throw new Error('Nhóm đang bật duyệt thành viên, quản trị nhóm cần duyệt bot bằng tay.');
      }
      if (ms.includes('178')) throw new Error('Tài khoản bot đã ở trong nhóm này rồi.');
      throw new Error('Không vào được nhóm: ' + moTaLoi(e));
    }
  }

  async function xuLyTraCuuBienSo(message, noiDung) {
    if (!api) return;
    const data = message?.data;
    if (!data || message?.isSelf) return;
    if (message.type !== ThreadType.Group) return;

    const dsBien = layBienSoTuTinNhan(noiDung);
    if (!dsBien.length) return;
    const threadId = message.threadId || data.idTo;
    if (!threadId) return;

    const khoaTin = String(data.msgId || data.cliMsgId || `${threadId}|${data.ts}|${noiDung}`);
    if (daTraBienSo.has(khoaTin)) return;
    daTraBienSo.set(khoaTin, Date.now());
    if (daTraBienSo.size > 500) {
      const het = Date.now() - 10 * 60 * 1000;
      for (const [k, v] of daTraBienSo) {
        if (v < het) daTraBienSo.delete(k);
      }
    }

    const dsKq = [];
    for (const bien of dsBien.slice(0, 5)) {
      try {
        const kq = await traCuuXeTheoBienSo({
          bienSo: bien.khoa,
          supabaseUrl,
          supabaseAnonKey,
        });
        dsKq.push({ bien, kq });
      } catch (e) {
        console.warn('[bot] Không tra cứu được biển số', bien.hien + ':', moTaLoi(e));
        dsKq.push({ bien, kq: null, loi: true });
      }
    }

    const tatCaLoi = dsKq.length > 0 && dsKq.every((x) => x.loi);
    const vanBan = tatCaLoi
      ? '⚠️ Chưa tra cứu được dữ liệu chuyến lúc này, anh thử lại sau giúp em nhé.'
      : taoVanBanTraCuuXe(dsKq);
    if (!vanBan) return;
    try {
      await guiTinNhan(threadId, ThreadType.Group, vanBan, data);
      mucCa(
        `Đã trả lời tra cứu xe ${dsBien.map((b) => b.hien).join(', ')} trong nhóm ${threadId}.`,
      );
    } catch (e) {
      console.warn('[bot] Không gửi được trả lời tra cứu xe:', moTaLoi(e));
    }
  }

  async function xuLyTinNhan(message) {
    if (!api) return;
    const data = message?.data;
    const noiDung = typeof data?.content === 'string' ? data.content.trim() : '';
    if (!noiDung) return;

    const laNhom = message.type === ThreadType.Group;
    const threadId = message.threadId || data?.idTo || data?.uidFrom;
    if (!threadId) return;

    const lenh = phanTichLenh(noiDung, Date.now());
    if (!lenh || !lenh.loai) {
      if (laNhom && !message.isSelf) {
        await xuLyTraCuuBienSo(message, noiDung);
      }
      return;
    }

    if (lenh.loai === 'tro_giup') {
      await guiTinNhan(threadId, message.type, VAN_BAN_TRO_GIUP);
      return;
    }

    if (lenh.loai === 'loi') {
      await guiTinNhan(threadId, message.type, '⚠️ ' + lenh.thongBao);
      return;
    }

    if (lenh.loai === 'kiem_tra') {
      if (!laNhom) {
        await guiTinNhan(
          threadId,
          message.type,
          'ℹ️ Hãy gửi lệnh /kiemtra ngay trong nhóm Zalo cần kiểm tra.',
        );
        return;
      }
      try {
        const ketQuaKt = await kiemTraNhom(threadId, lenh.dateKey);
        await guiTinNhan(threadId, ThreadType.Group, ketQuaKt);
      } catch (e) {
        try {
          await guiTinNhan(threadId, ThreadType.Group, '⚠️ Không kiểm tra được nhóm: ' + moTaLoi(e));
        } catch {
          /* phiên đã mất thì thôi */
        }
      }
      return;
    }

    if (lenh.loai === 'vao_nhom') {
      try {
        await vaoNhomBangLink(lenh.link);
        await guiTinNhan(
          threadId,
          message.type,
          '✅ Bot đã vào nhóm. Nếu không thấy, có thể nhóm đang bật duyệt thành viên — nhờ quản trị nhóm duyệt.',
        );
      } catch (e) {
        await guiTinNhan(threadId, message.type, '⚠️ ' + moTaLoi(e));
      }
      return;
    }

    if (lenh.loai !== 'bao_cao') return;

    if (!laNhom) {
      await guiTinNhan(
        threadId,
        message.type,
        'ℹ️ Hãy gửi lệnh /baocao ngay trong nhóm Zalo cần lập báo cáo. Gõ /help để xem hướng dẫn.',
      );
      return;
    }

    if (dangXuLy.has(threadId)) {
      await guiTinNhan(
        threadId,
        ThreadType.Group,
        '⏳ Nhóm đang lập một báo cáo khác, vui lòng chờ xong rồi gửi lại.',
      );
      return;
    }

    dangXuLy.add(threadId);
    try {
      const ngay = dinhDangNgayVn(lenh.dateKey);
      await guiTinNhan(
        threadId,
        ThreadType.Group,
        lenh.boLoc
          ? `⏳ Đang lọc báo cáo ngày ${ngay} (Tìm: ${lenh.boLoc.slice(0, 60)}) trong nhóm, vui lòng chờ em chút nhé 😀`
          : `⏳ Đang đọc ảnh báo cáo ngày ${ngay} trong nhóm, vui lòng chờ em chút nhé 😀`,
      );

      if (!geminiKey) {
        await guiTinNhan(
          threadId,
          ThreadType.Group,
          '⚠️ Bot chưa có khoá Gemini API (GEMINI_API_KEY) nên chưa đọc được ảnh. Hãy nhập khoá trong ứng dụng rồi thử lại.',
        );
        return;
      }

      const ketQua = await lapBaoCaoNhom({
        groupId: threadId,
        dateKey: lenh.dateKey,
        boLoc: lenh.boLoc,
      });
      await guiBaoCaoVaoNhom(threadId, ketQua.vanBan);
      mucCa(
        `Đã gửi báo cáo ngày ${lenh.dateKey} cho nhóm ${ketQua.tenNhom || threadId} (${ketQua.soAnhDaChon}/${ketQua.tongAnh} ảnh).`,
      );
    } catch (e) {
      console.error('[bot] Lỗi lập báo cáo:', moTaLoi(e));
      try {
        await guiTinNhan(threadId, ThreadType.Group, '⚠️ Không lập được báo cáo: ' + moTaLoi(e));
      } catch {
        /* không gửi được thì thôi */
      }
    } finally {
      dangXuLy.delete(threadId);
    }
  }

  // ------------------------------------------------------------------
  // Trạng thái cho trang điều khiển
  // ------------------------------------------------------------------
  function trangThai() {
    return {
      trangThai: tt.trangThai,
      daDangNhap: !!api,
      daKetNoi: tt.daKetNoi,
      qrAnh: tt.qrAnh,
      tenQuet: tt.tenQuet,
      taiKhoan: tt.taiKhoan,
      loi: tt.loi,
      coGemini: !!geminiKey,
      moHinhGemini: modelGeminiDangDung() || geminiModel,
      gioiHanAnh: maxImages,
      dangXuLy: dangXuLy.size,
      coPhienLuu: fsSync.existsSync(sessionFile),
    };
  }

  return {
    khoiDong,
    batDauDangNhapQR,
    huyDangNhapQR,
    ketNoiLai,
    dangXuat,
    layNhom,
    lapBaoCaoNhom,
    guiBaoCaoVaoNhom,
    vaoNhomBangLink,
    trangThai,
    moTaLoi,
    coApi: () => !!api,
  };
}
