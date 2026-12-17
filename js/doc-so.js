// =====================================================================
// js/doc-so.js
// ĐỌC MỘT SỐ DO NGƯỜI DÙNG GÕ — một chỗ duy nhất cho cả ứng dụng.
//
// VÌ SAO CẦN FILE RIÊNG:
//   db.js và ui.js đều cần đọc số nhưng không import được nhau (ui.js
//   import db.js, nên db.js import lại sẽ thành vòng). Đặt logic ở đây,
//   cả hai dùng chung, không ai phải chép lại.
//
// VẤN ĐỀ ĐÃ TỪNG GẶP:
//   Code cũ xóa HẾT dấu chấm rồi mới đổi dấu phẩy thành dấu chấm. Kết quả
//   "9.5" thành 5 — khối lượng lẻ gõ bằng dấu chấm bị mất gấp đôi. Giờ
//   chấp nhận cả hai kiểu: "9.5" và "9,5" đều là 9.5.
// =====================================================================

/**
 * Đọc một số do người dùng gõ.
 *
 *   "9.5"     -> 9.5        "9,5"      -> 9.5
 *   "12"      -> 12         " 7 "      -> 7
 *   "1.234,5" -> 1234.5     "1,234.5"  -> 1234.5   (cả hai dấu: ký tự sau
 *                                                   cùng là thập phân)
 *   "1.234"   -> 1234       "1,234"    -> 1234     (3 chữ số sau dấu:
 *                                                   dấu ngăn nghìn kiểu VN)
 *   "9.50"    -> 9.5
 *   "-3"      -> -3
 *
 * Trả về NaN nếu không phải số (rỗng, chữ, hai dấu phân cách cùng kiểu...).
 *
 * @param {string|number|null|undefined} chuoi
 * @returns {number}
 */
export function docSo(chuoi) {
  if (typeof chuoi === 'number') return Number.isFinite(chuoi) ? chuoi : NaN;
  if (chuoi === null || chuoi === undefined || chuoi === '') return NaN;

  let s = String(chuoi).trim().replace(/\s/g, '');
  if (!s) return NaN;

  // Bỏ dấu + đầu; cho phép số âm.
  const am = s.startsWith('-');
  if (am || s.startsWith('+')) s = s.slice(1);

  const coCham = s.includes('.');
  const coPhay = s.includes(',');

  if (coCham && coPhay) {
    // Có cả hai: ký tự XUẤT HIỆN SAU CÙNG là dấu thập phân, ký tự kia là
    // ngăn nghìn. "1.234,5" -> 1234.5 ; "1,234.5" -> 1234.5
    const cuoi = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    const dauNganNghin = cuoi === '.' ? ',' : '.';
    // Bỏ hết dấu ngăn nghìn, rồi đổi dấu thập phân về dấu chấm.
    s = s.split(dauNganNghin).join('').replace(cuoi, '.');
  } else if (coCham) {
    // Chỉ có dấu chấm: có 1-2 chữ số sau dấu thì là thập phân ("9.5"),
    // còn lại coi là dấu ngăn nghìn kiểu Việt Nam ("1.234").
    const sau = s.split('.')[1] || '';
    if (/^\d{1,2}$/.test(sau)) {
      // giữ nguyên
    } else if (sau === '') {
      return NaN; // "9." — chấm treo, gõ dở
    } else {
      s = s.split('.').join('');
    }
  } else if (coPhay) {
    // Chỉ có dấu phẩy: "12,5" -> 12.5 ; "1,234" (3 chữ số) -> 1234
    const sau = s.split(',')[1] || '';
    if (/^\d{1,2}$/.test(sau)) s = s.replace(',', '.');
    else s = s.split(',').join('');
  }

  const n = Number(s);
  return am ? -n : n;
}

/**
 * like docSo nhưng rỗng là HỢP LỆ (trả về null thay vì NaN) — dùng cho
 * những cột số được bỏ trống: số km, BTTD...
 *
 * @returns {number|null} null nếu rỗng, NaN nếu gõ sai, còn lại là số.
 */
export function docSoHoacBoTrong(chuoi) {
  const s = typeof chuoi === 'string' ? chuoi.trim() : chuoi;
  if (s === '' || s === null || s === undefined) return null;
  return docSo(s);
}
