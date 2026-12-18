// =====================================================================
// js/cham-cong.js
// Tab CHẤM CÔNG (quan-tri.html, tab data-tab="cham-cong").
//
// File này giờ CHỈ còn phần điều khiển tháng (ô chọn tháng, nút tháng
// trước/sau). Toàn bộ bảng và việc tích chọn nằm ở js/cham-cong-bang.js.
//
// VÌ SAO TÁCH:
//   Bản trước ở đây có ba chế độ — lưới từng ngày của một người, bảng
//   cả năm, và bảng ngang — cùng với danh sách tài xế ở trên để chọn
//   người. Bỏ danh sách chọn đi thì lưới và bảng cả năm mất chỗ hiện,
//   nên để nguyên lại là giữ_code_chết. Bảng ngang là mẫu công ty dùng,
//   cũng là nơi tích chọn, nên nó thành màn hình duy nhất.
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
//   trạng thái, khỏi bấm 6 lần khi muốn đặt "KP" ngay.
//   Kéo qua nhiều ô trong cùng một hàng tích được liên tục, như tô
//   trong Excel.
//
//   Cột TC và dòng tổng cuối cập nhật ngay khi bấm, không chờ lưu.
//   Bấm "Lưu tháng" một lần là ghi toàn bộ tháng xuống database.
//
// DỮ LIỆU
//   Mỗi tài xế mỗi tháng MỘT dòng trong cham_cong_tai_xe; cột days là
//   mảng trạng thái theo thứ tự ngày (vị trí 0 = ngày 1). Xem
//   sql/23-cham-cong-theo-thang.sql và sql/24-cham-cong-theo-ngay.sql.
//
//   Không có gì phải bấm "tạo tháng mới": tháng nào chưa có dòng là
//   tháng chưa chấm, tích rồi Lưu là xong.
// =====================================================================

import { thangNay, doiThang } from './db.js';
import { moBang, trangThaiBang } from './cham-cong-bang.js';

/** Đã gắn sự kiện điều khiển tháng chưa (chỉ gắn một lần). */
let daGan = false;

// =====================================================================
// MỞ TAB
// =====================================================================
export async function moChamCong() {
  const trangThai = trangThaiBang();

  if (!daGan) {
    daGan = true;
    ganSuKienThang(trangThai);
  }

  const oThang = document.getElementById('cham-cong-thang');
  if (oThang && !oThang.value) oThang.value = trangThai.thang || thangNay();
  if (!trangThai.thang) trangThai.thang = thangNay();

  await moBang(trangThai.thang);
}

/** Gắn sự kiện cho ô chọn tháng và hai nút nhảy tháng. */
function ganSuKienThang(trangThai) {
  const oThang = document.getElementById('cham-cong-thang');
  if (oThang) {
    oThang.value = trangThai.thang;
    // Đổi tháng do cham-cong-bang.js xử lý (nó biết còn ô chưa lưu).
    oThang.addEventListener('change', async () => {
      const v = String(oThang.value || '').trim();
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) {
        oThang.value = trangThai.thang;
      }
    });
  }
}

// doiThang giữ lại để các chỗ khác trong tương lai dùng chung cách
// nhảy tháng; bản hiện tại dùng diChuyen bên cham-cong-bang.js.
export { doiThang };
