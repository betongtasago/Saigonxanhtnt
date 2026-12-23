// =====================================================================
// js/trang-bao-cao.js
// TRANG BÁO CÁO NGÀY.
//
// Chỉ MỘT điều khiển duy nhất: chọn ngày giao bê tông. Bỏ hết bộ lọc
// công ty / công trình / mác / tài xế / trạng thái — ngày là đủ.
//
// Bảng chỉ hiện những cột anh yêu cầu:
//   tên công ty + công trình + địa chỉ nhận bê tông, mã mác, độ sụt,
//   khối lượng, loại bơm, thời gian cấp, tên NV giao nhận.
//
// Nút "Xuất Excel" tạo file .xlsx ĐÚNG dữ liệu bảng đang xem: cùng nhóm
// công ty / công trình, cùng thứ tự, cùng tổng, cùng bộ lọc Tìm nhanh,
// cùng bỏ phiếu hủy. 10 cột: STT, tên công ty, công trình/địa chỉ nhận,
// mã mác, độ sụt, hạng mục, khối lượng, loại bơm, thời gian cấp, NV giao
// nhận; kèm TỔNG CỘNG NGÀY, LŨY KẾ THÁNG, LŨY KẾ NĂM và hai cột chữ ký.
// Dùng chung js/bao-cao-xuat.js với bảng và js/xlsx.js để đóng gói.
// =====================================================================

import { batBuocDangNhap, coQuyen, layPhien } from './auth.js';
import { nenTang } from './nen-tang.js';
import { dungThanhTren } from './thanh-tren.js';
import { batNutLenDauTrang } from './nut-len-dau.js';
import { supabase } from './supabase-client.js';
import {
  el, xoaCon, baoLoi, baoThanhCong, dongTrong, dongDangTai, thongBao,
  soVN, ngayVN, gioPhutVN, gioVN, homNayISO, moTrangIn,
} from './ui.js';
import { tongKhoiLuong, docDanhSachPhieu } from './db.js';
import { coDonVuaXoaChuaBiet } from './don-da-xoa.js';
import {
  gomTheoCongTrinh, taoRowsBaoCaoNgay, tinhLuyKeTuBang,
} from './bao-cao-xuat.js';
import { xlsx as taoXlsx } from './xlsx.js';

// Chạm giới hạn thì nhắc thu hẹp ngày (một ngày thì rất hiếm khi chạm).
const GIOI_HAN_DONG = 2000;

const tt = {
  dong: [],           // phiếu của ngày đang chọn
  luyKeThang: null,   // [{ ngay_giao, so_chuyen, tong_khoi_luong }] từ đầu tháng
  luyKeNam: null,     // tương tự, từ đầu năm
  dangTai: false,
  daTaiLanDau: false,
  henTaiLai: null,
  kenhRealtime: null,
  daTungSubscribe: false,
};

// =====================================================================
// KHỞI ĐỘNG
// =====================================================================
async function khoiDong() {
  const phien = await batBuocDangNhap();
  if (!phien) return;

  dungThanhTren();

  // Vai trò không có quyền xem báo cáo: chỉ hiện thông báo.
  // RLS trong database vẫn là chốt chặn thật — đây chỉ là giao diện.
  if (!coQuyen('xuatBaoCao')) {
    document.getElementById('khong-co-quyen').hidden = false;
    document.getElementById('khu-bao-cao').hidden = true;
    return;
  }

  // Mặc định: HÔM NAY. Không chọn ngày gì khác khi mở trang.
  document.getElementById('ngay-bao-cao').value = homNayISO();

  ganSuKien();
  await taiDuLieu();

  batDauRealtime();

  // Bản Pro: có mạng trở lại thì tải lại số liệu ngay (đỡ phải bấm Tải lại).
  window.addEventListener('online', () => taiDuLieu({ imLang: true }));

  // Quay lại tab: số liệu có thể đã đổi trong lúc đi vắng.
  // coDonVuaXoaChuaBiet() dọn danh sách nhắc của những đơn đã xóa lúc trang
  // này bị đóng băng — Realtime không tới được trang đó.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    coDonVuaXoaChuaBiet();
    taiDuLieu();
  });
}

function ganSuKien() {
  const oNgay = document.getElementById('ngay-bao-cao');

  // Đổi ngày là tải ngay.
  oNgay.addEventListener('change', () => taiDuLieu());
  oNgay.addEventListener('blur', () => {
    // Xóa ngày thì tự về hôm nay, bảng không bao giờ trống không lý do.
    if (!oNgay.value) {
      oNgay.value = homNayISO();
      taiDuLieu();
    }
  });

  document.getElementById('form-loc').addEventListener('submit', (e) => {
    e.preventDefault();
    taiDuLieu();
  });

  document.getElementById('nut-hom-nay').addEventListener('click', () => {
    oNgay.value = homNayISO();
    taiDuLieu();
  });

  // Ô tìm nhanh: gộp các lần gõ phím thành một lần vẽ lại (chỉ lọc
  // trong ngày đã chọn, không gọi lại máy chủ).
  document.getElementById('loc-tim-kiem').addEventListener('input', () => veBang());

  document.getElementById('nut-lam-moi').addEventListener('click', () => taiDuLieu());
  document.getElementById('nut-xuat-excel').addEventListener('click', xuatExcel);
}

// =====================================================================
// TẢI DỮ LIỆU THEO NGÀY
// =====================================================================
async function taiDuLieu({ imLang = false } = {}) {
  if (tt.dangTai) return;
  tt.dangTai = true;

  const bang = document.getElementById('bang-bao-cao');
  const nhanCapNhat = document.getElementById('trang-thai-cap-nhat');

  if (!imLang) dongDangTai(bang, 10, 'Đang tải báo cáo ngày...');
  nhanCapNhat.textContent = 'Đang tải...';

  const ngay = document.getElementById('ngay-bao-cao').value || homNayISO();

  // Bảng chi tiết: phiếu của NGÀY đang xem (kể cả hủy, để hiện cho rõ).
  const kq = await docDanhSachPhieu({
    tuNgay: ngay,
    denNgay: ngay,
    gioiHan: GIOI_HAN_DONG,
  });

  // Lũy kế tháng và năm: chỉ cần tổng khối lượng các ngày KHÁC trong
  // tháng / năm — tải riêng, bỏ phiếu đã hủy ngay từ database để nhẹ.
  const [kqThang, kqNam] = await Promise.all([
    tongKhoiLuong({ tuNgay: dauThangCua(ngay), denNgay: ngay }),
    tongKhoiLuong({ tuNgay: ngay.slice(0, 4) + '-01-01', denNgay: ngay }),
  ]);

  tt.dangTai = false;

  if (!kq.ok) {
    dongTrong(bang, 10, 'Không tải được báo cáo: ' + kq.loi);
    nhanCapNhat.textContent = 'Lỗi tải dữ liệu';
    baoLoi('Không tải được báo cáo: ' + kq.loi);
    return;
  }

  tt.dong = kq.data || [];
  tt.luyKeThang = kqThang.ok ? kqThang.data : null;
  tt.luyKeNam = kqNam.ok ? kqNam.data : null;
  tt.daTaiLanDau = true;
  tt.ngay = ngay;

  const bayGio = new Date();
  const hai = (n) => String(n).padStart(2, '0');
  nhanCapNhat.textContent =
    'Cập nhật lúc ' + `${hai(bayGio.getHours())}:${hai(bayGio.getMinutes())}:${hai(bayGio.getSeconds())} · ` +
    soVN(tt.dong.length) + ' phiếu';

  if (tt.dong.length >= GIOI_HAN_DONG) {
    thongBao('Ngày này có quá ' + soVN(GIOI_HAN_DONG) + ' phiếu — số liệu có thể chưa đủ.', 'canh-bao', 6000);
  }

  veChiSo();
  veBang();
}

/** Ngày mùng 1 của tháng chứa ngày cho trước. */
function dauThangCua(isoNgay) {
  return isoNgay.slice(0, 8) + '01';
}

// =====================================================================
// SỐ LIỆU TỔNG HỢP: KL NGÀY + LŨY KẾ THÁNG + LŨY KẾ NĂM
// =====================================================================
function veChiSo() {
  const hopLe = tt.dong.filter((p) => p.trang_thai !== 'huy');
  const tong = hopLe.reduce((s, p) => s + Number(p.luong_xuat || 0), 0);

  const ngay = document.getElementById('ngay-bao-cao').value || homNayISO();
  document.getElementById('chi-so-khoi-luong').textContent = soVN(tong) + ' m3';
  document.getElementById('chi-so-ngay-phu').textContent =
    soVN(hopLe.length) + ' chuyến · không tính chuyến đã hủy';

  // Lũy kế tháng: tổng khối lượng các ngày từ đầu tháng đến ngày đang
  // xem (ngày đang xem lấy từ tt.dong để chắc không lệch bảng).
  // Lũy kế năm: từ 01/01 đến ngày đang xem.
  const dauThang = dauThangCua(ngay);
  const namCuaNgay = ngay.slice(0, 4);
  const luyKeThang = tinhLuyKeTuBang(ngay, tong, tt.luyKeThang);
  const luyKeNam = tinhLuyKeTuBang(ngay, tong, tt.luyKeNam);

  document.getElementById('chi-so-luy-ke-thang').textContent = soVN(luyKeThang) + ' m3';
  document.getElementById('chi-so-thang-phu').textContent =
    'từ ' + ngayVN(dauThang) + ' đến ' + ngayVN(ngay);
  document.getElementById('chi-so-luy-ke-nam').textContent = soVN(luyKeNam) + ' m3';
  document.getElementById('chi-so-nam-phu').textContent =
    'từ 01/01/' + namCuaNgay + ' đến ' + ngayVN(ngay);
}

// =====================================================================
// BẢNG BÁO CÁO NGÀY — MỖI DÒNG MỘT CÔNG TY / CÔNG TRÌNH, đã gộp
// các chuyến lại: khối lượng là lũy kế cộng dồn của cả ngày.
// =====================================================================
const COT = [
  { nhan: 'Công ty / Công trình', canTrai: true },
  { nhan: 'Mã mác', canTrai: true },
  { nhan: 'Độ sụt', giua: true },
  { nhan: 'Hạng mục', canTrai: true },
  { nhan: 'Lũy kế khối lượng', giua: true },
  { nhan: 'Loại bơm', giua: true },
  { nhan: 'Thời gian cấp', giua: true },
  { nhan: 'NV giao nhận', giua: true },
];

/** Ô "công ty / công trình / địa chỉ" gộp 3 dòng một ô cho gọn. */
function oMotaKy(p, nutTen = null) {
  const khoi = el('div');
  if (nutTen instanceof Node) khoi.appendChild(nutTen);
  else khoi.appendChild(el('div', {}, p.khach_hang_ten || '—'));
  khoi.appendChild(el('div', { class: 'chu-mo' }, p.cong_trinh_ten || ''));
  if (p.dia_diem) khoi.appendChild(el('div', { class: 'chu-mo chu-nho' }, p.dia_diem));
  return khoi;
}

/**
 * Thời gian cấp: lấy mốc rõ nhất có — chấm dứt, xả bơm, đến, khởi hành.
 * CHỈ hiện giờ (18:30), không hiện ngày: báo cáo theo ngày nên ngày là
 * thừa. Excel vẫn dùng bản có ngày (thoiGianCapNgay).
 */
function thoiGianCap(p) {
  const moc = [
    ['KH', p.gio_khoi_hanh],
    ['Đến', p.gio_den],
    ['Xả', p.gio_xa_bom],
    ['Dứt', p.gio_cham_dut],
  ].filter(([, t]) => t);
  if (!moc.length) return '';
  return moc.map(([n, t]) => n + ' ' + (gioVN(t) || '')).filter((s) => s.trim()).join(' · ');
}

/** Bản có ngày — dùng cho file Excel (mẫu in cần ngày rõ). */
function thoiGianCapNgay(p) {
  const moc = [
    ['KH', p.gio_khoi_hanh],
    ['Đến', p.gio_den],
    ['Xả', p.gio_xa_bom],
    ['Dứt', p.gio_cham_dut],
  ].filter(([, t]) => t);
  if (!moc.length) return '';
  return moc.map(([n, t]) => n + ' ' + (gioPhutVN(t) || '')).filter((s) => s.trim()).join(' · ');
}

function nhanLoaiBom(v) {
  if (v === 'can') return 'Cần';
  if (v === 'ngang') return 'Ngang';
  return '—';
}

/**
 * Bảng màn hình: MỖI DÒNG MỘT CÔNG TY / CÔNG TRÌNH (gom từ
 * gomTheoCongTrinh — cùng nguồn với file Excel), nên bảng và Excel
 * không thể lệch nhau: cùng bộ lọc tìm nhanh, cùng thứ tự sắp xếp,
 * cùng bỏ phiếu đã hủy, cùng tổng.
 */
function dungDong(duLieu, timKiem) {
  const { cacNhom, tong } = gomTheoCongTrinh(duLieu, timKiem);

  const dong = cacNhom.map((g) => {
    const p = g.p; // phiếu đại diện để lấy tên, địa chỉ

    const oKL = el('div');
    oKL.textContent = soVN(g.tong) + ' ' + g.donVi;

    // Tên công ty bấm được: hiện danh sách chuyến đã cấp cho công ty đó.
    const tenCty = el(
      'button',
      {
        class: 'lien-ket-ten',
        type: 'button',
        title: 'Xem các chuyến đã cấp cho ' + (p.khach_hang_ten || 'công ty này'),
      },
      p.khach_hang_ten || '—'
    );
    tenCty.addEventListener('click', () => hienChuyenCuaKy(p.khach_hang_ten));

    return [
      oMotaKy(p, tenCty),
      g.maMac,
      g.doSut,
      g.hangMuc,
      oKL,
      g.loaiBom,
      g.thoiGian,
      g.nvGiaoNhan,
    ];
  });

  return {
    dong,
    tongDong: ['Tổng', '', '', '', soVN(tong), '', '', ''],
  };
}

function veBang() {
  const bang = document.getElementById('bang-bao-cao');
  const thead = bang.querySelector('thead');
  const tbody = bang.querySelector('tbody');
  const tfoot = bang.querySelector('tfoot');

  const ngay = document.getElementById('ngay-bao-cao').value || homNayISO();
  document.getElementById('tieu-de-bang').textContent =
    'Báo cáo cấp bê tông ngày ' + ngayVN(ngay);

  xoaCon(thead);
  xoaCon(tbody);
  xoaCon(tfoot);

  // Một lớp tiêu đề; cột chữ (công ty, mã mác) trái, còn lại giữa.
  const trDau = el('tr');
  for (const c of COT) {
    const th = el('th', { class: c.giua ? 'giua' : null }, c.nhan);
    trDau.appendChild(th);
  }
  thead.appendChild(trDau);

  const timKiem = (document.getElementById('loc-tim-kiem').value || '').trim();
  const { dong, tongDong } = dungDong(tt.dong, timKiem);

  document.getElementById('so-dong-bang').textContent = soVN(dong.length) + ' dòng';

  if (!dong.length) {
    dongTrong(bang, COT.length, timKiem
      ? 'Không có phiếu nào khớp "' + timKiem + '" trong ngày này.'
      : 'Ngày này chưa có chuyến nào.');
    return;
  }

  for (const motDong of dong) {
    const tr = el('tr');
    COT.forEach((cot, i) => {
      const giaTri = motDong[i];
      const td = el('td', {
        class: cot.giua ? 'giua' : null,
        'data-label': cot.nhan,
      });
      if (giaTri instanceof Node) td.appendChild(giaTri);
      else td.textContent = giaTri === null || giaTri === undefined ? '' : String(giaTri);
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  }

  const trTong = el('tr');
  COT.forEach((cot, i) => {
    const td = el('td', { class: cot.giua ? 'giua' : null });
    td.textContent = tongDong[i] === null || tongDong[i] === undefined ? '' : String(tongDong[i]);
    trTong.appendChild(td);
  });
  tfoot.appendChild(trTong);
}

// =====================================================================
// CHUYẾN ĐÃ CẤP CỦA MỘT CÔNG TY (bấm tên công ty trong bảng)
// Bảng hiện ngay dưới bảng báo cáo; bấm lần nữa để gập lại.
// =====================================================================
const COT_CHUYEN_KY = [
  { nhan: 'Số phiếu', giua: true },
  { nhan: 'Công trình' },
  { nhan: 'Mã mác' },
  { nhan: 'Khối lượng', giua: true },
  { nhan: 'Loại bơm', giua: true },
  { nhan: 'Thời gian cấp', giua: true },
  { nhan: 'NV giao nhận', giua: true },
  { nhan: 'Trạng thái', giua: true },
];

let kyDangMo = null; // tên công ty đang mở (null = gập hết)

const tenKhu = 'khu-chuyen-ky';

async function hienChuyenCuaKy(tenKy) {
  if (!tenKy) return;

  // Bấm đúng công ty đang mở -> gập lại.
  if (kyDangMo === tenKy) {
    kyDangMo = null;
    xoaKhuChuyenKy();
    return;
  }
  kyDangMo = tenKy;

  const bang = document.getElementById('bang-bao-cao');
  xoaKhuChuyenKy();

  const khu = el('section', { class: 'the the--goon' });
  khu.id = tenKhu;
  const dau = el('div', { class: 'the__dau' });
  dau.appendChild(el('h2', {}, 'Chuyến đã cấp cho: ' + tenKy));
  const nutDong = el('button', { class: 'nut nut--vien nut--nho', type: 'button' }, 'Đóng');
  nutDong.addEventListener('click', () => {
    kyDangMo = null;
    xoaKhuChuyenKy();
  });
  dau.appendChild(nutDong);
  khu.appendChild(dau);

  const khung = el('div', { class: 'khung-bang' });
  const bangPhu = el('table', { class: 'bang bang--card bang--chen', id: 'bang-chuyen-ky' });
  bangPhu.appendChild(el('thead'));
  bangPhu.appendChild(el('tbody'));
  khung.appendChild(bangPhu);
  khu.appendChild(khung);

  bang.insertAdjacentElement('afterend', khu);
  cuonXuongCuoi(khu);

  dongDangTai(bangPhu, COT_CHUYEN_KY.length, 'Đang tải chuyến của công ty...');

  // "Chuyến đã cấp cho công ty này": mọi phiếu trong ngày đang xem.
  // Bảng chính chỉ hiện phiếu của ngày nên đây là đúng phạm vi anh hỏi.
  const chuyen = (tt.dong || []).filter(
    (p) => String(p.khach_hang_ten || '') === String(tenKy)
  );

  veBangChuyenKy(bangPhu, chuyen);
  // Bảng vừa có thêm nhiều dòng: đẩy xuống hết khu danh sách chuyến.
  cuonXuongCuoi(khu);
}

/**
 * Đẩy trang xuống hết khu vực vừa hiện (cuối khu, sát footer).
 * Bảng chuyến chỉ đầy sau khi vẽ xong nên gọi lại lần nữa sau khi vẽ.
 */
function cuonXuongCuoi(khu) {
  const cu = () => {
    const duoi = khu.getBoundingClientRect().bottom + window.scrollY;
    window.scrollTo({ top: Math.max(0, duoi - window.innerHeight + 24), behavior: 'smooth' });
  };
  cu();
  // Chờ trình duyệt vẽ xong bảng rồi đẩy lần nữa cho tới hết.
  requestAnimationFrame(() => requestAnimationFrame(cu));
}

function veBangChuyenKy(bang, chuyen) {
  const thead = bang.querySelector('thead');
  const tbody = bang.querySelector('tbody');
  xoaCon(thead);
  xoaCon(tbody);

  const trDau = el('tr');
  for (const c of COT_CHUYEN_KY) trDau.appendChild(el('th', { class: c.giua ? 'giua' : null }, c.nhan));
  thead.appendChild(trDau);

  if (!chuyen.length) {
    dongTrong(bang, COT_CHUYEN_KY.length, 'Công ty này chưa có chuyến nào được ghi nhận.');
    return;
  }

  let tong = 0;
  for (const p of chuyen) {
    if (p.trang_thai !== 'huy') tong += Number(p.luong_xuat || 0);
    const tr = el('tr');
    const cacGiaTri = [
      p.so_phieu || '—',
      p.cong_trinh_ten || '—',
      p.ma_mac || '—',
      soVN(p.luong_xuat) + ' ' + (p.don_vi || 'm3') + (p.trang_thai === 'huy' ? ' (đã hủy)' : ''),
      nhanLoaiBom(p.loai_bom),
      thoiGianCap(p) || '—',
      p.nv_giao_nhan || '—',
      p.trang_thai === 'huy' ? 'Đã hủy' : 'Đã cấp',
    ];
    COT_CHUYEN_KY.forEach((cot, i) => {
      const td = el('td', { class: cot.giua ? 'giua' : null, 'data-label': cot.nhan });
      // Số phiếu: bấm vào là mở trang in của phiếu đó.
      if (i === 0 && p.id) {
        const nut = el('button', {
          class: 'lien-ket-ten',
          type: 'button',
          title: 'In phiếu ' + (p.so_phieu || ''),
        }, String(cacGiaTri[i]));
        nut.addEventListener('click', () => moTrangIn(p.id));
        td.appendChild(nut);
      } else {
        td.textContent = String(cacGiaTri[i]);
      }
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  }

  const tfoot = el('tfoot');
  const trTong = el('tr');
  COT_CHUYEN_KY.forEach((cot, i) => {
    const td = el('td', { class: cot.giua ? 'giua' : null });
    if (i === 1) td.textContent = 'Tổng (' + soVN(chuyen.length) + ' chuyến)';
    if (i === 3) td.textContent = soVN(tong) + ' m3';
    trTong.appendChild(td);
  });
  tfoot.appendChild(trTong);
  bang.appendChild(tfoot);
}

/** Gỡ khu chuyến công ty khỏi trang. */
function xoaKhuChuyenKy() {
  const cu = document.getElementById(tenKhu);
  if (cu) cu.remove();
}

// =====================================================================
// CẬP NHẬT TỨC THÌ
// Nghe thay đổi trên bảng phieu: có thay đổi thì đọc lại sau 0,8 giây.
// =====================================================================
function batDauRealtime() {
  try {
    tt.kenhRealtime = supabase
      .channel('bao-cao-ngay-phieu')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'phieu' },
        () => {
          const nhan = document.getElementById('trang-thai-cap-nhat');
          nhan.textContent = 'Có phiếu vừa thay đổi, đang cập nhật...';

          if (tt.henTaiLai) clearTimeout(tt.henTaiLai);
          tt.henTaiLai = setTimeout(() => taiDuLieu({ imLang: true }), 800);
        }
      )
      // Nghe cả bảng đơn hàng: xóa đơn làm chuyến của nó rời khỏi danh
      // sách làm việc, và trang này phải biết để số liệu không còn lệch.
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'don_hang' },
        () => {
          const nhan = document.getElementById('trang-thai-cap-nhat');
          nhan.textContent = 'Có đơn hàng vừa thay đổi, đang cập nhật...';

          if (tt.henTaiLai) clearTimeout(tt.henTaiLai);
          tt.henTaiLai = setTimeout(() => taiDuLieu({ imLang: true }), 800);
        }
      )
      .subscribe((trangThai) => {
        if (trangThai === 'CHANNEL_ERROR' || trangThai === 'TIMED_OUT') {
          document.getElementById('trang-thai-cap-nhat').textContent =
            'Không nhận được cập nhật tức thì.';
        }
        if (trangThai === 'SUBSCRIBED') {
          // Kết nối lại sau khi mất mạng: đọc lại để không lỡ thay đổi.
          if (tt.daTungSubscribe) taiDuLieu({ imLang: true });
          tt.daTungSubscribe = true;
        }
      });
  } catch {
    document.getElementById('trang-thai-cap-nhat').textContent =
      'Không nhận được cập nhật tức thì.';
  }
}

// =====================================================================
// XUẤT EXCEL (.xlsx) — ĐÚNG SỐ LIỆU ĐANG XEM TRÊN BẢNG
//
// Trước đây file xuất từng phiếu một, bỏ qua ô tìm nhanh, không theo thứ
// tự bảng, thiếu lũy kế tháng/năm và thiếu mergeCells. Bây giờ file lấy
// từ taoRowsBaoCaoNgay() — cùng gomTheoCongTrinh() với bảng màn hình —
// nên từng dòng, thứ tự, tổng, lũy kế và bộ lọc đều khớp bảng đang xem.
//
// Bố cục theo mẫu "BÁO CÁO SẢN XUẤT NHÀ MÁY":
//   dòng 1-3 : tên công ty, tên báo cáo, NGÀY … (kèm LỌC nếu đang tìm)
//   dòng 4   : 10 cột tiêu đề
//   dòng 5.. : mỗi nhóm công ty / công trình một dòng (lũy kế khối lượng)
//   TỔNG CỘNG NGÀY, LŨY KẾ THÁNG, LŨY KẾ NĂM (khớp ba thẻ số liệu trên app)
//   chữ ký: Người lập báo cáo / Giám đốc
// =====================================================================

/** Ten cong ty in o dau bao cao — lay tu js/config.js cho khop moi noi. */

/**
 * Xuat file XLSX cho ngay dang chon — dung du lieu dang xem tren bang
 * (kem o tim nhanh neu co).
 */
async function xuatExcel() {
  if (!tt.daTaiLanDau) {
    baoLoi('Chưa có dữ liệu để xuất.');
    return;
  }

  const ngay = document.getElementById('ngay-bao-cao').value || homNayISO();
  const timKiem = (document.getElementById('loc-tim-kiem').value || '').trim();

  // Cùng nguồn với bảng màn hình: nếu bảng đang trống thì không xuất file trống.
  const { cacNhom } = gomTheoCongTrinh(tt.dong, timKiem);
  if (!cacNhom.length) {
    baoLoi(
      timKiem
        ? 'Không có chuyến nào khớp "' + timKiem + '" trong ngày ' + ngayVN(ngay) + ' để xuất.'
        : 'Ngày ' + ngayVN(ngay) + ' không có chuyến nào để xuất.'
    );
    return;
  }

  const nut = document.getElementById('nut-xuat-excel');
  const traLai = nut.textContent;
  nut.disabled = true;
  nut.textContent = 'Đang xuất...';

  try {
    const file = await dungFileXlsx(ngay, tt.dong, timKiem);
    if (!file) {
      baoLoi('Không có chuyến nào để xuất.');
      return;
    }
    taiXuong(file, 'bao-cao-san-xuat-' + ngay + '.xlsx');
    baoThanhCong(
      'Đã xuất báo cáo ngày ' + ngayVN(ngay) +
      (timKiem ? ' (lọc "' + timKiem + '")' : '') +
      ' — đúng số liệu đang xem. Mở bằng Excel.'
    );
  } catch (err) {
    baoLoi('Không xuất được file: ' + (err?.message || err));
  } finally {
    nut.disabled = false;
    nut.textContent = traLai;
  }
}

/** Dựng file xlsx từ đúng dữ liệu bảng đang xem. Trả null nếu không có dòng. */
async function dungFileXlsx(ngay, cacPhieu, timKiem = '') {
  const phien = layPhien();
  const tenNguoiLap = phien?.profile?.ho_ten || '';

  const kq = taoRowsBaoCaoNgay({
    ngay,
    cacPhieu,
    timKiem,
    tenNguoiLap,
    luyKeThang: tt.luyKeThang,
    luyKeNam: tt.luyKeNam,
  });
  if (!kq.rows.length) return null;

  return taoXlsx({
    rows: kq.rows,
    cotRong: [6, 30, 36, 10, 9, 18, 13, 11, 26, 20],
    tenSheet: 'bao-cao-ngay',
    // Giữ 4 dòng đầu (công ty, tên báo cáo, ngày, tiêu đề cột) khi in nhiều
    // trang; khổ ngang để 10 cột không bị cắt.
    inAp: { tieuDeDen: 4, huong: 'landscape', vuaNgang: 1 },
  });
}

/** Số kiểu Excel: 8.5 -> '8,5', nguyên thì không thập phân. */
function soBang(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return '';
  return String(Math.round(x * 100) / 100);
}

function ngayVNDinhDang(ngay) {
  const [nam, thang, ngayS] = ngay.split('-');
  return ngayS + '/' + thang + '/' + nam;
}

function ngayDong(ngay) {
  const [nam, thang, ngayS] = ngay.split('-');
  return 'NGÀY ' + String(ngayS).padStart(2, '0') + ' THÁNG ' + String(thang).padStart(2, '0') + ' NĂM ' + nam;
}

function thangNam(thang, nam) {
  return String(thang).padStart(2, '0') + '/' + nam;
}

// =====================================================================
// DONG GOI ZIP XLSX TAY (khong thu vien)
// =====================================================================

/** Tao mot phan tu dong don gian. */
function r(cells, extra = {}) {
  return { col: 1, cells, ...extra };
}

/** ten o kieu A1. */
function oA1(row, col) {
  let c = col;
  let s = '';
  while (c > 0) {
    const du = (c - 1) % 26;
    s = String.fromCharCode(65 + du) + s;
    c = Math.floor((c - 1) / 26);
  }
  return s + row;
}

/** ten ten style theo KIEN (giu lai de doi ten style sau nay). */
const TEN_KIEN = {
  1: '',            // thuong
  2: 'dam',         // in dam
  3: 'dam_khung',   // in dam + co khung (tieu de cot)
  4: 'dam_tren',    // in dam + duong ke tren (dong tong)
  5: 'dam_nen',     // in dam + nen xam
  6: 'tieu_de',     // chu to, in dam (ten cong ty, ten bao cao)
  7: 'khung_giua',  // co khung + canh giua (o du lieu)
  8: 'khung_phai',  // co khung + canh phai (o so lieu)
  9: 'nghieng',     // in ngheng, chu nho (chu trong duoi chu ky)
};

/** ten style -> vi tri trong cellXfs (styles.xml, xem dongGoiZipXlsx). */
const STYLE_KIEN = {
  thuong: 0, dam: 1, dam_khung: 2, dam_tren: 3, dam_nen: 4,
  tieu_de: 5, khung_giua: 6, khung_phai: 7, ngheng: 8,
};

/** ten o -> kien so -> style id. */
const STYLE_ID = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 7, 9: 8 };

/** XML an toàn. */
function xmlS(chuoi) {
  return String(chuoi ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Bien mang rows thanh XML sheet. Moi dong la { col, cells, col? }.
 * cell = { col, value, kien, colspan, rowspan }.
 */
function sheetXml(rows) {
  const phan = [];
  let rowSo = 0;

  for (const dong of rows) {
    rowSo += 1;
    const cells = [];
    let cot = dong.col || 1;

    for (const c of dong.cells) {
      const colspan = c.colspan ? ' colspan="' + c.colspan + '"' : '';
      const rowspan = c.rowspan ? ' rowspan="' + c.rowspan + '"' : '';

      const giaTri = String(c.value ?? '');
      const xuongDong = giaTri.includes('\n');

      // Mot cell chi co MOT style trong xlsx. Uu tien:
      //   1) can: 'giua' | 'phai'  -> style co khung + canh do
      //   2) kien                  -> style theo loai o (tieu de, tong, ...)
      // O trong van can style de sheet ke vo, neu khong mat khung.
      let styleId;
      if (c.can === 'giua') styleId = STYLE_KIEN.khung_giua;
      else if (c.can === 'phai') styleId = STYLE_KIEN.khung_phai;
      else if (c.inNgheng) styleId = STYLE_KIEN.nghieng;
      else styleId = STYLE_ID[c.kien] ?? 0;

      if (giaTri === '') {
        cells.push(`<c r="${oA1(rowSo, cot)}" s="${styleId}"${colspan}/>`);
      } else if (!xuongDong && /^-?\d+(\.\d+)?$/.test(giaTri) && giaTri.length < 15) {
        cells.push(`<c r="${oA1(rowSo, cot)}" s="${styleId}"${colspan}><v>${xmlS(giaTri)}</v></c>`);
      } else {
        // WrapText dat trong style; o day tach thanh nhieu <t> cho Excel.
        // Chuong trinh con chi duoc phep CO MOT <t> trong <is>. O co nhieu
        // dong chu (cong trinh \n dia chi) thi xuong dong bang ky tu CR
        // (ascii 13, hien thanh xuong dong trong Excel) trong CUNG mot <t>:
        // dung ca Excel lan openpyxl, khong can run <r> trong <is>.
        const noiDung = giaTri.replace(/\r\n|\n/g, '\r');
        const t = `<t xml:space="preserve">${xmlS(noiDung)}</t>`;
        cells.push(`<c r="${oA1(rowSo, cot)}" s="${styleId}"${colspan} t="inlineStr"><is>${t}</is></c>`);
      }
      cot += c.colspan || 1;
    }

    phan.push(`<row r="${rowSo}">${cells.join('')}</row>`);
  }

  return phan.join('');
}

/** ten file zip: [name, Uint8Array]. */
async function zipXlsx(phanTu) {
  // Dung CompressionStream deflate-raw (co san tren moi trinh duyet moi).
  const nen = async (data) => {
    const cs = new CompressionStream('deflate-raw');
    const stream = new Blob([data]).stream().pipeThrough(cs);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };

  const CRC = (() => {
    const bang = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      bang[n] = c >>> 0;
    }
    return (buf) => {
      let c = 0xffffffff;
      for (let i = 0; i < buf.length; i++) c = bang[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
  })();

  const encoder = new TextEncoder();
  // Gom TẤT CẢ byte vào một mảng trước rồi mới concat — tránh lan truyền
  // toán tử ... qua hàng nghìn phần tử có thể chạm giới hạn stack.
  const doan = [];
  const trungTam = [];
  let offset = 0;

  const ghiU16 = (arr, v) => { arr.push(v & 0xff, (v >>> 8) & 0xff); };
  const ghiU32 = (arr, v) => { arr.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff); };

  for (const [ten, duLieuGoc] of phanTu) {
    const tenByte = encoder.encode(ten);
    const crc = CRC(duLieuGoc);
    const daNen = await nen(duLieuGoc);
    // Neu deflate khong nen duoc (file be hon) thi gui that (phuong thuc 0).
    const dung = daNen.length < duLieuGoc.length ? daNen : duLieuGoc;
    const phuongThuc = daNen.length < duLieuGoc.length ? 8 : 0;

    const localHead = [];
    ghiU32(localHead, 0x04034b50);
    ghiU16(localHead, 20);
    ghiU16(localHead, 0x0800);      // co ten UTF-8
    ghiU16(localHead, phuongThuc);
    ghiU16(localHead, 0); ghiU16(localHead, 0);   // thoi gian
    ghiU32(localHead, crc);
    ghiU32(localHead, dung.length);
    ghiU32(localHead, duLieuGoc.length);
    ghiU16(localHead, tenByte.length);
    ghiU16(localHead, 0);

    doan.push(new Uint8Array(localHead), tenByte, dung);

    const central = [];
    ghiU32(central, 0x02014b50);
    ghiU16(central, 20); ghiU16(central, 20);
    ghiU16(central, 0x0800);
    ghiU16(central, phuongThuc);
    ghiU16(central, 0); ghiU16(central, 0);
    ghiU32(central, crc);
    ghiU32(central, dung.length);
    ghiU32(central, duLieuGoc.length);
    ghiU16(central, tenByte.length);
    ghiU16(central, 0);             // extra len
    ghiU16(central, 0);             // comment len
    ghiU16(central, 0);             // disk number
    ghiU16(central, 0);             // internal attrs
    ghiU32(central, 0);             // external attrs
    ghiU32(central, offset);        // local header offset
    central.push(...tenByte);
    trungTam.push(new Uint8Array(central));

    offset += localHead.length + tenByte.length + dung.length;
  }

  const localArr = Uint8ArrayConcat(doan);
  const trungArr = Uint8ArrayConcat(trungTam);

  const cuoi = [];
  ghiU32(cuoi, 0x06054b50);
  ghiU16(cuoi, 0); ghiU16(cuoi, 0);
  ghiU16(cuoi, phanTu.length); ghiU16(cuoi, phanTu.length);
  ghiU32(cuoi, trungArr.length);
  ghiU32(cuoi, localArr.length);
  ghiU16(cuoi, 0);

  return new Blob([localArr, trungArr, new Uint8Array(cuoi)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/** Gop danh sach Uint8Array thanh mot Uint8Array (an toan voi du lieu lon). */
function Uint8ArrayConcat(danhSach) {
  let tong = 0;
  for (const a of danhSach) tong += a.length;
  const ket = new Uint8Array(tong);
  let o = 0;
  for (const a of danhSach) {
    ket.set(a, o);
    o += a.length;
  }
  return ket;
}

/** Dong goi toan bo file xlsx tu rows. */
async function dongGoiZipXlsx(rows) {
  const xmlDau = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  // Bo khung mong muon: 4 canh + duong cheo.
  const khung = '<border><left style="thin"><color indexed="64"/></left>' +
    '<right style="thin"><color indexed="64"/></right>' +
    '<top style="thin"><color indexed="64"/></top>' +
    '<bottom style="thin"><color indexed="64"/></bottom><diagonal/></border>';
  const khongKhung = '<border><left/><right/><top/><bottom/><diagonal/></border>';
  const chiTren = '<border><left/><right/><top style="thin"><color indexed="64"/></top><bottom/><diagonal/></border>';

  const styles = xmlDau +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="4">' +
    '<font><sz val="11"/><name val="Calibri"/></font>' +                                        // 0 thuong
    '<font><b/><sz val="11"/><name val="Calibri"/></font>' +                                   // 1 dam
    '<font><b/><sz val="14"/><name val="Calibri"/></font>' +                                   // 2 tieu de
    '<font><i/><sz val="10"/><name val="Calibri"/></font>' +                                   // 3 nghieng
    '</fonts>' +
    '<fills count="3">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFEEEEEE"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="3">' + khongKhung + khung + chiTren + '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="9">' +
    // 0 thuong
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    // 1 dam
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    // 2 dam + khung (tieu de cot)
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    // 3 dam + duong ke tren (dong tong)
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1"/>' +
    // 4 dam + nen xam
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    // 5 tieu de: chu 14, dam, giua
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    // 6 co khung + canh giua (o du lieu)
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    // 7 co khung + canh phai (o so lieu)
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">' +
    '<alignment horizontal="right" vertical="center" wrapText="1"/></xf>' +
    // 8 in nghieng, chu nho (chu trong duoi chu ky)
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center"/></xf>' +
    '</cellXfs>' +
    '</styleSheet>';

  // Do rong cot theo noi dung (10 cot: STT, cong ty, cong trinh/dia chi,
  // ma mac, do sut, hang muc, khoi luong, loai bom, thoi gian cap, NV giao nhan).
  const doRong = [6, 30, 36, 10, 9, 18, 13, 11, 26, 20];
  const cotXml = doRong.map((w, i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');

  const sheet = xmlDau +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<cols>' + cotXml + '</cols>' +
    '<sheetData>' + sheetXml(rows) + '</sheetData>' +
    '</worksheet>';

  const encoder = new TextEncoder();
  const phanTu = [
    ['[Content_Types].xml', encoder.encode(xmlDau +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '</Types>')],
    ['_rels/.rels', encoder.encode(xmlDau +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>')],
    ['xl/workbook.xml', encoder.encode(xmlDau +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="ngày.tháng" sheetId="1" r:id="rId1"/></sheets>' +
      '</workbook>')],
    ['xl/_rels/workbook.xml.rels', encoder.encode(xmlDau +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>')],
    ['xl/styles.xml', encoder.encode(styles)],
    ['xl/worksheets/sheet1.xml', encoder.encode(sheet)],
  ];

  return zipXlsx(phanTu);
}
function taiXuong(blob, tenFile) {
  // Web: thẻ <a download> như trước. Trong app: bảng chia sẻ của hệ điều hành.
  void nenTang.taiFile(blob, tenFile);
}

// =====================================================================
// CHẠY
// =====================================================================
khoiDong();
batNutLenDauTrang();
