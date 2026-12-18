// js/cham-cong-bang.js
// BẢNG CHẤM CÔNG DẠNG PHIẾU GIẤY: mỗi tài xế MỘT HÀNG, mỗi ngày trong
// tháng MỘT CỘT (01..31), ô chứa trạng thái viết tắt giống phiếu thật:
//
//   1  = đi làm (có mặt)
//   P  = nghỉ phép          (leave, "phép")
//   KP = nghỉ không phép
//   T  = đi trễ
//   VS = về sớm
//   K  = không chấm
//   (ô trống) = chưa tích
//
// CỘT TC (Tổng Công) là số ngày có mặt, đếm thẳng từ các trạng thái.
// Dòng cuối cộng từng cột để kiểm tra: cột nào cũng phải khớp tổng dọc.
//
// Vì sao giữ nguyên dạng này mà đổi từ lưới: lưới thì bấm nhanh, còn
// bảng ngang mới là mẫu công ty dùng để lưu hồ sơ và đối chiếu. Hai
// dạng cùng đọc MỘT nguồn dữ liệu (cột days), nên không bao giờ lệch.
//
// XUẤT EXCEL dùng js/xlsx.js — cùng bộ đóng gói với báo cáo sản xuất,
// không cài thư viện, chạy offline được.
// =====================================================================

import { TEN_CONG_TY } from './config.js';
import {
  docDanhMuc,
  docChamCongTheoThang,
  soNgayTrongThang,
  demChamCong,
  TRANG_THAI_NGAY,
} from './db.js';
import { baoLoi, baoThanhCong, el } from './ui.js';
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

/** Thứ tự cột trạng thái để đếm khi dựng bảng. */
const THU_TU_DEM = TRANG_THAI_NGAY;

/**
 * Bảng của một tháng: mảng các dòng, mỗi dòng là { taiXe, days, soTC,
 * ghiChu } đã sắp theo tên. người gọi chỉ việc vẽ hoặc xuất.
 */
export async function bangChamCongCuaThang(thang) {
  const [kqTx, kqCc] = await Promise.all([
    docDanhMuc('tai_di_xe'),
    docChamCongTheoThang(thang),
  ]);
  if (!kqTx.ok) return { ok: false, loi: kqTx.loi, dong: [] };
  if (!kqCc.ok) return { ok: false, loi: kqCc.loi, dong: [] };

  const theoId = new Map();
  for (const d of kqCc.data) theoId.set(d.tai_xe_id, d);

  const dong = kqTx.data.map((tx) => {
    const cu = theoId.get(tx.id);
    const days = cu && Array.isArray(cu.days) ? cu.days : [];
    return {
      taiXe: tx,
      days,
      ghiChu: cu && cu.ghi_chu ? cu.ghi_chu : '',
      soTC: demTC(days),
      daCoDong: Boolean(cu),
    };
  });

  // Sắp theo tên như phiếu giấy: người đọc tìm một tên dễ hơn nhiều.
  dong.sort((a, b) => String(a.taiXe.ho_ten || '').localeCompare(String(b.taiXe.ho_ten || ''), 'vi'));

  return { ok: true, loi: null, dong, soNgay: soNgayTrongThang(thang) };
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

// =====================================================================
// VẼ BẢNG TRÊN MÀN HÌNH
// =====================================================================

/**
 * Dựng <table> bảng chấm công ngang.
 * @param {object} bang ket qua cua bangChamCongCuaThang
 * @returns {HTMLElement} phần tử .khung-bang chứa bảng, có cuộn ngang
 */
export function veBangNgang(bang) {
  const soNgay = bang.soNgay;
  const [nam, t] = String(bang.thang || '').split('-');

  const khung = el('div', { class: 'khung-bang' });
  const tbl = el('table', { class: 'bang bang--cham-cong' });

  // ---- Hàng 1: TÊN CÔNG TY (gộp sang phải, như phiếu: logo + tiêu đề) ----
  const tr1 = el('tr');
  tr1.appendChild(el('td', {
    class: 'cc-td cc-td--tieu-de', colspan: '3',
  }, TEN_CONG_TY));
  tr1.appendChild(el('td', {
    class: 'cc-td cc-td--tieu-de cc-td--giua', colspan: String(soNgay),
  }, 'BẢNG CHẤM CÔNG TÀI XẾ NHÀ MÁY TASAGO TNT'));
  tr1.appendChild(el('td', { class: 'cc-td cc-td--tieu-de', colspan: '2' }, 'Mã Hiệu'));
  tbl.appendChild(tr1);

  // ---- Hàng 2: THÁNG ... NĂM ... ----
  const tr2 = el('tr');
  tr2.appendChild(el('td', { class: 'cc-td cc-td--tieu-de', colspan: '3' }, ''));
  tr2.appendChild(el('td', {
    class: 'cc-td cc-td--tieu-de cc-td--giua', colspan: String(soNgay),
  }, 'THÁNG  ' + String(t).padStart(2, '0') + '   NĂM      ' + nam));
  tr2.appendChild(el('td', { class: 'cc-td cc-td--tieu-de', colspan: '2' }, 'Ngày Hiệu Lực'));
  tbl.appendChild(tr2);

  // ---- Hàng 3: tiêu đề cột ----
  const tr3 = el('tr');
  tr3.appendChild(el('th', { class: 'cc-td cc-th', rowspan: '2' }, 'Stt'));
  tr3.appendChild(el('th', { class: 'cc-td cc-th cc-th--ten', rowspan: '2' }, 'HỌ TÊN'));
  tr3.appendChild(el('th', { class: 'cc-td cc-th cc-th--ten', rowspan: '2' }, 'Chức vụ'));
  for (let ngay = 1; ngay <= soNgay; ngay++) {
    tr3.appendChild(el('th', { class: 'cc-td cc-th cc-th--ngay' }, String(ngay).padStart(2, '0')));
  }
  tr3.appendChild(el('th', { class: 'cc-td cc-th', rowspan: '2' }, 'TC'));
  tr3.appendChild(el('th', { class: 'cc-td cc-th', rowspan: '2' }, 'Ghi chú'));
  tbl.appendChild(tr3);

  // ---- Hàng 4: thứ trong tuần dưới mỗi ngày (T2, T3, ... CN) ----
  const tr4 = el('tr');
  const [namN, tT] = String(bang.thang || '').split('-').map(Number);
  for (let ngay = 1; ngay <= soNgay; ngay++) {
    const thu = new Date(namN, tT - 1, ngay).getDay(); // 0 = Chủ nhật
    const chu = thu === 0 ? 'CN' : 'T' + thu;
    tr4.appendChild(el('th', {
      class: 'cc-td cc-th cc-th--thu' + (thu === 0 ? ' cc-th--cn' : ''),
    }, chu));
  }
  tbl.appendChild(tr4);

  // ---- Các dòng tài xế ----
  bang.dong.forEach((d, i) => {
    const tr = el('tr');
    tr.appendChild(el('td', { class: 'cc-td' }, String(i + 1)));
    tr.appendChild(el('td', { class: 'cc-td cc-td--ten' }, d.taiXe.ho_ten || ''));
    tr.appendChild(el('td', { class: 'cc-td' }, 'NV Tài xế'));

    for (let ngay = 1; ngay <= soNgay; ngay++) {
      const t = d.days[ngay - 1];
      const td = el('td', {
        class: 'cc-td cc-td--ngay' + (t ? ' cc-ngay--' + t : ''),
        title: 'Ngày ' + ngay + ': ' + nhanCua(t),
      }, kyHieuCua(t));
      tr.appendChild(td);
    }

    tr.appendChild(el('td', { class: 'cc-td cc-td--so' }, String(d.soTC)));
    tr.appendChild(el('td', { class: 'cc-td cc-td--ghi' }, d.ghiChu));
    tbl.appendChild(tr);
  });

  // ---- Dòng tổng cuối: cộng từng cột ----
  const trTong = el('tr', { class: 'cc-dong-tong' });
  trTong.appendChild(el('td', { class: 'cc-td', colspan: '3' }, ''));

  const oTung = {};
  for (const t of THU_TU_DEM) oTung[t] = 0;
  let tongTC = 0;
  for (const d of bang.dong) {
    for (const t of d.days) if (t in oTung) oTung[t] += 1;
    tongTC += d.soTC;
  }

  for (let ngay = 1; ngay <= soNgay; ngay++) {
    // Cột ngày: đếm số người có mặt đúng ngày này — đây chính là con số
    // đối chiếu với mẫu phiếu (dòng cuối của mẫu là 23, 23, 23, ...).
    const so = bang.dong.filter((d) => TINH_VAO_TONG_CONG.has(d.days[ngay - 1])).length;
    trTong.appendChild(el('td', { class: 'cc-td cc-td--so' }, so === 0 ? '0' : String(so)));
  }
  trTong.appendChild(el('td', { class: 'cc-td cc-td--so' }, String(tongTC)));
  trTong.appendChild(el('td', { class: 'cc-td' }, ''));
  tbl.appendChild(trTong);

  khung.appendChild(tbl);
  return khung;
}

/** Chữ mô tả trạng thái, dùng cho tiêu đề ô khi rê chuột. */
export function nhanCua(t) {
  if (!t) return 'chưa tích';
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
// XUẤT EXCEL
// =====================================================================

/**
 * Xuất file .xlsx đúng mẫu phiếu: tên công ty, tiêu đề, THÁNG/NĂM,
 * tiêu đề cột hai hàng (ngày + thứ), các dòng tài xế, dòng tổng cuối.
 *
 * O ngày để CHỮ (không phải số) vì trong phiếu có ô ghi "P", "T", "VS":
 * số hóa một phần sẽ làm mất ký hiệu và Excel sẽ tự canh lại cột.
 */
export async function xuatExcelChamCong(thang) {
  const bang = await bangChamCongCuaThang(thang);
  if (!bang.ok) {
    baoLoi(bang.loi);
    return false;
  }
  bang.thang = thang;

  const soNgay = bang.soNgay;
  const [nam, t] = String(thang).split('-');
  const rows = [];

  const SO_COT = 3 + soNgay + 2; // ten + chức vụ + các ngày + TC + ghi chú

  // ---- Hàng 1: TÊN CÔNG TY | tiêu đề phiếu | Mã Hiệu ----
  rows.push(r([
    { colspan: 3, value: TEN_CONG_TY, kien: 2, can: 'giua' },
    { colspan: soNgay, value: '', kien: 2, can: 'giua' },
    { colspan: 2, value: 'Mã Hiệu', kien: 2 },
  ]));

  // ---- Hàng 2: tên phiếu + ô Ngày Hiệu Lực ----
  rows.push(r([
    { colspan: 3, value: '', kien: 2 },
    {
      colspan: soNgay,
      value: 'BẢNG CHẤM CÔNG TÀI XẾ NHÀ MÁY TASAGO TNT',
      kien: 2,
      can: 'giua',
    },
    { colspan: 2, value: 'Ngày Hiệu Lực', kien: 2 },
  ]));

  // ---- Hàng 2b: THÁNG ... NĂM ... ----
  rows.push(r([
    { colspan: 3, value: '', kien: 2 },
    {
      colspan: soNgay,
      value: 'THÁNG  ' + String(t).padStart(2, '0') + '   NĂM      ' + nam,
      kien: 2,
      can: 'giua',
    },
    { colspan: 2, value: '', kien: 2 },
  ]));

  // ---- Hàng 3: Stt | HỌ TÊN | Chức vụ | 01..31 | TC | Ghi chú ----
  rows.push(r([
    { colspan: 1, value: 'Stt', kien: 3 },
    { colspan: 1, value: 'HỌ TÊN', kien: 3 },
    { colspan: 1, value: 'Chức vụ', kien: 3 },
    ...Array.from({ length: soNgay }, (_, i) => ({
      colspan: 1, value: String(i + 1).padStart(2, '0'), kien: 11,
    })),
    { colspan: 1, value: 'TC', kien: 3 },
    { colspan: 1, value: 'Ghi chú', kien: 3 },
  ]));

  // ---- Hàng 4: thứ trong tuần ----
  const [namN, tT] = String(thang).split('-').map(Number);
  rows.push(r([
    { colspan: 3, value: '', kien: 3 },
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
      { colspan: 1, value: 'NV Tài xế', kien: 7 },
    ];
    for (let ngay = 1; ngay <= soNgay; ngay++) {
      cells.push({ colspan: 1, value: kyHieuCua(d.days[ngay - 1]), kien: 10 });
    }
    cells.push({ colspan: 1, value: String(d.soTC), kien: 7, can: 'giua' });
    cells.push({ colspan: 1, value: d.ghiChu || '', kien: 7 });
    rows.push(r(cells));
  });

  // ---- Dòng tổng cuối: mỗi cột ngày là số người có mặt ngày đó ----
  const oTung = {};
  for (const t2 of THU_TU_DEM) oTung[t2] = 0;
  let tongTC = 0;
  for (const d of bang.dong) {
    for (const t2 of d.days) if (t2 in oTung) oTung[t2] += 1;
    tongTC += d.soTC;
  }

  rows.push(r([
    { colspan: 3, value: '', kien: 4 },
    ...Array.from({ length: soNgay }, (_, i) => {
      const so = bang.dong.filter((d) => TINH_VAO_TONG_CONG.has(d.days[i])).length;
      return { colspan: 1, value: String(so), kien: 4, can: 'giua' };
    }),
    { colspan: 1, value: String(tongTC), kien: 4, can: 'giua' },
    { colspan: 1, value: '', kien: 4 },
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

  // ---- Độ rộng cột: 3 cột trái + các ngày hẹp + TC + ghi chú ----
  const cotRong = [5, 24, 12]
    .concat(Array.from({ length: soNgay }, () => 3.4))
    .concat([5, 18]);

  const blob = await xlsx({
    rows,
    cotRong,
    tenSheet: 'bang-cham-cong',
  });

  taiXuong(blob, 'bang-cham-cong-' + thang + '.xlsx');
  baoThanhCong('Đã xuất bảng chấm công tháng ' + String(t).padStart(2, '0') + '/' + nam + '. Mở bằng Excel.');
  return true;
}
