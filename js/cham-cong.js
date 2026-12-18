// =====================================================================
// js/cham-cong.js
// Tab CHẤM CÔNG THEO NGÀY (quan-tri.html, tab data-tab="cham-cong").
//
// CÁCH DÙNG
//   Chọn tài xế -> lưới hiện đúng các ngày trong tháng đó (1, 2, 3...
//   đến 28/29/30/31 tùy tháng). Bấm vào một ngày để đổi trạng thái:
//
//     bấm lần 1: Công
//     bấm lần 2: Nghỉ phép
//     bấm lần 3: Nghỉ không phép
//     bấm lần 4: Đi trễ
//     bấm lần 5: Về sớm
//     bấm lần 6: Không chấm
//     bấm lần 7: xóa tích (ngày trở về chưa chấm)
//
//   Bấm phải (chuột phải) hoặc giữ lâu để mở menu chọn thẳng trạng thái,
//   khỏi bấm 6 lần khi muốn đặt "Nghỉ không phép" ngay.
//
//   Số công / nghỉ / trễ tự đếm ngay trên đầu bảng — không ai phải gõ
//   số và cũng không ai đếm sai.
//
//   12 tháng: lưới dựng theo tháng đang chọn, đổi tháng là lưới tự dựng
//   lại đúng số ngày của tháng đó (tháng 2 năm nhuận 29 ngày vẫn đúng).
//   Nút "Cả năm" cho thấy cả 12 tháng của một người trong một màn hình.
//
// DỮ LIỆU
//   Mỗi tài xế mỗi tháng MỘT dòng trong cham_cong_tai_xe; cột days là
//   mảng trạng thái theo thứ tự ngày (vị trí 0 = ngày 1). Xem
//   sql/23-cham-cong-theo-thang.sql và sql/24-cham-cong-theo-ngay.sql.
//
//   Không có gì phải bấm "tạo tháng mới": tháng nào chưa có dòng là
//   tháng chưa chấm, bấm tích rồi Lưu là xong.
// =====================================================================

import { layPhien, coQuyen } from './auth.js';
import {
  bangChamCongCuaThang,
  veBangNgang,
  xuatExcelChamCong,
} from './cham-cong-bang.js';
import {
  docChamCongTheoThang,
  docChamCongCaNam,
  docDanhMuc,
  luuChamCong,
  doiThang,
  thangNay,
  thangVN,
  soNgayTrongThang,
  demChamCong,
  TRANG_THAI_NGAY,
  NHAN_TRANG_THAI_NGAY,
  TRANG_THAI_TINH_LA_NGAY_DI_LAM,
} from './db.js';
import {
  el,
  xoaCon,
  baoLoi,
  baoThanhCong,
  nutIcon,
  themLichSu,
  soVN,
  xacNhan,
  dangLuu,
} from './ui.js';

// ---------------------------------------------------------------------
// Màu và chữ tắt của từng trạng thái. Tách ra đây để cả lưới ngày,
// chú giải và bảng "Cả năm" dùng chung một bộ màu — đổi màu ở một chỗ.
// ---------------------------------------------------------------------
const MAU = {
  cong: 'cham-cong--cong',
  nghi: 'cham-cong--nghi',
  k_phep: 'cham-cong--k-phep',
  tre: 'cham-cong--tre',
  som: 'cham-cong--som',
  khong: 'cham-cong--khong',
};

/** Chữ đặt vào ô ngày: ngắn, để vừa ô vuông trên điện thoại. */
const CHU_TAT = {
  cong: 'C',
  nghi: 'NP',
  k_phep: 'KP',
  tre: 'T',
  som: 'VS',
  khong: 'K',
};

/**
 * Thứ tự vòng bấm. Bắt đầu bằng 'cong' vì đó là trạng thái phổ biến
 * nhất: người chấm quen bấm liên tục cho các ngày đi làm.
 */
const VONG_BAM = ['cong', 'nghi', 'k_phep', 'tre', 'som', 'khong', null];

/** Ngày trong tuần bắt đầu từ: 2 = Thứ Hai (theo chuẩn Việt Nam). */
const BAT_DAU_TUAN = 2;

// ---------------------------------------------------------------------
// Trạng thái
// ---------------------------------------------------------------------
const trangThai = {
  dangMo: false, // đã gắn sự kiện chưa (chỉ gắn một lần)
  cheDo: 'thang', // 'thang' = lưới từng ngày |
  //               'nam'   = 12 tháng của một người
  //               'bang'  = bảng ngang dạng phiếu giấy (xuất Excel)
  thang: thangNay(),
  taiXe: [], // danh mục tài xế đang dùng
  taiXeDangChon: null, // id tài xế đang xem trên lưới
  dong: [], // các dòng cham_cong_tai_xe của tháng đang xem
  dongNam: [], // các dòng của cả năm đang xem (chỉ dùng cho bảng "Cả năm")
  dangTai: false,
  dangLuu: false,
  bienDoi: false, // có thay đổi chưa lưu (để cảnh báo khi đổi tháng)
};

function idCuaDong(taiXeId) {
  return 'cc-' + String(taiXeId).replace(/[^a-zA-Z0-9]/g, '');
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

// =====================================================================
// MỞ TAB
// =====================================================================
export async function moChamCong() {
  if (!trangThai.dangMo) {
    trangThai.dangMo = true;
    ganSuKien();
  }

  const oThang = document.getElementById('cham-cong-thang');
  if (oThang && oThang.value !== trangThai.thang) oThang.value = trangThai.thang;

  await taiDuLieu();
}

async function taiDuLieu() {
  if (trangThai.dangTai) return;
  trangThai.dangTai = true;
  trangThai.bienDoi = false;

  const tomTat = document.getElementById('cham-cong-tom-tat');
  if (tomTat) tomTat.textContent = 'Đang tải...';

  try {
    if (trangThai.taiXe.length === 0) {
      // Chỉ lấy tài xế đang dùng. Người ngừng dùng không chấm mới nữa;
      // lịch cũ vẫn còn trong database nếu cần tra lại.
      const kqTx = await docDanhMuc('tai_di_xe');
      trangThai.taiXe = kqTx.ok ? kqTx.data : [];
      if (trangThai.taiXe.length > 0 && !trangThai.taiXeDangChon) {
        trangThai.taiXeDangChon = trangThai.taiXe[0].id;
      }
    }

    const kq = await docChamCongTheoThang(trangThai.thang);
    if (!kq.ok) {
      baoLoi(kq.loi);
      veLoi('Không tải được dữ liệu chấm công.');
      if (tomTat) tomTat.textContent = '';
      return;
    }
    trangThai.dong = kq.data;

    veBangChonTaiXe();
    veNoiDung();
  } finally {
    trangThai.dangTai = false;
  }
}

function veLoi(chu) {
  const vung = document.getElementById('cham-cong-noi-dung');
  if (!vung) return;
  xoaCon(vung);
  vung.appendChild(el('p', { class: 'bang__trong' }, chu));
}

// =====================================================================
// BẢNG CHỌN TÀI XẾ (dọc trái trên điện thoại, hàng trên cùng trên máy)
// =====================================================================
function veBangChonTaiXe() {
  const vung = document.getElementById('cham-cong-chon-tai-xe');
  if (!vung) return;
  xoaCon(vung);

  if (trangThai.taiXe.length === 0) {
    vung.appendChild(el('p', { class: 'chu-nho mb-0' }, 'Chưa có tài xế nào trong danh mục.'));
    return;
  }

  const nhom = el('div', { class: 'cham-cong-tai-xe' });
  for (const tx of trangThai.taiXe) {
    const dangChon = tx.id === trangThai.taiXeDangChon;
    const nut = el('button', {
      type: 'button',
      class: 'cham-cong-tai-xe__nut' + (dangChon ? ' dang-o' : ''),
      'aria-pressed': dangChon ? 'true' : 'false',
    });
    const cu = dongCua(tx.id);
    const soNgay = cu ? demChamCong(cu.days).soNgayDaCham : 0;

    nut.appendChild(el('span', { class: 'cham-cong-tai-xe__ten' }, tx.ho_ten || ''));
    if (tx.ma) nut.appendChild(el('span', { class: 'chu-nho cham-cong-tai-xe__ma' }, tx.ma));
    // Hiện nhanh số ngày đã tích ngay trong danh sách: khỏi bấm từng
    // người để biết ai chưa chấm.
    nut.appendChild(
      el('span', {
        class: 'cham-cong-tai-xe__so' + (soNgay === 0 ? ' cham-cong-tai-xe__so--trong' : ''),
      }, soNgay === 0 ? 'chưa chấm' : soVN(soNgay) + ' ngày')
    );

    nut.addEventListener('click', () => chonTaiXe(tx.id));
    nhom.appendChild(nut);
  }
  vung.appendChild(nhom);
}

async function chonTaiXe(txId) {
  if (txId === trangThai.taiXeDangChon) return;
  if (trangThai.bienDoi && !(await hoiBoDi())) return;

  trangThai.taiXeDangChon = txId;
  trangThai.bienDoi = false;
  veBangChonTaiXe();
  veNoiDung();
}

/** Cảnh báo khi đang có thay đổi chưa lưu mà muốn đổi tháng / người. */
async function hoiBoDi() {
  return xacNhan({
    tieuDe: 'Chưa lưu thay đổi',
    noiDung: 'Có ngày vừa đổi trạng thái nhưng chưa bấm Lưu. Chuyển đi thì phần đó mất.',
    chuNutDong: 'Bỏ thay đổi',
    chuNutHuy: 'Ở lại',
    nguyHiem: true,
  });
}

// =====================================================================
// NỘI DUNG: lưới một tháng HOẶC 12 tháng của một người
// =====================================================================
async function veNoiDung() {
  const vung = document.getElementById('cham-cong-noi-dung');
  if (!vung) return;
  xoaCon(vung);

  if (trangThai.taiXe.length === 0) {
    vung.appendChild(el('p', { class: 'bang__trong' }, 'Chưa có tài xế nào trong danh mục.'));
    return;
  }

  if (trangThai.cheDo === 'bang') {
    // Bảng ngang dựa trên danh sách tài xế và toàn bộ dữ liệu tháng,
    // không phụ thuộc người đang chọn trên lưới.
    await veBang(vung);
    return;
  }
  if (trangThai.cheDo === 'nam') {
    vung.appendChild(veNam());
  } else {
    vung.appendChild(veThang());
  }
  capNhatTomTat();
}

// ---------------------------------------------------------------------
// Lưới MỘT THÁNG
// ---------------------------------------------------------------------
function veThang() {
  const tx = trangThai.taiXe.find((x) => x.id === trangThai.taiXeDangChon);
  if (!tx) return el('div');

  const soNgay = soNgayTrongThang(trangThai.thang);
  const mang = mangNgayCua(tx.id);
  const cu = dongCua(tx.id);

  const the = el('div', { class: 'the the--trong', id: 'cham-cong-kiem' });
  const dau = el('div', { class: 'the__dau' });
  dau.appendChild(el('h2', {}, tx.ho_ten || ''));
  if (cu && cu.sua_luc) {
    const nho = el('p', { class: 'chu-nho mb-0' }, 'Sửa lần cuối: ' + lucNgan(cu.sua_luc));
    dau.appendChild(nho);
  }
  the.appendChild(dau);

  // ---- Chú giải + nút chọn nhanh ----
  the.appendChild(veChuGiaiVaChonNhanh(tx, soNgay));

  // ---- Lưới ngày ----
  the.appendChild(veLuoiNgay(tx, soNgay, mang));

  // ---- Ghi chú + Lưu ----
  the.appendChild(veGhiChuVaLuu(tx, cu));

  return the;
}

/**
 * Lưới ngày: mỗi ngày một ô vuông, bấm để đổi trạng thái.
 *
 * Vì sao xếp theo TUẦN (7 cột) thay vì dãy 1..31: người chấm nhìn vào
 * quen mắt như xem lịch, dễ nhận ra ngày Chủ nhật và ngày nghỉ cuối
 * tuần. Ô thứ 8 luôn là Chủ nhật — đặt lịch bắt đầu từ Thứ Hai.
 */
function veLuoiNgay(tx, soNgay, mang) {
  const框 = el('div', { class: 'cham-cong-luoi' });

  // Hàng tên thứ trong tuần
  const tenThu = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  const hangTuan = el('div', { class: 'cham-cong-luoi__dau' });
  for (const t of tenThu) hangTuan.appendChild(el('span', {}, t));
 框.appendChild(hangTuan);

  const vung = el('div', { class: 'cham-cong-luoi__vung' });

  // Ô trống trước ngày 1, để ngày 1 rơi đúng cột thứ trong tuần của nó.
  const [nam, t] = trangThai.thang.split('-').map(Number);
  const thuCuaNgay1 = (new Date(nam, t - 1, 1).getDay() - BAT_DAU_TUAN + 7) % 7;
  for (let i = 0; i < thuCuaNgay1; i++) {
    vung.appendChild(el('span', { class: 'cham-cong-o cham-cong-o--trong' }));
  }

  for (let ngay = 1; ngay <= soNgay; ngay++) {
    const trangThaiNgay = mang[ngay - 1] || null;
    const o = taoONgay(tx, ngay, trangThaiNgay);
    vung.appendChild(o);
  }

 框.appendChild(vung);
  return框;
}

/** Một ô ngày. */
function taoONgay(tx, ngay, trangThaiNgay) {
  const lop = ['cham-cong-o'];
  if (trangThaiNgay) lop.push(MAU[trangThaiNgay] || '');
  else lop.push('cham-cong-o--trong');

  const o = el('button', {
    type: 'button',
    class: lop.join(' '),
    dataset: { ngay: String(ngay) },
    title: 'Ngày ' + ngay + ' — ' + (trangThaiNgay ? NHAN_TRANG_THAI_NGAY[trangThaiNgay] : 'chưa chấm'),
    'aria-label': 'Ngày ' + ngay + ', ' + (trangThaiNgay ? NHAN_TRANG_THAI_NGAY[trangThaiNgay] : 'chưa chấm'),
  });
  o.appendChild(el('span', { class: 'cham-cong-o__ngay' }, String(ngay)));
  o.appendChild(el('span', { class: 'cham-cong-o__chu' }, trangThaiNgay ? CHU_TAT[trangThaiNgay] : ''));

  o.addEventListener('click', () => bamNgay(tx, ngay, o));
  o.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    moMenuTrangThai(tx, ngay, o);
  });
  return o;
}

/** Bấm vào ngày: đi tiếp trong vòng trạng thái, hết vòng thì xóa tích. */
function bamNgay(tx, ngay, o) {
  const mang = mangNgayCua(tx.id);
  const hienTai = mang[ngay - 1] || null;
  const iHienTai = VONG_BAM.indexOf(hienTai);
  const keTiep = VONG_BAM[(iHienTai + 1) % VONG_BAM.length];

  apDatNgay(mang, ngay, keTiep);
  capNhatO(o, ngay, keTiep);
  trangThai.bienDoi = true;
  capNhatSoLieu();
}

/** Đặt trạng thái cho một ngày vào mảng (xóa nếu là null). */
function apDatNgay(mang, ngay, trangThaiNgay) {
  const i = ngay - 1;
  if (trangThaiNgay === null || trangThaiNgay === undefined) {
    // Xóa: phải cắt, không gán null vào mảng — gán null sẽ thành một
    // phần tử thật và demChamCong đếm nhầm là đã chấm.
    if (i < mang.length) mang.splice(i, 1);
  } else if (i < mang.length) {
    mang[i] = trangThaiNgay;
  } else {
    // Ngày xa hơn những ngày đã có: bù bằng null cho đúng vị trí. null
    // nghĩa là "ngày này chưa tích" — khác với không có phần tử nào ở
    // vị trí đó, nên sau khi bù vẫn phân biệt được ngày đã tích.
    while (mang.length < i) mang.push(null);
    mang.push(trangThaiNgay);
  }
}

/** Vẽ lại một ô sau khi đổi trạng thái, khỏi vẽ lại cả lưới. */
function capNhatO(o, ngay, trangThaiNgay) {
  const lop = ['cham-cong-o'];
  if (trangThaiNgay) lop.push(MAU[trangThaiNgay] || '');
  else lop.push('cham-cong-o--trong');
  o.className = lop.join(' ');

  const chu = o.querySelector('.cham-cong-o__chu');
  if (chu) chu.textContent = trangThaiNgay ? CHU_TAT[trangThaiNgay] : '';
  const nhan = 'Ngày ' + ngay + ', ' + (trangThaiNgay ? NHAN_TRANG_THAI_NGAY[trangThaiNgay] : 'chưa chấm');
  o.title = nhan;
  o.setAttribute('aria-label', nhan);
}

/** Menu chọn thẳng trạng thái (bấm phải / giữ lâu). */
function moMenuTrangThai(tx, ngay, o) {
  const cu = o.getBoundingClientRect();
  const menu = el('div', { class: 'cham-cong-menu', id: 'cham-cong-menu' });
  menu.style.left = Math.max(8, cu.left + window.scrollX) + 'px';
  menu.style.top = (cu.bottom + window.scrollY + 4) + 'px';

  const tieuDe = el('p', { class: 'chu-nho cham-cong-menu__tieu-de' }, 'Ngày ' + ngay);
  menu.appendChild(tieuDe);

  for (const t of TRANG_THAI_NGAY) {
    const nut = el('button', { type: 'button', class: 'cham-cong-menu__nut ' + MAU[t] }, NHAN_TRANG_THAI_NGAY[t]);
    nut.addEventListener('click', () => {
      const mang = mangNgayCua(tx.id);
      apDatNgay(mang, ngay, t);
      capNhatO(o, ngay, t);
      trangThai.bienDoi = true;
      capNhatSoLieu();
      dongMenu();
    });
    menu.appendChild(nut);
  }

  const nutXoa = el('button', { type: 'button', class: 'cham-cong-menu__nut cham-cong-menu__xoa' }, 'Xóa tích');
  nutXoa.addEventListener('click', () => {
    const mang = mangNgayCua(tx.id);
    apDatNgay(mang, ngay, null);
    capNhatO(o, ngay, null);
    trangThai.bienDoi = true;
    capNhatSoLieu();
    dongMenu();
  });
  menu.appendChild(nutXoa);

  document.body.appendChild(menu);
  // Đóng khi bấm ra ngoài hoặc bấm Escape — không thì menu nằm đè lên
  // lưới và người dùng không biết cách tắt.
  setTimeout(() => {
    document.addEventListener('click', dongMenu, { once: true });
    document.addEventListener('keydown', function esc(e) {
      if (e.key === 'Escape') {
        dongMenu();
        document.removeEventListener('keydown', esc);
      }
    });
  }, 0);
}

function dongMenu() {
  const menu = document.getElementById('cham-cong-menu');
  if (menu) menu.remove();
}

/** Chú giải màu + các nút chọn nhanh cho cả tháng. */
function veChuGiaiVaChonNhanh(tx, soNgay) {
  const khoi = el('div', { class: 'cham-cong-chu-giai' });

  const chu = el('div', { class: 'cham-cong-chu-giai__mau' });
  for (const t of TRANG_THAI_NGAY) {
    const mot = el('span', { class: 'cham-cong-chu-giai__mot' });
    mot.appendChild(el('i', { class: 'cham-cong-o cham-cong-o--chi ' + MAU[t] }, CHU_TAT[t]));
    mot.appendChild(el('span', {}, NHAN_TRANG_THAI_NGAY[t]));
    chu.appendChild(mot);
  }
  khoi.appendChild(chu);

  // Nút chọn nhanh: "Đi làm hết các ngày", "Đánh dấu cả tháng nghỉ" —
  // dùng khi tài xế làm đủ tháng, khỏi bấm 31 lần.
  const nut = el('div', { class: 'hang-nut mt' });

  const nutLam = el('button', { type: 'button', class: 'nut nut--vien nut--nho' }, 'Đi làm các ngày thường');
  nutLam.addEventListener('click', () => diLamHetCacNgayThuong(tx, soNgay));
  nut.appendChild(nutLam);

  const nutXoa = el('button', { type: 'button', class: 'nut nut--vien nut--nho' }, 'Xóa cả tháng');
  nutXoa.addEventListener('click', () => xoaCaThang(tx));
  nut.appendChild(nutXoa);

  khoi.appendChild(nut);
  return khoi;
}

/**
 * Đặt 'cong' cho mọi ngày THƯỜNG (Thứ Hai → Thứ Bảy), bỏ qua ngày đã
 * tích. Chủ nhật để trống: đó là ngày nghỉ, đánh dấu là đi làm sẽ sai.
 *
 * Vì sao có nút này: người chấm quen bấm liên tục. Có nút thì bấm một
 * lần rồi sửa riêng từng ngày nghỉ, nhanh hơn nhiều so với 26 lần bấm.
 */
async function diLamHetCacNgayThuong(tx, soNgay) {
  const [nam, t] = String(trangThai.thang).split('-').map(Number);
  const mang = mangNgayCua(tx.id);
  let daThem = 0;

  for (let ngay = 1; ngay <= soNgay; ngay++) {
    const thu = new Date(nam, t - 1, ngay).getDay(); // 0 = Chủ nhật
    if (thu === 0) continue;
    if (mang[ngay - 1]) continue; // đã tích gì đó rồi: giữ nguyên
    apDatNgay(mang, ngay, 'cong');
    daThem += 1;
  }

  if (daThem === 0) {
    baoLoi('Không có ngày thường nào để đánh dấu — các ngày đã tích hết rồi.');
    return;
  }

  trangThai.bienDoi = true;
  veNoiDung(); // vẽ lại lưới vì nhiều ô đổi cùng lúc
}

async function xoaCaThang(tx) {
  const dongY = await xacNhan({
    tieuDe: 'Xóa cả tháng này?',
    noiDung:
      'Toàn bộ ngày đã tích của ' + (tx.ho_ten || '') + ' trong ' +
      thangVN(trangThai.thang) + ' sẽ bị xóa trên lưới. Chưa bấm Lưu thì chưa mất gì trên database.',
    chuNutDong: 'Xóa trên lưới',
    nguyHiem: true,
  });
  if (!dongY) return;

  trangThai.dong = trangThai.dong.filter((d) => d.tai_xe_id !== tx.id);
  trangThai.bienDoi = true;
  veBangChonTaiXe();
  veNoiDung();
}

/** Ghi chú + nút Lưu cuối tháng. */
function veGhiChuVaLuu(tx, cu) {
  const khoi = el('div', { class: 'mt-lon' });

  const nhan = el('label', { class: 'nhan', for: 'cham-cong-ghi-chu' }, 'Ghi chú tháng');
  khoi.appendChild(nhan);

  const o = el('input', {
    class: 'o-nhap',
    type: 'text',
    id: 'cham-cong-ghi-chu',
    autocomplete: 'off',
    placeholder: 'Ví dụ: nghỉ tai nạn ngày 12',
  });
  o.value = cu && cu.ghi_chu ? cu.ghi_chu : '';
  o.addEventListener('input', () => { trangThai.bienDoi = true; });
  khoi.appendChild(o);

  const hangNut = el('div', { class: 'hang-nut mt' });
  const nutLuu = nutIcon('ico-luu', 'Lưu', { loai: 'nut--chinh' });
  nutLuu.id = 'nut-luu-cham-cong';
  nutLuu.addEventListener('click', () => luuTaiXe(tx, nutLuu));
  hangNut.appendChild(nutLuu);

  // Chỉ quản trị viên và điều độ ghi được (RLS trong sql/23). Người khác
  // thấy lưới để tra nhưng không có nút, khỏi bấm rồi bị báo lỗi.
  if (!coQuyen('quanLyDanhMuc')) nutLuu.hidden = true;

  khoi.appendChild(hangNut);

  // Số liệu đếm được: đặt id để capNhatSoLieu cập nhật khi bấm ô.
  const soLieu = el('div', { class: 'cham-cong-so-lieu', id: 'cham-cong-so-lieu' });
  khoi.insertBefore(soLieu, hangNut);

  return khoi;
}

/** Lưu một tài xế cho tháng đang xem. */
async function luuTaiXe(tx, nut) {
  if (trangThai.dangLuu) return;
  trangThai.dangLuu = true;
  const khoiPhuc = dangLuu(nut, 'Đang lưu...');

  try {
    const mang = mangNgayCua(tx.id);
    // KHÔNG lọc bỏ ô trống ở đây: vị trí trong mảng chính là ngày trong
    // tháng. Lọc sẽ co mảng lại và làm mất vị trí — tích ngày 1 và ngày
    // 30 sẽ thành ngày 1 và ngày 2 khi đọc lại. luuChamCong bên db.js đã
    // tự chuẩn hóa ô trống thành null và cắn bỏ ngày trống cuối.
    const sach = mang;

    const oGhiChu = document.getElementById('cham-cong-ghi-chu');
    const phien = layPhien();

    const kq = await luuChamCong({
      taiXeId: tx.id,
      thang: trangThai.thang,
      days: sach,
      ghiChu: oGhiChu ? oGhiChu.value : '',
      soBoi: phien ? phien.profile?.id : null,
    });

    if (!kq.ok) {
      baoLoi(kq.loi);
      return;
    }

    const dem = demChamCong(sach);
    baoThanhCong(
      'Đã lưu ' + (tx.ho_ten || '') + ' — ' + thangVN(trangThai.thang) +
      ': ' + soVN(dem.soNgayDiLam) + ' ngày đi làm.'
    );
    themLichSu('Chấm công ' + (tx.ho_ten || '') + ' ' + thangVN(trangThai.thang) + '.', 'cham-cong');

    // Cập nhật ngay vào bộ nhớ, khỏi tải lại: người chấm đang ở giữa
    // lưới, tải lại sẽ làm mất vị trí cuộn.
    let cu = dongCua(tx.id);
    if (cu) {
      cu.days = sach;
      cu.sua_luc = new Date().toISOString();
      if (oGhiChu) cu.ghi_chu = oGhiChu.value.trim() || null;
    } else {
      trangThai.dong.push({
        id: kq.data?.id || null,
        tai_xe_id: tx.id,
        thang: trangThai.thang,
        days: sach,
        ghi_chu: oGhiChu ? oGhiChu.value.trim() || null : null,
        sua_luc: new Date().toISOString(),
      });
    }

    trangThai.bienDoi = false;
    veBangChonTaiXe();
    capNhatSoLieu();
    capNhatTomTat();
  } finally {
    trangThai.dangLuu = false;
    khoiPhuc();
  }
}

// ---------------------------------------------------------------------
// BẢNG NGANG DẠNG PHIẾU GIẤY (xem js/cham-cong-bang.js)
// ---------------------------------------------------------------------

/**
 * Vẽ bảng chấm công ngang: mỗi tài xế một hàng, 31 cột ngày, cột TC.
 * Dữ liệu đọc lại từ database mỗi lần vẽ, không dùng bộ nhớ trong
 * trangThai.dong: bảng này là bảng để ĐỌC và XUẤT, nên phải khớp
 * với database tuyệt đối tại thời điểm xuất file.
 */
async function veBang(vung) {
  const tai = el('p', { class: 'chu-nho mb-0' }, 'Đang tải bảng chấm công...');
  vung.appendChild(tai);

  const bang = await bangChamCongCuaThang(trangThai.thang);
  tai.remove();

  if (!bang.ok) {
    baoLoi(bang.loi);
    vung.appendChild(el('p', { class: 'bang__trong' }, 'Không tải được bảng chấm công.'));
    return;
  }

  bang.thang = trangThai.thang;

  const the = el('div', { class: 'the' });
  const dau = el('div', { class: 'the__dau' });
  const tieuDe = el('div', { class: 'hang-nut' });
  tieuDe.appendChild(el('h2', {}, 'Bảng chấm công theo tháng'));

  // Nút xuất Excel đặt ngay cạnh tiêu đề: người dùng tìm thấy ngay
  // khi đang xem bảng, khỏi phải trướt lên tìm nút ở đầu trang.
  const nutXuat = el('button', {
    type: 'button',
    class: 'nut nut--vien',
    id: 'nut-xuat-excel-cham-cong',
  }, 'Xuất Excel');
  nutXuat.addEventListener('click', async () => {
    nutXuat.disabled = true;
    nutXuat.textContent = 'Đang xuất...';
    try {
      await xuatExcelChamCong(trangThai.thang);
    } finally {
      nutXuat.disabled = false;
      nutXuat.textContent = 'Xuất Excel';
    }
  });
  tieuDe.appendChild(nutXuat);
  dau.appendChild(tieuDe);
  the.appendChild(dau);
  the.appendChild(el('p', {
    class: 'chu-nho mb-0',
  }, 'Cột TC là tổng số ngày có mặt. Ký hiệu trong ô ngày: 1 đi làm \u00b7 P nghỉ phép \u00b7 KP không phép \u00b7 T trẻ \u00b7 VS về sớm \u00b7 K không chấm.'));

  the.appendChild(veBangNgang(bang));
  vung.appendChild(the);
}

// ---------------------------------------------------------------------
// Lưới CẢ NĂM: 12 tháng của một người trong một màn hình
// ---------------------------------------------------------------------
function veNam() {
  const tx = trangThai.taiXe.find((x) => x.id === trangThai.taiXeDangChon);
  if (!tx) return el('div');
  const nam = trangThai.thang.slice(0, 4);

  const the = el('div', { class: 'the the--trong' });
  const dau = el('div', { class: 'the__dau' });
  dau.appendChild(el('h2', {}, (tx.ho_ten || '') + ' — năm ' + nam));
  the.appendChild(dau);

  const bang = el('table', { class: 'bang bang--card', id: 'bang-cham-cong' });
  const thead = el('thead');
  const trDau = el('tr');
  trDau.appendChild(el('th', {}, 'Tháng'));
  trDau.appendChild(el('th', { class: 'phai' }, 'Ngày'));
  trDau.appendChild(el('th', { class: 'phai' }, 'Công'));
  trDau.appendChild(el('th', { class: 'phai' }, 'Nghỉ phép'));
  trDau.appendChild(el('th', { class: 'phai' }, 'Không phép'));
  trDau.appendChild(el('th', { class: 'phai' }, 'Trễ'));
  trDau.appendChild(el('th', { class: 'phai' }, 'Về sớm'));
  trDau.appendChild(el('th', { class: 'phai' }, 'Đã tích'));
  thead.appendChild(trDau);
  bang.appendChild(thead);

  const tbody = el('tbody');
  let tongNgay = 0;
  let tongDaTich = 0;

  for (let m = 1; m <= 12; m++) {
    const th = nam + '-' + String(m).padStart(2, '0');
    const dong = trangThai.dongNam.find((d) => d.thang === th);
    const dem = demChamCong(dong ? dong.days : []);
    const soNgay = soNgayTrongThang(th);

    const tr = el('tr');
    tr.appendChild(el('td', {}, 'Tháng ' + m));
    tr.appendChild(el('td', { class: 'bang__so' }, soVN(soNgay)));
    tr.appendChild(el('td', { class: 'bang__so' }, soVN(dem.theoTrangThai.cong + dem.theoTrangThai.tre + dem.theoTrangThai.som)));
    tr.appendChild(el('td', { class: 'bang__so' }, soVN(dem.theoTrangThai.nghi)));
    tr.appendChild(el('td', { class: 'bang__so' }, soVN(dem.theoTrangThai.k_phep)));
    tr.appendChild(el('td', { class: 'bang__so' }, soVN(dem.theoTrangThai.tre)));
    tr.appendChild(el('td', { class: 'bang__so' }, soVN(dem.theoTrangThai.som)));
    tr.appendChild(el('td', { class: 'bang__so' }, soVN(dem.soNgayDaCham)));
    tbody.appendChild(tr);

    tongNgay += soNgay;
    tongDaTich += dem.soNgayDaCham;
  }

  // Dòng Tổng cuối năm: cùng kiểu với mọi bảng tổng khác trong app.
  const tfoot = el('tfoot');
  const trTong = el('tr');
  trTong.appendChild(el('td', {}, 'Cả năm'));
  trTong.appendChild(el('td', { class: 'bang__so' }, soVN(tongNgay)));
  const caNam = demChamCong(trangThai.dongNam.flatMap((d) => (Array.isArray(d.days) ? d.days : [])));
  trTong.appendChild(el('td', { class: 'bang__so' }, soVN(caNam.theoTrangThai.cong + caNam.theoTrangThai.tre + caNam.theoTrangThai.som)));
  trTong.appendChild(el('td', { class: 'bang__so' }, soVN(caNam.theoTrangThai.nghi)));
  trTong.appendChild(el('td', { class: 'bang__so' }, soVN(caNam.theoTrangThai.k_phep)));
  trTong.appendChild(el('td', { class: 'bang__so' }, soVN(caNam.theoTrangThai.tre)));
  trTong.appendChild(el('td', { class: 'bang__so' }, soVN(caNam.theoTrangThai.som)));
  trTong.appendChild(el('td', { class: 'bang__so' }, soVN(tongDaTich)));
  tfoot.appendChild(trTong);
  bang.appendChild(tfoot);

  const khung = el('div', { class: 'khung-bang' });
  khung.appendChild(bang);
  the.appendChild(khung);
  return the;
}

// =====================================================================
// SỐ LIỆU và tóm tắt
// =====================================================================
function capNhatSoLieu() {
  const vung = document.getElementById('cham-cong-so-lieu');
  if (!vung) return;

  const tx = trangThai.taiXe.find((x) => x.id === trangThai.taiXeDangChon);
  if (!tx) return;

  const dem = demChamCong(mangNgayCua(tx.id));
  const soNgay = soNgayTrongThang(trangThai.thang);

  xoaCon(vung);
  vung.appendChild(el('p', { class: 'mb-0' },
    'Đã tích ' + soVN(dem.soNgayDaCham) + '/' + soVN(soNgay) + ' ngày · ' +
    'đi làm ' + soVN(dem.theoTrangThai.cong + dem.theoTrangThai.tre + dem.theoTrangThai.som) +
    ' ngày (gồm ' + soVN(dem.theoTrangThai.tre) + ' trễ, ' + soVN(dem.theoTrangThai.som) + ' về sớm)'
  ));
  vung.appendChild(el('p', { class: 'chu-nho mb-0' },
    'Nghỉ phép ' + soVN(dem.theoTrangThai.nghi) +
    ' · không phép ' + soVN(dem.theoTrangThai.k_phep) +
    ' · không chấm ' + soVN(dem.theoTrangThai.khong)
  ));
}

function capNhatTomTat() {
  const tomTat = document.getElementById('cham-cong-tom-tat');
  if (!tomTat) return;

  const soNgay = soNgayTrongThang(trangThai.thang);
  const daCham = trangThai.dong.filter((d) => Array.isArray(d.days) && d.days.length > 0).length;
  const thieu = trangThai.taiXe.length - daCham;

  tomTat.textContent =
    thangVN(trangThai.thang) + ' · ' + soVN(soNgay) + ' ngày · đã chấm ' +
    daCham + '/' + trangThai.taiXe.length + ' tài xế' +
    (thieu > 0 ? ' — còn ' + soVN(thieu) + ' người chưa chấm' : ' — đã chấm đủ');
}

/** '14:05 18/12' từ dấu thời gian ISO. */
function lucNgan(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getHours()) + ':' + p(d.getMinutes()) + ' ' + p(d.getDate()) + '/' + p(d.getMonth() + 1);
}

// =====================================================================
// SỰ KIỆN
// =====================================================================
function ganSuKien() {
  const oThang = document.getElementById('cham-cong-thang');
  if (oThang) {
    oThang.value = trangThai.thang;
    oThang.addEventListener('change', async () => {
      const v = String(oThang.value || '').trim();
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) {
        oThang.value = trangThai.thang;
        return;
      }
      if (trangThai.bienDoi && !(await hoiBoDi())) {
        oThang.value = trangThai.thang;
        return;
      }
      trangThai.thang = v;
      trangThai.bienDoi = false;
      await taiDuLieu();
    });
  }

  const nutTruoc = document.getElementById('nut-thang-truoc');
  if (nutTruoc) {
    nutTruoc.addEventListener('click', async () => {
      if (trangThai.bienDoi && !(await hoiBoDi())) return;
      await chuyenThang(-1);
    });
  }
  const nutSau = document.getElementById('nut-thang-sau');
  if (nutSau) {
    nutSau.addEventListener('click', async () => {
      if (trangThai.bienDoi && !(await hoiBoDi())) return;
      await chuyenThang(1);
    });
  }

  const nutThang = document.getElementById('nut-che-do-thang');
  if (nutThang) nutThang.addEventListener('click', () => doiCheDo('thang'));
  const nutNam = document.getElementById('nut-che-do-nam');
  if (nutNam) nutNam.addEventListener('click', () => doiCheDo('nam'));
  const nutBang = document.getElementById('nut-che-do-bang');
  if (nutBang) nutBang.addEventListener('click', () => doiCheDo('bang'));
}

async function chuyenThang(buoc) {
  trangThai.thang = doiThang(trangThai.thang, buoc);
  const oThang = document.getElementById('cham-cong-thang');
  if (oThang) oThang.value = trangThai.thang;
  trangThai.bienDoi = false;
  await taiDuLieu();
}

/** Đổi giữa lưới một tháng và bảng cả năm. */
async function doiCheDo(cheDo) {
  if (cheDo === trangThai.cheDo) return;
  if (trangThai.bienDoi && !(await hoiBoDi())) return;

  trangThai.cheDo = cheDo;
  const nutThang = document.getElementById('nut-che-do-thang');
  const nutNam = document.getElementById('nut-che-do-nam');
  if (nutThang) nutThang.classList.toggle('dang-o', cheDo === 'thang');
  if (nutNam) nutNam.classList.toggle('dang-o', cheDo === 'nam');
  const nutBang = document.getElementById('nut-che-do-bang');
  if (nutBang) nutBang.classList.toggle('dang-o', cheDo === 'bang');

  if (cheDo === 'nam') {
    // Bảng cả năm cần dữ liệu cả năm: tải thêm một lần, một câu truy vấn.
    const nam = trangThai.thang.slice(0, 4);
    const kq = await docChamCongCaNam(nam);
    if (!kq.ok) {
      baoLoi(kq.loi);
      return;
    }
    trangThai.dongNam = kq.data;
  }

  trangThai.bienDoi = false;
  veBangChonTaiXe();
  veNoiDung();
  capNhatTomTat();
}
