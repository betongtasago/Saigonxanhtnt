// =====================================================================
// js/config.js
// CẤU HÌNH DUY NHẤT CỦA ỨNG DỤNG — chỉ cần sửa file này.
//
// BẢN PRO VIP: vỏ app (Electron/Tauri/Capacitor) có thể đặt trước khi nạp
// module một đối tượng window.TSGTNT_CAU_HINH để đổi cấu hình theo từng
// môi trường (dev / thử / thật) mà không phải sửa file này:
//
//   window.TSGTNT_CAU_HINH = {
//     SUPABASE_URL: 'https://...',
//     SUPABASE_ANON_KEY: 'sb_publishable_...',
//   };
//
// Giá trị trong đó được ưu tiên hơn giá trị viết dưới đây. Cùng dạng và
// cùng quy tắc: CHỈ dùng key công khai (publishable / anon), không bao
// giờ dùng secret key.
//
// LẤY 2 GIÁ TRỊ DƯỚI ĐÂY Ở ĐÂU:
//   Supabase Dashboard -> Project Settings (bánh răng) -> API Keys
//   - Project URL          -> dán vào SUPABASE_URL
//   - Publishable key      -> dán vào SUPABASE_ANON_KEY
//     (tên cũ là "anon public", dạng một chuỗi dài bắt đầu bằng eyJ...)
//
// ⚠️ TUYỆT ĐỐI KHÔNG dán SECRET KEY vào file này.
//    Secret key (bắt đầu bằng sb_secret_) và service_role key bỏ qua TOÀN BỘ
//    RLS. File này chạy trong trình duyệt của mọi người dùng — ai bấm F12
//    cũng đọc được key trong đó, rồi đọc và xóa sạch dữ liệu công ty.
//    File này có chốt chặn: dán secret key vào sẽ bị từ chối chạy.
// =====================================================================

// Vỏ app có thể đặt trước window.TSGTNT_CAU_HINH (xem đầu file).
const CAU_HINH_NEN_TANG_DAT =
  typeof globalThis !== 'undefined' ? globalThis.TSGTNT_CAU_HINH : null;
const CAU_HINH_NEN_TANG =
  CAU_HINH_NEN_TANG_DAT && typeof CAU_HINH_NEN_TANG_DAT === 'object'
    ? CAU_HINH_NEN_TANG_DAT
    : {};

function cauHinhNenTang(ten, macDinh) {
  const v = CAU_HINH_NEN_TANG[ten];
  if (v === null || v === undefined || String(v).trim() === '') return macDinh;
  return String(v).trim();
}

export const SUPABASE_URL = cauHinhNenTang(
  'SUPABASE_URL',
  'https://ojwnyfokvdfhgfoafhgs.supabase.co'
);
export const SUPABASE_ANON_KEY = cauHinhNenTang(
  'SUPABASE_ANON_KEY',
  'sb_publishable_zssUJB6Ca-MWG9FMOlEzTQ_WkSORMFa'
);

// ---------------------------------------------------------------------
// Thông tin in trên đầu phiếu
// ---------------------------------------------------------------------
export const TEN_CONG_TY = cauHinhNenTang(
  'TEN_CONG_TY',
  'CÔNG TY CỔ PHẦN SX KD DV BÊ TÔNG TSG TNT'
);
export const KY_HIEU_PHIEU = cauHinhNenTang('KY_HIEU_PHIEU', 'TSG');

// Đường dẫn ảnh logo in trên phiếu. Đặt file logo thật vào thư mục assets/
// rồi đổi tên ở đây. Để trống thì phiếu in không có logo.
// Đang dùng logo thật của công ty: assets/logo-tsg-tnt.webp
export const LOGO_PHIEU = cauHinhNenTang('LOGO_PHIEU', 'assets/logo-tsg-tnt.webp');

// ---------------------------------------------------------------------
// Mã máy cấp hàng
// Mỗi máy tính/điện thoại dùng để cấp hàng phải có một chữ cái riêng.
// Số phiếu = chữ cái này + số thứ tự, ví dụ A0012.
// Đổi được ở trang Quản trị, không cần sửa file này.
// ---------------------------------------------------------------------
export const MA_MAY_MAC_DINH = cauHinhNenTang('MA_MAY_MAC_DINH', 'A');

// =====================================================================
// KIỂM TRA CẤU HÌNH
// Supabase có hai đời key. Cả hai đều dùng được, nhưng phải là loại
// CÔNG KHAI (dùng trong trình duyệt được), không phải loại bí mật.
//
//   Đời cũ:  anon key      = chuỗi JWT dài, bắt đầu bằng "eyJ"
//   Đời mới: publishable   = bắt đầu bằng "sb_publishable_"
//
//   KHÔNG BAO GIỜ dùng:    "sb_secret_..."  hoặc service_role
// =====================================================================

/** Đọc phần payload của một JWT, trả về object hoặc null. */
function docPayloadJwt(khoa) {
  try {
    const phanPayload = khoa.split('.')[1];
    if (!phanPayload) return null;
    // atob cần base64 chuẩn; JWT dùng base64url
    const json = atob(phanPayload.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** true nếu chuỗi key là loại bí mật (bỏ qua RLS). */
export function laKhoaBiMat(khoa) {
  if (typeof khoa !== 'string') return false;
  const k = khoa.trim();

  // Đời mới: secret key
  if (k.startsWith('sb_secret_')) return true;

  // Đời cũ: JWT có role = service_role ở phần payload
  if (k.startsWith('eyJ')) {
    const payload = docPayloadJwt(k);
    return payload?.role === 'service_role';
  }
  return false;
}

/** true nếu chuỗi key là loại công khai, dùng trong trình duyệt được. */
export function laKhoaCongKhai(khoa) {
  if (typeof khoa !== 'string') return false;
  const k = khoa.trim();
  if (laKhoaBiMat(k)) return false;

  // Đời mới: publishable key
  if (k.startsWith('sb_publishable_')) return k.length > 20;

  // Đời cũ: JWT với role = anon. Kiểm tra payload thay vì độ dài,
  // vì độ dài không nói lên điều gì về quyền hạn.
  if (k.startsWith('eyJ')) {
    const payload = docPayloadJwt(k);
    return payload?.role === 'anon';
  }

  return false;
}

/**
 * Kiểm tra đã cấu hình đúng chưa.
 * Trả về { ok, loi } — loi là câu tiếng Việt nói rõ phải làm gì.
 */
export function kiemTraCauHinh() {
  const url = String(SUPABASE_URL || '').trim();
  const khoa = String(SUPABASE_ANON_KEY || '').trim();

  if (url.includes('DAN_URL') || !url) {
    return {
      ok: false,
      loi:
        'Chưa dán Project URL. Mở js/config.js, thay DAN_URL_SUPABASE_VAO_DAY bằng ' +
        'địa chỉ project của bạn (dạng https://abcdefgh.supabase.co).',
    };
  }
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(url)) {
    return {
      ok: false,
      loi:
        'Project URL không đúng dạng. Phải là https://<mã-project>.supabase.co — ' +
        'chép lại ở Project Settings → API Keys.',
    };
  }

  if (khoa.includes('DAN_ANON') || !khoa) {
    return {
      ok: false,
      loi:
        'Chưa dán key. Mở js/config.js, thay DAN_ANON_KEY_VAO_DAY bằng ' +
        'Publishable key (hoặc anon public key) của project.',
    };
  }

  if (laKhoaBiMat(khoa)) {
    return {
      ok: false,
      biMat: true,
      loi:
        'ĐÂY LÀ SECRET KEY, KHÔNG PHẢI KEY DÙNG ĐƯỢC TRONG TRÌNH DUYỆT. ' +
        'Secret key bỏ qua toàn bộ phân quyền: ai mở trang web cũng đọc được nó ' +
        'và xóa sạch dữ liệu công ty. Hãy thu hồi key này trong Supabase ' +
        '(Project Settings → API Keys → thu hồi key bắt đầu bằng sb_secret_), ' +
        'rồi chép Publishable key (bắt đầu bằng sb_publishable_) hoặc anon public key ' +
        '(chuỗi dài bắt đầu bằng eyJ) vào js/config.js.',
    };
  }

  if (!laKhoaCongKhai(khoa)) {
    return {
      ok: false,
      loi:
        'Key này không đúng dạng. Cần Publishable key (bắt đầu bằng sb_publishable_) ' +
        'hoặc anon public key (chuỗi dài bắt đầu bằng eyJ). Chép lại ở ' +
        'Project Settings → API Keys.',
    };
  }

  return { ok: true, loi: '' };
}

/** Bản rút gọn, dùng ở những chỗ chỉ cần biết chạy được hay không. */
export function daCauHinh() {
  return kiemTraCauHinh().ok;
}
