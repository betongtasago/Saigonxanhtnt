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
  phanTichLenh,
  chiaTinNhan,
  taoVanBanBaoCao,
} from './report.js';
import { laTinAnh, layUrlAnh } from './image.js';
import { taiAnh, phanTichAnhGemini } from './gemini.js';

const VAN_BAN_TRO_GIUP = `ℹ️ HƯỚNG DẪN DÙNG BOT BÁO CÁO SẢN XUẤT

Gõ lệnh trong nhóm (bắt đầu bằng / hoặc !):
• /baocao 24/12/2026 — đọc ảnh gửi trong ngày và gửi báo cáo vào nhóm
• /baocao 24/12 — tự lấy năm nay
• /baocao hôm nay  |  /baocao hôm qua
• /baocao 24/12 Cty ABC — chỉ lọc công ty/công trình khớp từ khoá
• /baocao — báo cáo hôm nay
• /help — xem hướng dẫn này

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
    geminiModel = 'gemini-2.5-flash',
    maxImages = 30,
    aiRpm = 0,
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

    const r = await api.getAllGroups();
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
  async function layTinNhanTrongNgay(groupId, khung) {
    const gid = String(groupId || '').replace(/^g/, '');
    const theoId = new Map();
    let lastMsgId;
    let isOld = false;
    let soTrang = 0;

    while (soTrang < 40) {
      const trang = await api.getCloudMessage(gid, lastMsgId, { isOld });
      const msgs = Array.isArray(trang?.groupMsgs) ? trang.groupMsgs : [];
      if (msgs.length === 0) break;

      let nhoNhat = Infinity;
      for (const m of msgs) {
        const ts = chuanTs(m?.data?.ts);
        if (!Number.isFinite(ts)) continue;
        if (ts < nhoNhat) nhoNhat = ts;
        if (ts >= khung.tu && ts < khung.den) {
          const khoa = String(m.data.msgId || m.data.cliMsgId || `${ts}|${m.data.uidFrom}`);
          if (!theoId.has(khoa)) theoId.set(khoa, m);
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
    const tinNhan = await layTinNhanTrongNgay(groupId, khung);

    const dsAnh = [];
    const daThay = new Set();
    for (const m of tinNhan) {
      const d = m?.data;
      if (!d || !laTinAnh(d.msgType)) continue;
      const url = layUrlAnh(d.content);
      if (!url) continue;
      const khoa = String(d.msgId || url);
      if (daThay.has(khoa)) continue;
      daThay.add(khoa);
      dsAnh.push({ url, msgId: String(d.msgId || ''), ts: chuanTs(d.ts) || 0 });
    }
    dsAnh.sort((a, b) => a.ts - b.ts);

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
            const anh = await taiAnh(a.url);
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
    });

    return {
      vanBan: baoCao.text,
      thongKe: baoCao.stats,
      tenNhom,
      tongAnh,
      soAnhDaChon: chon.length,
    };
  }

  // ------------------------------------------------------------------
  // Gửi tin nhắn
  // ------------------------------------------------------------------
  async function guiTinNhan(threadId, type, text) {
    if (!api) throw new Error('Bot chưa đăng nhập Zalo.');
    const msg = String(text ?? '').trim();
    if (!msg) return;
    await api.sendMessage({ msg }, threadId, type);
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
      const ms = String(e?.message || e);
      if (ms.includes('240')) {
        throw new Error('Nhóm đang bật duyệt thành viên, quản trị nhóm cần duyệt bot bằng tay.');
      }
      if (ms.includes('178')) throw new Error('Tài khoản bot đã ở trong nhóm này rồi.');
      throw new Error('Không vào được nhóm: ' + moTaLoi(e));
    }
  }

  async function xuLyTinNhan(message) {
    if (!api) return;
    const data = message?.data;
    const noiDung = typeof data?.content === 'string' ? data.content.trim() : '';
    if (!noiDung) return;

    const lenh = phanTichLenh(noiDung, Date.now());
    if (!lenh || !lenh.loai) return;

    const laNhom = message.type === ThreadType.Group;
    const threadId = message.threadId || data?.idTo || data?.uidFrom;
    if (!threadId) return;

    if (lenh.loai === 'tro_giup') {
      await guiTinNhan(threadId, message.type, VAN_BAN_TRO_GIUP);
      return;
    }

    if (lenh.loai === 'loi') {
      await guiTinNhan(threadId, message.type, '⚠️ ' + lenh.thongBao);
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
        `⏳ Đang đọc ảnh báo cáo ngày ${ngay}` +
          (lenh.boLoc ? ` (lọc: ${lenh.boLoc.slice(0, 60)})` : '') +
          ' trong nhóm, vui lòng chờ…',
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
      moHinhGemini: geminiModel,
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
