// =====================================================================
// js/ui.js
// Tiện ích giao diện dùng chung: chống XSS, thông báo, định dạng số/ngày,
// hộp thoại xác nhận, trạng thái đang tải.
//
// QUY TẮC CHỐNG XSS CỦA DỰ ÁN NÀY:
//   Không bao giờ đưa chuỗi do người dùng nhập vào innerHTML.
//   Dùng textContent, hoặc esc() khi buộc phải ghép chuỗi HTML.
// =====================================================================

import { tamImLang, hoangSo } from './am-thanh.js';
import { luuTru, nenTang } from './nen-tang.js';

// ---------------------------------------------------------------------
// 1. CHỐNG XSS
// ---------------------------------------------------------------------

/**
 * Thoát ký tự HTML. Dùng khi BẮT BUỘC phải ghép chuỗi HTML.
 * Ví dụ: `<td>${esc(khachHang.ten)}</td>`
 */
export function esc(giaTri) {
  if (giaTri === null || giaTri === undefined) return '';
  return String(giaTri)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Tạo phần tử với textContent — cách an toàn nhất.
 *   el('td', { class: 'ten' }, 'Nguyễn Văn A')
 */
export function el(the, thuocTinh = {}, noiDung = null) {
  const node = document.createElement(the);

  for (const [k, v] of Object.entries(thuocTinh)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }

  if (noiDung !== null && noiDung !== undefined) {
    if (noiDung instanceof Node) node.appendChild(noiDung);
    else node.textContent = String(noiDung);
  }
  return node;
}

/** Xóa sạch con của một phần tử, an toàn. */
export function xoaCon(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

// ---------------------------------------------------------------------
// 1b. BIỂU TƯỢNG CHO NÚT TÁC VỤ
// Nút tác vụ chỉ hiện biểu tượng cho gọn. Chữ của tác vụ nằm ở title
// (rê chuột vào là hiện) và aria-label (trình đọc màn hình).
// Bộ icon nằm trong assets/icons.svg — không dùng thư viện ngoài.
// ---------------------------------------------------------------------
const SVG_NS = 'http://www.w3.org/2000/svg';

export function bieuTuong(ten) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'bieu-tuong');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', 'assets/icons.svg#' + ten);
  svg.appendChild(use);
  return svg;
}

/** Tạo nút chỉ có biểu tượng. Chữ tác vụ hiện khi rê chuột (title). */
export function nutIcon(tenIcon, nhan, { loai = 'nut--vien', them = '', id = '' } = {}) {
  const thuocTinh = {
    class: 'nut ' + loai + ' nut--icon' + (them ? ' ' + them : ''),
    type: 'button',
    title: nhan,
    'aria-label': nhan,
  };
  if (id) thuocTinh.id = id;
  const nut = el('button', thuocTinh);
  nut.appendChild(bieuTuong(tenIcon));
  return nut;
}

/** Đổi biểu tượng và chữ chú thích của một nút icon đã có. */
export function datNutIcon(nut, tenIcon, nhan) {
  if (!nut) return;
  xoaCon(nut);
  nut.appendChild(bieuTuong(tenIcon));
  nut.title = nhan;
  nut.setAttribute('aria-label', nhan);
}

// ---------------------------------------------------------------------
// 2. THÔNG BÁO
// ---------------------------------------------------------------------

let khungThongBao = null;

function damBaoKhungThongBao() {
  if (khungThongBao && document.body.contains(khungThongBao)) return khungThongBao;

  khungThongBao = el('div', {
    class: 'khung-thong-bao',
    role: 'status',
    'aria-live': 'polite',
  });
  document.body.appendChild(khungThongBao);
  return khungThongBao;
}

/**
 * Thông báo nổi góc trên. Ba loại: 'thanh-cong' | 'loi' | 'canh-bao'.
 *   thongBao('Đã lưu phiếu A0012', 'thanh-cong')
 */
export function thongBao(noiDung, loai = 'thanh-cong', thoiGian = 4000) {
  const khung = damBaoKhungThongBao();
  const hop = el('div', { class: 'thong-bao thong-bao--' + loai });

  hop.appendChild(el('span', { class: 'thong-bao__noi-dung' }, noiDung));

  const nutDong = el('button', {
    class: 'thong-bao__dong',
    type: 'button',
    'aria-label': 'Đóng thông báo',
  }, '×');
  nutDong.addEventListener('click', () => hop.remove());
  hop.appendChild(nutDong);

  khung.appendChild(hop);

  if (thoiGian > 0) {
    setTimeout(() => {
      hop.classList.add('thong-bao--an');
      setTimeout(() => hop.remove(), 300);
    }, thoiGian);
  }
  return hop;
}

export const baoLoi = (noiDung) => thongBao(noiDung, 'loi', 7000);
export const baoThanhCong = (noiDung) => thongBao(noiDung, 'thanh-cong', 3500);
export const baoCanhBao = (noiDung) => thongBao(noiDung, 'canh-bao', 6000);

// ---------------------------------------------------------------------
// 2b. LỊCH SỬ THAO TÁC (lưu trên máy, chỉ máy này)
// ---------------------------------------------------------------------
// Mỗi hành động (lưu phiếu, tạo đơn, xóa...) gọi themLichSu(). Nội dung
// được ghi vào localStorage theo từng tài khoản đăng nhập. Nút chuông
// nhấp nháy trên thanh trên (js/thanh-tren.js) mở ra xem; quản trị viên
// có nút xóa sạch.

const KHOA_LICH_SU = 'tsgtnt.lich_su_thao_tac.';
const SO_DONG_LUU = 200; // giữ tối đa 200 dòng gần nhất

let nguonNhanDien = () => 'khach';

/**
 * Cho module phiên đăng nhập chỉ cho biết "ai đang dùng máy này"
 * (js/auth.js gọi một lần lúc khởi động). Dùng để tách lịch sử theo
 * từng tài khoản trên cùng một máy.
 */
export function datNhanDienLichSu(ham) {
  if (typeof ham === 'function') nguonNhanDien = ham;
}

function khoaLichSu() {
  let id = 'khach';
  try { id = String(nguonNhanDien() || 'khach'); } catch { id = 'khach'; }
  return KHOA_LICH_SU + id;
}

/** Ghi một dòng lịch sử. goiTu = 'phieu' | 'don' | 'danh-muc' | ... */
export function themLichSu(noiDung, loai = 'thao-tac') {
  try {
    const ds = JSON.parse(luuTru.doc(khoaLichSu()) || '[]');
    ds.push({
      thoiGian: new Date().toISOString(),
      loai,
      noiDung: String(noiDung || '').slice(0, 300),
    });
    while (ds.length > SO_DONG_LUU) ds.shift();
    luuTru.ghi(khoaLichSu(), JSON.stringify(ds));
  } catch { /* bộ nhớ đầy hay lỗi ghi: bỏ qua, không làm hỏng thao tác chính */ }
}

/** Đọc toàn bộ lịch sử (mới nhất trước). */
export function docLichSu() {
  try {
    const ds = JSON.parse(luuTru.doc(khoaLichSu()) || '[]');
    return Array.isArray(ds) ? ds.slice().reverse() : [];
  } catch {
    return [];
  }
}

/** Xóa sạch lịch sử của tài khoản hiện tại. */
export function xoaLichSu() {
  luuTru.xoa(khoaLichSu());
}

/**
 * Mở trang in của một phiếu trong tab mới — hiện TRANG XEM TRƯỚC trước
 * (không bật hộp thoại in ngay); hết ~40 giây không ai thao tác gì thì
 * trang in tự mở hộp thoại in. Xem js/in-tu-dong.js.
 * Trình duyệt chặn tab mới thì báo cho người dùng biết, để họ không tưởng
 * là nút In hỏng.
 */
export function moTrangIn(idPhieu) {
  // Web: tab mới như trước. Trong app: cùng tab, giữ phiên đăng nhập.
  const daMo = nenTang.moTrangIn('in-phieu.html?id=' + encodeURIComponent(idPhieu));
  if (!daMo) {
    baoLoi(
      'Trình duyệt chặn tab mới nên chưa mở được phiếu in. Cho phép cửa sổ bật lên cho trang này, rồi thử lại.'
    );
  }
}

/**
 * Mở trang in với một URL đầy đủ dựng sẵn (dùng cho chế độ chụp ảnh
 * &chup=1 — xem js/chup-phieu.js). moTrangIn ở trên tự thêm &in=1 để
 * bật hộp thoại in, không hợp cho chụp ảnh nên tách riêng.
 */
export function moTrangInUrl(urlDayDu) {
  // Web: tab mới như trước. Trong app: cùng tab, giữ phiên đăng nhập.
  const daMo = nenTang.moTrangIn(urlDayDu);
  if (!daMo) {
    baoLoi(
      'Trình duyệt chặn tab mới nên chưa mở được trang phiếu. Cho phép cửa sổ bật lên cho trang này, rồi thử lại.'
    );
  }
}

/**
 * Hiện lỗi ngay trong một ô trên form (dưới input).
 * Truyền vào id của ô báo lỗi đã có sẵn trong HTML.
 */
export function hienLoiTruong(idOSai, noiDung) {
  const o = document.getElementById(idOSai);
  if (!o) return;
  o.textContent = noiDung || '';
  o.hidden = !noiDung;
}

export function xoaLoiTruong(...danhSachId) {
  for (const id of danhSachId) hienLoiTruong(id, '');
}

// ---------------------------------------------------------------------
// 3. ĐỊNH DẠNG
// ---------------------------------------------------------------------

/** 12.5 -> "12,5"  ·  1200 -> "1.200" */
export function soVN(giaTri, soLe = 2) {
  if (giaTri === null || giaTri === undefined || giaTri === '') return '';
  const n = Number(giaTri);
  if (!Number.isFinite(n)) return '';
  return n.toLocaleString('vi-VN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: soLe,
  });
}

/**
 * Đọc một số do người dùng gõ: chấp nhận CẢ HAI kiểu phân cách thập phân.
 * Logic thật nằm ở js/doc-so.js để db.js dùng chung không bị vòng import.
 */
export { docSo, docSoHoacBoTrong } from './doc-so.js';

/** '2026-12-09' -> '09/12/2026' */
export function ngayVN(chuoiNgay) {
  if (!chuoiNgay) return '';
  const s = String(chuoiNgay).slice(0, 10);
  const [y, m, d] = s.split('-');
  if (!y || !m || !d) return s;
  return `${d}/${m}/${y}`;
}

/** ISO timestamp -> '09/12/2026 14:30' */
export function gioPhutVN(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hai = (n) => String(n).padStart(2, '0');
  return `${hai(d.getDate())}/${hai(d.getMonth() + 1)}/${d.getFullYear()} ${hai(d.getHours())}:${hai(d.getMinutes())}`;
}

/** ISO timestamp -> '14:30' (giờ máy đang dùng) */
export function gioVN(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hai = (n) => String(n).padStart(2, '0');
  return `${hai(d.getHours())}:${hai(d.getMinutes())}`;
}

/** Hôm nay dạng 'YYYY-MM-DD' theo giờ máy, không bị lệch múi giờ. */
export function homNayISO() {
  const d = new Date();
  const hai = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${hai(d.getMonth() + 1)}-${hai(d.getDate())}`;
}

// ---------------------------------------------------------------------
// 4. HỘP THOẠI XÁC NHẬN
// Dùng thay cho confirm() của trình duyệt: hiển thị được tiếng Việt có
// dấu, nút to, bấm một tay trên điện thoại.
// ---------------------------------------------------------------------
export function xacNhan({ tieuDe, noiDung, chuNutDong = 'Đồng ý', chuNutHuy = 'Hủy', nguyHiem = false }) {
  return new Promise((giaiQuyet) => {
    const lopPhu = el('div', { class: 'lop-phu', role: 'dialog', 'aria-modal': 'true' });

    const hop = el('div', { class: 'hop-thoai' });
    hop.appendChild(el('h2', { class: 'hop-thoai__tieu-de' }, tieuDe || 'Xác nhận'));
    if (noiDung) hop.appendChild(el('p', { class: 'hop-thoai__noi-dung' }, noiDung));

    const hangNut = el('div', { class: 'hop-thoai__nut' });

    const nutHuy = nutIcon('ico-dong', chuNutHuy, { loai: 'nut--vien' });
    const nutDong = nutIcon('ico-xac-nhan', chuNutDong, {
      loai: nguyHiem ? 'nut--nguy-hiem' : 'nut--chinh',
    });

    hangNut.appendChild(nutHuy);
    hangNut.appendChild(nutDong);
    hop.appendChild(hangNut);
    lopPhu.appendChild(hop);
    document.body.appendChild(lopPhu);

    nutDong.focus();

    const dong = (ketQua) => {
      lopPhu.remove();
      document.removeEventListener('keydown', khiBamPhim);
      giaiQuyet(ketQua);
    };
    const khiBamPhim = (e) => {
      if (e.key === 'Escape') dong(false);
    };

    nutDong.addEventListener('click', () => dong(true));
    nutHuy.addEventListener('click', () => dong(false));
    lopPhu.addEventListener('click', (e) => {
      if (e.target === lopPhu) dong(false);
    });
    document.addEventListener('keydown', khiBamPhim);
  });
}

/**
 * Hộp thoại xác nhận NHIỀU LỰA CHỌN — dùng khi một hành động có mấy cách
 * làm và người dùng phải chọn (ví dụ xóa đơn: chỉ xóa đơn, hay xóa luôn
 * các chuyến của đơn).
 *
 *   const luaChon = await xacNhanNhieuChon({
 *     tieuDe: 'Xóa đơn DH0001?',
 *     cacLuaChon: [
 *       { ma: 'chi_don', nhan: 'Chỉ xóa đơn', moTa: '...' },
 *       { ma: 'ca_don',  nhan: 'Xóa đơn và chuyến', moTa: '...' },
 *     ],
 *     macDinh: 'chi_don',
 *   });
 *   -> 'chi_don' | 'ca_don' | null (bấm Hủy / Escape)
 */
export function xacNhanNhieuChon({
  tieuDe,
  noiDung,
  cacLuaChon = [],
  macDinh = null,
  chuNutHuy = 'Hủy',
} = {}) {
  return new Promise((giaiQuyet) => {
    const lopPhu = el('div', { class: 'lop-phu', role: 'dialog', 'aria-modal': 'true' });

    const hop = el('div', { class: 'hop-thoai' });
    hop.appendChild(el('h2', { class: 'hop-thoai__tieu-de' }, tieuDe || 'Xác nhận'));
    if (noiDung) hop.appendChild(el('p', { class: 'hop-thoai__noi-dung' }, noiDung));

    // Mỗi lựa chọn là một nút chiếm hết chiều ngang: bấm to, dùng một tay
    // trên điện thoại được.
    const nhom = el('div', { class: 'hop-thoai__lua-chon' });
    for (const lc of cacLuaChon) {
      if (!lc || !lc.ma) continue;
      const nut = el('button', {
        class: 'lua-chon' + (lc.nguyHiem ? ' lua-chon--nguy-hiem' : ''),
        type: 'button',
      });
      nut.appendChild(el('span', { class: 'lua-chon__nhan' }, lc.nhan || lc.ma));
      if (lc.moTa) nut.appendChild(el('span', { class: 'lua-chon__mo-ta' }, lc.moTa));
      nut.addEventListener('click', () => dong(lc.ma));
      nhom.appendChild(nut);
    }
    hop.appendChild(nhom);

    const hangNut = el('div', { class: 'hop-thoai__nut' });
    const nutHuy = nutIcon('ico-dong', chuNutHuy, { loai: 'nut--vien' });
    nutHuy.addEventListener('click', () => dong(null));
    hangNut.appendChild(nutHuy);
    hop.appendChild(hangNut);

    lopPhu.appendChild(hop);
    document.body.appendChild(lopPhu);

    // Ưu tiên lựa chọn an toàn (macDinh) nếu có, không thì lựa chọn đầu.
    const nutDauTien = nhom.querySelector('.lua-chon');
    (nutDauTien || nutHuy).focus();

    const dong = (ketQua) => {
      lopPhu.remove();
      document.removeEventListener('keydown', khiBamPhim);
      giaiQuyet(ketQua);
    };
    const khiBamPhim = (e) => {
      if (e.key === 'Escape') dong(null);
    };
    document.addEventListener('keydown', khiBamPhim);
    lopPhu.addEventListener('click', (e) => {
      if (e.target === lopPhu) dong(null);
    });
  });
}

/**
 * Hộp thoại nhập một dòng chữ (dùng cho lý do hủy phiếu).
 * Trả về chuỗi, hoặc null nếu người dùng bấm Hủy.
 */
export function hoiChuoi({ tieuDe, nhan, goiY = '', giaTriBanDau = '', batBuoc = true, chuNutDong = 'Xác nhận' }) {
  return new Promise((giaiQuyet) => {
    const lopPhu = el('div', { class: 'lop-phu', role: 'dialog', 'aria-modal': 'true' });
    const hop = el('div', { class: 'hop-thoai' });

    hop.appendChild(el('h2', { class: 'hop-thoai__tieu-de' }, tieuDe || 'Nhập thông tin'));

    const idO = 'hoi-chuoi-' + Date.now();
    hop.appendChild(el('label', { class: 'nhan', for: idO }, nhan || ''));
    const o = el('input', { class: 'o-nhap', id: idO, type: 'text', placeholder: goiY });
    if (giaTriBanDau) o.value = giaTriBanDau;
    hop.appendChild(o);

    const loi = el('p', { class: 'loi-truong', hidden: 'hidden' });
    hop.appendChild(loi);

    const hangNut = el('div', { class: 'hop-thoai__nut' });
    const nutHuy = nutIcon('ico-dong', 'Hủy', { loai: 'nut--vien' });
    const nutDong = nutIcon('ico-xac-nhan', chuNutDong, { loai: 'nut--chinh' });
    hangNut.appendChild(nutHuy);
    hangNut.appendChild(nutDong);
    hop.appendChild(hangNut);

    lopPhu.appendChild(hop);
    document.body.appendChild(lopPhu);
    o.focus();

    const dong = (ketQua) => {
      lopPhu.remove();
      document.removeEventListener('keydown', khiBamPhim);
      giaiQuyet(ketQua);
    };
    const khiBamPhim = (e) => {
      if (e.key === 'Escape') dong(null);
      if (e.key === 'Enter') nutDong.click();
    };

    nutDong.addEventListener('click', () => {
      const giaTri = o.value.trim();
      if (batBuoc && !giaTri) {
        loi.textContent = 'Bắt buộc nhập. Không nhập thì không lưu được.';
        loi.hidden = false;
        o.focus();
        return;
      }
      dong(giaTri);
    });
    nutHuy.addEventListener('click', () => dong(null));
    document.addEventListener('keydown', khiBamPhim);
  });
}

// ---------------------------------------------------------------------
// 5. TRẠNG THÁI ĐANG TẢI
// ---------------------------------------------------------------------

/** Khóa nút, tránh bấm hai lần gây lưu trùng. */
export function dangLuu(nut, chuMoi = 'Đang lưu...') {
  if (!nut) return () => {};

  // Nút biểu tượng: giữ nguyên icon, chỉ khóa và cho icon quay.
  // Đổi textContent sẽ xóa mất biểu tượng và không khôi phục lại được.
  if (nut.classList.contains('nut--icon')) {
    nut.disabled = true;
    nut.classList.add('nut--dang-luu');
    return () => {
      nut.disabled = false;
      nut.classList.remove('nut--dang-luu');
    };
  }

  const chuCu = nut.textContent;
  nut.disabled = true;
  nut.dataset.chuCu = chuCu;
  nut.textContent = chuMoi;
  return () => {
    nut.disabled = false;
    nut.textContent = nut.dataset.chuCu || chuCu;
  };
}

/** Hiện/ẩn một khối đang tải. */
export function hienDangTai(node, hien = true, chu = 'Đang tải...') {
  if (!node) return;
  if (hien) {
    node.replaceChildren(el('div', { class: 'dang-tai' }, chu));
    node.hidden = false;
  } else {
    node.hidden = true;
  }
}

/**
 * Chấm tích nhiều dòng trong bảng: hộp tích đầu cột + nút “Xóa đã chọn”.
 * Người dùng tích từng dòng (hoặc hộp đầu cột để tích tất cả), rồi bấm
 * nút xóa một lần — hộp thoại xác nhận liệt kê đúng những gì sẽ bị xóa.
 *
 * duocChonDonNhay = true nếu muốn cho phép bấm chọn bất kỳ dòng nào.
 * chayXoa(muc)  -> Promise; resolve(false) nếu xóa mục đó thất bại.
 */
export function taoChonXoa({ bang, soCot, chayXoa, tenDonVi, nhanNut = 'Xóa đã chọn', chuNgo, sauKhiXoa = null }) {
  const daChon = new Set();

  // Nút xóa hàng loạt: NÚT CHỮ (không phải nút icon) để người dùng nhìn
  // thấy chữ "Xóa đã chọn" và biết bấm ở đâu.
  const nut = el('button', {
    type: 'button',
    class: 'nut nut--nguy-hiem nut--xoa-chon',
    hidden: 'hidden',
  });
  nut.appendChild(bieuTuong('ico-xoa'));
  nut.appendChild(el('span', {}, ' ' + nhanNut));

  // Nút "Chọn tất cả / Bỏ chọn tất cả" cạnh nút xóa.
  const nutTatCa = el('button', {
    type: 'button',
    class: 'nut nut--chon-tat-ca',
    title: 'Chọn tất cả các dòng đang hiển thị',
  });
  nutTatCa.appendChild(el('span', {}, 'Chọn tất cả'));
  const capNhatNutTatCa = () => {
    const cacDong = cacHopDong().filter((h) => !h.disabled);
    const daTich = cacDong.filter((h) => h.checked).length;
    const het = cacDong.length > 0 && daTich === cacDong.length;
    nutTatCa.hidden = cacDong.length === 0;
    xoaCon(nutTatCa);
    nutTatCa.appendChild(
      el('span', {}, het ? 'Bỏ chọn tất cả' : 'Chọn tất cả (' + daTich + '/' + cacDong.length + ')')
    );
  };

  const capNhat = () => {
    nut.hidden = daChon.size === 0;
    if (!nut.hidden) {
      xoaCon(nut);
      nut.appendChild(bieuTuong('ico-xoa'));
      nut.appendChild(el('span', {}, ' ' + soVN(daChon.size) + ' — ' + nhanNut));
    }
    capNhatNutTatCa();
  };

  const cacHopDong = () =>
    [...bang.querySelectorAll('tbody .tich-dong:not(.tich-dong--tat-ca)')];

  const capNhatTatCa = () => {
    const cacDong = cacHopDong().filter((h) => !h.disabled);
    const daTich = cacDong.filter((h) => h.checked).length;
    hopTatCa.checked = cacDong.length > 0 && daTich === cacDong.length;
    hopTatCa.indeterminate = daTich > 0 && daTich < cacDong.length;
  };

  /** Cột tích mỗi dòng. duocChon = có nút Xóa thật cho dòng này. */
  const oChon = (tr, muc, duocChon = true) => {
    const td = el('td', { 'data-label': 'Chọn', class: 'o-chon__cot' });
    const hop = el('input', {
      type: 'checkbox', class: 'tich-dong',
      'aria-label': 'Chọn dòng ' + (muc[tenDonVi] || ''),
    });
    hop.checked = daChon.has(muc);
    hop.disabled = !duocChon;
    if (!duocChon) hop.title = 'Dòng này không xóa được';
    hop.addEventListener('change', () => {
      if (hop.checked) daChon.add(muc);
      else daChon.delete(muc);
      capNhat();
      capNhatTatCa();
    });
    td.appendChild(hop);
    tr.prepend(td);
  };

  const hopTatCa = el('input', {
    type: 'checkbox', class: 'tich-dong tich-dong--tat-ca',
    title: 'Chọn tất cả',
    'aria-label': 'Chọn tất cả',
  });
  hopTatCa.addEventListener('change', () => {
    for (const h of cacHopDong()) {
      if (h.disabled || h.checked === hopTatCa.checked) continue;
      h.checked = hopTatCa.checked;
      h.dispatchEvent(new Event('change'));
    }
  });

  /**
   * Cột chọn vào thead (chèn lại mỗi lần thead được vẽ mới) và cộng 1 cột
   * cho các dòng "bảng trống/đang tải". anCot = đã chèn chưa, để không
   * chèn trùng khi gọi lại.
   */
  const capNhatSoCot = () => {
    const dongDau = bang.querySelector('thead tr');
    if (dongDau && !dongDau.querySelector('.o-chon__cot')) {
      const th = el('th', { class: 'o-chon__cot' });
      th.appendChild(hopTatCa);
      dongDau.prepend(th);
    }
    bang.querySelectorAll('.bang__trong, .dang-tai td').forEach((td) => {
      if (td.dataset.daCong === '1') return;
      td.dataset.daCong = '1';
      td.setAttribute('colspan', String(Number(td.getAttribute('colspan') || soCot) + 1));
    });
  };

  /** Gọi sau khi bảng được vẽ lại từ dữ liệu mới. */
  const sauKhiVeLai = () => {
    hopTatCa.checked = false;
    hopTatCa.indeterminate = false;
    // thead có thể được vẽ lại từ đầu: chèn lại cột tích nếu mất.
    capNhatSoCot();
    capNhat();
  };

  nut.addEventListener('click', async () => {
    const ds = [...daChon];
    if (!ds.length) return;

    const ten = ds.map((m) => (m[tenDonVi] ? String(m[tenDonVi]) : '')).filter(Boolean);
    const dongY = await xacNhan({
      tieuDe: 'Xóa ' + ds.length + ' ' + (chuNgo?.da || 'mục') + ' đã chọn?',
      noiDung:
        (ten.length
          ? 'Gồm: ' + ten.slice(0, 20).join(', ') + (ten.length > 20 ? '…' : '') + '. '
          : '') +
        (chuNgo?.noiDung || 'Các mục này sẽ bị xóa hẳn khỏi hệ thống. Không thể hoàn tác.'),
      chuNutDong: 'Xóa ' + ds.length + ' ' + (chuNgo?.so || 'mục'),
      nguyHiem: true,
    });
    if (!dongY) return;

    nut.disabled = true;
    let ok = 0;
    let thatBai = 0;
    tamImLang(true); // xóa hàng loạt: tắt tít từng dòng, chỉ 1 tiếng cuối
    for (const muc of ds) {
      const kq = await chayXoa(muc);
      if (kq === false) thatBai++;
      else ok++;
      daChon.delete(muc);
    }
    tamImLang(false);
    if (ok > 0) hoangSo(); // 1 tiếng vang, rõ, phát đúng MỘT lần
    nut.disabled = false;
    capNhat();
    capNhatTatCa();

    if (ok) baoThanhCong('Đã xóa ' + ok + ' ' + (chuNgo?.so || 'mục') + '.');
    if (thatBai) {
      baoLoi('Không xóa được ' + thatBai + ' ' + (chuNgo?.so || 'mục') + ' trong số đã chọn. Bấm lại xóa hoặc xử lý từng mục.');
    }
    if (ok && typeof sauKhiXoa === 'function') await sauKhiXoa(ok);
  });

  nutTatCa.addEventListener('click', () => {
    const cacDong = cacHopDong().filter((h) => !h.disabled);
    const daTich = cacDong.filter((h) => h.checked).length;
    const het = cacDong.length > 0 && daTich === cacDong.length;
    for (const h of cacDong) {
      if (h.checked === !het) continue;
      h.checked = !het;
      h.dispatchEvent(new Event('change'));
    }
    capNhat();
  });

  return { oChon, capNhatSoCot, nut, nutTatCa, capNhatTatCa, sauKhiVeLai };
}
export function dongTrong(bang, soCot, noiDung) {
  const tbody = bang.querySelector('tbody') || bang;
  xoaCon(tbody);
  const tr = el('tr');
  const td = el('td', { class: 'bang__trong', colspan: String(soCot) }, noiDung);
  tr.appendChild(td);
  tbody.appendChild(tr);
}

/**
 * Hiện dòng "Đang tải..." BÊN TRONG tbody.
 * Không dùng hienDangTai cho bảng: hàm đó xóa cả thead, bảng mất tiêu đề.
 */
export function dongDangTai(bang, soCot, chu = 'Đang tải...') {
  const tbody = bang.querySelector('tbody') || bang;
  xoaCon(tbody);
  const tr = el('tr');
  const td = el('td', { class: 'bang__trong', colspan: String(soCot) });
  td.appendChild(el('div', { class: 'dang-tai' }, chu));
  tr.appendChild(td);
  tbody.appendChild(tr);
}

// ---------------------------------------------------------------------
// 6. ĐIỀU HƯỚNG
// ---------------------------------------------------------------------

/** Gắn lớp 'dang-o' cho menu của trang hiện tại. */
export function danhDauMenu() {
  const ten = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('[data-trang]').forEach((a) => {
    if (a.dataset.trang === ten) a.classList.add('dang-o');
  });
}

/** Đọc tham số trên URL. */
export function thamSoUrl(ten) {
  return new URLSearchParams(window.location.search).get(ten);
}
