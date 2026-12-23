// =====================================================================
// js/db.js
// Lớp truy cập dữ liệu. Mọi câu truy vấn Supabase đi qua file này.
//
// Vì sao tách riêng: khi cần đổi cách lấy dữ liệu (thêm cache, đổi tên
// cột, thêm retry), chỉ sửa một chỗ. Trang giao diện không biết SQL.
//
// Mọi hàm trả về { ok, data, loi } — không ném exception ra ngoài, để
// giao diện luôn xử lý được lỗi thay vì trắng trang.
// =====================================================================

import { supabase } from './supabase-client.js';
import { docSo } from './doc-so.js';
import { tit } from './am-thanh.js';
import { docCoNho, xoaCacheTheoDau } from './bo-nho.js';
import { luuTru } from './nen-tang.js';

// ---------------------------------------------------------------------
// Tiện ích nội bộ
// ---------------------------------------------------------------------

/** Dịch lỗi Postgres/Supabase sang tiếng Việt kèm việc cần làm. */
export function dichLoiDb(error, viecDangLam = '') {
  if (!error) return '';

  const m = (error.message || '').toLowerCase();
  const ma = error.code || '';

  // 23505: vi phạm ràng buộc duy nhất
  if (ma === '23505' || m.includes('duplicate key')) {
    if (m.includes('so_phieu')) return 'Số phiếu này đã tồn tại. Máy sẽ tự cấp số khác, thử lưu lại.';
    if (m.includes('ten') || m.includes('bien_so') || m.includes('ma_mac') || m.includes('ho_ten')) {
      return 'Tên này đã có trong danh mục.';
    }
    return 'Dữ liệu này đã tồn tại. Kiểm tra lại trước khi thêm mới.';
  }

  // 23503: vi phạm khóa ngoại
  if (ma === '23503' || m.includes('foreign key')) {
    return 'Mục này đang được phiếu khác dùng nên không xóa được. Hãy chuyển sang trạng thái "ngừng dùng" thay vì xóa.';
  }

  // 23502: thiếu giá trị bắt buộc (cột not null)
  if (ma === '23502' || m.includes('not-null constraint')) {
    const cot = (m.match(/column "([a-z_]+)"/) || [])[1];
    return (
      'Thiếu thông tin bắt buộc' + (cot ? ' (cột "' + cot + '")' : '') + '. ' +
      'Kiểm tra lại các ô bắt buộc rồi lưu lại.'
    );
  }

  // 23514: vi phạm ràng buộc kiểm tra
  if (ma === '23514' || m.includes('violates check constraint')) {
    if (m.includes('luong_xuat')) return 'Lượng xuất phải lớn hơn 0.';
    if (m.includes('gio_den')) return 'Giờ đến không được sớm hơn giờ khởi hành.';
    if (m.includes('cham_dut')) return 'Thời điểm chấm dứt không được sớm hơn thời điểm xả bơm.';
    return 'Dữ liệu không hợp lệ. Kiểm tra lại các ô đã nhập.';
  }

  // RLS chặn: Postgres trả về 0 dòng thay vì báo lỗi, nhưng trigger thì báo
  if (m.includes('permission denied') || m.includes('row-level security')) {
    return 'Bạn không có quyền làm việc này. Liên hệ quản trị viên nếu cần.';
  }

  // Trigger tự viết trong 02-functions.sql ném ra thông báo tiếng Việt
  if (m.includes('chỉ quản trị viên') || m.includes('chỉ được') || m.includes('không có quyền')) {
    return error.message;
  }

  // PGRST205 / "schema cache": database chưa có bảng, hàm hoặc cột mà
  // trang đang gọi — nghĩa là chưa chạy file SQL tương ứng. Nói thẳng
  // tên file để người dùng khỏi phải đoán.
  if (
    ma === 'PGRST205' ||
    ma === 'PGRST202' ||
    m.includes('could not find the table') ||
    m.includes('could not find the function') ||
    m.includes('schema cache')
  ) {
    // Đọc tên bảng/hàm trong thông điệp gốc để chỉ đúng file SQL.
    const tho = (error.message || '').toLowerCase();
    if (tho.includes('don_hang')) {
      return (
        'Database chưa có phần đơn hàng. Mở Supabase → SQL Editor, chạy file ' +
        'sql/09-don-hang.sql, rồi chạy sql/10-phieu-don-hang.sql, sql/11-lich-su-thao-tac.sql và sql/12-quyen-xoa-admin.sql. ' +
        'Sau đó tải lại trang. Nếu đã chạy rồi thì vào Project Settings → API → Reload schema cache.'
      );
    }
    return (
      'Database chưa có bảng hoặc cột này. Mở Supabase → SQL Editor, chạy các file ' +
      'trong thư mục sql theo thứ tự (01 → 12). Sau đó tải lại trang.'
    );
  }

  if (m.includes('jwt') || m.includes('token')) {
    return 'Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.';
  }

  if (m.includes('failed to fetch') || m.includes('network')) {
    return 'Mất kết nối máy chủ. Kiểm tra mạng rồi thử lại.';
  }

  return (viecDangLam ? 'Không ' + viecDangLam + ' được. ' : 'Lỗi: ') + (error.message || 'không rõ nguyên nhân');
}

/**
 * Bọc một truy vấn Supabase thành { ok, data, loi, ma, tho }.
 *
 * tho = thông điệp GỐC của Postgres, chưa dịch.
 * Vì sao cần: dichLoiDb() dịch sang tiếng Việt ("Số phiếu này đã tồn tại"),
 * nên muốn biết chính xác trùng ràng buộc nào thì phải đọc bản gốc —
 * nó chứa tên ràng buộc, ví dụ "phieu_so_phieu_key" hay "phieu_pkey".
 * Đoán qua bản dịch là đoán mò, và đoán sai ở đây làm mất phiếu.
 */
async function chay(truyVan, viecDangLam, { choToiDaMs = 20000 } = {}) {
  let dieuKhien = null;
  let henGio = null;

  try {
    // Cắt yêu cầu treo quá lâu (mạng chập chờn): người dùng nhận thông
    // báo rõ ràng thay vì chờ mãi. Chỉ dùng khi builder hỗ trợ abortSignal.
    if (typeof truyVan?.abortSignal === 'function' && typeof AbortController !== 'undefined') {
      dieuKhien = new AbortController();
      truyVan = truyVan.abortSignal(dieuKhien.signal);
      henGio = setTimeout(() => dieuKhien.abort(), choToiDaMs);
    }

    const { data, error } = await truyVan;
    if (error) {
      return {
        ok: false,
        data: null,
        loi: dichLoiDb(error, viecDangLam),
        ma: error.code || '',
        tho: error.message || '',
      };
    }
    return { ok: true, data, loi: '', ma: '', tho: '' };
  } catch (e) {
    const biHuy = e?.name === 'AbortError' || dieuKhien?.signal?.aborted === true;
    return {
      ok: false,
      data: null,
      loi: biHuy
        ? 'Máy chủ trả lời chậm. Kiểm tra mạng rồi thử lại.'
        : dichLoiDb(e, viecDangLam),
      ma: biHuy ? 'TIMEOUT' : (e?.code || ''),
      tho: e?.message || (biHuy ? 'AbortError' : ''),
    };
  } finally {
    if (henGio) clearTimeout(henGio);
  }
}

/**
 * ÂM THANH CHO THAO TÁC GHI DỮ LIỆU — "tít" khi thành công, tiếng trầm
 * khi lỗi. Gắn tại đây vì MỌI lệnh ghi (tạo/xóa/sửa phiếu, đơn, tài
 * khoản, danh mục, công trình...) đều đi qua các hàm dưới; gắn ở giao
 * diện thì phải gắn rải rác và sẽ sót.
 *
 * - Không phải kiểm tra cài đặt database: đó là máy chủ đang được hỏi,
 *   không phải người dùng vừa thao tác gì.
 * - Không phát khi có kết quả rỗng (kq.data === null/[]): nhiều hàm dùng
 *   select('id') rồi tự kiểm tra "không xóa được vì không có quyền" —
 *   lệnh đó coi như THẤT BẠI dù chay() trả ok.
 * - Lỗi đã được chặn sẵn ở hàm gọi (trả { ok:false } trước khi tới
 *   chay()) thì không có tiếng — đúng, vì người dùng đã thấy thông báo
 *   lỗi ngay trên màn hình.
 */
function coThanhCong(kq) {
  return kq && kq.ok && kq.data !== null && kq.data !== undefined;
}

/**
 * Bọc kết quả của một lệnh GHI: phát "tít" khi xong, khi xóa thì tiếng
 * khác. Không bao giờ ném lỗi ra ngoài.
 */
function kemAmThanh(kq, { xoa = false } = {}) {
  if (coThanhCong(kq)) tit(xoa ? 'xoa' : 'ok');
  else if (kq && !kq.ok) tit('tho');
  return kq;
}

// =====================================================================
// DANH MỤC
// Năm danh mục dùng chung một bộ hàm, khác nhau ở tên bảng và cột tên.
// =====================================================================

export const DANH_MUC = {
  khach_hang: {
    nhan: 'Khách hàng',
    cotTen: 'ten',
    sapXep: 'ten',
    truong: [
      { ten: 'ma', nhan: 'Mã', kieu: 'text', batBuoc: false, goiY: 'KH001' },
      { ten: 'ten', nhan: 'Tên khách hàng', kieu: 'text', batBuoc: true, goiY: 'Công ty TNHH...' },
      { ten: 'dia_chi', nhan: 'Địa chỉ', kieu: 'text', batBuoc: false },
      { ten: 'dien_thoai', nhan: 'Điện thoại', kieu: 'tel', batBuoc: false },
    ],
  },
  cong_trinh: {
    nhan: 'Công trình',
    cotTen: 'ten',
    sapXep: 'ten',
    truong: [
      { ten: 'ma', nhan: 'Mã', kieu: 'text', batBuoc: false, goiY: 'CT001' },
      { ten: 'ten', nhan: 'Tên công trình', kieu: 'text', batBuoc: true },
      { ten: 'khach_hang_id', nhan: 'Khách hàng', kieu: 'chon_khach_hang', batBuoc: true },
      { ten: 'dia_diem', nhan: 'Địa điểm', kieu: 'text', batBuoc: false, goiY: 'Số nhà, đường, phường/xã, quận/huyện' },
      // Km chuẩn từ nhà máy tới công trình. Khi cấp hàng, phiếu tự điền
      // số km này; người cấp vẫn sửa được cho từng chuyến.
      { ten: 'so_km', nhan: 'Số km (từ nhà máy)', kieu: 'so', batBuoc: false, goiY: 'Ví dụ: 12,5' },
    ],
  },
  tai_di_xe: {
    nhan: 'Tài xế',
    cotTen: 'ho_ten',
    sapXep: 'ho_ten',
    truong: [
      { ten: 'ma', nhan: 'Mã', kieu: 'text', batBuoc: false, goiY: 'TX001' },
      { ten: 'ho_ten', nhan: 'Họ tên tài xế', kieu: 'text', batBuoc: true },
      { ten: 'dien_thoai', nhan: 'Điện thoại', kieu: 'tel', batBuoc: false },
      { ten: 'user_id', nhan: 'Tài khoản đăng nhập', kieu: 'chon_tai_khoan', batBuoc: false },
    ],
  },
  xe: {
    nhan: 'Xe',
    cotTen: 'bien_so',
    sapXep: 'bien_so',
    truong: [
      { ten: 'ma', nhan: 'Mã', kieu: 'text', batBuoc: false, goiY: 'XE001' },
      { ten: 'bien_so', nhan: 'Biển số', kieu: 'text', batBuoc: true, goiY: '51C-123.45' },
      // Dung tích thùng xe bồn (m3): 10 hoặc 8. Dùng để TỰ TÍNH chuyến
      // lớn/nhỏ khi cấp hàng (>= 60% dung tích là chuyến lớn).
      { ten: 'cong_suat_m3', nhan: 'Dung tích thùng (m3)', kieu: 'so', batBuoc: false, goiY: 'Ví dụ: 10 hoặc 8' },
      // Bì xe rỗng (kg): dùng để tự tính Khối Lượng Xe trên phiếu cân.
      { ten: 'bi_xe_kg', nhan: 'Bì xe (kg)', kieu: 'so', batBuoc: false, goiY: 'Ví dụ: 14370' },
      { ten: 'tai_xe_id', nhan: 'Tài xế mặc định', kieu: 'chon_tai_xe', batBuoc: false },
    ],
  },
  mac_be_tong: {
    nhan: 'Mác bê tông',
    cotTen: 'ten_mac',
    sapXep: 'ma_mac',
    truong: [
      // Mã mác chỉ được lưu và hiển thị đúng giá trị nhập vào.
      // Không suy luận ý nghĩa các ký tự.
      { ten: 'ma_mac', nhan: 'Mã mác', kieu: 'text', batBuoc: true, goiY: 'M10S1028' },
      { ten: 'ten_mac', nhan: 'Mác bê tông', kieu: 'text', batBuoc: true, goiY: 'M100R28' },
      { ten: 'do_sut', nhan: 'Độ sụt', kieu: 'text', batBuoc: false, goiY: 'Ví dụ: 10 +/-2 (tự nhập khi lập đơn/phiếu)' },
      { ten: 'don_vi', nhan: 'Đơn vị', kieu: 'text', batBuoc: false, goiY: 'm3' },
    ],
  },
};

/**
 * Đọc danh mục. Mac dinh chi lay muc dang dung (active = true).
 *   await docDanhMuc('khach_hang')
 *   await docDanhMuc('khach_hang', { gomNgungDung: true })
 */
export async function docDanhMuc(tenBang, { gomNgungDung = false } = {}) {
  const cauHinh = DANH_MUC[tenBang];
  if (!cauHinh) return { ok: false, data: [], loi: 'Danh mục không tồn tại: ' + tenBang };

  const kq = await docCoNho(
    'dm:' + tenBang + (gomNgungDung ? ':tat' : ':dung'),
    () => {
      let q = supabase.from(tenBang).select('*').order(cauHinh.sapXep, { ascending: true });
      if (!gomNgungDung) q = q.eq('active', true);
      return chay(q, 'tải danh mục ' + cauHinh.nhan);
    },
    { tuoiMs: 60 * 1000 }
  );
  return { ok: kq.ok, data: kq.data || [], loi: kq.loi };
}

/** Đọc toàn bộ 5 danh mục cùng lúc, trả về object theo tên bảng. */
export async function docTatCaDanhMuc({ gomNgungDung = false } = {}) {
  const ten = Object.keys(DANH_MUC);

  const kq = await docCoNho(
    'dm:tat_ca:' + (gomNgungDung ? 'all' : 'dung'),
    async () => {
      const ketQua = await Promise.all(ten.map((t) => docDanhMuc(t, { gomNgungDung })));

      const gop = {};
      const loi = [];
      ten.forEach((t, i) => {
        gop[t] = ketQua[i].data;
        if (!ketQua[i].ok) loi.push(ketQua[i].loi);
      });
      return { ok: loi.length === 0, data: gop, loi: loi.join(' ') };
    },
    { tuoiMs: 60 * 1000 }
  );

  let duLieu = kq.data;
  if (!duLieu) {
    duLieu = {};
    for (const t of ten) duLieu[t] = [];
  }
  return { ok: kq.ok, data: duLieu, loi: kq.loi || '' };
}

/** Thêm mới một mục danh mục. */
export async function themDanhMuc(tenBang, duLieu) {
  const cauHinh = DANH_MUC[tenBang];
  if (!cauHinh) return { ok: false, data: null, loi: 'Danh mục không tồn tại: ' + tenBang };

  let sach;
  try {
    sach = lamSachDuLieu(cauHinh, duLieu);
  } catch (e) {
    return { ok: false, data: null, loi: e.message };
  }
  const thieu = kiemTraBatBuoc(cauHinh, sach);
  if (thieu) return { ok: false, data: null, loi: thieu };

  const kq = await chay(
    supabase.from(tenBang).insert(sach).select().single(),
    'thêm ' + cauHinh.nhan
  );
  if (kq.ok) xoaCacheTheoDau('dm:');
  return kemAmThanh(kq);
}

/** Sửa một mục danh mục theo id. */
export async function suaDanhMuc(tenBang, id, duLieu) {
  const cauHinh = DANH_MUC[tenBang];
  if (!cauHinh) return { ok: false, data: null, loi: 'Danh mục không tồn tại: ' + tenBang };

  let sach;
  try {
    sach = lamSachDuLieu(cauHinh, duLieu);
  } catch (e) {
    return { ok: false, data: null, loi: e.message };
  }
  const thieu = kiemTraBatBuoc(cauHinh, sach);
  if (thieu) return { ok: false, data: null, loi: thieu };

  const kq = await chay(
    supabase.from(tenBang).update(sach).eq('id', id).select().single(),
    'sửa ' + cauHinh.nhan
  );
  if (kq.ok) xoaCacheTheoDau('dm:');
  return kemAmThanh(kq);
}

/**
 * Ngừng dùng / dùng lại một mục.
 * Không xóa: phiếu cũ vẫn phải hiển thị đúng tên đã dùng.
 */
export async function doiTrangThaiDanhMuc(tenBang, id, active) {
  const cauHinh = DANH_MUC[tenBang];
  if (!cauHinh) return { ok: false, data: null, loi: 'Danh mục không tồn tại: ' + tenBang };

  const kq = await chay(
    supabase.from(tenBang).update({ active }).eq('id', id).select().single(),
    active ? 'dùng lại ' + cauHinh.nhan : 'ngừng dùng ' + cauHinh.nhan
  );
  if (kq.ok) xoaCacheTheoDau('dm:');
  return kemAmThanh(kq);
}

/**
 * Xóa hẳn một mục. Chỉ thành công khi chưa phiếu nào dùng tới.
 * Giao diện nên khuyến khích "ngừng dùng" thay vì xóa.
 */
export async function xoaDanhMuc(tenBang, id) {
  const cauHinh = DANH_MUC[tenBang];
  if (!cauHinh) return { ok: false, data: null, loi: 'Danh mục không tồn tại: ' + tenBang };

  const kq = await chay(
    supabase.from(tenBang).delete().eq('id', id).select('id'),
    'xóa ' + cauHinh.nhan
  );
  if (kq.ok && (!kq.data || kq.data.length === 0)) {
    tit('tho');
    return { ok: false, data: null, loi: 'Không xóa được mục này. Có thể bạn không có quyền.', ma: '', tho: '' };
  }
  if (kq.ok) xoaCacheTheoDau('dm:');
  return kemAmThanh(kq, { xoa: true });
}

/** Chỉ giữ lại đúng các cột khai báo trong DANH_MUC, ép kiểu, cắt khoảng trắng. */
function lamSachDuLieu(cauHinh, duLieu) {
  const ra = {};
  for (const t of cauHinh.truong) {
    let v = duLieu[t.ten];
    if (v === undefined) continue;
    if (typeof v === 'string') v = v.trim();
    // Cột số: nhận cả dấu phẩy thập phân kiểu Việt Nam ("12,5" -> 12.5).
    // Rỗng thì gửi null (cột số được phép null); âm thì báo lỗi ngay.
    if (t.kieu === 'so') {
      if (v === '' || v === null) {
        ra[t.ten] = null;
        continue;
      }
      const n = docSo(v);
      if (!Number.isFinite(n) || n < 0) {
        throw new Error('"' + t.nhan + '" phải là số lớn hơn hoặc bằng 0.');
      }
      ra[t.ten] = n;
      continue;
    }
    if (v === '') {
      // Cột khóa ngoại (chọn từ danh mục khác) là uuid: chuỗi rỗng không hợp lệ,
      // phải gửi null. Cột chữ thì khai báo not null default '' — gửi null sẽ
      // bị Postgres từ chối, nên phải giữ chuỗi rỗng.
      v = String(t.kieu || '').startsWith('chon_') ? null : '';
    }
    ra[t.ten] = v;
  }
  // Đơn vị mặc định m3 nếu để trống
  if (cauHinh === DANH_MUC.mac_be_tong && !ra.don_vi) ra.don_vi = 'm3';
  return ra;
}

function kiemTraBatBuoc(cauHinh, duLieu) {
  for (const t of cauHinh.truong) {
    if (!t.batBuoc) continue;
    const v = duLieu[t.ten];
    if (v === null || v === undefined || v === '') {
      return 'Chưa nhập "' + t.nhan + '". Ô này bắt buộc.';
    }
  }
  return '';
}

// =====================================================================
// HỒ SƠ NGƯỜI DÙNG (trang quản trị)
// =====================================================================

/** Danh sách toàn bộ tài khoản. Chỉ quản trị viên đọc được (RLS). */
export async function docTatCaHoSo() {
  return chay(
    supabase.from('profiles').select('id, email, ho_ten, vai_tro, active, created_at').order('created_at'),
    'tải danh sách tài khoản'
  );
}

/** Đổi vai trò / họ tên / khóa tài khoản. */
export async function suaHoSo(id, thayDoi) {
  const choPhep = {};
  if (thayDoi.ho_ten !== undefined) choPhep.ho_ten = String(thayDoi.ho_ten).trim();
  if (thayDoi.vai_tro !== undefined) choPhep.vai_tro = thayDoi.vai_tro;
  if (thayDoi.active !== undefined) choPhep.active = !!thayDoi.active;

  if (choPhep.ho_ten === '') {
    return { ok: false, data: null, loi: 'Họ tên không được để trống.' };
  }
  const kq = await chay(
    supabase.from('profiles').update(choPhep).eq('id', id).select().single(),
    'cập nhật tài khoản'
  );
  if (kq.ok) xoaCacheTheoDau('hoso:');
  return kemAmThanh(kq);
}

// =====================================================================
// NHẬT KÝ
// =====================================================================

export async function docNhatKy({ gioiHan = 300 } = {}) {
  return chay(
    supabase
      .from('nhat_ky')
      .select(
        'id, bang, ban_ghi_id, hanh_dong, nguoi_ten, luc, ly_do, gia_tri_truoc, gia_tri_sau'
      )
      .order('luc', { ascending: false })
      .limit(gioiHan),
    'tải lịch sử thao tác'
  );
}

/**
 * Xóa MỘT dòng lịch sử thao tác (chỉ xóa thông báo log, giữ nguyên dữ
 * liệu gốc). Chỉ quản trị viên — hàm SQL xoa_dong_nhat_ky (sql/20).
 */
export async function xoaDongNhatKy(id) {
  if (!id) return { ok: false, loi: 'Thiếu dòng lịch sử cần xóa.' };
  const kq = await chay(
    supabase.rpc('xoa_dong_nhat_ky', { p_id: id }),
    'xóa dòng lịch sử'
  );
  // hàm SQL không trả dữ liệu — chỉ có ok/lỗi là để phân biệt
  if (kq.ok) tit('xoa');
  else tit('tho');
  return kq;
}

// =====================================================================
// TÀI KHOẢN (gọi hàm SQL security definer trong sql/07-tao-tai-khoan.sql)
//
// Không dùng supabase.auth.signUp() ở đây: hàm đó sẽ đăng xuất quản trị
// viên và đăng nhập thành người vừa tạo. Xem chú thích trong file SQL.
// =====================================================================

/**
 * Quản trị viên tạo tài khoản mới.
 * Trả về { ok, data: { id }, loi }.
 */
export async function taoTaiKhoan({ email, matKhau, hoTen, vaiTro }) {
  const kq = await chay(
    supabase.rpc('tao_tai_khoan', {
      p_email: String(email || '').trim(),
      p_mat_khau: String(matKhau || ''),
      p_ho_ten: String(hoTen || '').trim(),
      p_vai_tro: vaiTro,
    }),
    'tạo tài khoản'
  );

  if (!kq.ok) {
    // Dịch riêng vài lỗi hay gặp của hàm này
    const m = (kq.loi || '').toLowerCase();
    if (m.includes('đã có tài khoản')) {
      return { ok: false, data: null, loi: 'Email này đã có tài khoản. Dùng email khác hoặc đặt lại mật khẩu cho tài khoản cũ.' };
    }
    if (m.includes('ít nhất 6 ký tự')) {
      return { ok: false, data: null, loi: 'Mật khẩu phải có ít nhất 6 ký tự.' };
    }
    if (m.includes('định dạng')) {
      return { ok: false, data: null, loi: 'Email không đúng định dạng. Ví dụ: taixe1@congty.vn' };
    }
  }
  // RPC trả về không có dữ liệu — chỉ ok/lỗi là để phân biệt
  if (kq.ok) tit('ok');
  return kq;
}

/** Quản trị viên xóa hẳn một tài khoản (gọi hàm SQL xoa_tai_khoan). */
export async function xoaTaiKhoan(userId) {
  if (!userId) return { ok: false, data: null, loi: 'Thiếu tài khoản cần xóa.', ma: '', tho: '' };

  const kq = await chay(
    supabase.rpc('xoa_tai_khoan', { p_user_id: userId }),
    'xóa tài khoản'
  );

  if (!kq.ok) {
    const m = (kq.loi || '').toLowerCase();
    if (m.includes('tự xóa')) {
      return { ok: false, data: null, loi: 'Không thể tự xóa tài khoản của chính mình.' };
    }
    if (m.includes('ít nhất một quản trị')) {
      return { ok: false, data: null, loi: 'Phải còn ít nhất một quản trị viên đang hoạt động.' };
    }
    if (m.includes('không tìm thấy')) {
      return { ok: false, data: null, loi: 'Không tìm thấy tài khoản này.' };
    }
  }
  if (kq.ok) {
    tit('xoa');
    xoaCacheTheoDau('hoso:');
  }
  return kq;
}

/** Quản trị viên đặt lại mật khẩu cho một tài khoản. */
export async function datLaiMatKhau(userId, matKhau) {
  const kq = await chay(
    supabase.rpc('dat_lai_mat_khau', {
      p_user_id: userId,
      p_mat_khau: String(matKhau || ''),
    }),
    'đặt lại mật khẩu'
  );

  if (!kq.ok && (kq.loi || '').toLowerCase().includes('ít nhất 6 ký tự')) {
    return { ok: false, data: null, loi: 'Mật khẩu phải có ít nhất 6 ký tự.' };
  }
  if (kq.ok) tit('ok');
  return kq;
}

/**
 * Danh sách tài khoản vai trò tài xế, để gắn vào danh mục Tài xế.
 * Điều độ cũng gọi được (RLS của profiles không cho họ đọc bảng gốc).
 * Chỉ trả về id và họ tên, không lộ email.
 */
export async function docTaiKhoanTaiXe() {
  const kq = await chay(supabase.rpc('ds_tai_khoan_tai_xe'), 'tải danh sách tài khoản tài xế');
  return { ok: kq.ok, data: kq.data || [], loi: kq.loi };
}

// =====================================================================
// CẤU HÌNH MÁY (mã máy cấp hàng)
// Lưu trong localStorage của từng máy, không lưu trên server: mỗi máy
// một chữ cái riêng, và máy nào cũng phải tự biết mình là máy nào.
// =====================================================================

const KHOA_MA_MAY = 'tsgtnt.ma_may';

export function docMaMay() {
  try {
    return luuTru.doc(KHOA_MA_MAY) || '';
  } catch {
    return '';
  }
}

export function luuMaMay(chu) {
  const sach = String(chu || '').trim().toUpperCase().slice(0, 1);
  if (!/^[A-Z]$/.test(sach)) {
    return { ok: false, loi: 'Mã máy phải là một chữ cái từ A đến Z.' };
  }
  try {
    if (!luuTru.ghi(KHOA_MA_MAY, sach)) {
      return { ok: false, loi: 'Trình duyệt chặn lưu trữ. Không đổi được mã máy.' };
    }
    return { ok: true, loi: '' };
  } catch {
    return { ok: false, loi: 'Trình duyệt chặn lưu trữ. Không đổi được mã máy.' };
  }
}


// =====================================================================
// PHIẾU GIAO NHẬN BÊ TÔNG
//
// ĐÂY LÀ NGUỒN DỮ LIỆU DUY NHẤT CỦA HỆ THỐNG.
// Chỉ trang cấp hàng ghi vào bảng phieu (qua các hàm dưới đây).
// Trang báo cáo và bản in chỉ ĐỌC LẠI — không có đường nào để chúng
// tự tính ra con số khác với số đã lưu.
//
// Cột cong_don KHÔNG nằm trong bảng phieu. Nó do view v_phieu tính
// (sql/03-views.sql). Vì vậy mọi hàm đọc phiếu ở đây đều đọc từ v_phieu,
// không đọc từ bảng gốc — nếu không sẽ thiếu cột cộng dồn.
// =====================================================================

/** Các cột được phép ghi khi tạo phiếu. Không có cong_don, không có version. */
const COT_GHI_PHIEU = [
  'id', 'so_phieu', 'ky_hieu', 'ngay_lap', 'so_trang',
  'khach_hang_id', 'khach_hang_ten', 'cong_trinh_id', 'cong_trinh_ten',
  'dia_diem', 'hang_muc', 'ngay_giao',
  'mac_be_tong_id', 'ma_mac', 'mac_be_tong_ten', 'don_vi', 'do_sut',
  'cap_ben', 'phu_gia',
  'luong_xuat', 'ghi_chu',
  'tai_xe_id', 'tai_xe_ten', 'xe_id', 'so_xe', 'niem_chi',
  'gio_khoi_hanh', 'gio_den', 'gio_xa_bom', 'gio_cham_dut',
  'so_km', 'bttd', 'loai_chuyen', 'loai_bom', 'nv_giao_nhan',
  'chu_ky_nguoi_dieu_hanh', 'chu_ky_luc',
  'trang_thai', 'ly_do_huy',
  'thiet_bi', 'so_thu_tu',
  'don_hang_id',
  'created_at',
];

/**
 * Cột được phép nhận null: khóa ngoại uuid, mốc thời gian và ngày lập.
 * Các cột chữ còn lại khai báo `not null default ''`; gửi null vào đó là
 * Postgres từ chối (23502).
 */
const COT_NULL_PHIEU = new Set([
  'khach_hang_id', 'cong_trinh_id', 'mac_be_tong_id', 'tai_xe_id', 'xe_id', 'don_hang_id',
  'ngay_lap',
  'gio_khoi_hanh', 'gio_den', 'gio_xa_bom', 'gio_cham_dut', 'chu_ky_luc',
  'chu_ky_nguoi_dieu_hanh', 'ly_do_huy',
  'so_km', 'bttd', 'loai_chuyen', 'loai_bom',
]);

/** Chỉ giữ các cột hợp lệ, bỏ giá trị undefined, cắt khoảng trắng. */
function lamSachPhieu(duLieu) {
  const ra = {};
  for (const cot of COT_GHI_PHIEU) {
    const goc = duLieu[cot];
    if (goc === undefined) continue;
    let v = typeof goc === 'string' ? goc.trim() : goc;
    // Số km: nhận "12,5" và "12.5", ép sang số; sai thì trả về null
    // (cột cho phép null) thay vì làm Postgres từ chối cả phiếu.
    if ((cot === 'so_km' || cot === 'bttd') && v !== null && v !== '') {
      const n = docSo(v);
      v = Number.isFinite(n) && n >= 0 ? n : null;
    }
    if (v === '') v = null;
    // Cột chữ để trống thì gửi chuỗi rỗng, không gửi null.
    if (v === null && !COT_NULL_PHIEU.has(cot)) v = '';
    ra[cot] = v;
  }
  return ra;
}

/**
 * Tạo phiếu mới.
 *   id do trình duyệt sinh (crypto.randomUUID) -> đẩy lại nhiều lần
 *   vẫn chỉ ra một phiếu, không nhân đôi.
 *
 * Trả về { ok, data, loi, ma }. ma = '23505' nghĩa là trùng số phiếu.
 */
export async function taoPhieu(duLieu) {
  const sach = lamSachPhieu(duLieu);

  // Bắt buộc phải có: id, số phiếu, ngày giao, lượng xuất
  if (!sach.id) return { ok: false, data: null, loi: 'Thiếu mã phiếu. Tải lại trang rồi thử lại.', ma: '' };
  if (!sach.so_phieu) return { ok: false, data: null, loi: 'Chưa có số phiếu.', ma: '' };
  if (!sach.ngay_giao) return { ok: false, data: null, loi: 'Chưa chọn ngày giao bê tông.', ma: '' };

  const luong = Number(sach.luong_xuat);
  if (!Number.isFinite(luong) || luong <= 0) {
    return { ok: false, data: null, loi: 'Lượng xuất phải là số lớn hơn 0.', ma: '' };
  }
  sach.luong_xuat = luong;

  const kq = await chay(
    supabase.from('phieu').insert(sach).select().single(),
    'lưu phiếu'
  );
  if (kq.ok) xoaCacheTheoDau('phieu:', 'dsphieu:', 'chuyen:', 'tongkl:');
  return kemAmThanh(kq);
}

/**
 * Đọc một phiếu theo id, kèm cột cộng dồn.
 * Dùng để hiện lại ngay sau khi lưu, và để in.
 *
 * VÌ SAO ĐỌC BẢNG GỐC TRƯỚC: view v_phieu tạo bằng `select p.*` nên danh
 * sách cột được chốt tại lúc tạo view. Một view cũ (tạo trước khi bảng
 * phieu có ma_mac / mac_be_tong_ten / do_sut / hang_muc) sẽ thiếu đúng các
 * cột đó dù bảng gốc vẫn có dữ liệu — phiếu in ra trống mã mác, mác bê
 * tông, độ sụt, hạng mục. Lấy bản ghi từ bảng phieu, chỉ mượn thêm
 * cong_don từ view, để bản in đúng dù view chưa được tạo lại.
 */
export async function docPhieu(id) {
  return docCoNho(
    'phieu:' + id,
    async () => {
      const kq = await chay(
        supabase.from('phieu').select('*').eq('id', id).maybeSingle(),
        'tải phiếu'
      );
      if (!kq.ok || !kq.data) return kq;

      const kqCong = await chay(
        supabase.from('v_phieu').select('cong_don').eq('id', id).maybeSingle(),
        'tải cộng dồn'
      );
      return {
        ...kq,
        data: {
          ...kq.data,
          cong_don: kqCong.ok && kqCong.data ? kqCong.data.cong_don : null,
        },
      };
    },
    { chiKhiMatMang: true }
  );
}

/**
 * Cập nhật phiếu có kiểm soát phiên bản.
 *
 * VÌ SAO CẦN version: hai người cùng mở một phiếu, cùng sửa. Người lưu
 * sau sẽ ghi đè im lặng lên thay đổi của người trước. Cách chặn: chỉ
 * cập nhật khi version trên server vẫn đúng bằng version máy đang giữ.
 * Lệch nghĩa là có người đã sửa trước — báo cho người dùng biết, không
 * ghi đè.
 *
 * Trả về { ok, data, loi, ma, xungDot }.
 *   xungDot = true  -> phiếu đã bị người khác sửa, phải tải lại.
 */
export async function capNhatPhieu(id, duLieu, versionMongDoi) {
  const sach = lamSachPhieu(duLieu);
  // Không bao giờ gửi các cột này lên khi sửa
  delete sach.id;
  delete sach.created_at;
  delete sach.version;

  if (sach.luong_xuat !== undefined && sach.luong_xuat !== null) {
    const luong = Number(sach.luong_xuat);
    if (!Number.isFinite(luong) || luong <= 0) {
      return { ok: false, data: null, loi: 'Lượng xuất phải là số lớn hơn 0.', ma: '', xungDot: false };
    }
    sach.luong_xuat = luong;
  }

  const { data, error } = await supabase
    .from('phieu')
    .update(sach)
    .eq('id', id)
    .eq('version', versionMongDoi)
    .select();

  if (error) {
    tit('tho');
    return { ok: false, data: null, loi: dichLoiDb(error, 'cập nhật phiếu'), ma: error.code || '', xungDot: false };
  }

  // 0 dòng: hoặc phiếu đã bị người khác sửa (version lệch), hoặc RLS chặn
  if (!data || data.length === 0) {
    return {
      ok: false,
      data: null,
      loi: '',
      ma: '',
      xungDot: true,
    };
  }

  if (sach.trang_thai === 'huy') tit('xoa');
  else tit('ok');
  xoaCacheTheoDau('phieu:', 'dsphieu:', 'chuyen:', 'tongkl:');
  return { ok: true, data: data[0], loi: '', ma: '', xungDot: false };
}

/**
 * Hủy phiếu. Chỉ quản trị viên (RLS + trigger chặn người khác).
 * Không xóa dữ liệu: phiếu vẫn còn, chỉ đổi trạng thái và ghi lý do.
 */
export async function huyPhieu(id, lyDo, versionMongDoi) {
  const ly = String(lyDo || '').trim();
  if (!ly) return { ok: false, data: null, loi: 'Phải nhập lý do hủy để còn truy vết.', ma: '', xungDot: false };

  return capNhatPhieu(id, { trang_thai: 'huy', ly_do_huy: ly }, versionMongDoi);
}

/**
 * Xóa hẳn một phiếu. Chỉ quản trị viên (RLS + trigger trong
 * 12-quyen-xoa-admin.sql). Lịch sử thao tác vẫn giữ bản ghi cũ.
 */
export async function xoaPhieu(id) {
  if (!id) return { ok: false, data: null, loi: 'Thiếu phiếu cần xóa.', ma: '', tho: '' };

  const kq = await chay(
    supabase.from('phieu').delete().eq('id', id).select('id'),
    'xóa phiếu'
  );
  if (kq.ok && (!kq.data || kq.data.length === 0)) {
    tit('tho');
    return { ok: false, data: null, loi: 'Không xóa được phiếu. Có thể bạn không có quyền.', ma: '', tho: '' };
  }
  if (kq.ok) xoaCacheTheoDau('phieu:', 'dsphieu:', 'chuyen:', 'tongkl:');
  return kemAmThanh(kq, { xoa: true });
}

/** Chốt phiếu: nhap -> chot. Điều độ và quản trị viên. */
export async function chotPhieu(id, versionMongDoi) {
  return capNhatPhieu(id, { trang_thai: 'chot' }, versionMongDoi);
}

/**
 * Đọc danh sách phiếu cho trang báo cáo và danh sách phiếu gần đây.
 * Luôn đọc từ v_phieu để có cong_don.
 *
 * loc = { tuNgay, denNgay, khachHangId, congTrinhId, macId, taiXeId,
 *         trangThai, timKiem, gioiHan }
 */
export async function docDanhSachPhieu(loc = {}) {
  const khoa =
    'dsphieu:' +
    JSON.stringify({
      tuNgay: loc.tuNgay || '',
      denNgay: loc.denNgay || '',
      khachHangId: loc.khachHangId || '',
      congTrinhId: loc.congTrinhId || '',
      macId: loc.macId || '',
      taiXeId: loc.taiXeId || '',
      trangThai: loc.trangThai || '',
      timKiem: loc.timKiem || '',
      gioiHan: loc.gioiHan || '',
    });

  return docCoNho(
    khoa,
    () => {
      let q = supabase.from('v_phieu').select('*');

      if (loc.tuNgay) q = q.gte('ngay_giao', loc.tuNgay);
      if (loc.denNgay) q = q.lte('ngay_giao', loc.denNgay);
      if (loc.khachHangId) q = q.eq('khach_hang_id', loc.khachHangId);
      if (loc.congTrinhId) q = q.eq('cong_trinh_id', loc.congTrinhId);
      if (loc.macId) q = q.eq('mac_be_tong_id', loc.macId);
      if (loc.taiXeId) q = q.eq('tai_xe_id', loc.taiXeId);
      if (loc.trangThai) q = q.eq('trang_thai', loc.trangThai);

      if (loc.timKiem) {
        // Tìm theo số phiếu, khách hàng, công trình, biển số, tài xế
        const tu = String(loc.timKiem).trim().replace(/[%,]/g, '');
        if (tu) {
          q = q.or(
            [
              'so_phieu.ilike.%' + tu + '%',
              'khach_hang_ten.ilike.%' + tu + '%',
              'cong_trinh_ten.ilike.%' + tu + '%',
              'so_xe.ilike.%' + tu + '%',
              'tai_xe_ten.ilike.%' + tu + '%',
            ].join(',')
          );
        }
      }

      q = q.order('ngay_giao', { ascending: false }).order('so_thu_tu', { ascending: false });

      if (loc.gioiHan) q = q.limit(loc.gioiHan);

      return chay(q, 'tải danh sách phiếu');
    },
    { chiKhiMatMang: true }
  );
}

/**
 * Tổng khối lượng (không tính hủy) theo từng ngày trong một khoảng.
 * Dùng cho lũy kế tháng / năm: đọc view tổng hợp theo ngày, nhẹ.
 * { tuNgay, denNgay } -> data = [{ ngay_giao, so_chuyen, tong_khoi_luong }]
 */
export async function tongKhoiLuong({ tuNgay, denNgay } = {}) {
  if (!tuNgay || !denNgay) return { ok: false, data: null, loi: 'Thiếu khoảng ngày.', ma: '', tho: '' };

  return docCoNho(
    'tongkl:' + tuNgay + ':' + denNgay,
    () =>
      chay(
        supabase
          .from('v_tong_hop_theo_ngay')
          .select('ngay_giao, so_chuyen, tong_khoi_luong')
          .gte('ngay_giao', tuNgay)
          .lte('ngay_giao', denNgay),
        'tính lũy kế khối lượng'
      ),
    { chiKhiMatMang: true }
  );
}

/**
 * Đọc các phiếu của cùng một công trình + mác bê tông, để tính trước
 * cộng dồn khi đang nhập (trước khi lưu).
 *
 * Dùng khi người dùng cần thấy "cộng dồn sẽ là bao nhiêu" ngay trên form.
 * Sau khi lưu, con số thật vẫn lấy từ view — hàm này chỉ để xem trước.
 */
export async function docCongDonHienTai(congTrinhId, macId) {
  if (!congTrinhId || !macId) return { ok: true, data: 0, loi: '' };

  const { data, error } = await supabase
    .from('v_phieu')
    .select('luong_xuat')
    .eq('cong_trinh_id', congTrinhId)
    .eq('mac_be_tong_id', macId)
    .neq('trang_thai', 'huy');

  if (error) return { ok: false, data: 0, loi: dichLoiDb(error, 'tính cộng dồn') };

  const tong = (data || []).reduce((s, r) => s + Number(r.luong_xuat || 0), 0);
  return { ok: true, data: tong, loi: '' };
}

/**
 * Số thứ tự tiếp theo cho một máy, lấy từ server.
 * Dùng khi máy chưa có bộ đếm cục bộ (lần đầu cấp hàng trên máy đó).
 */
export async function soThuTuTiepTheoTuServer(thietBi) {
  const kq = await chay(
    supabase.rpc('so_thu_tu_tiep_theo', { p_thiet_bi: String(thietBi || 'A') }),
    'lấy số thứ tự'
  );
  if (!kq.ok) return { ok: false, data: 0, loi: kq.loi };
  return { ok: true, data: Number(kq.data) || 1, loi: '' };
}

/** Kiểm tra số phiếu đã tồn tại trên server chưa. */
export async function soPhieuDaTonTai(soPhieu) {
  const kq = await chay(
    supabase.rpc('so_phieu_da_ton_tai', { p_so: String(soPhieu || '') }),
    'kiểm tra số phiếu'
  );
  if (!kq.ok) return { ok: false, daTonTai: false, loi: kq.loi };
  return { ok: true, daTonTai: kq.data === true, loi: '' };
}

// =====================================================================
// ĐƠN HÀNG
//
// Đơn hàng là KẾ HOẠCH giao bê tông, đứng trước phiếu. Hai loại:
//   chinh      — kế toán và điều độ lập
//   phat_sinh  — điều độ lập; có thể sao chép từ một đơn chính
//
// Số đơn (DH0001 / PS0001) do trigger trong database cấp. Client không
// gửi số lên, nên hai người lập cùng lúc cũng không trùng số.
// =====================================================================

/** Các cột được phép ghi khi tạo hoặc sửa đơn hàng. */
const COT_GHI_DON = [
  'loai', 'don_goc_id',
  'khach_hang_id', 'khach_hang_ten', 'cong_trinh_id', 'cong_trinh_ten',
  'dia_diem', 'hang_muc', 'ngay_giao',
  'mac_be_tong_id', 'ma_mac', 'mac_be_tong_ten', 'do_sut', 'don_vi',
  'cap_ben', 'phu_gia',
  'khoi_luong', 'bttd', 'loai_bom', 'nv_giao_nhan', 'ghi_chu',
];

/** Cột số của đơn: rỗng -> null, "12,5" -> 12.5, sai định dạng -> báo lỗi. */
const COT_SO_DON = new Set(['khoi_luong', 'bttd']);

/** Cột khóa ngoại: chuỗi rỗng phải thành null, không thì Postgres báo lỗi uuid. */
const COT_ID_DON = ['don_goc_id', 'khach_hang_id', 'cong_trinh_id', 'mac_be_tong_id'];

/**
 * Chỉ giữ cột hợp lệ, bỏ undefined, cắt khoảng trắng.
 *
 * Ô chữ để trống thì gửi chuỗi rỗng, KHÔNG gửi null: các cột chữ trong
 * bảng là not null default '', gửi null là Postgres từ chối và người
 * dùng mất cả đơn chỉ vì không nhập địa điểm.
 */
function lamSachDon(duLieu) {
  const ra = {};
  for (const cot of COT_GHI_DON) {
    let v = duLieu[cot];
    if (v === undefined) continue;
    if (typeof v === 'string') v = v.trim();
    if (v === '' && COT_ID_DON.includes(cot)) v = null;
    // Cột số: nhận "12,5" và "12.5"; rỗng -> null.
    if (COT_SO_DON.has(cot) && v !== null && v !== '') {
      const n = docSo(v);
      ra[cot] = Number.isFinite(n) ? n : null;
      continue;
    }
    ra[cot] = v;
  }
  return ra;
}

/** Kiểm tra dữ liệu đơn hàng trước khi gửi lên server. */
function kiemTraDon(sach) {
  if (!sach.ngay_giao) return 'Chưa chọn ngày giao bê tông.';
  const khoiLuong = Number(sach.khoi_luong);
  if (!Number.isFinite(khoiLuong) || khoiLuong <= 0) {
    return 'Khối lượng đặt hàng phải là số lớn hơn 0.';
  }
  return '';
}

/**
 * Tạo một đơn hàng.
 * duLieu = { loai, ngay_giao, khoi_luong, khach_hang_..., cong_trinh_..., ... }
 */
export async function taoDonHang(duLieu) {
  const sach = lamSachDon(duLieu);

  if (sach.loai !== 'chinh' && sach.loai !== 'phat_sinh') {
    return { ok: false, data: null, loi: 'Loại đơn không hợp lệ.', ma: '' };
  }

  const loiKiemTra = kiemTraDon(sach);
  if (loiKiemTra) return { ok: false, data: null, loi: loiKiemTra, ma: '' };
  sach.khoi_luong = Number(sach.khoi_luong);

  const kq = await chay(supabase.from('don_hang').insert(sach).select().single(), 'lưu đơn hàng');
  if (kq.ok) xoaCacheTheoDau('dsdon:', 'dmdon:');
  return kemAmThanh(kq);
}

/**
 * Thêm nhanh một công trình từ trang Đơn hàng, khi người dùng gõ một tên
 * công trình chưa có trong danh mục.
 *
 * Chỉ gửi các cột bắt buộc; mã (ma) để database tự điền giá trị mặc định.
 * Nhờ vậy công trình có id thật, và cộng dồn của phiếu vẫn tính đúng nhóm.
 */
export async function taoNhanhCongTrinh({ ten, khachHangId, diaDiem, soKm }) {
  const sach = {
    ten: String(ten || '').trim(),
    khach_hang_id: khachHangId || null,
    dia_diem: String(diaDiem || '').trim(),
  };
  // Km chuẩn của công trình (nếu có): nhận cả "12,5" và "12.5".
  if (soKm !== undefined && soKm !== null && String(soKm).trim() !== '') {
    const n = docSo(soKm);
    sach.so_km = Number.isFinite(n) && n >= 0 ? n : null;
  }
  if (!sach.ten) return { ok: false, data: null, loi: 'Chưa nhập tên công trình.', ma: '' };

  const kq = await chay(supabase.from('cong_trinh').insert(sach).select().single(), 'thêm công trình');
  if (kq.ok) xoaCacheTheoDau('dm:');
  return kemAmThanh(kq);
}

/**
 * Đọc các phiếu đã cấp cho một đơn hàng.
 * Đọc từ bảng gốc, không đọc view v_phieu: view không có cột don_hang_id
 * (view tạo bằng select p.* trước khi cột này ra đời).
 */
export async function docPhieuCuaDonHang(donHangId, { gioiHan = 200 } = {}) {
  if (!donHangId) return { ok: true, data: [], loi: '', ma: '', tho: '' };

  return chay(
    supabase
      .from('phieu')
      .select(
        'id, so_phieu, ngay_giao, luong_xuat, don_vi, tai_xe_id, tai_xe_ten, ' +
          'xe_id, so_xe, niem_chi, ghi_chu, so_km, bttd, loai_chuyen, loai_bom, nv_giao_nhan, ' +
          'gio_khoi_hanh, gio_den, gio_xa_bom, gio_cham_dut, ' +
          'chu_ky_luc, version, trang_thai, created_at'
      )
      .eq('don_hang_id', donHangId)
      .order('created_at', { ascending: true })
      .limit(gioiHan),
    'tải phiếu của đơn hàng'
  );
}

/**
 * Đọc danh sách CHUYẾN cho trang Dữ liệu chuyến.
 *
 * Mỗi chuyến là một phiếu trong bảng phieu. Đọc thẳng bảng gốc phieu —
 * CÙNG bảng và cùng bộ cột mà trang in phiếu đọc (docPhieu) — nên trang
 * dữ liệu chuyến và phiếu in không thể lệch nhau, kể cả khi view v_phieu
 * chưa được tạo lại sau khi bảng phieu thêm cột mới.
 *
 * loc = { tuNgay, denNgay, taiXeId, trangThai, gioiHan }
 */
const COT_CHUYEN =
  'id, so_phieu, ngay_giao, khach_hang_ten, cong_trinh_ten, hang_muc, ' +
  'ma_mac, mac_be_tong_ten, do_sut, don_vi, cap_ben, phu_gia, luong_xuat, so_km, bttd, loai_chuyen, loai_bom, nv_giao_nhan, cong_trinh_id, dia_diem, ghi_chu, ' +
  'tai_xe_id, tai_xe_ten, xe_id, so_xe, niem_chi, ' +
  'gio_khoi_hanh, gio_den, gio_xa_bom, gio_cham_dut, ' +
  'trang_thai, don_hang_id, created_at';

export async function docDanhSachChuyen(loc = {}) {
  const khoa =
    'chuyen:' +
    JSON.stringify({
      tuNgay: loc.tuNgay || '',
      denNgay: loc.denNgay || '',
      taiXeId: loc.taiXeId || '',
      trangThai: loc.trangThai || '',
      gioiHan: loc.gioiHan || '',
    });

  return docCoNho(
    khoa,
    () => {
      let q = supabase.from('phieu').select(COT_CHUYEN);

      if (loc.tuNgay) q = q.gte('ngay_giao', loc.tuNgay);
      if (loc.denNgay) q = q.lte('ngay_giao', loc.denNgay);
      if (loc.taiXeId) q = q.eq('tai_xe_id', loc.taiXeId);
      if (loc.trangThai) q = q.eq('trang_thai', loc.trangThai);

      q = q.order('ngay_giao', { ascending: false }).order('created_at', { ascending: false });
      if (loc.gioiHan) q = q.limit(loc.gioiHan);

      return chay(q, 'tải dữ liệu chuyến');
    },
    { chiKhiMatMang: true }
  );
}


// =====================================================================
// PHIẾU CÂN XE — đọc và ghi bảng can_xe
//
// VÌ SAO TÁCH RIÊNG KHỎI PHIẾU:
//   Phiếu cân do CÂN CÂY CÂN phát ra, không phải do công ty lập. Số liệu
//   cân không thuộc về chứng từ giao nhận, và có thể phải sửa sau khi cân
//   lại. Tách bảng riêng: sửa số cân không làm đụng phiếu giao nhận, và
//   ngược lại.
//
// KHỐI LƯỢNG HÀNG KHÔNG Ở ĐÂY:
//   cột khoi_luong_hang do Postgres TỰ TRỪ (generated ... stored) từ
//   khoi_luong_tong - khoi_luong_xe. Xem sql/25-phiieu-can-xe.sql.
//   Code ở đây không được phép gửi cột đó lên — gửi là lỗi 42501 hoặc
//   Postgres từ chối vì cột generated không ghi được.
// =====================================================================

/** Cột được phép ghi vào can_xe. khoi_luong_hang KHÔNG có ở đây. */
const COT_GHI_CAN = [
  'id', 'don_hang_id', 'phieu_id',
  'so_can', 'loai_can', 'ngay_can_vao', 'ngay_can_ra',
  'khoi_luong_tong', 'khoi_luong_xe',
  'ten_kho', 'ghi_chu',
  'nguoi_tao_ten', 'created_by',
];

/** Cột cho phép null (khác với chuỗi rỗng). */
const COT_NULL_CAN = new Set([
  'don_hang_id', 'phieu_id', 'ngay_can_vao', 'ngay_can_ra',
  'khoi_luong_tong', 'khoi_luong_xe', 'created_by',
]);

/**
 * Làm sạch dữ liệu phiếu cân trước khi gửi lên.
 * - Số kg: nhận "33909", "33.909,5", "33909.5" (xem js/doc-so.js).
 *   Sai thì trả null — cột cho phép null — thay vì để Postgres từ chối cả
 *   bản ghi.
 * - Giữ 3 chữ số thập phân: cân cây cân đến gam (33,909 kg = 33 kg 909 g).
 */
function lamSachCan(duLieu) {
  const ra = {};
  for (const cot of COT_GHI_CAN) {
    const goc = duLieu[cot];
    if (goc === undefined) continue;
    let v = typeof goc === 'string' ? goc.trim() : goc;

    if (cot === 'khoi_luong_tong' || cot === 'khoi_luong_xe') {
      const n = docSo(v);
      v = Number.isFinite(n) && n >= 0 ? Math.round(n * 1000) / 1000 : null;
    }

    if (v === '') v = null;
    // Cột chữ để trống thì gửi chuỗi rỗng, không gửi null.
    if (v === null && !COT_NULL_CAN.has(cot)) v = '';
    ra[cot] = v;
  }
  return ra;
}

/**
 * Lập một phiếu cân mới. id do Postgres cấp (gen_random_uuid).
 * Trả về { ok, data, loi, ma }. ma = '23505' là trùng một chuyến đã cân.
 */
export async function taoPhiieuCan(duLieu) {
  const sach = lamSachCan(duLieu);

  if (!sach.don_hang_id) {
    return { ok: false, data: null, loi: 'Thiếu đơn hàng của chuyến.', ma: '', tho: '' };
  }
  // Không có số kg nào thì chưa có gì để in — chặn sớm cho có câu báo rõ.
  if (sach.khoi_luong_tong === null && sach.khoi_luong_xe === null) {
    return {
      ok: false,
      data: null,
      loi: 'Chưa nhập Khối Lượng Tổng hoặc Khối Lượng Xe.',
      ma: '',
      tho: '',
    };
  }

  const kq = await chay(
    supabase.from('can_xe').insert(sach).select('*').single(),
    'lập phiếu cân'
  );
  if (!kq.ok) return kq;
  xoaCacheTheoDau('dsdon:');
  return kemAmThanh(kq);
}

/** Sửa một phiếu cân đã lập. */
export async function suaPhiieuCan(id, duLieu) {
  const sach = lamSachCan(duLieu);
  delete sach.id;

  if (!Object.keys(sach).length) {
    return { ok: false, data: null, loi: 'Không có gì để cập nhật.', ma: '', tho: '' };
  }

  const kq = await chay(
    supabase.from('can_xe').update(sach).eq('id', id).select('*').single(),
    'cập nhật phiếu cân'
  );
  if (!kq.ok) return kq;
  xoaCacheTheoDau('dsdon:');
  return kemAmThanh(kq);
}

/** Xóa phiếu cân. Chỉ quản trị viên xóa được (RLS chặn). */
export async function xoaPhiieuCan(id) {
  const kq = await chay(
    supabase.from('can_xe').delete().eq('id', id).select('id'),
    'xóa phiếu cân'
  );
  if (!kq.ok) return kq;
  xoaCacheTheoDau('dsdon:');
  return kemAmThanh(kq, { xoa: true });
}

/**
 * Đọc các phiếu cân của một đơn hàng. Phiếu cân luôn gắn với một đơn,
 * nên donHangId bắt buộc.
 */
export async function docPhieuCuaDonCan(donHangId) {
  if (!donHangId) return { ok: true, data: [], loi: '', ma: '', tho: '' };

  return chay(
    supabase
      .from('can_xe')
      .select(
        'id, don_hang_id, phieu_id, so_can, loai_can, ngay_can_vao, ngay_can_ra, ' +
          'khoi_luong_tong, khoi_luong_xe, khoi_luong_hang, ten_kho, ghi_chu, ' +
          'nguoi_tao_ten, created_at, updated_at'
      )
      .eq('don_hang_id', donHangId)
      .order('created_at', { ascending: true }),
    'tải phiếu cân của đơn hàng'
  );
}

/**
 * Gom danh sách phiếu cân thành Map theo phieu_id, để bảng phiếu tra
 * nhanh thay vì gọi lại database cho từng dòng.
 * Phiếu chưa gắn vào chuyến nào (phieu_id null) thì bỏ qua.
 */
export function mapPhieuCanTheoPhieu(dsCan) {
  const map = new Map();
  for (const c of dsCan || []) {
    if (c && c.phieu_id) map.set(c.phieu_id, c);
  }
  return map;
}

/**
 * Đọc các đơn hàng còn hiệu lực, để chọn khi lập phiếu.
 * Gồm cả đơn chính và đơn phát sinh; chỉ lấy các cột cần điền vào form.
 */
export async function docDonHangDangMo({ gioiHan = 200 } = {}) {
  return docCoNho(
    'dmdon:' + gioiHan,
    () =>
      chay(
        supabase
          .from('don_hang')
          .select(
            'id, so_don, loai, don_goc_so, khach_hang_id, khach_hang_ten, cong_trinh_id, ' +
              'cong_trinh_ten, dia_diem, hang_muc, ngay_giao, mac_be_tong_id, ma_mac, ' +
              'mac_be_tong_ten, do_sut, don_vi, cap_ben, phu_gia, bttd, loai_bom, nv_giao_nhan'
          )
          .eq('trang_thai', 'moi')
          .order('created_at', { ascending: false })
          .limit(gioiHan),
        'tải danh sách đơn hàng'
      ),
    { chiKhiMatMang: true }
  );
}

/** Đọc danh sách đơn hàng của một loại, mới nhất trước. */
export async function docDanhSachDonHang(loc = {}) {
  const khoa =
    'dsdon:' +
    JSON.stringify({
      loai: loc.loai || '',
      gomHuy: !!loc.gomHuy,
      ngayGiao: loc.ngayGiao || '',
      congTy: loc.congTy || '',
      timKiem: loc.timKiem || '',
      gioiHan: loc.gioiHan || '',
    });

  return docCoNho(
    khoa,
    () => {
      let q = supabase.from('don_hang').select('*');

      // Join với can_xe để lấy thông tin phiếu cân (nếu có)
      q = q.select('*, can_xe(id, so_can, khoi_luong_tong, khoi_luong_xe, phieu_id)');

      if (loc.loai) q = q.eq('loai', loc.loai);

      // Đơn đã hủy KHÔNG nằm trong danh sách làm việc: nó chuyển sang mục
      // Lịch sử thao tác, nơi có thể khôi phục lại. Đơn đã "xóa" cũng vậy.
      // Muốn lấy cả hai thì truyền gomHuy: true.
      if (!loc.gomHuy) q = q.or('trang_thai.eq.moi,trang_thai.is.null');

      // Lọc đúng ngày giao (màn hình tìm đơn theo ngày).
      if (loc.ngayGiao) q = q.eq('ngay_giao', loc.ngayGiao);

      // Lọc theo tên công ty: chứa đoạn người dùng gõ, không phân biệt hoa thường.
      if (loc.congTy) {
        const tu = String(loc.congTy).trim().replace(/[%,]/g, '');
        if (tu) q = q.ilike('khach_hang_ten', '%' + tu + '%');
      }

      if (loc.timKiem) {
        const tu = String(loc.timKiem).trim().replace(/[%,]/g, '');
        if (tu) {
          q = q.or(
            [
              'so_don.ilike.%' + tu + '%',
              'khach_hang_ten.ilike.%' + tu + '%',
              'cong_trinh_ten.ilike.%' + tu + '%',
              'ma_mac.ilike.%' + tu + '%',
            ].join(',')
          );
        }
      }

      // Sắp theo NGÀY GIAO: mới nhất trước; cùng ngày thì đơn tạo sau trước.
      // Danh sách luôn theo ngày như người dùng vẫn nhìn trên phiếu.
      q = q
        .order('ngay_giao', { ascending: false })
        .order('created_at', { ascending: false });
      if (loc.gioiHan) q = q.limit(loc.gioiHan);

      return chay(q, 'tải danh sách đơn hàng');
    },
    { chiKhiMatMang: true }
  );
}

/** Sửa một đơn hàng. Không gửi số đơn: trigger giữ nguyên số cũ. */
export async function suaDonHang(id, duLieu) {
  const sach = lamSachDon(duLieu);
  delete sach.loai;
  delete sach.don_goc_id;

  const loiKiemTra = kiemTraDon(sach);
  if (loiKiemTra) return { ok: false, data: null, loi: loiKiemTra, ma: '' };
  sach.khoi_luong = Number(sach.khoi_luong);

  const kq = await chay(supabase.from('don_hang').update(sach).eq('id', id).select().single(), 'cập nhật đơn hàng');
  if (kq.ok) xoaCacheTheoDau('dsdon:', 'dmdon:');
  return kemAmThanh(kq);
}

/**
 * Hủy đơn hàng. Không xóa dữ liệu: đổi trạng thái và ghi lý do.
 * Kế toán chỉ hủy được đơn chính (RLS trong 09-don-hang.sql chặn).
 */
export async function huyDonHang(id, lyDo) {
  const ly = String(lyDo || '').trim();
  if (!ly) return { ok: false, data: null, loi: 'Phải nhập lý do hủy để còn truy vết.', ma: '' };

  const kq = await chay(
    supabase.from('don_hang').update({ trang_thai: 'huy', ly_do_huy: ly }).eq('id', id).select().single(),
    'hủy đơn hàng'
  );
  if (kq.ok) xoaCacheTheoDau('dsdon:', 'dmdon:');
  return kemAmThanh(kq, { xoa: true });
}

/**
 * Khôi phục đơn đã hủy về trạng thái Mới (ban đầu).
 * Chỉ là cập nhật trạng thái, không xóa dữ liệu; trigger trong
 * sql/11-lich-su-thao-tac.sql ghi lại thao tác vào lịch sử.
 */
/**
 * Khôi phục đơn đã hủy HOẶC đã "xóa" về trạng thái Mới (ban đầu).
 * Chỉ là cập nhật trạng thái, không xóa dữ liệu; trigger trong
 * sql/11-lich-su-thao-tac.sql ghi lại thao tác vào lịch sử.
 */
export async function khoiPhucDonHang(id) {
  if (!id) return { ok: false, data: null, loi: 'Thiếu đơn cần khôi phục.', ma: '' };

  const kq = await chay(
    supabase
      .from('don_hang')
      .update({ trang_thai: 'moi', ly_do_huy: null })
      .in('trang_thai', ['huy', 'xoa'])
      .eq('id', id)
      .select()
      .single(),
    'khôi phục đơn hàng'
  );
  if (kq.ok) xoaCacheTheoDau('dsdon:', 'dmdon:');
  return kemAmThanh(kq);
}

/**
 * "Xóa" một đơn hàng = đánh dấu trang_thai = 'xoa' (KHÔNG xóa dữ liệu).
 * Đơn biến khỏi danh sách làm việc, hiện trong Lịch sử thao tác kèm nút
 * khôi phục. Trạng thái 'xoa' cần sql/21-khoi-phuc-don.sql trong database.
 * Phiếu của đơn vẫn còn nguyên — khôi phục đơn là mọi thứ về như cũ.
 *
 * { han: true } — xóa HẲN khỏi database (chỉ quản trị viên, cần
 * grant DELETE trong sql/12-quyen-xoa-admin.sql). Không khôi phục được,
 * nên chỉ dùng khi đơn chưa có chuyến hoặc đã xóa chuyến xong.
 */
export async function xoaDonHang(id, { han = false } = {}) {
  if (!id) return { ok: false, data: null, loi: 'Thiếu đơn cần xóa.', ma: '', tho: '' };

  if (han) {
    const kq = await chay(
      supabase
        .from('don_hang')
        .delete()
        .eq('id', id)
        .select('id'),
      'xóa hẳn đơn hàng'
    );
    if (kq.ok && (!kq.data || kq.data.length === 0)) {
      tit('tho');
      return {
        ok: false,
        data: null,
        loi: 'Không xóa được đơn. Cần quyền quản trị viên (xóa hẳn).',
        ma: '',
        tho: '',
      };
    }
    if (kq.ok) xoaCacheTheoDau('dsdon:', 'dmdon:');
    return kemAmThanh(kq, { xoa: true });
  }

  const kq = await chay(
    supabase
      .from('don_hang')
      .update({ trang_thai: 'xoa' })
      .eq('id', id)
      .select()
      .single(),
    'xóa đơn hàng'
  );
  if (kq.ok && !kq.data) {
    tit('tho');
    return { ok: false, data: null, loi: 'Không xóa được đơn hàng. Có thể bạn không có quyền, hoặc database chưa chạy sql/21-khoi-phuc-don.sql.', ma: '', tho: '' };
  }
  if (kq.ok) xoaCacheTheoDau('dsdon:', 'dmdon:');
  return kemAmThanh(kq, { xoa: true });
}

/**
 * Tạo đơn phát sinh bằng cách SAO CHÉP một đơn chính.
 *
 * Việc chép nằm trong hàm sao_chep_don_hang của database
 * (sql/09-don-hang.sql): chỉ có một danh sách cột được chép, và hàm
 * chạy dưới quyền người gọi nên RLS vẫn chặn kế toán.
 */
export async function taoBanSaoDonHang(idDonGoc) {
  const kq = await chay(
    supabase.rpc('sao_chep_don_hang', { p_id: idDonGoc }),
    'tạo đơn phát sinh'
  );
  if (kq.ok) {
    tit('ok');
    xoaCacheTheoDau('dsdon:', 'dmdon:');
  }
  return kq;
}

// =====================================================================
// CHẤM CÔNG THEO NGÀY
//
// Mỗi tài xế mỗi tháng MỘT dòng trong cham_cong_tai_xe (ràng buộc
// unique(tai_xe_id, thang) trong sql/23 giữ cho điều đó đúng). Vì vậy
// hàm lưu dùng upsert theo đúng cặp khoá đó, không phải insert: bấm
// Lưu hai lần sẽ ghi đè lên dòng cũ thay vì tạo dòng thứ hai.
//
// Dữ liệu lưu dạng MẢNG TRẠNG THÁI TỪNG NGÀY (cột days, sql/24), không
// phải các ô số: người chấm tích chọn từng ngày trên lưới, còn số công
// / nghỉ / trễ TÍNH RA từ mảng đó. Lưu cả hai là lưu hai nguồn sự thật,
// sớm muộn cũng lệch nhau.
// =====================================================================

/** Trạng thái của một ngày. Phải khớp với kiểm tra trong sql/24. */
export const TRANG_THAI_NGAY = ['cong', 'nghi', 'k_phep', 'tre', 'som', 'khong'];

/** Nhãn của từng trạng thái — dùng cho chú lưới và bảng tổng. */
export const NHAN_TRANG_THAI_NGAY = {
  cong: 'Công',
  nghi: 'Nghỉ phép',
  k_phep: 'Nghỉ không phép',
  tre: 'Đi trễ',
  som: 'Về sớm',
  khong: 'Không chấm',
};

/**
 * Trạng thái nào được tính vào TỔNG SỐ NGÀY ĐI LÀM.
 *
 * 'tre' và 'som' là TÍNH CHẤT của một ngày đi làm: một người có thể vừa
 * đi trễ vừa về sớm trong cùng ngày. Nên hai trạng thái này không đếm
 * thành ngày riêng — cộng vào là tổng sẽ vượt số ngày trong tháng.
 *
 * 'khong' cũng không tính: đó là ngày không có mặt.
 */
export const TRANG_THAI_TINH_LA_NGAY_DI_LAM = new Set(['cong', 'nghi', 'k_phep']);

/** 'YYYY-MM' của tháng hiện tại, theo giờ máy. */
export function thangNay() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

/**
 * Tháng kế / kế tiếp của một 'YYYY-MM'.
 *   doiThang('2026-12', -1) -> '2026-11'
 *   doiThang('2026-12',  1) -> '2027-01'
 * Làm bằng số, không cộng chuỗi: cộng chuỗi sẽ ra '2026-13'.
 */
export function doiThang(thang, buoc) {
  const [namStr, thangStr] = String(thang || thangNay()).split('-');
  const nam = Number(namStr);
  const t = Number(thangStr);
  if (!nam || !t) return thangNay();
  const tong = (nam * 12 + (t - 1)) + Number(buoc || 0);
  const namMoi = Math.floor(tong / 12);
  const thangMoi = (tong % 12) + 1;
  return namMoi + '-' + String(thangMoi).padStart(2, '0');
}

/** 'Tháng 12/2026' từ '2026-12'. */
export function thangVN(thang) {
  const [nam, t] = String(thang || '').split('-');
  if (!nam || !t) return thang || '';
  return 'Tháng ' + Number(t) + '/' + nam;
}

/** Số ngày có thật trong tháng: 28 / 29 / 30 / 31. */
export function soNgayTrongThang(thang) {
  const [nam, t] = String(thang || '').split('-').map(Number);
  if (!nam || !t) return 31;
  // Ngày 0 của tháng sau = ngày cuối tháng này. Cách này xử lý đúng cả
  // năm nhuận, không cần bảng tra ngày.
  return new Date(nam, t, 0).getDate();
}

/**
 * Đếm số ngày của từng trạng thái trong một mảng ngày.
 * Dùng cho bảng tổng và cho tóm tắt đầu trang — một chỗ tính, mọi nơi
 * dùng chung, khỏi đếm lặp ở nhiều chỗ rồi lệch số.
 *
 *   demChamCong(['cong','cong','tre','nghi'])
 *   -> { soNgayDiLam: 3, theoTrangThai: { cong: 2, nghi: 1, tre: 1, ... }, soNgayDaCham: 4 }
 *
 * 'tre' / 'som' vẫn nằm trong theoTrangThai (để hiện "2 ngày đi trễ"),
 * nhưng không tính vào soNgayDiLam.
 */
export function demChamCong(days) {
  const mang = Array.isArray(days) ? days : [];
  const theoTrangThai = {};
  for (const t of TRANG_THAI_NGAY) theoTrangThai[t] = 0;

  let soNgayDiLam = 0;
  for (const t of mang) {
    if (!(t in theoTrangThai)) continue; // dữ liệu lạ: bỏ qua, không ném lỗi
    theoTrangThai[t] += 1;
    if (TRANG_THAI_TINH_LA_NGAY_DI_LAM.has(t)) soNgayDiLam += 1;
  }

  // Chi dem phan tu CO trang thai that. Cac o trong duoc luu bang null
  // (giu vi tri ngay trong mang), dung doan do va khong phai mot ngay cham.
  const soNgayDaCham = mang.filter((t) => t && t in theoTrangThai).length;

  return { soNgayDiLam, theoTrangThai, soNgayDaCham };
}

/**
 * Đọc chấm công của MỘT tháng.
 * Trả về đúng những dòng CÓ trong database; người chưa chấm không có ở
 * đây — người gọi tự ghép với danh mục tài xế để hiện cả người chưa
 * chấm trên lưới.
 */
export async function docChamCongTheoThang(thang) {
  const th = thang || thangNay();
  const kq = await docCoNho(
    'cc:thang:' + th,
    () =>
      chay(
        supabase
          .from('cham_cong_tai_xe')
          .select('*')
          .eq('thang', th)
          .order('id', { ascending: true }),
        'tải chấm công' + (thang ? ' tháng ' + thang : '')
      ),
    { chiKhiMatMang: true }
  );
  return { ok: kq.ok, data: kq.data || [], loi: kq.loi };
}

/**
 * Đọc chấm công của cả NĂM: 12 tháng cùng lúc, một câu truy vấn.
 * Dùng cho lưới 12 tháng và cho báo cáo cuối năm.
 */
export async function docChamCongCaNam(nam) {
  const n = String(nam || thangNay().slice(0, 4));
  const kq = await docCoNho(
    'cc:nam:' + n,
    () =>
      chay(
        supabase
          .from('cham_cong_tai_xe')
          .select('*')
          .like('thang', n + '-%')
          .order('thang', { ascending: true }),
        'tải chấm công năm ' + n
      ),
    { chiKhiMatMang: true }
  );
  return { ok: kq.ok, data: kq.data || [], loi: kq.loi };
}

/**
 * Lưu trạng thái từng ngày của một tài xế cho một tháng: có rồi thì sửa,
 * chưa có thì thêm (upsert theo unique(tai_xe_id, thang)).
 *
 * days = mảng có thứ tự, vị trí 0 là NGÀY 1. Phần tử phải là một trong
 * TRANG_THAI_NGAY; ngày chưa tích thì không có mặt trong mảng.
 *
 * soBoi = id người đang đăng nhập, ghi vào cột sua_boi để biết ai sửa.
 * Không bắt buộc: thiếu vẫn lưu được, chỉ là không biết ai sửa.
 */
export async function luuChamCong({ taiXeId, thang, days, ghiChu = '', soBoi = null }) {
  if (!taiXeId) return { ok: false, data: null, loi: 'Thiếu tài xế.' };
  const th = String(thang || '').trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(th)) {
    return { ok: false, data: null, loi: 'Tháng không đúng định dạng YYYY-MM.' };
  }

  const soNgay = soNgayTrongThang(th);
  const mang = Array.isArray(days) ? days : [];
  if (mang.length > soNgay) {
    return {
      ok: false,
      data: null,
      loi: 'Tháng ' + th + ' chỉ có ' + soNgay + ' ngày, không lưu được ' + mang.length + ' ngày.',
    };
  }

  // Lọc ở client trước khi gọi máy chủ: gửi trạng thái lạ lên sẽ bị
  // Postgres từ chối cả dòng, và lỗi trả về khó hiểu cho người dùng.
  // CHU: GIU NGUYEN DO DAI mang, khong loc bo phan tu trong. Vi tri trong
  // mang chinh la ngay trong thang: loc bo o trong se co mang lai va lam
  // mat vi tri ngay — tich ngay 1 va ngay 30 se thanh ngay 1 va ngay 2 khi
  // doc lai. O chua tich duoc luu bang null.
  const sach = [];
  for (let i = 0; i < mang.length; i++) {
    const t = mang[i];
    if (t === null || t === undefined || t === '') {
      sach.push(null);
      continue;
    }
    if (!TRANG_THAI_NGAY.includes(t)) {
      return { ok: false, data: null, loi: 'Ngày ' + (i + 1) + ': trạng thái không hợp lệ.' };
    }
    sach.push(t);
  }
  // Cắn bỏ những ngày cuối tháng chưa tích nào, cho nhẹ dữ liệu lưu.
  while (sach.length > 0 && sach[sach.length - 1] === null) sach.pop();

  const dong = {
    tai_xe_id: taiXeId,
    thang: th,
    days: sach,
    sua_boi: soBoi,
    sua_luc: new Date().toISOString(),
    ghi_chu: String(ghiChu || '').trim() || null,
  };

  const kq = await chay(
    supabase
      .from('cham_cong_tai_xe')
      .upsert(dong, { onConflict: 'tai_xe_id,thang' })
      .select()
      .single(),
    'lưu chấm công'
  );
  if (kq.ok) xoaCacheTheoDau('cc:');
  return kemAmThanh(kq);
}

/** Xóa hẳn chấm công của một tài xế một tháng. Chỉ quản trị viên được. */
export async function xoaChamCong(idDong) {
  const kq = await chay(
    supabase.from('cham_cong_tai_xe').delete().eq('id', idDong).select('id'),
    'xóa chấm công'
  );
  if (kq.ok) xoaCacheTheoDau('cc:');
  return kemAmThanh(kq, { xoa: true });
}

// =====================================================================
// KIỂM TRA CÀI ĐẶT DATABASE
//
// Vì sao cần: thiếu một bảng hay một hàm thì lỗi chỉ hiện ra khi mở đúng
// trang dùng bảng/hàm đó, và thông điệp gốc của Postgres là tiếng Anh.
// Hàm dưới đây thử từng đối tượng một, rồi nói rõ thiếu cái gì và phải
// chạy file SQL nào.
//
// CÁCH THỬ: gọi đúng thứ mà trang sẽ gọi, nhưng bằng tham số vô hại.
//   - Bảng/cột/view: đọc 1 dòng. RLS chặn thì trả về 0 dòng, vẫn là "có".
//   - Hàm: gọi với tham số sai để hàm dừng ngay ở bước kiểm tra đầu vào,
//     không ghi gì. Ví dụ tao_tai_khoan nhận email rỗng -> báo sai định
//     dạng và dừng trước khi tạo tài khoản.
//   - sao_chep_don_hang nhận id không tồn tại -> báo "không tìm thấy".
//
// Chỉ khi Postgres trả về đúng nhóm lỗi "không có trong schema cache"
// thì mới coi là THIẾU. Lỗi khác (mất mạng, không đủ quyền) báo riêng,
// để không dọa người dùng phải chạy lại SQL khi thật ra chỉ cần đăng nhập lại.
// =====================================================================

const ID_RONG = '00000000-0000-0000-0000-000000000000';

const DOI_TUONG_CAI_DAT = [
  // ---------- Bảng ----------
  { nhom: 'Bảng', ten: 'profiles', file: '01-schema.sql', thu: () => supabase.from('profiles').select('id').limit(1) },
  { nhom: 'Bảng', ten: 'khach_hang', file: '01-schema.sql', thu: () => supabase.from('khach_hang').select('id').limit(1) },
  { nhom: 'Bảng', ten: 'cong_trinh', file: '01-schema.sql', thu: () => supabase.from('cong_trinh').select('id').limit(1) },
  { nhom: 'Bảng', ten: 'tai_di_xe', file: '01-schema.sql', thu: () => supabase.from('tai_di_xe').select('id').limit(1) },
  { nhom: 'Bảng', ten: 'xe', file: '01-schema.sql', thu: () => supabase.from('xe').select('id').limit(1) },
  { nhom: 'Bảng', ten: 'mac_be_tong', file: '01-schema.sql', thu: () => supabase.from('mac_be_tong').select('id').limit(1) },
  { nhom: 'Bảng', ten: 'phieu', file: '01-schema.sql', thu: () => supabase.from('phieu').select('id').limit(1) },
  { nhom: 'Bảng', ten: 'nhat_ky', file: '01-schema.sql', thu: () => supabase.from('nhat_ky').select('id').limit(1) },
  { nhom: 'Bảng', ten: 'don_hang', file: '09-don-hang.sql', thu: () => supabase.from('don_hang').select('id').limit(1) },
  {
    nhom: 'Bảng',
    ten: 'cham_cong_tai_xe',
    file: '23-cham-cong-theo-thang.sql',
    thu: () => supabase.from('cham_cong_tai_xe').select('id').limit(1),
  },
  {
    // Cột days (mảng trạng thái từng ngày) do sql/24 thêm vào. Thử đọc:
    // thiếu cột thì Postgres báo 42703 và hàm dưới đến là THIẾU.
    nhom: 'Cột',
    ten: 'cham_cong_tai_xe.days',
    file: '24-cham-cong-theo-ngay.sql',
    thu: () => supabase.from('cham_cong_tai_xe').select('days').limit(1),
  },

  // ---------- Cột ----------
  {
    nhom: 'Cột',
    ten: 'phieu.don_hang_id',
    file: '10-phieu-don-hang.sql',
    thu: () => supabase.from('phieu').select('don_hang_id').limit(1),
  },
  {
    // Trạng thái 'xoa' của đơn (xóa-mềm để khôi phục được): thử update
    // một dòng KHÔNG tồn tại — id rỗng không bao giờ khớp đơn thật.
    // Thiếu constraint cũ thì Postgres báo lỗi 23514 -> được đếm là thiếu.
    nhom: 'Cột',
    ten: "don_hang.trang_thai = 'xoa'",
    file: '21-khoi-phuc-don.sql',
    thu: () => supabase.from('don_hang').update({ trang_thai: 'xoa' }).eq('id', ID_RONG).select('id'),
  },
  {
    nhom: 'Hàm',
    ten: 'xoa_dong_nhat_ky()',
    file: '20-xoa-nhat-ky.sql',
    // Id không tồn tại: hàm chạy xong không xóa gì, chỉ kiểm tra có gọi được.
    thu: () => supabase.rpc('xoa_dong_nhat_ky', { p_id: -1 }),
  },

  // ---------- View ----------
  { nhom: 'View', ten: 'v_phieu', file: '03-views.sql', thu: () => supabase.from('v_phieu').select('id').limit(1) },
  { nhom: 'View', ten: 'v_tong_hop_cong_trinh_mac', file: '03-views.sql', thu: () => supabase.from('v_tong_hop_cong_trinh_mac').select('cong_trinh_ten').limit(1) },
  { nhom: 'View', ten: 'v_tong_hop_tai_xe', file: '03-views.sql', thu: () => supabase.from('v_tong_hop_tai_xe').select('tai_xe_ten').limit(1) },
  { nhom: 'View', ten: 'v_tong_hop_theo_ngay', file: '03-views.sql', thu: () => supabase.from('v_tong_hop_theo_ngay').select('ngay_giao').limit(1) },

  // ---------- Hàm ----------
  { nhom: 'Hàm', ten: 'la_quan_tri()', file: '02-functions.sql', thu: () => supabase.rpc('la_quan_tri') },
  { nhom: 'Hàm', ten: 'ds_tai_khoan_tai_xe()', file: '07-tao-tai-khoan.sql', thu: () => supabase.rpc('ds_tai_khoan_tai_xe') },
  {
    nhom: 'Hàm',
    ten: 'tao_tai_khoan()',
    file: '07-tao-tai-khoan.sql',
    // Email rỗng: hàm báo "Email không đúng định dạng" rồi dừng, chưa tạo gì.
    thu: () =>
      supabase.rpc('tao_tai_khoan', {
        p_email: '',
        p_mat_khau: '',
        p_ho_ten: '',
        p_vai_tro: 'tai_xe',
      }),
  },
  {
    nhom: 'Hàm',
    ten: 'dat_lai_mat_khau()',
    file: '07-tao-tai-khoan.sql',
    // Mật khẩu rỗng: hàm báo phải dài 6 ký tự rồi dừng, chưa đổi gì.
    thu: () => supabase.rpc('dat_lai_mat_khau', { p_user_id: ID_RONG, p_mat_khau: '' }),
  },
  {
    nhom: 'Hàm',
    ten: 'so_thu_tu_tiep_theo()',
    file: '03-views.sql',
    thu: () => supabase.rpc('so_thu_tu_tiep_theo', { p_thiet_bi: 'Z' }),
  },
  { nhom: 'Hàm', ten: 'so_phieu_da_ton_tai()', file: '03-views.sql', thu: () => supabase.rpc('so_phieu_da_ton_tai', { p_so: '' }) },
  {
    nhom: 'Hàm',
    ten: 'sao_chep_don_hang()',
    file: '09-don-hang.sql',
    // Id không tồn tại: hàm báo "Không tìm thấy đơn gốc" rồi dừng, chưa chép gì.
    thu: () => supabase.rpc('sao_chep_don_hang', { p_id: ID_RONG }),
  },
  {
    nhom: 'Hàm',
    ten: 'xoa_tai_khoan()',
    file: '12-quyen-xoa-admin.sql',
    // Id không tồn tại: hàm báo "Không tìm thấy tài khoản này" rồi dừng, chưa xóa gì.
    thu: () => supabase.rpc('xoa_tai_khoan', { p_user_id: ID_RONG }),
  },
];

/** true nếu lỗi nghĩa là Postgres KHÔNG có đối tượng này. */
function laLoiThieuDoiTuong(kq) {
  const ma = kq.ma || '';
  const m = (kq.tho || '').toLowerCase();
  return (
    ma === 'PGRST205' || // không thấy bảng trong schema cache
    ma === 'PGRST202' || // không thấy hàm trong schema cache
    ma === 'PGRST204' || // không thấy cột
    ma === '42P01' || // undefined_table
    ma === '42703' || // undefined_column
    ma === '42883' || // undefined_function
    ma === '23514' || // check_violation: constraint cũ chưa cho phép 'xoa'
    m.includes('schema cache') ||
    m.includes('does not exist') ||
    m.includes('could not find')
  );
}

/**
 * Chạy kiểm tra cài đặt. Trả về:
 *   { ok, data: { tong, thieu: [{nhom, ten, file}], loi: [{ten, loi}] } }
 * ok = false chỉ khi không gọi được máy chủ.
 */
export async function kiemTraCaiDatDatabase() {
  const thieu = [];
  const loi = [];

  const ketQua = await Promise.all(
    DOI_TUONG_CAI_DAT.map(async (muc) => {
      const kq = await chay(Promise.resolve(muc.thu()), 'kiểm tra ' + muc.ten);
      return { muc, kq };
    })
  );

  let matKetNoi = 0;

  for (const { muc, kq } of ketQua) {
    if (kq.ok) continue;

    if (laLoiThieuDoiTuong(kq)) {
      thieu.push({ nhom: muc.nhom, ten: muc.ten, file: muc.file });
    } else if ((kq.tho || '').toLowerCase().includes('failed to fetch')) {
      matKetNoi += 1;
      loi.push({ ten: muc.ten, loi: kq.loi });
    }
    // Lỗi khác (RLS, phiên hết hạn...) không phải là thiếu cài đặt:
    // đối tượng vẫn có, chỉ là không đọc được lúc này. Bỏ qua.
  }

  if (matKetNoi === DOI_TUONG_CAI_DAT.length) {
    return {
      ok: false,
      data: null,
      loi: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
    };
  }

  return {
    ok: true,
    data: { tong: DOI_TUONG_CAI_DAT.length, thieu, loi },
    loi: '',
  };
}

