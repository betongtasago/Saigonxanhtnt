// =====================================================================
// js/mang.js
// THEO DÕI KẾT NỐI + THANH BÁO MẠNG TOÀN ỨNG DỤNG — bản Pro VIP.
//
// Vì sao cần: navigator.onLine chỉ nói "đã gắn vào một mạng" — wifi quán
// cà phê mất internet vẫn báo online. App vẫn cố gọi máy chủ, chờ tới
// 20 giây, rồi báo lỗi khó hiểu. Ở đây app tự thăm dò máy chủ Supabase
// bằng một yêu cầu rất nhỏ (không cache):
//
//   - Có mạng thật + máy chủ trả lời : 'ok' (không hiện gì).
//   - Trình duyệt báo mất mạng       : 'mat' (thanh đỏ — vẫn lập phiếu
//     được, phiếu xếp hàng chờ gửi).
//   - Báo online nhưng máy chủ không
//     trả lời / trả lời chậm         : 'chap_chon' (thanh vàng).
//   - Có mạng trở lại                : hiện "Đã có kết nối trở lại." vài
//     giây rồi tự tắt.
//
// Trang nào cũng dùng chung thanh này (kể cả trang đăng nhập) — chạy từ
// js/pwa.js. Không gửi key bí mật: chỉ gửi publishable key như mọi yêu
// cầu khác của webapp.
// =====================================================================

import { SUPABASE_URL, SUPABASE_ANON_KEY, kiemTraCauHinh } from './config.js';

const HAN_THAM_DO_MS = 6000;
const KHOANG_OK_MS = 60000;       // bình thường: thăm dò lại mỗi 60 giây
const KHOANG_CHAP_CHON_MS = 20000; // nghi chập chờn: thăm dò lại mỗi 20 giây

// Plugin Network của vỏ app (Capacitor) — không có thì null (chạy như web).
const CAPACITOR =
  (typeof globalThis !== 'undefined' && globalThis.Capacitor) || null;
let mangMayKetNoi = null; // null = chưa biết; true/false = plugin báo

let trangThai = 'ok'; // 'ok' | 'mat' | 'chap_chon'
let daKhoiDong = false;
let henThamDo = null;
let henAn = null;
let lanThamDoCuoi = 0;
let doTreMs = 0;
let daTungMat = false; // trong phiên này đã từng mất mạng chưa
let thanh = null;
let dangThamDo = null;

/**
 * Trạng thái kết nối dùng chung cho hàng đợi phiếu (js/offline.js).
 * Vỏ app có plugin Network thì tin plugin (navigator.onLine trên WebView có
 * lúc báo sai khi vừa mất wifi); không có thì theo navigator.onLine.
 */
export function dangKetNoiMay() {
  if (mangMayKetNoi !== null) return mangMayKetNoi;
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

export function trangThaiKetNoi() {
  return trangThai;
}

/** Máy có mạng thật (theo thăm dò gần nhất) không? */
export function dangKetNoi() {
  return trangThai === 'ok';
}

/** Độ trễ của lần thăm dò gần nhất (ms), 0 nếu chưa đo. */
export function doTreKetNoi() {
  return doTreMs;
}

// ---------------------------------------------------------------------
// Thanh báo mạng
// ---------------------------------------------------------------------

function damBaoThanh() {
  if (typeof document === 'undefined') return null;
  if (thanh && document.body.contains(thanh)) return thanh;

  thanh = document.createElement('div');
  thanh.className = 'bang-ket-noi-pro';
  thanh.id = 'bang-ket-noi-pro';
  thanh.setAttribute('role', 'status');
  thanh.setAttribute('aria-live', 'polite');
  thanh.hidden = true;
  document.body.appendChild(thanh);
  return thanh;
}

function datThanh(loai, chu, { tuAn = true } = {}) {
  const o = damBaoThanh();
  if (!o) return;

  if (henAn) {
    clearTimeout(henAn);
    henAn = null;
  }
  o.className = 'bang-ket-noi-pro' + (loai ? ' bang-ket-noi-pro--' + loai : '');
  o.textContent = chu;
  o.hidden = false;

  if (tuAn) {
    henAn = setTimeout(() => {
      if (thanh) thanh.hidden = true;
    }, 2800);
  }
}

function capNhatThanh() {
  if (trangThai === 'mat') {
    datThanh(
      'mat',
      'Mất kết nối máy chủ. Vẫn lập phiếu bình thường — dữ liệu sẽ tự đồng bộ khi có mạng.',
      { tuAn: false }
    );
    return;
  }
  if (trangThai === 'chap_chon') {
    datThanh(
      'chap_chon',
      'Kết nối máy chủ chập chờn. Dữ liệu có thể chậm hơn — app vẫn tự thử lại.',
      { tuAn: false }
    );
  }
}

function chuyenTrangThai(moi) {
  const cu = trangThai;
  trangThai = moi;

  if (typeof window === 'undefined') return;

  if (moi === 'ok') {
    if (cu !== 'ok' || daTungMat) {
      datThanh('lai', 'Đã có kết nối trở lại. Dữ liệu sẽ tự đồng bộ.', { tuAn: true });
      daTungMat = false;
      window.dispatchEvent(
        new CustomEvent('tsgtnt:mang-thay-doi', { detail: { trangThai: 'ok', coMang: true } })
      );
    } else if (thanh) {
      thanh.hidden = true;
    }
    return;
  }

  if (moi === 'mat') daTungMat = true;
  capNhatThanh();
  window.dispatchEvent(
    new CustomEvent('tsgtnt:mang-thay-doi', {
      detail: { trangThai: moi, coMang: moi === 'ok' },
    })
  );
}

// ---------------------------------------------------------------------
// Thăm dò máy chủ
// ---------------------------------------------------------------------

async function thamDoThat() {
  const mayBaoMat = typeof navigator !== 'undefined' && navigator.onLine === false;
  // navigator.onLine báo mất nhưng plugin Network của vỏ app báo còn thì
  // vẫn thăm dò máy chủ (và ngược lại plugin báo mất là mất ngay).
  if (mangMayKetNoi === false || (mayBaoMat && mangMayKetNoi !== true)) {
    chuyenTrangThai('mat');
    return false;
  }

  const luc = Date.now();
  let dieuKhien = null;
  let hen = null;

  try {
    if (typeof AbortController !== 'undefined') {
      dieuKhien = new AbortController();
      hen = setTimeout(() => dieuKhien.abort(), HAN_THAM_DO_MS);
    }

    const dap = await fetch(SUPABASE_URL + '/auth/v1/health', {
      method: 'GET',
      headers: { apikey: SUPABASE_ANON_KEY },
      cache: 'no-store',
      signal: dieuKhien ? dieuKhien.signal : undefined,
    });

    doTreMs = Date.now() - luc;

    // 5xx: máy chủ có trả lời nhưng đang lỗi — coi như chập chờn.
    if (dap.ok || dap.status < 500) {
      chuyenTrangThai('ok');
      return true;
    }
    chuyenTrangThai('chap_chon');
    return false;
  } catch {
    doTreMs = Date.now() - luc;
    chuyenTrangThai('chap_chon');
    return false;
  } finally {
    if (hen) clearTimeout(hen);
    lanThamDoCuoi = Date.now();
  }
}

function thamDo() {
  if (dangThamDo) return dangThamDo;
  dangThamDo = thamDoThat();
  const xong = () => { dangThamDo = null; };
  dangThamDo.then(xong, xong);
  return dangThamDo;
}

function henLai(ms) {
  if (typeof window === 'undefined') return;
  if (henThamDo) clearTimeout(henThamDo);
  henThamDo = setTimeout(async () => {
    henThamDo = null;
    // Ở nền: không thăm dò để đỡ tốn pin; quay lại tab sẽ thăm dò ngay.
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

    const ok = await thamDo();
    henLai(ok ? KHOANG_OK_MS : KHOANG_CHAP_CHON_MS);
  }, Math.max(1000, ms));
}

// ---------------------------------------------------------------------
// Khởi động — gọi một lần cho mỗi trang (từ js/pwa.js)
// ---------------------------------------------------------------------

export function batDauTheoDoiKetNoi() {
  if (daKhoiDong || typeof window === 'undefined') return;
  // Chưa dán URL/key vào js/config.js: trang đăng nhập đã báo lỗi cấu hình,
  // không thăm dò máy chủ nữa để khỏi hiện thanh "chập chờn" gây hiểu nhầm.
  if (!kiemTraCauHinh().ok) return;
  daKhoiDong = true;

  window.addEventListener('offline', () => chuyenTrangThai('mat'));

  // Vỏ app (Capacitor): plugin Network báo chính xác khi mất wifi; nghe
  // thêm để không bỏ sót sự kiện offline của WebView trên điện thoại.
  try {
    const network = CAPACITOR && CAPACITOR.Plugins && CAPACITOR.Plugins.Network;
    if (network && typeof network.addListener === 'function') {
      network.addListener('networkStatusChange', (tt) => {
        const ketNoi = !tt || tt.connected !== false;
        mangMayKetNoi = ketNoi;
        if (!ketNoi) {
          chuyenTrangThai('mat');
          return;
        }
        // Plugin báo có mạng: thăm dò máy chủ cho chắc (wifi có thể chưa
        // vào được internet); kết quả thăm dò tự cập nhật thanh báo.
        thamDo().then((ok) => henLai(ok ? KHOANG_OK_MS : KHOANG_CHAP_CHON_MS));
      });
      if (typeof network.getStatus === 'function') {
        network.getStatus()
          .then((tt) => {
            mangMayKetNoi = !tt || tt.connected !== false;
            if (!mangMayKetNoi) chuyenTrangThai('mat');
          })
          .catch(() => {});
      }
    }
  } catch { /* plugin lỗi: vẫn theo navigator.onLine + thăm dò */ }

  window.addEventListener('online', async () => {
    // Có mạng trở lại: thăm dò ngay cho chắc (wifi có thể chưa vào được
    // internet). Kết quả thăm dò tự cập nhật thanh báo.
    const ok = await thamDo();
    henLai(ok ? KHOANG_OK_MS : KHOANG_CHAP_CHON_MS);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (trangThai !== 'ok' || Date.now() - lanThamDoCuoi > 15000) {
      thamDo().then((ok) => henLai(ok ? KHOANG_OK_MS : KHOANG_CHAP_CHON_MS));
    }
  });

  // Thăm dò ngay lúc mở trang, chạy nền (không chặn trang).
  thamDo().then((ok) => henLai(ok ? KHOANG_OK_MS : KHOANG_CHAP_CHON_MS));
}
