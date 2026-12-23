// =====================================================================
// js/trang-don-hang.js
// TRANG ĐƠN HÀNG — nơi lập đơn và CẤP HÀNG cho từng đơn.
//
// Hai mục đơn:
//   * Đơn hàng chính     : kế toán và điều độ lập
//   * Đơn hàng phát sinh : điều độ lập, có thể tạo bản sao từ đơn chính
//
// VÌ SAO GỘP CẤP HÀNG VÀO ĐÂY:
//   Phiếu là chứng từ của MỘT chuyến giao thuộc MỘT đơn. Đứng ngay tại đơn
//   mà lập phiếu thì không phải chọn lại đơn, không điền lại khách hàng và
//   công trình, và không chọn nhầm đơn của công trình khác.
//
// QUYỀN: giao diện chỉ ẩn/hiện nút. Quyền thật nằm ở RLS trong
// sql/09-don-hang.sql và sql/05-rls.sql.
// =====================================================================

import { batBuocDangNhap, coQuyen } from './auth.js';
import { dungThanhTren } from './thanh-tren.js';
import { batNutLenDauTrang } from './nut-len-dau.js';
import { MA_MAY_MAC_DINH } from './config.js';
import { sinhMaMac, maMacHienThi } from './ma-mac.js';
import {
  el, xoaCon, baoLoi, baoThanhCong, baoCanhBao,
  xacNhan, xacNhanNhieuChon, hoiChuoi, dangLuu, soVN, ngayVN, homNayISO,
  hienLoiTruong, xoaLoiTruong, dongTrong, dongDangTai, moTrangIn, moTrangInUrl,
  nutIcon, datNutIcon, themLichSu, taoChonXoa, thamSoUrl,
} from './ui.js';
import { docSo } from './doc-so.js';
import { chupAnhPhieu } from './chup-phieu.js';
import { baoDonVuaXoa } from './don-da-xoa.js';
import {
  docTatCaDanhMuc, docDanhSachDonHang, docPhieuCuaDonHang,
  docPhieuCuaDonCan, mapPhieuCanTheoPhieu,
  taoDonHang, suaDonHang, huyDonHang, taoBanSaoDonHang,
  taoNhanhCongTrinh, soThuTuTiepTheoTuServer, capNhatPhieu,
  xoaDonHang, xoaPhieu,
} from './db.js';
import {
  capSoPhieu, maMayHienTai, dongBoBoDem, themVaoHangDoi, dayHangDoi,
  soPhieuChoGui, dangCoMang,
} from './offline.js';
import { docChuKyDaLuu } from './chu-ky.js';

// ---------------------------------------------------------------------
// Trạng thái trang
// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
// GIU TRANG THAI KHI F5 (yêu cầu 21/12/2026)
//
// Tab đang mở và ngày đang lọc được ghi vào địa chỉ trang
// (don-hang.html?loai=phat_sinh&ngay=2026-12-21) bằng replaceState:
//   - F5 / Ctrl+R tải lại đúng trang đó, đúng tab, đúng ngày đang xem;
//   - replaceState không tạo lịch sử mới nên không sinh thêm nút Back.
// F5 nguyên bản của trình duyệt đã tải lại đúng URL — chỉ cần URL mang
// theo trạng thái nên không cần (và không nên) gọi location.reload().
// ---------------------------------------------------------------------

const LOAI_TAB = ['chinh', 'phat_sinh'];
const MAU_NGAY = /^\d{4}-\d{2}-\d{2}$/;

/** Ghi tab + ngày đang lọc vào địa chỉ trang (không thêm lịch sử). */
function luuTrangThaiVaoUrl() {
  try {
    const thamSo = new URLSearchParams(window.location.search);

    if (LOAI_TAB.includes(trangThai.loai)) thamSo.set('loai', trangThai.loai);
    else thamSo.delete('loai');

    const ngay = (o.locNgayGiao && o.locNgayGiao.value) || '';
    if (MAU_NGAY.test(ngay)) thamSo.set('ngay', ngay);
    else thamSo.delete('ngay');

    const diaChiMoi = window.location.pathname + '?' + thamSo.toString();
    if (diaChiMoi !== window.location.pathname + window.location.search) {
      window.history.replaceState(null, '', diaChiMoi);
    }
  } catch { /* URL lạ / trình duyệt cũ — bỏ qua, không chặn việc đang làm */ }
}

/** Tab hợp lệ trong địa chỉ trang, không có hoặc sai thì null. */
function tabTuUrl() {
  const loai = thamSoUrl('loai');
  return LOAI_TAB.includes(loai) ? loai : null;
}

/** Ngày trong địa chỉ trang, đúng mẫu YYYY-MM-DD, không thì null. */
function ngayTuUrl() {
  const ngay = thamSoUrl('ngay');
  return MAU_NGAY.test(ngay || '') ? ngay : null;
}

const trangThai = {
  loai: 'chinh',   // tab đang mở: 'chinh' | 'phat_sinh'
  dsPhieuCan: [],  // danh sách phiếu cân của đơn đang xem
  donDangCap: null, // đơn đang mở khu cấp hàng
  danhMuc: { khach_hang: [], cong_trinh: [], mac_be_tong: [], tai_di_xe: [], xe: [] },
  dangSua: null,   // đơn đang sửa, null nghĩa là tạo mới
  dangLuu: false,

  // --- Cấp hàng ---
  donDangCap: null,       // đơn đang cấp hàng
  idSapLap: '',           // id phiếu đã sinh nhưng chưa lưu
  soPhieuSapLap: '',      // số phiếu đã cấp nhưng chưa lưu
  daCap: 0,               // tổng lượng đã cấp cho đơn đang mở
  dangSuaPhieu: null,     // phiếu đang sửa, null nghĩa là lập phiếu mới
  phieuMau: null,         // phiếu đang sao chép để cấp xe tiếp theo
  dangLuuPhieu: false,
  daDongBoBoDem: false,   // chỉ hỏi server số thứ tự một lần mỗi lần mở trang
};

const o = {};

const SO_COT_BANG = 10;
const SO_COT_PHIEU = 8;

// Nhãn và câu giải thích cho từng loại đơn
const MO_TA = {
  chinh: {
    tieuDe: 'Đơn hàng chính',
    tenForm: 'Tạo đơn hàng chính',
  },
  phat_sinh: {
    tieuDe: 'Đơn hàng phát sinh',
    tenForm: 'Tạo đơn hàng phát sinh',
  },
};

function gomO() {
  const dsId = [
    'nut-tao-don', 'khong-du-quyen', 'tab-chinh', 'tab-phat-sinh',
    'khu-form', 'tieu-de-form', 'nut-dong-form', 'form-don',
    'khach-hang', 'cong-trinh', 'ds-cong-trinh', 'dia-diem', 'hang-muc', 'ngay-giao',
    'mac-be-tong', 'ma-mac', 'do-sut', 'cap-ben', 'phu-gia', 'don-vi', 'khoi-luong', 'bttd', 'loai-bom', 'nv-giao-nhan', 'ghi-chu',
    'loi-khach-hang', 'loi-cong-trinh', 'loi-ngay-giao', 'loi-khoi-luong',
    'nut-huy-form', 'nut-luu-don',
    'tieu-de-bang', 'trang-thai-loc', 'nut-tai-lai', 'bang-don',
    'form-tim-don', 'loc-ngay-giao', 'nut-xoa-trang',

    'khu-cap-hang', 'cap-hang-so-don', 'cap-hang-tom-tat', 'nut-dong-cap-hang',
    'cap-hang-so-phieu', 'cap-hang-canh-bao', 'form-cap-hang',
    'nut-mo-form-phieu', 'nut-dong-form-phieu',
    'ch-luong-xuat', 'ch-tai-xe', 'ch-so-xe', 'ch-niem-chi',
    'ch-so-km', 'loi-ch-so-km',
    'ch-bttd', 'loi-ch-bttd', 'ch-loai-chuyen',
    'ch-gio-khoi-hanh', 'ch-ghi-chu',
    'ch-anh-chu-ky', 'ch-chua-chu-ky', 'nut-luu-phieu',
    'ch-tong-da-cap', 'bang-phieu-cua-don',
  ];
  for (const ten of dsId) {
    o[ten.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = document.getElementById(ten);
  }
}

/** Người dùng có được lập loại đơn này không (chỉ để ẩn/hiện nút). */
function duocTao(loai) {
  return loai === 'chinh' ? coQuyen('taoDonChinh') : coQuyen('taoDonPhatSinh');
}

// =====================================================================
// KHỞI ĐỘNG
// =====================================================================
async function khoiDong() {
  const phien = await batBuocDangNhap();
  if (!phien) return;

  dungThanhTren();
  gomO();

  if (!coQuyen('xemDonHang')) {
    o.khongDuQuyen.hidden = false;
    o.khuForm.hidden = true;
    o.nutTaoDon.hidden = true;
    // Vẫn cho xem bảng trống với thông báo, không để trang trắng.
    dongTrong(o.bangDon, SO_COT_BANG, 'Bạn không có quyền xem đơn hàng.');
    return;
  }

  await napDanhMuc();
  ganSuKien();
  // Chỉ quản trị (người có nút Xóa đơn) mới cần cột tích chọn.
  if (coQuyen('xoaTatCa')) khoiTaoChonDon();
  // F5 tải lại đúng trang đang xem: lấy tab và ngày lọc từ địa chỉ trang
  // trước khi vẽ bảng (xem luuTrangThaiVaoUrl ở trên).
  const tabTuDiaChi = tabTuUrl();
  if (tabTuDiaChi) trangThai.loai = tabTuDiaChi;
  const ngayTuDiaChi = ngayTuUrl();
  if (ngayTuDiaChi) o.locNgayGiao.value = ngayTuDiaChi;
  // Mặc định lọc theo NGÀY HÔM NAY: mở trang là thấy đơn giao hôm nay.
  // Muốn xem ngày khác, dùng mục "Tìm đơn hàng" phía trên.
  if (!o.locNgayGiao.value) o.locNgayGiao.value = homNayISO();
  capNhatTieuDe();
  await veBang();
  // Phiếu còn kẹt từ lần trước phải tự gửi lại, không bắt người dùng nhớ.
  await dayTonDong();
}

/** Đẩy phiếu tồn đọng từ lần dùng trước lên máy chủ. */
async function dayTonDong() {
  if (!soPhieuChoGui() || !dangCoMang()) return;

  const kq = await dayHangDoi({ maMacDinh: MA_MAY_MAC_DINH });
  if (kq.daGui > 0) {
    baoThanhCong('Đã gửi ' + kq.daGui + ' phiếu còn tồn từ lần trước.');
  } else if (kq.conLai > 0) {
    baoCanhBao('Chưa gửi được ' + kq.conLai + ' phiếu còn tồn: ' + (kq.loi || 'lỗi không rõ'));
  }
}

// =====================================================================
// DANH MỤC
// =====================================================================
async function napDanhMuc() {
  // Lấy CẢ mục đã ngừng dùng: đơn cũ có thể trỏ vào một công trình hay
  // mác đã ngừng. Thiếu nó thì mở đơn cũ ra sửa sẽ mất lựa chọn và
  // không lưu lại được.
  const kq = await docTatCaDanhMuc({ gomNgungDung: true });
  if (!kq.ok) baoLoi('Không tải được danh mục: ' + kq.loi);

  trangThai.danhMuc = kq.data;
  doChon(o.khachHang, kq.data.khach_hang, 'ten', '— Chọn công ty —');
  doChon(o.macBeTong, kq.data.mac_be_tong, 'ten_mac', '— Chọn mác —');

  // Cấp hàng: chỉ chọn tài xế và xe đang dùng.
  doChon(
    o.chTaiXe,
    (kq.data.tai_di_xe || []).filter((x) => x.active !== false),
    'ho_ten',
    '— Chọn tài xế —'
  );
  doChon(
    o.chSoXe,
    (kq.data.xe || []).filter((x) => x.active !== false),
    'bien_so',
    '— Chọn xe —'
  );

  veGoiYCongTrinh();
}

/** Đổ danh sách vào ô chọn. Giữ nguyên lựa chọn đang có nếu còn. */
function doChon(select, ds, cotTen, chuDau) {
  const dangChon = select.value;
  xoaCon(select);
  select.appendChild(el('option', { value: '' }, chuDau));
  for (const muc of ds || []) {
    const ten = muc[cotTen] || '(chưa đặt tên)';
    const nhan = muc.active === false ? ten + ' (ngừng dùng)' : ten;
    select.appendChild(el('option', { value: muc.id }, nhan));
  }
  if (dangChon && (ds || []).some((m) => m.id === dangChon)) select.value = dangChon;
}

/** Gợi ý công trình của công ty đang chọn. */
/**
 * Nạp gợi ý công trình của công ty đang chọn.
 *
 * nhãn hiện kèm ĐỊA CHỈ: một công ty có nhiều địa chỉ đổ bê tông, mỗi
 * địa chỉ một dòng công trình và một số km riêng. Chỉ ghi tên thì các
 * gợi ý trông y hệt nhau, người dùng chọn nhầm địa chỉ và km bị theo sai.
 */
function veGoiYCongTrinh() {
  const khId = o.khachHang.value;
  xoaCon(o.dsCongTrinh);

  const ds = (trangThai.danhMuc.cong_trinh || []).filter(
    (ct) => ct.active !== false && (!khId || ct.khach_hang_id === khId)
  );
  for (const ct of ds) {
    const ten = ct.ten || '';
    const diaChi = String(ct.dia_diem || '').trim();
    // value vẫn là TÊN công trình (ô này là datalist theo tên). Ghi thêm
    // số km vào title để biết địa chỉ nào bao xa mà không phải mở danh mục.
    const km = ct.so_km !== null && ct.so_km !== undefined && ct.so_km !== '' ? soVN(ct.so_km) + ' km' : '';
    const chu = [diaChi, km].filter(Boolean).join(' — ');
    const op = el('option', { value: ten, label: chu ? ten + ' — ' + chu : ten });
    if (chu) op.title = chu;
    o.dsCongTrinh.appendChild(op);
  }
}

/** So tên để tra: bỏ khoảng trắng thừa và không phân biệt hoa thường. */
function chuanHoaTen(chuoi) {
  return String(chuoi || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
}

function timCongTrinhTheoTen(ten) {
  const chuan = chuanHoaTen(ten);
  if (!chuan) return null;
  const ds = trangThai.danhMuc.cong_trinh || [];
  return ds.find((x) => chuanHoaTen(x.ten) === chuan) || null;
}

/**
 * Tìm công trình đúng theo TÊN + ĐỊA CHỈ.
 *
 * why cần có hàm này: một công ty có thể đổ bê tông ở nhiều địa chỉ, và
 * mỗi địa chỉ có số km riêng. Nếu chỉ tra theo tên thì hai địa chỉ sẽ
 * dính vào cùng một dòng danh mục — số km lấy theo địa chỉ sai.
 *
 * Địa chỉ khác nhau thì là MỘT dòng công trình riêng trong danh mục
 * (xem sql/22-km-theo-dia-diem.sql, đã bỏ ràng buộc tên duy nhất).
 *
 * soSan = true: bắt buộc khớp địa chỉ; nếu không có dòng nào khớp địa chỉ
 *   thì coi như chưa có (trả null), để thêm dòng mới cho địa chỉ đó.
 */
function timCongTrinhTheoTenVaDiaChi(ten, diaDiem, { soSan = false } = {}) {
  const chuan = chuanHoaTen(ten);
  if (!chuan) return null;
  const diaChi = chuanHoaTen(diaDiem);
  const ds = trangThai.danhMuc.cong_trinh || [];
  const cungTen = ds.filter((x) => chuanHoaTen(x.ten) === chuan);
  if (!cungTen.length) return null;

  // Có một dòng trùng hẳn tên + địa chỉ: dùng dòng đó.
  if (diaChi) {
    const khop = cungTen.find((x) => chuanHoaTen(x.dia_diem) === diaChi);
    if (khop) return khop;
  } else {
    const trongDiaChi = cungTen.find((x) => !chuanHoaTen(x.dia_diem));
    if (trongDiaChi) return trongDiaChi;
  }

  // Không khớp địa chỉ. soSan: không được lấy tạm dòng khác địa chỉ.
  if (soSan) return null;
  return cungTen[0];
}

function timCongTrinh(id) {
  return (trangThai.danhMuc.cong_trinh || []).find((x) => x.id === id) || null;
}

function timMac(id) {
  return (trangThai.danhMuc.mac_be_tong || []).find((x) => x.id === id) || null;
}

/**
 * Số km chuẩn của công trình thuộc đơn, dạng "12,5" để điền vào ô nhập.
 *
 * Số km áp theo ĐỊA CHỈ công trình, không theo công ty: một công ty có
 * thể đổ bê tông ở nhiều địa chỉ với số km khác nhau. Vì vậy tra theo
 * id công trình trước (chắc chắn đúng), nếu không có id thì tra tiếp
 * TÊN + ĐỊA CHỈ; không bao giờ lấy km của một địa chỉ khác.
 *
 * Trả về chuỗi rỗng nếu công trình / địa chỉ này chưa khai báo km.
 */
function kmCuaCongTrinh(don) {
  if (!don) return '';
  let ct = don.cong_trinh_id ? timCongTrinh(don.cong_trinh_id) : null;
  if (!ct) ct = timCongTrinhTheoTenVaDiaChi(don.cong_trinh_ten || '', don.dia_diem, { soSan: true });
  if (ct && ct.so_km !== null && ct.so_km !== undefined && ct.so_km !== '') {
    return soVN(ct.so_km);
  }
  return '';
}

/**
 * Điền số km vào ô "Số km chuyến" theo ĐÚNG địa chỉ đang chọn.
 *
 * why cần riêng: ô km chỉ có trong khu cấp hàng, và nó phải đi theo địa
 * chỉ công trình chứ không theo công ty. Một công ty nhiều địa chỉ ->
 * nhiều km. Địa chỉ này chưa khai km thì ô để trống, người cấp nhập tay;
 * không lấy km của địa chỉ khác.
 */
function dienKmTheoDiaChi(tenCongTrinh, diaDiem) {
  if (!o.chSoKm) return;
  const ct = timCongTrinhTheoTenVaDiaChi(tenCongTrinh, diaDiem, { soSan: true });
  const co = ct && ct.so_km !== null && ct.so_km !== undefined && ct.so_km !== '';
  o.chSoKm.value = co ? soVN(ct.so_km) : '';
}

/** Đọc ô "Số km chuyến". Rỗng = không có km (hợp lệ); nhập thì phải là số >= 0. */
function docSoKm() {
  const v = o.chSoKm.value.trim();
  if (!v) return { hopLe: true, giaTri: null };
  const n = docSo(v);
  if (!Number.isFinite(n) || n < 0) return { hopLe: false, giaTri: null };
  return { hopLe: true, giaTri: n };
}

/**
 * BTTD của đơn (đơn vị m3). Đơn cũ chưa khai BTTD thì trả rỗng.
 * Dùng làm giá trị mặc định cho từng phiếu cấp hàng.
 */
function bttdCuaDon(don) {
  if (!don || don.bttd === null || don.bttd === undefined || don.bttd === '') return '';
  return soVN(don.bttd);
}

/** Đọc ô "BTTD chuyến". Rỗng hợp lệ; nhập thì phải là số >= 0. */
function docBttd() {
  const v = o.chBttd.value.trim();
  if (!v) return { hopLe: true, giaTri: null };
  const n = docSo(v);
  if (!Number.isFinite(n) || n < 0) return { hopLe: false, giaTri: null };
  return { hopLe: true, giaTri: n };
}

/**
 * TỰ TÍNH loại chuyến theo xe + lượng xuất (không chọn tay).
 *   Xe 10 m3: >= 6 m3  -> lớn, còn lại nhỏ.
 *   Xe  8 m3: >= 3 m3  -> lớn, còn lại nhỏ.
 * Xe khác hoặc thiếu dung tích -> '' (chưa phân loại).
 * Dung tích đọc từ danh mục xe: cong_suat_m3 (khai ở Quản trị → Xe).
 */
function dungTichXe(xeId) {
  const xe = (trangThai.danhMuc.xe || []).find((x) => x.id === xeId);
  const n = Number(xe?.cong_suat_m3);
  // Xe chưa khai dung tích: tạm coi là xe bồn 10 m3 để luôn phân loại
  // được lớn/nhỏ. Khai dung tích cho xe trong Quản trị là hết phần tạm.
  return Number.isFinite(n) && n > 0 ? n : 10;
}

/** Ngưỡng "chuyến lớn" theo dung tích thùng: 10 -> 6 m3; 8 -> 3 m3. */
function nguongChuyenLon(dungTich) {
  if (dungTich >= 9.5) return 6;   // xe bồn 10 m3
  if (dungTich >= 7.5) return 3;   // xe bồn 8 m3
  return dungTich * 0.6;           // dung tích khác: tạm dùng 60%
}

function tuTinhlLoaiChuyen(xeId, luongXuat) {
  if (!xeId) return '';
  const dungTich = dungTichXe(xeId);
  const luong = docSo(luongXuat);
  if (!Number.isFinite(luong) || luong <= 0) return '';
  return luong >= nguongChuyenLon(dungTich) ? 'lon' : 'nho';
}

/** Đặt giá trị ô hiển thị loại chuyến (chỉ đọc, tự tính). */
function capNhatLoaiChuyen(giaTri) {
  // Ô loại chuyến đã bỏ khỏi form; chỉ ghi giá trị vào ô ẩn để phiếu
  // vẫn lưu đúng loại chuyến lớn / nhỏ.
  o.chLoaiChuyen.value = giaTri === 'lon' || giaTri === 'nho' ? giaTri : '';
}

/** Tính lại loại chuyến từ 2 ô đang mở: xe + lượng xuất. */
function tinhLaiLoaiChuyen() {
  capNhatLoaiChuyen(tuTinhlLoaiChuyen(o.chSoXe.value, o.chLuongXuat.value));
}

// =====================================================================
// SỰ KIỆN
// =====================================================================
function ganSuKien() {
  o.tabChinh.addEventListener('click', () => chuyenTab('chinh'));
  o.tabPhatSinh.addEventListener('click', () => chuyenTab('phat_sinh'));

  o.nutTaoDon.addEventListener('click', () => {
    if (o.khuForm.hidden) moForm(null);
    else dongForm();
  });

  o.nutDongForm.addEventListener('click', dongForm);
  o.nutHuyForm.addEventListener('click', dongForm);
  o.formDon.addEventListener('submit', luuDon);

  // Đổi công ty: đổi danh sách gợi ý công trình.
  o.khachHang.addEventListener('change', () => {
    veGoiYCongTrinh();
    xoaLoiTruong('loi-khach-hang');
  });

  // Chọn công trình có sẵn: điền ĐỊA CHỈ của đúng công trình đó.
  //
  // why điền đè: một công ty có nhiều địa chỉ đổ bê tông, mỗi địa chỉ một
  // dòng công trình và một số km riêng. Nếu chỉ điền khi ô đang trống thì
  // chọn địa chỉ thứ hai người dùng vẫn ngồi trên địa chỉ thứ nhất — km
  // theo sai địa chỉ. Chọn công trình nào thì theo công trình đó.
  o.congTrinh.addEventListener('change', () => {
    const ct = timCongTrinhTheoTen(o.congTrinh.value);
    if (ct) o.diaDiem.value = ct.dia_diem || '';
    xoaLoiTruong('loi-cong-trinh');
    // Km theo địa chỉ công trình này: tự điền lại khi chưa lập phiếu.
    if (o.chSoKm) dienKmTheoDiaChi(o.congTrinh.value, o.diaDiem.value);
  });

  // Gõ hoặc đổi địa chỉ: km phải theo đúng địa chỉ đó, không giữ km của
  // địa chỉ khác. Why: một công ty nhiều địa chỉ, mỗi địa chỉ một km.
  o.diaDiem.addEventListener('change', () => {
    if (!o.chSoKm) return;
    dienKmTheoDiaChi(o.congTrinh.value, o.diaDiem.value);
  });

  // Chọn mác: tự điền mã mác, đơn vị.
  // Độ sụt KHÔNG tự điền theo mác — người dùng tự nhập cho từng đơn.
  // Mã mác hiển thị = mác + độ sụt + cấp bền + phụ gia (vd M200S10R28B6),
  // cập nhật lại mỗi lần đổi mác / độ sụt / cấp bền / phụ gia.
  const capNhatMaMacDon = () => {
    const mac = timMac(o.macBeTong.value);
    o.maMac.value = sinhMaMac({
      mac: mac ? mac.ma_mac || '' : '',
      doSut: o.doSut.value,
      capBen: o.capBen.value,
      phuGia: o.phuGia.value,
    }) || (mac ? mac.ma_mac || '' : '');
  };
  o.macBeTong.addEventListener('change', () => {
    const mac = timMac(o.macBeTong.value);
    o.doSut.value = '';
    o.donVi.value = mac ? mac.don_vi || 'm3' : 'm3';
    capNhatMaMacDon();
  });
  for (const el2 of [o.doSut, o.capBen, o.phuGia]) {
    if (el2) el2.addEventListener('input', capNhatMaMacDon);
  }

  o.nutTaiLai.addEventListener('click', veBang);

  // Tìm đơn theo ngày giao (bấm Tìm hoặc Enter).
  o.formTimDon.addEventListener('submit', (suKien) => {
    suKien.preventDefault();
    luuTrangThaiVaoUrl();
    veBang();
  });

  // Xóa trắng: bỏ điều kiện ngày, xem lại mọi ngày của tab đang mở.
  o.nutXoaTrang.addEventListener('click', () => {
    o.locNgayGiao.value = '';
    luuTrangThaiVaoUrl();
    veBang();
  });

  // Thu gọn / hiện mục tìm: tiện khi đang cấp hàng và cần toàn màn hình.
  const khuTim = document.getElementById('khu-tim-don');
  const nutGop = document.getElementById('nut-gop-tim');
  const apDungGop = (gop) => {
    khuTim.classList.toggle('gop', gop);
    nutGop.textContent = gop ? 'Hiện' : 'Thu gọn';
    nutGop.setAttribute('aria-expanded', gop ? 'false' : 'true');
    sessionStorage.setItem('tsgtnt.tim_gop', gop ? '1' : '0');
  };
  apDungGop(sessionStorage.getItem('tsgtnt.tim_gop') === '1');
  nutGop.addEventListener('click', () => apDungGop(!khuTim.classList.contains('gop')));

  // ---------------- Cấp hàng ----------------
  o.nutDongCapHang.addEventListener('click', dongCapHang);
  o.nutMoFormPhieu.addEventListener('click', moFormPhieuMoi);
  o.nutDongFormPhieu.addEventListener('click', dongFormPhieu);
  o.formCapHang.addEventListener('submit', luuPhieuCapHang);

  o.chSoXe.addEventListener('change', () => {
    const xe = (trangThai.danhMuc.xe || []).find((x) => x.id === o.chSoXe.value);
    if (xe?.tai_xe_id) {
      o.chTaiXe.value = xe.tai_xe_id;
      xoaLoiTruong('loi-ch-tai-xe');
    }
    xoaLoiTruong('loi-ch-so-xe');
  });

  o.chLuongXuat.addEventListener('input', tinhLaiLoaiChuyen);
  o.chSoXe.addEventListener('change', tinhLaiLoaiChuyen);
}

// =====================================================================
// ĐỔI TAB
// =====================================================================
async function chuyenTab(loai) {
  if (trangThai.loai === loai) return;
  trangThai.loai = loai;
  dongForm();
  dongCapHang();
  // Đổi tab: bỏ ngày đã chọn, quay về mặc định hôm nay.
  o.locNgayGiao.value = homNayISO();
  capNhatTieuDe();
  luuTrangThaiVaoUrl();
  await veBang();
}

function capNhatTieuDe() {
  const mo = MO_TA[trangThai.loai];

  o.tabChinh.classList.toggle('dang-o', trangThai.loai === 'chinh');
  o.tabPhatSinh.classList.toggle('dang-o', trangThai.loai === 'phat_sinh');
  o.tabChinh.setAttribute('aria-selected', String(trangThai.loai === 'chinh'));
  o.tabPhatSinh.setAttribute('aria-selected', String(trangThai.loai === 'phat_sinh'));

  o.tieuDeBang.textContent = mo.tieuDe;
  o.tieuDeForm.textContent = mo.tenForm;

  // Không có quyền lập loại đơn này thì ẩn nút tạo.
  o.nutTaoDon.hidden = !duocTao(trangThai.loai);
  datNutIcon(
    o.nutTaoDon,
    'ico-them',
    trangThai.loai === 'chinh' ? 'Tạo đơn hàng chính' : 'Tạo đơn phát sinh'
  );
}

// =====================================================================
// FORM ĐƠN HÀNG
// =====================================================================
/** Mở form. don = null để tạo mới, don = một đơn để sửa đơn đó. */
function moForm(don) {
  trangThai.dangSua = don;
  xoaForm();

  if (don) {
    o.khachHang.value = don.khach_hang_id || '';
    veGoiYCongTrinh();
    o.congTrinh.value = don.cong_trinh_ten || '';
    o.diaDiem.value = don.dia_diem || '';
    o.hangMuc.value = don.hang_muc || '';
    o.ngayGiao.value = don.ngay_giao || '';
    o.macBeTong.value = don.mac_be_tong_id || '';
    o.maMac.value = don.ma_mac || '';
    o.doSut.value = don.do_sut || '';
    o.capBen.value = don.cap_ben || '';
    o.phuGia.value = don.phu_gia || '';
    o.donVi.value = don.don_vi || 'm3';
    o.khoiLuong.value = soVN(don.khoi_luong);
    o.bttd.value = don.bttd !== null && don.bttd !== undefined ? soVN(don.bttd) : '';
    o.loaiBom.value = don.loai_bom || '';
    o.nvGiaoNhan.value = don.nv_giao_nhan || '';
    o.ghiChu.value = don.ghi_chu || '';
  } else {
    o.ngayGiao.value = homNayISO();
  }

  o.tieuDeForm.textContent = don
    ? 'Sửa đơn hàng ' + (don.so_don || '')
    : MO_TA[trangThai.loai].tenForm;

  o.khuForm.hidden = false;
  datNutIcon(o.nutTaoDon, 'ico-dong', 'Đóng form');
  o.khuForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  o.khachHang.focus();
}

function dongForm() {
  trangThai.dangSua = null;
  o.khuForm.hidden = true;
  xoaForm();
  capNhatTieuDe();
}

function xoaForm() {
  xoaLoiTruong('loi-khach-hang', 'loi-cong-trinh', 'loi-ngay-giao', 'loi-khoi-luong');
  o.formDon.reset();
}

/** Đọc form thành object để lưu. Tên lấy từ danh mục, không gõ tay. */
function docForm() {
  const khId = o.khachHang.value || '';
  const kh = (trangThai.danhMuc.khach_hang || []).find((x) => x.id === khId) || null;
  const mac = timMac(o.macBeTong.value);
  const tenCongTrinh = o.congTrinh.value.trim();
  // Tra theo TÊN + ĐỊA CHỈ: cùng một công ty có thể có nhiều địa chỉ đổ
  // bê tông, mỗi địa chỉ một dòng công trình và một số km riêng.
  const ctTrung = timCongTrinhTheoTenVaDiaChi(tenCongTrinh, o.diaDiem.value, { soSan: true });

  return {
    khach_hang_id: khId || null,
    khach_hang_ten: kh ? kh.ten || '' : '',
    // Công trình gõ tay: trùng tên có sẵn thì lấy id, chưa có thì để trống id.
    // luuDon sẽ thêm vào danh mục nếu người dùng có quyền.
    cong_trinh_id: ctTrung ? ctTrung.id : null,
    cong_trinh_ten: tenCongTrinh,
    dia_diem: o.diaDiem.value.trim(),
    hang_muc: o.hangMuc.value.trim(),
    ngay_giao: o.ngayGiao.value,
    mac_be_tong_id: o.macBeTong.value || null,
    ma_mac: sinhMaMac({
      mac: mac ? mac.ma_mac || '' : '',
      doSut: o.doSut.value,
      capBen: o.capBen.value,
      phuGia: o.phuGia.value,
    }) || (mac ? mac.ma_mac || '' : ''),
    mac_be_tong_ten: mac ? mac.ten_mac || '' : '',
    do_sut: o.doSut.value.trim(),
    cap_ben: o.capBen.value || '',
    phu_gia: o.phuGia.value || '',
    don_vi: o.donVi.value.trim() || 'm3',
    khoi_luong: docSo(o.khoiLuong.value),
    // BTTD không nhập ở đơn nữa: sửa đơn giữ nguyên BTTD cũ (nếu có).
    bttd: o.bttd.value.trim() === '' ? null : docSo(o.bttd.value),
    loai_bom: o.loaiBom.value || null,
    nv_giao_nhan: o.nvGiaoNhan.value.trim(),
    ghi_chu: o.ghiChu.value.trim(),
  };
}

function kiemTraForm(dl) {
  xoaLoiTruong('loi-khach-hang', 'loi-cong-trinh', 'loi-ngay-giao', 'loi-khoi-luong');
  let hopLe = true;

  if (!dl.khach_hang_id) {
    hienLoiTruong('loi-khach-hang', 'Chọn công ty. Chưa có tên thì tạo ở trang Công ty.');
    hopLe = false;
  }
  if (!dl.cong_trinh_ten) {
    hienLoiTruong('loi-cong-trinh', 'Nhập tên công trình để đơn hàng biết giao cho đâu.');
    hopLe = false;
  }
  if (!dl.ngay_giao) {
    hienLoiTruong('loi-ngay-giao', 'Chọn ngày giao bê tông.');
    hopLe = false;
  }
  const khoiLuong = Number(dl.khoi_luong);
  if (!Number.isFinite(khoiLuong) || khoiLuong <= 0) {
    hienLoiTruong('loi-khoi-luong', 'Nhập số khối lớn hơn 0, ví dụ 120,5.');
    hopLe = false;
  }
  // BTTD không kiểm tra ở đơn nữa: chỉ nhập theo chuyến khi cấp hàng.
  return hopLe;
}

/**
 * Bảo đảm công trình gõ tay có id trong danh mục, ĐÚNG THEO ĐỊA CHỈ.
 * Có id thì cộng dồn của phiếu mới gom đúng nhóm; tên công trình trên
 * phiếu vẫn là tên ghi trên đơn (bản chụp), không đổi theo danh mục.
 *
 * why cần tra theo địa chỉ: một công ty có nhiều địa chỉ đổ bê tông, mỗi
 * địa chỉ một số km riêng. Nếu chỉ tra theo tên thì hai địa chỉ sẽ dùng
 * chung một dòng danh mục và km bị lấy theo địa chỉ sai.
 *
 * Trả về id hoặc null nếu không tạo được (thiếu quyền / lỗi mạng).
 */
async function damBaoCongTrinh(ten, khachHangId, diaDiem) {
  const sach = String(ten || '').trim();
  if (!sach) return null;
  const diaChi = String(diaDiem || '').trim();

  // Đã có dòng đúng tên + địa chỉ này: dùng luôn.
  const co = timCongTrinhTheoTenVaDiaChi(sach, diaChi, { soSan: true });
  if (co && (!khachHangId || !co.khach_hang_id || co.khach_hang_id === khachHangId)) {
    return co.id;
  }
  if (!coQuyen('quanLyDanhMuc')) return null;

  // Cùng tên nhưng KHÁC địa chỉ: tạo thêm một dòng riêng cho địa chỉ này,
  // kèm số km riêng. (sql/22 đã bỏ ràng buộc tên duy nhất nên thêm được.)
  const kq = await taoNhanhCongTrinh({ ten: sach, khachHangId, diaDiem });
  if (!kq.ok) {
    console.error('Không thêm được công trình:', kq.loi);
    return null;
  }
  trangThai.danhMuc.cong_trinh.push(kq.data);
  veGoiYCongTrinh();
  return kq.data.id;
}

async function luuDon(suKien) {
  suKien.preventDefault();
  if (trangThai.dangLuu) return;

  const dl = docForm();
  if (!kiemTraForm(dl)) return;

  trangThai.dangLuu = true;
  const khoiPhuc = dangLuu(o.nutLuuDon, 'Đang lưu...');

  try {
    // Công trình mới: thêm vào danh mục trước để đơn có id công trình.
    if (!dl.cong_trinh_id) {
      dl.cong_trinh_id = await damBaoCongTrinh(dl.cong_trinh_ten, dl.khach_hang_id, dl.dia_diem);
    }

    let kq;
    if (trangThai.dangSua) {
      kq = await suaDonHang(trangThai.dangSua.id, dl);
    } else {
      kq = await taoDonHang({ ...dl, loai: trangThai.loai });
    }

    if (!kq.ok) {
      baoLoi('Không lưu được đơn hàng: ' + kq.loi);
      return;
    }

    const soDon = kq.data?.so_don || '';
    const thongBaoDon = trangThai.dangSua
      ? 'Đã cập nhật đơn ' + soDon + '.'
      : 'Đã tạo đơn ' + soDon + '.';
    themLichSu(thongBaoDon, 'don');
    baoThanhCong(thongBaoDon);

    dongForm();
    await veBang();
  } finally {
    trangThai.dangLuu = false;
    khoiPhuc();
  }
}

// =====================================================================
// BẢNG ĐƠN HÀNG
// =====================================================================
/** Điều kiện lọc bảng đơn: theo NGÀY GIAO do mục tìm chọn. */
function layLocDon() {
  return {
    loai: trangThai.loai,
    ngayGiao: o.locNgayGiao.value || '',
    gioiHan: 300,
  };
}

/** Mô tả ngắn bộ lọc đang bật, hiện trên đầu bảng. */
function moTaLocDon(loc) {
  const phan = [];
  if (loc.ngayGiao) phan.push('ngày giao ' + ngayVN(loc.ngayGiao));
  return phan;
}

// ---------------------------------------------------------------------
// CHỐNG TẢI BẢNG LIÊN TỤC (yêu cầu 21/12/2026)
//
// F5 nhiều lần, bấm Tìm liên tục hay đổi tab nhanh đều sinh nhiều lần
// gọi veBang gần như cùng lúc. Mỗi lần gọi là một truy vấn lên mạng:
// mạng chậm sẽ chồng chất yêu cầu, bảng nháy tới lui và kết quả có thể
// về lộn xộn (câu hỏi chậm hơn trả về sau).
//
// Cách chặn: một lần tải đang chạy thì các lần gọi sau bị bỏ qua.
// Bảng luôn theo điều kiện lọc đang có tại lúc bấm, nên bỏ lần gọi dư
// không làm mất thông tin gì.
// ---------------------------------------------------------------------
let dangVeBang = false;   // có một lần vẽ bảng đang chạy hay không

/** Vẽ bảng đơn hàng; đang có lần vẽ khác chạy thì bỏ qua lần này. */
async function veBang() {
  if (dangVeBang) return;
  dangVeBang = true;
  if (o.nutTaiLai) o.nutTaiLai.disabled = true;

  try {
    return await veBangThat();
  } finally {
    dangVeBang = false;
    if (o.nutTaiLai) o.nutTaiLai.disabled = false;
  }
}

/** Phần vẽ bảng thật — veBang ở trên chỉ là lớp chặn gọi trùng. */
async function veBangThat() {
  const loc = layLocDon();
  const kq = await docDanhSachDonHang(loc);

  const tbody = o.bangDon.querySelector('tbody');

  if (!kq.ok) {
    baoLoi('Không tải được đơn hàng: ' + kq.loi);
    dongTrong(o.bangDon, SO_COT_BANG, 'Không tải được danh sách: ' + kq.loi);
    return;
  }

  const ds = kq.data || [];
  const phanLoc = moTaLocDon(loc);
  xoaCon(tbody);
  chonDon.sauKhiVeLai();

  // Chỉ hiện điều kiện lọc đang bật (nếu có).
  o.trangThaiLoc.textContent =
    (phanLoc.length ? 'Đang lọc: ' + phanLoc.join(', ') + '.' : '') +
    (ds.length >= 300 ? ' Đang hiện 300 đơn gần nhất.' : '');

  if (!ds.length) {
    dongTrong(
      o.bangDon,
      SO_COT_BANG,
      phanLoc.length
        ? 'Không có đơn nào khớp bộ lọc (' + phanLoc.join(', ') + ').'
        : 'Chưa có đơn nào.'
    );
    chonDon.capNhatTatCa();
    return;
  }

  for (const don of ds) {
    const dong = veDong(don);
    // Chỉ dòng hiện nút Xóa (quản trị) mới tích được.
    chonDon.oChon(dong, don, coQuyen('xoaTatCa'));
    tbody.appendChild(dong);
  }
  chonDon.capNhatTatCa();
}

/** Bộ tích chọn nhiều đơn + nút "Xóa đã chọn" của bảng đơn. */
let chonDon = null;
function khoiTaoChonDon() {
  if (chonDon) return; // chỉ tạo một lần
  chonDon = taoChonXoa({
    bang: o.bangDon,
    soCot: SO_COT_BANG,
    tenDonVi: 'so_don',
    chayXoa: async (don) => {
      await xoaDon(don, { khongHoi: true });
      return true;
    },
  });
  chonDon.capNhatSoCot();
  const khung = o.bangDon.closest('.khung-bang');
  (khung || o.bangDon.parentElement).before(chonDon.nut);
  (khung || o.bangDon.parentElement).before(chonDon.nutTatCa);
}

function veDong(don) {
  const tr = el('tr');
  // data-label: nhãn cho từng ô khi màn hình nhỏ hiển thị bảng dạng thẻ.
  const td = (nhan, classThem) => {
    const o = el('td', { 'data-label': nhan });
    if (classThem) o.classList.add(classThem);
    return o;
  };

  const moDuocCapHang = coQuyen('taoPhieu') && don.trang_thai !== 'huy';

  // Số đơn, kèm đơn gốc nếu là đơn phát sinh.
  // Bấm số đơn để cấp hàng cho đơn đó.
  const tdSo = td('Số đơn', 'giua');
  if (moDuocCapHang) {
    const nutSo = el(
      'button',
      { class: 'nut-chu nut-chu--dam', type: 'button', title: 'Cấp hàng cho đơn này' },
      don.so_don || '—'
    );
    nutSo.addEventListener('click', () => moCapHang(don));
    tdSo.appendChild(nutSo);
  } else {
    tdSo.appendChild(el('span', { class: 'so-don' }, don.so_don || '—'));
  }
  if (don.loai === 'phat_sinh' && don.don_goc_so) {
    tdSo.appendChild(el('span', { class: 'nguon-don' }, 'Từ ' + don.don_goc_so));
  }
  tr.appendChild(tdSo);

  const tdNgayGiao = td('Ngày giao', 'giua');
  tdNgayGiao.textContent = ngayVN(don.ngay_giao) || '—';
  tr.appendChild(tdNgayGiao);

  // Tên công ty: cũng bấm được để cấp hàng. Căn lề trái cho dễ đọc.
  const tdCongTy = td('Công ty', 'trai');
  if (moDuocCapHang && don.khach_hang_ten) {
    const nutCongTy = el(
      'button',
      { class: 'nut-chu', type: 'button', title: 'Cấp hàng cho đơn này' },
      don.khach_hang_ten
    );
    nutCongTy.addEventListener('click', () => moCapHang(don));
    tdCongTy.appendChild(nutCongTy);
  } else {
    tdCongTy.textContent = don.khach_hang_ten || '—';
  }
  tr.appendChild(tdCongTy);

  const tdCongTrinh = td('Công trình', 'trai');
  tdCongTrinh.textContent = don.cong_trinh_ten || '—';
  tr.appendChild(tdCongTrinh);

  // Hiện tên mác bê tông; không hiện mã mác ở bảng đơn.
  const tdMac = td('Mác', 'giua');
  tdMac.appendChild(el('div', {}, don.mac_be_tong_ten || '—'));
  tr.appendChild(tdMac);

  const tdDoSut = td('Độ sụt', 'giua');
  tdDoSut.textContent = don.do_sut || '—';
  tr.appendChild(tdDoSut);

  const tdKL = td('Khối lượng', 'giua');
  tdKL.textContent = soVN(don.khoi_luong) + ' ' + (don.don_vi || 'm3');
  tr.appendChild(tdKL);

  // Trạng thái — dùng chung nhãn với phiếu để không phải học bộ màu mới.
  const tdTrangThai = td('Trạng thái', 'giua');
  const daHuy = don.trang_thai === 'huy';
  tdTrangThai.appendChild(
    el(
      'span',
      { class: 'nhan-trang-thai ' + (daHuy ? 'nhan-trang-thai--huy' : 'nhan-trang-thai--nhap') },
      daHuy ? 'Đã hủy' : 'Mới'
    )
  );
  tr.appendChild(tdTrangThai);

  const tdNguoiTao = td('Người lập');
  tdNguoiTao.textContent = don.nguoi_tao_ten || '—';
  tr.appendChild(tdNguoiTao);

  tr.appendChild(veNutHanhDong(don));
  return tr;
}

function veNutHanhDong(don) {
  const td = el('td', { 'data-label': 'Thao tác' });
  const nhom = el('div', { class: 'nut-hang' });
  const conSuaDuoc = don.trang_thai === 'moi';

  // Các nút tác vụ chỉ hiện biểu tượng; rê chuột vào hiện chữ.
  if (coQuyen('taoPhieu') && conSuaDuoc) {
    const nutCap = nutIcon('ico-xe', 'Cấp hàng', { loai: 'nut--chinh', them: 'nut--nho' });
    nutCap.addEventListener('click', () => moCapHang(don));
    nhom.appendChild(nutCap);
  }

  if (conSuaDuoc && duocTao(don.loai)) {
    const nutSua = nutIcon('ico-sua', 'Sửa', { them: 'nut--nho' });
    nutSua.addEventListener('click', () => moForm(don));
    nhom.appendChild(nutSua);

    const nutHuy = nutIcon('ico-huy-don', 'Hủy đơn', { them: 'nut--nho' });
    nutHuy.addEventListener('click', () => huyDon(don));
    nhom.appendChild(nutHuy);
  }

  // Chỉ đơn CHÍNH mới có nút bản sao: mở hộp thoại chọn 1 trong 2 kiểu.
  if (conSuaDuoc && don.loai === 'chinh' && coQuyen('taoDonPhatSinh')) {
    const nutSaoChep = nutIcon('ico-chep', 'Bản sao', { them: 'nut--nho' });
    nutSaoChep.addEventListener('click', () => chonKieuBanSao(don));
    nhom.appendChild(nutSaoChep);
  }

  // Quản trị viên được xóa hẳn đơn.
  if (coQuyen('xoaTatCa')) {
    const nutXoa = nutIcon('ico-xoa', 'Xóa đơn', { them: 'nut--nho' });
    nutXoa.addEventListener('click', () => xoaDon(don));
    nhom.appendChild(nutXoa);
  }

  // Nút in phiếu cân: chỉ hiện khi đơn đã có phiếu cân (từ trigger tự động)
  if (don.trang_thai !== 'moi' && don.can_xe && don.can_xe.length > 0) {
    const can = don.can_xe[0];
    if (can) {
      const nutInCan = nutIcon('ico-in', 'In phiếu cân', { them: 'nut--nho' });
      nutInCan.addEventListener('click', () => moTrangInCan(can.id));
      nhom.appendChild(nutInCan);
    }
  }

  td.appendChild(nhom);
  return td;
}

// =====================================================================
// HÀNH ĐỘNG TRÊN MỘT ĐƠN
// =====================================================================

/**
 * Bấm nút Bản sao trên một đơn chính: hỏi trước dùng kiểu nào.
 *   1. Bản sao đơn chính — tạo đơn CHÍNH mới giống hệt (DH số mới).
 *   2. Bản sao qua đơn phát sinh — tạo đơn phát sinh (PS số mới) từ đơn này.
 */
async function chonKieuBanSao(don) {
  const luaChon = await xacNhanNhieuChon({
    tieuDe: 'Bản sao đơn ' + (don.so_don || ''),
    cacLuaChon: [
      {
        ma: 'chinh',
        nhan: 'Bản sao đơn chính',
        moTa: 'Tạo đơn chính mới giống hệt đơn này, số DH riêng. ' +
             'Dùng khi phải lập lại đơn cùng thông tin.',
      },
      {
        ma: 'phat_sinh',
        nhan: 'Bản sao qua đơn phát sinh',
        moTa: 'Tạo đơn phát sinh mới từ đơn này, số PS riêng, có ghi ' +
             'chú thích lấy từ đơn nào. Sửa lại khối lượng cho đúng thực tế.',
      },
    ],
    macDinh: 'chinh',
  });
  if (luaChon === 'chinh') return saoChepThanhDonChinh(don);
  if (luaChon === 'phat_sinh') return saoChep(don);
  return null;
}

/** Tạo bản sao của một đơn chính thành đơn CHÍNH mới (loại 'chinh'). */
async function saoChepThanhDonChinh(don) {
  const dongY = await xacNhan({
    tieuDe: 'Tạo bản sao đơn ' + (don.so_don || ''),
    noiDung:
      'Đơn chính mới giữ nguyên công ty, công trình, mác và khối lượng, ' +
      'có số DH riêng. Sau khi tạo, bạn sửa lại nội dung cho đúng.',
    chuNutDong: 'Tạo bản sao',
  });
  if (!dongY) return;

  // Chép các cột dùng chung của đơn chính. Số đơn và người lập do
  // database cấp, không chép. don_goc_id cố ý không chép: đơn mới là
  // đơn gốc của chính nó, không phải đơn con của đơn này.
  const duLieu = {
    loai: 'chinh',
    khach_hang_id: don.khach_hang_id,
    khach_hang_ten: don.khach_hang_ten,
    cong_trinh_id: don.cong_trinh_id,
    cong_trinh_ten: don.cong_trinh_ten,
    dia_diem: don.dia_diem,
    hang_muc: don.hang_muc,
    ngay_giao: don.ngay_giao,
    mac_be_tong_id: don.mac_be_tong_id,
    ma_mac: don.ma_mac,
    mac_be_tong_ten: don.mac_be_tong_ten,
    do_sut: don.do_sut,
    don_vi: don.don_vi,
    cap_ben: don.cap_ben,
    phu_gia: don.phu_gia,
    khoi_luong: don.khoi_luong,
    ghi_chu: don.ghi_chu,
  };

  const kq = await taoDonHang(duLieu);
  if (!kq.ok) {
    baoLoi('Không tạo được bản sao đơn chính: ' + kq.loi);
    return;
  }

  const thongBao =
    'Đã tạo bản sao đơn chính ' + (kq.data?.so_don || '') + ' từ đơn ' + (don.so_don || '') + '.';
  themLichSu(thongBao, 'don');
  baoThanhCong(thongBao);

  await veBang();
}

/** Tạo bản sao từ đơn chính sang đơn phát sinh. */
async function saoChep(don) {
  const dongY = await xacNhan({
    tieuDe: 'Tạo bản sao từ đơn ' + (don.so_don || ''),
    noiDung:
      'Đơn phát sinh mới giữ nguyên công ty, công trình, mác và khối lượng. ' +
      'Đơn mới có số riêng. Sau khi tạo, bạn sửa lại khối lượng cho đúng thực tế.',
    chuNutDong: 'Tạo bản sao',
  });
  if (!dongY) return;

  const kq = await taoBanSaoDonHang(don.id);
  if (!kq.ok) {
    baoLoi('Không tạo được đơn phát sinh: ' + kq.loi);
    return;
  }

  const thongBaoPhatSinh =
    'Đã tạo đơn phát sinh ' + (kq.data?.so_don || '') + ' từ đơn ' + (don.so_don || '') + '.';
  themLichSu(thongBaoPhatSinh, 'don');
  baoThanhCong(thongBaoPhatSinh);

  // Mở luôn mục Đơn hàng phát sinh để người dùng thấy đơn vừa tạo.
  if (trangThai.loai !== 'phat_sinh') {
    await chuyenTab('phat_sinh');
  } else {
    await veBang();
  }
}

/** Hủy đơn: không xóa, chỉ đổi trạng thái và ghi lý do. */
async function huyDon(don) {
  const lyDo = await hoiChuoi({
    tieuDe: 'Hủy đơn ' + (don.so_don || ''),
    nhan: 'Lý do hủy',
    goiY: 'Ví dụ: khách đổi ngày giao',
    batBuoc: true,
    chuNutDong: 'Hủy đơn',
  });
  if (lyDo === null) return;

  const kq = await huyDonHang(don.id, lyDo);
  if (!kq.ok) {
    baoLoi('Không hủy được đơn: ' + kq.loi);
    return;
  }

  themLichSu('Đã hủy đơn ' + (don.so_don || '') + '.', 'don');
  baoThanhCong('Đã hủy đơn ' + (don.so_don || '') + '.');

  // Đang mở form sửa chính đơn vừa hủy thì đóng form: không lưu tiếp được.
  if (trangThai.dangSua && trangThai.dangSua.id === don.id) dongForm();
  if (trangThai.donDangCap && trangThai.donDangCap.id === don.id) dongCapHang();

  await veBang();
}

/**
 * XÓA MỘT ĐƠN = XÓA LUÔN CÁC CHUYẾN CỦA ĐƠN ĐÓ.
 *
 * TRƯỚC ĐÂY app hỏi người dùng "chỉ xóa đơn, giữ chuyến" hay "xóa luôn
 * chuyến". Chọn cách thứ nhất để lại chuyến của một đơn đã biến khỏi danh
 * sách: chúng vẫn hiện trong Dữ liệu chuyến, vẫn cộng vào khối lượng Báo
 * cáo, mà không còn tìm được đơn nào — chuyến mồ côi. Không phải chuyện
 * người dùng muốn, nên bỏ hết lựa chọn: xóa đơn là xóa luôn chuyến.
 *
 * THỨ TỰ QUAN TRỌNG: xóa CHUYẾN trước, rồi mới xóa đơn. Đảo lại thì
 *don_hang_id của phiếu bị đặt thành null (khóa ngoại on delete set null
 *trong sql/10-phieu-don-hang.sql) và chuyến thành mồ côi đúng cái mình
 *vừa tránh.
 *
 * ĐƠN được đánh dấu đã xóa (trang_thai = 'xoa'), không xóa hẳn: đơn còn
 * khôi phục được trong Lịch sử thao tác, còn chuyến đã xóa thì không —
 * nên nói rõ điều đó ngay trong hộp thoại xác nhận.
 *
 * { khongHoi: true } — xóa hàng loạt: bộ tích chọn đã hỏi rồi.
 */
async function xoaDon(don, { khongHoi = false } = {}) {
  // Đọc danh sách chuyến TRƯỚC, để nói đúng con số trong hộp thoại.
  const kqChuyen = await docPhieuCuaDonHang(don.id);
  const dsChuyen = kqChuyen.ok ? (kqChuyen.data || []) : [];
  const soChuyen = dsChuyen.length;

  if (!khongHoi) {
    const dongY = await xacNhan({
      tieuDe: 'Xóa đơn ' + (don.so_don || '') + '?',
      noiDung: soChuyen
        ? 'Đơn này đã cấp ' + soVN(soChuyen) + ' chuyến. Xóa đơn sẽ XÓA LUÔN ' +
          soVN(soChuyen) + ' chuyến đó: chúng biến khỏi Dữ liệu chuyến và Báo cáo, ' +
          'không in lại được. ' +
          'ĐƠN khôi phục được trong Lịch sử thao tác, nhưng các chuyến đã xóa thì KHÔNG khôi phục lại được.'
        : 'Đơn chưa có chuyến nào, nên không có dữ liệu nào bị mất.',
      chuNutDong: soChuyen ? 'Tôi hiểu, xóa cả chuyến' : 'Xóa đơn',
      nguyHiem: true,
    });
    if (!dongY) return;
  }

  // --- 1. Xóa các chuyến của đơn, theo đúng thứ tự đã cấp ---
  let daXoaChuyen = 0;
  for (const p of dsChuyen) {
    const kq = await xoaPhieu(p.id);
    if (kq.ok) daXoaChuyen += 1;
    else break; // không xóa được cái đầu thì dừng, khỏi để nửa vời
  }
  if (dsChuyen.length && daXoaChuyen < dsChuyen.length) {
    // Chỉ xóa được một phần: đơn vẫn còn đó, kèm phần chuyến còn lại.
    // Báo rõ con số để người dùng bấm lại mà xóa nốt, khỏi để chuyến
    // treo một nửa rồi tưởng mọi thứ đã xong.
    baoLoi(
      'Đã xóa ' + soVN(daXoaChuyen) + '/' + soVN(dsChuyen) + ' chuyến của đơn ' + (don.so_don || '') + ', '
      + 'nhưng phải dừng ở đây (có thể thiếu quyền xóa phiếu). Đơn chưa bị xóa. '
      + 'Bấm xóa lại để xử lý phần còn lại.'
    );
    await veBang();
    return;
  }

  // --- 2. Đơn: đánh dấu đã xóa (khôi phục được trong Lịch sử) ---
  const kqDon = await xoaDonHang(don.id);
  if (!kqDon.ok) {
    baoLoi(
      daXoaChuyen
        ? 'Đã xóa ' + soVN(daXoaChuyen) + ' chuyến nhưng không đánh dấu được đơn đã xóa: ' + kqDon.loi
        : 'Không xóa được đơn: ' + kqDon.loi
    );
    await veBang();
    return;
  }

  themLichSu(
    daXoaChuyen
      ? 'Đã xóa đơn ' + (don.so_don || '') + ' kèm ' + soVN(daXoaChuyen) + ' chuyến.'
      : 'Đã xóa đơn ' + (don.so_don || '') + ' (không có chuyến).',
    'don'
  );

  // Dữ liệu chuyến / Báo cáo đang mở ở tab khác phải đọc lại: chuyến vừa
  // biến, số liệu của nó không được còn treo như thuộc một đơn đang làm việc.
  baoDonVuaXoa(don.id);

  baoThanhCong(
    daXoaChuyen
      ? 'Đã xóa đơn ' + (don.so_don || '') + ' và ' + soVN(daXoaChuyen) + ' chuyến.'
      : 'Đã xóa đơn ' + (don.so_don || '') + '.',
  );

  if (trangThai.dangSua?.id === don.id) dongForm();
  if (trangThai.donDangCap?.id === don.id) dongCapHang();
  await veBang();
}

// =====================================================================
// CẤP HÀNG CHO MỘT ĐƠN
// =====================================================================

/** Mở khu cấp hàng cho một đơn. */
async function moCapHang(don) {
  if (!coQuyen('taoPhieu')) {
    baoLoi('Bạn không có quyền lập phiếu. Chỉ quản trị viên và điều độ được cấp hàng.');
    return;
  }
  if (don.trang_thai === 'huy') {
    baoLoi('Đơn này đã hủy, không cấp hàng được.');
    return;
  }

  trangThai.donDangCap = don;
  trangThai.daCap = 0;   // tổng cũ của đơn khác, xóa trước khi tải lại
  o.capHangSoDon.textContent = don.so_don || '';

  // Quản trị: bật cột tích chọn phiếu + nút "Xóa đã chọn" cho bảng phiếu.
  if (coQuyen('xoaTatCa')) khoiTaoChonPhieu();

  o.khuCapHang.hidden = false;
  // Đang cấp hàng thì mục tìm đơn không hiện ra trang (khu tìm ở ngay
  // dưới khu cấp hàng, để vậy vừa mất chỗ vừa gây nhầm).
  anKhuTim(true);
  // Khu cấp hàng chỉ hiện danh sách phiếu của đơn; form lập phiếu ẩn đi,
  // chỉ mở khi bấm Thêm phiếu / Sao chép / Sửa.
  o.formCapHang.hidden = true;
  lamMoiFormCapHang();
  capNhatKhungChuKy();

  await capSoMoiNeuCan();
  await vePhieuCuaDon(don);

  o.khuCapHang.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function dongCapHang() {
  trangThai.donDangCap = null;
  o.formCapHang.hidden = true;
  o.khuCapHang.hidden = true;
  // Hết cấp hàng: mục tìm hiện lại.
  anKhuTim(false);
}

/** Ẩn / hiện khu "Tìm đơn hàng" khi mở, đóng khu cấp hàng. */
function anKhuTim(an) {
  document.getElementById('khu-tim-don')?.classList.toggle('an-khi-cap-hang', an);
}

/** Hiện chữ ký đã cài ở trang Quản trị (hoặc nhắc cài nếu chưa có). */
function capNhatKhungChuKy() {
  const anh = docChuKyDaLuu();
  if (anh) o.chAnhChuKy.src = anh;
  else o.chAnhChuKy.removeAttribute('src');
  o.chAnhChuKy.hidden = !anh;
  o.chChuaChuKy.hidden = !!anh;
}

function lamMoiFormCapHang() {
  xoaLoiTruong(
    'loi-ch-luong-xuat', 'loi-ch-tai-xe', 'loi-ch-so-xe',
    'loi-ch-so-km'
  );
  o.formCapHang.reset();
  trangThai.dangSuaPhieu = null;
  trangThai.phieuMau = null;
  veTomTatCapHang();
  veCanhBaoCapHang();
}

/** Hiện form lập/sửa phiếu và cuộn tới nó. */
function hienFormPhieu() {
  capNhatKhungChuKy();
  o.formCapHang.hidden = false;
  o.formCapHang.scrollIntoView({ behavior: 'smooth', block: 'start' });
  o.chLuongXuat.focus();
}

/** Đóng form lập/sửa phiếu, trả khu cấp hàng về chỉ còn danh sách phiếu. */
function dongFormPhieu() {
  o.formCapHang.hidden = true;
  lamMoiFormCapHang();
}

/** Mở form lập phiếu trống cho đơn đang cấp hàng. */
async function moFormPhieuMoi() {
  const don = trangThai.donDangCap;
  if (!don || don.trang_thai === 'huy') return;
  lamMoiFormCapHang();
  await capSoMoiNeuCan();
  // Tự điền số km từ danh mục công trình; người cấp vẫn sửa được.
  const km = kmCuaCongTrinh(don);
  o.chSoKm.value = km;
  // BTTD chuyến: tự điền từ BTTD khai trong đơn (m3), sửa được theo tài xế.
  const bt = bttdCuaDon(don);
  o.chBttd.value = bt;
  // Loại chuyến: để trống lúc mở form mới; tự tính khi chọn xe + nhập lượng.
  capNhatLoaiChuyen('');
  hienFormPhieu();
}

/** '2026-12-17T01:30:00Z' -> '08:30' (giờ máy) để điền vào ô giờ. */
function gioInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hai = (n) => String(n).padStart(2, '0');
  return hai(d.getHours()) + ':' + hai(d.getMinutes());
}

/** Mở form với dữ liệu của một phiếu đã tạo để chỉnh sửa. */
function suaPhieuCapHang(p, don) {
  if (!don || don.trang_thai === 'huy') return;
  // Quản trị viên sửa được cả phiếu đã hủy; người khác thì không.
  if (p.trang_thai === 'huy' && !coQuyen('suaPhieuDaChot')) return;

  lamMoiFormCapHang();
  trangThai.dangSuaPhieu = p;

  if (p.tai_xe_id && [...o.chTaiXe.options].some((op) => op.value === p.tai_xe_id)) {
    o.chTaiXe.value = p.tai_xe_id;
  }
  if (p.xe_id && [...o.chSoXe.options].some((op) => op.value === p.xe_id)) {
    o.chSoXe.value = p.xe_id;
  }
  o.chLuongXuat.value = p.luong_xuat ? soVN(p.luong_xuat) : '';
  o.chNiemChi.value = p.niem_chi || '';
  o.chSoKm.value = p.so_km !== null && p.so_km !== undefined
    ? soVN(p.so_km)
    : kmCuaCongTrinh(don);
  // BTTD của phiếu; phiếu cũ chưa có thì lấy BTTD của đơn.
  o.chBttd.value = p.bttd !== null && p.bttd !== undefined
    ? soVN(p.bttd)
    : bttdCuaDon(don);
  // Loại chuyến: phiếu cũ đã lưu thì giữ bản ghi, chưa có thì tự tính lại
  // từ xe + lượng xuất đang mở.
  capNhatLoaiChuyen(p.loai_chuyen || tuTinhlLoaiChuyen(o.chSoXe.value, o.chLuongXuat.value));
  o.chGioKhoiHanh.value = gioInput(p.gio_khoi_hanh);
  // Giờ đến / xả bơm / chấm dứt không nhập ở đây nữa: sửa phiếu vẫn giữ
  // nguyên các mốc đã lưu trên phiếu, không ghi đè.
  o.chGhiChu.value = p.ghi_chu || '';
  o.capHangSoPhieu.textContent = p.so_phieu || '—';

  hienFormPhieu();
}

/** Tóm tắt đơn đang cấp hàng: khách hàng, công trình, mác, khối lượng đặt. */
function veTomTatCapHang() {
  const don = trangThai.donDangCap;
  if (!don) return;

  xoaCon(o.capHangTomTat);
  const dong = [
    ['Công ty', don.khach_hang_ten],
    ['Công trình', don.cong_trinh_ten],
    ['Địa chỉ', don.dia_diem],
    ['Hạng mục', don.hang_muc],
    ['Ngày giao', ngayVN(don.ngay_giao)],
    ['Mác', (don.ma_mac ? don.ma_mac + ' — ' : '') + (don.mac_be_tong_ten || '')],
    ['Khối lượng đặt', soVN(don.khoi_luong) + ' ' + (don.don_vi || 'm3')],
  ];

  for (const [nhan, giaTri] of dong) {
    if (!giaTri) continue;
    const phan = el('span', { class: 'cap-hang-tom-tat__muc' });
    phan.appendChild(el('span', { class: 'cap-hang-tom-tat__nhan' }, nhan + ': '));
    phan.appendChild(document.createTextNode(String(giaTri)));
    o.capHangTomTat.appendChild(phan);
  }
}

/** Băng cảnh báo: còn phiếu chờ gửi, hoặc đang mất mạng. */
function veCanhBaoCapHang() {
  const soCho = soPhieuChoGui();
  const coMang = dangCoMang();

  if (!coMang) {
    o.capHangCanhBao.hidden = false;
    o.capHangCanhBao.textContent =
      'Mất mạng. Phiếu vẫn lưu được trên máy và tự gửi khi có mạng.' +
      (soCho ? ' Đang có ' + soCho + ' phiếu chờ gửi.' : '');
    return;
  }
  if (soCho > 0) {
    o.capHangCanhBao.hidden = false;
    o.capHangCanhBao.textContent = 'Còn ' + soCho + ' phiếu chờ gửi lên máy chủ.';
    return;
  }
  o.capHangCanhBao.hidden = true;
}

/** Cấp số phiếu cho phiếu sắp lập. Giữ số đã cấp nếu chưa dùng. */
async function capSoMoiNeuCan() {
  if (trangThai.soPhieuSapLap) {
    o.capHangSoPhieu.textContent = trangThai.soPhieuSapLap;
    return;
  }

  const thietBi = maMayHienTai(MA_MAY_MAC_DINH);

  // Hỏi server số thứ tự một lần, để không cấp trùng số máy khác đã dùng.
  if (!trangThai.daDongBoBoDem && dangCoMang()) {
    const kq = await soThuTuTiepTheoTuServer(thietBi);
    if (kq.ok) dongBoBoDem(thietBi, kq.data);
    trangThai.daDongBoBoDem = true;
  }

  const moi = capSoPhieu(MA_MAY_MAC_DINH);
  trangThai.soPhieuSapLap = moi.soPhieu;
  trangThai.idSapLap = taoId();
  o.capHangSoPhieu.textContent = moi.soPhieu;
}

/** UUID v4 sinh trên trình duyệt. Có fallback cho trình duyệt cũ. */
function taoId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();

  const b = new Uint8Array(16);
  (globalThis.crypto || {}).getRandomValues?.(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * 'HH:MM' -> ISO timestamp, gắn với ngày giao của đơn.
 * Database dùng timestamptz nên phải có ngày.
 */
function gioISO(gio, ngay) {
  if (!gio) return null;
  const d = new Date(`${ngay || homNayISO()}T${gio}:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

/** (Đã bỏ kiểm tra giờ đến / xả bơm / chấm dứt: các mốc này không nhập
 *  ở form cấp hàng nữa, phiếu in chỉ giữ theo mẫu.) */

/** Lưu phiếu cấp hàng. Mọi số liệu đơn được chép thành bản chụp trên phiếu. */
async function luuPhieuCapHang(suKien) {
  suKien.preventDefault();
  const don = trangThai.donDangCap;
  if (!don || trangThai.dangLuuPhieu) return;

  xoaLoiTruong('loi-ch-luong-xuat', 'loi-ch-tai-xe', 'loi-ch-so-xe');

  const luong = docSo(o.chLuongXuat.value);
  const taiXe = (trangThai.danhMuc.tai_di_xe || []).find((x) => x.id === o.chTaiXe.value) || null;
  const xe = (trangThai.danhMuc.xe || []).find((x) => x.id === o.chSoXe.value) || null;

  let hopLe = true;
  if (!Number.isFinite(luong) || luong <= 0) {
    hienLoiTruong('loi-ch-luong-xuat', 'Nhập lượng xuất là số lớn hơn 0. Ví dụ: 7,5');
    hopLe = false;
  }
  if (!taiXe) {
    hienLoiTruong('loi-ch-tai-xe', 'Chọn tài xế.');
    hopLe = false;
  }
  if (!xe) {
    hienLoiTruong('loi-ch-so-xe', 'Chọn số xe.');
    hopLe = false;
  }
  const kmChuyen = docSoKm();
  if (!kmChuyen.hopLe) {
    hienLoiTruong('loi-ch-so-km', 'Số km chuyến phải là số, ví dụ 12,5. Để trống nếu không có.');
    hopLe = false;
  }
  const bttdChuyen = docBttd();
  if (!bttdChuyen.hopLe) {
    hienLoiTruong('loi-ch-bttd', 'BTTD chuyến phải là số, ví dụ 6,8. Để trống nếu không có.');
    hopLe = false;
  }
  if (!hopLe) {
    baoLoi('Còn thiếu hoặc sai. Sửa các ô đánh dấu đỏ rồi lưu lại.');
    document.querySelector('#khu-cap-hang .loi-truong:not([hidden])')
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  trangThai.dangLuuPhieu = true;
  const khoiPhuc = dangLuu(o.nutLuuPhieu, 'Đang lưu...');
  const dangSua = trangThai.dangSuaPhieu;
  const chuKy = docChuKyDaLuu();

  // Sửa phiếu đã tạo: chỉ cập nhật các ô của chuyến, không cấp số mới,
  // không đi qua hàng đợi offline (phiếu đã nằm trên máy chủ).
  if (dangSua) {
    try {
      const duLieuSua = {
        luong_xuat: luong,
        ghi_chu: o.chGhiChu.value.trim(),
        tai_xe_id: taiXe.id,
        tai_xe_ten: taiXe.ho_ten || '',
        xe_id: xe.id,
        so_xe: xe.bien_so || '',
        niem_chi: o.chNiemChi.value.trim(),
        so_km: kmChuyen.giaTri,
        bttd: bttdChuyen.giaTri,
        // Loại chuyến tự tính lúc lưu, khỏi phụ thuộc ô ẩn được điền đúng.
        loai_chuyen: tuTinhlLoaiChuyen(xe.id, luong) || o.chLoaiChuyen.value || null,
        // Loại bơm + NV giao nhận: chép từ đơn; đơn chưa có thì để phiếu tự do.
        loai_bom: don.loai_bom || null,
        nv_giao_nhan: don.nv_giao_nhan || '',
        gio_khoi_hanh: gioISO(o.chGioKhoiHanh.value, don.ngay_giao),
      };
      // Phiếu đã có chữ ký thì giữ nguyên chữ ký cũ; chỉ gắn chữ ký đã cài
      // khi phiếu trước đó chưa ký.
      if (!dangSua.chu_ky_luc && chuKy) {
        duLieuSua.chu_ky_nguoi_dieu_hanh = chuKy;
        duLieuSua.chu_ky_luc = new Date().toISOString();
      }

      const kqSua = await capNhatPhieu(dangSua.id, duLieuSua, dangSua.version);
      if (!kqSua.ok) {
        baoLoi(
          kqSua.xungDot
            ? 'Phiếu đã được người khác sửa. Đóng rồi mở lại đơn để lấy dữ liệu mới.'
            : 'Không cập nhật được phiếu: ' + kqSua.loi
        );
        return;
      }

      themLichSu('Đã cập nhật phiếu ' + (dangSua.so_phieu || '') + '.', 'phieu');
      baoThanhCong('Đã cập nhật phiếu ' + (dangSua.so_phieu || '') + '.');
      o.formCapHang.hidden = true;
      lamMoiFormCapHang();
      await vePhieuCuaDon(don);
    } finally {
      trangThai.dangLuuPhieu = false;
      khoiPhuc();
    }
    return;
  }

  try {
    // Công trình của đơn phải có id, để cộng dồn gom đúng nhóm.
    const congTrinhId = await damBaoCongTrinh(
      don.cong_trinh_ten,
      don.khach_hang_id,
      don.dia_diem
    );

    // Bản chụp lấy từ đơn. Đơn cũ có thể chỉ có mac_be_tong_id mà thiếu
    // mã / tên mác / độ sụt đã chụp sẵn — khi đó lấy đúng mác đã chọn trong
    // danh mục, để phiếu mới không lưu ô trống. Không sửa đơn hay phiếu cũ.
    const mac = timMac(don.mac_be_tong_id);

    const duLieu = {
        id: trangThai.idSapLap,
        so_phieu: trangThai.soPhieuSapLap,
        ngay_lap: homNayISO(),
        so_trang: '1',

        don_hang_id: don.id,

        khach_hang_id: don.khach_hang_id || null,
        khach_hang_ten: don.khach_hang_ten || '',
        cong_trinh_id: congTrinhId,
        cong_trinh_ten: don.cong_trinh_ten || '',
        dia_diem: don.dia_diem || '',
        hang_muc: don.hang_muc || '',
        ngay_giao: don.ngay_giao,

        mac_be_tong_id: don.mac_be_tong_id || null,
        ma_mac: don.ma_mac || mac?.ma_mac || '',
        mac_be_tong_ten: don.mac_be_tong_ten || mac?.ten_mac || '',
        don_vi: don.don_vi || mac?.don_vi || 'm3',
        do_sut: don.do_sut || mac?.do_sut || '',
        luong_xuat: luong,
        ghi_chu: o.chGhiChu.value.trim(),

        tai_xe_id: taiXe.id,
        tai_xe_ten: taiXe.ho_ten || '',
        xe_id: xe.id,
        so_xe: xe.bien_so || '',
        niem_chi: o.chNiemChi.value.trim(),
        so_km: kmChuyen.giaTri,
        bttd: bttdChuyen.giaTri,
        // Loại chuyến tự tính lúc lưu, khỏi phụ thuộc ô ẩn được điền đúng.
        loai_chuyen: tuTinhlLoaiChuyen(xe.id, luong) || o.chLoaiChuyen.value || null,
        // Loại bơm + NV giao nhận: chép từ đơn; đơn chưa có thì để phiếu tự do.
        loai_bom: don.loai_bom || null,
        nv_giao_nhan: don.nv_giao_nhan || '',
        gio_khoi_hanh: gioISO(o.chGioKhoiHanh.value, don.ngay_giao),

        chu_ky_nguoi_dieu_hanh: chuKy || null,
        chu_ky_luc: chuKy ? new Date().toISOString() : null,

        // Lưu phiếu = đã cấp xong một chuyến, nên phiếu mới luôn là 'chot'.
        trang_thai: 'chot',
      };

    // Vào hàng đợi TRƯỚC khi gửi: tắt máy giữa chừng cũng không mất phiếu.
    const xepHang = themVaoHangDoi(duLieu);
    if (!xepHang.ok) {
      baoLoi(xepHang.loi);
      return;
    }

    const kq = await dayHangDoi({ maMacDinh: MA_MAY_MAC_DINH });

    if (kq.conLai === 0) {
      const thongBaoPhieu = 'Đã lưu phiếu ' + duLieu.so_phieu + ' cho đơn ' + (don.so_don || '') + '.';
      themLichSu(thongBaoPhieu, 'phieu');
      baoThanhCong(thongBaoPhieu);
    } else if (!dangCoMang()) {
      themLichSu(
        'Mất mạng. Phiếu ' + duLieu.so_phieu + ' đã lưu trên máy, sẽ tự gửi khi có mạng.',
        'phieu'
      );
      baoCanhBao(
        'Mất mạng. Phiếu ' + duLieu.so_phieu + ' đã lưu trên máy và sẽ tự gửi khi có mạng.'
      );
    } else {
      baoLoi(
        'Chưa gửi được phiếu ' + duLieu.so_phieu + ': ' + (kq.loi || 'lỗi không rõ') +
        ' Phiếu vẫn nằm trong hàng đợi trên máy, không mất.'
      );
    }

    // Số phiếu vừa dùng xong: lần lưu sau phải cấp số mới.
    trangThai.soPhieuSapLap = '';
    trangThai.idSapLap = '';
    o.formCapHang.hidden = true;
    await capSoMoiNeuCan();
    lamMoiFormCapHang();
    await vePhieuCuaDon(don);
  } finally {
    trangThai.dangLuuPhieu = false;
    khoiPhuc();
  }
}

/** Vẽ bảng phiếu đã cấp cho đơn, kèm tổng đã cấp. */
async function vePhieuCuaDon(don) {
  dongDangTai(o.bangPhieuCuaDon, SO_COT_PHIEU, 'Đang tải phiếu...');

  const kq = await docPhieuCuaDonHang(don.id);
  if (!kq.ok) {
    dongTrong(o.bangPhieuCuaDon, SO_COT_PHIEU, 'Không tải được phiếu của đơn: ' + kq.loi);
    chonPhieu.capNhatTatCa();
    return;
  }

  const ds = kq.data || [];

  // Đọc phiếu cân của đơn (nếu có nhiều lần cân cho cùng một đơn)
  const kqCan = await docPhieuCuaDonCan(don.id);
  trangThai.dsPhieuCan = kqCan.ok ? kqCan.data || [] : [];

  trangThai.daCap = ds
    .filter((p) => p.trang_thai !== 'huy')
    .reduce((s, p) => s + Number(p.luong_xuat || 0), 0);

  const donVi = don.don_vi || 'm3';
  o.chTongDaCap.textContent =
    Number(don.khoi_luong) > 0
      ? '— đã cấp ' + soVN(trangThai.daCap) + ' / ' + soVN(don.khoi_luong) + ' ' + donVi
      : trangThai.daCap > 0
        ? '— đã cấp ' + soVN(trangThai.daCap) + ' ' + donVi
        : '';

  if (!ds.length) {
    dongTrong(o.bangPhieuCuaDon, SO_COT_PHIEU, 'Chưa cấp phiếu nào cho đơn này.');
    chonPhieu.sauKhiVeLai();
    return;
  }

  const tbody = o.bangPhieuCuaDon.querySelector('tbody');
  xoaCon(tbody);
  chonPhieu.sauKhiVeLai();

  for (const p of ds) {
    const tr = el('tr');
    // data-label: nhãn ô khi màn hình nhỏ hiển thị bảng dạng thẻ.
    const tdP = (nhan) => el('td', { 'data-label': nhan, class: 'giua' });

    const tdSoPhieu = tdP('Số phiếu');
    tdSoPhieu.classList.add('so-don');
    tdSoPhieu.textContent = p.so_phieu || '—';
    tr.appendChild(tdSoPhieu);
    tr.appendChild(tdP('Ngày giao'));
    tr.lastChild.textContent = ngayVN(p.ngay_giao) || '—';
    tr.appendChild(tdP('Lượng xuất'));
    tr.lastChild.textContent = soVN(p.luong_xuat) + ' ' + (p.don_vi || 'm3');
    tr.appendChild(tdP('Số km'));
    tr.lastChild.textContent =
      p.so_km !== null && p.so_km !== undefined ? soVN(p.so_km) : '—';
    tr.appendChild(tdP('Tài xế'));
    tr.lastChild.textContent = p.tai_xe_ten || '—';
    tr.appendChild(tdP('Số xe'));
    tr.lastChild.textContent = p.so_xe || '—';

    const tdTrangThai = tdP('Trạng thái');
    const nhan = {
      nhap: ['nhan-trang-thai--nhap', 'Nháp'],
      chot: ['nhan-trang-thai--chot', 'Đã cấp'],
      huy: ['nhan-trang-thai--huy', 'Đã hủy'],
    }[p.trang_thai] || ['nhan-trang-thai--ngung', p.trang_thai || ''];
    tdTrangThai.appendChild(el('span', { class: 'nhan-trang-thai ' + nhan[0] }, nhan[1]));
    tr.appendChild(tdTrangThai);

    const tdNut = el('td', { 'data-label': 'Thao tác' });
    const nhomNut = el('div', { class: 'nut-hang' });
    const nutXoaCo = coQuyen('xoaTatCa');

    // Sửa phiếu: điều độ sửa phiếu nháp; quản trị sửa được cả phiếu đã chốt
    // và phiếu đã hủy.
    if (
      coQuyen('taoPhieu') &&
      (p.trang_thai === 'nhap' || coQuyen('suaPhieuDaChot'))
    ) {
      const nutSua = nutIcon('ico-sua', 'Sửa phiếu', { them: 'nut--nho' });
      nutSua.addEventListener('click', () => suaPhieuCapHang(p, don));
      nhomNut.appendChild(nutSua);
    }

    // Sao chép phiếu cũ để cấp xe tiếp theo: phiếu đã hủy thì không
    // sao chép, và đơn đã hủy thì không cấp hàng được.
    if (coQuyen('taoPhieu') && don.trang_thai !== 'huy' && p.trang_thai !== 'huy') {
      const nutChep = nutIcon('ico-chep', 'Sao chép để cấp xe tiếp theo', { them: 'nut--nho' });
      nutChep.addEventListener('click', () => saoChepPhieuCapHang(p, don));
      nhomNut.appendChild(nutChep);
    }

    const nutIn = nutIcon('ico-in', 'In phiếu', { them: 'nut--nho' });
    nutIn.addEventListener('click', () => moTrangIn(p.id));
    nhomNut.appendChild(nutIn);

    // In phiếu cân: phiếu đã chốt là chuyến đã đi cân. Tờ phiếu tự tính
    // từ lượng xuất + bì xe, nên chưa cần có bản ghi can_xe vẫn in được.
    if (p.trang_thai === 'chot') {
      const nutInCan = nutIcon('ico-can', 'In phiếu cân', { them: 'nut--nho' });
      nutInCan.addEventListener('click', () => moTrangInCan(p.id));
      nhomNut.appendChild(nutInCan);
    }

    // Chụp ảnh phiếu (gửi Zalo). Phiếu đã hủy thì không chụp.
    if (p.trang_thai !== 'huy') {
      const nutAnh = nutIcon('ico-may-anh', 'Sao chép ảnh phiếu', { them: 'nut--nho' });
      nutAnh.addEventListener('click', () => chupAnhPhieu(p.id, moTrangInUrl));
      nhomNut.appendChild(nutAnh);
    }

    // Quản trị viên được xóa hẳn phiếu.
    if (coQuyen('xoaTatCa')) {
      const nutXoa = nutIcon('ico-xoa', 'Xóa phiếu', { them: 'nut--nho' });
      nutXoa.addEventListener('click', () => xoaPhieuCapHang(p, don));
      nhomNut.appendChild(nutXoa);
    }

    tdNut.appendChild(nhomNut);
    tr.appendChild(tdNut);

    chonPhieu.oChon(tr, p, nutXoaCo);
    tbody.appendChild(tr);
  }
  chonPhieu.capNhatTatCa();
}

/** Bộ tích chọn nhiều phiếu + nút "Xóa đã chọn" của bảng phiếu trong đơn. */
let chonPhieu = null;
function khoiTaoChonPhieu() {
  if (chonPhieu) return;
  chonPhieu = taoChonXoa({
    bang: o.bangPhieuCuaDon,
    soCot: SO_COT_PHIEU,
    tenDonVi: 'so_phieu',
    chayXoa: async (p) => {
      await xoaPhieuCapHang(p, trangThai.donDangCap, { khongHoi: true });
      return true;
    },
  });
  chonPhieu.capNhatSoCot();
  const khung = o.bangPhieuCuaDon.closest('.khung-bang');
  (khung || o.bangPhieuCuaDon.parentElement).before(chonPhieu.nut);
  (khung || o.bangPhieuCuaDon.parentElement).before(chonPhieu.nutTatCa);
}

/**
 * Xóa hẳn một phiếu của đơn. Chỉ quản trị viên.
 * { khongHoi: true } — xóa hàng loạt: bỏ hộp thoại riêng vì bộ chọn đã hỏi.
 */
async function xoaPhieuCapHang(p, don, { khongHoi = false } = {}) {
  if (!khongHoi) {
    const dongY = await xacNhan({
      tieuDe: 'Xóa phiếu ' + (p.so_phieu || '') + '?',
      noiDung:
        'Phiếu sẽ bị xóa hẳn khỏi hệ thống và không in lại được. ' +
        'Lịch sử thao tác vẫn giữ bản ghi cũ. Không thể hoàn tác.',
      chuNutDong: 'Xóa phiếu',
      nguyHiem: true,
    });
    if (!dongY) return;
  }

  const kq = await xoaPhieu(p.id);
  if (!kq.ok) {
    baoLoi('Không xóa được phiếu: ' + kq.loi);
    return;
  }

  themLichSu('Đã xóa phiếu ' + (p.so_phieu || '') + '.', 'phieu');
  baoThanhCong('Đã xóa phiếu ' + (p.so_phieu || '') + '.');
  if (trangThai.dangSuaPhieu?.id === p.id || trangThai.phieuMau?.id === p.id) {
    o.formCapHang.hidden = true;
    lamMoiFormCapHang();
  }
  await vePhieuCuaDon(don);
}

/**
 * Sao chép một phiếu đã cấp để lập phiếu cho xe tiếp theo của cùng đơn.
 * Chỉ điền lại các ô của chuyến trước (tài xế, xe, niêm chì); giờ nhập
 * mới, chữ ký lấy từ chữ ký đã cài. Lượng xuất gợi ý bằng phần còn lại
 * của đơn, và phiếu mới sẽ cộng dồn vào tổng đã cấp của đơn.
 */
async function saoChepPhieuCapHang(p, don) {
  if (!don || don.trang_thai === 'huy') return;

  lamMoiFormCapHang();
  await capSoMoiNeuCan();
  trangThai.phieuMau = p;

  if (p.tai_xe_id && [...o.chTaiXe.options].some((op) => op.value === p.tai_xe_id)) {
    o.chTaiXe.value = p.tai_xe_id;
  }
  if (p.xe_id && [...o.chSoXe.options].some((op) => op.value === p.xe_id)) {
    o.chSoXe.value = p.xe_id;
  }
  o.chNiemChi.value = p.niem_chi || '';
  // Sao chép km của phiếu cũ; phiếu cũ chưa có km thì lấy km công trình.
  o.chSoKm.value = p.so_km !== null && p.so_km !== undefined
    ? soVN(p.so_km)
    : kmCuaCongTrinh(don);
  // BTTD: theo phiếu cũ, chưa có thì theo đơn.
  o.chBttd.value = p.bttd !== null && p.bttd !== undefined
    ? soVN(p.bttd)
    : bttdCuaDon(don);
  // Loại chuyến: phiếu cũ đã lưu thì giữ bản ghi; còn lại để trống vì
  // chưa có lượng xuất — tự tính ngay khi người dùng nhập lượng.
  capNhatLoaiChuyen(p.loai_chuyen || '');

  // LƯỢNG XUẤT: để trống hoàn toàn khi sao chép. Không tự điền số dư
  // của đơn — số đó thường lớn hơn chuyến thực tế của xe tiếp theo,
  // cấp nhầm là sai ngay. Người dùng tự nhập từng xe.
  o.chLuongXuat.value = '';

  hienFormPhieu();
}

// =====================================================================
// MỞ TRANG IN PHIẾU CÂN
// =====================================================================
/** Nhận id PHIẾU (phieu_id), không phải id phiếu cân. */
function moTrangInCan(phieuId) {
  // Web: tab mới như trước. Trong app: cùng tab, giữ phiên đăng nhập.
  const daMo = moTrangInUrl('in-can-xe.html?phieu=' + encodeURIComponent(phieuId));
  if (!daMo) {
    baoLoi('Trình duyệt chặn tab mới nên chưa mở được phiếu cân. Cho phép cửa sổ bật lên cho trang này, rồi thử lại.');
  }
}

// =====================================================================
// CHẠY
// =====================================================================
batNutLenDauTrang();
khoiDong();
