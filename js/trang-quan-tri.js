// =====================================================================
// js/trang-quan-tri.js
// Điều khiển trang quan-tri.html: tài khoản, danh mục, mã máy, nhật ký.
//
// Chỉ quản trị viên và điều độ vào được (điều độ chỉ thấy phần danh mục).
// Kiểm tra quyền ở đây chỉ để ẩn/hiện. RLS trong database mới chặn thật.
// =====================================================================

import { batBuocDangNhap, coQuyen, layPhien, QUYEN } from './auth.js';
import { dungThanhTren } from './thanh-tren.js';
import { batNutLenDauTrang } from './nut-len-dau.js';
import {
  DANH_MUC,
  docDanhMuc,
  docTatCaDanhMuc,
  themDanhMuc,
  suaDanhMuc,
  doiTrangThaiDanhMuc,
  xoaDanhMuc,
  docTatCaHoSo,
  suaHoSo,
  taoTaiKhoan,
  datLaiMatKhau,
  docTaiKhoanTaiXe,
  docNhatKy,
  xoaDongNhatKy,
  docDanhSachDonHang,
  khoiPhucDonHang,
  xoaDonHang,
  xoaPhieu,
  docPhieuCuaDonHang,
  xoaTaiKhoan,
  docMaMay,
  luuMaMay,
  kiemTraCaiDatDatabase,
} from './db.js';
import {
  el,
  xoaCon,
  baoLoi,
  baoCanhBao,
  baoThanhCong,
  xacNhan,
  hoiChuoi,
  dangLuu,
  dongTrong,
  dongDangTai,
  gioPhutVN,
  ngayVN,
  soVN,
  hienLoiTruong,
  xoaLoiTruong,
  nutIcon,
  themLichSu,
  taoChonXoa,
  docSo,
} from './ui.js';
import { taoOVeChuKy, docChuKyDaLuu, luuChuKyDaLuu } from './chu-ky.js';
import { baoDonVuaXoa } from './don-da-xoa.js';
import { moChamCong } from './cham-cong.js';
import { luuTru } from './nen-tang.js';

// ---------------------------------------------------------------------
// Trạng thái trang
// ---------------------------------------------------------------------
const trangThai = {
  // Mặc định là Mác bê tông: Khách hàng và Công trình có trang riêng,
  // không còn tab trong phần danh mục ở trang này.
  danhMucDangXem: 'mac_be_tong',
  gomNgungDung: false,
  danhMucDuLieu: {}, // dữ liệu để VẼ BẢNG, đã lọc theo "hiện ngừng dùng"
  traCuu: {}, // dữ liệu ĐẦY ĐỦ để tra tên, kể cả mục đã ngừng dùng
  hoSo: [],
  taiKhoanTaiXe: [], // dùng cho ô chọn trong danh mục Tài xế
  dangSuaDanhMucId: null,
  chuKy: null, // ô vẽ chữ ký của tab Chữ ký (tạo khi mở tab lần đầu)
};

// ---------------------------------------------------------------------
// Trợ giúp: tạo ô bảng có nhãn.
// Nhãn này hiện ra trên điện thoại (bảng chuyển thành dạng thẻ), nhờ vậy
// người dùng vẫn biết ô nào là gì dù không còn dòng tiêu đề.
// ---------------------------------------------------------------------
function o(nhan, noiDung = null, thuocTinh = {}) {
  const td = el('td', { ...thuocTinh, 'data-label': nhan });
  if (noiDung !== null && noiDung !== undefined) {
    if (noiDung instanceof Node) td.appendChild(noiDung);
    else td.textContent = String(noiDung);
  }
  return td;
}

// ---------------------------------------------------------------------
// KHỞI ĐỘNG
// ---------------------------------------------------------------------
async function khoiDong() {
  const phien = await batBuocDangNhap();
  if (!phien) return;

  // Người không có quyền quản lý danh mục và không quản lý tài khoản: đuổi ra
  if (!coQuyen('quanLyDanhMuc') && !coQuyen('quanLyTaiKhoan')) {
    window.location.replace('don-hang.html?loi=khong-du-quyen');
    return;
  }

  dungThanhTren();

  // Ẩn tab theo quyền
  const tabTaiKhoan = document.querySelector('[data-tab="tai-khoan"]');
  const tabMay = document.querySelector('[data-tab="may"]');
  const tabNhatKy = document.getElementById('tab-nhat-ky');
  const tabChuKy = document.getElementById('tab-chu-ky');
  const tabCaiDat = document.getElementById('tab-cai-dat');

  // Cài chữ ký cho việc cấp hàng: quản trị viên và điều độ đều dùng được.
  if (coQuyen('taoPhieu')) tabChuKy.hidden = false;

  if (!coQuyen('quanLyTaiKhoan')) {
    tabTaiKhoan.hidden = true;
    tabMay.hidden = true;
    chuyenTab('danh-muc');
  } else {
    if (coQuyen('xemNhatKy')) tabNhatKy.hidden = false;
    // Kiểm tra cài đặt database chỉ dành cho quản trị viên: chỉ họ mới
    // chạy được SQL trên Supabase.
    tabCaiDat.hidden = false;
    chuyenTab('tai-khoan');
    if (coQuyen('xoaTatCa')) khoiTaoChonTaiKhoan();
    await taiDanhSachTaiKhoan();
    // Chạy kiểm tra cài đặt: thiếu bảng/hàm thì báo ngay khi mở trang,
    // không đợi đến lúc mở đúng trang bị lỗi. Danh sách kiểm tra đã gồm
    // cả trạng thái 'xoa' (sql/21) và hàm xóa log (sql/20).
    await kiemTraCaiDat({ tuDong: true });
  }

  // Tải sẵn 5 danh mục: form Công trình cần Khách hàng, form Xe cần Tài xế
  await taiSanTatCaDanhMuc();
  // Mở tab Mác bê tông: Khách hàng và Công trình đã có trang riêng
  // (cong-ty.html, cong-trinh.html) nên bỏ khỏi đây.
  await taiDanhMuc('mac_be_tong');
  napMaMay();
  ganSuKien();
}

/**
 * Tải sẵn cả 5 danh mục vào bộ nhớ.
 * Cần thiết vì form Công trình phải chọn được Khách hàng, form Xe phải
 * chọn được Tài xế. Không tải sẵn thì ô chọn rỗng trơn.
 */
async function taiSanTatCaDanhMuc() {
  // Luôn lấy ĐẦY ĐỦ (kể cả đã ngừng dùng) để tra được tên cũ khi vẽ bảng.
  // Bảng hiển thị thì lọc riêng theo lựa chọn "hiện ngừng dùng".
  const kq = await docTatCaDanhMuc({ gomNgungDung: true });
  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }
  trangThai.traCuu = kq.data;
  Object.assign(trangThai.danhMucDuLieu, kq.data);

  // Danh sách tài khoản tài xế: điều độ không đọc được bảng profiles,
  // nên phải lấy qua hàm riêng.
  const kqTx = await docTaiKhoanTaiXe();
  if (kqTx.ok) trangThai.taiKhoanTaiXe = kqTx.data;
}

// ---------------------------------------------------------------------
// TABS
// ---------------------------------------------------------------------
function chuyenTab(ten) {
  document.querySelectorAll('[data-tab]').forEach((b) => {
    const o = b.dataset.tab === ten;
    b.classList.toggle('dang-o', o);
    b.setAttribute('aria-selected', o ? 'true' : 'false');
  });

  const khu = {
    'tai-khoan': 'khu-tai-khoan',
    'danh-muc': 'khu-danh-muc',
    'cham-cong': 'khu-cham-cong',
    may: 'khu-may',
    'chu-ky': 'khu-chu-ky',
    'nhat-ky': 'khu-nhat-ky',
    'cai-dat': 'khu-cai-dat',
  };
  for (const [k, id] of Object.entries(khu)) {
    const node = document.getElementById(id);
    if (node) node.hidden = k !== ten;
  }

  if (ten === 'chu-ky') moChuKy();
  if (ten === 'cham-cong') moChamCong();
  if (ten === 'nhat-ky') taiNhatKy();
  if (ten === 'cai-dat') kiemTraCaiDat();
}

// =====================================================================
// CHỮ KÝ NGƯỜI ĐIỀU HÀNH
// Cài một lần cho máy này; form cấp hàng tự lấy chữ ký đã cài.
// =====================================================================
function moChuKy() {
  // Canvas phải hiện ra rồi mới đo được kích thước, nên chỉ tạo khi mở tab.
  if (!trangThai.chuKy) {
    trangThai.chuKy = taoOVeChuKy(document.getElementById('canvas-chu-ky'));
  } else {
    trangThai.chuKy.lamMoi();
  }
  const goiY = document.getElementById('goi-y-chu-ky');
  if (goiY) goiY.hidden = trangThai.chuKy.coNet();
  veChuKyDaCai();
}

function veChuKyDaCai() {
  const anh = docChuKyDaLuu();
  const khoi = document.getElementById('xem-chu-ky-da-luu');
  const img = document.getElementById('anh-chu-ky-da-luu');
  const trangThaiEl = document.getElementById('chu-ky-trang-thai');

  if (khoi && img) {
    khoi.hidden = !anh;
    if (anh) img.src = anh;
    else img.removeAttribute('src');
  }
  if (trangThaiEl) {
    trangThaiEl.textContent = anh
      ? 'Máy này đã cài chữ ký.'
      : 'Máy này chưa cài chữ ký.';
  }
}

function luuChuKy() {
  const anh = trangThai.chuKy?.layAnh();
  if (!anh) {
    baoLoi('Chưa có nét ký. Ký vào khung trước khi lưu.');
    return;
  }
  const kq = luuChuKyDaLuu(anh);
  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }
  baoThanhCong('Đã lưu chữ ký cho máy này.');
  themLichSu('Đã lưu chữ ký cho máy này.', 'thao-tac');
  veChuKyDaCai();
}

// =====================================================================
// KIỂM TRA CÀI ĐẶT DATABASE
//
// Báo thiếu bảng/cột/view/hàm nào và cần chạy file SQL nào. Danh sách
// đối tượng nằm trong js/db.js (kiemTraCaiDatDatabase) để mọi truy vấn
// vẫn đi qua một chỗ.
// =====================================================================

let dangKiemTraDb = false;

async function kiemTraCaiDat({ tuDong = false } = {}) {
  if (dangKiemTraDb) return;

  const tomTat = document.getElementById('tom-tat-kiem-tra-db');
  const khu = document.getElementById('ket-qua-kiem-tra-db');
  const nut = document.getElementById('nut-kiem-tra-db');
  if (!tomTat || !khu) return;

  dangKiemTraDb = true;
  if (nut) {
    nut.disabled = true;
    nut.classList.add('nut--dang-luu');
  }
  xoaCon(tomTat);
  xoaCon(khu);
  tomTat.appendChild(el('div', { class: 'dang-tai' }, 'Đang kiểm tra database...'));

  const kq = await kiemTraCaiDatDatabase();

  dangKiemTraDb = false;
  if (nut) {
    nut.disabled = false;
    nut.classList.remove('nut--dang-luu');
  }
  xoaCon(tomTat);

  if (!kq.ok) {
    tomTat.appendChild(el('div', { class: 'hop-loi' }, kq.loi));
    return;
  }

  const { tong, thieu } = kq.data;

  if (!thieu.length) {
    tomTat.appendChild(
      el('p', { class: 'chu-mo' }, 'Đủ ' + tong + ' mục. Database đã cài đầy đủ.')
    );
    return;
  }

  // Gom theo file SQL. Sắp theo tên file: 01 trước, 10 sau — đúng thứ tự chạy.
  const theoFile = new Map();
  for (const muc of thieu) {
    if (!theoFile.has(muc.file)) theoFile.set(muc.file, []);
    theoFile.get(muc.file).push(muc);
  }

  tomTat.appendChild(
    el(
      'div',
      { class: 'hop-loi' },
      'Thiếu ' + thieu.length + '/' + tong + ' mục. Chạy các file dưới đây trong ' +
        'Supabase → SQL Editor, theo đúng thứ tự, rồi bấm Kiểm tra lại.'
    )
  );

  for (const tenFile of [...theoFile.keys()].sort()) {
    const khoi = el('div', { class: 'the mt' });
    khoi.appendChild(el('h3', {}, 'sql/' + tenFile));
    const ds = el('ul');
    for (const muc of theoFile.get(tenFile)) {
      ds.appendChild(el('li', {}, muc.nhom + ': ' + muc.ten));
    }
    khoi.appendChild(ds);
    khu.appendChild(khoi);
  }

  // Chỉ báo nổi khi chạy tự động lúc mở trang, để không làm phiền mỗi
  // lần bấm Kiểm tra lại.
  if (tuDong) {
    baoCanhBao('Database thiếu ' + thieu.length + ' mục.');
  }
}

// =====================================================================
// PHẦN 1: TÀI KHOẢN
// =====================================================================

async function taiDanhSachTaiKhoan() {
  const bang = document.getElementById('bang-tai-khoan');
  dongDangTai(bang, 5, 'Đang tải tài khoản...');

  const kq = await docTatCaHoSo();
  if (!kq.ok) {
    baoLoi(kq.loi);
    dongTrong(bang, 5, 'Không tải được danh sách tài khoản.');
    return;
  }

  trangThai.hoSo = kq.data || [];
  veBangTaiKhoan();
}

// Tài khoản của chính mình không xóa được (tự khóa mình là mất quyền luôn).
const duocXoaTaiKhoan = (hs) => hs.id !== toiIdCuaToi();
function toiIdCuaToi() {
  return layPhien()?.profile?.id;
}

/** Bộ tích chọn + "Xóa đã chọn" cho bảng tài khoản (chỉ quản trị). */
let chonTaiKhoan = null;
function khoiTaoChonTaiKhoan() {
  if (chonTaiKhoan || !coQuyen('xoaTatCa')) return;
  chonTaiKhoan = taoChonXoa({
    bang: document.getElementById('bang-tai-khoan'),
    soCot: 5,
    tenDonVi: 'ho_ten',
    chayXoa: async (hs) => {
      const kq = await xoaTaiKhoan(hs.id);
      if (!kq.ok) {
        baoLoi('Không xóa được tài khoản ' + (hs.ho_ten || hs.email) + ': ' + kq.loi);
        return false;
      }
      themLichSu('Đã xóa tài khoản ' + (hs.ho_ten || hs.email) + '.', 'tai-khoan');
      return true;
    },
  });
  chonTaiKhoan.capNhatSoCot();
  const khung = document.getElementById('bang-tai-khoan').closest('.khung-bang');
  (khung || document.getElementById('bang-tai-khoan').parentElement).before(chonTaiKhoan.nut);
  (khung || document.getElementById('bang-tai-khoan').parentElement).before(chonTaiKhoan.nutTatCa);
}

function veBangTaiKhoan() {
  const bang = document.getElementById('bang-tai-khoan');
  const tbody = bang.querySelector('tbody');
  xoaCon(tbody);
  if (chonTaiKhoan) chonTaiKhoan.sauKhiVeLai();

  if (trangThai.hoSo.length === 0) {
    dongTrong(bang, 5, 'Chưa có tài khoản nào.');
    if (chonTaiKhoan) chonTaiKhoan.capNhatTatCa();
    return;
  }

  const toiId = layPhien()?.profile?.id;

  for (const hs of trangThai.hoSo) {
    const tr = el('tr');

    // Họ tên
    tr.appendChild(o('Họ tên', hs.ho_ten || '(chưa đặt tên)'));

    // Email
    tr.appendChild(o('Email', hs.email || '', { class: 'chu-mo' }));

    // Vai trò: chọn tại chỗ
    const tdVaiTro = o('Vai trò');
    const chonVaiTro = el('select', { class: 'o-chon', style: 'min-height:36px;font-size:0.875rem;' });
    for (const vt of ['quan_tri', 'dieu_do', 'ke_toan', 'tai_xe']) {
      const o = el('option', { value: vt }, QUYEN[vt].ten);
      if (vt === hs.vai_tro) o.selected = true;
      chonVaiTro.appendChild(o);
    }
    chonVaiTro.addEventListener('change', async () => {
      const vaiTroMoi = chonVaiTro.value;

      // Không cho tự hạ quyền chính mình: sẽ mất quyền quản trị và không ai cứu được
      if (hs.id === toiId && vaiTroMoi !== 'quan_tri') {
        baoLoi('Không tự hạ quyền của chính mình. Nhờ một quản trị viên khác đổi giúp.');
        chonVaiTro.value = hs.vai_tro;
        return;
      }

      chonVaiTro.disabled = true;
      const kq = await suaHoSo(hs.id, { vai_tro: vaiTroMoi });
      chonVaiTro.disabled = false;

      if (!kq.ok) {
        baoLoi(kq.loi);
        chonVaiTro.value = hs.vai_tro;
        return;
      }
      hs.vai_tro = vaiTroMoi;
      themLichSu('Đã đổi vai trò của ' + (hs.ho_ten || hs.email) + ' thành ' + QUYEN[vaiTroMoi].ten + '.', 'tai-khoan');
      baoThanhCong('Đã đổi vai trò của ' + (hs.ho_ten || hs.email) + ' thành ' + QUYEN[vaiTroMoi].ten + '.');
    });
    tdVaiTro.appendChild(chonVaiTro);
    tr.appendChild(tdVaiTro);

    // Trạng thái
    const tdTrangThai = o('Trạng thái');
    tdTrangThai.appendChild(
      el('span', {
        class: 'nhan-trang-thai ' + (hs.active ? 'nhan-trang-thai--chot' : 'nhan-trang-thai--ngung'),
      }, hs.active ? 'Đang dùng' : 'Đã khóa')
    );
    tr.appendChild(tdTrangThai);

    // Thao tác
    const tdThaoTac = o('Thao tác', null, { class: 'phai' });
    const hangNut = el('div', { class: 'hang-nut', style: 'justify-content:flex-end;' });

    const nutSuaTen = nutIcon('ico-sua', 'Sửa họ tên', { them: 'nut--nho' });
    nutSuaTen.addEventListener('click', () => xuLySuaHoTen(hs));
    hangNut.appendChild(nutSuaTen);

    const nutMatKhau = nutIcon('ico-mat-khau', 'Đặt lại mật khẩu', { them: 'nut--nho' });
    nutMatKhau.addEventListener('click', () => xuLyDatLaiMatKhau(hs));
    hangNut.appendChild(nutMatKhau);

    if (hs.id !== toiId) {
      const nutKhoa = nutIcon(
        hs.active ? 'ico-khoa' : 'ico-mo-khoa',
        hs.active ? 'Khóa' : 'Mở khóa',
        { them: 'nut--nho' }
      );
      nutKhoa.addEventListener('click', () => xuLyDoiTrangThaiTaiKhoan(hs));
      hangNut.appendChild(nutKhoa);

      if (coQuyen('xoaTatCa')) {
        const nutXoa = nutIcon('ico-xoa', 'Xóa tài khoản', { them: 'nut--nho' });
        nutXoa.addEventListener('click', () => xuLyXoaTaiKhoan(hs));
        hangNut.appendChild(nutXoa);
      }
    } else {
      hangNut.appendChild(el('span', { class: 'chu-mo chu-nho' }, '(bạn)'));
    }

    tdThaoTac.appendChild(hangNut);
    tr.appendChild(tdThaoTac);

    if (chonTaiKhoan) chonTaiKhoan.oChon(tr, hs, duocXoaTaiKhoan(hs));
    tbody.appendChild(tr);
  }
  if (chonTaiKhoan) chonTaiKhoan.capNhatTatCa();
}

async function xuLyDoiTrangThaiTaiKhoan(hs) {
  const seKhoa = hs.active;

  const dongY = await xacNhan({
    tieuDe: seKhoa ? 'Khóa tài khoản?' : 'Mở khóa tài khoản?',
    noiDung: seKhoa
      ? (hs.ho_ten || hs.email) + ' sẽ không đăng nhập được nữa. Phiếu cũ vẫn giữ nguyên.'
      : (hs.ho_ten || hs.email) + ' sẽ đăng nhập lại được.',
    chuNutDong: seKhoa ? 'Khóa tài khoản' : 'Mở khóa',
    nguyHiem: seKhoa,
  });
  if (!dongY) return;

  const kq = await suaHoSo(hs.id, { active: !seKhoa });
  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }
  hs.active = !seKhoa;
  veBangTaiKhoan();
  themLichSu(seKhoa ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.', 'tai-khoan');
  baoThanhCong(seKhoa ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.');
}

async function xuLySuaHoTen(hs) {
  const tenMoi = await hoiChuoi({
    tieuDe: 'Sửa họ tên',
    nhan: 'Họ tên mới của ' + (hs.email || ''),
    giaTriBanDau: hs.ho_ten || '',
    batBuoc: true,
    chuNutDong: 'Lưu',
  });
  if (tenMoi === null) return;

  const kq = await suaHoSo(hs.id, { ho_ten: tenMoi });
  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }
  hs.ho_ten = tenMoi;
  veBangTaiKhoan();
  baoThanhCong('Đã đổi họ tên thành ' + tenMoi + '.');
}

async function xuLyXoaTaiKhoan(hs) {
  const dongY = await xacNhan({
    tieuDe: 'Xóa tài khoản ' + (hs.ho_ten || hs.email) + '?',
    noiDung:
      'Tài khoản sẽ bị xóa hẳn và không đăng nhập được nữa. ' +
      'Phiếu, đơn hàng và lịch sử thao tác vẫn giữ nguyên. Không thể hoàn tác.',
    chuNutDong: 'Xóa tài khoản',
    nguyHiem: true,
  });
  if (!dongY) return;

  const kq = await xoaTaiKhoan(hs.id);
  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }
  baoThanhCong('Đã xóa tài khoản ' + (hs.ho_ten || hs.email) + '.');
  themLichSu('Đã xóa tài khoản ' + (hs.ho_ten || hs.email) + '.', 'tai-khoan');
  await taiDanhSachTaiKhoan();
}

async function xuLyDatLaiMatKhau(hs) {
  const matKhauMoi = await hoiChuoi({
    tieuDe: 'Đặt lại mật khẩu',
    nhan: 'Mật khẩu mới cho ' + (hs.ho_ten || hs.email) + ' (ít nhất 6 ký tự)',
    goiY: 'Ví dụ: tsg2026',
    batBuoc: true,
    chuNutDong: 'Đặt lại',
  });
  if (matKhauMoi === null) return;

  if (matKhauMoi.length < 6) {
    baoLoi('Mật khẩu phải có ít nhất 6 ký tự.');
    return;
  }

  const kq = await datLaiMatKhau(hs.id, matKhauMoi);
  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }
  baoThanhCong('Đã đặt lại mật khẩu. Đọc mật khẩu mới cho người dùng và nhắc họ đổi sau lần đăng nhập đầu.');
  themLichSu('Đã đặt lại mật khẩu cho ' + (hs.ho_ten || hs.email) + '.', 'tai-khoan');
}

// --- Form tạo tài khoản ---
function moFormTaoTaiKhoan() {
  const khu = document.getElementById('khu-tao-tai-khoan');
  khu.hidden = false;
  document.getElementById('form-tao-tai-khoan').reset();
  xoaLoiTruong('loi-tk-ho-ten', 'loi-tk-email', 'loi-tk-mat-khau', 'loi-tk-vai-tro');
  document.getElementById('loi-tao-tai-khoan').hidden = true;
  document.getElementById('tk-ho-ten').focus();
  khu.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function dongFormTaoTaiKhoan() {
  document.getElementById('khu-tao-tai-khoan').hidden = true;
}

async function xuLyTaoTaiKhoan(suKien) {
  suKien.preventDefault();

  const hoTen = document.getElementById('tk-ho-ten').value.trim();
  const email = document.getElementById('tk-email').value.trim();
  const matKhau = document.getElementById('tk-mat-khau').value;
  const vaiTro = document.getElementById('tk-vai-tro').value;
  const nut = document.getElementById('nut-tao-tai-khoan');
  const hopLoi = document.getElementById('loi-tao-tai-khoan');

  xoaLoiTruong('loi-tk-ho-ten', 'loi-tk-email', 'loi-tk-mat-khau', 'loi-tk-vai-tro');
  hopLoi.hidden = true;

  let hopLe = true;
  if (!hoTen) {
    hienLoiTruong('loi-tk-ho-ten', 'Chưa nhập họ tên.');
    hopLe = false;
  }
  if (!email) {
    hienLoiTruong('loi-tk-email', 'Chưa nhập email.');
    hopLe = false;
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    hienLoiTruong('loi-tk-email', 'Email không đúng định dạng. Ví dụ: taixe1@congty.vn');
    hopLe = false;
  }
  if (!matKhau || matKhau.length < 6) {
    hienLoiTruong('loi-tk-mat-khau', 'Mật khẩu phải có ít nhất 6 ký tự.');
    hopLe = false;
  }
  if (!hopLe) return;

  const khoiPhuc = dangLuu(nut, 'Đang tạo...');
  try {
    const kq = await taoTaiKhoan({ email, matKhau, hoTen, vaiTro });

    if (!kq.ok) {
      hopLoi.textContent = kq.loi;
      hopLoi.hidden = false;
      return;
    }

    baoThanhCong('Đã tạo tài khoản cho ' + hoTen + '. Gửi email và mật khẩu cho họ.');
    themLichSu('Đã tạo tài khoản cho ' + hoTen + '.', 'tai-khoan');
    dongFormTaoTaiKhoan();
    await taiDanhSachTaiKhoan();
  } finally {
    khoiPhuc();
  }
}

// =====================================================================
// PHẦN 2: DANH MỤC
// =====================================================================

async function taiDanhMuc(tenBang) {
  trangThai.danhMucDangXem = tenBang;
  const cauHinh = DANH_MUC[tenBang];

  document.getElementById('tieu-de-danh-muc').textContent = cauHinh.nhan;
  document.querySelectorAll('[data-dm]').forEach((b) => {
    const o = b.dataset.dm === tenBang;
    b.classList.toggle('dang-o', o);
    b.setAttribute('aria-selected', o ? 'true' : 'false');
  });

  const bang = document.getElementById('bang-danh-muc');
  // Tab danh mục đổi: dựng lại cột tích chọn cho tab này trước khi vẽ.
  khoiTaoChonDanhMuc();
  dongDangTai(bang, cauHinh.truong.length + 2, 'Đang tải ' + cauHinh.nhan.toLowerCase() + '...');

  const kq = await docDanhMuc(tenBang, { gomNgungDung: trangThai.gomNgungDung });
  if (!kq.ok) {
    baoLoi(kq.loi);
    dongTrong(bang, 3, 'Không tải được danh mục.');
    if (chonDanhMuc) chonDanhMuc.capNhatTatCa();
    return;
  }

  trangThai.danhMucDuLieu[tenBang] = kq.data;
  veBangDanhMuc();
}

function veBangDanhMuc() {
  const tenBang = trangThai.danhMucDangXem;
  const cauHinh = DANH_MUC[tenBang];
  const duLieu = trangThai.danhMucDuLieu[tenBang] || [];
  const bang = document.getElementById('bang-danh-muc');

  // Dựng lại phần đầu bảng theo danh mục đang xem
  const thead = bang.querySelector('thead');
  xoaCon(thead);
  const trDau = el('tr');
  for (const t of cauHinh.truong) {
    if (t.kieu === 'chon_khach_hang' || t.kieu === 'chon_tai_khoan' || t.kieu === 'chon_tai_xe' || t.kieu === 'chon') {
      trDau.appendChild(el('th', {}, t.nhan));
    } else {
      trDau.appendChild(el('th', {}, t.nhan));
    }
  }
  trDau.appendChild(el('th', {}, 'Trạng thái'));
  trDau.appendChild(el('th', { class: 'phai' }, 'Thao tác'));
  thead.appendChild(trDau);

  const tbody = bang.querySelector('tbody');
  xoaCon(tbody);
  if (chonDanhMuc) chonDanhMuc.sauKhiVeLai();

  if (duLieu.length === 0) {
    dongTrong(bang, cauHinh.truong.length + 2, 'Chưa có mục nào.');
    if (chonDanhMuc) chonDanhMuc.capNhatTatCa();
    return;
  }

  for (const muc of duLieu) {
    const tr = el('tr');
    if (!muc.active) tr.style.opacity = '0.6';

    for (const t of cauHinh.truong) {
      let hienThi = muc[t.ten];

      if (t.kieu === 'chon_khach_hang') {
        const kh = (trangThai.traCuu.khach_hang || []).find((x) => x.id === muc[t.ten]);
        hienThi = kh ? kh.ten : '';
      } else if (t.kieu === 'chon_tai_khoan') {
        const hs = trangThai.taiKhoanTaiXe.find((x) => x.id === muc[t.ten]);
        hienThi = hs ? hs.ho_ten : '';
      } else if (t.kieu === 'chon_tai_xe') {
        const tx = (trangThai.traCuu.tai_di_xe || []).find((x) => x.id === muc[t.ten]);
        hienThi = tx ? tx.ho_ten : '';
      }
      // Loại chuyến giờ tự tính theo xe, không còn cột mặc định của công trình.
      // Số km hiển thị kiểu Việt Nam: 12.5 -> 12,5 km;
      // dung tích thùng hiển thị m3.
      if (t.kieu === 'so' && hienThi !== null && hienThi !== undefined && hienThi !== '') {
        hienThi = String(hienThi).replace('.', ',') + (t.ten === 'cong_suat_m3' ? ' m3' : ' km');
      }

      tr.appendChild(o(t.nhan, hienThi || ''));
    }

    tr.appendChild(
      o('Trạng thái',
        el('span', {
          class: 'nhan-trang-thai ' + (muc.active ? 'nhan-trang-thai--chot' : 'nhan-trang-thai--ngung'),
        }, muc.active ? 'Đang dùng' : 'Ngừng dùng')
      )
    );

    const tdThaoTac = o('Thao tác', null, { class: 'phai' });
    const hangNut = el('div', { class: 'hang-nut', style: 'justify-content:flex-end;' });

    const nutSua = nutIcon('ico-sua', 'Sửa', { them: 'nut--nho' });
    nutSua.addEventListener('click', () => moFormDanhMuc(muc));
    hangNut.appendChild(nutSua);

    const nutNgung = nutIcon(
      muc.active ? 'ico-ngung' : 'ico-dung-lai',
      muc.active ? 'Ngừng dùng' : 'Dùng lại',
      { them: 'nut--nho' }
    );
    nutNgung.addEventListener('click', () => xuLyDoiTrangThaiDanhMuc(muc));
    hangNut.appendChild(nutNgung);

    if (coQuyen('xoaTatCa')) {
      const nutXoa = nutIcon('ico-xoa', 'Xóa', { them: 'nut--nho' });
      nutXoa.addEventListener('click', () => xuLyXoaDanhMuc(muc));
      hangNut.appendChild(nutXoa);
    }

    tdThaoTac.appendChild(hangNut);
    tr.appendChild(tdThaoTac);

    if (chonDanhMuc) chonDanhMuc.oChon(tr, muc, coQuyen('xoaTatCa'));
    tbody.appendChild(tr);
  }
  if (chonDanhMuc) chonDanhMuc.capNhatTatCa();
}

/**
 * Bộ tích chọn + "Xóa đã chọn" cho bảng danh mục. Danh mục đang xem đổi
 * từng tab (khách hàng, công trình, mác, tài xế, xe...) nên mỗi lần tải
 * tab, tạo lại bộ chọn cho bảng đó.
 */
let chonDanhMuc = null;
function khoiTaoChonDanhMuc() {
  const bang = document.getElementById('bang-danh-muc');
  if (chonDanhMuc) {
    // Đã có bộ chọn (lần tải tab sau): chỉ dọn trạng thái chọn cũ.
    chonDanhMuc.sauKhiVeLai();
    return;
  }
  if (!coQuyen('xoaTatCa')) return;

  const cauHinh = () => DANH_MUC[trangThai.danhMucDangXem];
  chonDanhMuc = taoChonXoa({
    bang,
    soCot: cauHinh().truong.length + 2,
    tenDonVi: 'ten',
    chayXoa: async (muc) => {
      const kq = await xoaDanhMuc(trangThai.danhMucDangXem, muc.id);
      if (!kq.ok) {
        baoLoi('Không xóa được "' + (muc[cauHinh().cotTen] || '') + '": ' + kq.loi);
        return false;
      }
      themLichSu('Đã xóa "' + (muc[cauHinh().cotTen] || '') + '".', 'danh-muc');
      return true;
    },
  });
  chonDanhMuc.capNhatSoCot();
  const khung = bang.closest('.khung-bang');
  (khung || bang.parentElement).before(chonDanhMuc.nut);
  (khung || bang.parentElement).before(chonDanhMuc.nutTatCa);
}

async function xuLyDoiTrangThaiDanhMuc(muc) {
  const cauHinh = DANH_MUC[trangThai.danhMucDangXem];
  const seNgung = muc.active;

  if (seNgung) {
    const dongY = await xacNhan({
      tieuDe: 'Ngừng dùng mục này?',
      noiDung:
        'Mục "' + (muc[cauHinh.cotTen] || '') + '" sẽ không hiện khi cấp hàng mới. ' +
        'Phiếu cũ vẫn giữ nguyên tên đã dùng.',
      chuNutDong: 'Ngừng dùng',
    });
    if (!dongY) return;
  }

  const kq = await doiTrangThaiDanhMuc(trangThai.danhMucDangXem, muc.id, !seNgung);
  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }
  await taiDanhMuc(trangThai.danhMucDangXem);
  themLichSu(seNgung ? 'Đã ngừng dùng.' : 'Đã dùng lại.', 'danh-muc');
  baoThanhCong(seNgung ? 'Đã ngừng dùng.' : 'Đã dùng lại.');
}

async function xuLyXoaDanhMuc(muc) {
  const tenBang = trangThai.danhMucDangXem;
  const cauHinh = DANH_MUC[tenBang];
  const ten = muc[cauHinh.cotTen] || '';

  const dongY = await xacNhan({
    tieuDe: 'Xóa ' + cauHinh.nhan.toLowerCase() + ' "' + ten + '"?',
    noiDung:
      'Mục sẽ bị xóa hẳn khỏi danh mục. Đơn và phiếu cũ vẫn giữ tên đã lưu. ' +
      'Không thể hoàn tác.',
    chuNutDong: 'Xóa',
    nguyHiem: true,
  });
  if (!dongY) return;

  const kq = await xoaDanhMuc(tenBang, muc.id);
  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }
  baoThanhCong('Đã xóa "' + ten + '".');
  themLichSu('Đã xóa "' + ten + '".', 'danh-muc');
  if (trangThai.dangSuaDanhMucId === muc.id) dongFormDanhMuc();
  await taiSanTatCaDanhMuc();
  await taiDanhMuc(tenBang);
}

function moFormDanhMuc(muc = null) {
  const tenBang = trangThai.danhMucDangXem;
  const cauHinh = DANH_MUC[tenBang];
  const khu = document.getElementById('khu-form-danh-muc');
  const khungTruong = document.getElementById('cac-truong-danh-muc');

  trangThai.dangSuaDanhMucId = muc ? muc.id : null;
  document.getElementById('tieu-de-form-danh-muc').textContent =
    muc ? 'Sửa: ' + (muc[cauHinh.cotTen] || '') : 'Thêm ' + cauHinh.nhan.toLowerCase() + ' mới';

  xoaCon(khungTruong);

  for (const t of cauHinh.truong) {
    const khoi = el('div', { class: 'truong' });
    const idO = 'dm-' + t.ten;

    const nhan = el('label', { class: 'nhan', for: idO });
    nhan.appendChild(document.createTextNode(t.nhan));
    if (t.batBuoc) nhan.appendChild(el('span', { class: 'bat-buoc' }, '*'));
    khoi.appendChild(nhan);

    let o;

    if (t.kieu === 'chon_khach_hang') {
      o = el('select', { class: 'o-chon', id: idO });
      o.appendChild(el('option', { value: '' }, '— Chọn khách hàng —'));
      for (const kh of trangThai.traCuu.khach_hang || []) {
        const opt = el('option', { value: kh.id }, kh.ten);
        if (muc && muc[t.ten] === kh.id) opt.selected = true;
        o.appendChild(opt);
      }
    } else if (t.kieu === 'chon_tai_khoan') {
      o = el('select', { class: 'o-chon', id: idO });
      o.appendChild(el('option', { value: '' }, '— Không gắn tài khoản —'));
      for (const hs of trangThai.taiKhoanTaiXe) {
        const opt = el('option', { value: hs.id }, hs.ho_ten);
        if (muc && muc[t.ten] === hs.id) opt.selected = true;
        o.appendChild(opt);
      }
      if (trangThai.taiKhoanTaiXe.length === 0) {
        o.appendChild(el('option', { value: '', disabled: 'disabled' }, '(chưa có tài khoản vai trò tài xế)'));
      }
    } else if (t.kieu === 'chon_tai_xe') {
      o = el('select', { class: 'o-chon', id: idO });
      o.appendChild(el('option', { value: '' }, '— Không gắn —'));
      for (const tx of trangThai.traCuu.tai_di_xe || []) {
        const opt = el('option', { value: tx.id }, tx.ho_ten);
        if (muc && muc[t.ten] === tx.id) opt.selected = true;
        o.appendChild(opt);
      }
    } else if (t.kieu === 'chon') {
      //Dropdown chọn cố định (ví dụ loại chuyến: lớn / nhỏ / chưa phân loại).
      o = el('select', { class: 'o-chon', id: idO });
      for (const lc of t.luaChon || []) {
        const opt = el('option', { value: lc.giaTri }, lc.nhan);
        if ((muc && muc[t.ten] || '') === lc.giaTri) opt.selected = true;
        o.appendChild(opt);
      }
    } else if (t.kieu === 'so') {
      // Ô số km: chỉ nhận số, cho phép dấu phẩy hoặc dấu chấm thập phân.
      o = el('input', {
        class: 'o-nhap o-nhap--so',
        id: idO,
        type: 'text',
        inputmode: 'decimal',
        placeholder: t.goiY || '',
        autocomplete: 'off',
      });
      if (muc && muc[t.ten] !== null && muc[t.ten] !== undefined) {
        // 12.5 từ database -> hiển thị "12,5" cho quen mắt.
        o.value = String(muc[t.ten]).replace('.', ',');
      }
    } else {
      o = el('input', {
        class: 'o-nhap',
        id: idO,
        type: t.kieu === 'tel' ? 'tel' : 'text',
        placeholder: t.goiY || '',
        autocomplete: 'off',
      });
      if (muc && muc[t.ten] !== null && muc[t.ten] !== undefined) o.value = muc[t.ten];
    }

    khoi.appendChild(o);
    khoi.appendChild(el('p', { class: 'loi-truong', id: 'loi-' + idO, hidden: 'hidden' }));
    khungTruong.appendChild(khoi);
  }

  document.getElementById('loi-danh-muc').hidden = true;
  khu.hidden = false;
  khu.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const oDau = khungTruong.querySelector('input, select');
  if (oDau) oDau.focus();
}

function dongFormDanhMuc() {
  document.getElementById('khu-form-danh-muc').hidden = true;
  trangThai.dangSuaDanhMucId = null;
}

async function xuLyLuuDanhMuc(suKien) {
  suKien.preventDefault();

  const tenBang = trangThai.danhMucDangXem;
  const cauHinh = DANH_MUC[tenBang];
  const nut = document.getElementById('nut-luu-danh-muc');
  const hopLoi = document.getElementById('loi-danh-muc');

  hopLoi.hidden = true;
  const duLieu = {};
  let hopLe = true;

  for (const t of cauHinh.truong) {
    const o = document.getElementById('dm-' + t.ten);
    if (!o) continue;
    const giaTri = o.value.trim();
    hienLoiTruong('loi-dm-' + t.ten, '');

    if (t.batBuoc && !giaTri) {
      hienLoiTruong('loi-dm-' + t.ten, 'Chưa nhập "' + t.nhan + '". Ô này bắt buộc.');
      hopLe = false;
      continue;
    }
    // Ô số km: kiểm tra sớm tại chỗ để người dùng thấy lỗi ngay dưới ô.
    if (t.kieu === 'so' && giaTri !== '') {
      const n = docSo(giaTri);
      if (!Number.isFinite(n) || n < 0) {
        hienLoiTruong('loi-dm-' + t.ten, '"' + t.nhan + '" phải là số km, ví dụ 12,5.');
        hopLe = false;
        continue;
      }
    }
    duLieu[t.ten] = giaTri;
  }

  if (!hopLe) return;

  const khoiPhuc = dangLuu(nut, 'Đang lưu...');
  try {
    const kq = trangThai.dangSuaDanhMucId
      ? await suaDanhMuc(tenBang, trangThai.dangSuaDanhMucId, duLieu)
      : await themDanhMuc(tenBang, duLieu);

    if (!kq.ok) {
      hopLoi.textContent = kq.loi;
      hopLoi.hidden = false;
      return;
    }

    themLichSu(trangThai.dangSuaDanhMucId ? 'Đã lưu thay đổi.' : 'Đã thêm mới.', 'danh-muc');
    baoThanhCong(trangThai.dangSuaDanhMucId ? 'Đã lưu thay đổi.' : 'Đã thêm mới.');
    dongFormDanhMuc();
    // Tải lại cả bộ tra cứu: mục vừa thêm phải chọn được ngay ở form khác
    await taiSanTatCaDanhMuc();
    await taiDanhMuc(tenBang);
  } finally {
    khoiPhuc();
  }
}

// =====================================================================
// PHẦN 3: MÃ MÁY
// =====================================================================

const KHOA_SO_MA_MAY = 'tsgtnt.so_ma_may';

function docSoMaMay() {
  try {
    return JSON.parse(luuTru.doc(KHOA_SO_MA_MAY) || '[]');
  } catch {
    return [];
  }
}

function ghiSoMaMay(ds) {
  try {
    if (!luuTru.ghi(KHOA_SO_MA_MAY, JSON.stringify(ds))) {
      baoLoi('Trình duyệt chặn lưu trữ. Không ghi được sổ mã máy.');
    }
  } catch {
    baoLoi('Trình duyệt chặn lưu trữ. Không ghi được sổ mã máy.');
  }
}

function napMaMay() {
  const o = document.getElementById('o-ma-may');
  const hienTai = docMaMay();
  o.value = hienTai || '';

  const canhBao = document.getElementById('canh-bao-ma-may');
  if (!hienTai) {
    canhBao.hidden = false;
    canhBao.textContent =
      'Máy này chưa có mã. Chưa đặt mã thì không cấp hàng được — phiếu sẽ không có số.';
  } else {
    canhBao.hidden = true;
  }

  veSoMaMay();
}

function veSoMaMay() {
  const bang = document.getElementById('bang-ma-may');
  const tbody = bang.querySelector('tbody');
  xoaCon(tbody);
  khoiTaoChonMaMay();
  if (chonMaMay) chonMaMay.sauKhiVeLai();

  const ds = docSoMaMay();
  const hienTai = docMaMay();

  if (ds.length === 0) {
    dongTrong(bang, 3, 'Chưa ghi mã máy nào.');
    if (chonMaMay) chonMaMay.capNhatTatCa();
    return;
  }

  for (let i = 0; i < ds.length; i++) {
    const muc = ds[i];
    const tr = el('tr');

    const tdMa = o('Mã');
    tdMa.appendChild(el('strong', {}, muc.ma));
    if (muc.ma === hienTai) {
      tdMa.appendChild(document.createTextNode(' '));
      tdMa.appendChild(el('span', { class: 'nhan-trang-thai nhan-trang-thai--chot' }, 'máy này'));
    }
    tr.appendChild(tdMa);

    tr.appendChild(o('Máy / người dùng', muc.ten || ''));

    const tdNut = o('Thao tác', null, { class: 'phai' });
    const nutXoa = nutIcon('ico-xoa', 'Xóa', { them: 'nut--nho' });
    nutXoa.addEventListener('click', () => {
      const dsMoi = docSoMaMay().filter((_, j) => j !== i);
      ghiSoMaMay(dsMoi);
      veSoMaMay();
    });
    tdNut.appendChild(nutXoa);
    tr.appendChild(tdNut);

    if (chonMaMay) chonMaMay.oChon(tr, muc, muc.ma !== hienTai);
    tbody.appendChild(tr);
  }
  if (chonMaMay) chonMaMay.capNhatTatCa();
}

/**
 * Bộ tích chọn + "Xóa đã chọn" cho sổ mã máy. Mã máy đang dùng của máy
 * này không tích được (xóa là mất khả năng cấp hàng của chính máy).
 * Mục đích lưu trong tenDonVi để hộp thoại xác nhận hiện cho rõ.
 */
let chonMaMay = null;
function khoiTaoChonMaMay() {
  const bang = document.getElementById('bang-ma-may');
  if (chonMaMay || !coQuyen('quanLyTaiKhoan')) return;
  chonMaMay = taoChonXoa({
    bang,
    soCot: 3,
    tenDonVi: 'ma',
    chayXoa: async (muc) => {
      // Xóa theo mã: đọc lại sổ mới nhất, bỏ các dòng trùng mã này.
      const dsMoi = docSoMaMay().filter((x) => x.ma !== muc.ma);
      ghiSoMaMay(dsMoi);
      return true;
    },
  });
  chonMaMay.capNhatSoCot();
  const khung = bang.closest('.khung-bang');
  (khung || bang.parentElement).before(chonMaMay.nut);
  (khung || bang.parentElement).before(chonMaMay.nutTatCa);
}

function xuLyLuuMaMay() {
  const o = document.getElementById('o-ma-may');
  const kq = luuMaMay(o.value);

  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }
  baoThanhCong('Đã lưu mã máy ' + o.value.trim().toUpperCase() + ' cho máy này.');
  napMaMay();
}

function xuLyThemMaMay() {
  const oMa = document.getElementById('so-ma-may-moi');
  const oTen = document.getElementById('ten-ma-may-moi');

  const ma = oMa.value.trim().toUpperCase();
  const ten = oTen.value.trim();

  if (!/^[A-Z]$/.test(ma)) {
    baoLoi('Mã máy phải là một chữ cái A–Z.');
    return;
  }

  const ds = docSoMaMay();
  if (ds.some((m) => m.ma === ma)) {
    baoLoi('Mã ' + ma + ' đã có trong sổ. Mỗi máy phải một chữ khác nhau.');
    return;
  }

  ds.push({ ma, ten });
  ds.sort((a, b) => a.ma.localeCompare(b.ma));
  ghiSoMaMay(ds);

  oMa.value = '';
  oTen.value = '';
  veSoMaMay();
  baoThanhCong('Đã ghi mã ' + ma + ' vào sổ.');
}

// =====================================================================
// PHẦN 4: LỊCH SỬ THAO TÁC
//
// Gồm thao tác trên phiếu, đơn hàng, tài khoản và danh mục (trigger
// trong database ghi tự động). Đơn đã hủy KHÔNG hiện ở danh sách Đơn hàng
// mà nằm ở đây, kèm nút Khôi phục để trả đơn về trạng thái Mới.
// =====================================================================

const SO_COT_LICH_SU = 6;

const NHAN_HANH_DONG = {
  tao: 'Tạo',
  sua: 'Sửa',
  huy: 'Hủy',
  khoi_phuc: 'Khôi phục',
  xoa: 'Xóa',
  bo_sung: 'Bổ sung',
  danh_muc: 'Danh mục',
};

const NHAN_BANG = {
  phieu: 'Phiếu',
  don_hang: 'Đơn hàng',
  profiles: 'Tài khoản',
  khach_hang: 'Khách hàng',
  cong_trinh: 'Công trình',
  tai_di_xe: 'Tài xế',
  xe: 'Xe',
  mac_be_tong: 'Mác bê tông',
};

/** Bản ghi mới nhất hay cũ nhất tùy hành động: hủy dùng bản trước, còn lại dùng bản sau. */
function banGhiCuaDong(dong) {
  const sau = dong.gia_tri_sau || {};
  const truoc = dong.gia_tri_truoc || {};
  const laXoa = dong.hanh_dong === 'huy' || !dong.gia_tri_sau;
  return laXoa && Object.keys(truoc).length ? truoc : sau;
}

function moTaDoiTuong(dong) {
  const b = banGhiCuaDong(dong);
  const nhan = NHAN_BANG[dong.bang] || dong.bang;
  if (dong.bang === 'don_hang' && b.so_don) return 'Đơn ' + b.so_don;
  if (dong.bang === 'phieu' && b.so_phieu) return 'Phiếu ' + b.so_phieu;
  if (dong.bang === 'profiles' && b.ho_ten) return 'Tài khoản ' + b.ho_ten;
  return nhan;
}

/** Nội dung ngắn gọn để hiểu thao tác này là gì, không cần mở dữ liệu gốc. */
function moTaChiTiet(dong) {
  const b = banGhiCuaDong(dong);
  const phan = [];

  if (dong.bang === 'don_hang') {
    if (b.khach_hang_ten) phan.push(b.khach_hang_ten);
    if (b.cong_trinh_ten) phan.push(b.cong_trinh_ten);
    if (b.khoi_luong) phan.push('KL ' + soVN(b.khoi_luong) + ' ' + (b.don_vi || 'm3'));
    if (b.ngay_giao) phan.push('giao ' + ngayVN(b.ngay_giao));
  } else if (dong.bang === 'phieu') {
    if (b.khach_hang_ten) phan.push(b.khach_hang_ten);
    if (b.luong_xuat) phan.push('KL ' + soVN(b.luong_xuat) + ' ' + (b.don_vi || 'm3'));
  } else if (dong.bang === 'profiles') {
    if (b.email) phan.push(b.email);
    if (b.vai_tro) phan.push((QUYEN[b.vai_tro] && QUYEN[b.vai_tro].ten) || b.vai_tro);
    if (b.active === false) phan.push('ngừng dùng');
  } else if (b.ten || b.ho_ten || b.bien_so || b.ten_mac) {
    phan.push(b.ten || b.ho_ten || b.bien_so || b.ten_mac);
  }

  if (dong.ly_do && dong.hanh_dong === 'huy') phan.push('Lý do: ' + dong.ly_do);
  return phan.filter(Boolean).join(' · ');
}

async function taiNhatKy() {
  const bang = document.getElementById('bang-nhat-ky');
  dongDangTai(bang, SO_COT_LICH_SU, 'Đang tải lịch sử thao tác...');
  khoiTaoChonNhatKy();
  if (chonNhatKy) chonNhatKy.sauKhiVeLai();

  // Tải kèm danh sách đơn (gồm cả đơn hủy) để biết đơn nào còn hủy
  // thì mới hiện nút Khôi phục.
  const [kq, kqDon] = await Promise.all([
    docNhatKy({ gioiHan: 300 }),
    docDanhSachDonHang({ gomHuy: true, gioiHan: 500 }),
  ]);

  if (!kq.ok) {
    baoLoi(kq.loi);
    dongTrong(bang, SO_COT_LICH_SU, 'Không tải được lịch sử thao tác.');
    if (chonNhatKy) chonNhatKy.capNhatTatCa();
    return;
  }

  const donTheoId = new Map();
  if (kqDon.ok) {
    for (const d of kqDon.data || []) donTheoId.set(d.id, d);
  }

  const tbody = bang.querySelector('tbody');
  xoaCon(tbody);

  if (!kq.data || kq.data.length === 0) {
    dongTrong(bang, SO_COT_LICH_SU, 'Chưa có thao tác nào được ghi.');
    if (chonNhatKy) chonNhatKy.capNhatTatCa();
    return;
  }

  // Chỉ dòng hủy MỚI NHẤT của mỗi đơn còn đang hủy mới có nút Khôi phục.
  const daGapDonHuy = new Set();

  for (const dong of kq.data) {
    const tr = el('tr');
    tr.appendChild(o('Thời điểm', gioPhutVN(dong.luc), { class: 'chu-nho' }));
    tr.appendChild(o('Người thực hiện', dong.nguoi_ten || '(không rõ)'));
    tr.appendChild(
      o('Hành động', NHAN_HANH_DONG[dong.hanh_dong] || dong.hanh_dong)
    );
    tr.appendChild(o('Đối tượng', moTaDoiTuong(dong)));
    tr.appendChild(o('Chi tiết', moTaChiTiet(dong), { class: 'chu-mo chu-nho' }));

    const tdThaoTac = o('Thao tác');
    const don = donTheoId.get(dong.ban_ghi_id);
    const laDongHuyDon =
      dong.bang === 'don_hang' &&
      (dong.hanh_dong === 'huy' || dong.hanh_dong === 'xoa') &&
      don &&
      (don.trang_thai === 'huy' || don.trang_thai === 'xoa');

    if (laDongHuyDon && !daGapDonHuy.has(dong.ban_ghi_id)) {
      daGapDonHuy.add(dong.ban_ghi_id);
      const hangNut = el('div', { class: 'hang-nut' });
      const nhan = don.trang_thai === 'xoa' ? 'Xóa' : 'Hủy';
      const nut = nutIcon('ico-quay-lai', 'Khôi phục đơn ' + (don.so_don || ''), {
        them: 'nut--nho',
      });
      nut.title = 'Khôi phục đơn ' + (don.so_don || '') + ' đã ' + nhan.toLowerCase();
      nut.addEventListener('click', () => khoiPhucDon(don));
      hangNut.appendChild(nut);

      if (coQuyen('xoaTatCa')) {
        const nutXoa = nutIcon('ico-xoa', 'Xóa đơn ' + (don.so_don || ''), { them: 'nut--nho' });
        nutXoa.addEventListener('click', () => xoaDonTrongLichSu(don));
        hangNut.appendChild(nutXoa);
      }
      tdThaoTac.appendChild(hangNut);
    }
    tr.appendChild(tdThaoTac);

    // Mọi dòng đều tích được: "Xóa đã chọn" chỉ xóa các dòng LOG này,
    // dữ liệu gốc (đơn, phiếu) giữ nguyên hoàn toàn.
    if (chonNhatKy) {
      chonNhatKy.oChon(tr, dong, coQuyen('xoaTatCa'));
    }
    tbody.appendChild(tr);
  }
  if (chonNhatKy) chonNhatKy.capNhatTatCa();
}

/**
 * Bộ tích chọn + "Xóa đã chọn" cho bảng Lịch sử thao tác: XÓA DÒNG LOG
 * TRONG BẢNG NÀY. Không đụng dữ liệu gốc — đơn, phiếu vẫn còn nguyên.
 */
let chonNhatKy = null;
function khoiTaoChonNhatKy() {
  const bang = document.getElementById('bang-nhat-ky');
  if (chonNhatKy || !coQuyen('xoaTatCa')) return;
  chonNhatKy = taoChonXoa({
    bang,
    soCot: SO_COT_LICH_SU,
    tenDonVi: 'nguoi_ten',
    // Xóa ở đây CHỈ xóa dòng log trong bảng — ghi rõ cho người dùng yên tâm.
    chuNgo: {
      da: 'dòng',
      so: 'dòng',
      noiDung:
        'Chỉ xóa các dòng thông báo này khỏi lịch sử. ' +
        'Đơn hàng, phiếu và dữ liệu gốc KHÔNG bị ảnh hưởng. Không thể hoàn tác.',
    },
    chayXoa: async (dong) => {
      const kq = await xoaDongNhatKy(dong.id);
      if (!kq.ok) {
        baoLoi('Không xóa được dòng lịch sử: ' + kq.loi);
        return false;
      }
      return true;
    },
    // Xóa xong vẽ lại bảng một lần (thay vì mỗi dòng gọi lại).
    sauKhiXoa: async () => { await taiNhatKy(); },
  });
  chonNhatKy.capNhatSoCot();
  const khung = bang.closest('.khung-bang');
  (khung || bang.parentElement).before(chonNhatKy.nut);
  (khung || bang.parentElement).before(chonNhatKy.nutTatCa);
}

/**
 * XÓA đơn ngay trong Lịch sử thao tác = xóa luôn các chuyến của nó, giống
 * hệt trang Đơn hàng. Đừng để hai chỗ hiểu khác nhau: ở đây mà chỉ đánh
 * dấu đơn thì chuyến vẫn còn trong Dữ liệu chuyến và Báo cáo, thành chuyến
 * mồ côi của một đơn đã biến khỏi mọi danh sách.
 *
 * ĐƠN được đánh dấu đã xóa (trang_thai = 'xoa'), khôi phục được; CHUYẾN
 * thì xóa hẳn, không khôi phục lại được — nói rõ ngay trong hộp thoại.
 */
async function xoaDonTrongLichSu(don, { khongHoi = false } = {}) {
  // Đọc chuyến trước để nói đúng con số.
  const kqChuyen = await docPhieuCuaDonHang(don.id);
  const dsChuyen = kqChuyen.ok ? (kqChuyen.data || []) : [];
  const soChuyen = dsChuyen.length;

  if (!khongHoi) {
    const dongY = await xacNhan({
      tieuDe: 'Xóa đơn ' + (don.so_don || '') + '?',
      noiDung: soChuyen
        ? 'Đơn này đã cấp ' + soVN(soChuyen) + ' chuyến. Xóa đơn sẽ XÓA LUÔN ' +
          soVN(soChuyen) + ' chuyến đó: chúng biến khỏi Dữ liệu chuyến và Báo cáo, ' +
          'không in lại được. ' +
          'ĐƠN khôi phục được trong Lịch sử thao tác, nhưng các chuyến đã xóa thì KHÔNG khôi phục lại được.'
        : 'Đơn sẽ được đánh dấu đã xóa, khôi phục lại được. Đơn chưa có chuyến nào.',
      chuNutDong: soChuyen ? 'Tôi hiểu, xóa cả chuyến' : 'Xóa đơn',
      nguyHiem: true,
    });
    if (!dongY) return;
  }

  // 1. Xóa chuyến trước, rồi mới đến đơn (đảo lại thì don_hang_id bị set
  // null và chuyến thành mồ côi).
  let daXoaChuyen = 0;
  for (const p of dsChuyen) {
    const kq = await xoaPhieu(p.id);
    if (kq.ok) daXoaChuyen += 1;
    else break;
  }
  if (dsChuyen.length && daXoaChuyen < dsChuyen.length) {
    baoLoi(
      'Đã xóa ' + soVN(daXoaChuyen) + '/' + soVN(dsChuyen) +
        ' chuyến của đơn ' + (don.so_don || '') +
        ', nhưng phải dừng ở đây (có thể thiếu quyền xóa phiếu). ' +
        'Đơn chưa bị xóa.'
    );
  }

  // 2. Đánh dấu đơn đã xóa.
  const kqDon = await xoaDonHang(don.id);
  if (!kqDon.ok) {
    baoLoi(
      daXoaChuyen
        ? 'Đã xóa ' + soVN(daXoaChuyen) + ' chuyến nhưng không đánh dấu được đơn đã xóa: ' + kqDon.loi
        : 'Không xóa được đơn: ' + kqDon.loi
    );
    await taiNhatKy();
    return;
  }

  // Dữ liệu chuyến / Báo cáo đang mở ở tab khác phải đọc lại.
  baoDonVuaXoa(don.id);
  baoThanhCong(
    daXoaChuyen
      ? 'Đã xóa đơn ' + (don.so_don || '') + ' và ' + soVN(daXoaChuyen) + ' chuyến.'
      : 'Đã xóa đơn ' + (don.so_don || '') + '. Khôi phục được trong Lịch sử thao tác.'
  );
  await taiNhatKy();
}


/** Trả đơn đã hủy về trạng thái Mới (ban đầu). */
async function khoiPhucDon(don) {
  const dongY = await xacNhan({
    tieuDe: 'Khôi phục đơn ' + (don.so_don || ''),
    noiDung: 'Đơn trở về trạng thái Mới và dùng lại được để cấp hàng.',
    chuNutDong: 'Khôi phục',
  });
  if (!dongY) return;

  const kq = await khoiPhucDonHang(don.id);
  if (!kq.ok) {
    baoLoi('Không khôi phục được đơn: ' + kq.loi);
    return;
  }

  baoThanhCong('Đã khôi phục đơn ' + (kq.data?.so_don || don.so_don || '') + '.');
  await taiNhatKy();
}

// =====================================================================
// GẮN SỰ KIỆN
// =====================================================================

function ganSuKien() {
  // Tab chính
  document.querySelectorAll('[data-tab]').forEach((b) => {
    b.addEventListener('click', () => chuyenTab(b.dataset.tab));
  });

  // Tài khoản
  document.getElementById('nut-mo-tao-tai-khoan').addEventListener('click', moFormTaoTaiKhoan);
  document.getElementById('nut-dong-tao-tai-khoan').addEventListener('click', dongFormTaoTaiKhoan);
  document.getElementById('nut-huy-tao-tai-khoan').addEventListener('click', dongFormTaoTaiKhoan);
  document.getElementById('form-tao-tai-khoan').addEventListener('submit', xuLyTaoTaiKhoan);

  // Danh mục
  document.querySelectorAll('[data-dm]').forEach((b) => {
    b.addEventListener('click', () => {
      dongFormDanhMuc();
      taiDanhMuc(b.dataset.dm);
    });
  });

  document.getElementById('hien-ngung-dung').addEventListener('change', (e) => {
    trangThai.gomNgungDung = e.target.checked;
    taiDanhMuc(trangThai.danhMucDangXem);
  });

  document.getElementById('nut-mo-them-danh-muc').addEventListener('click', () => moFormDanhMuc(null));
  document.getElementById('nut-dong-form-danh-muc').addEventListener('click', dongFormDanhMuc);
  document.getElementById('nut-huy-danh-muc').addEventListener('click', dongFormDanhMuc);
  document.getElementById('form-danh-muc').addEventListener('submit', xuLyLuuDanhMuc);

  // Mã máy
  document.getElementById('nut-luu-ma-may').addEventListener('click', xuLyLuuMaMay);
  document.getElementById('nut-them-ma-may').addEventListener('click', xuLyThemMaMay);

  // Chữ ký
  document.getElementById('canvas-chu-ky').addEventListener('pointerdown', () => {
    const goiY = document.getElementById('goi-y-chu-ky');
    if (goiY) goiY.hidden = true;
  });
  document.getElementById('nut-xoa-chu-ky').addEventListener('click', () => {
    trangThai.chuKy?.xoa();
    const goiY = document.getElementById('goi-y-chu-ky');
    if (goiY) goiY.hidden = false;
  });
  document.getElementById('nut-luu-chu-ky').addEventListener('click', luuChuKy);

  // Lịch sử thao tác
  document.getElementById('nut-tai-lai-nhat-ky').addEventListener('click', taiNhatKy);

  // Kiểm tra cài đặt database
  document.getElementById('nut-kiem-tra-db').addEventListener('click', () => kiemTraCaiDat());
}

// ---------------------------------------------------------------------
khoiDong();
batNutLenDauTrang();

