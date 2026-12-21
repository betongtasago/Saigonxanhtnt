// =====================================================================
// js/ma-mac.js
// SINH MÃ MÁC BÊ TÔNG THEO QUY TẮC GỘP CẤP BỀN + PHỤ GIA.
//
// Mã mác hiển thị = mác nén + độ sụt + cấp bền + phụ gia chống thấm,
// viết sát nhau, KHÔNG dấu gạch nối:
//
//     M{mac}S{độ sụt}{cấp bền}{phụ gia}
//
// Ví dụ: mac 200, độ sụt 10, R28, B6   ->   M200S10R28B6
//          mac 250, độ sụt 12 +/-2, R14 ->   M250S12R14
//
// Vì sao tách riêng: cả trang đơn hàng lẫn trang cấp hàng cùng cần một
// quy tắc duy nhất; gộp vào db.js thì db.js phải biết về giao diện, gộp
// vào từng trang thì hai nơi dễ lệch nhau.
// =====================================================================

/**
 * Bỏ phần không phải chữ số ở ĐẦU chuỗi số: "10 +/-2" -> "10",
 * "12 +/-2 cm" -> "12". Không có gì thì trả về ''.
 */
export function soDoSut(chuoi) {
  const s = String(chuoi == null ? '' : chuoi).trim();
  const m = s.match(/^(\d+(?:[.,]\d+)?)/);
  return m ? m[1].replace(',', '.') : '';
}

/**
 * Sinh mã mác gộp. thiếu gì thì thiếu nấy, không chèn ký tự rỗng.
 *
 * @param {object} p
 * @param {string} p.mac        mã mác, ví dụ 'M200' hoặc 'M10S1028'
 * @param {string} p.doSut      độ sụt, ví dụ '10' hoặc '10 +/-2'
 * @param {string} p.capBen     cấp bền, ví dụ 'R28'
 * @param {string} p.phuGia     phụ gia chống thấm, ví dụ 'B6'
 * @returns {string} ví dụ 'M200S10R28B6'
 */
export function sinhMaMac({ mac = '', doSut = '', capBen = '', phuGia = '' } = {}) {
  const phanMac = String(mac || '').trim();
  const ds = soDoSut(doSut);
  const cb = String(capBen || '').trim().toUpperCase();
  const pg = String(phuGia || '').trim().toUpperCase();

  if (!phanMac && !ds && !cb && !pg) return '';
  return phanMac + (ds ? 'S' + ds : '') + cb + pg;
}

/**
 * Mã mác ĐANG CÒN SỬA ĐƯỢC: gộp từ mác + độ sụt + cấp bền + phụ gia.
 * Nếu chưa chọn gì (đơn cũ) thì trả về đúng giá trị đã lưu, không bịa.
 *
 * @param {object} donHoacPhieu bản ghi đơn hàng hoặc phiếu
 * @returns {string}
 */
export function maMacHienThi(donHoacPhieu) {
  const p = donHoacPhieu || {};
  const mac = String(p.ma_mac || '').trim();
  const ds = String(p.do_sut || '').trim();
  const cb = String(p.cap_ben || '').trim();
  const pg = String(p.phu_gia || '').trim();

  // Chưa chọn gì thêm: giữ nguyên bản lưu.
  if (!ds && !cb && !pg) return mac;
  return sinhMaMac({ mac, doSut: ds, capBen: cb, phuGia: pg }) || mac;
}