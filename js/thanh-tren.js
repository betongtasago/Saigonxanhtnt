// =====================================================================
// js/thanh-tren.js
// Dựng thanh trên cùng: tên công ty, menu theo quyền, tên người dùng,
// nút đăng xuất.
//
// Menu được LỌC THEO QUYỀN: tài xế không thấy mục Quản trị, kế toán
// không thấy mục Cấp hàng. Nhưng đây chỉ là ẩn cho gọn mắt — RLS trong
// database mới là thứ thật sự chặn.
// =====================================================================

import { layPhien, layQuyen, dangXuat, theoDoiPhien, laDangChuDongThoat, laQuanTri } from './auth.js';
import { el, danhDauMenu, thongBao, nutIcon, docLichSu, xoaLichSu, xacNhan, gioPhutVN } from './ui.js';
import { MA_MAY_MAC_DINH, TEN_CONG_TY, LOGO_PHIEU } from './config.js';
import { batDauDongBoTuDong, soPhieuChoGui, dayHangDoi } from './offline.js';
import { coTheCaiDat, caiDatUngDung } from './pwa.js';
import { luuTru } from './nen-tang.js';

// Phiên bản hiển thị ở chân trang — giữ khớp với "version" trong package.json.
const PHIEN_BAN = '0.3.2 Pro';

// ---------------------------------------------------------------------
// Định nghĩa menu. quyenCanCo = null nghĩa là ai đăng nhập cũng thấy.
// ---------------------------------------------------------------------
const MENU = [
  // Cấp hàng không còn mục riêng: lập phiếu ngay trong trang Đơn hàng,
  // bấm số đơn hoặc tên công ty để mở khu cấp hàng.
  { trang: 'don-hang.html', nhan: 'Đơn hàng', quyenCanCo: 'xemDonHang' },
  // Tổng hợp chuyến của tất cả tài xế nhà máy — chỉ vai trò xem được
  // tất cả phiếu mới thấy. Tài xế vẫn xem phiếu của mình ở trang Báo cáo.
  { trang: 'du-lieu-chuyen.html', nhan: 'Dữ liệu chuyến', quyenCanCo: 'xemTatCaPhieu' },
  // Công trình - địa điểm - số km: ai cũng xem được, chỉ người quản lý sửa.
  { trang: 'cong-trinh.html', nhan: 'Công trình', quyenCanCo: null },
  { trang: 'cong-ty.html', nhan: 'Công ty', quyenCanCo: 'quanLyDanhMuc' },
  { trang: 'bao-cao.html', nhan: 'Báo cáo', quyenCanCo: null },
  { trang: 'quan-tri.html', nhan: 'Quản trị', quyenCanCo: 'quanLyDanhMuc' },
];

/**
 * Dựng thanh trên và gắn vào đầu <body>.
 * Gọi sau khi đã có phiên (batBuocDangNhap / batBuocQuyen).
 */
export function dungThanhTren({ tieuDePhu = '' } = {}) {
  const phien = layPhien();
  const quyen = layQuyen();
  if (!phien) return;

  const thanh = el('header', { class: 'thanh-tren' });

  // --- Logo + tên ứng dụng + tên người dùng ---
  // Dùng đúng ảnh logo in trên phiếu (LOGO_PHIEU) để thương hiệu trên màn
  // hình và trên chứng từ giấy là một.
  const thuongHieu = el('div', { class: 'thanh-tren__thuong-hieu' });
  if (LOGO_PHIEU) {
    // Bấm vào logo/mùng thương hiệu -> về trang chủ (Đơn hàng).
    const lienKet = el(
      'a',
      { class: 'thanh-tren__logo-lien-ket', href: 'don-hang.html', title: 'Về trang chủ' },
      el('img', { class: 'thanh-tren__logo', src: LOGO_PHIEU, alt: 'TSG-TNT' })
    );
    // Logo thiếu file thì ẩn đi thay vì hiện biểu tượng ảnh hỏng.
    const anh = lienKet.firstChild;
    anh.addEventListener('error', () => { lienKet.hidden = true; });
    thuongHieu.appendChild(lienKet);
  }

  const khoiTen = el('div', { class: 'thanh-tren__ten' });
  // Tên hiển thị = TIÊU ĐỀ NỘI DUNG đang mở: lấy từ thẻ h1 của trang
  // (ví dụ "Đơn hàng", "Báo cáo ngày", "Quản trị"...). Trang nào chưa có
  // h1 thì giữ tên chung "Cấp hàng bê tông".
  const h1 = document.querySelector('h1');
  khoiTen.appendChild(el(
    'span',
    { class: 'thanh-tren__ten-chinh' },
    h1 ? h1.textContent.trim() : 'Cấp hàng bê tông'
  ));
  const phu = el('small');
  phu.textContent = phien.profile.ho_ten + ' · ' + quyen.ten + (tieuDePhu ? ' · ' + tieuDePhu : '');
  khoiTen.appendChild(phu);
  thuongHieu.appendChild(khoiTen);
  thanh.appendChild(thuongHieu);

  // --- Menu ---
  const menu = el('nav', { class: 'menu', 'aria-label': 'Điều hướng chính' });
  for (const muc of MENU) {
    if (muc.quyenCanCo && !quyen[muc.quyenCanCo]) continue;
    const a = el('a', { href: muc.trang, 'data-trang': muc.trang }, muc.nhan);
    menu.appendChild(a);
  }
  thanh.appendChild(menu);

  // --- Phiếu chờ gửi: hiện số phiếu đang chờ ở mọi trang, bấm để gửi ngay ---
  const nutChoGui = nutIcon('ico-gui', 'Phiếu chờ gửi', {
    loai: 'nut--vien',
    them: 'thanh-tren__cho-gui',
  });
  const chamChoGui = el('span', { class: 'cham-cho-gui', hidden: true });
  nutChoGui.appendChild(chamChoGui);

  const capNhatChoGui = () => {
    const so = soPhieuChoGui();
    chamChoGui.hidden = so === 0;
    chamChoGui.textContent = so > 99 ? '99+' : String(so);
    nutChoGui.hidden = so === 0;
    const nhan = so > 0
      ? 'Phiếu chờ gửi: ' + so + '. Bấm để gửi ngay.'
      : 'Phiếu chờ gửi';
    nutChoGui.title = nhan;
    nutChoGui.setAttribute('aria-label', nhan);
  };
  nutChoGui.addEventListener('click', async () => {
    if (nutChoGui.disabled) return;
    nutChoGui.disabled = true;
    try {
      const kq = await dayHangDoi({ maMacDinh: MA_MAY_MAC_DINH });
      if (kq.daGui > 0) {
        thongBao('Đã gửi ' + kq.daGui + ' phiếu đang chờ.', 'thanh-cong');
      } else if (kq.conLai > 0) {
        thongBao(
          'Còn ' + kq.conLai + ' phiếu chưa gửi được: ' + (kq.loi || 'chưa có mạng') + '.',
          'canh-bao', 6000
        );
      } else {
        thongBao('Không còn phiếu chờ gửi.', 'thanh-cong');
      }
    } finally {
      nutChoGui.disabled = false;
      capNhatChoGui();
    }
  });
  window.addEventListener('tsgtnt:hang-doi-moi', capNhatChoGui);
  window.addEventListener('tsgtnt:da-gui-hang-doi', capNhatChoGui);
  window.addEventListener('storage', (suKien) => {
    if (!suKien || suKien.key === 'tsgtnt.hang_doi') capNhatChoGui();
  });
  capNhatChoGui();
  thanh.appendChild(nutChoGui);

  // --- Cài ứng dụng (PWA): chỉ hiện khi trình duyệt cho cài ---
  const nutCaiDat = nutIcon('ico-xuat', 'Cài đặt ứng dụng', {
    loai: 'nut--vien',
    them: 'thanh-tren__cai-dat',
  });
  nutCaiDat.hidden = true;
  const capNhatNutCai = () => { nutCaiDat.hidden = !coTheCaiDat(); };
  nutCaiDat.addEventListener('click', async () => {
    const kq = await caiDatUngDung();
    if (!kq.ok) thongBao(kq.loi || 'Chưa cài được ứng dụng.', 'canh-bao');
    capNhatNutCai();
  });
  window.addEventListener('tsgtnt:co-the-cai-dat', capNhatNutCai);
  window.addEventListener('tsgtnt:da-cai-dat', capNhatNutCai);
  capNhatNutCai();
  thanh.appendChild(nutCaiDat);

  // --- Nút thông báo: nhấp nháy khi có thao tác mới, bấm vào xem lịch sử ---
  // (js/ui.js ghi lịch sử vào localStorage; js/trang-*.js gọi themLichSu
  //  sau mỗi hành động.) Số dòng chưa đọc lưu ở 'tsgtnt.lich_su_da_doc'.
  const nutThongBao = nutIcon('ico-chuong', 'Thông báo', {
    loai: 'nut--vien',
    them: 'thanh-tren__thong-bao',
  });
  nutThongBao.appendChild(el('span', { class: 'cham-nhac-nho', hidden: true }));
  nutThongBao.addEventListener('click', () => {
    moLichSuThaoTac(nutThongBao);
  });
  thanh.appendChild(nutThongBao);
  capNhatChamNhatKy(nutThongBao);

  // --- Đăng xuất: nút icon, rê chuột vào hiện chữ "Đăng xuất" ---
  const nutThoat = nutIcon('ico-dang-xuat', 'Đăng xuất', {
    loai: 'nut--vien',
    them: 'thanh-tren__thoat',
  });
  nutThoat.addEventListener('click', async () => {
    nutThoat.disabled = true;
    await dangXuat();
  });
  thanh.appendChild(nutThoat);

  document.body.insertBefore(thanh, document.body.firstChild);
  document.body.appendChild(dungChanTrang());
  danhDauMenu();

  // Tự đồng bộ phiếu chờ gửi trên MỌI trang (kể cả khi không mở trang cấp
  // hàng), có khóa liên tab để hai tab không gửi trùng.
  batDauDongBoTuDong();

  // Hết phiên giữa chừng (token hết hạn, bị đăng xuất từ tab khác)
  theoDoiPhien({
    khiMatPhien: () => {
      // Người dùng tự bấm Đăng xuất thì không cần báo gì: họ biết mình vừa làm gì.
      if (laDangChuDongThoat()) return;

      thongBao('Phiên đăng nhập đã kết thúc. Đang chuyển về trang đăng nhập...', 'canh-bao', 2000);
      setTimeout(() => window.location.replace('index.html?loi=het-phien'), 1200);
    },
  });
}

// =====================================================================
// LỊCH SỬ THAO TÁC: nút chuông nhấp nháy + hộp thoại xem / xóa.
// =====================================================================

const KHOA_DA_DOC = 'tsgtnt.lich_su_da_doc';
const NHIN = { don: 'Đơn hàng', phieu: 'Phiếu', 'danh-muc': 'Danh mục', 'tai-khoan': 'Tài khoản', 'thao-tac': 'Khác' };

/** Đếm số dòng chưa đọc (so với mốc thời gian đã xem lần cuối). */
function soChuaDoc() {
  const daDoc = Number(luuTru.doc(KHOA_DA_DOC) || 0);
  return docLichSu().filter((d) => new Date(d.thoiGian).getTime() > daDoc).length;
}

/** Bật/tắt chấm đỏ nhấp nháy trên nút chuông. */
function capNhatChamNhatKy(nut) {
  const cham = nut.querySelector('.cham-nhac-nho');
  if (!cham) return;
  const co = soChuaDoc() > 0;
  cham.hidden = !co;
  nut.classList.toggle('co-thong-bao-moi', co);
}

/** Mở hộp thoại lịch sử thao tác. */
function moLichSuThaoTac(nut) {
  const lopPhu = el('div', { class: 'lop-phu', role: 'dialog', 'aria-modal': 'true' });
  const hop = el('div', { class: 'hop-thoai hop-thoai--lich-su' });

  hop.appendChild(el('h2', { class: 'hop-thoai__tieu-de' }, 'Lịch sử thao tác'));

  const danhSach = el('div', { class: 'lich-su__danh-sach' });
  const ve = () => {
    danhSach.replaceChildren();
    const ds = docLichSu();
    if (!ds.length) {
      danhSach.appendChild(el('p', { class: 'goi-y' }, 'Chưa có thao tác nào được ghi lại.'));
    }
    for (const d of ds) {
      const dong = el('div', { class: 'lich-su__dong' });
      dong.appendChild(el('span', { class: 'lich-su__nhan' }, NHIN[d.loai] || NHIN['thao-tac']));
      dong.appendChild(el('span', { class: 'lich-su__noi-dung' }, d.noiDung));
      dong.appendChild(el('span', { class: 'lich-su__gio' }, gioPhutVN(d.thoiGian)));
      danhSach.appendChild(dong);
    }
  };
  ve();
  hop.appendChild(danhSach);

  const hangNut = el('div', { class: 'hop-thoai__nut' });

  // Quản trị viên mới được xóa sạch lịch sử.
  if (laQuanTri()) {
    const nutXoa = nutIcon('ico-thun-rac', 'Xóa sạch lịch sử', { loai: 'nut--nguy-hiem' });
    nutXoa.addEventListener('click', async () => {
      const ok = await xacNhan({
        tieuDe: 'Xóa sạch lịch sử?',
        noiDung: 'Toàn bộ lịch sử thao tác trên máy này sẽ bị xóa và không khôi phục được.',
        chuNutDong: 'Xóa sạch',
        chuNutHuy: 'Giữ lại',
        nguyHiem: true,
      });
      if (!ok) return;
      xoaLichSu();
      ve();
      capNhatChamNhatKy(nut);
      thongBao('Đã xóa sạch lịch sử thao tác.', 'thanh-cong');
    });
    hangNut.appendChild(nutXoa);
  }

  const nutDong = nutIcon('ico-dong', 'Đóng', { loai: 'nut--vien' });
  hangNut.appendChild(nutDong);
  hop.appendChild(hangNut);

  lopPhu.appendChild(hop);
  document.body.appendChild(lopPhu);

  const dong = () => {
    lopPhu.remove();
    document.removeEventListener('keydown', khiBamPhim);
    // Mở lịch sử = đã đọc hết: tắt nhấp nháy.
    luuTru.ghi(KHOA_DA_DOC, String(Date.now()));
    capNhatChamNhatKy(nut);
  };
  const khiBamPhim = (e) => { if (e.key === 'Escape') dong(); };
  nutDong.addEventListener('click', dong);
  lopPhu.addEventListener('click', (e) => { if (e.target === lopPhu) dong(); });
  document.addEventListener('keydown', khiBamPhim);
}

/**
 * Chân trang dùng chung: tên công ty, phiên bản, bản quyền.
 */
function dungChanTrang() {
  const chan = el('footer', { class: 'chan-trang' });
  chan.appendChild(el('span', { class: 'chan-trang__cong-ty' }, TEN_CONG_TY));

  const phai = el('span', { class: 'chan-trang__phai' });
  phai.appendChild(el('span', { class: 'chan-trang__phien-ban' }, 'Phiên bản ' + PHIEN_BAN));
  phai.appendChild(el('span', { class: 'chan-trang__ban-quyen' }, '© 2026 by LVT'));
  chan.appendChild(phai);

  return chan;
}

/**
 * Chặn truy cập khi thiếu quyền, hiện thông báo rõ ràng.
 * Dùng cho các nút hành động mà người dùng có thể gọi bằng cách sửa HTML.
 * Trả về true nếu ĐƯỢC phép.
 */
export function kiemTraQuyen(tenQuyen, hanhDong = 'làm việc này') {
  const quyen = layQuyen();
  if (quyen && quyen[tenQuyen]) return true;

  thongBao(
    'Bạn không có quyền ' + hanhDong + '. Liên hệ quản trị viên nếu cần.',
    'loi',
    6000
  );
  return false;
}
