// =====================================================================
// js/chuyen-xuat.js
// NGUỒN DUY NHẤT cho bảng Dữ liệu chuyến (Tổng hợp theo tài xế / Chi
// tiết chuyến) và file Excel của nó.
//
// Trước đây trang chưa có nút xuất Excel; tab Chi tiết chuyến lại đọc
// xe.maGoc / xe.bienSoGoc (không tồn tại) nên cột Mã xe / Biển số luôn
// trống. Ở đây mọi phép tính nằm một chỗ: màn hình và Excel cùng gọi
// gomTheoTaiXe(), mocMotChuyen(), taoRowsXuat...() nên không thể lệch.
// =====================================================================

import { r } from './xlsx.js';
import { TEN_CONG_TY } from './config.js';

/** Cột bảng Tổng hợp theo tài xế — đúng thứ tự trên màn hình. */
const COT_TAI_XE = [
  'Mã tài xế',
  'Tài xế',
  'Mã xe',
  'Biển số xe',
  'Số chuyến',
  'Lớn',
  'Nhỏ',
  'Khối lượng',
  'BTTD (m3)',
  'Tổng km',
];

/** Cột bảng Chi tiết chuyến — bỏ cột "Thao tác" (nút bấm, không phải dữ liệu). */
const COT_CHI_TIET = [
  'Ngày giao',
  'Số phiếu',
  'Mã tài xế',
  'Tài xế',
  'Mã xe',
  'Biển số xe',
  'Khách hàng',
  'Công trình',
  'Mác',
  'Lượng xuất',
  'BTTD (m3)',
  'Loại chuyến',
  'Km',
  'Giờ chuyến',
  'Trạng thái',
];

/** File xuất có thêm cột STT đầu tiên — như mẫu báo cáo của công ty. */
export const COT_XUAT_TAI_XE = ['STT', ...COT_TAI_XE];
export const COT_XUAT_CHI_TIET = ['STT', ...COT_CHI_TIET];

export const SO_COT_XUAT_TAI_XE = COT_XUAT_TAI_XE.length;
export const SO_COT_XUAT_CHI_TIET = COT_XUAT_CHI_TIET.length;

// ---------------------------------------------------------------------
// Định dạng ngày / giờ — giống hệt ui.js để file Excel khớp bảng
// ---------------------------------------------------------------------

function hai(n) {
  return String(n).padStart(2, '0');
}

function ngayChuoi(iso) {
  if (!iso) return '';
  const s = String(iso).slice(0, 10);
  const [y, m, d] = s.split('-');
  if (!y || !m || !d) return s;
  return `${d}/${m}/${y}`;
}

function gioHHMM(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${hai(d.getHours())}:${hai(d.getMinutes())}`;
}

function ngayGioHHMM(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return (
    `${hai(d.getDate())}/${hai(d.getMonth() + 1)}/${d.getFullYear()} ` +
    `${hai(d.getHours())}:${hai(d.getMinutes())}`
  );
}

function soVNChuoi(v) {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  return n.toLocaleString('vi-VN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function soBang(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return '';
  return String(Math.round(x * 100) / 100);
}

// ---------------------------------------------------------------------
// XE VÀ TRẠNG THÁI
// ---------------------------------------------------------------------

/**
 * Xe của một phiếu: tra danh mục qua id; không tra được thì lấy số xe
 * ghi tay trên phiếu. Trả { ma, bienSo, khoa }.
 * Cùng cách tra với lúc vẽ dòng, nên lọc theo xe không lệch cột hiển thị.
 */
export function xeCuaPhieu(p, danhMucXe = []) {
  const trongDanhMuc = p && p.xe_id
    ? (danhMucXe || []).find((x) => x.id === p.xe_id)
    : null;
  const ma = ((trongDanhMuc && trongDanhMuc.ma) || '').trim();
  const bienSo = ((trongDanhMuc && trongDanhMuc.bien_so) || (p && p.so_xe) || '').trim();
  return {
    ma,
    bienSo,
    // Khóa lọc: biển số viết thường, gộp khoảng trắng.
    khoa: bienSo.replace(/\s+/g, ' ').toLowerCase(),
  };
}

export function loaiChuyenChu(v) {
  if (v === 'lon') return 'Lớn';
  if (v === 'nho') return 'Nhỏ';
  return '';
}

export function trangThaiChu(trangThai) {
  const map = {
    nhap: 'Nháp',
    chot: 'Đã cấp',
    huy: 'Đã hủy',
  };
  return map[trangThai] || String(trangThai || '');
}

/** Gom 4 mốc giờ vào một ô — giống hệt chữ trên bảng Chi tiết chuyến. */
function mocGioChuyen(p) {
  return [
    ['KH', p.gio_khoi_hanh],
    ['Đến', p.gio_den],
    ['Xả bơm', p.gio_xa_bom],
    ['Dứt', p.gio_cham_dut],
  ]
    .filter(([, giaTri]) => gioHHMM(giaTri))
    .map(([nhan, giaTri]) => nhan + ' ' + gioHHMM(giaTri))
    .join(' · ');
}

/**
 * Một chuyến (một phiếu) đã chuẩn hóa — nguồn cho bảng Chi tiết chuyến
 * và file Excel. Không trả Node giao diện, chỉ dữ liệu.
 */
export function mocMotChuyen(p, { taiXe = [], danhMucXe = [] } = {}) {
  const maTaiXe = p.tai_xe_id
    ? ((taiXe || []).find((x) => x.id === p.tai_xe_id) || {}).ma || ''
    : '';
  const xe = xeCuaPhieu(p, danhMucXe);
  const mac = (p.ma_mac ? p.ma_mac + ' — ' : '') + (p.mac_be_tong_ten || '');
  const bttd =
    p.bttd === null || p.bttd === undefined ? null : Number(p.bttd);
  const km =
    p.so_km === null || p.so_km === undefined ? null : Number(p.so_km);

  return {
    p,
    ngayGiao: ngayChuoi(p.ngay_giao),
    soPhieu: p.so_phieu || '',
    maTaiXe,
    taiXe: p.tai_xe_ten || '',
    maXe: xe.ma,
    bienSo: xe.bienSo,
    khachHang: p.khach_hang_ten || '',
    congTrinh: p.cong_trinh_ten || '',
    mac,
    luongXuat: Number(p.luong_xuat || 0),
    donVi: p.don_vi || 'm3',
    bttd,
    loaiChuyen: loaiChuyenChu(p.loai_chuyen),
    km,
    gioChuyen: mocGioChuyen(p),
    trangThai: trangThaiChu(p.trang_thai),
    laHuy: p.trang_thai === 'huy',
  };
}

/** Ghép 4 mốc giờ thành chữ — dùng cho ô "Giờ chuyến" trên bảng in Excel. */
export function gioChuyenCuaPhieu(p) {
  return mocGioChuyen(p);
}

// ---------------------------------------------------------------------
// TỔNG QUAN CÁC THẺ SỐ LIỆU
// ---------------------------------------------------------------------

/**
 * Số liệu các thẻ đầu trang — không tính chuyến đã hủy. Dùng chung cho
 * thẻ trên màn hình, dòng tổng quan trong Excel và dòng tổng của bảng.
 */
export function tinhChiSoChuyen(dong = []) {
  const hopLe = (dong || []).filter((p) => p.trang_thai !== 'huy');
  return {
    soChuyen: hopLe.length,
    khoiLuong: hopLe.reduce((s, p) => s + Number(p.luong_xuat || 0), 0),
    tongKm: hopLe.reduce((s, p) => s + Number(p.so_km || 0), 0),
    soKhongKm: hopLe.filter(
      (p) => p.so_km === null || p.so_km === undefined
    ).length,
    tongBttd: hopLe.reduce((s, p) => s + Number(p.bttd || 0), 0),
    lon: hopLe.filter((p) => p.loai_chuyen === 'lon').length,
    nho: hopLe.filter((p) => p.loai_chuyen === 'nho').length,
  };
}

/** Dòng tổng quan chi tiết (như các thẻ trên màn hình) bằng tiếng Việt. */
function dongTongQuan(cs, nhan = 'Tất cả chuyến') {
  const kmPhu = cs.soKhongKm ? ' (' + soVNChuoi(cs.soKhongKm) + ' chuyến chưa nhập km)' : '';
  return (
    nhan + ' (không tính đã hủy): ' +
    soVNChuoi(cs.soChuyen) + ' chuyến · ' +
    'Tổng khối lượng: ' + soVNChuoi(cs.khoiLuong) + ' m3 · ' +
    'Lớn / Nhỏ: ' + soVNChuoi(cs.lon) + ' / ' + soVNChuoi(cs.nho) + ' · ' +
    'Tổng km: ' + soVNChuoi(cs.tongKm) + kmPhu + ' · ' +
    'BTTD: ' + (cs.tongBttd ? soVNChuoi(cs.tongBttd) + ' m3' : '—')
  );
}

// ---------------------------------------------------------------------
// GOM THEO TÀI XẾ — nguồn cho tab Tổng hợp theo tài xế
// ---------------------------------------------------------------------

/**
 * Một nhóm cho mỗi tài xế nhà máy; tài xế chưa có chuyến vẫn có nhóm
 * với số 0. Sắp xếp: nhiều chuyến trước, rồi khối lượng nhiều hơn, rồi
 * theo tên. Không tính chuyến đã hủy (giống bảng và thẻ số liệu).
 *
 * Trả mảng nhóm:
 *   { ma, ten, xe: Map(bienSo -> maXe), donVi, soChuyen, khoiLuong,
 *     bttd, lon, nho, km }
 */
export function gomTheoTaiXe({ dong = [], taiXe = [], danhMucXe = [] } = {}) {
  const nhom = new Map();

  // Gieo sẵn tất cả tài xế đang dùng để bảng tổng hợp có đủ "tất cả tài
  // xế nhà máy", không chỉ người đã có chuyến.
  for (const tx of taiXe || []) {
    if (tx.active === false) continue;
    nhom.set(tx.id, {
      ma: tx.ma || '',
      ten: tx.ho_ten || '(chưa đặt tên)',
      xe: new Map(),
      donVi: '',
      soChuyen: 0,
      khoiLuong: 0,
      bttd: 0,
      lon: 0,
      nho: 0,
      km: 0,
    });
  }

  const maTaiXeTheoId = new Map((taiXe || []).map((x) => [x.id, x.ma || '']));
  const maXeTheoId = new Map((danhMucXe || []).map((x) => [x.id, x.ma || '']));
  const maXeTheoBienSo = new Map((danhMucXe || []).map((x) => [x.bien_so || '', x.ma || '']));
  const bienSoTheoId = new Map((danhMucXe || []).map((x) => [x.id, x.bien_so || '']));

  for (const p of dong || []) {
    if (p.trang_thai === 'huy') continue;

    const khoa = p.tai_xe_id || p.tai_xe_ten || '(chưa ghi)';
    let g = nhom.get(khoa);
    if (!g) {
      g = {
        ma: p.tai_xe_id ? maTaiXeTheoId.get(p.tai_xe_id) || '' : '',
        ten: p.tai_xe_ten || '(chưa ghi)',
        xe: new Map(),
        donVi: p.don_vi || 'm3',
        soChuyen: 0,
        khoiLuong: 0,
        bttd: 0,
        lon: 0,
        nho: 0,
        km: 0,
      };
      nhom.set(khoa, g);
    }

    // Mỗi cặp xe là MỘT phần tử của Map: bienSo -> maXe. Biển số lấy từ
    // danh mục theo xe_id; phiếu ghi sẵn so_xe thì tin dữ liệu trên phiếu.
    if (p.xe_id || p.so_xe) {
      const bs = (p.xe_id && bienSoTheoId.get(p.xe_id)) || p.so_xe;
      const ma =
        (p.xe_id && maXeTheoId.get(p.xe_id)) || maXeTheoBienSo.get(p.so_xe || bs) || '';
      if (bs && !g.xe.has(bs)) g.xe.set(bs, ma);
    }
    if (!g.donVi && p.don_vi) g.donVi = p.don_vi;
    g.soChuyen += 1;
    g.khoiLuong += Number(p.luong_xuat || 0);
    if (p.loai_chuyen === 'lon') g.lon += 1;
    if (p.loai_chuyen === 'nho') g.nho += 1;
    g.bttd += Number(p.bttd || 0);
    if (p.so_km !== null && p.so_km !== undefined) g.km += Number(p.so_km) || 0;
  }

  return [...nhom.values()].sort(
    (a, b) =>
      b.soChuyen - a.soChuyen ||
      b.khoiLuong - a.khoiLuong ||
      a.ten.localeCompare(b.ten, 'vi')
  );
}

// ---------------------------------------------------------------------
// FILE EXCEL — TỔNG HỢP THEO TÀI XẾ
// ---------------------------------------------------------------------

/**
 * Rows cho file Excel tab Tổng hợp theo tài xế — đúng các dòng đang thấy.
 *   ds   = mảng nhóm từ gomTheoTaiXe()
 *   tong = { chuyen, khoiLuong, lon, nho, km, bttd, soKhongKm }
 *   inLuc = dòng "Cập nhật lúc ..." của trang (nếu có)
 */
export function taoRowsXuatTaiXe({
  ds = [],
  tong = null,
  inLuc = '',
  tenCongTy = TEN_CONG_TY,
} = {}) {
  const soCot = SO_COT_XUAT_TAI_XE;
  if (!ds.length) return { rows: [], soCot, soDong: 0 };

  let tongChuyen = 0;
  let tongKhoiLuong = 0;
  let tongBttd = 0;
  let tongLon = 0;
  let tongNho = 0;
  let tongKm = 0;

  const cacDong = ds.map((g, i) => {
    tongChuyen += g.soChuyen;
    tongKhoiLuong += g.khoiLuong;
    tongBttd += g.bttd || 0;
    tongLon += g.lon || 0;
    tongNho += g.nho || 0;
    tongKm += g.km || 0;
    return {
      stt: i + 1,
      ma: g.ma || '',
      ten: g.ten,
      maXe: [...new Set([...g.xe.values()].filter(Boolean))].join(', '),
      bienSo: [...g.xe.keys()].join(', '),
      soChuyen: g.soChuyen,
      lon: g.lon || 0,
      nho: g.nho || 0,
      khoiLuong: g.khoiLuong,
      bttd: g.bttd || 0,
      km: g.km || 0,
    };
  });

  const t = tong || {
    chuyen: tongChuyen,
    khoiLuong: tongKhoiLuong,
    lon: tongLon,
    nho: tongNho,
    km: tongKm,
    bttd: tongBttd,
    soKhongKm: 0,
  };

  const rows = [];
  rows.push(r([{ value: tenCongTy, kien: 6, colspan: soCot }]));
  rows.push(r([{ value: 'DỮ LIỆU CHUYẾN — TỔNG HỢP THEO TÀI XẾ', kien: 6, colspan: soCot }]));
  rows.push(r([{ value: inLuc || 'Tất cả đơn hàng', kien: 2, colspan: soCot }]));
  rows.push(r([{
    value: dongTongQuan({
      soChuyen: t.chuyen,
      khoiLuong: t.khoiLuong,
      tongKm: t.km,
      soKhongKm: t.soKhongKm || 0,
      tongBttd: t.bttd,
      lon: t.lon,
      nho: t.nho,
    }),
    kien: 5, colspan: soCot, chu: true,
  }]));
  rows.push(r(COT_XUAT_TAI_XE.map((v) => ({ value: v, kien: 3 }))));

  for (const d of cacDong) {
    rows.push(r([
      { value: String(d.stt), kien: 7, chu: true },
      { value: d.ma, kien: 1, chu: true },
      { value: d.ten, kien: 1, chu: true },
      { value: d.maXe, kien: 1, chu: true },
      { value: d.bienSo, kien: 1, chu: true },
      { value: soBang(d.soChuyen), kien: 8 },
      { value: soBang(d.lon), kien: 8 },
      { value: soBang(d.nho), kien: 8 },
      { value: soBang(d.khoiLuong), kien: 8 },
      { value: soBang(d.bttd), kien: 8 },
      { value: soBang(d.km), kien: 8 },
    ]));
  }

  rows.push(r([
    { col: 1, colspan: 5, value: 'Tổng ' + soVNChuoi(ds.length) + ' tài xế', kien: 15 },
    { col: 6, value: soBang(tongChuyen), kien: 16 },
    { col: 7, value: soBang(tongLon), kien: 16 },
    { col: 8, value: soBang(tongNho), kien: 16 },
    { col: 9, value: soBang(tongKhoiLuong), kien: 16 },
    { col: 10, value: soBang(tongBttd), kien: 16 },
    { col: 11, value: soBang(tongKm), kien: 16 },
  ]));

  return { rows, soCot, soDong: ds.length };
}

// ---------------------------------------------------------------------
// FILE EXCEL — CHI TIẾT CHUYẾN
// ---------------------------------------------------------------------

/**
 * Rows cho file Excel tab Chi tiết chuyến — đúng các dòng đang thấy:
 *   duLieu   = mảng m.chuyến từ mocMotChuyen() (đã lọc theo xe nếu có)
 *   locNhan  = tên xe đang lọc ('' = tất cả các xe)
 *   tongQuan = tinhChiSoChuyen(tt.dong) — các thẻ đầu trang (tất cả chuyến)
 *
 * Chuyến đã hủy vẫn có dòng (Trạng thái = Đã hủy) như bảng, nhưng KHÔNG
 * cộng vào dòng TỔNG CỘNG — giống hệt bảng.
 */
export function taoRowsXuatChiTiet({
  duLieu = [],
  locNhan = '',
  tongQuan = null,
  inLuc = '',
  tenCongTy = TEN_CONG_TY,
} = {}) {
  const soCot = SO_COT_XUAT_CHI_TIET;
  if (!duLieu.length) return { rows: [], soCot, soDong: 0 };

  const ds = duLieu;

  let tongKhoiLuong = 0;
  let tongBttd = 0;
  let tongKm = 0;

  const cacDong = ds.map((m, i) => {
    if (!m.laHuy) {
      tongKhoiLuong += Number(m.luongXuat || 0);
      tongBttd += Number(m.bttd || 0);
      tongKm += Number(m.km || 0);
    }
    return {
      stt: i + 1,
      ngayGiao: m.ngayGiao || '',
      soPhieu: m.soPhieu || '',
      maTaiXe: m.maTaiXe || '',
      taiXe: m.taiXe || '',
      maXe: m.maXe || '',
      bienSo: m.bienSo || '',
      khachHang: m.khachHang || '',
      congTrinh: m.congTrinh || '',
      mac: m.mac || '',
      luongXuat: m.luongXuat,
      bttd: m.bttd,
      loaiChuyen: m.loaiChuyen || '',
      km: m.km,
      gioChuyen: m.gioChuyen || '',
      trangThai: m.trangThai || '',
    };
  });

  const tq = tongQuan || tinhChiSoChuyen(ds.map((m) => m.p));

  const rows = [];
  rows.push(r([{ value: tenCongTy, kien: 6, colspan: soCot }]));

  const tieuDe =
    'DỮ LIỆU CHUYẾN — CHI TIẾT CHUYẾN' +
    (locNhan ? ' — LỌC THEO XE: ' + locNhan : '');
  rows.push(r([{ value: tieuDe, kien: 6, colspan: soCot }]));

  rows.push(r([{ value: inLuc || 'Tất cả đơn hàng', kien: 2, colspan: soCot }]));
  rows.push(r([{
    value: dongTongQuan(tq, 'Tất cả chuyến'),
    kien: 5, colspan: soCot, chu: true,
  }]));
  rows.push(r(COT_XUAT_CHI_TIET.map((v) => ({ value: v, kien: 3 }))));

  for (const d of cacDong) {
    rows.push(r([
      { value: String(d.stt), kien: 7, chu: true },
      { value: d.ngayGiao, kien: 1, chu: true },
      { value: d.soPhieu, kien: 1, chu: true },
      { value: d.maTaiXe, kien: 1, chu: true },
      { value: d.taiXe, kien: 1, chu: true },
      { value: d.maXe, kien: 1, chu: true },
      { value: d.bienSo, kien: 1, chu: true },
      { value: d.khachHang, kien: 1, chu: true },
      { value: d.congTrinh, kien: 1, chu: true },
      { value: d.mac, kien: 1, chu: true },
      { value: soBang(d.luongXuat), kien: 8 },
      { value: d.bttd === null ? '' : soBang(d.bttd), kien: 8 },
      { value: d.loaiChuyen, kien: 7, chu: true },
      { value: d.km === null ? '' : soBang(d.km), kien: 8 },
      { value: d.gioChuyen, kien: 1, chu: true },
      { value: d.trangThai, kien: 7, chu: true },
    ]));
  }

  rows.push(r([
    {
      col: 1, colspan: 10, kien: 15,
      value: locNhan
        ? 'TỔNG CỘNG (xe đang lọc, không tính đã hủy)'
        : 'TỔNG CỘNG (không tính đã hủy)',
    },
    { col: 11, value: soBang(tongKhoiLuong), kien: 16 },
    { col: 12, value: soBang(tongBttd), kien: 16 },
    { col: 13, value: '', kien: 15 },
    { col: 14, value: soBang(tongKm), kien: 16 },
    { col: 15, colspan: 2, value: '', kien: 15 },
  ]));

  return {
    rows,
    soCot,
    soDong: ds.length,
    tong: { khoiLuong: tongKhoiLuong, bttd: tongBttd, km: tongKm },
  };
}
