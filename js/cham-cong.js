// =====================================================================
// js/cham-cong.js
// Tab CHẤM CÔNG (quan-tri.html, tab data-tab="cham-cong").
//
// File này CHỈ còn phần TỰ THEO LỊCH: mỗi lần mở tab, và mỗi phút khi
// đang mở, bảng về đúng tháng hiện tại của đồng hồ — kể cả khi trang
// để nguyên qua đêm hay sang tháng mới.
//
// Thanh đầu (chọn tháng, thẻ số liệu, nút Lưu/Xuất), bảng và việc tích
// chọn đều ở js/cham-cong-bang.js.
//
// CÁCH CHẤM CÔNG TRÊN BẢNG
//   Bấm vào một ô là đổi trạng thái, vòng như sau:
//     bấm lần 1: 1 (đi làm)
//     bấm lần 2: P (nghỉ phép)
//     bấm lần 3: KP (nghỉ không phép)
//     bấm lần 4: T (đi trễ)
//     bấm lần 5: VS (về sớm)
//     bấm lần 6: K (không chấm)
//     bấm lần 7: xóa tích
//   Chuột phải (hoặc giữ lâu trên điện thoại) mở menu chọn thẳng một
//   trạng thái. Kéo qua nhiều ô trong cùng một hàng tích liên tục,
//   như tô trong Excel. Bấm "Lưu tháng" một lần là ghi cả tháng.
//
// DỮ LIỆU
//   Mỗi tài xế mỗi tháng MỘT dòng trong cham_cong_tai_xe; cột days là
//   mảng trạng thái theo thứ tự ngày (vị trí 0 = ngày 1). Xem
//   sql/23-cham-cong-theo-thang.sql và sql/24-cham-cong-theo-ngay.sql.
// =====================================================================

import { thangNay } from './db.js';
import { moBang, trangThaiBang } from './cham-cong-bang.js';

/** Đã gắn bộ kiểm tra lịch chưa (chỉ gắn một lần). */
let daGan = false;

/** Bộ đếm kiểm tra lịch mỗi phút (kiểm tra nhiều quá là phí). */
const KHOANG_KIEM_TRA_LICH_MS = 60 * 1000;

// =====================================================================
// MỞ TAB
// =====================================================================
export async function moChamCong() {
  const trangThai = trangThaiBang();

  if (!daGan) {
    daGan = true;
    ganSuKienTheoLich(trangThai);
  }

  // THEO LỊCH: mỗi lần mở tab, bảng về đúng tháng hiện tại của đồng hồ.
  // Không còn chuyện tháng trước để nguyên đó khi sang tháng mới.
  trangThai.thang = thangNay();

  // Ô chọn tháng do veDauTrang quản lý; moBang tự đặt lại giá trị.
  await moBang(trangThai.thang);
}

/**
 * TỰ THEO LỊCH THẾ GIỚI: bảng công luôn đứng ở tháng hiện tại.
 *
 * - Mở tab: moChamCong đặt thẳng về tháng hiện tại (ở trên).
 * - Đang mở mà sang ngày mới/tháng mới (trang để nguyên qua đêm):
 *   kiểm tra mỗi phút và khi cửa sổ được focus lại, thấy khác là nhảy
 *   về tháng mới và tải lại.
 * - Chỉ kiểm khi đúng tab Chấm công đang hiện, khỏi chạy ngầm khi
 *   người dùng đang ở tab khác của trang Quản trị.
 *
 * Lưu ý cho người gõ tay: đang tích dở thì lịch đổi đúng giữa chừng là
 * hiếm (nó chỉ xảy ra lúc sang tháng mới vào nửa đêm); nếu có, dữ
 * liệu chưa lưu sẽ được hỏi bỏ đi như mọi lần đổi tháng.
 */
function ganSuKienTheoLich(trangThai) {
  const kiemTra = async () => {
    // Không kiểm khi tab Chấm công đang ẩn.
    const khu = document.getElementById('khu-cham-cong');
    if (!khu || khu.hidden) return;
    if (trangThai.dangTai) return;

    const homNay = thangNay();
    if (homNay === trangThai.thang) return;

    trangThai.thang = homNay;
    await moBang(homNay);
  };

  setInterval(kiemTra, KHOANG_KIEM_TRA_LICH_MS);

  // Rời trang khi còn ô chưa lưu: chỉ beforeunload chặn được, vì đổi
  // tab của trang Quản trị không qua hoiBoDi.
  window.addEventListener('beforeunload', (e) => {
    if (!trangThai.bienDoi) return;
    e.preventDefault();
    e.returnValue = '';
    return '';
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) kiemTra();
  });
  window.addEventListener('focus', kiemTra);
}