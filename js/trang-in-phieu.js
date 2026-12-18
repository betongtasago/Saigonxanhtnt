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
import { ngayVN, gioVN, soVN, thamSoUrl, baoLoi, baoThanhCong } from './ui.js';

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
  document.getElementById('nut-anh').addEventListener('click', chup_va_tai);

  // Mở kèm ?in=1 thì bật luôn hộp thoại in — tiện khi in liền nhiều phiếu.
  if (thamSoUrl('in') === '1') {
    await moHopThoaiIn();
  }
}

// =====================================================================
// CHỤP ẢNH PHIẾU — thay cho cách ép dọc trên điện thoại
//
// Bấm nút "Chụp ảnh": ảnh PNG của tờ phiếu được tạo ra và TỰ TẢI VỀ MÁY
// (thư mục tải xuống). Cách gửi: mở Zalo (điện thoại hoặc web.zalo.me trên
// máy tính) rồi đính kèm ảnh vừa tải.
//
// Vì sao không dùng menu chia sẻ của máy: web.zalo.me nhúng trong khung
// iframe của OnRender nên trình duyệt tắt được cả chia sẻ ảnh lẫn copy
// ảnh — tải file là cách chắc chắn nhất trên mọi máy.
// =====================================================================

/** Chụp tờ phiếu thành canvas. Ảnh chữ ký/logo phải tải xong trước. */
async function chupToPhieu() {
  const toIn = document.getElementById('to-in');
  if (!window.html2canvas) {
    throw new Error('Thiếu thư viện chụp ảnh (vendor/html2canvas-pro.min.js).');
  }
  await Promise.all([
    choAnh(document.getElementById('logo')),
    choAnh(document.getElementById('chu-ky')),
  ]);
  return window.html2canvas(toIn, {
    scale: 2, // 2 lần cho chữ nét khi gửi Zalo
    backgroundColor: '#ffffff',
    useCORS: true,
  });
}

function canvasThanhBlob(canvas) {
  return new Promise((xong, loi) =>
    canvas.toBlob((b) => (b ? xong(b) : loi(new Error('Không tạo được ảnh.'))), 'image/png')
  );
}

async function chup_va_tai() {
  const nut = document.getElementById('nut-anh');
  nut.disabled = true;
  try {
    const canvas = await chupToPhieu();
    const blob = await canvasThanhBlob(canvas);
    const tenFile =
      'phieu-' +
      (document.getElementById('so-phieu').textContent || 'in').replace(/[^\w.-]/g, '') +
      '.png';

    // Tải ảnh về máy. Dùng <a download> nên chạy được cả trong iframe.
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = tenFile;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);

    baoThanhCong(
      'Đã tải ảnh phiếu về máy (' + tenFile + '). Mở Zalo rồi đính kèm ảnh này để gửi.'
    );
  } catch (err) {
    baoLoi('Không chụp được ảnh phiếu: ' + (err && err.message ? err.message : err));
  } finally {
    nut.disabled = false;
  }
}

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
  window.print();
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
  dat('ma-mac', p.ma_mac || '');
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
