// =====================================================================
// js/trang-in-can-xe.js
// TRANG IN PHIẾU CÂN XE — chỉ đọc và in, không nhập tay.
//
// Nhận id PHIẾU giao trên địa chỉ:  in-can-xe.html?phieu=<uuid>
// (Trang đơn hàng mở địa chỉ này khi bấm "In phiếu cân".)
//
// CÁCH CÓ SỐ LIỆU, theo đúng thứ tự ưu tiên:
//   1. Đã có phiếu cân trong database cho chuyến này (sql/26 tự sinh
//      khi lập phiếu)  ->  in đúng số đã lưu.
//   2. Chưa có (chưa chạy sql/26, hoặc phiếu lập trước khi chạy)
//      ->  tự tính để in, không bắt lưu database:
//            Khoi Luong Hang = luong xuat (m3) x mat do cua mac (kg/m3)
//            Khoi Luong Xe   = bi_xe_kg cua xe (Quan tri -> Xe)
//            Khoi Luong Tong = Hang + Xe
//      Mat do mac be tong o day PHAI giong function
//      tinh_khoi_luong_hang trong sql/26-tu-dong-phiieu-can.sql.
//
// Số phiếu cân chưa có -> ô để dấu chấm, điền tay từ máy cân,
// giống mẫu giấy.
// =====================================================================

import { batBuocDangNhap } from './auth.js';
import { docPhieu, docTatCaDanhMuc, docPhieuCuaDonCan } from './db.js';
import { TEN_CONG_TY } from './config.js';
import { ngayVN } from './ui.js';

// ---------------------------------------------------------------------
// Mật độ bê tông (kg/m3) — giống hệt tinh_khoi_luong_hang trong sql/26
// ---------------------------------------------------------------------
const MAT_DO_MAC = {
  M100: 2300,
  M150: 2350,
  M200: 2400,
  M250: 2400,
  M300: 2450,
  M350: 2475,
  M400: 2500,
  M500: 2550,
};

function matDoCuaMac(mac) {
  const khoa = String(mac || 'M250').trim().toUpperCase();
  return MAT_DO_MAC[khoa] || 2400;
}

function lamTron3(n) {
  return Math.round(n * 1000) / 1000;
}

// ---------------------------------------------------------------------
// Điền chữ vào một ô theo id. Ô không có trên trang thì bỏ qua.
// ---------------------------------------------------------------------
function dat(idO, giaTri) {
  const o = document.getElementById(idO);
  if (!o) return;
  o.textContent = giaTri === null || giaTri === undefined ? '' : String(giaTri);
}

function kg(x) {
  return x !== null && x !== undefined && Number.isFinite(Number(x))
    ? Number(x).toFixed(3) + ' kg'
    : '';
}

function hienLoi(noiDung) {
  const hop = document.getElementById('thong-bao');
  hop.hidden = false;
  hop.textContent = noiDung;
  document.getElementById('to-in').hidden = true;
  document.getElementById('nut-in').hidden = true;
}

// ---------------------------------------------------------------------
// ĐỌC PHIẾU THEO URL
// ---------------------------------------------------------------------
async function khoiDong() {
  const phien = await batBuocDangNhap();
  if (!phien) return;

  const thamSo = new URLSearchParams(window.location.search);
  const idPhieu = thamSo.get('phieu');

  if (!idPhieu) {
    hienLoi('Thiếu mã phiếu. Mở phiếu từ trang Đơn hàng, khu cấp hàng.');
    return;
  }

  // 1. Phiếu giao (nguồn số liệu chính)
  const kqPhieu = await docPhieu(idPhieu);
  if (!kqPhieu.ok || !kqPhieu.data) {
    hienLoi('Không đọc được phiếu giao: ' + (kqPhieu.loi || 'không thấy phiếu này.'));
    return;
  }
  const phieu = kqPhieu.data;

  // 2. Phiếu cân đã lưu cho chuyến này (nếu có)
  let canDaLu = null;
  if (phieu.don_hang_id) {
    const kqCan = await docPhieuCuaDonCan(phieu.don_hang_id);
    if (kqCan.ok) {
      canDaLu = (kqCan.data || []).find((c) => c.phieu_id === idPhieu) || null;
    }
  }

  // 3. Bì xe: theo xe của phiếu, không thấy thì đối chiếu biển số
  let biXe = null;
  if (phieu.xe_id || phieu.so_xe) {
    const kqXe = await docTatCaDanhMuc({ gomNgungDung: true });
    const dsXe =
      kqXe.ok && kqXe.data && Array.isArray(kqXe.data.xe) ? kqXe.data.xe : [];
    let xe = phieu.xe_id ? dsXe.find((x) => x.id === phieu.xe_id) : null;
    if (!xe && phieu.so_xe) {
      const maPhieu = String(phieu.so_xe).trim().toLowerCase();
      xe = dsXe.find(
        (x) =>
          String(x.bien_so || '').trim().toLowerCase() === maPhieu ||
          (x.ma && String(x.ma).trim().toLowerCase() === maPhieu)
      );
    }
    if (xe && xe.bi_xe_kg !== null && xe.bi_xe_kg !== undefined) biXe = Number(xe.bi_xe_kg);
  }

  // 4. Ghép số liệu để in
  const coCanLu = !!canDaLu;
  const laySo = (giaTri) =>
    giaTri !== null && giaTri !== undefined ? Number(giaTri) : null;

  const kgHang = canDaLu
    ? laySo(canDaLu.khoi_luong_hang)
    : lamTron3(Number(phieu.luong_xuat || 0) * matDoCuaMac(phieu.mac_be_tong));

  const kgXe = canDaLu ? laySo(canDaLu.khoi_luong_xe) : biXe;

  const kgTong = canDaLu
    ? laySo(canDaLu.khoi_luong_tong)
    : kgHang !== null && kgXe !== null
      ? lamTron3(kgHang + kgXe)
      : null;

  // Đã có phiếu cân lưu nhưng thiếu Tổng/Xe thì bù: Tổng = Hàng + Xe
  const boSung = {
    hang: kgHang,
    xe: kgXe !== null ? kgXe : kgHang !== null ? null : null,
    tong: kgTong,
  };
  if (coCanLu) {
    if (boSung.tong === null && boSung.hang !== null && boSung.xe !== null) {
      boSung.tong = lamTron3(boSung.hang + boSung.xe);
    }
    if (boSung.xe === null && biXe !== null) boSung.xe = biXe;
  }

  vePhieuCan(phieu, canDaLu, boSung);

  document.getElementById('nut-in').addEventListener('click', moHopThoaiIn);

  // Mở kèm ?in=1 thì bật luôn hộp thoại in.
  if (thamSo.get('in') === '1') {
    await moHopThoaiIn();
  }
}

// =====================================================================
// MỞ HỘP THOẠI IN
// =====================================================================
async function moHopThoaiIn() {
  await new Promise((xong) => requestAnimationFrame(() => requestAnimationFrame(xong)));
  window.print();
}

// =====================================================================
// VẼ PHIẾU CÂN
// =====================================================================
function vePhieuCan(phieu, canDaLu, khoiLuong) {
  document.title = 'Phiếu cân chuyến ' + (phieu.so_phieu || '') + ' · TSGTNT';

  dat('ten-cong-ty', TEN_CONG_TY);

  // Số phiếu cân: đã có trong database thì hiện, chưa có để chấm
  // điền tay từ máy cân, giống mẫu giấy.
  dat('so-phieu', canDaLu && canDaLu.so_can ? canDaLu.so_can : '......');

  // Thông tin chuyến
  dat('khach-hang', phieu.khach_hang_ten || '');
  dat('ten-hang', phieu.mac_be_tong_ten || '');
  dat('so-xe', phieu.so_xe || '');
  dat('ten-kho', (canDaLu && canDaLu.ten_kho) || '');

  // Khối lượng (kg)
  dat('khoi-luong-tong', kg(khoiLuong.tong));
  dat('khoi-luong-xe', kg(khoiLuong.xe));
  dat('khoi-luong-hang', kg(khoiLuong.hang));

  // Mốc thời gian: dùng ngày của chuyến
  dat('ngay-can-vao', phieu.ngay_giao ? ngayVN(phieu.ngay_giao) : '');
  dat('ngay-can-ra', phieu.ngay_giao ? ngayVN(phieu.ngay_giao) : '');
  dat('loai-can', 'Xuất');

  dat('ghi-chu', (canDaLu && canDaLu.ghi_chu) || '');

  document.getElementById('to-in').hidden = false;
}

// =====================================================================
// CHẠY
// =====================================================================
khoiDong();
