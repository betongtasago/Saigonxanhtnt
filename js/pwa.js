// =====================================================================
// js/pwa.js
// BẢN PRO VIP: theo dõi kết nối + service worker + cài ứng dụng.
//
// File này nạp trên MỌI trang (kể cả trang đăng nhập) bằng
//   <script type="module" src="js/pwa.js"></script>
// ở cuối mỗi file HTML.
// =====================================================================

import { batDauTheoDoiKetNoi } from './mang.js';
import { nenTang } from './nen-tang.js';

// Thanh báo mất mạng / chập chờn dùng chung cho cả app.
batDauTheoDoiKetNoi();

// ---------------------------------------------------------------------
// Service worker: giữ bản lưu trang + giao diện để mở app tức thì và
// dùng được khi mất mạng. Chỉ đăng ký trên https hoặc localhost —
// trình duyệt không cho service worker ở địa chỉ http thường (LAN IP).
// Trong app (Capacitor/Tauri/Electron): vỏ app đã giữ tài nguyên trên
// máy nên KHÔNG đăng ký service worker (khỏi hai lớp cache chồng nhau).
// ---------------------------------------------------------------------
if (!nenTang.trongApp && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  const laMoiTruongAnToan =
    location.protocol === 'https:' ||
    ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

  if (laMoiTruongAnToan) {
    const dangKy = () => {
      navigator.serviceWorker.register('./sw.js').catch((loi) => {
        // Không đăng ký được cũng không sao: app vẫn chạy bình thường.
        console.warn('Không đăng ký được service worker:', loi?.message || loi);
      });
    };
    if (document.readyState === 'complete') dangKy();
    else window.addEventListener('load', dangKy);
  }
}

// ---------------------------------------------------------------------
// Cài ứng dụng (PWA).
// Chrome / Edge / Android phát sự kiện beforeinstallprompt — nút "Cài đặt
// ứng dụng" trên thanh trên (js/thanh-tren.js) sẽ hiện. iOS không có sự
// kiện này: người dùng dùng Safari → Chia sẻ → Thêm vào MH chính.
// ---------------------------------------------------------------------
let suKienCai = null;

window.addEventListener('beforeinstallprompt', (suKien) => {
  suKien.preventDefault();
  suKienCai = suKien;
  window.dispatchEvent(new CustomEvent('tsgtnt:co-the-cai-dat'));
});

window.addEventListener('appinstalled', () => {
  suKienCai = null;
  window.dispatchEvent(new CustomEvent('tsgtnt:da-cai-dat'));
});

export function coTheCaiDat() {
  // Trong app rồi thì không còn nút "Cài đặt ứng dụng" nữa.
  if (nenTang.trongApp) return false;
  return Boolean(suKienCai);
}

export async function caiDatUngDung() {
  if (nenTang.trongApp) return { ok: false, loi: 'Ứng dụng đã được cài trên máy.' };
  if (!suKienCai) {
    return {
      ok: false,
      loi: 'Trình duyệt chưa cho cài lúc này. Trên iPhone: mở Safari → Chia sẻ → Thêm vào MH chính.',
    };
  }

  const suKien = suKienCai;
  suKienCai = null;

  try {
    suKien.prompt();
    const luaChon = await suKien.userChoice;
    const ok = luaChon?.outcome === 'accepted';
    if (!ok) window.dispatchEvent(new CustomEvent('tsgtnt:co-the-cai-dat'));
    return { ok, loi: ok ? '' : 'Bạn chưa cài. Bấm lại khi muốn cài ứng dụng.' };
  } catch {
    return { ok: false, loi: 'Không mở được hộp thoại cài đặt. Thử lại sau.' };
  }
}
