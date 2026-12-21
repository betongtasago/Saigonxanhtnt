// =====================================================================
// js/trang-du-lieu-chuyen.js
// TRANG DỮ LIỆU CHUYẾN — tổng hợp chuyến của tất cả tài xế nhà máy.
//
// MỖI CHUYẾN LÀ MỘT PHIẾU:
//   Ứng dụng không có bảng "chuyến" riêng. Một phiếu cấp hàng đã chứa đủ
//   dữ liệu của một chuyến (tài xế, số xe, niêm chì, giờ khởi hành, giờ
//   đến, xả bơm, chấm dứt, khối lượng...). Trang này đọc thẳng bảng phieu
//   — CÙNG nguồn với trang in phiếu (docPhieu) — nên số liệu trên trang và
//   trên phiếu in không thể lệch nhau.
//
// QUYỀN: chỉ vai trò xem được tất cả phiếu (quản trị, điều độ, kế toán).
// Với tài xế, RLS chỉ trả phiếu của chính họ, nên trang hiện thông báo và
// ẩn bảng. Quyền thật vẫn nằm ở RLS (sql/05-rls.sql).
// =====================================================================

import { batBuocDangNhap, coQuyen } from './auth.js';
import { dungThanhTren } from './thanh-tren.js';
import { batNutLenDauTrang } from './nut-len-dau.js';
import { supabase } from './supabase-client.js';
import {
  el, xoaCon, baoLoi, baoCanhBao, baoThanhCong, xacNhan, dongTrong, dongDangTai,
  soVN, ngayVN, gioVN, moTrangIn, nutIcon, taoChonXoa,
} from './ui.js';
import { docTatCaDanhMuc, docDanhSachChuyen, xoaPhieu } from './db.js';
import { coDonVuaXoaChuaBiet } from './don-da-xoa.js';

// Cùng giới hạn với trang báo cáo: chạm giới hạn thì nhắc thu hẹp bộ lọc,
// không im lặng cắt bớt chuyến.
const GIOI_HAN_DONG = 2000;

const tt = {
  xem: 'tai-xe',   // tab đang mở: 'tai-xe' | 'chi-tiet'
  dong: [],        // TẤT CẢ chuyến (mọi đơn hàng, không lọc ngày)
  taiXe: [],       // danh mục tài xế của nhà máy
  danhMucXe: [],   // danh mục xe (lấy mã xe theo xe_id của phiếu)
  chiTietLoc: '',  // ô tìm nhanh của tab chi tiết (chữ, theo tài xế / công trình / biển số)
  locXeId: '',     // mã xe đang lọc ở tab chi tiết; '' = tất cả các xe
  dangTai: false,
  kenhRealtime: null,
  henTaiLai: null,
};

const COT = {
  'tai-xe': [
    { nhan: 'Mã tài xế' },
    { nhan: 'Tài xế' },
    // Mã xe và biển số xe: một tài xế chạy nhiều xe thì mỗi xe một dòng.
    { nhan: 'Mã xe', nhieuDong: true },
    { nhan: 'Biển số xe', nhieuDong: true },
    { nhan: 'Số chuyến', phai: true },
    { nhan: 'Lớn', phai: true },
    { nhan: 'Nhỏ', phai: true },
    { nhan: 'Khối lượng', phai: true },
    { nhan: 'BTTD (m3)', phai: true },
    { nhan: 'Tổng km', phai: true },
  ],
  'chi-tiet': [
    { nhan: 'Ngày giao' },
    { nhan: 'Số phiếu' },
    { nhan: 'Mã tài xế' },
    { nhan: 'Tài xế' },
    { nhan: 'Mã xe' },
    { nhan: 'Biển số xe' },
    { nhan: 'Khách hàng' },
    { nhan: 'Công trình' },
    { nhan: 'Mác' },
    { nhan: 'Lượng xuất', phai: true },
    { nhan: 'BTTD (m3)', phai: true },
    { nhan: 'Loại chuyến' },
    { nhan: 'Km', phai: true },
    { nhan: 'Giờ chuyến' },
    { nhan: 'Trạng thái' },
    { nhan: 'Thao tác' },
  ],
};

const TIEU_DE = {
  'tai-xe': 'Tổng hợp theo tài xế',
  'chi-tiet': 'Chi tiết chuyến',
};

// =====================================================================
// KHỞI ĐỘNG
// =====================================================================
async function khoiDong() {
  const phien = await batBuocDangNhap();
  if (!phien) return;

  dungThanhTren();

  if (!coQuyen('xemTatCaPhieu')) {
    document.getElementById('khong-co-quyen').hidden = false;
    document.getElementById('khu-chuyen').hidden = true;
    return;
  }

  ganSuKien();
  await napTaiXe();
  await taiDuLieu();
  batDauRealtime();

  // Quay lại tab (từ trang in, từ tab khác): số liệu có thể đã thay đổi
  // trong lúc đi vắng — tự tải lại thay vì giữ số cũ.
  // coDonVuaXoaChuaBiet() được gọi để dọn danh sách nhắc của những đơn đã
  // xóa lúc trang này bị đóng băng (Realtime không tới được trang đó).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    coDonVuaXoaChuaBiet();
    taiDuLieu();
  });
}

// =====================================================================
// CẬP NHẬT TỨC THÌ
// Nghe thay đổi trên bảng phieu giống trang Báo cáo: có thay đổi thì đọc
// lại sau 0,8 giây. Realtime đã bật ở sql/05-rls.sql; RLS vẫn lọc theo
// quyền nên tài xế không nhận gì từ trang này.
// =====================================================================
function batDauRealtime() {
  try {
    tt.kenhRealtime = supabase
      .channel('du-lieu-chuyen-phieu')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'phieu' },
        () => {
          const nhan = document.getElementById('trang-thai-cap-nhat');
          if (nhan) nhan.textContent = 'Có phiếu vừa thay đổi, đang cập nhật...';

          if (tt.henTaiLai) clearTimeout(tt.henTaiLai);
          tt.henTaiLai = setTimeout(() => taiDuLieu(), 800);
        }
      )
      // NGHE CẢ BẢNG ĐƠN HÀNG. Đây là chỗ thiếu gây ra lỗi "xóa đơn rồi mà
      // dữ liệu chuyến của đơn đó vẫn còn": xóa đơn là thay đổi trên bảng
      // don_hang, không phải trên phieu, nên kênh trên không nhận được gì
      // và trang này giữ nguyên số cũ.
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'don_hang' },
        () => {
          const nhan = document.getElementById('trang-thai-cap-nhat');
          if (nhan) nhan.textContent = 'Có đơn hàng vừa thay đổi, đang cập nhật...';

          if (tt.henTaiLai) clearTimeout(tt.henTaiLai);
          tt.henTaiLai = setTimeout(() => taiDuLieu(), 800);
        }
      )
      .subscribe((trangThai) => {
        // Không báo lỗi to: bảng vẫn dùng được nhờ nút Tải lại.
        if (trangThai === 'CHANNEL_ERROR' || trangThai === 'TIMED_OUT') {
          const nhan = document.getElementById('trang-thai-cap-nhat');
          if (nhan) nhan.textContent = 'Không nhận được cập nhật tức thì.';
        }
      });
  } catch {
    // Realtime lỗi không chặn trang: số liệu vẫn tải bằng nút Tải lại.
  }
}

/** Nạp danh mục tài xế (gồm cả ngừng dùng) cho bảng tổng hợp. */
async function napTaiXe() {
  const kq = await docTatCaDanhMuc({ gomNgungDung: true });
  if (!kq.ok) baoCanhBao('Không tải được danh mục tài xế: ' + kq.loi);
  tt.taiXe = kq.data?.tai_di_xe || [];
  tt.danhMucXe = kq.data?.xe || [];
}

// =====================================================================
// SỰ KIỆN
// =====================================================================
function ganSuKien() {
  // Chọn tab nhớ vào URL: ?tab=tai-xe hoặc ?tab=chi-tiet
  const tabUrl = new URLSearchParams(location.search).get('tab');
  if (tabUrl && COT[tabUrl]) tt.xem = tabUrl;
  for (const t of document.querySelectorAll('#tab-chuyen .tab')) {
    const dangO = t.dataset.xem === tt.xem;
    t.classList.toggle('dang-o', dangO);
    t.setAttribute('aria-selected', dangO ? 'true' : 'false');
  }

  document.getElementById('nut-tai-lai').addEventListener('click', () => taiDuLieu());

  // Bộ lọc theo xe: chỉ hiện ở tab Chi tiết chuyến.
  ganSuKienLocXe();

  // Bộ tích chọn + "Xóa đã chọn" cho tab Chi tiết chuyến.
  khoiTaoChonChuyen();

  for (const nut of document.querySelectorAll('#tab-chuyen .tab')) {
    nut.addEventListener('click', () => {
      tt.xem = nut.dataset.xem;
      for (const t of document.querySelectorAll('#tab-chuyen .tab')) {
        const dangO = t === nut;
        t.classList.toggle('dang-o', dangO);
        t.setAttribute('aria-selected', dangO ? 'true' : 'false');
      }
      veBang();
      // Rời tab Chi tiết chuyến: bỏ nút xóa và mọi lựa chọn đã tích, vì
      // bảng Tổng hợp theo tài xế không xóa được gì.
      if (chonChuyen) chonChuyen.nut.hidden = true;
      // Bộ lọc theo xe chỉ thuộc tab Chi tiết chuyến: ẩn khi rời tab này.
      capNhatHienLocXe();
    });
  }
}

// =====================================================================
// LỌC THEO XE — chỉ tab Chi tiết chuyến
//
// Biển số là khóa của bộ lọc, vì đó chính là giá trị cột "Biển số xe"
// hiển thị trên bảng. Chuyến có thể trỏ xe qua id danh mục, hoặc ghi số
// xe tự do trên phiếu; cả hai đều quy ra một biển số nên vẫn gộp chung
// một xe. Chuyến không ghi biển số nào thì không nằm trong bộ lọc.
// =====================================================================

/** Xe của một phiếu: tra danh mục qua id, không tra được thì lấy số xe
 *  ghi tay trên phiếu. Cùng cách tra với lúc vẽ dòng, nên lọc không bao
 *  giờ lệch với cột đang hiển thị. */
function xeCuaPhieu(p) {
  const trongDanhMuc = p.xe_id ? tt.danhMucXe.find((x) => x.id === p.xe_id) : null;
  const ma = ((trongDanhMuc && trongDanhMuc.ma) || '').trim();
  const bienSo = ((trongDanhMuc && trongDanhMuc.bien_so) || p.so_xe || '').trim();
  return {
    ma: ma,
    bienSo: bienSo,
    // Khóa lọc: biển số viết thường, không phân biệt hoa/thường và dấu cách.
    khoa: bienSo.replace(/\s+/g, ' ').toLowerCase(),
  };
}

/** Danh sách xe cho ô lọc: cộng danh mục xe với xe có mặt trong chuyến,
 *  gộp theo biển số, sắp theo tên để tìm nhanh. */
function danhSachXeLoc() {
  const bang = new Map();

  const them = (ma, bienSo) => {
    const bien = (bienSo || '').trim();
    if (!bien) return;               // không biển số thì không lọc được
    const { khoa } = xeCuaPhieu({ xe_id: null, so_xe: bien });
    const maChuan = (ma || '').trim();
    if (bang.has(khoa)) return;
    bang.set(khoa, {
      id: khoa,
      nhan: maChuan ? maChuan + ' · ' + bien : bien,
    });
  };

  for (const x of tt.danhMucXe) them(x.ma, x.bien_so);
  // Chuyến tham chiếu xe qua id danh mục, hoặc ghi số xe tự do.
  for (const p of tt.dong) {
    const { ma, bienSo } = xeCuaPhieu(p);
    if (bienSo) them(ma, bienSo);
  }

  return [...bang.values()].sort((a, b) => a.nhan.localeCompare(b.nhan, 'vi'));
}

/** Nạp lựa chọn vào ô lọc theo dữ liệu đang có. */
function napLocXe() {
  const o = document.getElementById('o-loc-xe');
  if (!o) return;

  const ds = danhSachXeLoc();
  // Giữ lựa chọn cũ nếu xe đó vẫn còn trong dữ liệu; mất thì về mặc định.
  if (tt.locXeId && !ds.some((x) => x.id === tt.locXeId)) tt.locXeId = '';

  xoaCon(o);
  o.appendChild(el('option', { value: '' }, 'Tất cả các xe'));
  for (const x of ds) o.appendChild(el('option', { value: x.id }, x.nhan));
  o.value = tt.locXeId;
  // Chỉ một xe (hoặc không có) thì việc lọc là vô nghĩa: khóa ô lại.
  o.disabled = ds.length < 2;

  capNhatHienLocXe();
}

/** Hiện/ẩn bộ lọc và nút bỏ lọc theo tab đang mở. */
function capNhatHienLocXe() {
  const khu = document.getElementById('loc-xe');
  if (!khu) return;
  khu.hidden = tt.xem !== 'chi-tiet';

  const nutXoa = document.getElementById('nut-xoa-loc-xe');
  if (nutXoa) nutXoa.hidden = !tt.locXeId;
}

/** Gắn sự kiện cho bộ lọc theo xe. */
function ganSuKienLocXe() {
  const o = document.getElementById('o-loc-xe');
  const nutXoa = document.getElementById('nut-xoa-loc-xe');

  if (o) {
    o.addEventListener('change', () => {
      tt.locXeId = o.value || '';
      capNhatHienLocXe();
      veBang();
    });
  }

  if (nutXoa) {
    nutXoa.addEventListener('click', () => {
      tt.locXeId = '';
      if (o) o.value = '';
      capNhatHienLocXe();
      veBang();
    });
  }
}

/**
 * Bộ tích chọn nhiều dòng ở tab Chi tiết chuyến: ô tích ở đầu mỗi dòng,
 * ô "chọn tất cả" ở đầu cột, và nút "Xóa đã chọn" hiện lên khi có ít nhất
 * một dòng được tích. Chỉ quản trị viên (người có quyền xóa phiếu).
 */
let chonChuyen = null;
function khoiTaoChonChuyen() {
  if (chonChuyen || !coQuyen('xoaTatCa')) return;

  const bang = document.getElementById('bang-chuyen');

  chonChuyen = taoChonXoa({
    bang,
    soCot: COT['chi-tiet'].length,
    tenDonVi: 'so_phieu',
    nhanNut: 'Xóa đã chọn',
    chuNgo: {
      da: 'chuyến',
      so: 'chuyến',
      noiDung:
        'Các phiếu này sẽ bị xóa HẲN khỏi hệ thống, không in lại được và ' +
        'không còn tính vào khối lượng ở Báo cáo. Không thể hoàn tác.',
    },
    chayXoa: async (p) => {
      const kq = await xoaPhieu(p.id);
      return kq.ok;
    },
    sauKhiXoa: async () => {
      await taiDuLieu();
    },
  });

  // Đặt nút ngay trước khung bảng, như các trang danh mục khác.
  const khung = bang.closest('.khung-bang');
  (khung || bang.parentElement).before(chonChuyen.nut);
  (khung || bang.parentElement).before(chonChuyen.nutTatCa);
}

// =====================================================================
// TẢI DỮ LIỆU — TẤT CẢ CHUYẾN CỦA MỌI ĐƠN HÀNG, KHÔNG LỌC NGÀY
// =====================================================================
async function taiDuLieu() {
  if (tt.dangTai) return;
  tt.dangTai = true;

  const bang = document.getElementById('bang-chuyen');
  const nhanCapNhat = document.getElementById('trang-thai-cap-nhat');
  dongDangTai(bang, COT[tt.xem].length, 'Đang tải dữ liệu chuyến...');
  nhanCapNhat.textContent = 'Đang tải...';

  // Không lọc gì: mọi phiếu còn hiệu lực, từ mọi đơn hàng.
  const kq = await docDanhSachChuyen({ gioiHan: GIOI_HAN_DONG });
  tt.dangTai = false;

  if (!kq.ok) {
    dongTrong(bang, COT[tt.xem].length, 'Không tải được dữ liệu chuyến: ' + kq.loi);
    nhanCapNhat.textContent = 'Lỗi tải dữ liệu';
    baoLoi('Không tải được dữ liệu chuyến: ' + kq.loi);
    return;
  }

  tt.dong = kq.data || [];

  const bayGio = new Date();
  const hai = (n) => String(n).padStart(2, '0');
  nhanCapNhat.textContent =
    'Cập nhật lúc ' + `${hai(bayGio.getHours())}:${hai(bayGio.getMinutes())}:${hai(bayGio.getSeconds())}` +
    ' · ' + soVN(tt.dong.length) + ' chuyến (tất cả đơn hàng)';

  if (tt.dong.length >= GIOI_HAN_DONG) {
    baoCanhBao(
      'Đã tải tới giới hạn ' + soVN(GIOI_HAN_DONG) + ' chuyến. Số liệu có thể thiếu phần cũ hơn.'
    );
  }

  veChiSo();
  veBang();
}

// =====================================================================
// BẢNG ĐIỀU KHIỂN — tổng trên TẤT CẢ chuyến của mọi đơn hàng
// =====================================================================
function veChiSo() {
  const hopLe = tt.dong.filter((p) => p.trang_thai !== 'huy');
  const tong = hopLe.reduce((s, p) => s + Number(p.luong_xuat || 0), 0);
  const tongKm = hopLe.reduce((s, p) => s + Number(p.so_km || 0), 0);
  const soKhongKm = hopLe.filter((p) => p.so_km === null || p.so_km === undefined).length;
  const tongBttd = hopLe.reduce((s, p) => s + Number(p.bttd || 0), 0);
  const lon = hopLe.filter((p) => p.loai_chuyen === 'lon').length;
  const nho = hopLe.filter((p) => p.loai_chuyen === 'nho').length;

  document.getElementById('chi-so-so-chuyen').textContent = soVN(hopLe.length);
  document.getElementById('chi-so-khoi-luong').textContent = soVN(tong) + ' m3';
  document.getElementById('chi-so-lon-nho').textContent = soVN(lon) + ' / ' + soVN(nho);
  document.getElementById('chi-so-km').textContent = soVN(tongKm);
  const oKm = document.getElementById('chi-so-km-phu');
  if (oKm) {
    oKm.textContent = soKhongKm
      ? soKhongKm + ' chuyến chưa nhập km'
      : 'tổng km các chuyến đã nhập';
  }
  document.getElementById('chi-so-bttd').textContent = tongBttd ? soVN(tongBttd) + ' m3' : '—';
}

// =====================================================================
// BẢNG
// =====================================================================
function veBang() {
  const cot = COT[tt.xem];
  const bang = document.getElementById('bang-chuyen');
  const thead = bang.querySelector('thead');
  const tbody = bang.querySelector('tbody');
  const tfoot = bang.querySelector('tfoot');

  // Tab Tổng hợp theo tài xế không có gì để xóa; chỉ tab Chi tiết chuyến
  // mới có cột tích chọn và nút "Xóa đã chọn".
  const coChonXoa = tt.xem === 'chi-tiet' && coQuyen('xoaTatCa');

  document.getElementById('tieu-de-bang').textContent = TIEU_DE[tt.xem];

  // Danh mục xe có thể đổi (thêm xe, chuyến mới ghi số xe khác): nạp lại
  // lựa chọn trước khi vẽ để ô lọc luôn khớp dữ liệu đang có.
  if (tt.xem === 'chi-tiet') napLocXe();
  capNhatHienLocXe();

  xoaCon(thead);
  xoaCon(tbody);
  xoaCon(tfoot);

  const trDau = el('tr');
  for (const c of cot) {
    trDau.appendChild(el('th', { class: c.phai ? 'phai' : null }, c.nhan));
  }
  thead.appendChild(trDau);

  const { dong, tongDong } = tt.xem === 'tai-xe' ? dungDongTaiXe() : dungDongChiTiet();

  document.getElementById('so-dong-bang').textContent = soVN(dong.length) + ' dòng';

  // Số dòng sau khi lọc theo xe, hiện ngay cạnh bộ lọc.
  const oSoLoc = document.getElementById('loc-xe-so');
  if (oSoLoc) {
    oSoLoc.textContent = tt.xem === 'chi-tiet' && tt.locXeId
      ? soVN(dong.length) + ' / ' + soVN(tt.dong.length) + ' chuyến'
      : '';
  }

  if (!dong.length) {
    dongTrong(
      bang,
      cot.length + (coChonXoa ? 1 : 0),
      tt.xem === 'tai-xe'
        ? 'Chưa có tài xế nào trong danh mục tài xế.'
        : tt.locXeId
          ? 'Xe này chưa có chuyến nào. Bấm "Bỏ lọc" để xem tất cả.'
          : 'Không có chuyến nào khớp bộ lọc đang chọn.'
    );
    if (coChonXoa && chonChuyen) chonChuyen.sauKhiVeLai();
    return;
  }

  for (const motDong of dong) {
    const tr = el('tr');
    cot.forEach((c, i) => {
      const giaTri = motDong[i];
      const td = el('td', {
        class: (c.phai ? 'phai so' : '') + (c.nhieuDong ? ' o-nhieu-dong' : '') || null,
        'data-label': c.nhan || 'In',
      });
      if (giaTri instanceof Node) td.appendChild(giaTri);
      else td.textContent = giaTri === null || giaTri === undefined ? '' : String(giaTri);
      tr.appendChild(td);
    });
    // Phiếu đã hủy là chứng từ đã thanh lý: không cho tích chọn để xóa.
    if (coChonXoa && chonChuyen) chonChuyen.oChon(tr, motDong._phieu, motDong._phieu?.trang_thai !== 'huy');
    tbody.appendChild(tr);
  }

  if (tongDong) {
    const trTong = el('tr');
    cot.forEach((c, i) => {
      const td = el('td', { class: c.phai ? 'phai so' : null });
      const giaTri = tongDong[i];
      td.textContent = giaTri === null || giaTri === undefined ? '' : String(giaTri);
      trTong.appendChild(td);
    });
    tfoot.appendChild(trTong);
  }

  if (coChonXoa && chonChuyen) chonChuyen.sauKhiVeLai();
}

/** Một dòng cho mỗi tài xế nhà máy; tài xế chưa có chuyến vẫn hiện số 0.
 *  Sắp xếp: nhiều chuyến trước, rồi khối lượng nhiều hơn, rồi theo tên.
 *  Số liệu tính trên TẤT CẢ chuyến đã tải (mọi đơn hàng, mọi ngày). */
function dungDongTaiXe() {
  const nhom = new Map();

  // Gieo sẵn tất cả tài xế đang dùng để bảng tổng hợp có đủ "tất cả tài
  // xế nhà máy", không chỉ người đã có chuyến.
  for (const tx of tt.taiXe) {
    if (tx.active === false) continue;
    nhom.set(tx.id, {
      ma: tx.ma || '',
      ten: tx.ho_ten || '(chưa đặt tên)',
      // Map: bienSo -> maXe ('' khi chưa tra được mã)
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

  // Mã tra danh mục: tài xế theo id, xe theo id và theo biển số.
  const maTaiXeTheoId = new Map(tt.taiXe.map((x) => [x.id, x.ma || '']));
  const maXeTheoId = new Map(tt.danhMucXe.map((x) => [x.id, x.ma || '']));
  const maXeTheoBienSo = new Map(tt.danhMucXe.map((x) => [x.bien_so || '', x.ma || '']));
  const bienSoTheoId = new Map(tt.danhMucXe.map((x) => [x.id, x.bien_so || '']));

  for (const p of tt.dong) {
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
    // Đếm chuyến lớn / nhỏ của tài xế.
    if (p.loai_chuyen === 'lon') g.lon += 1;
    if (p.loai_chuyen === 'nho') g.nho += 1;
    // BTTD nhập theo tài xế khi cấp hàng -> cộng dồn ở đây.
    g.bttd += Number(p.bttd || 0);
    // Cộng km của chuyến vào tài xế (chuyến chưa nhập km tính 0).
    if (p.so_km !== null && p.so_km !== undefined) g.km += Number(p.so_km) || 0;
  }

  const ds = [...nhom.values()].sort(
    (a, b) =>
      b.soChuyen - a.soChuyen ||
      b.khoiLuong - a.khoiLuong ||
      a.ten.localeCompare(b.ten, 'vi')
  );

  let tongChuyen = 0;
  let tongKhoiLuong = 0;
  let tongBttd = 0;
  let tongLon = 0;
  let tongNho = 0;
  let tongKm = 0;
  let donViChung = ds.find((g) => g.donVi)?.donVi || 'm3';

  const dong = ds.map((g) => {
    tongChuyen += g.soChuyen;
    tongKhoiLuong += g.khoiLuong;
    tongBttd += g.bttd || 0;
    tongLon += g.lon || 0;
    tongNho += g.nho || 0;
    tongKm += g.km || 0;
    if (g.donVi && g.donVi !== donViChung) donViChung = '';
    return [
      g.ma || '—',
      g.ten,
      // Mã xe: các mã tra được, gộp một dòng cho bảng gọn.
      [...new Set([...g.xe.values()].filter(Boolean))].join(', ') || '—',
      // Biển số xe: đủ biển số của tài xế, gộp một dòng.
      [...g.xe.keys()].join(', ') || '—',
      soVN(g.soChuyen),
      g.lon || '',
      g.nho || '',
      soVN(g.khoiLuong) + ' ' + (g.donVi || 'm3'),
      g.bttd ? soVN(g.bttd) : '—',
      g.km ? soVN(g.km) : '—',
    ];
  });

  const tongDong = [
    'Tổng ' + soVN(ds.length) + ' tài xế',
    '',
    '',
    '',
    soVN(tongChuyen),
    soVN(tongLon),
    soVN(tongNho),
    soVN(tongKhoiLuong) + (donViChung ? ' ' + donViChung : ''),
    soVN(tongBttd),
    soVN(tongKm),
  ];
  return { dong, tongDong };
}

/** Một dòng cho mỗi chuyến (mỗi phiếu), kèm nút In phiếu. */
function dungDongChiTiet() {
  let tongKhoiLuong = 0;
  let donVi = 'm3';

  // Lọc theo xe: chỉ khi người dùng chọn một xe cụ thể. Thẻ số liệu phía
  // trên và bảng Tổng hợp theo tài xế vẫn tính trên tất cả chuyến.
  const chungTa = tt.locXeId
    ? tt.dong.filter((p) => xeCuaPhieu(p).khoa === tt.locXeId)
    : tt.dong;

  const dong = chungTa.map((p) => {
    if (p.trang_thai !== 'huy') {
      tongKhoiLuong += Number(p.luong_xuat || 0);
      if (p.don_vi) donVi = p.don_vi;
    }

    const mac = (p.ma_mac ? p.ma_mac + ' — ' : '') + (p.mac_be_tong_ten || '');

    // In phiếu mở đúng phiếu này (in-phieu.html?id=...). Trang in đọc cùng
    // bảng phieu với dòng chuyến này, nên bản in luôn khớp dữ liệu chuyến.
    const nutIn = nutIcon('ico-in', 'In phiếu', { them: 'nut--nho' });
    nutIn.addEventListener('click', () => moTrangIn(p.id));

    const nhomNut = el('div', { class: 'hang-nut' });
    nhomNut.appendChild(nutIn);
    if (coQuyen('xoaTatCa')) {
      const nutXoa = nutIcon('ico-xoa', 'Xóa phiếu', { them: 'nut--nho' });
      nutXoa.addEventListener('click', () => xoaPhieuChuyen(p));
      nhomNut.appendChild(nutXoa);
    }

    // Gom 4 mốc giờ vào một ô cho bảng gọn, vẫn đủ dữ liệu chuyến để
    // đối chiếu với phiếu in.
    const mocGio = [
      ['KH', p.gio_khoi_hanh],
      ['Đến', p.gio_den],
      ['Xả bơm', p.gio_xa_bom],
      ['Dứt', p.gio_cham_dut],
    ]
      .filter(([, giaTri]) => gioVN(giaTri))
      .map(([nhan, giaTri]) => nhan + ' ' + gioVN(giaTri))
      .join(' · ');

    // Mã tài xế và mã xe tra theo danh mục qua id đã lưu trên phiếu.
    const maTaiXe = p.tai_xe_id
      ? (tt.taiXe.find((x) => x.id === p.tai_xe_id) || {}).ma || ''
      : '';
    const xe = xeCuaPhieu(p);
    const maXe = xe.maGoc;
    const bienSo = xe.bienSoGoc;

    // _phieu: giữ nguyên bản ghi phiếu của dòng này để bộ tích chọn
    // (xóa hàng loạt) biết dòng nào là phiếu nào. Không hiển thị.
    const mangDong = [
      ngayVN(p.ngay_giao),
      el('span', { class: 'so-don' }, p.so_phieu || '—'),
      maTaiXe || '—',
      p.tai_xe_ten || '—',
      maXe || '—',
      bienSo || '—',
      p.khach_hang_ten || '—',
      p.cong_trinh_ten || '—',
      mac || '—',
      soVN(p.luong_xuat) + ' ' + (p.don_vi || 'm3'),
      p.bttd !== null && p.bttd !== undefined ? soVN(p.bttd) : '—',
      p.loai_chuyen === 'lon' ? 'Lớn' : p.loai_chuyen === 'nho' ? 'Nhỏ' : '—',
      p.so_km !== null && p.so_km !== undefined ? soVN(p.so_km) : '—',
      mocGio || '—',
      nhanTrangThai(p.trang_thai),
      nhomNut,
    ];
    mangDong._phieu = p;
    return mangDong;
  });

  // Số ô phải khớp đúng số cột của COT['chi-tiet']:
  // Tổng | | mã tx | tên tx | mã xe | biển số | KH | CT | Mác | KL | BTTD | Loại | Km | Giờ | Trạng thái | Thao tác
  const tongDong = [
    'Tổng',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    soVN(tongKhoiLuong) + ' ' + donVi,
    soVN(chungTa.reduce((s, p) => s + (p.trang_thai !== 'huy' ? Number(p.bttd) || 0 : 0), 0)),
    '',
    soVN(chungTa.reduce((s, p) => s + (p.trang_thai !== 'huy' ? Number(p.so_km) || 0 : 0), 0)),
    '',
    '',
    '',
  ];
  return { dong, tongDong };
}

function nhanTrangThai(trangThai) {
  const map = {
    nhap: ['nhan-trang-thai--nhap', 'Nháp'],
    chot: ['nhan-trang-thai--chot', 'Đã cấp'],
    huy: ['nhan-trang-thai--huy', 'Đã hủy'],
  };
  const [lop, chu] = map[trangThai] || ['nhan-trang-thai--ngung', trangThai || ''];
  return el('span', { class: 'nhan-trang-thai ' + lop }, chu);
}

/** Xóa hẳn một phiếu (chuyến) ngay trong bảng chi tiết. Chỉ quản trị viên. */
async function xoaPhieuChuyen(p) {
  const dongY = await xacNhan({
    tieuDe: 'Xóa phiếu ' + (p.so_phieu || '') + '?',
    noiDung:
      'Phiếu sẽ bị xóa hẳn khỏi hệ thống và không in lại được. ' +
      'Lịch sử thao tác vẫn giữ bản ghi cũ. Không thể hoàn tác.',
    chuNutDong: 'Xóa phiếu',
    nguyHiem: true,
  });
  if (!dongY) return;

  const kq = await xoaPhieu(p.id);
  if (!kq.ok) {
    baoLoi('Không xóa được phiếu: ' + kq.loi);
    return;
  }

  baoThanhCong('Đã xóa phiếu ' + (p.so_phieu || '') + '.');
  await taiDuLieu();
}

// =====================================================================
// CHẠY
// =====================================================================
khoiDong();
batNutLenDauTrang();

