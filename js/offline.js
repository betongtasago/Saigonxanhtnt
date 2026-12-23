// =====================================================================
// js/offline.js
// Bộ đếm số phiếu + hàng đợi gửi khi mất mạng.
//
// BA VẤN ĐỀ PHẢI GIẢI QUYẾT CÙNG LÚC:
//
// 1. SỐ PHIẾU KHÔNG ĐƯỢC TRÙNG, KỂ CẢ KHI OFFLINE.
//    Số phiếu = mã máy (1 chữ cái) + số thứ tự 4 chữ số. Ví dụ A0012.
//    Mỗi máy giữ bộ đếm riêng trong localStorage, chỉ tăng, không bao
//    giờ reset. Hai máy khác mã thì không thể trùng. Cùng một máy thì
//    bộ đếm cục bộ bảo đảm không lặp.
//    Nếu vẫn trùng (xóa localStorage, hoặc hai máy bị gán cùng mã), lúc
//    đẩy lên server sẽ bị từ chối — khi đó tự nhảy sang số kế tiếp.
//
// 2. GỬI LẠI KHÔNG ĐƯỢC NHÂN ĐÔI PHIẾU.
//    id (UUID) sinh ngay trên trình duyệt, trước khi gửi. Gửi lại cùng
//    id thì database từ chối vì trùng khóa chính — nghĩa là phiếu đã
//    lưu rồi, không phải lỗi. Ta coi đó là thành công.
//
// 3. MẤT MẠNG KHÔNG ĐƯỢC MẤT PHIẾU.
//    Phiếu vào hàng đợi trong localStorage ngay khi bấm Lưu, trước khi
//    thử gửi. Gửi được thì xóa khỏi hàng đợi. Không gửi được thì nằm
//    đó, tự đẩy lại khi có mạng.
// =====================================================================

import { taoPhieu, soThuTuTiepTheoTuServer } from './db.js';
import { docMaMay, luuMaMay } from './db.js';
import { batImLang, tit } from './am-thanh.js';
import { luuTru } from './nen-tang.js';
import { dangKetNoiMay } from './mang.js';

// ---------------------------------------------------------------------
// Khóa localStorage
// ---------------------------------------------------------------------
const KHOA_BO_DEM = 'tsgtnt.bo_dem';   // { "A": 12, "B": 3 }
const KHOA_HANG_DOI = 'tsgtnt.hang_doi'; // [ { id, duLieu, ... } ]

// Kênh liên tab + hẹn giờ tự đồng bộ (bản Pro VIP)
const TEN_KENH_DONG_BO = 'tsgtnt.dong_bo';
let kenhDongBo = null;
let daBatDongBoTuDong = false;
let henDongBoTuDong = null;
let lanThuDongBo = 0;

// Trạng thái đồng bộ của một phiếu
export const TRANG_THAI_DONG_BO = {
  CHUA: 'chua_dong_bo',
  DA: 'da_dong_bo',
  LOI: 'loi',
};

export const NHAN_DONG_BO = {
  chua_dong_bo: 'Chưa đồng bộ',
  da_dong_bo: 'Đã đồng bộ',
  loi: 'Lỗi',
};

// ---------------------------------------------------------------------
// Đọc / ghi localStorage an toàn
// Chế độ ẩn danh của một số trình duyệt chặn localStorage và ném lỗi.
// Không được để chuyện đó làm sập trang cấp hàng.
// ---------------------------------------------------------------------
function docJson(khoa, macDinh) {
  try {
    const raw = luuTru.doc(khoa);
    if (!raw) return macDinh;
    const gt = JSON.parse(raw);
    return gt ?? macDinh;
  } catch {
    return macDinh;
  }
}

function ghiJson(khoa, giaTri) {
  try {
    return luuTru.ghi(khoa, JSON.stringify(giaTri));
  } catch {
    return false;
  }
}

// =====================================================================
// PHẦN 1 — MÃ MÁY VÀ SỐ PHIẾU
// =====================================================================

/**
 * Mã máy hiện tại. Nếu chưa đặt, dùng mặc định từ config và lưu lại.
 * Trả về một chữ cái A-Z.
 */
export function maMayHienTai(maMacDinh = 'A') {
  const daCo = docMaMay();
  if (daCo && /^[A-Z]$/.test(daCo)) return daCo;

  const sach = String(maMacDinh || 'A').trim().toUpperCase().slice(0, 1);
  const chon = /^[A-Z]$/.test(sach) ? sach : 'A';
  luuMaMay(chon);
  return chon;
}

/** Đọc bộ đếm của một máy. Trả về số đã dùng gần nhất (0 nếu chưa dùng). */
export function docBoDem(thietBi) {
  const tatCa = docJson(KHOA_BO_DEM, {});
  const n = Number(tatCa[thietBi]);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** Ghi bộ đếm. Chỉ tăng, không bao giờ lùi. */
export function ghiBoDem(thietBi, soThuTu) {
  const tatCa = docJson(KHOA_BO_DEM, {});
  const hienTai = Number(tatCa[thietBi]) || 0;
  // Không cho lùi: nếu vì lý do gì đó truyền vào số nhỏ hơn, giữ số lớn.
  tatCa[thietBi] = Math.max(hienTai, soThuTu);
  ghiJson(KHOA_BO_DEM, tatCa);
}

/** Ghép mã máy + số thứ tự thành số phiếu. 12 -> "A0012". */
export function taoSoPhieu(thietBi, soThuTu) {
  const so = String(Math.max(0, Math.floor(Number(soThuTu) || 0))).padStart(4, '0');
  return String(thietBi || 'A') + so;
}

/**
 * Cấp một số phiếu mới cho máy này.
 * Tăng bộ đếm NGAY và lưu xuống localStorage trước khi trả về, để nếu
 * trình duyệt sập giữa chừng thì lần sau không cấp lại số cũ.
 *
 * Trả về { thietBi, soThuTu, soPhieu }.
 */
export function capSoPhieu(maMacDinh = 'A') {
  const thietBi = maMayHienTai(maMacDinh);
  const soThuTu = docBoDem(thietBi) + 1;
  ghiBoDem(thietBi, soThuTu);
  return { thietBi, soThuTu, soPhieu: taoSoPhieu(thietBi, soThuTu) };
}

/**
 * Đồng bộ bộ đếm cục bộ với server.
 * Gọi khi máy mới cài, hoặc khi nghi bộ đếm bị lệch (xóa localStorage).
 * Không bao giờ làm bộ đếm lùi.
 */
export function dongBoBoDem(thietBi, soThuTuTrenServer) {
  const n = Number(soThuTuTrenServer);
  if (!Number.isFinite(n) || n <= 0) return;
  ghiBoDem(thietBi, n - 1); // -1 vì số trên server là số SẼ dùng, chưa dùng
}

// =====================================================================
// PHẦN 2 — HÀNG ĐỢI GỬI
// =====================================================================

/** Đọc toàn bộ hàng đợi. */
export function docHangDoi() {
  const ds = docJson(KHOA_HANG_DOI, []);
  return Array.isArray(ds) ? ds : [];
}

function ghiHangDoi(ds) {
  return ghiJson(KHOA_HANG_DOI, ds);
}

/** Số phiếu đang chờ gửi. Dùng cho băng báo mạng. */
export function soPhieuChoGui() {
  return docHangDoi().length;
}

/**
 * Đưa một phiếu vào hàng đợi.
 * Gọi NGAY khi người dùng bấm Lưu, TRƯỚC khi thử gửi. Nhờ vậy tắt máy
 * đột ngột cũng không mất phiếu.
 */
export function themVaoHangDoi(duLieu) {
  const ds = docHangDoi();

  // Nếu id này đã có trong hàng đợi thì thay, không thêm trùng
  const viTri = ds.findIndex((m) => m.id === duLieu.id);
  const muc = {
    id: duLieu.id,
    duLieu,
    soLanThu: viTri >= 0 ? (ds[viTri].soLanThu || 0) : 0,
    loiCuoi: '',
    lucTao: viTri >= 0 ? ds[viTri].lucTao : new Date().toISOString(),
  };

  if (viTri >= 0) ds[viTri] = muc;
  else ds.push(muc);

  if (!ghiHangDoi(ds)) {
    return { ok: false, loi: 'Trình duyệt chặn lưu trữ nên không xếp phiếu vào hàng đợi được. Đừng đóng tab; thử lưu lại khi có mạng.' };
  }
  // Báo cho phần tự đồng bộ (và các tab khác) biết vừa có phiếu mới.
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('tsgtnt:hang-doi-moi'));
  }
  return { ok: true, loi: '' };
}

/** Xóa một phiếu khỏi hàng đợi (đã gửi xong). */
export function xoaKhoiHangDoi(id) {
  const ds = docHangDoi().filter((m) => m.id !== id);
  ghiHangDoi(ds);
}

/** Đánh dấu một phiếu gửi lỗi, giữ lại để thử tiếp. */
function danhDauLoi(id, loi) {
  const ds = docHangDoi();
  const muc = ds.find((m) => m.id === id);
  if (!muc) return;
  muc.soLanThu = (muc.soLanThu || 0) + 1;
  muc.loiCuoi = String(loi || '').slice(0, 300);
  ghiHangDoi(ds);
}

/**
 * Cập nhật số phiếu của một mục trong hàng đợi.
 * Dùng khi server báo trùng số: cấp số mới rồi gửi lại.
 */
function doiSoTrongHangDoi(id, thietBi, soThuTu, soPhieu) {
  const ds = docHangDoi();
  const muc = ds.find((m) => m.id === id);
  if (!muc) return;
  muc.duLieu.thiet_bi = thietBi;
  muc.duLieu.so_thu_tu = soThuTu;
  muc.duLieu.so_phieu = soPhieu;
  ghiHangDoi(ds);
}

// ---------------------------------------------------------------------
// Phân loại lỗi khi gửi
// ---------------------------------------------------------------------

/**
 * Lỗi này có phải do mất mạng không?
 * Mất mạng thì phải GIỮ phiếu lại, không được đánh dấu lỗi vĩnh viễn.
 */
export function laLoiMang(ketQua) {
  const m = String(ketQua?.loi || '').toLowerCase();
  const ma = String(ketQua?.ma || '');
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
 * Lỗi trùng khóa. Có hai loại, phải xử lý KHÁC NHAU:
 *
 *   trùng id       -> phiếu ĐÃ LƯU rồi (gửi lại lần hai). Coi là xong.
 *   trùng số phiếu -> máy khác đã dùng số này. Cấp số mới, gửi lại.
 *
 * Nhầm hai loại này là mất phiếu: nếu trùng số phiếu bị hiểu thành trùng id
 * thì phiếu bị coi là "đã lưu", xóa khỏi hàng đợi, và biến mất mà chưa hề
 * lên máy chủ.
 *
 * Vì vậy phải đọc thông điệp GỐC của Postgres (ketQua.tho), không đọc bản
 * dịch tiếng Việt. Bản gốc chứa tên ràng buộc:
 *   phieu_so_phieu_key  -> trùng số phiếu
 *   phieu_pkey          -> trùng khóa chính (id)
 */
export function phanLoaiTrungKhoa(ketQua) {
  if (String(ketQua?.ma || '') !== '23505') return 'khong_phai';

  // Ưu tiên thông điệp gốc; nếu không có thì dùng bản dịch
  const goc = String(ketQua?.tho || '').toLowerCase();
  const dich = String(ketQua?.loi || '').toLowerCase();
  const m = goc || dich;

  // Tên ràng buộc của số phiếu (xem sql/01-schema.sql)
  if (m.includes('so_phieu') || m.includes('số phiếu')) return 'trung_so_phieu';

  // Khóa chính
  if (m.includes('phieu_pkey') || m.includes('pkey') || m.includes('primary key')) return 'trung_id';

  // Không nói rõ: đoán theo khả năng cao hơn.
  // Trùng id là chuyện thường (gửi lại khi mạng chập chờn); trùng số phiếu
  // là chuyện hiếm. Nhưng đoán sai theo hướng này sẽ làm mất phiếu, nên
  // chọn hướng an toàn: coi là trùng số phiếu để được cấp số mới và gửi lại.
  // Gửi lại một phiếu đã lưu với số mới sẽ tạo bản trùng — nhưng thà có
  // một phiếu trùng còn hơn mất hẳn một phiếu chưa lên máy chủ.
  return 'trung_so_phieu';
}

// ---------------------------------------------------------------------
// Gửi một phiếu
// ---------------------------------------------------------------------

/**
 * Gửi một phiếu lên server, có xử lý trùng số và gửi lại.
 *
 * Trả về { ok, daLuu, loi, conCho }.
 *   ok      = gửi xong (kể cả khi phiếu đã có sẵn trên server)
 *   daLuu   = phiếu chắc chắn nằm trên server
 *   conCho  = phải giữ lại trong hàng đợi để thử sau (mất mạng)
 */
async function guiMotPhieu(muc, maMacDinh, soLanThuLaiToiDa = 4) {
  let duLieu = { ...muc.duLieu };

  for (let lan = 0; lan < soLanThuLaiToiDa; lan++) {
    const kq = await taoPhieu(duLieu);

    if (kq.ok) return { ok: true, daLuu: true, loi: '', conCho: false };

    // Mất mạng: giữ lại, không thử tiếp (thử nữa cũng vô ích)
    if (laLoiMang(kq)) {
      return { ok: false, daLuu: false, loi: kq.loi, conCho: true };
    }

    const loaiTrung = phanLoaiTrungKhoa(kq);

    // Trùng id: phiếu đã lưu rồi. Gửi lại lần hai thì đây là kết quả đúng.
    if (loaiTrung === 'trung_id') {
      return { ok: true, daLuu: true, loi: '', conCho: false };
    }

    // Trùng số phiếu: cấp số mới rồi thử lại ngay
    if (loaiTrung === 'trung_so_phieu') {
      const thietBi = duLieu.thiet_bi || maMacDinh;
      const soVuaTrung = Number(duLieu.so_thu_tu) || 0;

      // CÁCH 1 (tốt nhất): hỏi thẳng server số kế tiếp. Một lần là xong,
      // dù bộ đếm cục bộ lệch bao xa.
      const tuServer = await soThuTuTiepTheoTuServer(thietBi);
      let soMoi;

      if (tuServer.ok && tuServer.data > 0) {
        soMoi = tuServer.data;
        // Ghi bộ đếm lên ĐÚNG số vừa dùng, không phải số-1: lần cấp sau
        // phải ra số kế tiếp, và bộ đếm phải phản ánh số đã dùng thật.
        ghiBoDem(thietBi, soMoi);
      } else {
        // CÁCH 2 (khi không gọi được server): nhảy vượt qua số vừa trùng.
        // Bước nhảy tăng dần 1, 2, 4, 8... vì không biết server đã dùng
        // tới đâu. Nhảy đều 1 bước thì khoảng trống lớn sẽ hết lượt thử.
        // Không nhảy gì cả thì bộ đếm đang ở 0 sẽ cấp lại đúng số vừa
        // trùng — vòng lặp không lối thoát.
        const buocNhay = Math.pow(2, lan);
        soMoi = soVuaTrung + buocNhay;
        ghiBoDem(thietBi, soMoi - 1);
      }

      const soPhieuMoi = taoSoPhieu(thietBi, soMoi);
      duLieu = { ...duLieu, thiet_bi: thietBi, so_thu_tu: soMoi, so_phieu: soPhieuMoi };
      doiSoTrongHangDoi(muc.id, thietBi, soMoi, soPhieuMoi);
      continue;
    }

    // Lỗi khác (quyền, dữ liệu sai): không tự thử lại được
    return { ok: false, daLuu: false, loi: kq.loi, conCho: false };
  }

  return {
    ok: false,
    daLuu: false,
    loi: 'Đã thử cấp lại số phiếu nhiều lần nhưng vẫn trùng.',
    conCho: false,
  };
}

// ---------------------------------------------------------------------
// Đẩy toàn bộ hàng đợi
// ---------------------------------------------------------------------

let dangDay = false;
let huaDangDay = null;

/**
 * Chạy một việc trong KHÓA LIÊN TAB.
 * Vì sao cần: hai tab cùng đẩy hàng đợi là hai tab cùng hỏi "số kế tiếp"
 * và cùng gửi một phiếu — số phiếu có thể nhảy hoặc trùng. Khóa của trình
 * duyệt (navigator.locks) bảo đảm chỉ một tab đẩy tại một thời điểm.
 * Trình duyệt cũ không có locks thì chạy như trước (vẫn có cờ dangDay
 * chặn hai lời gọi trong cùng một tab).
 */
async function trongKhoaDongBo(ham) {
  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    return navigator.locks.request('tsgtnt.dong_bo_phieu', { mode: 'exclusive' }, ham);
  }
  return ham();
}

/** Báo cho trang (và các tab khác) biết vừa gửi được phiếu. */
function phatDaGui(daGui, conLai) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('tsgtnt:da-gui-hang-doi', { detail: { daGui, conLai } })
  );
  try {
    if (kenhDongBo) kenhDongBo.postMessage({ loai: 'da_gui', daGui, conLai });
  } catch { /* kênh liên tab lỗi: bỏ qua */ }
}

/**
 * Đẩy toàn bộ hàng đợi lên server, theo đúng thứ tự đã tạo.
 *
 * Gọi hàm này: khi trang vừa tải, khi trình duyệt báo có mạng lại,
 * và sau mỗi lần lưu phiếu mới.
 *
 * Trả về { daGui, conLai, loi }.
 */
export async function dayHangDoi({ maMacDinh = 'A' } = {}) {
  // Có lần đẩy khác đang chạy (cùng tab): chờ nó xong.
  // Nếu nó xong mà vẫn còn phiếu (phiếu vừa thêm trong lúc đẩy, hoặc
  // lỗi thật giữ phiếu lại) thì đẩy tiếp phần còn lại — trừ khi lần
  // trước đã gặp lỗi đường truyền, khi đó để bộ tự đồng bộ thử lại.
  if (dangDay) {
    if (!huaDangDay) return { daGui: 0, conLai: soPhieuChoGui(), loi: '' };
    const kqTruoc = await huaDangDay;
    if (soPhieuChoGui() === 0) return kqTruoc;
    if (kqTruoc && !kqTruoc.loi && kqTruoc.conLai > 0) return dayHangDoi({ maMacDinh });
    return kqTruoc;
  }
  dangDay = true;

  const hua = trongKhoaDongBo(async () => {
    let daGui = 0;
    let loiDauTien = '';

    // Đẩy hàng đợi KHÔNG phải thao tác người dùng đang chờ: đây là máy
    // tự đẩy lại phiếu cũ lúc mở trang hoặc khi có mạng lại. Nếu để
    // nguyên, mỗi lần mở trang sẽ có một tiếng "tít" vô cớ.
    batImLang(true);

    try {
      // Mỗi vòng đọc lại hàng đợi. Mục đã thử trong vòng này mà lỗi
      // (bị giữ lại) thì không thử lại lần nữa; phiếu MỚI thêm vào
      // trong lúc đang đẩy thì vẫn được gửi luôn trong lượt này.
      const daThu = new Set();

      while (true) {
        const ds = docHangDoi();
        const muc = ds.find((m) => !daThu.has(m.id));
        if (!muc) break;
        daThu.add(muc.id);

        const kq = await guiMotPhieu(muc, maMacDinh);

        if (kq.ok) {
          xoaKhoiHangDoi(muc.id);
          daGui++;
          continue;
        }

        if (kq.conCho) {
          // Mất mạng: dừng cả hàng đợi, thử lại sau. Không đánh dấu lỗi.
          if (!loiDauTien) loiDauTien = kq.loi;
          break;
        }

        // Lỗi thật: giữ lại kèm lý do để người dùng thấy và xử lý
        danhDauLoi(muc.id, kq.loi);
        if (!loiDauTien) loiDauTien = kq.loi;
      }
    } finally {
      batImLang(false);
    }

    // Tự đẩy thành công (không ai bấm nút nào): một tiếng nhỏ để biết là
    // phiếu cũ đã lên mạng. Không có gì để tít thì không phát.
    if (daGui > 0) {
      tit('ok');
      phatDaGui(daGui, soPhieuChoGui());
    }

    return { daGui, conLai: soPhieuChoGui(), loi: loiDauTien };
  });

  huaDangDay = hua;
  try {
    return await hua;
  } finally {
    if (huaDangDay === hua) huaDangDay = null;
    dangDay = false;
  }
}

/** Đọc hàng đợi kèm thông tin để hiển thị (số phiếu, lỗi, số lần thử). */
export function docHangDoiDeHien() {
  return docHangDoi().map((m) => ({
    id: m.id,
    soPhieu: m.duLieu?.so_phieu || '(chưa có số)',
    khachHang: m.duLieu?.khach_hang_ten || '',
    congTrinh: m.duLieu?.cong_trinh_ten || '',
    ngayGiao: m.duLieu?.ngay_giao || '',
    luongXuat: m.duLieu?.luong_xuat ?? '',
    soLanThu: m.soLanThu || 0,
    loiCuoi: m.loiCuoi || '',
    lucTao: m.lucTao || '',
  }));
}

/** Xóa một mục khỏi hàng đợi theo id — dùng khi người dùng bỏ phiếu kẹt. */
export function boPhieuKet(id) {
  xoaKhoiHangDoi(id);
}

// =====================================================================
// PHẦN 3 — THEO DÕI MẠNG
// =====================================================================

/**
 * Gắn theo dõi mạng. Gọi hàm trả về để gỡ khi rời trang.
 *
 *   const go = theoDoiMang({
 *     khiDoiTrangThai: ({ coMang, soCho }) => { ... }
 *   });
 */
export function theoDoiMang({ khiDoiTrangThai } = {}) {
  const bao = () => {
    if (typeof khiDoiTrangThai !== 'function') return;
    khiDoiTrangThai({
      coMang: dangKetNoiMay(),
      soCho: soPhieuChoGui(),
    });
  };

  const khiCoMang = async () => {
    bao();
    // Có mạng lại: đẩy ngay những gì đang chờ
    if (soPhieuChoGui() > 0) {
      await dayHangDoi();
      bao();
    }
  };

  window.addEventListener('online', khiCoMang);
  window.addEventListener('offline', bao);

  // Trạng thái ban đầu
  bao();

  return () => {
    window.removeEventListener('online', khiCoMang);
    window.removeEventListener('offline', bao);
  };
}

/**
 * Máy có đang có mạng không.
 * Trong app (Capacitor): dùng trạng thái của plugin Network nếu có —
 * navigator.onLine trên WebView có lúc báo sai khi vừa mất wifi.
 * Web: như trước (navigator.onLine).
 */
export function dangCoMang() {
  return dangKetNoiMay();
}

// =====================================================================
// TỰ ĐỘNG ĐỒNG BỘ — bản Pro VIP
//
// Vì sao cần: trước đây hàng đợi chỉ được đẩy khi mở trang, khi bấm
// "Gửi", hoặc khi trang cấp hàng đang mở nhận sự kiện online. Máy để
// tab Báo cáo lại mất mạng rồi có mạng lại thì phiếu vẫn nằm đó tới
// lần mở trang sau. Ở đây một bộ hẹn giờ nền tự đẩy lại, có thử lại
// theo cấp số nhân (15s → 30s → 60s → ... tối đa 5 phút) để không
// quay số liên tục khi mạng chập chờn.
//
// Gọi một lần ở thanh trên cùng (js/thanh-tren.js) — mọi trang đều có.
// Trả về hàm gỡ (không bắt buộc gọi).
// =====================================================================
export function batDauDongBoTuDong() {
  if (daBatDongBoTuDong || typeof window === 'undefined') return () => {};
  daBatDongBoTuDong = true;

  function datHen(ms) {
    if (henDongBoTuDong) clearTimeout(henDongBoTuDong);
    henDongBoTuDong = setTimeout(() => {
      henDongBoTuDong = null;
      chayTuDong();
    }, Math.max(800, ms));
  }

  async function chayTuDong() {
    if (soPhieuChoGui() === 0) {
      lanThuDongBo = 0;
      return;
    }
    // Tab đang ẩn: để yên, quay lại tab sẽ thử tiếp (đỡ tốn pin).
    if (document.visibilityState === 'hidden') return;

    if (dangCoMang() && !dangDay) {
      const kq = await dayHangDoi({ maMacDinh: maMayHienTai('A') });
      if (kq.daGui > 0 || kq.conLai === 0) {
        lanThuDongBo = 0;
        if (kq.conLai > 0) datHen(15000);
        return;
      }
    }

    lanThuDongBo = Math.min(lanThuDongBo + 1, 6);
    const cho = Math.min(5 * 60 * 1000, 15000 * Math.pow(2, lanThuDongBo - 1));
    datHen(cho);
  }

  // Kênh liên tab: tab này vừa gửi xong thì tab kia cũng biết để cập
  // nhật bảng "Phiếu chờ gửi" và cập nhật số phiếu còn lại.
  try {
    if (typeof BroadcastChannel === 'function') {
      kenhDongBo = new BroadcastChannel(TEN_KENH_DONG_BO);
      kenhDongBo.addEventListener('message', (suKien) => {
        const du = suKien?.data;
        if (!du || du.loai !== 'da_gui') return;
        window.dispatchEvent(
          new CustomEvent('tsgtnt:da-gui-hang-doi', {
            detail: { daGui: du.daGui || 0, conLai: soPhieuChoGui() },
          })
        );
        if (soPhieuChoGui() > 0) {
          lanThuDongBo = 0;
          datHen(1200);
        }
      });
    }
  } catch {
    kenhDongBo = null;
  }

  const khiCoMang = () => {
    lanThuDongBo = 0;
    if (soPhieuChoGui() > 0) datHen(700);
  };
  const khiHienLai = () => {
    if (document.visibilityState === 'visible' && soPhieuChoGui() > 0) {
      lanThuDongBo = 0;
      datHen(700);
    }
  };
  const khiMangDoi = (suKien) => {
    if (suKien?.detail?.coMang) khiCoMang();
  };
  const khiHangDoiMoi = () => {
    if (soPhieuChoGui() > 0) {
      lanThuDongBo = 0;
      datHen(900);
    }
  };

  window.addEventListener('online', khiCoMang);
  window.addEventListener('tsgtnt:hang-doi-moi', khiHangDoiMoi);
  window.addEventListener('tsgtnt:mang-thay-doi', khiMangDoi);
  document.addEventListener('visibilitychange', khiHienLai);

  // Còn phiếu tồn từ lần dùng trước: thử gửi lại ngay sau khi trang mở.
  if (soPhieuChoGui() > 0) datHen(1200);

  return () => {
    daBatDongBoTuDong = false;
    if (henDongBoTuDong) {
      clearTimeout(henDongBoTuDong);
      henDongBoTuDong = null;
    }
    window.removeEventListener('online', khiCoMang);
    window.removeEventListener('tsgtnt:hang-doi-moi', khiHangDoiMoi);
    window.removeEventListener('tsgtnt:mang-thay-doi', khiMangDoi);
    document.removeEventListener('visibilitychange', khiHienLai);
    try { if (kenhDongBo) kenhDongBo.close(); } catch { /* bỏ qua */ }
    kenhDongBo = null;
  };
}
