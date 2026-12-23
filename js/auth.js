// =====================================================================
// js/auth.js
// Phiên đăng nhập, vai trò, và các hàm kiểm tra quyền ở phía giao diện.
//
// QUAN TRỌNG: mọi hàm trong file này chỉ dùng để ẨN/HIỆN giao diện cho
// gọn mắt. Quyền thật nằm ở RLS trong database (sql/05-rls.sql).
// Người dùng sửa được JavaScript trong trình duyệt, nhưng không sửa được
// policy trong Postgres.
// =====================================================================

import { supabase } from './supabase-client.js';
import { datNhanDienLichSu } from './ui.js';
import { datNhanDienCache, xoaTatCaCache, docCoNho } from './bo-nho.js';

// ---------------------------------------------------------------------
// Bảng phân quyền — nguồn duy nhất cho cả giao diện.
// Sửa ở đây là toàn bộ app đổi theo (nút nào hiện, trang nào vào được).
// ---------------------------------------------------------------------
export const QUYEN = {
  quan_tri: {
    ten: 'Quản trị viên',
    xemTatCaPhieu: true,
    taoPhieu: true,
    suaPhieuDaChot: true,
    huyPhieu: true,
    chotPhieu: true,
    inPhieu: true,
    xuatBaoCao: true,
    quanLyDanhMuc: true,
    quanLyTaiKhoan: true,
    xemNhatKy: true,
    xemDonHang: true,
    taoDonChinh: true,
    taoDonPhatSinh: true,
    // Quyền xóa hẳn: chỉ quản trị viên. Gồm danh mục, công ty, đơn hàng,
    // phiếu và tài khoản.
    xoaTatCa: true,
  },
  dieu_do: {
    ten: 'Điều độ',
    xemTatCaPhieu: true,
    taoPhieu: true,
    suaPhieuDaChot: false,
    huyPhieu: false,
    chotPhieu: true,
    inPhieu: true,
    xuatBaoCao: true,
    quanLyDanhMuc: true,
    quanLyTaiKhoan: false,
    xemNhatKy: false,
    // Điều độ lập cả đơn chính và đơn phát sinh
    xemDonHang: true,
    taoDonChinh: true,
    taoDonPhatSinh: true,
    xoaTatCa: false,
  },
  ke_toan: {
    ten: 'Kế toán',
    xemTatCaPhieu: true,
    taoPhieu: false,
    suaPhieuDaChot: false,
    huyPhieu: false,
    chotPhieu: false,
    inPhieu: true,
    xuatBaoCao: true,
    quanLyDanhMuc: false,
    quanLyTaiKhoan: false,
    xemNhatKy: false,
    // Kế toán lập đơn hàng chính. Đơn phát sinh do điều độ lập.
    xemDonHang: true,
    taoDonChinh: true,
    taoDonPhatSinh: false,
    xoaTatCa: false,
  },
  tai_xe: {
    ten: 'Tài xế',
    xemTatCaPhieu: false, // chỉ thấy phiếu của mình
    taoPhieu: false,
    suaPhieuDaChot: false,
    huyPhieu: false,
    chotPhieu: false,
    inPhieu: true, // chỉ in phiếu của mình
    xuatBaoCao: false,
    quanLyDanhMuc: false,
    quanLyTaiKhoan: false,
    xemNhatKy: false,
    xemDonHang: false,
    taoDonChinh: false,
    taoDonPhatSinh: false,
    xoaTatCa: false,
  },
};

export const DS_VAI_TRO = ['quan_tri', 'dieu_do', 'ke_toan', 'tai_xe'];

// ---------------------------------------------------------------------
// Trạng thái phiên hiện tại, giữ trong bộ nhớ.
// ---------------------------------------------------------------------
let phienHienTai = null; // { user, profile, quyen }

export function layPhien() {
  return phienHienTai;
}

export function layQuyen() {
  return phienHienTai ? phienHienTai.quyen : null;
}

/**
 * Kiểm tra một quyền cụ thể. Dùng để ẩn/hiện nút.
 *   coQuyen('taoPhieu') -> true/false
 * Chưa đăng nhập thì luôn false.
 */
export function coQuyen(tenQuyen) {
  const q = layQuyen();
  if (!q) return false;
  return q[tenQuyen] === true;
}

export function laQuanTri() {
  return phienHienTai?.profile?.vai_tro === 'quan_tri';
}

// ---------------------------------------------------------------------
// Đọc hồ sơ của người đang đăng nhập.
// Trả về null nếu tài khoản bị khóa hoặc chưa có dòng profiles.
//
// Bản Pro: hồ sơ được lưu trên máy (khóa theo tài khoản). Mở app lúc
// mất mạng vẫn vào được bằng hồ sơ đã lưu lần trước; có mạng thì luôn
// đọc bản mới từ máy chủ.
// ---------------------------------------------------------------------
async function docHoSo(userId) {
  const kq = await docCoNho(
    'hoso:' + userId,
    async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, ho_ten, vai_tro, active')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        return { ok: false, data: null, loi: error.message, ma: error.code || '', tho: error.message || '' };
      }
      return { ok: true, data, loi: '', ma: '', tho: '' };
    },
    { chiKhiMatMang: true }
  );

  if (!kq.ok) {
    console.error('Không đọc được hồ sơ:', kq.loi);
    return null;
  }
  return kq.data;
}

/**
 * Xóa phiên đăng nhập trên máy, kể cả khi mất mạng.
 * signOut() thường gọi API; mất mạng thì nó có thể ném lỗi trước khi xóa
 * phiên. Khi đó thử lại với scope 'local' — chỉ xóa trên máy này.
 */
async function xoaPhienCucBo() {
  try {
    await supabase.auth.signOut();
  } catch {
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch { /* vẫn không xóa được: bỏ qua, không chặn trang */ }
  }
}

/**
 * Nạp phiên: lấy user từ Supabase Auth, đọc profiles, gắn bảng quyền.
 * Gọi ở đầu mọi trang (trừ trang đăng nhập).
 */
export async function napPhien() {
  const { data: { session }, error } = await supabase.auth.getSession();

  if (error) {
    console.error('Lỗi đọc phiên:', error.message);
    phienHienTai = null;
    return null;
  }
  if (!session) {
    phienHienTai = null;
    return null;
  }

  // Đặt khóa cache theo ĐÚNG tài khoản trước khi đọc hồ sơ: hồ sơ được
  // lưu dưới khóa người dùng này, không lưu chung dưới khóa 'khach'.
  datNhanDienCache(session.user.id);

  const profile = await docHoSo(session.user.id);

  if (!profile) {
    // Có tài khoản nhưng không có hồ sơ: dữ liệu hỏng, đăng xuất cho sạch.
    await xoaPhienCucBo();
    phienHienTai = null;
    xoaTatCaCache();
    return null;
  }

  if (!profile.active) {
    // Tài khoản bị quản trị viên khóa.
    await xoaPhienCucBo();
    phienHienTai = null;
    xoaTatCaCache();
    return { biKhoa: true };
  }

  phienHienTai = {
    user: session.user,
    profile,
    quyen: QUYEN[profile.vai_tro] || QUYEN.tai_xe,
  };
  // Cho phép ghi lịch sử thao tác tách theo tài khoản đang đăng nhập.
  datNhanDienLichSu(() => profile.id || session.user.id || 'khach');
  // Bộ nhớ đệm dữ liệu đọc tách theo tài khoản — máy dùng chung không
  // lẫn dữ liệu giữa những người đăng nhập.
  datNhanDienCache(profile.id || session.user.id || 'khach');
  return phienHienTai;
}

/**
 * Chặn trang: nếu chưa đăng nhập thì đẩy về index.html.
 * Trả về phiên nếu hợp lệ, null nếu không (và đã chuyển trang).
 */
export async function batBuocDangNhap() {
  const phien = await napPhien();

  if (phien?.biKhoa) {
    window.location.replace('index.html?loi=bi-khoa');
    return null;
  }
  if (!phien) {
    const quayLai = encodeURIComponent(window.location.pathname.split('/').pop() || 'index.html');
    window.location.replace('index.html?quay-lai=' + quayLai);
    return null;
  }
  return phien;
}

/**
 * Chặn trang theo quyền. Ví dụ trang quản trị:
 *   await batBuocQuyen('quanLyTaiKhoan');
 */
export async function batBuocQuyen(tenQuyen) {
  const phien = await batBuocDangNhap();
  if (!phien) return null;

  if (!coQuyen(tenQuyen)) {
    // Trang cấp hàng đã gộp vào Đơn hàng; thiếu quyền thì về trang chủ
    // ứng dụng, không đẩy về trang không còn trong menu.
    window.location.replace('don-hang.html?loi=khong-du-quyen');
    return null;
  }
  return phien;
}

// ---------------------------------------------------------------------
// Đăng nhập / đăng xuất
// ---------------------------------------------------------------------
export async function dangNhap(email, matKhau) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password: matKhau,
  });

  if (error) {
    return { ok: false, thongBao: dichLoiDangNhap(error) };
  }
  return { ok: true, user: data.user };
}

// Cờ đánh dấu người dùng tự bấm Đăng xuất (khác với phiên bị hết hạn).
let dangChuDongThoat = false;

export async function dangXuat() {
  // Đánh dấu: đây là thoát có chủ ý, không phải phiên bị hết hạn.
  // Thiếu cờ này, theoDoiPhien sẽ hiện thông báo "phiên đã kết thúc"
  // ngay khi người dùng bấm Đăng xuất — sai và gây hoang mang.
  dangChuDongThoat = true;
  await xoaPhienCucBo();
  phienHienTai = null;
  // Xóa bộ nhớ đệm dữ liệu trên máy: máy dùng chung không để dữ liệu
  // người vừa đăng xuất nằm lại trong trình duyệt.
  xoaTatCaCache();
  window.location.replace('index.html');
}

export function laDangChuDongThoat() {
  return dangChuDongThoat;
}

/**
 * Dịch lỗi của Supabase Auth sang tiếng Việt, kèm việc cần làm.
 * Không bao giờ hiện nguyên văn lỗi tiếng Anh cho người dùng cuối.
 */
export function dichLoiDangNhap(error) {
  const m = (error?.message || '').toLowerCase();

  if (m.includes('invalid login credentials')) {
    return 'Sai email hoặc mật khẩu. Kiểm tra lại rồi thử lần nữa.';
  }
  if (m.includes('email not confirmed')) {
    return 'Tài khoản chưa được xác nhận. Liên hệ quản trị viên để xác nhận hộ.';
  }
  if (m.includes('too many requests') || m.includes('rate limit')) {
    return 'Thử sai quá nhiều lần. Chờ khoảng 1 phút rồi thử lại.';
  }
  if (m.includes('failed to fetch') || m.includes('network')) {
    return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
  }
  if (m.includes('user not found')) {
    return 'Email này chưa có tài khoản. Liên hệ quản trị viên để được cấp.';
  }
  return 'Không đăng nhập được. Kiểm tra lại email và mật khẩu, hoặc liên hệ quản trị viên.';
}

// ---------------------------------------------------------------------
// Theo dõi thay đổi phiên: hết hạn token, đăng xuất từ tab khác,
// tài khoản bị khóa giữa chừng.
// ---------------------------------------------------------------------
export function theoDoiPhien({ khiMatPhien } = {}) {
  supabase.auth.onAuthStateChange((suKien, session) => {
    if (suKien === 'SIGNED_OUT' || !session) {
      phienHienTai = null;
      if (typeof khiMatPhien === 'function') khiMatPhien();
    }
    if (suKien === 'TOKEN_REFRESHED') {
      // Token mới, không cần làm gì: client tự dùng token mới.
    }
  });
}
