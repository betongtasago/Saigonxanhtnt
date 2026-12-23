// =====================================================================
// js/trang-in-can-xe.js
// TRANG IN PHIẾU CÂN XE — theo đúng mẫu giấy của công ty.
//
// Nhận id PHIẾU giao trên địa chỉ:  in-can-xe.html?phieu=<uuid>
// (Trang đơn hàng mở địa chỉ này khi bấm "In phiếu cân".)
//
// QUY ĐỔI THEO YÊU CẦU (18/12/2026):
//   - Số phiếu cân = NIÊM CHÌ của chuyến (phieu.niem_chi); không có
//     thì lấy số phiếu.
//   - Số Xe = biển số / số chì ghi trong phiếu (phieu.so_xe).
//   - Giờ cân ra  = giờ cấp hàng (khởi hành) + ngẫu nhiên 1-2 phút; cân vào = 40 phút trước cân ra.
//     (cân vào lùi lại 40 phút so với cân ra)
//     Không có giờ khởi hành -> tính từ thời điểm mở trang.
//     CÙNG MỘT PHIẾU in bao nhiêu lần cũng ra một giờ: Random hóa theo
//     seed là id phiếu, không random sống.
//   - Khối Lượng Hàng = lượng xuất (m3) x mật độ mác (kg/m3), bảng
//     giống tinh_khoi_luong_hang trong sql/26.
//   - Khối Lượng Xe   = bi_xe_kg khai trong Quản trị -> Xe.
//   - Khối Lượng Tổng = Hàng + Xe.
//   - Nếu database đã có phiếu cân lưu (sql/26 tự sinh) thì in đúng
//     số đã lưu, bỏ qua quy ước trên.
// =====================================================================

import { batBuocDangNhap } from './auth.js';
import { docPhieu, docTatCaDanhMuc, docPhieuCuaDonCan } from './db.js';
import { TEN_CONG_TY } from './config.js';
import { ngayVN } from './ui.js';
import { batTuDongIn } from './in-tu-dong.js';
import { nenTang } from './nen-tang.js';

// ---------------------------------------------------------------------
// Mật độ bê tông (kg/m3) — giống hệt tinh_khoi_luong_hang trong sql/26
// ---------------------------------------------------------------------
const MAT_DO_MAC = {
  M50: 2250,
  M75: 2280,
  M100: 2300,
  M150: 2350,
  M200: 2400,
  M250: 2400,
  M300: 2450,
  M350: 2475,
  M400: 2500,
  M450: 2525,
  M500: 2550,
  M550: 2550,
  M600: 2550,
};

function matDoCuaMac(mac) {
  const khoa = String(mac || 'M250').trim().toUpperCase();
  return MAT_DO_MAC[khoa] || 2400;
}

function lamTron3(n) {
  return Math.round(n * 1000) / 1000;
}

// ---------------------------------------------------------------------
// Random có seed: cùng một id phiếu -> cùng một giờ, in lại vẫn y hệt.
// ---------------------------------------------------------------------
function seedTuChuoi(chuoi) {
  let h = 2166136261;
  for (let i = 0; i < chuoi.length; i++) {
    h ^= chuoi.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function randomCoSeed(seed) {
  let s = seed || 1;
  return function () {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;  s >>>= 0;
    return s / 4294967296;
  };
}

/**
 * Giờ cân theo quy ước: ra = cấp hàng + 1-2 phút; vao = ra - 40 phút.
 * nen  = giờ neo (giờ khởi hành của chuyến, hoặc "bây giờ")
 * rng = hàm random có seed
 * -> { vao: 'HH:MM:SS', ra: 'HH:MM:SS' }
 */
function mocThoiCan(nen, rng) {
  // Cân ra = giờ cấp hàng + ngẫu nhiên 1-2 phút (theo yêu cầu 18/12/2026)
  const ra = new Date(nen.getTime() + (1 + Math.floor(rng() * 2)) * 60000);
  // Cân vào = 40 phút trước giờ cân ra
  const vao = new Date(ra.getTime() - 40 * 60000);
  const d = (x) =>
    String(x.getHours()).padStart(2, '0') + ':' +
    String(x.getMinutes()).padStart(2, '0') + ':' +
    String(x.getSeconds()).padStart(2, '0');
  return { vao: d(vao), ra: d(ra) };
}

// ---------------------------------------------------------------------
// Điền chữ vào một ô theo id. Ô không có trên trang thì bỏ qua.
// ---------------------------------------------------------------------
function dat(idO, giaTri) {
  const o = document.getElementById(idO);
  if (!o) return;
  o.textContent = giaTri === null || giaTri === undefined ? '' : String(giaTri);
}

function hienLoi(noiDung) {
  const hop = document.getElementById('thong-bao');
  hop.hidden = false;
  hop.textContent = noiDung;
  document.getElementById('to-in').hidden = true;
  document.getElementById('nut-in').hidden = true;
}

// ---------------------------------------------------------------------
// ĐỌC PHIẾU THEO URL
// ---------------------------------------------------------------------
async function khoiDong() {
  const phien = await batBuocDangNhap();
  if (!phien) return;

  const thamSo = new URLSearchParams(window.location.search);
  const idPhieu = thamSo.get('phieu');

  if (!idPhieu) {
    hienLoi('Thiếu mã phiếu. Mở phiếu từ trang Đơn hàng, khu cấp hàng.');
    return;
  }

  // 1. Phiếu giao (nguồn số liệu chính)
  const kqPhieu = await docPhieu(idPhieu);
  if (!kqPhieu.ok || !kqPhieu.data) {
    hienLoi('Không đọc được phiếu giao: ' + (kqPhieu.loi || 'không thấy phiếu này.'));
    return;
  }
  const phieu = kqPhieu.data;

  // Xe trong danh mục: cần cho bì xe, mã xe và biển số.
  let xeDaChon = null;
  if (phieu.xe_id || phieu.so_xe) {
    const kqXe = await docTatCaDanhMuc({ gomNgungDung: true });
    const dsXe =
      kqXe.ok && kqXe.data && Array.isArray(kqXe.data.xe) ? kqXe.data.xe : [];
    let tim = phieu.xe_id ? dsXe.find((x) => x.id === phieu.xe_id) : null;
    if (!tim && phieu.so_xe) {
      const maPhieu = String(phieu.so_xe).trim().toLowerCase();
      tim = dsXe.find(
        (x) =>
          String(x.bien_so || '').trim().toLowerCase() === maPhieu ||
          (x.ma && String(x.ma).trim().toLowerCase() === maPhieu)
      );
    }
    if (tim) xeDaChon = tim;
  }

  // 2. Phiếu cân đã lưu cho chuyến này (nếu sql/26 đã chạy)
  let canDaLu = null;
  if (phieu.don_hang_id) {
    const kqCan = await docPhieuCuaDonCan(phieu.don_hang_id);
    if (kqCan.ok) {
      canDaLu = (kqCan.data || []).find((c) => c.phieu_id === idPhieu) || null;
    }
  }

  // 3. Bì xe từ danh mục xe đã tra ở trên
  const biXe =
    xeDaChon && xeDaChon.bi_xe_kg !== null && xeDaChon.bi_xe_kg !== undefined
      ? Number(xeDaChon.bi_xe_kg)
      : null;

  vePhieuCan(phieu, canDaLu, biXe, xeDaChon);

  document.getElementById('nut-in').addEventListener('click', moHopThoaiIn);

// ---------------------------------------------------------------------
// Esc = thoát tác vụ: tab này app mở bằng window.open nên đóng được
// bằng window.close (yêu cầu 21/12/2026). Tab mở thẳng bằng địa chỉ
// thì window.close bị trình duyệt từ chối — bỏ qua, không sao.
// Trong app (cùng tab): về trang trước (xem js/nen-tang.js).
// ---------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') nenTang.dongTrangIn();
});

  // Mở kèm ?in=1 thì bật luôn hộp thoại in.
  if (thamSo.get('in') === '1') {
    await moHopThoaiIn();
  } else {
    // Không có ?in=1: xem trước phiếu, hết ~40 giây không ai thao tác gì
    // thì tự mở hộp thoại in (yêu cầu 21/12/2026, js/in-tu-dong.js).
    batTuDongIn(moHopThoaiIn, { nut: 'nut-in' });
  }
}

// =====================================================================
// MỞ HỘP THOẠI IN
// =====================================================================
async function moHopThoaiIn() {
  await new Promise((xong) => requestAnimationFrame(() => requestAnimationFrame(xong)));
  // Web: window.print như trước. Trong app: cầu nối/plugin máy in của vỏ app.
  nenTang.in();
}

// =====================================================================
// VẼ PHIẾU CÂN
// =====================================================================
function vePhieuCan(phieu, canDaLu, biXe, xeDaChon) {
  document.title = 'Phiếu cân chuyến ' + (phieu.so_phieu || '') + ' · TSGTNT';

  dat('ten-cong-ty', TEN_CONG_TY);

  // ---------- Số phiếu: NIÊM CHÌ của chuyến, không có thì số phiếu ----------
  const soPhieuCan =
    (canDaLu && canDaLu.so_can) ||
    (phieu.niem_chi && String(phieu.niem_chi).trim()) ||
    phieu.so_phieu ||
    '......';
  dat('so-phieu', soPhieuCan);

  // ---------- Thông tin ----------
  dat('khach-hang', phieu.khach_hang_ten || '');
  dat('ten-hang', phieu.mac_be_tong_ten || '');
  // "Số Xe :" hiển thị BIỂN SỐ (giống mẫu: 50CD-00927 / 51B-33618)
  dat('so-xe', biBienSo(phieu, xeDaChon));
  dat('ten-kho', (canDaLu && canDaLu.ten_kho) || '');

  // ---------- Thời gian cân ----------
  if (canDaLu) {
    // Đã có bản ghi cân: in đúng giờ đã lưu nếu có, không thì theo quy ước
    const mocCan = mocVaLuu(canDaLu, phieu);
    dat('ngay-can-vao', mocCan.vao);
    dat('ngay-can-ra', mocCan.ra);
  } else {
    const moc = tinhMoc(phieu);
    dat('ngay-can-vao', moc.vao);
    dat('ngay-can-ra', moc.ra);
  }
  dat('loai-can', 'Xuất');

  // ---------- Khối lượng (kg) ----------
  // Khối lượng HÀNG = lượng xuất (m3) x mật độ mác + lệch cân 100-300 kg
  // (yêu cầu 21/12/2026). Mỗi phiếu một lệch cân cố định, seed theo id
  // phiếu: in lại bao nhiêu lần cũng ra cùng một số. Phiếu đã lưu từ máy
  // cân thì giữ số cân thật, không cộng lệch vào.
  const lechCan = 100 + Math.floor(
    randomCoSeed(seedTuChuoi(String(phieu.id || '') + '|kg'))() * 201
  );
  const kgHang = canDaLu
    ? laySo(canDaLu.khoi_luong_hang)
    : lamTron3(
        Number(phieu.luong_xuat || 0) * matDoCuaMac(phieu.mac_be_tong) + lechCan
      );

  const kgXe = canDaLu ? laySo(canDaLu.khoi_luong_xe) : biXe;

  const kgTong = canDaLu
    ? laySo(canDaLu.khoi_luong_tong)
    : kgHang !== null && kgXe !== null
      ? lamTron3(kgHang + kgXe)
      : null;

  // Bo sung: co ban ghi can nhung thieu Tong/Xe -> bu theo quy uoc
  let tong = kgTong;
  let xe = kgXe;
  if (canDaLu) {
    if (xe === null && biXe !== null) xe = biXe;
    if (tong === null && kgHang !== null && xe !== null) tong = lamTron3(kgHang + xe);
  }

  dat('khoi-luong-tong', kg(kgTong, tong));
  dat('khoi-luong-xe', kg(kgXe, xe));
  dat('khoi-luong-hang', kg(kgHang));

  dat('ghi-chu', (canDaLu && canDaLu.ghi_chu) || '');

  document.getElementById('to-in').hidden = false;
}

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------
function laySo(giaTri) {
  return giaTri !== null && giaTri !== undefined ? Number(giaTri) : null;
}

function kg(so, duPhong) {
  const n = so !== null ? so : duPhong;
  // Làm tròn đến kg: 7200.000 -> 7200 kg; 7200.567 -> 7201 kg
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '';
  return Math.round(Number(n)).toLocaleString('en-US') + ' kg';
}

/**
 * Biển số xe: phiếu chỉ lưu mã xe (xe_id), không lưu biển số.
 * Ở trang in không có danh mục để tra, nên tạm lấy chính số xe đã
 * ghi trên phiếu (phieu.so_xe vốn là biển số). Sau này nếu muốn
 * hiện 2 giá trị khác nhau (Số Xe = mã, Biển số = biển) thì bổ sung
 * cột bien_so vào bảng phieu.
 */
function biBienSo(phieu, xeDaChon) {
  if (xeDaChon && xeDaChon.bien_so) return xeDaChon.bien_so;
  return phieu.so_xe || '';
}

/** Neo thời gian: giờ khởi hành của chuyến, không có thì lấy bây giờ. */
function gioKhoiHanhCuaPhieu(phieu) {
  if (phieu.gio_khoi_hanh) {
    const d = new Date(phieu.gio_khoi_hanh);
    if (!Number.isNaN(d.getTime())) return d;
  }
  // Chỉ có ngày giao: ghép với giờ khởi hành HH:MM nếu có trong chuỗi
  if (phieu.gio_khoi_hanh && typeof phieu.gio_khoi_hanh === 'string') {
    const m = String(phieu.gio_khoi_hanh).match(/^(\d{1,2}):(\d{2})/);
    if (m && phieu.ngay_giao) {
      const d = new Date(String(phieu.ngay_giao).slice(0, 10) + 'T00:00:00');
      d.setHours(Number(m[1]), Number(m[2]), 0, 0);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return new Date();
}

/** Tính giờ cân vào/ra theo seed là id + số phiếu -> ổn định khi in lại. */
function tinhMoc(phieu) {
  const rng = randomCoSeed(
    seedTuChuoi(String(phieu.id || '') + '|' + String(phieu.so_phieu || ''))
  );
  const moc = mocThoiCan(gioKhoiHanhCuaPhieu(phieu), rng);
  return {
    vao: ngayCanVN(phieu) + '  ' + moc.vao,
    ra: ngayCanVN(phieu) + '  ' + moc.ra,
  };
}

function ngayCanVN(phieu) {
  return phieu.ngay_giao ? ngayVN(phieu.ngay_giao) : ngayVN(new Date().toISOString());
}

/** Bản ghi cân có giờ lưu (ngay_can_vao/ra) thì ưu tiên in. */
function mocVaLuu(canDaLu, phieu) {
  if (canDaLu.ngay_can_vao) {
    const d = new Date(canDaLu.ngay_can_vao);
    if (!Number.isNaN(d.getTime())) {
      const p = (n) => String(n).padStart(2, '0');
      return {
        vao: ngayVN(canDaLu.ngay_can_vao) + '  ' +
          p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()),
        ra: '',
      };
    }
  }
  return tinhMoc(phieu);
}

// =====================================================================
// CHẠY
// =====================================================================
khoiDong();