// js/cham-cong-bang.js
// BẢNG CHẤM CÔNG DẠNG PHIẾU GIẤY — VÀ ALSO CẢ NƠI CHẤM CÔNG.
//
// Mỗi tài xế MỘT HÀNG, mỗi ngày trong tháng MỘT CỘT (01..31), ô chứa
// trạng thái viết tắt giống phiếu thật:
//
//   1  = đi làm (có mặt)
//   P  = nghỉ phép          (phép, leave)
//   KP = nghỉ không phép
//   T  = đi trễ
//   VS = về sớm
//   K  = không chấm
//   (ô trống) = chưa tích
//
// Bấm vào ô là đổi trạng thái, giống hệt bấm trên lưới ngày:
//   bấm lần 1: 1   -> 2: P  -> 3: KP -> 4: T -> 5: VS -> 6: K -> 7: xóa
// Chuột phải (hoặc giữ lâu trên điện thoại) mở menu chọn thẳng trạng
// thái, khỏi bấm 6 lần khi muốn đặt "KP" ngay.
// Kéo qua nhiều ô trong một hàng cũng tích được, như tô trong Excel.
//
// Vì sao giữ nguyên dạng này mà bỏ lưới: lưới thì bấm nhanh cho một
// người, còn bảng ngang mới là mẫu công ty dùng để lưu hồ sơ và đối
// chiếu. Người chấm nhìn thấy cả 24 người trên một màn hình và chấm
// liên tục xuống dưới, khỏi bấm đi bấm lại danh sách chọn tài xế.
//
// CỘT TC (Tổng Công) là số ngày có mặt, đếm thẳng từ các trạng thái và
// cập nhật ngay khi bấm, không chờ lưu.
//
// XUẤT EXCEL dùng js/xlsx.js — cùng bộ đóng gói với báo cáo sản xuất,
// không cài thư viện, chạy offline được.
// =====================================================================

import { TEN_CONG_TY } from './config.js';
import {
  docDanhMuc,
  docChamCongTheoThang,
  luuChamCong,
  soNgayTrongThang,
  thangVN,
  TRANG_THAI_NGAY,
  NHAN_TRANG_THAI_NGAY,
} from './db.js';
import { layPhien, coQuyen } from './auth.js';
import { baoLoi, baoThanhCong, el, xoaCon, soVN, themLichSu, dangLuu } from './ui.js';
import { xlsx, taiXuong, r } from './xlsx.js';

// ---------------------------------------------------------------------
// KÝ HIỆU IN TRONG Ô — phải giống hệt phiếu giấy của công ty.
// ---------------------------------------------------------------------

/** Ký hiệu in trong ô ngày trên bảng ngang và trong file Excel. */
const KY_HIEU = {
  cong: '1',
  nghi: 'P',
  k_phep: 'KP',
  tre: 'T',
  som: 'VS',
  khong: 'K',
};

/**
 * Trạng thái nào được tính vào cột TC (Tổng Công = tổng số ngày có mặt).
 * 'tre' và 'som' là TÍNH CHẤT của ngày đi làm nên vẫn tính một ngày có
 * mặt; 'nghi'/'k_phep'/'khong' thì không.
 *
 * Đối chiếu với mẫu phiếu: người có P ở ngày 13 có TC = 16 trên tổng
 * 17 ngày làm việc — P không tính, 1 tính. Đúng bằng logic này.
 */
const TINH_VAO_TONG_CONG = new Set(['cong', 'tre', 'som']);

/**
 * Thứ tự vòng bấm. Bắt đầu bằng 'cong' vì đó là trạng thái phổ biến
 * nhất: người chấm quen bấm liên tục cho các ngày đi làm.
 */
const VONG_BAM = ['cong', 'nghi', 'k_phep', 'tre', 'som', 'khong', null];

/** Trạng thái nào là do người chấm sửa, để cảnh báo khi rời tháng. */
const THU_TU_DEM = TRANG_THAI_NGAY;

// ---------------------------------------------------------------------
// Trạng thái của bảng (bảng là màn hình chính của tab này)
// ---------------------------------------------------------------------
const trangThai = {
  dangMo: false, // đã gắn sự kiện chưa (chỉ gắn một lần)
  thang: '',
  taiXe: [], // danh mục tài xế đang dùng
  dong: [], // các dòng cham_cong_tai_xe của tháng đang xem
  soNgay: 31,
  dangTai: false,
  dangLuu: false,
  bienDoi: false, // có ô đã đổi chưa lưu
  menu: null, // phần tử menu trạng thái đang mở (nếu có)
  // Kéo chọn nhiều ô: bắt đầu ở một ô, rê qua các ô khác trong cùng hàng.
  keo: null,
  keoDaVao: new Set(), // đã áp dụng trạng thái cho ô nào trong lần kéo
};

// =====================================================================
// ĐỌC DỮ LIỆU
// =====================================================================

/**
 * Bảng của một tháng: các dòng đã ghép tài xế với dữ liệu đã lưu, sắp
 * theo tên. Không lưu bộ nhớ: bảng đọc lại từ database mỗi lần tải.
 */
export async function taiBang(thang) {
  const [kqTx, kqCc] = await Promise.all([
    docDanhMuc('tai_di_xe'),
    docChamCongTheoThang(thang),
  ]);
  if (!kqTx.ok) return { ok: false, loi: kqTx.loi, dong: [] };
  if (!kqCc.ok) return { ok: false, loi: kqCc.loi, dong: [] };

  const theoId = new Map();
  for (const d of kqCc.data) theoId.set(d.tai_xe_id, d);

  // Ghi lại bản gốc của từng người để sau này so ra "đã sửa chưa lưu".
  banGoc.clear();
  for (const d of kqCc.data) ghiNhanBanGoc(d.tai_xe_id, d.days);

  // Ghi vào bộ nhớ của bảng để các lần vẽ sau khỏi gọi lại database.
  trangThai.taiXe = kqTx.data;
  trangThai.dong = kqCc.data;
  trangThai.thang = thang;
  trangThai.soNgay = soNgayTrongThang(thang);

  const dong = kqTx.data.map((tx) => {
    const cu = theoId.get(tx.id);
    return {
      taiXe: tx,
      cu, // dòng đã lưu (null nếu tháng này chưa chấm)
      days: cu && Array.isArray(cu.days) ? cu.days.slice() : [],
      ghiChu: cu && cu.ghi_chu ? cu.ghi_chu : '',
      soTC: demTC(cu && cu.days),
      daCoDong: Boolean(cu),
    };
  });

  // Sắp theo tên như phiếu giấy: người đọc tìm một tên dễ hơn nhiều.
  dong.sort((a, b) => String(a.taiXe.ho_ten || '').localeCompare(String(b.taiXe.ho_ten || ''), 'vi'));

  return { ok: true, loi: null, dong };
}

/** Dòng đã lưu của một tài xế trong tháng đang xem (null nếu chưa chấm). */
function dongCua(txId) {
  return trangThai.dong.find((d) => d.tai_xe_id === txId) || null;
}

/** Mảng trạng thái của một tài xế: copy ra để sửa, khỏi đụng dữ liệu gốc. */
function mangNgayCua(txId) {
  const cu = dongCua(txId);
  const goc = cu && Array.isArray(cu.days) ? cu.days : [];
  return goc.slice();
}

/** Đếm số ngày có mặt (TC) từ mảng trạng thái. */
export function demTC(days) {
  if (!Array.isArray(days)) return 0;
  let n = 0;
  for (const t of days) if (TINH_VAO_TONG_CONG.has(t)) n += 1;
  return n;
}

/** Ký hiệu in trong ô ngày, rỗng nếu chưa tích. */
export function kyHieuCua(t) {
  return KY_HIEU[t] || '';
}

/** Chữ mô tả trạng thái, dùng cho tiêu đề ô và menu. */
export function nhanCua(t) {
  if (!t) return 'chưa tích';
  if (typeof NHAN_TRANG_THAI_NGAY !== 'undefined' && NHAN_TRANG_THAI_NGAY[t]) {
    return NHAN_TRANG_THAI_NGAY[t];
  }
  const bang = {
    cong: 'đi làm',
    nghi: 'nghỉ phép',
    k_phep: 'nghỉ không phép',
    tre: 'đi trễ',
    som: 'về sớm',
    khong: 'không chấm',
  };
  return bang[t] || 'chưa tích';
}

// =====================================================================
// ĐỔI TRẠNG THÁI MỘT Ô
// =====================================================================

/**
 * Đặt trạng thái cho một ngày vào mảng, GIỮ ĐUNG ĐỘ DÀI MẢNG.
 *
 * Vì sao không cắt mảng khi xóa: vị trí trong mảng chính là ngày trong
 * tháng. Cắt một ô trống ở giữa sẽ kéo các ngày sau dồn lên — tích ngày
 * 1 và ngày 30 rồi lưu sẽ thành ngày 1 và ngày 2 khi đọc lại. Ô chưa
 * tích được lưu là null, và db.js tự cắn bỏ các null cuối.
 */
function apDatNgay(mang, ngay, trangThaiNgay) {
  const i = ngay - 1;
  while (mang.length < i) mang.push(null);
  mang[i] = trangThaiNgay ?? null;
}

/** Ô ngày ứng với một phần tử <td>, hoặc null nếu không phải. */
function oTuThe(the) {
  const td = the && the.closest ? the.closest('td.cc-td--ngay') : null;
  if (!td) return null;
  const ngay = Number(td.dataset.ngay);
  const txId = td.dataset.taiXe;
  if (!Number.isFinite(ngay) || !txId) return null;
  return { td, ngay, txId };
}

/** Đổi trạng thái một ô và cập nhật ngay trên màn hình, chưa lưu. */
function datTrangThai(txId, ngay, trangThaiNgay) {
  const mang = mangNgayCua(txId);
  apDatNgay(mang, ngay, trangThaiNgay);

  // Đưa dữ liệu đã đổi vào bộ nhớ ngay: cột TC, dòng tổng và lần lưu sau
  // đều đọc từ đây. Bỏ qua bước này là lưu mất ô vừa bấm.
  const cu = dongCua(txId);
  if (cu) cu.days = mang;
  else {
    trangThai.dong.push({
      id: null,
      tai_xe_id: txId,
      thang: trangThai.thang,
      days: mang,
      ghi_chu: null,
    });
  }

  trangThai.bienDoi = true;
  capNhatO(txId, ngay, trangThaiNgay);
  capNhatSoLieu();
}

/** Vẽ lại đúng một ô (khỏi vẽ lại cả bảng). */
function capNhatO(txId, ngay, trangThaiNgay) {
  const o = document.querySelector(
    'td.cc-td--ngay[data-tai-xe="' + cssChay(txId) + '"][data-ngay="' + ngay + '"]'
  );
  if (!o) return;
  const ky = kyHieuCua(trangThaiNgay);
  xoaCon(o);
  if (ky) o.textContent = ky;
  o.classList.remove('cc-ngay--cong', 'cc-ngay--nghi', 'cc-ngay--k-phep',
    'cc-ngay--tre', 'cc-ngay--som', 'cc-ngay--khong', 'cc-o--dang-sua');
  if (trangThaiNgay) o.classList.add('cc-ngay--' + trangThaiNgay);
  o.title = 'Ngày ' + ngay + ': ' + nhanCua(trangThaiNgay);
}

/** Escape cho bộ chọn CSS: id là uuid nhưng không đoán bừa. */
function cssChay(chuoi) {
  return String(chuoi).replace(/["\\]/g, '\\$&');
}

/** Đếm lại cột TC của một hàng và dòng tổng cuối, không tải lại bảng. */
function capNhatSoLieu() {
  const cacDong = Array.from(document.querySelectorAll('tr.cc-dong-tai-xe'));
  for (const tr of cacDong) {
    const txId = tr.dataset.taiXe;
    const o = tr.querySelector('td.cc-td--so');
    const cu = dongCua(txId);
    const days = cu && Array.isArray(cu.days) ? cu.days : [];
    // Count from the days array shown, not from a saved copy: after a
    // tick the array in trangThai.dong IS the current one.
    const so = demTC(days);
    if (o && o.textContent !== String(so)) o.textContent = String(so);
    // Tô vàng dòng có ô đã đổi nhưng CHƯA lưu, để người bấm biết chưa
    // xong. So với bản đã đọc từ database: khác là chưa lưu.
    const khacBan = cu && !giongBinhGoc(txId, cu.days);
    tr.classList.toggle('cc-dong--da-sua', Boolean(khacBan));
  }

  const oTong = document.querySelector('tr.cc-dong-tong td.cc-td--so--tong');
  const soNgay = trangThai.soNgay;
  const cac = Array.from(document.querySelectorAll('tr.cc-dong-tai-xe'));
  let tongTC = 0;
  for (let i = 0; i < soNgay; i++) {
    let so = 0;
    for (const tr of cac) {
      const cu = dongCua(tr.dataset.taiXe);
      const days = cu && Array.isArray(cu.days) ? cu.days : [];
      if (TINH_VAO_TONG_CONG.has(days[i])) so += 1;
    }
    tongTC += so;
    const o = document.querySelector(
      'tr.cc-dong-tong td.cc-td--so--ngay[data-ngay="' + (i + 1) + '"]'
    );
    if (o) o.textContent = String(so);
  }
  if (oTong) oTong.textContent = String(tongTC);

  const tomTat = document.getElementById('cham-cong-tom-tat');
  if (tomTat) tomTat.textContent = moTaTat(trangThai, cac.length);
}

/**
 * Bản gốc đọc từ database của một tài xế (lưu riêng khi tải tháng).
 * Cần để phân biệt "đã tích" với "đã tích mà chưa lưu": cả hai đều
 * nằm trong trangThai.dong sau khi bấm, chỉ có bản gốc là chưa đổi.
 */
const banGoc = new Map();

function ghiNhanBanGoc(txId, days) {
  banGoc.set(txId, Array.isArray(days) ? days.slice() : []);
}

function giongBinhGoc(txId, days) {
  const goc = banGoc.get(txId) || [];
  const dang = Array.isArray(days) ? days : [];
  const dai = Math.max(goc.length, dang.length);
  for (let i = 0; i < dai; i++) {
    if ((goc[i] || null) !== (dang[i] || null)) return false;
  }
  return true;
}

/** Một dòng chữ tóm tắt: đã chấm bao nhiêu người, còn bao nhiêu. */
function moTaTat(trangThai2, soTaiXe) {
  // Đếm người có ÍT NHẤT MỘT ô tích, không phải số dòng có trong
  // database: một dòng tồn tại nhưng toàn ô trống vẫn là chưa chấm.
  const daCham = trangThai2.dong.filter((d) =>
    Array.isArray(d.days) && d.days.some((t) => Boolean(t))).length;
  const chua = Math.max(0, soTaiXe - daCham);
  const chuoi = 'Tháng ' + thangVN(trangThai2.thang) + ' · ' + trangThai2.soNgay +
    ' ngày · đã tích ' + daCham + '/' + soTaiXe + ' tài xế';
  if (chua > 0) chuoi += ' — còn ' + chua + ' người chưa tích';
  if (trangThai2.bienDoi) chuoi += ' · CHƯA LƯU (bấm "Lưu tháng")';
  return chuoi;
}

// =====================================================================
// MENU CHỌN THẲNG TRẠNG THÁI (chuột phải / giữ lâu)
// =====================================================================

function dongMenu() {
  if (trangThai.menu) {
    trangThai.menu.remove();
    trangThai.menu = null;
  }
}

/** Mở menu ngay tại ô, cho chọn thẳng một trạng thái. */
function moMenu(o, txId, ngay) {
  dongMenu();

  const cu = dongCua(txId);
  const dang = cu ? cu.days[ngay - 1] || null : null;

  const menu = el('div', { class: 'cc-menu', role: 'menu' });

  const tieuDe = el('div', { class: 'cc-menu__tieu-de' },
    'Ngày ' + ngay + ' · ' + (hoTenCua(txId) || ''));
  menu.appendChild(tieuDe);

  for (const t of TRANG_THAI_NGAY) {
    const nut = el('button', {
      type: 'button',
      class: 'cc-menu__nut' + (t === dang ? ' dang-o' : ''),
      role: 'menuitemradio',
      'aria-checked': t === dang ? 'true' : 'false',
    });
    nut.appendChild(el('span', { class: 'cc-menu__ky' }, KY_HIEU[t] || '·'));
    nut.appendChild(el('span', {}, nhanCua(t)));
    nut.addEventListener('click', () => {
      datTrangThai(txId, ngay, t);
      dongMenu();
    });
    menu.appendChild(nut);
  }

  // Ô xóa: bỏ tích, trả ngày về chưa chấm.
  const nutXoa = el('button', {
    type: 'button',
    class: 'cc-menu__nut cc-menu__nut--xoa' + (dang === null ? ' dang-o' : ''),
    role: 'menuitemradio',
    'aria-checked': dang === null ? 'true' : 'false',
  });
  nutXoa.appendChild(el('span', { class: 'cc-menu__ky' }, '—'));
  nutXoa.appendChild(el('span', {}, 'Chưa tích'));
  nutXoa.addEventListener('click', () => {
    datTrangThai(txId, ngay, null);
    dongMenu();
  });
  menu.appendChild(nutXoa);

  document.body.appendChild(menu);

  // Đặt cạnh ô, không để tràn ra ngoài màn hình.
  const h = o.getBoundingClientRect();
  const chieuCao = menu.offsetHeight || 240;
  let tren = h.bottom + 4;
  if (tren + chieuCao > window.innerHeight - 8) tren = Math.max(8, h.top - chieuCao - 4);
  let ben = h.left;
  const chieuRong = menu.offsetWidth || 190;
  if (ben + chieuRong > window.innerWidth - 8) ben = Math.max(8, window.innerWidth - chieuRong - 8);
  menu.style.top = tren + 'px';
  menu.style.left = ben + 'px';

  trangThai.menu = menu;

  const tat = (e) => {
    if (trangThai.menu && !trangThai.menu.contains(e.target)) {
      dongMenu();
      document.removeEventListener('mousedown', tat, true);
    }
  };
  setTimeout(() => document.addEventListener('mousedown', tat, true), 0);
  document.addEventListener('keydown', function esc(e) {
    if (e.key === 'Escape') {
      dongMenu();
      document.removeEventListener('keydown', esc);
    }
  });
}

function hoTenCua(txId) {
  const tx = trangThai.taiXe.find((x) => x.id === txId);
  return tx ? tx.ho_ten : '';
}

// =====================================================================
// VẼ BẢNG
// =====================================================================

/**
 * Vẽ toàn bộ bảng vào một vùng. Bảng này vừa để ĐỌC, XUẤT và CHẤM.
 */
export function veBang(vung) {
  xoaCon(vung);

  if (trangThai.taiXe.length === 0) {
    vung.appendChild(el('p', { class: 'bang__trong' }, 'Chưa có tài xế nào trong danh mục.'));
    return;
  }

  const bang = {
    thang: trangThai.thang,
    soNgay: trangThai.soNgay,
    dong: trangThai.taiXe.map((tx) => {
      const cu = dongCua(tx.id);
      // days ở đây là mảng ĐANG CÓ trên màn hình (đã gồm ô vừa tích).
      // TC phải đếm từ chính mảng này, không từ bản đã lưu: đếm từ bản
      // lưu thì cột TC lệch với các ô bên trên mỗi khi chưa bấm Lưu,
      // và file Excel xuất ra cũng sai theo.
      const days = cu && Array.isArray(cu.days) ? cu.days : [];
      return {
        taiXe: tx,
        days,
        ghiChu: cu && cu.ghi_chu ? cu.ghi_chu : '',
        soTC: demTC(days),
      };
    }),
  };
  bang.dong.sort((a, b) =>
    String(a.taiXe.ho_ten || '').localeCompare(String(b.taiXe.ho_ten || ''), 'vi'));

  const soTaiXe = bang.dong.length;

  const the = el('div', { class: 'the' });

  // ---- Thanh công cụ ----
  const dau = el('div', { class: 'the__dau' });
  const tieuDe = el('div', { class: 'hang-nut' });
  tieuDe.appendChild(el('h2', { class: 'mb-0' }, 'Bảng công'));

  // Nút Lưu tháng: đây là chỗ duy nhất ghi xuống database. Người bấm
  // tích nhiều ô rồi bấm một lần cho cả tháng, khỏi bấm lưu 24 lần.
  const nutLuu = el('button', {
    type: 'button',
    class: 'nut nut--chinh',
    id: 'nut-luu-bang',
  }, 'Lưu tháng');
  nutLuu.addEventListener('click', () => luuCaThang(nutLuu));
  tieuDe.appendChild(nutLuu);

  const nutXuat = el('button', {
    type: 'button',
    class: 'nut nut--vien',
    id: 'nut-xuat-excel-cham-cong',
  }, 'Xuất Excel');
  nutXuat.addEventListener('click', async () => {
    if (trangThai.bienDoi) {
      baoLoi('Còn ô chưa lưu. Bấm "Lưu tháng" trước khi xuất.');
      return;
    }
    nutXuat.disabled = true;
    const chuCu = nutXuat.textContent;
    nutXuat.textContent = 'Đang xuất...';
    try {
      await xuatExcelChamCong(trangThai.thang, bang);
    } finally {
      nutXuat.disabled = false;
      nutXuat.textContent = chuCu;
    }
  });
  tieuDe.appendChild(nutXuat);

  // Chỉ quản trị viên và điều độ sửa được (RLS trong sql/23 và sql/24).
  // Người khác thấy bảng để tra nhưng không có nút, khỏi bấm rồi bị báo lỗi.
  if (!coQuyen('quanLyDanhMuc')) {
    nutLuu.hidden = true;
    nutXuat.hidden = false;
  }

  dau.appendChild(tieuDe);
  the.appendChild(dau);

  // ---- Chú giải ----
  the.appendChild(el('p', { class: 'chu-nho mb-0' },
    'Bấm vào ô để đổi: 1 → P → KP → T → VS → K → hết tích. ' +
    'Chuột phải (hoặc giữ lâu) để chọn thẳng. ' +
    'TC = tổng số ngày có mặt (1, T, VS đều tính; P, KP, K không tính).'));

  // ---- Bảng ----
  const khung = el('div', { class: 'khung-bang khung-bang--cham-cong' });
  const tbl = el('table', { class: 'bang bang--cham-cong' });
  const [namN, tT] = String(trangThai.thang).split('-').map(Number);
  const soNgay = trangThai.soNgay;

  // colgroup: Stt, HỌ TÊN, TC, Ghi chú rộng cố định; 31 cột ngày chia
  // đều phần còn lại. Vừa màn hình ngang là mục tiêu: bảng phải nằm
  // trọn trong khung, không bắt cuộn ngang trên máy tính.
  const colg = el('colgroup');
  colg.appendChild(el('col', { style: 'width:30px' }));
  colg.appendChild(el('col', { style: 'width:170px' }));
  for (let c = 0; c < soNgay; c++) colg.appendChild(el('col'));
  colg.appendChild(el('col', { style: 'width:36px' }));
  colg.appendChild(el('col', { style: 'width:84px' }));
  tbl.appendChild(colg);

  // Hàng 1: TÊN CÔNG TY | tiêu đề phiếu | Mã Hiệu
  const tr1 = el('tr');
  tr1.appendChild(el('th', { class: 'cc-td cc-td--tieu-de', colspan: '2', scope: 'row' }, TEN_CONG_TY));
  tr1.appendChild(el('td', {
    class: 'cc-td cc-td--tieu-de cc-td--giua', colspan: String(soNgay),
  }, 'BẢNG CHẤM CÔNG TÀI XẾ NHÀ MÁY TASAGO TNT'));
  tr1.appendChild(el('td', { class: 'cc-td cc-td--tieu-de', colspan: '2' }, 'Mã Hiệu'));
  tbl.appendChild(tr1);

  // Hàng 2: THÁNG ... NĂM ...
  const tr2 = el('tr');
  tr2.appendChild(el('td', { class: 'cc-td cc-td--tieu-de', colspan: '2' }, ''));
  tr2.appendChild(el('td', {
    class: 'cc-td cc-td--tieu-de cc-td--giua', colspan: String(soNgay),
  }, 'THÁNG  ' + String(tT).padStart(2, '0') + '   NĂM      ' + namN));
  tr2.appendChild(el('td', { class: 'cc-td cc-td--tieu-de', colspan: '2' }, 'Ngày Hiệu Lực'));
  tbl.appendChild(tr2);

  // Hàng 3: tiêu đề cột (Stt, HỌ TÊN, 01..31, TC, Ghi chú)
  const tr3 = el('tr');
  tr3.appendChild(el('th', { class: 'cc-td cc-th', rowspan: '2', scope: 'col' }, 'Stt'));
  tr3.appendChild(el('th', { class: 'cc-td cc-th', rowspan: '2', scope: 'col' }, 'HỌ TÊN'));
  for (let ngay = 1; ngay <= soNgay; ngay++) {
    tr3.appendChild(el('th', { class: 'cc-td cc-th cc-th--ngay', scope: 'col' },
      String(ngay).padStart(2, '0')));
  }
  tr3.appendChild(el('th', { class: 'cc-td cc-th', rowspan: '2', scope: 'col' }, 'TC'));
  tr3.appendChild(el('th', { class: 'cc-td cc-th', rowspan: '2', scope: 'col' }, 'Ghi chú'));
  tbl.appendChild(tr3);

  // Hàng 4: thứ trong tuần dưới mỗi ngày (T2..CN, Chủ nhật đỏ)
  const tr4 = el('tr');
  for (let ngay = 1; ngay <= soNgay; ngay++) {
    const thu = new Date(namN, tT - 1, ngay).getDay(); // 0 = Chủ nhật
    tr4.appendChild(el('th', {
      class: 'cc-td cc-th cc-th--thu' + (thu === 0 ? ' cc-th--cn' : ''),
      scope: 'col',
    }, thu === 0 ? 'CN' : 'T' + thu));
  }
  tbl.appendChild(tr4);

  // ---- Các dòng tài xế ----
  bang.dong.forEach((d, i) => {
    const tr = el('tr', { class: 'cc-dong-tai-xe', 'data-tai-xe': d.taiXe.id });
    tr.appendChild(el('td', { class: 'cc-td' }, String(i + 1)));
    tr.appendChild(el('td', { class: 'cc-td cc-td--ten' }, d.taiXe.ho_ten || ''));

    for (let ngay = 1; ngay <= soNgay; ngay++) {
      const t = d.days[ngay - 1] || null;
      const td = el('td', {
        class: 'cc-td cc-td--ngay' + (t ? ' cc-ngay--' + t : ''),
        'data-tai-xe': d.taiXe.id,
        'data-ngay': String(ngay),
        role: 'button',
        tabindex: '0',
        title: 'Ngày ' + ngay + ': ' + nhanCua(t),
        'aria-label': (d.taiXe.ho_ten || '') + ', ngày ' + ngay + ': ' + nhanCua(t),
      }, kyHieuCua(t));
      tr.appendChild(td);
    }

    tr.appendChild(el('td', { class: 'cc-td cc-td--so' }, String(d.soTC)));

    const oGhi = el('td', { class: 'cc-td cc-td--ghi' });
    const oNhan = el('input', {
      class: 'cc-ghi-chu',
      type: 'text',
      'data-tai-xe': d.taiXe.id,
      value: d.ghiChu || '',
      autocomplete: 'off',
      placeholder: '—',
      'aria-label': 'Ghi chú của ' + (d.taiXe.ho_ten || ''),
    });
    oNhan.addEventListener('input', () => { trangThai.bienDoi = true; });
    oGhi.appendChild(oNhan);
    tr.appendChild(oGhi);

    tbl.appendChild(tr);
  });

  // ---- Dòng tổng cuối ----
  const trTong = el('tr', { class: 'cc-dong-tong' });
  trTong.appendChild(el('td', { class: 'cc-td cc-td--nhan-tong', colspan: '2' }, 'Tổng cộng'));

  for (let ngay = 1; ngay <= soNgay; ngay++) {
    // Cột ngày: đếm số người có mặt đúng ngày này. Đây là con số đối
    // chiếu trực tiếp với dòng cuối của phiếu giấy.
    const so = bang.dong.filter((d) => TINH_VAO_TONG_CONG.has(d.days[ngay - 1])).length;
    trTong.appendChild(el('td', {
      class: 'cc-td cc-td--so cc-td--so--ngay',
      'data-ngay': String(ngay),
    }, String(so)));
  }
  const tongTC = bang.dong.reduce((s, d) => s + d.soTC, 0);
  trTong.appendChild(el('td', { class: 'cc-td cc-td--so cc-td--so--tong' }, String(tongTC)));
  trTong.appendChild(el('td', { class: 'cc-td' }, ''));
  tbl.appendChild(trTong);

  khung.appendChild(tbl);
  the.appendChild(khung);
  vung.appendChild(the);

  ganSuKienBang(vung);

  const tomTat = document.getElementById('cham-cong-tom-tat');
  if (tomTat) tomTat.textContent = moTaTat(trangThai, soTaiXe);
}

/** Gắn sự kiện bấm/kéo/menu cho các ô ngày trong vùng. */
function ganSuKienBang(vung) {
  const oBang = vung.querySelector('.bang--cham-cong');
  if (!oBang) return;

  // ---- Chuột: bấm để đổi, chuột phải để mở menu ----
  oBang.addEventListener('contextmenu', (e) => {
    const thongTin = oTuThe(e.target);
    if (!thongTin) return;
    e.preventDefault();
    moMenu(thongTin.td, thongTin.txId, thongTin.ngay);
  });

  oBang.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const thongTin = oTuThe(e.target);
    if (!thongTin) return;
    dongMenu();

    const cu = dongCua(thongTin.txId);
    const dang = cu ? cu.days[thongTin.ngay - 1] || null : null;
    const i = VONG_BAM.indexOf(dang);
    const keTiep = VONG_BAM[(i + 1) % VONG_BAM.length];

    trangThai.keo = { txId: thongTin.txId, trangThai: keTiep, daKeo: false };
    trangThai.keoDaVao = new Set();

    datTrangThai(thongTin.txId, thongTin.ngay, keTiep);
    trangThai.keoDaVao.add(thongTin.txId + ':' + thongTin.ngay);
    e.preventDefault();
  });

  // Kéo qua các ô khác trong CÙNG một hàng: tích liên tục như tô Excel.
  // Khác hàng thì dừng — kéo dọc bảng dễ thành cuộn trang, không phải ý
  // muốn tích cả cột ngày cho nhiều người.
  oBang.addEventListener('mouseover', (e) => {
    if (!trangThai.keo) return;
    const thongTin = oTuThe(e.target);
    if (!thongTin || thongTin.txId !== trangThai.keo.txId) return;
    const khoa = thongTin.txId + ':' + thongTin.ngay;
    if (trangThai.keoDaVao.has(khoa)) return;
    trangThai.keoDaVao.add(khoa);
    trangThai.keo.daKeo = true;
    datTrangThai(thongTin.txId, thongTin.ngay, trangThai.keo.trangThai);
  });

  const ketThucKeo = () => { trangThai.keo = null; };
  document.addEventListener('mouseup', ketThucKeo);
  window.addEventListener('blur', ketThucKeo);

  // ---- Bàn phím: Enter/Space cũng đổi được, như một nút ----
  oBang.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const thongTin = oTuThe(e.target);
    if (!thongTin) return;
    e.preventDefault();
    const cu = dongCua(thongTin.txId);
    const dang = cu ? cu.days[thongTin.ngay - 1] || null : null;
    const i = VONG_BAM.indexOf(dang);
    datTrangThai(thongTin.txId, thongTin.ngay, VONG_BAM[(i + 1) % VONG_BAM.length]);
  });

  // ---- Điện thoại: giữ lâu mở menu ----
  let giuLong = null;
  oBang.addEventListener('touchstart', (e) => {
    const thongTin = oTuThe(e.target);
    if (!thongTin) return;
    giuLong = setTimeout(() => {
      giuLong = null;
      moMenu(thongTin.td, thongTin.txId, thongTin.ngay);
    }, 450);
  }, { passive: true });
  const boBo = () => {
    if (giuLong) { clearTimeout(giuLong); giuLong = null; }
  };
  oBang.addEventListener('touchend', boBo);
  oBang.addEventListener('touchmove', boBo);
}

// =====================================================================
// LƯU
// =====================================================================

/**
 * Lưu TOÀN BỘ tháng: mỗi tài xế đã có ô tích là một lần upsert.
 *
 * Vì sao lưu cả tháng thay vì từng ô: người chấm tích 24 người rồi mới
 * bấm một lần, giống phát phiếu giấy. Bấm lưu 24 lần vừa chậm vừa dễ
 * quên người cuối cùng.
 *
 * Người chưa tích ô nào thì bỏ qua: tạo một dòng rỗng cho 24 người là
 * rác trong database và làm mất ý nghĩa của "chưa chấm".
 */
async function luuCaThang(nut) {
  if (trangThai.dangLuu) return;
  trangThai.dangLuu = true;
  const khoiPhuc = dangLuu(nut, 'Đang lưu...');

  try {
    const phien = layPhien();
    const soBoi = phien ? phien.profile?.id : null;

    // Chỉ lưu người có ít nhất một ô tích hoặc có ghi chú.
    const seLuu = trangThai.taiXe
      .map((tx) => ({ tx, cu: dongCua(tx.id) }))
      .filter(({ tx, cu }) => {
        const days = cu && Array.isArray(cu.days) ? cu.days : [];
        const coTich = days.some((t) => Boolean(t));
        const oNhan = document.querySelector(
          'input.cc-ghi-chu[data-tai-xe="' + cssChay(tx.id) + '"]'
        );
        const coGhi = Boolean(oNhan && oNhan.value.trim());
        return coTich || coGhi;
      });

    if (seLuu.length === 0) {
      baoLoi('Chưa tích ô nào để lưu.');
      return;
    }

    let thanhCong = 0;
    const thatBai = [];

    for (const { tx, cu } of seLuu) {
      const days = cu && Array.isArray(cu.days) ? cu.days.slice() : [];
      const oNhan = document.querySelector(
        'input.cc-ghi-chu[data-tai-xe="' + cssChay(tx.id) + '"]'
      );
      const ghiChu = oNhan ? oNhan.value.trim() : '';

      const kq = await luuChamCong({
        taiXeId: tx.id,
        thang: trangThai.thang,
        days,
        ghiChu,
        soBoi,
      });

      if (!kq.ok) {
        thatBai.push((tx.ho_ten || '') + ': ' + kq.loi);
        continue;
      }
      thanhCong += 1;

      // Cập nhật bộ nhớ để bảng khỏi tải lại (mất vị trí cuộn).
      if (cu) {
        cu.days = days;
        cu.ghi_chu = ghiChu || null;
        cu.sua_luc = new Date().toISOString();
      } else {
        trangThai.dong.push({
          id: kq.data?.id || null,
          tai_xe_id: tx.id,
          thang: trangThai.thang,
          days,
          ghi_chu: ghiChu || null,
          sua_luc: new Date().toISOString(),
        });
      }
    }

    if (thatBai.length > 0) {
      // Báo đúng ai không lưu được: im lặng bỏ qua là cách dễ mất công
      // người chấm mà không ai biết.
      baoLoi('Lưu được ' + thanhCong + ' người, ' + thatBai.length + ' người lỗi: ' +
        thatBai.slice(0, 3).join(' | '));
      return;
    }

    // Đã lưu xong: bản gốc giờ là dữ liệu vừa lưu, để khỏi còn tô vàng.
    for (const { tx } of seLuu) {
      const cu2 = dongCua(tx.id);
      if (cu2) ghiNhanBanGoc(tx.id, cu2.days);
    }

    trangThai.bienDoi = false;
    capNhatSoLieu();
    baoThanhCong('Đã lưu ' + soVN(thanhCong) + ' tài xế — ' + thangVN(trangThai.thang) + '.');
    themLichSu('Chấm công ' + soVN(thanhCong) + ' tài xế ' + thangVN(trangThai.thang) + '.', 'cham-cong');
  } finally {
    trangThai.dangLuu = false;
    khoiPhuc();
  }
}

/** Hỏi có bỏ đi khi còn ô chưa lưu. Trả về true nếu được bỏ đi. */
export async function hoiBoDi() {
  if (!trangThai.bienDoi) return true;
  const ok = await (import('./ui.js').then((m) => m.xacNhan)({
    tieuDe: 'Bỏ thay đổi chưa lưu?',
    noiDung: 'Bảng công còn ô đã tích nhưng chưa bấm "Lưu tháng". ' +
      'Bỏ đi sẽ mất phần chưa lưu đó.',
    nutDongY: 'Bỏ đi',
    nutHuy: 'Ở lại',
  }));
  return Boolean(ok);
}

// =====================================================================
// XUẤT EXCEL
// =====================================================================

/**
 * Xuất file .xlsx đúng mẫu phiếu: tên công ty, tiêu đề, THÁNG/NĂM,
 * tiêu đề cột hai hàng (ngày + thứ), các dòng tài xế, dòng tổng cuối.
 *
 * O ngày để CHỮ (không phải số) vì trong phiếu có ô ghi "P", "T", "VS":
 * số hóa một phần sẽ làm mất ký hiệu và Excel sẽ tự canh lại cột.
 *
 * Dữ liệu là bảng đang hiện trên màn hình, không gọi lại database:
 * file xuất ra phải đúng cái người dùng đang thấy, kể cả khi có ô vừa
 * tích mà chưa lưu (đã chặn ở nút Xuất).
 */
export async function xuatExcelChamCong(thang, bang) {
  const soNgay = (bang && bang.soNgay) || soNgayTrongThang(thang);
  const [nam, t] = String(thang).split('-');
  // Số và tháng dạng số, dùng cho cả tiêu đề lẫn đếm ngày hiệu lực.
  const namN = Number(nam);
  const tT = Number(t);
  const rows = [];

  // ---- Ngày hiệu lực: số ngày KHÔNG phải Chủ nhật trong tháng này. ----
  // Phiếu giấy có ô này ngay cạnh "Ngày Hiệu Lực"; trước đây nhãn có mà
  // ô để trống. Đếm theo lịch, vì đó là con số của tháng, không phụ thuộc
  // ai tích gì.
  let ngayHieuLuc = 0;
  for (let ngay = 1; ngay <= soNgay; ngay++) {
    if (new Date(namN, tT - 1, ngay).getDay() !== 0) ngayHieuLuc += 1;
  }

  // ---- Hàng 1: TÊN CÔNG TY | tiêu đề phiếu | Mã Hiệu ----
  rows.push(r([
    { colspan: 2, value: TEN_CONG_TY, kien: 2, can: 'giua' },
    { colspan: soNgay, value: '', kien: 2, can: 'giua' },
    { colspan: 2, value: 'Mã Hiệu', kien: 2 },
  ]));

  // ---- Hàng 2: tên phiếu + ô Ngày Hiệu Lực ----
  rows.push(r([
    { colspan: 2, value: '', kien: 2 },
    {
      colspan: soNgay,
      value: 'BẢNG CHẤM CÔNG TÀI XẾ NHÀ MÁY TASAGO TNT',
      kien: 2,
      can: 'giua',
    },
    { colspan: 1, value: 'Ngày Hiệu Lực', kien: 2 },
    // Số ngày hiệu lực: chữ, vì đây là chỉ tiêu của phiếu chứ không
    // phải lượng để cộng.
    { colspan: 1, value: String(ngayHieuLuc), kien: 3, can: 'giua', chu: true },
  ]));

  // ---- Hàng 3: THÁNG ... NĂM ... ----
  rows.push(r([
    { colspan: 2, value: '', kien: 2 },
    {
      colspan: soNgay,
      value: 'THÁNG  ' + String(t).padStart(2, '0') + '   NĂM      ' + nam,
      kien: 2,
      can: 'giua',
    },
    { colspan: 2, value: '', kien: 2 },
  ]));

  // ---- Hàng 4: Stt | HỌ TÊN | 01..31 | TC | Ghi chú ----
  rows.push(r([
    { colspan: 1, value: 'Stt', kien: 3 },
    { colspan: 1, value: 'HỌ TÊN', kien: 3 },
    ...Array.from({ length: soNgay }, (_, i) => ({
      // chu: true — o ngay phai in ra '01', '02', ... nhu phieu giay.
      // De dang so thi Excel hien 1, 2, 3 (mat so 0 dau).
      colspan: 1, value: String(i + 1).padStart(2, '0'), kien: 11, chu: true,
    })),
    { colspan: 1, value: 'TC', kien: 3 },
    { colspan: 1, value: 'Ghi chú', kien: 3 },
  ]));

  // ---- Hàng 5: thứ trong tuần ----
  rows.push(r([
    { colspan: 2, value: '', kien: 3 },
    ...Array.from({ length: soNgay }, (_, i) => {
      const thu = new Date(namN, tT - 1, i + 1).getDay();
      return { colspan: 1, value: thu === 0 ? 'CN' : 'T' + thu, kien: 11 };
    }),
    { colspan: 2, value: '', kien: 3 },
  ]));

  // ---- Các dòng tài xế ----
  bang.dong.forEach((d, i) => {
    const cells = [
      { colspan: 1, value: String(i + 1), kien: 7, can: 'giua' },
      { colspan: 1, value: d.taiXe.ho_ten || '', kien: 7 },
    ];
    for (let ngay = 1; ngay <= soNgay; ngay++) {
      // chu: true — '1' là ký hiệu đi làm, không phải con số 1. Không
      // đặt thì Excel hiểu là số, canh phải ô đó và bảng lệch kiểu.
      cells.push({ colspan: 1, value: kyHieuCua(d.days[ngay - 1]), kien: 10, chu: true });
    }
    // TC: dem truc tiep tu mang ngay cua dong nay. KHONG dung d.soTC:
    // dong tong cuoi cung dem bang demTC(days), dung hai nguoi tinh la
    // cach de hai con so lech nhau trong cung mot file.
    // De dang SO de cong va doi chieu trong Excel duoc.
    cells.push({ colspan: 1, value: String(demTC(d.days)), kien: 7, can: 'giua' });
    cells.push({ colspan: 1, value: d.ghiChu || '', kien: 7 });
    rows.push(r(cells));
  });

  // ---- Dòng tổng cuối: mỗi cột ngày là số người có mặt ngày đó ----
  let tongTC = 0;
  for (const d of bang.dong) tongTC += demTC(d.days);

  rows.push(r([
    { colspan: 2, value: 'Tổng cộng', kien: 5 }, 
    ...Array.from({ length: soNgay }, (_, i) => {
      const so = bang.dong.filter((d) => TINH_VAO_TONG_CONG.has(d.days[i])).length;
      return { colspan: 1, value: String(so), kien: 5, can: 'giua' };
    }),
    { colspan: 1, value: String(tongTC), kien: 5, can: 'giua' },
    { colspan: 1, value: '', kien: 13 },
  ]));

  // ---- Chữ ký: giống mọi mẫu phiếu khác trong app ----
  rows.push(r([]));
  rows.push(r([
    { colspan: 6, value: 'Người lập bảng công', kien: 2, can: 'giua' },
    { colspan: 6, value: 'Giám đốc', kien: 2, can: 'giua' },
  ]));
  rows.push(r([]));
  rows.push(r([
    { colspan: 6, value: '(Ký, ghi rõ họ tên)', kien: 9 },
    { colspan: 6, value: '(Ký, ghi rõ họ tên)', kien: 9 },
  ]));

  // ---- Độ rộng cột ----
  // Stt + HO TEN + cac ngay + TC + ghi chu. Con so duoi day la do rong
  // tinh theo ky tu cua Excel, da doi bang so ngay thuc te de bang luon
  // can trang, khong phong to theo thang 31 ngay.
  const RONG_STT = 4.5;
  const RONG_TEN = 20;
  const RONG_NGAY = 3.5;   // 'VS' + khung: 3.5 la vo
  const RONG_TC = 5;
  const RONG_GHI = 14;

  const cotRong = [RONG_STT, RONG_TEN]
    .concat(Array.from({ length: soNgay }, () => RONG_NGAY))
    .concat([RONG_TC, RONG_GHI]);

  // ---- In ap ----
  // Ngang + vua chieu ngang: 35 cot nay chi vo khi in ngang. Ghim 2 cot
  // dau va 5 dong dau (ten cong ty -> thu trong tuan) de keu ngang hay
  // doc deu con biet do la ai va ngay bao nhieu.
  const blob = await xlsx({
    rows,
    cotRong,
    tenSheet: 'bang-cham-cong',
    inAp: {
      huong: 'landscape',
      vuaNgang: 1,
      vuaDoc: 0,
      freezeCot: 2,
      freezeDong: 5,
      tieuDeDen: 5,
    },
  });

  taiXuong(blob, 'bang-cham-cong-' + thang + '.xlsx');
  baoThanhCong('Đã xuất bảng chấm công tháng ' + String(t).padStart(2, '0') + '/' + nam +
    '. Mở bằng Excel.');
  return true;
}

// =====================================================================
// ĐIỀU KHIỂN CHUNG (tháng, nút quay) — do cham-cong.js gọi
// =====================================================================

/** Trạng thái hiện tại, để cham-cong.js đọc/đặt tháng. */
export function trangThaiBang() {
  return trangThai;
}

/** Mở bảng: gắn sự kiện một lần, rồi tải dữ liệu tháng đang chọn. */
export async function moBang(thang) {
  if (!trangThai.dangMo) {
    trangThai.dangMo = true;
    ganSuKienDieuChuyen();
  }
  trangThai.thang = trangThai.thang || thang;

  if (trangThai.dangTai) return;
  trangThai.dangTai = true;
  trangThai.bienDoi = false;

  const vung = document.getElementById('cham-cong-noi-dung');
  const tomTat = document.getElementById('cham-cong-tom-tat');
  if (tomTat) tomTat.textContent = 'Đang tải...';

  try {
    const kq = await taiBang(trangThai.thang);
    if (!kq.ok) {
      baoLoi(kq.loi);
      if (vung) {
        xoaCon(vung);
        vung.appendChild(el('p', { class: 'bang__trong' }, 'Không tải được dữ liệu chấm công.'));
      }
      if (tomTat) tomTat.textContent = '';
      return;
    }
    veBang(vung);
  } finally {
    trangThai.dangTai = false;
  }
}

/** Đổi tháng từ bên ngoài (ô chọn tháng, nút trước/sau). */
export async function chuyenThangBang(thangMoi) {
  trangThai.thang = thangMoi;
  await moBang(thangMoi);
}

/** Gắn sự kiện cho các nút điều khiển tháng. */
function ganSuKienDieuChuyen() {
  const oThang = document.getElementById('cham-cong-thang');
  if (oThang) {
    oThang.value = trangThai.thang;
    oThang.addEventListener('change', async () => {
      const v = String(oThang.value || '').trim();
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) {
        oThang.value = trangThai.thang;
        return;
      }
      if (!(await hoiBoDi())) {
        oThang.value = trangThai.thang;
        return;
      }
      await chuyenThangBang(v);
    });
  }

  const nutTruoc = document.getElementById('nut-thang-truoc');
  if (nutTruoc) {
    nutTruoc.addEventListener('click', async () => {
      if (!(await hoiBoDi())) return;
      await diChuyen(-1);
    });
  }
  const nutSau = document.getElementById('nut-thang-sau');
  if (nutSau) {
    nutSau.addEventListener('click', async () => {
      if (!(await hoiBoDi())) return;
      await diChuyen(1);
    });
  }
}

/** Nhảy sang tháng trước/sau, có kiểm tra chưa lưu. */
async function diChuyen(buoc) {
  const [nam, t] = trangThai.thang.split('-').map(Number);
  const m = t + buoc;
  let namMoi = nam;
  let tMoi = m;
  if (m < 1) { tMoi = 12; namMoi = nam - 1; }
  if (m > 12) { tMoi = 1; namMoi = nam + 1; }
  const moi = namMoi + '-' + String(tMoi).padStart(2, '0');
  const oThang = document.getElementById('cham-cong-thang');
  if (oThang) oThang.value = moi;
  await chuyenThangBang(moi);
}
