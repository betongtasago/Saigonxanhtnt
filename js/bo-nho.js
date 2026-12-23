// =====================================================================
// js/bo-nho.js
// BỘ NHỚ ĐỆM DỮ LIỆU ĐỌC — bản Pro VIP.
//
// Vì sao cần: mỗi lần mở trang, app đọc lại 5 danh mục từ máy chủ dù
// chúng gần như không đổi. Mạng chậm (3G, wifi yếu) thì người dùng chờ
// vài giây mới dùng được. Bộ nhớ đệm giữ lại kết quả đã đọc:
//
//   - Trong 5 phút: trả NGAY từ máy, không gọi mạng.
//   - Quá 5 phút: đọc lại từ máy chủ; lỗi đường truyền thì vẫn trả bản
//     cũ kèm cờ tuCache + canhBao để trang biết đang dùng dữ liệu lưu.
//   - Mất mạng hẳn (navigator.onLine = false): trả ngay bản cũ.
//   - Gộp các lời gọi trùng nhau (nhiều chỗ cùng hỏi một lúc) thành
//     MỘT yêu cầu mạng.
//   - Tự thử lại khi lỗi đường truyền (không thử lại khi lỗi quyền hay
//     lỗi dữ liệu — thử nữa cũng vô ích).
//
// KHÓA CACHE THEO TÀI KHOẢN: máy dùng chung nhiều người, dữ liệu người
// này không được lọt sang người kia. Tiền tố khóa có mã người đang đăng
// nhập; js/auth.js gọi datNhanDienCache khi nạp phiên và xoaTatCaCache
// khi đăng xuất.
// =====================================================================

import { luuTru } from './nen-tang.js';
import { dangKetNoiMay } from './mang.js';

const PHIEN_BAN_CACHE = 'v1';
const KHOA_GOC = 'tsgtnt.cache.' + PHIEN_BAN_CACHE + '.';
const TOI_DA_MUC = 80; // giữ tối đa 80 mục để không đầy bộ nhớ

let nhanDien = 'khach'; // mã người đang đăng nhập

// Cache trong bộ nhớ của trang: đọc lại nhiều lần khỏi JSON.parse lại.
const khoTam = new Map();

// Các yêu cầu đang chạy: khóa -> Promise. Gộp lời gọi trùng.
const dangTai = new Map();

// ---------------------------------------------------------------------
// Khóa theo tài khoản
// ---------------------------------------------------------------------

function khoaDayDu(khoa) {
  return KHOA_GOC + nhanDien + ':' + String(khoa || '');
}

/**
 * Cho module auth biết ai đang đăng nhập — cache của người khác không
 * được trả cho người này. Gọi sau khi đọc được hồ sơ ở napPhien().
 */
export function datNhanDienCache(id) {
  const sach = String(id || 'khach').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'khach';
  if (sach === nhanDien) return;
  nhanDien = sach;
  khoTam.clear();
}

// ---------------------------------------------------------------------
// Đọc / ghi cache
// ---------------------------------------------------------------------

function docJson(khoa) {
  try {
    const raw = luuTru.doc(khoa);
    if (!raw) return null;
    const gt = JSON.parse(raw);
    if (!gt || typeof gt !== 'object') return null;
    if (typeof gt.luc !== 'number' || !('giaTri' in gt)) return null;
    return gt;
  } catch {
    return null;
  }
}

/** Đọc một mục trong cache. Trả { co, giaTri, luc }. */
export function docCache(khoa) {
  const k = khoaDayDu(khoa);
  const tam = khoTam.get(k);
  if (tam) return { co: true, giaTri: tam.giaTri, luc: tam.luc };

  const daLuu = docJson(k);
  if (!daLuu) return { co: false, giaTri: null, luc: 0 };

  khoTam.set(k, { giaTri: daLuu.giaTri, luc: daLuu.luc });
  return { co: true, giaTri: daLuu.giaTri, luc: daLuu.luc };
}

/** Lưu một mục vào cache. Trả true nếu lưu được. */
export function luuCache(khoa, giaTri) {
  const k = khoaDayDu(khoa);
  const luc = Date.now();
  khoTam.set(k, { giaTri, luc });

  try {
    // Dọn bớt mục cũ nếu đã quá nhiều — tránh đầy bộ nhớ.
    const dau = KHOA_GOC + nhanDien + ':';
    const cacKhoa = luuTru.cacKhoa().filter((ten) => ten.startsWith(dau));
    if (cacKhoa.length >= TOI_DA_MUC) {
      const coTuoi = cacKhoa
        .map((ten) => {
          const gt = docJson(ten);
          return { ten, luc: gt ? gt.luc : 0 };
        })
        .sort((a, b) => a.luc - b.luc);
      const soXoa = Math.max(1, Math.ceil(TOI_DA_MUC / 4));
      for (const m of coTuoi.slice(0, soXoa)) {
        luuTru.xoa(m.ten);
        khoTam.delete(m.ten);
      }
    }
    if (!luuTru.ghi(k, JSON.stringify({ luc, giaTri: giaTri ?? null }))) return false;
    return true;
  } catch {
    // Hết chỗ: xóa các mục cache khác của người này rồi thử lại một lần.
    try {
      const dau = KHOA_GOC + nhanDien + ':';
      for (const ten of luuTru.cacKhoa()) {
        if (ten.startsWith(dau) && ten !== k) luuTru.xoa(ten);
      }
      return luuTru.ghi(k, JSON.stringify({ luc, giaTri: giaTri ?? null }));
    } catch {
      return false;
    }
  }
}

/** Xóa đúng một mục cache. */
export function xoaCache(khoa) {
  const k = khoaDayDu(khoa);
  khoTam.delete(k);
  luuTru.xoa(k);
}

/**
 * Xóa mọi mục cache có khóa bắt đầu bằng các tiền tố này.
 *   xoaCacheTheoDau('dm:')            -> xóa toàn bộ danh mục
 *   xoaCacheTheoDau('dsdon:', 'dmdon:')
 */
export function xoaCacheTheoDau(...dau) {
  const cacDau = dau.filter(Boolean).map(String);
  if (!cacDau.length) return;

  const dauDayDu = cacDau.map((d) => KHOA_GOC + nhanDien + ':' + d);

  for (const k of [...khoTam.keys()]) {
    if (dauDayDu.some((p) => k.startsWith(p))) khoTam.delete(k);
  }

  try {
    for (const ten of luuTru.cacKhoa()) {
      if (dauDayDu.some((p) => ten.startsWith(p))) luuTru.xoa(ten);
    }
  } catch { /* bỏ qua */ }
}

/**
 * Xóa sạch cache của MỌI tài khoản trên máy này.
 * Gọi khi đăng xuất: máy dùng chung thì không để dữ liệu người trước
 * nằm lại trong bộ nhớ trình duyệt.
 */
export function xoaTatCaCache() {
  khoTam.clear();
  try {
    for (const ten of luuTru.cacKhoa()) {
      if (ten.startsWith(KHOA_GOC)) luuTru.xoa(ten);
    }
  } catch { /* bỏ qua */ }
  nhanDien = 'khach';
}

// ---------------------------------------------------------------------
// Đọc có cache: nguồn duy nhất cho các hàm đọc trong js/db.js
// ---------------------------------------------------------------------

function cho(ms) {
  return new Promise((gio) => setTimeout(gio, ms));
}

/** Lỗi này có phải do đường truyền (đáng thử lại) không? */
function laLoiDuongTruyen(kq) {
  const ma = String(kq?.ma || '');
  const m = String(kq?.loi || '').toLowerCase();
  if (ma === 'NETWORK' || ma === 'ECONNABORTED' || ma === 'TIMEOUT') return true;
  return (
    m.includes('mất kết nối') ||
    m.includes('failed to fetch') ||
    m.includes('network') ||
    m.includes('timeout') ||
    m.includes('load failed') ||
    m.includes('trả lời chậm')
  );
}

/**
 * Đọc dữ liệu có cache.
 *
 *   const kq = await docCoNho('dm:khach_hang', () => chay(q, '...'), {
 *     tuoiMs: 5 * 60 * 1000,
 *   });
 *
 * Tùy chọn:
 *   tuoiMs        — bản lưu còn tươi trong bao lâu (mặc định 5 phút).
 *   chiKhiMatMang — true: LUÔN đọc mạng (dữ liệu luôn mới), chỉ dùng
 *                   bản lưu khi mạng hỏng. Dùng cho báo cáo, danh sách
 *                   đơn, danh sách chuyến.
 *                   false (mặc định): dùng bản lưu khi còn tươi, không
 *                   gọi mạng. Dùng cho danh mục ít đổi.
 *
 * Trả về { ok, data, loi, ma, tho, tuCache, cu?, canhBao? }.
 *   tuCache = true  -> đang trả bản lưu trên máy.
 *   cu      = true  -> bản lưu đã cũ (mạng hỏng nên trả tạm).
 *   canhBao         -> lời nhắc nhẹ khi trả bản cũ.
 */
export function docCoNho(khoa, hamTai, { tuoiMs = 5 * 60 * 1000, chiKhiMatMang = false } = {}) {
  const k = khoaDayDu(khoa);

  // Gộp lời gọi trùng: hai chỗ cùng hỏi một khóa thì chỉ một yêu cầu mạng.
  if (dangTai.has(k)) return dangTai.get(k);

  const daCo = docCache(khoa);
  const conTuoi = daCo.co && Date.now() - daCo.luc <= tuoiMs;
  // Dùng trạng thái kết nối chung (theo plugin Network của vỏ app nếu có),
  // không gọi thẳng navigator.onLine — để trong app biết đúng lúc mất wifi.
  const dangOffline = typeof navigator !== 'undefined' && !dangKetNoiMay();

  if (daCo.co && (dangOffline || (!chiKhiMatMang && conTuoi))) {
    return Promise.resolve({
      ok: true, data: daCo.giaTri, loi: '', ma: '', tho: '',
      tuCache: true, cu: false, luc: daCo.luc,
    });
  }

  const hua = (async () => {
    // Có bản lưu rồi thì chỉ thử 1 lần (hỏng là trả bản lưu ngay, khỏi
    // bắt người dùng chờ thêm); chưa có thì 2 lần để chịu được chập chờn.
    const soLanThu = daCo.co ? 1 : 2;
    let kq = null;

    for (let lan = 0; lan < soLanThu; lan++) {
      if (lan > 0) await cho(300 * Math.pow(2, lan - 1));
      try {
        kq = await hamTai();
      } catch (e) {
        kq = {
          ok: false, data: null,
          loi: 'Không tải được dữ liệu: ' + (e?.message || 'lỗi không rõ'),
          ma: 'NETWORK', tho: e?.message || '',
        };
      }
      if (kq && kq.ok) break;
      if (!laLoiDuongTruyen(kq)) break; // lỗi quyền/dữ liệu: thử nữa cũng vậy
    }

    if (kq && kq.ok) {
      luuCache(khoa, kq.data);
      return { ...kq, tuCache: false };
    }

    if (daCo.co) {
      return {
        ok: true,
        data: daCo.giaTri,
        loi: '',
        ma: '',
        tho: '',
        tuCache: true,
        cu: true,
        luc: daCo.luc,
        canhBao: kq?.loi || 'Đang dùng dữ liệu đã lưu trên máy.',
      };
    }

    return kq || { ok: false, data: null, loi: 'Không tải được dữ liệu.', ma: '', tho: '' };
  })();

  dangTai.set(k, hua);
  const donDep = () => {
    if (dangTai.get(k) === hua) dangTai.delete(k);
  };
  hua.then(donDep, donDep);
  return hua;
}
