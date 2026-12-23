// =====================================================================
// js/chup-phieu.js
// CHỤP ẢNH MỘT PHIẾU — nút "Chụp ảnh" ở trang Cấp hàng (thẻ phiếu vừa
// cấp) và bảng Phiếu đã cấp, cùng trang in phiếu.
//
// LUỒNG: mở in-phieu.html?id=...&chup=1 trong tab mới. Trang in đọc
// phiếu, vẽ xong rồi TỰ chụp bằng html2canvas (thư viện nội bộ vendor/)
// và SAO CHÉP nhanh ảnh vào bộ nhớ tạm (yêu cầu 21/12/2026 — bỏ chia
// sẻ qua Zalo Web): người dùng dán Ctrl+V vào Zalo hoặc bất cứ đâu.
// Lý do chụp ở trang in, không phải trang Cấp hàng: app chạy trong
// iframe của OnRender, iframe chặn clipboard ảnh — chỉ tab/cửa sổ đầy
// đủ mới dùng được.
//
// Phiếu CHƯA ĐỒNG BỘ (offline) báo rõ là chưa chụp được.
// =====================================================================

import { nenTang } from './nen-tang.js';

/**
 * Chụp ảnh một phiếu theo id. moTrangIn là hàm của ui.js — nhận vào để
 * module này không phải import ui.js (tránh kéo theo cả hệ thống thông báo).
 */
export function chupAnhPhieu(idPhieu, moTrangIn) {
  if (!idPhieu || String(idPhieu).startsWith('cho-')) {
    alert(
      'Phiếu này chưa đồng bộ lên mạng nên chưa chụp được ảnh.\n\n' +
        'Đợi có mạng để phiếu tự lên mạng, rồi bấm lại nút chụp.'
    );
    return;
  }
  moTrangInUrl('in-phieu.html?id=' + encodeURIComponent(idPhieu) + '&chup=1');
}

/**
 * CHẠY TRONG in-phieu.html khi có ?chup=1: đợi phiếu vẽ xong (vePhieu
 * gọi xongPhieuVeXong()) rồi chụp + chia sẻ.
 *
 * mo: { baoThanhCong, baoLoi, baoCanhBao } — các hàm thông báo của ui.js.
 * soPhieu: chuỗi để đặt tên file, ví dụ "00123".
 */
export async function chupVaChiaSe(mo, soPhieu) {
  const toIn = document.getElementById('to-in');

  // Esc = thoát tác vụ: hủy nút sao chép (nếu đang chờ bấm) và đóng tab.
  // Web: tab này app mở bằng window.open nên window.close đóng được.
  // Trong app (cùng tab): về trang trước (xem js/nen-tang.js).
  const thoatBangEsc = (e) => {
    if (e.key !== 'Escape') return;
    const nut = document.getElementById('nut-sao-chep-anh');
    if (nut) nut.remove();
    nenTang.dongTrangIn();
  };
  document.addEventListener('keydown', thoatBangEsc);

  try {
    await taiThuVien();

    await Promise.all([
      choAnh(document.getElementById('logo')),
      choAnh(document.getElementById('chu-ky')),
    ]);

    const canvas = window.html2canvas(toIn, {
      scale: 2, // gấp đôi cho chữ nét khi gửi Zalo
      backgroundColor: '#ffffff',
      useCORS: true,
    });
    const blob = await new Promise((xong, loi) =>
      canvas.toBlob((b) => (b ? xong(b) : loi(new Error('Không tạo được ảnh.'))), 'image/png')
    );

    const tenFile = 'phieu-' + String(soPhieu || '').replace(/[^\w.-]/g, '') + '.png';
    const file = new File([blob], tenFile, { type: 'image/png' });

    // Trong app (điện thoại/PC): mở bảng chia sẻ của hệ điều hành — gửi
    // qua Zalo, Lưu vào Tệp... như một ảnh bình thường, khỏi phải dán.
    if (nenTang.trongApp) {
      const daChiaSe = await nenTang.chiaSeFile(file, 'Phiếu ' + String(soPhieu || ''));
      if (daChiaSe) {
        mo.baoThanhCong('Đã tạo ảnh phiếu. Chọn nơi gửi trong bảng chia sẻ.');
        return;
      }
    }

    // Sao chép nhanh ảnh phiếu vào bộ nhớ tạm — dán (Ctrl+V) vào đâu
    // cũng được: Zalo, Zalo OA, Messenger, Excel... (yêu cầu 21/12/2026,
    // bỏ luồng chia sẻ qua Zalo Web).
    //
    // LƯU Ý TRÌNH DUYỆT: chỉ cho phép GHI clipboard khi tab có thao tác
    // của người dùng (click). Tab này tự mở và tự chụp — không có click
    // nào — nên clipboard.write sẽ bị chặn (NotAllowedError). Khi đó hiện
    // nút "Sao chép ảnh": người dùng bấm thật thì copy được.
    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]);
        mo.baoThanhCong('Đã sao chép ảnh phiếu. Dán (Ctrl+V) vào Zalo hoặc nơi khác để gửi.');
        return;
      } catch { /* chưa có click — rơi xuống nút bấm bên dưới */ }
      hienNutSaoChep(file, mo);
      return;
    }

    // DỰ PHÒNG: trình duyệt không hỗ trợ clipboard ảnh — tải ảnh về máy
    // (trong app: bảng chia sẻ của hệ điều hành).
    taiVeMay(blob, tenFile);
    mo.baoCanhBao('Trình duyệt này chưa hỗ trợ sao chép ảnh nên đã tải ảnh phiếu về máy. Đính kèm ảnh để gửi.');
  } catch (err) {
    if (err && err.name === 'AbortError') return; // người dùng tự hủy — không báo
    mo.baoLoi('Không chụp được ảnh phiếu: ' + (err && err.message ? err.message : err));
  } finally {
    document.removeEventListener('keydown', thoatBangEsc);
  }
}

/**
 * Hiện nút "Sao chép ảnh" ngay giữa màn hình. Bấm nút là clipboard.write
 * chạy trong sự kiện click của người dùng — trình duyệt cho phép.
 * Nút tự biến mất sau khi copy xong hoặc sau 60 giây.
 */
function hienNutSaoChep(file, mo) {
  const cu = document.getElementById('nut-sao-chep-anh');
  if (cu) cu.remove();

  const nut = document.createElement('button');
  nut.id = 'nut-sao-chep-anh';
  nut.type = 'button';
  nut.textContent = 'Sao chép ảnh phiếu';
  nut.setAttribute('style', [
    'position:fixed', 'inset:0', 'margin:auto', 'width:max-content',
    'height:max-content', 'z-index:9999', 'padding:14px 28px',
    'font:600 16px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
    'color:#fff', 'background:#0f4569', 'border:0', 'border-radius:12px',
    'box-shadow:0 6px 20px rgba(15,69,105,.35)', 'cursor:pointer',
  ].join(';'));

  const het = () => setTimeout(() => nut.remove(), 60000);

  nut.addEventListener('click', async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]);
      nut.remove();
      mo.baoThanhCong('Đã sao chép ảnh phiếu. Dán (Ctrl+V) vào Zalo hoặc nơi khác để gửi.');
    } catch {
      mo.baoLoi('Trình duyệt vẫn chưa cho sao chép. Bấm đúp vào ảnh phiếu để chọn, Ctrl+C rồi dán (Ctrl+V).');
      het();
    }
  });

  document.body.appendChild(nut);
  nut.focus();
  mo.baoCanhBao('Trình duyệt yêu cầu bấm nút một lần để được sao chép ảnh phiếu vào bộ nhớ tạm.');
  het();
}

/** Tải thư viện chụp ảnh một lần, từ file nội bộ vendor/ — không CDN. */
function taiThuVien() {
  if (window.html2canvas) return Promise.resolve();
  return new Promise((xong, loi) => {
    const s = document.createElement('script');
    s.src = 'vendor/html2canvas-pro.min.js';
    s.onload = xong;
    s.onerror = () => loi(new Error('Không tải được thư viện chụp ảnh.'));
    document.head.appendChild(s);
  });
}

function choAnh(anh) {
  if (!anh || anh.complete) return Promise.resolve();
  return new Promise((xong) => {
    anh.addEventListener('load', xong, { once: true });
    anh.addEventListener('error', xong, { once: true });
  });
}

function taiVeMay(blob, tenFile) {
  // Web: thẻ <a download> như trước. Trong app: bảng chia sẻ của hệ điều hành
  // (xem js/nen-tang.js). Hàm chạy nền nên không chặn việc báo cho người dùng.
  void nenTang.taiFile(blob, tenFile);
}
