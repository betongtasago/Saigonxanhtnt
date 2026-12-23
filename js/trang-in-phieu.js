// =====================================================================
// js/trang-in-phieu.js
// TRANG IN PHIẾU — chỉ đọc một phiếu và đưa ra bản in.
//
// Nhận id phiếu trên địa chỉ:  in-phieu.html?id=<uuid>
// (Trang cấp hàng và trang báo cáo mở địa chỉ này khi bấm "In".)
//
// NGUYÊN TẮC: bản in hiện ĐÚNG những gì đã lưu trong phiếu.
// Không tính lại cộng dồn, không ghép lại tên từ danh mục. Phiếu đã in
// hôm qua, in lại hôm nay, phải ra y hệt — đó là yêu cầu của chứng từ.
//
// Chữ ký: chỉ có MỘT chữ ký điện tử, của NGƯỜI ĐIỀU HÀNH. Hai ô
// ĐẠI DIỆN BÊN GIAO và ĐẠI DIỆN BÊN NHẬN để trống cho ký tay trên giấy.
// =====================================================================

import { batBuocDangNhap } from './auth.js';
import { docPhieu, docDanhSachPhieu } from './db.js';
import { TEN_CONG_TY, KY_HIEU_PHIEU, LOGO_PHIEU } from './config.js';
import { ngayVN, gioVN, soVN, thamSoUrl, baoLoi, baoThanhCong, baoCanhBao } from './ui.js';
import { chupVaChiaSe } from './chup-phieu.js';
import { maMacHienThi } from './ma-mac.js';
import { batTuDongIn } from './in-tu-dong.js';
import { nenTang } from './nen-tang.js';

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

// =====================================================================
// KHỞI ĐỘNG
// =====================================================================
async function khoiDong() {
  const phien = await batBuocDangNhap();
  if (!phien) return;

  const id = thamSoUrl('id');
  const soPhieu = thamSoUrl('so');

  if (!id && !soPhieu) {
    hienLoi('Thiếu số phiếu cần in. Mở phiếu từ trang Đơn hàng, Dữ liệu chuyến hoặc Báo cáo.');
    return;
  }

  let phieu = null;

  if (id) {
    const kq = await docPhieu(id);
    if (kq.ok) phieu = kq.data;
    if (!kq.ok) {
      hienLoi('Không đọc được phiếu: ' + kq.loi);
      return;
    }
  }

  // Không có id (hoặc id sai): tìm theo số phiếu. RLS vẫn lọc theo quyền,
  // nên tài xế chỉ tìm được phiếu của chính mình.
  if (!phieu && soPhieu) {
    const kq = await docDanhSachPhieu({ timKiem: soPhieu, gioiHan: 1 });
    if (!kq.ok) {
      hienLoi('Không đọc được phiếu: ' + kq.loi);
      return;
    }
    phieu = (kq.data || [])[0] || null;
  }

  if (!phieu) {
    hienLoi(
      'Không tìm thấy phiếu này. Có thể phiếu đã bị xóa, hoặc bạn không có quyền xem phiếu của người khác.'
    );
    return;
  }

  vePhieu(phieu);

  document.getElementById('nut-in').addEventListener('click', moHopThoaiIn);

// ---------------------------------------------------------------------
// Esc = thoát tác vụ: tab này app mở bằng window.open nên đóng được
// bằng window.close (yêu cầu 21/12/2026). Tab mở thẳng bằng địa chỉ
// thì window.close bị trình duyệt từ chối — bỏ qua, không sao.
// Trong app (cùng tab): về trang trước (xem js/nen-tang.js).
// ---------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') nenTang.dongTrangIn();
});

  // ?chup=1: mở từ nút "Sao chép ảnh phiếu" — không in, tự chụp phiếu
  // rồi sao chép ảnh vào bộ nhớ tạm. Xem js/chup-phieu.js.
  if (thamSoUrl('chup') === '1') {
    chupVaChiaSe({ baoThanhCong, baoLoi, baoCanhBao }, phieu.so_phieu);
    return;
  }

  // Mở kèm ?in=1 thì bật luôn hộp thoại in — tiện khi in liền nhiều phiếu.
  if (thamSoUrl('in') === '1') {
    await moHopThoaiIn();
  } else {
    // Không có ?in=1: xem trước phiếu, hết ~40 giây không ai thao tác gì
    // thì tự mở hộp thoại in (yêu cầu 21/12/2026, js/in-tu-dong.js).
    batTuDongIn(moHopThoaiIn, { nut: 'nut-in' });
  }
}

// =====================================================================
// CHỤP ẢNH PHIẾU nằm ở js/chup-phieu.js — trang này chỉ gọi
// chupVaChiaSe(...) khi mở với ?chup=1 (xem trong khoiDong ở trên).
// =====================================================================

/** Đợi một ảnh tải xong. Ảnh hỏng hay không có cũng không chặn việc in. */
function choAnh(anh) {
  if (!anh || anh.complete) return Promise.resolve();
  return new Promise((xong) => {
    anh.addEventListener('load', xong, { once: true });
    anh.addEventListener('error', xong, { once: true });
  });
}

/**
 * Mở hộp thoại in sau khi phiếu đã vẽ xong và ảnh đã tải xong.
 * Gọi window.print() quá sớm thì máy in nhận tờ giấy trắng.
 */
async function moHopThoaiIn() {
  await Promise.all([
    choAnh(document.getElementById('logo')),
    choAnh(document.getElementById('chu-ky')),
  ]);
  // Chờ trình duyệt vẽ xong một khung hình trước khi in.
  await new Promise((xong) => requestAnimationFrame(() => requestAnimationFrame(xong)));
  // Web: window.print như trước. Trong app: cầu nối/plugin máy in của vỏ app.
  nenTang.in();
}

// =====================================================================
// VẼ PHIẾU
// =====================================================================
function vePhieu(p) {
  const daHuy = p.trang_thai === 'huy';

  document.title = 'Phiếu ' + (p.so_phieu || '') + ' · TSGTNT';

  // ---------- Đầu phiếu ----------
  // Bốn dòng bên phải đầu phiếu: mỗi dòng CHỈ ghi giá trị, nhãn "Ký Hiệu:",
  // "Ngày:", "Trang:", "Số:" đã có sẵn trong mẫu in.
  dat('ten-cong-ty', TEN_CONG_TY);
  dat('so-phieu', p.so_phieu || '—');
  dat('ky-hieu', p.ky_hieu || KY_HIEU_PHIEU);
  dat('ngay-lap', ngayVN(p.ngay_lap) || ngayVN(p.created_at));
  dat('so-trang', p.so_trang || '1');

  const logo = document.getElementById('logo');
  if (logo && LOGO_PHIEU) logo.src = LOGO_PHIEU;
  else if (logo) logo.hidden = true;

  // ---------- Khách hàng, công trình ----------
  dat('khach-hang', p.khach_hang_ten || '');
  dat('ngay-giao', ngayVN(p.ngay_giao));
  dat('dia-diem', p.dia_diem || '');
  dat('cong-trinh', p.cong_trinh_ten || '');
  dat('hang-muc', p.hang_muc || '');

  // ---------- Hàng hóa ----------
  dat('ten-mac', p.mac_be_tong_ten || '');
  // Ô Mã Mác in GỘP: mác + độ sụt + cấp bền + phụ gia (vd M200S10R28B6).
  // Phiếu cũ chưa có cấp bền / phụ gia thì in đúng mã đã lưu.
  dat('ma-mac', maMacHienThi(p));
  dat('do-sut', p.do_sut || '');
  dat('don-vi', p.don_vi || 'm3');
  dat('luong-xuat', soVN(p.luong_xuat));
  dat(
    'cong-don',
    p.cong_don === null || p.cong_don === undefined ? '—' : soVN(p.cong_don)
  );
  dat('ghi-chu', p.ghi_chu || '');

  // ---------- Dòng TỔNG CỘNG ----------
  // Phiếu chỉ có MỘT dòng hàng, nên tổng đúng bằng dòng đó. Ghi lại giá trị
  // đã lưu, KHÔNG cộng lại — bản in không được khác chứng từ đã ký.
  dat('tong-luong-xuat', soVN(p.luong_xuat));
  dat(
    'tong-cong-don',
    p.cong_don === null || p.cong_don === undefined ? '—' : soVN(p.cong_don)
  );

  // ---------- Vận chuyển ----------
  dat('tai-xe', p.tai_xe_ten || '');
  dat('so-xe', p.so_xe || '');
  dat('niem-chi', p.niem_chi || '');
  dat('gio-khoi-hanh', gioVN(p.gio_khoi_hanh));
  dat('gio-den', gioVN(p.gio_den));
  dat('gio-xa-bom', gioVN(p.gio_xa_bom));
  dat('gio-cham-dut', gioVN(p.gio_cham_dut));

  // ---------- Chữ ký người điều hành ----------
  const anhKy = document.getElementById('chu-ky');
  if (anhKy) {
    if (p.chu_ky_nguoi_dieu_hanh) {
      anhKy.src = p.chu_ky_nguoi_dieu_hanh;
      anhKy.hidden = false;
    } else {
      // Không có chữ ký: ô vẫn để trống cho ký tay
      anhKy.hidden = true;
    }
  }

  // ---------- Phiếu đã hủy ----------
  if (daHuy) {
    document.getElementById('dau-huy').hidden = false;
    const khuHuy = document.getElementById('khu-huy');
    khuHuy.hidden = false;
    dat('ly-do-huy', p.ly_do_huy || '(không ghi lý do)');
  }

  document.getElementById('to-in').hidden = false;
}

// =====================================================================
// CHẠY
// =====================================================================
khoiDong();
