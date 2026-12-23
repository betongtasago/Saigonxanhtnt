// =====================================================================
// js/bao-cao-xuat.js
// NGUỒN DUY NHẤT cho bảng Báo cáo ngày và file Excel của nó.
//
// Vì sao tách riêng: trước đây bảng màn hình gom phiếu theo công ty /
// công trình (lũy kế) và lọc theo ô tìm nhanh, còn file Excel xuất từng
// phiếu một, không theo bộ lọc, không theo thứ tự sắp xếp của bảng,
// thiếu lũy kế tháng/năm và thiếu mergeCells. Hai bên lệch nhau.
//
// Ở đây cả bảng màn hình và file Excel cùng gọi gomTheoCongTrinh() và
// taoRowsBaoCaoNgay() nên không thể lệch: cùng nhóm, cùng thứ tự, cùng
// tổng, cùng bộ lọc, cùng bỏ phiếu đã hủy.
// =====================================================================

import { r } from './xlsx.js';
import { TEN_CONG_TY } from './config.js';
import { gioVN, gioPhutVN, ngayVN } from './ui.js';

/**
 * Cột file xuất — đúng theo mẫu báo cáo của công ty, 10 cột:
 * STT, tên công ty, công trình / địa chỉ nhận bê tông, mã mác,
 * độ sụt, hạng mục, khối lượng, loại bơm, thời gian cấp, NV giao nhận.
 */
export const TIEU_DE_MAU = [
  'STT',
  'TÊN CÔNG TY',
  'CÔNG TRÌNH / ĐỊA CHỈ NHẬN BÊ TÔNG',
  'MÃ MÁC',
  'ĐỘ SỤT',
  'HẠNG MỤC',
  'KHỐI LƯỢNG (m3)',
  'LOẠI BƠM',
  'THỜI GIAN CẤP',
  'NV GIAO NHẬN',
];

/** Số cột của file xuất. */
export const SO_COT = TIEU_DE_MAU.length;

/**
 * Cột canh giữa (ô số / mã ngắn): STT, mã mác, độ sụt, khối lượng,
 * loại bơm — giống bảng trên màn hình.
 */
export const COT_SO = [1, 4, 5, 7, 8];

/** Giờ cấp trên màn hình: chỉ hiện giờ (18:30), không hiện ngày. */
function mocThoiGian(p) {
  const moc = [
    ['KH', p.gio_khoi_hanh],
    ['Đến', p.gio_den],
    ['Xả', p.gio_xa_bom],
    ['Dứt', p.gio_cham_dut],
  ].filter(([, t]) => t);
  if (!moc.length) return '';
  return moc.map(([n, t]) => n + ' ' + (gioVN(t) || '')).filter((s) => s.trim()).join(' · ');
}

/** Giờ cấp cho Excel: có ngày (dd/MM/yyyy HH:MM) như mẫu in. */
function mocThoiGianNgay(p) {
  const moc = [
    ['KH', p.gio_khoi_hanh],
    ['Đến', p.gio_den],
    ['Xả', p.gio_xa_bom],
    ['Dứt', p.gio_cham_dut],
  ].filter(([, t]) => t);
  if (!moc.length) return '';
  return moc
    .map(([n, t]) => n + ' ' + (gioPhutVN(t) || ''))
    .filter((s) => s.trim())
    .join(' · ');
}

function nhanLoaiBom(v) {
  if (v === 'can') return 'Cần';
  if (v === 'ngang') return 'Ngang';
  return '—';
}

function binhThuong(s) {
  return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function danhSachGiaTri(ds, lay) {
  const set = [];
  for (const p of ds) {
    const v = lay(p);
    if (v && !set.includes(v)) set.push(v);
  }
  return set;
}

function lienKe(set) {
  if (!set.length) return '—';
  if (set.length <= 3) return set.join(', ');
  return set.slice(0, 3).join(', ') + '… (' + set.length + ')';
}

/**
 * Gom phiếu thành từng nhóm công ty + công trình — nguồn DUY NHẤT cho
 * bảng màn hình và file Excel.
 *
 * - Bỏ phiếu đã hủy (không hiện, không tính vào tổng).
 * - Lọc theo ô tìm nhanh nếu có (giống hệt bảng đang xem).
 * - Sắp nhóm theo tổng khối lượng giảm dần (nhiều sang ít).
 * - Mã mác / độ sụt / hạng mục / loại bơm / NV giao nhận: liệt kê tối
 *   đa 3 giá trị khác nhau, hơn nữa ghi "… (N)".
 * - Thời gian cấp: của phiếu tạo sớm nhất trong nhóm (giống bảng).
 *
 * Trả { cacNhom, tong, timKiem }.
 */
export function gomTheoCongTrinh(duLieu, timKiem = '') {
  const chu = String(timKiem || '').trim().toLowerCase();
  const loc = chu
    ? (duLieu || []).filter((p) =>
        [p.khach_hang_ten, p.cong_trinh_ten, p.dia_diem, p.ma_mac, p.mac_be_tong_ten,
         p.do_sut, p.hang_muc, p.nv_giao_nhan, p.tai_xe_ten, p.so_xe, p.so_phieu]
          .some((x) => x && String(x).toLowerCase().includes(chu)))
    : (duLieu || []);

  const nhom = new Map();
  const thuTu = [];

  for (const p of loc) {
    if (p.trang_thai === 'huy') continue; // hủy: không tính, không hiện
    const k = binhThuong(p.khach_hang_id || p.khach_hang_ten) + '|' +
              binhThuong(p.cong_trinh_id || p.cong_trinh_ten);
    if (!nhom.has(k)) {
      nhom.set(k, { p: [], tong: 0, donVi: p.don_vi || 'm3' });
      thuTu.push(k);
    }
    const n = nhom.get(k);
    n.p.push(p);
    n.tong += Number(p.luong_xuat || 0);
  }

  thuTu.sort((a, b) => nhom.get(b).tong - nhom.get(a).tong);

  const cacNhom = thuTu.map((k) => {
    const n = nhom.get(k);
    const dauTien = [...n.p].sort((a, b) =>
      String(a.created_at || '').localeCompare(String(b.created_at || ''))
    )[0];
    return {
      p: n.p[0],
      ds: n.p,
      tong: n.tong,
      donVi: n.donVi,
      maMac: lienKe(danhSachGiaTri(n.p, (x) => x.ma_mac)),
      doSut: lienKe(danhSachGiaTri(n.p, (x) => x.do_sut)),
      hangMuc: lienKe(danhSachGiaTri(n.p, (x) => x.hang_muc)),
      loaiBom: lienKe(danhSachGiaTri(n.p, (x) => nhanLoaiBom(x.loai_bom))),
      nvGiaoNhan: lienKe(danhSachGiaTri(n.p, (x) => x.nv_giao_nhan)),
      thoiGian: mocThoiGian(dauTien) || '—',
      thoiGianNgay: mocThoiGianNgay(dauTien) || '—',
    };
  });

  const tong = cacNhom.reduce((s, g) => s + g.tong, 0);
  return { cacNhom, tong, timKiem: chu };
}

/**
 * Lũy kế tháng / năm — dùng CHUNG cho thẻ số liệu trên màn hình và
 * hai dòng LŨY KẾ trong file Excel. Không có bảng ngày (chưa tải được)
 * thì trả đúng tổng ngày, giống thẻ trên màn hình.
 */
export function tinhLuyKeTuBang(ngay, tongNgay, hangMuc) {
  if (!Array.isArray(hangMuc)) return tongNgay;
  let s = tongNgay;
  for (const d of hangMuc) {
    if (String(d.ngay_giao) === ngay) continue;
    s += Number(d.tong_khoi_luong || 0);
  }
  return s;
}

/** 'YYYY-MM-DD' -> 'NGÀY dd THÁNG mm NĂM yyyy'. */
export function ngayDong(ngay) {
  const [nam, thang, ngayS] = String(ngay || '').split('-');
  return (
    'NGÀY ' + String(ngayS || '').padStart(2, '0') +
    ' THÁNG ' + String(thang || '').padStart(2, '0') +
    ' NĂM ' + String(nam || '')
  );
}

/** Số kiểu Excel: 8.5 -> '8.5', nguyên thì không thập phân. */
export function soBang(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return '';
  return String(Math.round(x * 100) / 100);
}

/** Chữ hiện trên file thay cho dấu '—' của bảng. */
function chuXuat(v) {
  if (v === null || v === undefined || v === '—') return '';
  return String(v);
}

/**
 * Dựng rows cho file Excel Báo cáo ngày — từ đúng dữ liệu bảng đang xem.
 * Trả { rows, tong, soNhom, tuKhoa }.
 *   rows rỗng -> trang không có chuyến nào khớp để xuất.
 */
export function taoRowsBaoCaoNgay({
  ngay,
  cacPhieu,
  timKiem = '',
  tenNguoiLap = '',
  luyKeThang: bangThang = null,
  luyKeNam: bangNam = null,
} = {}) {
  const { cacNhom, tong, timKiem: tuKhoa } = gomTheoCongTrinh(cacPhieu, timKiem);
  if (!cacNhom.length) return { rows: [], tong: 0, soNhom: 0, tuKhoa };

  const rows = [];

  rows.push(r([{ value: TEN_CONG_TY, kien: 6, colspan: SO_COT }]));
  rows.push(r([{ value: 'BÁO CÁO SẢN XUẤT VÀ CẤP BÊ TÔNG', kien: 6, colspan: SO_COT }]));

  const dongNgay = ngayDong(ngay) + (tuKhoa ? '  —  LỌC: "' + tuKhoa + '"' : '');
  rows.push(r([{ value: dongNgay, kien: 2, colspan: SO_COT }]));

  rows.push(r(TIEU_DE_MAU.map((t) => ({ value: t, kien: 3 }))));

  cacNhom.forEach((g, i) => {
    const congTrinh = [g.p.cong_trinh_ten, g.p.dia_diem].filter(Boolean).join('\n');
    rows.push(r([
      { value: String(i + 1), kien: 7, chu: true },
      { value: g.p.khach_hang_ten || '', kien: 1, chu: true },
      { value: congTrinh, kien: 1, chu: true },
      { value: chuXuat(g.maMac), kien: 7, chu: true },
      { value: chuXuat(g.doSut), kien: 7, chu: true },
      { value: chuXuat(g.hangMuc), kien: 1, chu: true },
      { value: soBang(g.tong), kien: 8 },
      { value: chuXuat(g.loaiBom), kien: 7, chu: true },
      { value: chuXuat(g.thoiGianNgay), kien: 1, chu: true },
      { value: chuXuat(g.nvGiaoNhan), kien: 1, chu: true },
    ]));
  });

  const tongNgay = cacNhom.reduce((s, g) => s + g.tong, 0);

  rows.push(r([
    { col: 1, colspan: 6, value: 'TỔNG CỘNG NGÀY', kien: 15 },
    { col: 7, value: soBang(tongNgay), kien: 16 },
    { col: 8, colspan: 3, value: '', kien: 15 },
  ]));

  const luyKeThang = tinhLuyKeTuBang(ngay, tongNgay, bangThang);
  const luyKeNam = tinhLuyKeTuBang(ngay, tongNgay, bangNam);
  const dauThang = String(ngay).slice(0, 8) + '01';
  const nam = String(ngay).slice(0, 4);

  rows.push(r([
    { col: 1, colspan: 6, value: 'LŨY KẾ THÁNG', kien: 15 },
    { col: 7, value: soBang(luyKeThang), kien: 16 },
    {
      col: 8, colspan: 3, kien: 4, chu: true,
      value: 'từ ' + ngayVN(dauThang) + ' đến ' + ngayVN(ngay),
    },
  ]));

  rows.push(r([
    { col: 1, colspan: 6, value: 'LŨY KẾ NĂM', kien: 15 },
    { col: 7, value: soBang(luyKeNam), kien: 16 },
    {
      col: 8, colspan: 3, kien: 4, chu: true,
      value: 'từ 01/01/' + nam + ' đến ' + ngayVN(ngay),
    },
  ]));

  rows.push(r([])); // dòng trống tách chữ ký

  // --- Chữ ký: hai khối đặt giữa bảng (ô có c.col nên sheetXml đặt đúng cột)
  const cotTrai = Math.max(1, Math.floor(SO_COT / 2) - 1);
  const cotPhai = cotTrai + 4;

  rows.push(r([
    { col: cotTrai, colspan: 2, value: 'Người lập báo cáo', kien: 14 },
    { col: cotPhai, colspan: 2, value: 'Giám đốc', kien: 14 },
  ]));
  rows.push(r([]));
  rows.push(r([
    { col: cotTrai, colspan: 2, value: '(Ký, ghi rõ họ tên)', kien: 9 },
    { col: cotPhai, colspan: 2, value: '(Ký, ghi rõ họ tên)', kien: 9 },
  ]));
  rows.push(r([]));
  rows.push(r([
    { col: cotTrai, colspan: 2, value: tenNguoiLap || '', kien: 14, chu: true },
    { col: cotPhai, colspan: 2, value: '', kien: 14 },
  ]));

  return { rows, tong: tongNgay, soNhom: cacNhom.length, tuKhoa };
}
