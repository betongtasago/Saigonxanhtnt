// =====================================================================
// js/trang-cap-hang.js
// TRANG CẤP HÀNG — nơi DUY NHẤT tạo ra dữ liệu phiếu.
//
// Trang báo cáo và bản in chỉ đọc lại dữ liệu ở đây. Sửa một phiếu ở
// trang này là mọi nơi khác đổi theo, vì tất cả cùng đọc một nguồn.
//
// LUỒNG LƯU MỘT PHIẾU (đọc kỹ, đây là phần dễ sai nhất):
//
//   1. Kiểm tra dữ liệu trên form.
//   2. Sinh id (UUID) NGAY TRÊN TRÌNH DUYỆT, trước khi gửi.
//      Nhờ vậy gửi lại nhiều lần vẫn chỉ ra một phiếu.
//   3. Cấp số phiếu từ bộ đếm cục bộ (A0012), lưu bộ đếm xuống
//      localStorage ngay — sập máy cũng không cấp lại số cũ.
//   4. Đưa phiếu vào hàng đợi trong localStorage TRƯỚC khi thử gửi.
//      Mất mạng thì phiếu vẫn còn, không mất.
//   5. Thử gửi. Được thì xóa khỏi hàng đợi. Không được thì để đó,
//      tự đẩy lại khi có mạng.
// =====================================================================

import { batBuocDangNhap, coQuyen, layPhien } from './auth.js';
import { dungThanhTren } from './thanh-tren.js';
import { MA_MAY_MAC_DINH } from './config.js';
import { sinhMaMac, maMacHienThi } from './ma-mac.js';
import {
  el, xoaCon, baoLoi, baoThanhCong, baoCanhBao, xacNhan,
  hienLoiTruong, xoaLoiTruong, dangLuu, dongTrong, dongDangTai,
  docSo, soVN, ngayVN, homNayISO, thamSoUrl, moTrangIn, moTrangInUrl, nutIcon,
  themLichSu,
} from './ui.js';
import { chupAnhPhieu } from './chup-phieu.js';
import {
  docTatCaDanhMuc, docDanhSachPhieu, docPhieu, docCongDonHienTai,
  docDonHangDangMo, soThuTuTiepTheoTuServer, xoaPhieu,
} from './db.js';
import {
  capSoPhieu, maMayHienTai, dongBoBoDem, taoSoPhieu,
  themVaoHangDoi, xoaKhoiHangDoi, dayHangDoi, soPhieuChoGui,
  docHangDoiDeHien, boPhieuKet, theoDoiMang, dangCoMang,
  TRANG_THAI_DONG_BO, NHAN_DONG_BO,
} from './offline.js';
import { docChuKyDaLuu } from './chu-ky.js';

// ---------------------------------------------------------------------
// Trạng thái trang
// ---------------------------------------------------------------------
const trangThai = {
  danhMuc: { khach_hang: [], cong_trinh: [], tai_di_xe: [], xe: [], mac_be_tong: [] },
  donHang: [],        // đơn hàng còn hiệu lực, để chọn khi lập phiếu
  dangLuuPhieu: false,
  soPhieuSapLap: '',  // số phiếu đã cấp nhưng chưa lưu
  idSapLap: '',       // id đã sinh nhưng chưa lưu
  goTheoDoiMang: null,
};

// ---------------------------------------------------------------------
// Tham chiếu các ô trên form, gom một chỗ cho dễ đọc
// ---------------------------------------------------------------------
const o = {};

function gomO() {
  const id = [
    'don-hang',
    'cong-trinh', 'khach-hang', 'dia-diem', 'hang-muc', 'ngay-giao',
    'mac-be-tong', 'ma-mac', 'do-sut', 'cap-ben', 'phu-gia', 'don-vi', 'luong-xuat', 'cong-don', 'ghi-chu',
    'so-km',
    'tai-xe', 'so-xe', 'niem-chi',
    'gio-khoi-hanh',
  ];
  for (const ten of id) {
    o[ten.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = document.getElementById(ten);
  }
}

// =====================================================================
// KHỞI ĐỘNG
// =====================================================================
async function khoiDong() {
  const phien = await batBuocDangNhap();
  if (!phien) return;

  dungThanhTren();
  gomO();

  // Vai trò không được cấp hàng: hiện thông báo, không hiện form
  if (!coQuyen('taoPhieu')) {
    document.getElementById('khong-duoc-cap-hang').hidden = false;
    document.getElementById('form-phieu').hidden = true;
    await veBangGanDay();
    return;
  }

  document.getElementById('form-phieu').hidden = false;

  // Hiện chữ ký đã cài ở trang Quản trị (hoặc nhắc cài nếu chưa có)
  capNhatKhungChuKy();

  // Đặt ngày giao mặc định là hôm nay
  o.ngayGiao.value = homNayISO();

  // Nạp danh mục và danh sách đơn hàng
  await napDanhMuc();
  await napDonHang();

  // Cấp số phiếu cho phiếu sắp lập
  await capSoMoi();

  // Gắn sự kiện
  ganSuKien();

  // Theo dõi mạng + đẩy hàng đợi tồn đọng
  trangThai.goTheoDoiMang = theoDoiMang({ khiDoiTrangThai: capNhatBangMang });
  await dayTonDong();

  // Danh sách phiếu gần đây và phiếu chờ gửi
  await veBangGanDay();
  veBangChoGui();

  // Bản Pro: phiếu chờ gửi được đẩy tự động (kể cả từ tab khác) —
  // cập nhật lại bảng để không hiện phiếu đã gửi xong.
  window.addEventListener('tsgtnt:da-gui-hang-doi', () => {
    veBangChoGui();
    capNhatBangMang();
    veBangGanDay();
  });

  // Thông báo nếu bị chặn quyền ở trang khác
  if (thamSoUrl('loi') === 'khong-du-quyen') {
    baoCanhBao('Bạn không có quyền vào trang vừa rồi.');
  }
}

// =====================================================================
// NẠP DANH MỤC VÀ ĐỔ VÀO CÁC Ô CHỌN
// =====================================================================
async function napDanhMuc() {
  const kq = await docTatCaDanhMuc();
  if (!kq.ok) {
    baoLoi('Không tải được danh mục: ' + kq.loi);
  }
  trangThai.danhMuc = kq.data;

  doChonCongTrinh();
  doChon('khach-hang', trangThai.danhMuc.khach_hang, 'ten', '— Chọn khách hàng —');
  doChon('tai-xe', trangThai.danhMuc.tai_di_xe, 'ho_ten', '— Chọn tài xế —');
  doChon('so-xe', trangThai.danhMuc.xe, 'bien_so', '— Chọn xe —');

  // Mác bê tông: hiện "Mã — Tên" để chọn nhanh và đúng
  const chonMac = o.macBeTong;
  xoaCon(chonMac);
  chonMac.appendChild(el('option', { value: '' }, '— Chọn mác —'));
  for (const m of trangThai.danhMuc.mac_be_tong) {
    const nhan = (m.ma_mac ? m.ma_mac + ' — ' : '') + m.ten_mac;
    chonMac.appendChild(el('option', { value: m.id }, nhan));
  }

  // Cảnh báo nếu danh mục trống: không thể lập phiếu
  const thieu = [];
  if (!trangThai.danhMuc.cong_trinh.length) thieu.push('công trình');
  if (!trangThai.danhMuc.mac_be_tong.length) thieu.push('mác bê tông');
  if (!trangThai.danhMuc.tai_di_xe.length) thieu.push('tài xế');
  if (!trangThai.danhMuc.xe.length) thieu.push('xe');

  if (thieu.length) {
    baoCanhBao(
      'Danh mục còn thiếu: ' + thieu.join(', ') + '.'
    );
  }
}

function doChon(idO, danhSach, cotTen, chuDau) {
  const chon = document.getElementById(idO);
  if (!chon) return;
  xoaCon(chon);
  chon.appendChild(el('option', { value: '' }, chuDau));
  for (const muc of danhSach) {
    chon.appendChild(el('option', { value: muc.id }, muc[cotTen] || '(chưa đặt tên)'));
  }
}

/**
 * Nạp danh sách CÔNG TRÌNH vào ô chọn, nhãn hiện kèm ĐỊA CHỈ.
 *
 * why cần hiện địa chỉ: một công ty có nhiều địa chỉ đổ bê tông, mỗi địa
 * chỉ một dòng công trình và một số km riêng. Nếu nhãn chỉ có tên thì
 * hai dòng trông y hệt nhau và người cấp chọn nhầm -> km theo sai địa
 * chỉ. Hiện "tên — địa chỉ" là phân biệt được ngay.
 */
function doChonCongTrinh() {
  const chon = o.congTrinh;
  if (!chon) return;
  xoaCon(chon);
  chon.appendChild(el('option', { value: '' }, '— Chọn công trình —'));
  const ds = [...(trangThai.danhMuc.cong_trinh || [])].sort((a, b) => {
    const ka = (a.ten || '') + '|' + (a.dia_diem || '');
    const kb = (b.ten || '') + '|' + (b.dia_diem || '');
    return ka.localeCompare(kb, 'vi');
  });
  for (const ct of ds) {
    const ten = ct.ten || '(chưa đặt tên)';
    const diaChi = String(ct.dia_diem || '').trim();
    const km = ct.so_km !== null && ct.so_km !== undefined && ct.so_km !== '' ? ' — ' + soVN(ct.so_km) + ' km' : '';
    const nhan = diaChi ? ten + ' — ' + diaChi + km : ten + km;
    const op = el('option', { value: ct.id }, nhan);
    if (diaChi) op.title = ten + ' — ' + diaChi;
    chon.appendChild(op);
  }
}

/**
 * Đọc ô "Số km chuyến" ở trang Cấp hàng.
 * Trống -> null; nhận "12,5" kiểu Việt Nam; gõ sai -> null để khỏi chặn
 * cả phiếu chỉ vì một ô km gõ nhầm.
 */
function docSoKmChuyen() {
  if (!o.soKm) return null;
  const v = o.soKm.value.trim();
  if (!v) return null;
  const n = docSo(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Điền số km theo ĐÚNG công trình (địa chỉ) đang chọn.
 *
 * why: km áp theo địa chỉ công trình, không theo công ty. Chọn địa chỉ
 * nào thì lấy km của địa chỉ đó; địa chỉ chưa khai km thì để trống cho
 * người cấp nhập, không lấy km của địa chỉ khác.
 */
function dienKmTheoCongTrinh() {
  if (!o.soKm) return;
  const ct = trangThai.danhMuc.cong_trinh.find((x) => x.id === o.congTrinh.value);
  const co = ct && ct.so_km !== null && ct.so_km !== undefined && ct.so_km !== '';
  o.soKm.value = co ? soVN(ct.so_km) : '';
}

// =====================================================================
// ĐƠN HÀNG — chọn đơn để tự điền form
// =====================================================================

/**
 * Nạp các đơn hàng còn hiệu lực vào ô chọn.
 * Đọc không được (chưa chạy sql/10-phieu-don-hang.sql, hoặc thiếu quyền)
 * thì ẩn ô chọn đi: vẫn lập phiếu bình thường, chỉ là không nối với đơn.
 */
async function napDonHang() {
  const kq = await docDonHangDangMo();
  const khu = document.getElementById('khu-don-hang');

  if (!kq.ok) {
    console.error('Không đọc được đơn hàng:', kq.loi);
    trangThai.donHang = [];
    if (khu) khu.hidden = true;
    return;
  }

  trangThai.donHang = kq.data || [];
  if (khu) khu.hidden = false;

  const chon = o.donHang;
  xoaCon(chon);
  chon.appendChild(el('option', { value: '' }, '— Không chọn đơn —'));

  // Nhóm theo loại để nhìn là biết đơn chính hay đơn phát sinh.
  for (const g of [
    { loai: 'chinh', nhan: 'Đơn hàng chính' },
    { loai: 'phat_sinh', nhan: 'Đơn hàng phát sinh' },
  ]) {
    const ds = trangThai.donHang.filter((d) => d.loai === g.loai);
    if (!ds.length) continue;

    const nhom = el('optgroup', { label: g.nhan });
    for (const d of ds) {
      const phan = [d.so_don || '(không số)'];
      if (d.khach_hang_ten) phan.push(d.khach_hang_ten);
      if (d.ma_mac) phan.push(d.ma_mac);
      nhom.appendChild(el('option', { value: d.id }, phan.join(' · ')));
    }
    chon.appendChild(nhom);
  }
}

/**
 * Điền form theo một đơn hàng.
 * Chép đúng bản chụp trên đơn (kể cả mã mác, độ sụt), không tra lại
 * danh mục — danh mục có thể đã đổi từ lúc lập đơn.
 */
function dienTuDonHang(don) {
  if (!don) return;

  if (don.cong_trinh_id) o.congTrinh.value = don.cong_trinh_id;
  if (don.khach_hang_id) o.khachHang.value = don.khach_hang_id;
  o.diaDiem.value = don.dia_diem || '';
  o.hangMuc.value = don.hang_muc || '';
  o.maMac.value = don.ma_mac || '';
  o.doSut.value = don.do_sut || '';
  o.capBen.value = don.cap_ben || '';
  o.phuGia.value = don.phu_gia || '';
  o.donVi.value = don.don_vi || 'm3';
  // Số km theo ĐỊA CHỈ của đơn này, không theo công ty. Đơn chưa có km
  // thì ô trống, người cấp nhập cho chuyến này.
  dienKmTheoCongTrinh();

  // Ô chọn mác chỉ nhận mác đang dùng. Mác của đơn đã ngừng dùng thì
  // phải chọn mác khác, không im lặng bỏ qua.
  const conDung = trangThai.danhMuc.mac_be_tong.some((m) => m.id === don.mac_be_tong_id);
  if (don.mac_be_tong_id && conDung) {
    o.macBeTong.value = don.mac_be_tong_id;
  } else if (don.mac_be_tong_id) {
    o.macBeTong.value = '';
    hienLoiTruong('loi-mac-be-tong', 'Mác của đơn đã ngừng dùng. Chọn mác khác trước khi lưu.');
  }

  xoaLoiTruong('loi-cong-trinh', 'loi-khach-hang');
  capNhatCongDon();
}

// =====================================================================
// SỐ PHIẾU
// =====================================================================

/**
 * Cấp số phiếu cho phiếu sắp lập.
 * Lần đầu trên máy: hỏi server xem bộ đếm đang tới đâu, để không cấp
 * trùng số mà máy khác đã dùng.
 */
async function capSoMoi() {
  const thietBi = maMayHienTai(MA_MAY_MAC_DINH);

  // Đồng bộ bộ đếm với server một lần khi trang vừa mở.
  // Không chặn nếu lỗi: vẫn cấp số cục bộ được, chỉ có thể trùng số
  // (khi đó lúc gửi sẽ tự nhảy số).
  if (dangCoMang()) {
    const kq = await soThuTuTiepTheoTuServer(thietBi);
    if (kq.ok) dongBoBoDem(thietBi, kq.data);
  }

  const moi = capSoPhieu(MA_MAY_MAC_DINH);
  trangThai.soPhieuSapLap = moi.soPhieu;
  trangThai.idSapLap = taoId();

  const hien = document.getElementById('so-phieu-sap-lap');
  if (hien) hien.textContent = moi.soPhieu;
}

/** UUID v4 sinh trên trình duyệt. Có fallback cho trình duyệt cũ. */
function taoId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();

  // Fallback: UUID v4 dựng từ crypto.getRandomValues
  const b = new Uint8Array(16);
  (globalThis.crypto || {}).getRandomValues?.(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// =====================================================================
// SỰ KIỆN
// =====================================================================
function ganSuKien() {
  // Chọn công trình -> tự điền khách hàng + địa điểm
  o.congTrinh.addEventListener('change', () => {
    const ct = trangThai.danhMuc.cong_trinh.find((x) => x.id === o.congTrinh.value);
    if (!ct) return;

    if (ct.khach_hang_id) {
      o.khachHang.value = ct.khach_hang_id;
      xoaLoiTruong('loi-khach-hang');
    }
    // Địa điểm điền theo công trình đang chọn, kể cả khi ô đã có chữ:
    // mỗi địa chỉ là một dòng công trình, chọn địa chỉ nào thì theo địa
    // chỉ đó — số km không được dính của địa chỉ trước.
    if (ct.dia_diem) o.diaDiem.value = ct.dia_diem;
    // Số km theo đúng ĐỊA CHỈ công trình này.
    dienKmTheoCongTrinh();
    xoaLoiTruong('loi-cong-trinh');
    capNhatCongDon();
  });

  // Gõ đổi địa chỉ: cũng đổi theo địa chỉ đó nếu có trong danh mục.
  // why: km áp theo địa chỉ công trình, không theo công ty; một công ty
  // nhiều địa chỉ thì mỗi địa chỉ một km khác nhau.
  o.diaDiem.addEventListener('change', () => {
    const ct = trangThai.danhMuc.cong_trinh.find(
      (x) => x.id === o.congTrinh.value || String(x.dia_diem || '').trim() === o.diaDiem.value.trim()
    );
    if (!ct) return;
    const co = ct.so_km !== null && ct.so_km !== undefined && ct.so_km !== '';
    if (o.soKm) o.soKm.value = co ? soVN(ct.so_km) : '';
  });

  // Chọn đơn hàng -> tự điền khách hàng, công trình, địa điểm, hạng mục, mác
  o.donHang.addEventListener('change', () => {
    const don = trangThai.donHang.find((x) => x.id === o.donHang.value) || null;
    dienTuDonHang(don);
  });

  // Chọn mác -> tự điền mã mác, đơn vị.
  // Độ sụt KHÔNG tự điền theo mác — người dùng tự nhập cho từng chuyến.
  // Mã mác hiển thị = mác + độ sụt + cấp bền + phụ gia (vd M200S10R28B6).
  const capNhatMaMacPhieu = () => {
    const m = trangThai.danhMuc.mac_be_tong.find((x) => x.id === o.macBeTong.value);
    if (!m) {
      o.maMac.value = '';
      return;
    }
    o.maMac.value = sinhMaMac({
      mac: m.ma_mac || '',
      doSut: o.doSut.value,
      capBen: o.capBen.value,
      phuGia: o.phuGia.value,
    }) || (m.ma_mac || '');
  };
  o.macBeTong.addEventListener('change', () => {
    const m = trangThai.danhMuc.mac_be_tong.find((x) => x.id === o.macBeTong.value);
    if (!m) {
      o.maMac.value = '';
      return;
    }
    // Mã mác hiển thị ĐÚNG giá trị trong danh mục, không suy luận gì
    o.doSut.value = '';
    o.donVi.value = m.don_vi || 'm3';
    capNhatMaMacPhieu();
    xoaLoiTruong('loi-mac-be-tong');
    capNhatCongDon();
  });
  for (const el2 of [o.doSut, o.capBen, o.phuGia]) {
    if (el2) el2.addEventListener('input', capNhatMaMacPhieu);
  }

  // Chọn xe -> tự điền tài xế mặc định
  o.soXe.addEventListener('change', () => {
    const x = trangThai.danhMuc.xe.find((v) => v.id === o.soXe.value);
    if (x?.tai_xe_id) {
      o.taiXe.value = x.tai_xe_id;
      xoaLoiTruong('loi-tai-xe');
    }
    xoaLoiTruong('loi-so-xe');
  });

  // Lượng xuất thay đổi -> tính lại cộng dồn xem trước
  o.luongXuat.addEventListener('input', capNhatCongDon);

  // Giờ đến / xả bơm / chấm dứt đã bỏ khỏi form: không còn kiểm tra giờ.

  document.getElementById('nut-lam-moi').addEventListener('click', lamMoiForm);
  document.getElementById('nut-tai-lai').addEventListener('click', veBangGanDay);
  document.getElementById('nut-day-het').addEventListener('click', dayHetHangDoi);
  document.getElementById('nut-day-lai').addEventListener('click', dayHetHangDoi);

  document.getElementById('form-phieu').addEventListener('submit', khiGuiForm);
}

// =====================================================================
// KIỂM TRA DỮ LIỆU
// =====================================================================

/** (Đã bỏ kiểm tra giờ đến / xả bơm / chấm dứt: các mốc này không nhập
 *  ở form cấp hàng nữa, phiếu in chỉ giữ theo mẫu.) */

/**
 * Kiểm tra toàn bộ form.
 * Trả về { hopLe, duLieu } — duLieu đã sẵn sàng để gửi lên database.
 */
function kiemTraForm() {
  const loi = [];
  xoaLoiTruong(
    'loi-cong-trinh', 'loi-khach-hang', 'loi-ngay-giao',
    'loi-mac-be-tong', 'loi-luong-xuat', 'loi-tai-xe', 'loi-so-xe'
  );

  // --- Công trình ---
  if (!o.congTrinh.value) {
    hienLoiTruong('loi-cong-trinh', 'Chọn công trình.');
    loi.push('công trình');
  }

  // --- Khách hàng ---
  if (!o.khachHang.value) {
    hienLoiTruong('loi-khach-hang', 'Chọn khách hàng.');
    loi.push('khách hàng');
  }

  // --- Ngày giao ---
  if (!o.ngayGiao.value) {
    hienLoiTruong('loi-ngay-giao', 'Chọn ngày giao bê tông.');
    loi.push('ngày giao');
  }

  // --- Mác bê tông ---
  if (!o.macBeTong.value) {
    hienLoiTruong('loi-mac-be-tong', 'Chọn mác bê tông.');
    loi.push('mác bê tông');
  }

  // --- Lượng xuất: bắt buộc, phải là số > 0 ---
  const luong = docSo(o.luongXuat.value);
  if (!o.luongXuat.value.trim()) {
    hienLoiTruong('loi-luong-xuat', 'Nhập lượng xuất. Ô này bắt buộc.');
    loi.push('lượng xuất');
  } else if (!Number.isFinite(luong) || luong <= 0) {
    hienLoiTruong('loi-luong-xuat', 'Lượng xuất phải là số lớn hơn 0. Ví dụ: 7,5');
    loi.push('lượng xuất');
  }

  // --- Tài xế ---
  if (!o.taiXe.value) {
    hienLoiTruong('loi-tai-xe', 'Chọn tài xế.');
    loi.push('tài xế');
  }

  // --- Số xe ---
  if (!o.soXe.value) {
    hienLoiTruong('loi-so-xe', 'Chọn số xe.');
    loi.push('số xe');
  }

  // --- Giờ ---
  // (Đã bỏ kiểm tra giờ đến / xả bơm / chấm dứt: không nhập ở form nữa.)

  if (loi.length) {
    baoLoi('Còn thiếu hoặc sai: ' + loi.join(', ') + '. Sửa các ô được đánh dấu đỏ rồi lưu lại.');
    // Đưa người dùng tới ô sai đầu tiên
    const oDau = document.querySelector('.loi-truong:not([hidden])');
    oDau?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return { hopLe: false, duLieu: null };
  }

  // --- Dựng dữ liệu gửi lên ---
  const ct = trangThai.danhMuc.cong_trinh.find((x) => x.id === o.congTrinh.value);
  const kh = trangThai.danhMuc.khach_hang.find((x) => x.id === o.khachHang.value);
  const mac = trangThai.danhMuc.mac_be_tong.find((x) => x.id === o.macBeTong.value);
  const tx = trangThai.danhMuc.tai_di_xe.find((x) => x.id === o.taiXe.value);
  const xe = trangThai.danhMuc.xe.find((x) => x.id === o.soXe.value);

  const chuKy = docChuKyDaLuu();

  // Loại chuyến LỚN / NHỎ tự tính lúc cấp (không chọn tay):
  //   xe 10 m3: >= 6 m3 -> lớn; xe 8 m3: >= 3 m3 -> lớn; còn lại nhỏ.
  // Xe chưa khai "Dung tích thùng" (Quản trị -> Xe) thì tạm coi là xe bồn
  // 10 m3 để phiếu vẫn được phân loại; khai dung tích cho xe là hết phần
  // tạm này.
  const dungTich = Number(xe?.cong_suat_m3);
  const dungTichDung = Number.isFinite(dungTich) && dungTich > 0 ? dungTich : 10;
  const loaiChuyen =
    luong > 0
      ? luong >= (dungTichDung >= 9.5 ? 6 : dungTichDung >= 7.5 ? 3 : dungTichDung * 0.6)
        ? 'lon'
        : 'nho'
      : null;

  const duLieu = {
    id: trangThai.idSapLap,
    so_phieu: trangThai.soPhieuSapLap,
    ngay_lap: homNayISO(),
    so_trang: '1',

    don_hang_id: o.donHang.value || null,

    khach_hang_id: o.khachHang.value,
    khach_hang_ten: kh?.ten || '',
    cong_trinh_id: o.congTrinh.value,
    cong_trinh_ten: ct?.ten || '',
    dia_diem: o.diaDiem.value.trim(),
    hang_muc: o.hangMuc.value.trim(),
    ngay_giao: o.ngayGiao.value,

    mac_be_tong_id: o.macBeTong.value,
    // Ô mã mác / độ sụt có thể trống khi đơn cũ thiếu bản chụp: lấy từ mác
    // đang chọn trong danh mục để phiếu không lưu ô trống.
    ma_mac: sinhMaMac({
      mac: mac ? mac.ma_mac || '' : '',
      doSut: o.doSut.value,
      capBen: o.capBen.value,
      phuGia: o.phuGia.value,
    }) || o.maMac.value.trim() || mac?.ma_mac || '',
    mac_be_tong_ten: mac?.ten_mac || '',
    don_vi: o.donVi.value.trim() || mac?.don_vi || 'm3',
    do_sut: o.doSut.value.trim() || mac?.do_sut || '',
    cap_ben: o.capBen.value || '',
    phu_gia: o.phuGia.value || '',
    luong_xuat: luong,
    // Số km của chuyến: tự điền theo ĐỊA CHỈ công trình đang chọn, sửa
    // được cho từng chuyến. Ô trống hoặc gõ sai thì gửi null, khỏi chặn
    // cả phiếu (cột so_km cho phép null).
    so_km: docSoKmChuyen(),
    ghi_chu: o.ghiChu.value.trim(),

    tai_xe_id: o.taiXe.value,
    tai_xe_ten: tx?.ho_ten || '',
    xe_id: o.soXe.value,
    so_xe: xe?.bien_so || '',
    niem_chi: o.niemChi.value.trim(),
    gio_khoi_hanh: gioISO(o.gioKhoiHanh.value),

    chu_ky_nguoi_dieu_hanh: chuKy || null,
    chu_ky_luc: chuKy ? new Date().toISOString() : null,

    // Lưu phiếu = đã cấp xong một chuyến, nên lưu là CHỐT ('chot').
    // Lưu phiếu = đã cấp xong một chuyến, nên phiếu mới luôn là 'chot'.
    // ('nhap' là trạng thái của phiếu CŨ từ trước khi đổi quy tắc; các
    // phiếu đó vẫn sửa được vì phiếu đã có trên server đi qua hàm sửa,
    // không qua chỗ này.)
    trang_thai: 'chot',
  };

  return { hopLe: true, duLieu };
}

/**
 * 'HH:MM' -> ISO timestamp đầy đủ, gắn với ngày giao.
 * Database dùng timestamptz nên phải có ngày. Lấy ngày giao làm ngày,
 * vì giờ khởi hành / đến / xả bơm đều thuộc chuyến giao đó.
 */
function gioISO(gio) {
  if (!gio) return null;
  const ngay = o.ngayGiao.value || homNayISO();
  const d = new Date(`${ngay}T${gio}:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

// =====================================================================
// GỬI FORM
// =====================================================================
async function khiGuiForm(suKien) {
  suKien.preventDefault();
  if (trangThai.dangLuuPhieu) return;

  const { hopLe, duLieu } = kiemTraForm();
  if (!hopLe) return;

  trangThai.dangLuuPhieu = true;
  const nut = document.getElementById('nut-luu');
  const khoiPhucNut = dangLuu(nut, 'Đang lưu...');

  try {
    // BƯỚC QUAN TRỌNG: vào hàng đợi TRƯỚC khi gửi.
    // Tắt máy giữa chừng thì phiếu vẫn còn trong hàng đợi.
    const xepHang = themVaoHangDoi(duLieu);
    if (!xepHang.ok) {
      baoLoi(xepHang.loi);
      return;
    }

    // Thử gửi ngay
    const kq = await dayHangDoi({ maMacDinh: MA_MAY_MAC_DINH });

    if (kq.conLai === 0) {
      // Gửi xong hết: đọc lại phiếu từ view để lấy cộng dồn thật
      themLichSu('Đã lưu phiếu ' + duLieu.so_phieu + '.', 'phieu');
      baoThanhCong('Đã lưu phiếu ' + duLieu.so_phieu + '.');
      await hienPhieuVuaLuu(duLieu.id);
      lamMoiForm({ giuDanhMuc: true });
      await veBangGanDay();
    } else if (!dangCoMang()) {
      // Mất mạng: phiếu đã nằm trong hàng đợi, không mất
      baoCanhBao(
        'Mất mạng. Phiếu ' + duLieu.so_phieu + ' đã lưu trên máy và sẽ tự gửi khi có mạng.'
      );
      await hienPhieuVuaLuu(duLieu.id, { tuHangDoi: duLieu });
      lamMoiForm({ giuDanhMuc: true });
    } else {
      // Có mạng nhưng gửi lỗi (quyền, dữ liệu): phiếu vẫn trong hàng đợi
      baoLoi(
        'Chưa gửi được phiếu ' + duLieu.so_phieu + ': ' + (kq.loi || 'lỗi không rõ') +
        ' Phiếu vẫn nằm trong mục "Phiếu chờ gửi" bên dưới, không mất.'
      );
      lamMoiForm({ giuDanhMuc: true });
    }

    veBangChoGui();
    capNhatBangMang();
  } finally {
    trangThai.dangLuuPhieu = false;
    khoiPhucNut();
  }
}

// =====================================================================
// HIỆN PHIẾU VỪA LẬP
// =====================================================================
async function hienPhieuVuaLuu(id, { tuHangDoi = null } = {}) {
  const khu = document.getElementById('khu-vua-luu');
  const noiDung = document.getElementById('noi-dung-vua-luu');
  xoaCon(noiDung);

  let phieu = null;
  let congDon = null;

  if (!tuHangDoi) {
    const kq = await docPhieu(id);
    if (kq.ok && kq.data) {
      phieu = kq.data;
      congDon = kq.data.cong_don;
    }
  }

  // Chưa lên server (offline) hoặc đọc lỗi: hiện từ dữ liệu trong hàng đợi
  if (!phieu && tuHangDoi) {
    phieu = tuHangDoi;
    const cd = await docCongDonHienTai(tuHangDoi.cong_trinh_id, tuHangDoi.mac_be_tong_id);
    congDon = cd.ok ? cd.data : null;
  }

  if (!phieu) {
    khu.hidden = true;
    return;
  }

  const dangCho = soPhieuChoGui() > 0 && !phieu.created_at;

  const hop = el('div', { class: 'the-phieu' });

  // --- Đầu thẻ: số phiếu + trạng thái đồng bộ ---
  const dau = el('div', { class: 'the-phieu__dau' });
  dau.appendChild(el('span', { class: 'the-phieu__so' }, 'Phiếu ' + (phieu.so_phieu || '')));

  const trangThaiDongBo = dangCho ? TRANG_THAI_DONG_BO.CHUA : TRANG_THAI_DONG_BO.DA;
  dau.appendChild(
    el('span', {
      class: 'nhan-trang-thai ' + (dangCho ? 'nhan-trang-thai--nhap' : 'nhan-trang-thai--chot'),
    }, NHAN_DONG_BO[trangThaiDongBo])
  );
  hop.appendChild(dau);

  // --- Thân: các dòng thông tin ---
  const than = el('div', { class: 'the-phieu__than' });
  const luoi = el('div', { class: 'the-phieu__luoi' });

  const dong = [
    ['Khách hàng', phieu.khach_hang_ten],
    ['Công trình', phieu.cong_trinh_ten],
    ['Địa điểm', phieu.dia_diem],
    ['Hạng mục', phieu.hang_muc],
    ['Ngày giao', ngayVN(phieu.ngay_giao)],
    ['Mác bê tông', (phieu.ma_mac ? phieu.ma_mac + ' — ' : '') + (phieu.mac_be_tong_ten || '')],
    ['Độ sụt', phieu.do_sut],
    ['Lượng xuất', soVN(phieu.luong_xuat) + ' ' + (phieu.don_vi || 'm3')],
    ['Cộng dồn', congDon === null || congDon === undefined ? '—' : soVN(congDon) + ' ' + (phieu.don_vi || 'm3')],
    ['Số km', phieu.so_km === null || phieu.so_km === undefined ? '' : soVN(phieu.so_km) + ' km'],
    ['Tài xế', phieu.tai_xe_ten],
    ['Số xe', phieu.so_xe],
    ['Niêm chì', phieu.niem_chi],
  ];

  for (const [nhan, giaTri] of dong) {
    if (!giaTri) continue;
    const d = el('div', { class: 'the-phieu__dong' });
    d.appendChild(el('span', { class: 'the-phieu__nhan' }, nhan));
    d.appendChild(el('span', { class: 'the-phieu__gia-tri' }, giaTri));
    luoi.appendChild(d);
  }
  than.appendChild(luoi);

  // --- Nút in + chụp ảnh ---
  const hangNut = el('div', { class: 'hang-nut mt' });
  const nutIn = nutIcon('ico-in', 'In phiếu này');
  // Mở trang in trong tab mới, kèm in=1 để bật sẵn hộp thoại in.
  nutIn.addEventListener('click', () => moTrangIn(phieu.id));
  hangNut.appendChild(nutIn);

  const nutAnh = nutIcon('ico-may-anh', 'Sao chép ảnh phiếu');
  nutAnh.addEventListener('click', () => chupAnhPhieu(phieu.id, moTrangInUrl));
  hangNut.appendChild(nutAnh);

  than.appendChild(hangNut);

  hop.appendChild(than);
  noiDung.appendChild(hop);
  khu.hidden = false;
}

// =====================================================================
// CỘNG DỒN XEM TRƯỚC
// =====================================================================
let henGioCongDon = null;

/**
 * Tính cộng dồn sẽ thành bao nhiêu nếu lưu phiếu này.
 * Chỉ để XEM TRƯỚC. Con số thật vẫn do view v_phieu tính sau khi lưu.
 */
function capNhatCongDon() {
  const oCongDon = document.getElementById('cong-don');
  if (!oCongDon) return;

  const congTrinhId = o.congTrinh.value;
  const macId = o.macBeTong.value;
  const luong = docSo(o.luongXuat.value);

  if (!congTrinhId || !macId) {
    oCongDon.textContent = '—';
    return;
  }

  // Gộp nhiều lần gõ phím thành một truy vấn
  if (henGioCongDon) clearTimeout(henGioCongDon);
  henGioCongDon = setTimeout(async () => {
    const kq = await docCongDonHienTai(congTrinhId, macId);
    if (!kq.ok) {
      oCongDon.textContent = '—';
      return;
    }
    const daCo = kq.data;
    const seThanh = daCo + (Number.isFinite(luong) && luong > 0 ? luong : 0);
    oCongDon.textContent = soVN(seThanh) + ' ' + (o.donVi.value.trim() || 'm3');
  }, 250);
}

// =====================================================================
// BẢNG PHIẾU GẦN ĐÂY
// =====================================================================
async function veBangGanDay() {
  const bang = document.getElementById('bang-gan-day');
  if (!bang) return;

  dongDangTai(bang, 8, 'Đang tải phiếu...');

  const kq = await docDanhSachPhieu({ gioiHan: 20 });
  if (!kq.ok) {
    dongTrong(bang, 8, 'Không tải được phiếu: ' + kq.loi);
    return;
  }

  if (!kq.data.length) {
    dongTrong(bang, 8, 'Chưa có phiếu nào.');
    return;
  }

  const tbody = bang.querySelector('tbody');
  xoaCon(tbody);

  for (const p of kq.data) {
    const tr = el('tr');

    // Số phiếu — bấm được
    const tdSo = el('td', { 'data-label': 'Số phiếu' });
    const nutSo = el('button', { class: 'nut-so-phieu', type: 'button' }, p.so_phieu || '—');
    nutSo.addEventListener('click', () => moPhieu(p.id));
    tdSo.appendChild(nutSo);
    tr.appendChild(tdSo);

    tr.appendChild(el('td', { 'data-label': 'Ngày giao' }, ngayVN(p.ngay_giao)));
    tr.appendChild(el('td', { 'data-label': 'Khách hàng' }, p.khach_hang_ten || ''));
    tr.appendChild(el('td', { 'data-label': 'Công trình' }, p.cong_trinh_ten || ''));
    tr.appendChild(el('td', { 'data-label': 'Mác' }, p.ma_mac || p.mac_be_tong_ten || ''));
    tr.appendChild(el('td', { class: 'phai so', 'data-label': 'Lượng xuất' }, soVN(p.luong_xuat)));

    // Trạng thái
    const tdTrangThai = el('td', { 'data-label': 'Trạng thái' });
    tdTrangThai.appendChild(nhanTrangThai(p.trang_thai));
    tr.appendChild(tdTrangThai);

    // Nút xem, chụp ảnh (và xóa với quản trị viên)
    const tdNut = el('td', { 'data-label': '' });
    const nutXem = nutIcon('ico-xem', 'Xem', { them: 'nut--nho' });
    nutXem.addEventListener('click', () => moPhieu(p.id));
    tdNut.appendChild(nutXem);
    if (p.trang_thai !== 'huy') {
      const nutAnh = nutIcon('ico-may-anh', 'Sao chép ảnh phiếu', { them: 'nut--nho' });
      nutAnh.addEventListener('click', () => chupAnhPhieu(p.id, moTrangInUrl));
      tdNut.appendChild(nutAnh);
    }
    if (coQuyen('xoaTatCa')) {
      const nutXoa = nutIcon('ico-xoa', 'Xóa phiếu', { them: 'nut--nho' });
      nutXoa.addEventListener('click', () => xoaPhieuGanDay(p));
      tdNut.appendChild(nutXoa);
    }
    tr.appendChild(tdNut);

    tbody.appendChild(tr);
  }
}

function nhanTrangThai(trangThai) {
  const map = {
    nhap: ['nhan-trang-thai--nhap', 'Nháp'],
    chot: ['nhan-trang-thai--chot', 'Đã cấp'],
    huy: ['nhan-trang-thai--huy', 'Đã hủy'],
  };
  const [lop, chu] = map[trangThai] || ['nhan-trang-thai--ngung', trangThai || ''];
  return el('span', { class: 'nhan-trang-thai ' + lop }, chu);
}

/** Mở một phiếu để xem chi tiết. Giai đoạn D sẽ có trang xem riêng. */
async function moPhieu(id) {
  const kq = await docPhieu(id);
  if (!kq.ok || !kq.data) {
    baoLoi('Không mở được phiếu: ' + (kq.loi || 'không tìm thấy'));
    return;
  }
  await hienPhieuVuaLuu(id);
  document.getElementById('khu-vua-luu').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Xóa hẳn một phiếu trong bảng phiếu gần đây. Chỉ quản trị viên. */
async function xoaPhieuGanDay(p) {
  const dongY = await xacNhan({
    tieuDe: 'Xóa phiếu ' + (p.so_phieu || '') + '?',
    noiDung:
      'Phiếu sẽ bị xóa hẳn khỏi hệ thống và không in lại được. ' +
      'Lịch sử thao tác vẫn giữ bản ghi cũ. Không thể hoàn tác.',
    chuNutDong: 'Xóa phiếu',
    nguyHiem: true,
  });
  if (!dongY) return;

  const kq = await xoaPhieu(p.id);
  if (!kq.ok) {
    baoLoi('Không xóa được phiếu: ' + kq.loi);
    return;
  }

  themLichSu('Đã xóa phiếu ' + (p.so_phieu || '') + '.', 'phieu');
  baoThanhCong('Đã xóa phiếu ' + (p.so_phieu || '') + '.');
  document.getElementById('khu-vua-luu').hidden = true;
  await veBangGanDay();
}

// =====================================================================
// BẢNG PHIẾU CHỜ GỬI
// =====================================================================
function veBangChoGui() {
  const khu = document.getElementById('khu-cho-gui');
  const bang = document.getElementById('bang-cho-gui');
  if (!khu || !bang) return;

  const ds = docHangDoiDeHien();

  if (!ds.length) {
    khu.hidden = true;
    return;
  }

  khu.hidden = false;
  const tbody = bang.querySelector('tbody');
  xoaCon(tbody);

  for (const m of ds) {
    const tr = el('tr');
    tr.appendChild(el('td', { 'data-label': 'Số phiếu' }, m.soPhieu));
    tr.appendChild(el('td', { 'data-label': 'Ngày giao' }, ngayVN(m.ngayGiao)));
    tr.appendChild(el('td', { 'data-label': 'Khách hàng' }, m.khachHang));
    tr.appendChild(el('td', { class: 'phai so', 'data-label': 'Lượng xuất' }, soVN(m.luongXuat)));
    tr.appendChild(el('td', { 'data-label': 'Lần thử' }, String(m.soLanThu)));

    const tdLoi = el('td', { class: 'chu-nho', 'data-label': 'Lỗi gần nhất' });
    tdLoi.textContent = m.loiCuoi || '—';
    tr.appendChild(tdLoi);

    const tdNut = el('td', { 'data-label': '' });
    const nutBo = nutIcon('ico-xoa', 'Bỏ', { them: 'nut--nho' });
    nutBo.addEventListener('click', async () => {
      const dongY = await xacNhan({
        tieuDe: 'Bỏ phiếu ' + m.soPhieu + '?',
        noiDung:
          'Phiếu này sẽ bị xóa khỏi hàng đợi trên máy và KHÔNG được gửi lên máy chủ. ' +
          'Chỉ bỏ khi bạn chắc chắn không cần phiếu này nữa.',
        chuNutDong: 'Bỏ phiếu',
        nguyHiem: true,
      });
      if (!dongY) return;
      boPhieuKet(m.id);
      veBangChoGui();
      capNhatBangMang();
      baoThanhCong('Đã bỏ phiếu ' + m.soPhieu + ' khỏi hàng đợi.');
    });
    tdNut.appendChild(nutBo);
    tr.appendChild(tdNut);

    tbody.appendChild(tr);
  }
}

// =====================================================================
// ĐỒNG BỘ
// =====================================================================
async function dayHetHangDoi() {
  const nut = document.getElementById('nut-day-het');
  const khoiPhuc = nut ? dangLuu(nut, 'Đang gửi...') : () => {};

  try {
    const kq = await dayHangDoi({ maMacDinh: MA_MAY_MAC_DINH });

    if (kq.conLai === 0) {
      baoThanhCong('Đã gửi xong ' + kq.daGui + ' phiếu.');
      await veBangGanDay();
    } else if (kq.loi) {
      baoLoi('Còn ' + kq.conLai + ' phiếu chưa gửi được: ' + kq.loi);
    } else {
      baoCanhBao('Còn ' + kq.conLai + ' phiếu chờ gửi. Sẽ tự gửi khi có mạng.');
    }
    veBangChoGui();
    capNhatBangMang();
  } finally {
    khoiPhuc();
  }
}

/** Đẩy những phiếu tồn đọng từ lần dùng trước. */
async function dayTonDong() {
  if (!soPhieuChoGui() || !dangCoMang()) return;
  const kq = await dayHangDoi({ maMacDinh: MA_MAY_MAC_DINH });
  if (kq.daGui > 0) {
    baoThanhCong('Đã gửi ' + kq.daGui + ' phiếu còn tồn từ lần trước.');
  }
}

// =====================================================================
// BĂNG BÁO MẠNG
// =====================================================================
function capNhatBangMang() {
  const bang = document.getElementById('bang-mang');
  const chu = document.getElementById('bang-mang-chu');
  const nutDay = document.getElementById('nut-day-lai');
  if (!bang || !chu) return;

  const soCho = soPhieuChoGui();
  const coMang = dangCoMang();

  bang.className = 'bang-mang';

  if (!coMang) {
    bang.hidden = false;
    bang.classList.add('bang-mang--mat-mang');
    chu.textContent = soCho
      ? 'Mất mạng. ' + soCho + ' phiếu đang chờ gửi — vẫn lập phiếu bình thường, phiếu sẽ tự gửi khi có mạng.'
      : 'Mất mạng. Vẫn lập phiếu được, phiếu sẽ tự gửi khi có mạng.';
    if (nutDay) nutDay.hidden = true;
    return;
  }

  if (soCho > 0) {
    bang.hidden = false;
    bang.classList.add('bang-mang--cho-gui');
    chu.textContent = soCho + ' phiếu chưa lên máy chủ.';
    if (nutDay) nutDay.hidden = false;
    return;
  }

  bang.hidden = true;
  if (nutDay) nutDay.hidden = true;
}

/** Hiện chữ ký đã cài ở trang Quản trị (hoặc nhắc cài nếu chưa có). */
function capNhatKhungChuKy() {
  const anh = docChuKyDaLuu();
  const img = document.getElementById('anh-chu-ky');
  const chua = document.getElementById('chua-cai-chu-ky');
  if (img) {
    if (anh) img.src = anh;
    else img.removeAttribute('src');
    img.hidden = !anh;
  }
  if (chua) chua.hidden = !!anh;
}

// =====================================================================
// LÀM MỚI FORM
// =====================================================================
async function lamMoiForm({ giuDanhMuc = false } = {}) {
  const form = document.getElementById('form-phieu');
  form.reset();

  // Xóa lỗi còn sót
  document.querySelectorAll('.loi-truong').forEach((n) => {
    n.textContent = '';
    n.hidden = true;
  });

  // Ngày giao về hôm nay
  o.ngayGiao.value = homNayISO();
  o.donVi.value = 'm3';
  o.maMac.value = '';
  document.getElementById('cong-don').textContent = '—';

  capNhatKhungChuKy();

  // Cấp số phiếu mới cho phiếu tiếp theo
  await capSoMoi();

  const trangThaiLuu = document.getElementById('trang-thai-luu');
  if (trangThaiLuu) trangThaiLuu.textContent = 'Chưa lưu';

  if (!giuDanhMuc) await napDanhMuc();
  await napDonHang();
}

// =====================================================================
// CHẠY
// =====================================================================
khoiDong();
