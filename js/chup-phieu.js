// =====================================================================
// js/chup-phieu.js
// CHỤP ẢNH MỘT PHIẾU — nút "Chụp ảnh" ở trang Cấp hàng (thẻ phiếu vừa
// cấp) và bảng Phiếu đã cấp, cùng trang in phiếu.
//
// LUỒNG: mở in-phieu.html?id=...&chup=1 trong tab mới. Trang in đọc
// phiếu, vẽ xong rồi TỰ chụp bằng html2canvas (thư viện nội bộ vendor/):
//   - điện thoại: menu chia sẻ của máy hiện ra — chọn Zalo gửi luôn;
//   - máy tính: ảnh vào bộ nhớ tạm, tự mở Zalo Web để Ctrl+V dán.
// Lý do chụp ở trang in, không phải trang Cấp hàng: app chạy trong
// iframe của OnRender, iframe chặn cả navigator.share lẫn clipboard
// ảnh — chỉ tab/cửa sổ đầy đủ mới dùng được.
//
// Phiếu CHƯA ĐỒNG BỘ (offline) báo rõ là chưa chụp được.
// =====================================================================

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

    // 1) ĐIỆN THOẠI: menu chia sẻ của máy — chọn Zalo gửi luôn.
    if (
      typeof navigator.share === 'function' &&
      navigator.canShare &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({ files: [file], title: 'Phiếu giao nhận bê tông' });
      mo.baoThanhCong('Đã chia sẻ ảnh phiếu.');
      return;
    }

    // 2) MÁY TÍNH: copy ảnh vào bộ nhớ tạm + mở Zalo Web để Ctrl+V.
    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]);
        mo.baoThanhCong('Đã copy ảnh phiếu vào bộ nhớ tạm. Dán vào Zalo (Ctrl+V) rồi gửi.');
        window.open('https://web.zalo.me', '_blank');
        return;
      } catch { /* trình duyệt chặn — rơi xuống phương án 3 */ }
    }

    // 3) DỰ PHÒNG: tải ảnh về máy.
    taiVeMay(URL.createObjectURL(blob), tenFile);
    mo.baoCanhBao('Đã tải ảnh phiếu về máy. Mở Zalo rồi đính kèm ảnh để gửi.');
  } catch (err) {
    if (err && err.name === 'AbortError') return; // người dùng tự hủy — không báo
    mo.baoLoi('Không chụp được ảnh phiếu: ' + (err && err.message ? err.message : err));
  }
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

function taiVeMay(url, tenFile) {
  const a = document.createElement('a');
  a.href = url;
  a.download = tenFile;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
