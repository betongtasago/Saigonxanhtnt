// =====================================================================
// js/cham-cong.js
// Tab CHẤM CÔNG THEO THÁNG của tài xế (quan-tri.html, tab data-tab="cham-cong").
//
// CÁCH DÙNG
//   Mỗi tháng mỗi tài xế MỘT dòng. Người chấm nhìn bảng, điền số vào từng
//   ô, bấm "Lưu" ở cuối bảng (hoặc Lưu trên từng dòng — cả hai được).
//   Dữ liệu nằm ở bảng cham_cong_tai_xe (sql/23-cham-cong-theo-thang.sql).
//
//   Bảng hiện TẤT CẢ tài xế đang dùng, kể cả người chưa chấm tháng này:
//   chỉ nhìn bảng là biết ai thiếu, khỏi phải so với danh sách.
//
//   Tổng số ngày (Công + Nghỉ + Không phép) được kiểm tra ngay khi gõ:
//   vượt quá số ngày có thật trong tháng thì viền đỏ và không cho Lưu.
//   Đây là lỗi hay gặp nhất khi chấm công tay, bắt sớm thì khỏi sửa sau.
// =====================================================================

import { layPhien, coQuyen } from './auth.js';
import {
  docChamCongTheoThang,
  docDanhMuc,
  luuChamCong,
  doiThang,
  thangNay,
  thangVN,
} from './db.js';
import {
  el,
  xoaCon,
  baoLoi,
  baoThanhCong,
  dongTrong,
  nutIcon,
  themLichSu,
  soVN,
} from './ui.js';

// ---------------------------------------------------------------------
// Các ô số và thứ tự cột. Thêm cột = thêm một dòng vào đây, phần còn lại
// (tiêu đề, ô nhập, tổng) tự chạy theo.
// ---------------------------------------------------------------------
const COT_SO = [
  { ten: 'so_cong', nhan: 'Công' },
  { ten: 'so_nghi', nhan: 'Nghỉ phép' },
  { ten: 'so_khong_phep', nhan: 'Không phép' },
  { ten: 'so_tre', nhan: 'Trễ' },
  { ten: 'so_som', nhan: 'Về sớm' },
  { ten: 'so_khong', nhan: 'Không chấm' },
];

/** Số ngày có thật trong một tháng — dùng để canh tổng không vượt quá. */
export function soNgayTrongThang(thang) {
  const [nam, t] = String(thang || '').split('-').map(Number);
  if (!nam || !t) return 31;
  // Ngày 0 của tháng sau = ngày cuối tháng này. Cách này xử lý đúng cả
  // năm nhuận và tháng 30/31 ngày, không cần bảng tra.
  return new Date(nam, t, 0).getDate();
}

/** '2026-12-15' -> 15. Dùng để hiện "đã sửa lúc ...". */
function lucNgan(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getHours()) + ':' + p(d.getMinutes()) + ' ' + p(d.getDate()) + '/' + p(d.getMonth() + 1);
}

// =====================================================================
// Trạng thái
// =====================================================================
const trangThai = {
  dangMo: false, // tab đã được gắn sự kiện chưa (gắn một lần)
  thang: thangNay(),
  taiXe: [], // danh mục tài xế đang dùng
  dong: [], // dữ liệu chấm công của tháng đang xem
  dangTai: false,
};

function idCuaDong(taiXeId) {
  return 'cc-' + String(taiXeId).replace(/[^a-zA-Z0-9]/g, '');
}

// =====================================================================
// TẢI DỮ LIỆU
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

  const bang = document.getElementById('bang-cham-cong');
  const tomTat = document.getElementById('cham-cong-tom-tat');
  if (tomTat) tomTat.textContent = 'Đang tải...';
  dongTrong(bang, COT_SO.length + 3, 'Đang tải...');

  try {
    // Tài xế: chỉ lấy đang dùng. Người đã ngừng dùng thì không chấm công
    // mới nữa, và lịch cũ vẫn còn trong database nếu cần tra lại.
    const kqTx = await docDanhMuc('tai_di_xe');
    trangThai.taiXe = kqTx.ok ? kqTx.data : [];

    const kqCc = await docChamCongTheoThang(trangThai.thang);
    if (!kqCc.ok) {
      baoLoi(kqCc.loi);
      dongTrong(bang, COT_SO.length + 3, 'Không tải được dữ liệu chấm công.');
      if (tomTat) tomTat.textContent = '';
      return;
    }
    trangThai.dong = kqCc.data;

    veBang();
  } finally {
    trangThai.dangTai = false;
  }
}

// =====================================================================
// VẼ BẢNG
// =====================================================================
function veBang() {
  const bang = document.getElementById('bang-cham-cong');
  const tomTat = document.getElementById('cham-cong-tom-tat');
  const thead = bang.querySelector('thead');
  const tbody = bang.querySelector('tbody');
  const tfoot = bang.querySelector('tfoot');
  if (!thead || !tbody) return;

  const soNgay = soNgayTrongThang(trangThai.thang);
  const taiXe = trangThai.taiXe;

  // ---- Đầu bảng ----
  xoaCon(thead);
  const trDau = el('tr');
  trDau.appendChild(el('th', {}, 'Mã'));
  trDau.appendChild(el('th', {}, 'Tài xế'));
  for (const c of COT_SO) trDau.appendChild(el('th', { class: 'phai' }, c.nhan));
  trDau.appendChild(el('th', { class: 'phai' }, 'Ghi chú'));
  trDau.appendChild(el('th', {}, ''));
  thead.appendChild(trDau);

  // ---- Thân bảng ----
  xoaCon(tbody);
  if (taiXe.length === 0) {
    dongTrong(bang, COT_SO.length + 3, 'Chưa có tài xế nào trong danh mục.');
    if (tomTat) tomTat.textContent = '';
    xoaCon(tfoot);
    return;
  }

  // Tra dòng chấm công theo tài xế, một lần, cho khỏi lặp vòng trong.
  const theoTaiXe = new Map();
  for (const d of trangThai.dong) theoTaiXe.set(d.tai_xe_id, d);

  let daCham = 0;
  for (const tx of taiXe) {
    const cu = theoTaiXe.get(tx.id) || null;
    if (cu) daCham += 1;
    tbody.appendChild(veDong(tx, cu));
  }

  veTong(tfoot, soNgay);

  if (tomTat) {
    const thieu = taiXe.length - daCham;
    tomTat.textContent =
      thangVN(trangThai.thang) + ' · ' + soVN(soNgay) + ' ngày · đã chấm ' +
      daCham + '/' + taiXe.length + ' tài xế' +
      (thieu > 0 ? ' — còn ' + soVN(thieu) + ' người chưa chấm' : ' — đã chấm đủ');
  }
}

/** Một dòng: tài xế + 6 ô số + ghi chú + nút Lưu. */
function veDong(tx, cu) {
  const tr = el('tr');
  const idDong = idCuaDong(tx.id);
  tr.dataset.idDong = idDong;
  // Chưa có dòng chấm công nào tháng này: tô nền nhạt cho cột Mã, để
  // lướt bảng là biết ai còn thiếu (xem mục 19 trong css/style.css).
  tr.dataset.chuaCham = cu ? '0' : '1';

  tr.appendChild(el('td', {}, tx.ma || ''));

  const ten = el('td', {}, tx.ho_ten || '');
  if (cu && cu.sua_luc) ten.title = 'Sửa lúc ' + lucNgan(cu.sua_luc);
  tr.appendChild(ten);

  const soLieu = {};
  for (const c of COT_SO) {
    const o = el('input', {
      class: 'o-nhap o-nhap--so o-nhap--cham-cong',
      type: 'text',
      inputmode: 'numeric',
      id: idDong + '-' + c.ten,
      autocomplete: 'off',
      'aria-label': (tx.ho_ten || '') + ' — ' + c.nhan,
    });
    const giaTri = cu ? Number(cu[c.ten] || 0) : 0;
    soLieu[c.ten] = giaTri;
    if (giaTri) o.value = String(giaTri);
    if (cu) o.dataset.daLuu = '1';
    o.addEventListener('input', () => kiemTraTong(o.idDong));
    const td = el('td', { class: 'phai' });
    td.appendChild(o);
    tr.appendChild(td);
  }

  // Ghi chú: một ô cho cả dòng, rộng hơn các ô số.
  const oGhiChu = el('input', {
    class: 'o-nhap',
    type: 'text',
    id: idDong + '-ghi-chu',
    autocomplete: 'off',
    placeholder: cu && cu.ghi_chu ? '' : 'Không',
  });
  oGhiChu.value = cu && cu.ghi_chu ? cu.ghi_chu : '';
  tr.appendChild(el('td', {}, oGhiChu));

  // Nút Lưu: chỉ quản trị viên và điều độ ghi được (RLS trong sql/23).
  // Người khác thấy bảng để tra nhưng không có nút, khỏi bấm rồi bị báo lỗi.
  const tdNut = el('td');
  if (coQuyen('quanLyDanhMuc')) {
    const nutLuu = nutIcon('ico-luu', 'Lưu', { loai: 'nut--chinh', them: 'nut--nho' });
    nutLuu.addEventListener('click', () => luuMotDong(tx, nutLuu));
    tdNut.appendChild(nutLuu);
  }
  tr.appendChild(tdNut);

  tr.dataset.taiXeId = tx.id;
  kiemTraTong(idDong);
  return tr;
}

/** Dòng Tổng cuối bảng: cộng từng cột của tháng đang xem. */
function veTong(tfoot, soNgay) {
  if (!tfoot) return;
  xoaCon(tfoot);

  const tr = el('tr');
  tr.appendChild(el('td', {}, 'Tổng tháng'));

  const oSo = new Map();
  for (const c of COT_SO) {
    let tong = 0;
    for (const d of trangThai.dong) tong += Number(d[c.ten] || 0);
    oSo.set(c.ten, tong);
    tr.appendChild(el('td', { class: 'bang__so' }, soVN(tong)));
  }

  const oGhi = el('td', { class: 'bang__so' });
  const oTrong = el('td');
  tr.appendChild(oGhi);
  tr.appendChild(oTrong);
  tfoot.appendChild(tr);

  tr.dataset.soNgay = String(soNgay);
  for (const c of COT_SO) tr.dataset[c.ten] = String(oSo.get(c.ten) || 0);
}

// ---------------------------------------------------------------------
// Canh tổng: Công + Nghỉ + Không phép không được vượt số ngày trong tháng,
// và cũng không được vượt khi tính cả các cột còn lại. Đây là lỗi hay gặp
// nhất khi chấm tay: đếm một ngày thành hai.
// ---------------------------------------------------------------------
function giaTriO(o) {
  if (!o) return 0;
  const s = String(o.value || '').trim();
  if (s === '') return 0;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function kiemTraTong(idDong) {
  const tr = document.querySelector('#bang-cham-cong tbody tr[data-id-dong="' + idDong + '"]');
  if (!tr) return true;

  let tongNgay = 0;
  for (const c of COT_SO) {
    const o = document.getElementById(idDong + '-' + c.ten);
    const v = giaTriO(o);
    // Trễ và Về sớm là TÍNH CHẤT của ngày đi làm, không phải ngày riêng:
    // một người có thể vừa đi trễ vừa về sớm trong cùng ngày. Nên không
    // cộng hai cột này vào tổng ngày.
    if (c.ten !== 'so_tre' && c.ten !== 'so_som') tongNgay += v;
  }

  const soNgay = soNgayTrongThang(trangThai.thang);
  const qua = tongNgay > soNgay;

  for (const c of COT_SO) {
    const o = document.getElementById(idDong + '-' + c.ten);
    if (!o) continue;
    o.classList.toggle('o-nhap--sai', qua);
  }

  tr.dataset.tongNgay = String(tongNgay);
  tr.dataset.qua = qua ? '1' : '0';
  return !qua;
}

// =====================================================================
// LƯU
// =====================================================================
async function laySoLieuTuDong(tr) {
  const idDong = tr.dataset.idDong;
  const soLieu = {};
  for (const c of COT_SO) {
    soLieu[c.ten] = giaTriO(document.getElementById(idDong + '-' + c.ten));
  }
  const oGhiChu = document.getElementById(idDong + '-ghi-chu');
  return { soLieu, ghiChu: oGhiChu ? oGhiChu.value : '' };
}

async function luuMotDong(tx, nut) {
  const tr = nut.closest('tr');
  if (!tr) return;

  // Canh tổng trước: sai thì không gọi máy chủ, khỏi mất thời gian chờ.
  if (!kiemTraTong(tr.dataset.idDong)) {
    baoLoi(
      'Tổng ngày của ' + (tx.ho_ten || '') + ' vượt quá ' +
      soNgayTrongThang(trangThai.thang) + ' ngày có trong tháng ' +
      thangVN(trangThai.thang) + '. Kiểm tra lại các ô.'
    );
    return;
  }

  const { soLieu, ghiChu } = await laySoLieuTuDong(tr);
  const phien = layPhien();
  const kq = await luuChamCong({
    taiXeId: tx.id,
    thang: trangThai.thang,
    soLieu,
    ghiChu,
    soBoi: phien ? phien.profile?.id : null,
  });

  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }

  baoThanhCong('Đã lưu ' + (tx.ho_ten || '') + ' — ' + thangVN(trangThai.thang) + '.');
  themLichSu('Chấm công ' + (tx.ho_ten || '') + ' ' + thangVN(trangThai.thang) + '.', 'cham-cong');

  // Cập nhật ngay vào bộ nhớ, khỏi tải lại cả bảng: người chấm đang ở
  // giữa bảng, tải lại sẽ làm mất vị trí cuộn và con trỏ.
  let cu = trangThai.dong.find((d) => d.tai_xe_id === tx.id);
  if (cu) {
    Object.assign(cu, soLieu, { ghi_chu: ghiChu || null, sua_luc: new Date().toISOString() });
  } else {
    cu = { id: kq.data?.id || null, tai_xe_id: tx.id, thang: trangThai.thang, ...soLieu, ghi_chu: ghiChu || null };
    trangThai.dong.push(cu);
  }

  // Vẽ lại chỉ dòng Tổng: số của các dòng khác không đổi, và vẽ lại cả
  // bảng sẽ làm mất vị trí cuộn giữa chừng.
  veTong(document.getElementById('bang-cham-cong'), soNgayTrongThang(trangThai.thang));
  const oTen = tr.querySelector('td:nth-child(2)');
  if (oTen && cu.sua_luc) oTen.title = 'Sửa lúc ' + lucNgan(cu.sua_luc);
}

// =====================================================================
// SỰ KIỆN
// =====================================================================
function ganSuKien() {
  const oThang = document.getElementById('cham-cong-thang');
  if (oThang) {
    oThang.addEventListener('change', () => {
      const v = String(oThang.value || '').trim();
      if (!/^\d{4}-\d{2}$/.test(v)) { oThang.value = trangThai.thang; return; }
      trangThai.thang = v;
      taiDuLieu();
    });
  }

  const nutTruoc = document.getElementById('nut-thang-truoc');
  if (nutTruoc) {
    nutTruoc.addEventListener('click', () => chuyenThang(-1));
  }
  const nutSau = document.getElementById('nut-thang-sau');
  if (nutSau) nutSau.addEventListener('click', () => chuyenThang(1));
}

async function chuyenThang(buoc) {
  const moi = doiThang(trangThai.thang, buoc);
  trangThai.thang = moi;
  const oThang = document.getElementById('cham-cong-thang');
  if (oThang) oThang.value = moi;
  await taiDuLieu();
}
