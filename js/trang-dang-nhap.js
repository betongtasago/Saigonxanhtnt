// =====================================================================
// js/trang-dang-nhap.js
// Điều khiển trang index.html.
//
// Việc của file này, theo đúng thứ tự:
//   1. Kiểm tra đã cấu hình Supabase chưa. Chưa thì báo rõ, không cho bấm.
//   2. Nếu đã đăng nhập sẵn thì vào thẳng trang Đơn hàng.
//   3. Hiện thông báo theo tham số URL (bị khóa, hết phiên...).
//   4. Xử lý đăng nhập, báo lỗi bằng tiếng Việt.
// =====================================================================

import { daSanSang, loiCauHinh, dungNhamKhoaBiMat } from './supabase-client.js';
import { supabase } from './supabase-client.js';
import { dangNhap, dichLoiDangNhap } from './auth.js';
import { hienLoiTruong, xoaLoiTruong, dangLuu, thamSoUrl } from './ui.js';
import { TEN_CONG_TY, LOGO_PHIEU } from './config.js';

// Trang đích sau khi đăng nhập. Cấp hàng giờ nằm trong trang Đơn hàng,
// không còn trang cấp hàng riêng trong menu.
const TRANG_DAU_SAU_DANG_NHAP = 'don-hang.html';

const form = document.getElementById('form-dang-nhap');
const oEmail = document.getElementById('email');
const oMatKhau = document.getElementById('mat-khau');
const nutDangNhap = document.getElementById('nut-dang-nhap');
const loiDangNhap = document.getElementById('loi-dang-nhap');
const canhBaoCauHinh = document.getElementById('canh-bao-cau-hinh');
const canhBaoChung = document.getElementById('canh-bao-chung');

// ---------------------------------------------------------------------
// 1. Kiểm tra cấu hình
// Có ba trường hợp, phải nói khác nhau vì việc cần làm khác nhau:
//   a. Chưa dán gì            -> nhắc dán
//   b. Dán nhầm secret key    -> báo động, phải thu hồi key
//   c. Dán sai dạng           -> nhắc chép lại đúng loại key
// ---------------------------------------------------------------------
if (!daSanSang) {
  canhBaoCauHinh.hidden = false;

  if (dungNhamKhoaBiMat) {
    // Trường hợp nguy hiểm: phải nổi bật, không được lẫn với lỗi cấu hình thường.
    canhBaoCauHinh.className = 'hop-loi';
    canhBaoCauHinh.innerHTML = '';

    const tieuDe = document.createElement('strong');
    tieuDe.textContent = '⛔ DỪNG LẠI — đây là SECRET KEY, không dùng được ở đây.';
    canhBaoCauHinh.appendChild(tieuDe);

    const noiDung = document.createElement('p');
    noiDung.style.margin = '8px 0 0';
    noiDung.textContent =
      'Key bạn dán vào js/config.js bắt đầu bằng sb_secret_. Key này bỏ qua toàn bộ ' +
      'phân quyền: bất kỳ ai mở trang web cũng đọc được nó trong trình duyệt, rồi ' +
      'đọc và xóa sạch dữ liệu công ty.';
    canhBaoCauHinh.appendChild(noiDung);

    const viecCanLam = document.createElement('ol');
    viecCanLam.style.margin = '10px 0 0';
    viecCanLam.style.paddingLeft = '20px';
    for (const buoc of [
      'Vào Supabase → Project Settings → API Keys.',
      'Thu hồi (revoke) key bắt đầu bằng sb_secret_ vừa lộ.',
      'Chép Publishable key (bắt đầu bằng sb_publishable_) hoặc anon public key (chuỗi dài bắt đầu bằng eyJ).',
      'Dán vào js/config.js, lưu file, tải lại trang này.',
    ]) {
      const li = document.createElement('li');
      li.textContent = buoc;
      viecCanLam.appendChild(li);
    }
    canhBaoCauHinh.appendChild(viecCanLam);
  } else {
    canhBaoCauHinh.textContent = loiCauHinh;
  }

  nutDangNhap.disabled = true;
  oEmail.disabled = true;
  oMatKhau.disabled = true;
}

// ---------------------------------------------------------------------
// 2. Đã đăng nhập sẵn thì vào thẳng
// ---------------------------------------------------------------------
async function kiemTraPhienSan() {
  if (!daSanSang) return;

  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    window.location.replace(TRANG_DAU_SAU_DANG_NHAP);
  }
}

// ---------------------------------------------------------------------
// 3. Thông báo theo tham số URL
// ---------------------------------------------------------------------
function hienThongBaoTuUrl() {
  const loi = thamSoUrl('loi');

  if (loi === 'bi-khoa') {
    canhBaoChung.hidden = false;
    canhBaoChung.textContent =
      'Tài khoản của bạn đã bị quản trị viên khóa. Liên hệ quản trị viên để mở lại.';
  } else if (loi === 'het-phien') {
    canhBaoChung.hidden = false;
    canhBaoChung.textContent =
      'Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.';
  }

  // Đăng nhập xong quay lại đúng trang đang dở
  const quayLai = thamSoUrl('quay-lai');
  if (quayLai && /^[a-z0-9-]+\.html$/i.test(quayLai)) {
    form.dataset.quayLai = quayLai;
  }
}

// ---------------------------------------------------------------------
// 4. Đăng nhập
// ---------------------------------------------------------------------
function hienLoiChung(noiDung) {
  loiDangNhap.textContent = noiDung;
  loiDangNhap.hidden = !noiDung;
}

function kiemTraTruocKhiGui() {
  let hopLe = true;
  xoaLoiTruong('loi-email', 'loi-mat-khau');
  hienLoiChung('');

  const email = oEmail.value.trim();
  const matKhau = oMatKhau.value;

  if (!email) {
    hienLoiTruong('loi-email', 'Chưa nhập email.');
    hopLe = false;
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    hienLoiTruong('loi-email', 'Email không đúng định dạng. Ví dụ: ten@congty.vn');
    hopLe = false;
  }

  if (!matKhau) {
    hienLoiTruong('loi-mat-khau', 'Chưa nhập mật khẩu.');
    hopLe = false;
  }

  return hopLe;
}

form.addEventListener('submit', async (suKien) => {
  suKien.preventDefault();

  if (!daSanSang) {
    hienLoiChung('Chưa cấu hình kết nối Supabase. Xem hướng dẫn phía trên.');
    return;
  }
  if (!kiemTraTruocKhiGui()) return;

  const khoiPhucNut = dangLuu(nutDangNhap, 'Đang đăng nhập...');

  try {
    const kq = await dangNhap(oEmail.value, oMatKhau.value);

    if (!kq.ok) {
      hienLoiChung(kq.thongBao);
      oMatKhau.value = '';
      oMatKhau.focus();
      return;
    }

    // Đăng nhập thành công: về trang đang dở, hoặc trang Đơn hàng
    const dich = form.dataset.quayLai || TRANG_DAU_SAU_DANG_NHAP;
    window.location.replace(dich);
  } catch (e) {
    hienLoiChung(dichLoiDangNhap(e));
  } finally {
    khoiPhucNut();
  }
});

// Xóa lỗi khi người dùng bắt đầu sửa
oEmail.addEventListener('input', () => {
  xoaLoiTruong('loi-email');
  hienLoiChung('');
});
oMatKhau.addEventListener('input', () => {
  xoaLoiTruong('loi-mat-khau');
  hienLoiChung('');
});

// Logo và tên công ty lấy từ js/config.js — đúng nguồn dùng cho header,
// nên màn hình đăng nhập và header luôn dùng cùng một logo.
const logo = document.getElementById('logo');
if (LOGO_PHIEU) {
  logo.src = LOGO_PHIEU;
}
// Logo thiếu file thì ẩn đi thay vì hiện biểu tượng ảnh hỏng
logo.addEventListener('error', () => {
  logo.hidden = true;
});

// Chân trang cũng lấy từ config để đổi tên một chỗ là khớp mọi nơi
const tenChanTrang = document.getElementById('chan-trang-ten');
if (tenChanTrang) tenChanTrang.textContent = TEN_CONG_TY;

// ---------------------------------------------------------------------
// Khởi động
// ---------------------------------------------------------------------
hienThongBaoTuUrl();
kiemTraPhienSan();
