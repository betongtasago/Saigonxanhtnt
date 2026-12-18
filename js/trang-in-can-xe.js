// =====================================================================
// js/trang-in-can-xe.js
// TRANG IN PHIẾU CÂN XE — chỉ đọc một phiếu cân và đưa ra bản in.
//
// Nhận id phiếu cân trên địa chỉ:  in-can-xe.html?id=<uuid>
// (Trang đơn hàng mở địa chỉ này khi bấm "In phiếu cân" ở khu cấp hàng.)
//
// NGUYÊN TẮC: bản in hiện ĐÚNG những gì đã lưu trong can_xe.
// Không tính lại khối lượng hàng (đã có ở Postgres), không ghép lại tên
// từ danh mục. Phiếu cân đã in hôm qua, in lại hôm nay, phải ra y hệt —
// đó là yêu cầu của chứng từ.
// =====================================================================

import { batBuocDangNhap } from './auth.js';
import { docPhieuCuaDonCan } from './db.js';
import { TEN_CONG_TY } from './config.js';
import { ngayVN, baoLoi } from './ui.js';

// ---------------------------------------------------------------------
// Điền chữ vào một ô theo id. Ô không có trên trang thì bỏ qua,
// để sửa mẫu in về sau không làm vỡ JavaScript.
// ---------------------------------------------------------------------
function dat(idO, giaTri) {
  const o = document.getElementById(idO);
  if (!o) return;
  o.textContent = giaTri === null || giaTri === undefined ? '' : String(giaTri);
}

function hienLoi(noiDung) {
  const hop = document.getElementById('thong-bao');
  hop.hidden = false;
  hop.textContent = noiDung;
  document.getElementById('to-in').hidden = true;
  document.getElementById('nut-in').hidden = true;
}

// ---------------------------------------------------------------------
// ĐỌC PHIẾU CÂN TỪ URL
// ---------------------------------------------------------------------
async function khoiDong() {
  const phien = await batBuocDangNhap();
  if (!phien) return;

  const id = new URLSearchParams(window.location.search).get('id');

  if (!id) {
    hienLoi('Thiếu id phiếu cân. Mở phiếu từ trang Đơn hàng, khu cấp hàng.');
    return;
  }

  // Đọc toàn bộ phiếu cân của đơn (nếu có nhiều lần cân cho cùng một đơn)
  // rồi tìm đúng phiếu theo id.
  const kq = await docPhieuCuaDonCan(id);
  if (!kq.ok) {
    hienLoi('Không đọc được phiếu cân: ' + kq.loi);
    return;
  }

  const ds = kq.data || [];
  const can = ds.find((c) => c.id === id);
  if (!can) {
    hienLoi('Không tìm thấy phiếu cân này. Có thể đã bị xóa, hoặc bạn không có quyền xem.');
    return;
  }

  vePhieu(can);

  document.getElementById('nut-in').addEventListener('click', moHopThoaiIn);

  // Mở kèm ?in=1 thì bật luôn hộp thoại in — tiện khi in liền nhiều phiếu.
  if (new URLSearchParams(window.location.search).get('in') === '1') {
    await moHopThoaiIn();
  }
}

// =====================================================================
// MỞ HỘP THOẠI IN
// =====================================================================
async function moHopThoaiIn() {
  // Chờ trình duyệt vẽ xong một khung hình trước khi in.
  await new Promise((xong) => requestAnimationFrame(() => requestAnimationFrame(xong)));
  window.print();
}

// =====================================================================
// VẼ PHIẾU CÂN
// =====================================================================
function vePhieu(can) {
  document.title = 'Phiếu cân ' + (can.so_can || '') + ' · TSGTNT';

  // ---------- Đầu trang ----------
  dat('ten-cong-ty', TEN_CONG_TY);

  // ---------- Số phiếu và thông tin ----------
  dat('so-phieu', can.so_can || '—');
  dat('khach-hang', can.khach_hang_ten || '');
  dat('ten-hang', can.mac_be_tong_ten || '');
  dat('so-xe', can.so_xe || '');
  dat('ten-kho', can.ten_kho || '');

  // ---------- Khối lượng ----------
  dat('khoi-luong-tong', can.khoi_luong_tong != null ? can.khoi_luong_tong.toFixed(3) + ' kg' : '');
  dat('khoi-luong-xe', can.khoi_luong_xe != null ? can.khoi_luong_xe.toFixed(3) + ' kg' : '');
  dat('khoi-luong-hang', can.khoi_luong_hang != null ? can.khoi_luong_hang.toFixed(3) + ' kg' : '');

  // ---------- Mốc thời gian ----------
  dat('ngay-can-vao', can.ngay_can_vao ? ngayVN(can.ngay_can_vao) + ' ' + gioVN(can.ngay_can_vao) : '');
  dat('ngay-can-ra', can.ngay_can_ra ? ngayVN(can.ngay_can_ra) + ' ' + gioVN(can.ngay_can_ra) : '');

  const loaiCan = { xuat: 'Xuất', nhap: 'Nhập' }[can.loai_can] || can.loai_can || '';
  dat('loai-can', loaiCan);

  // ---------- Ghi chú ----------
  dat('ghi-chu', can.ghi_chu || '');

  document.getElementById('to-in').hidden = false;
}

// ---------------------------------------------------------------------
// Giờ định dạng '14:21' từ ISO
// ---------------------------------------------------------------------
function gioVN(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hai = (n) => String(n).padStart(2, '0');
  return `${hai(d.getHours())}:${hai(d.getMinutes())}`;
}

// =====================================================================
// CHẠY
// =====================================================================
khoiDong();