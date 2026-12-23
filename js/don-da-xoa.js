// =====================================================================
// js/don-da-xoa.js
// ĐƠN VỪA BỊ XÓA — để các trang biết mà tải lại dữ liệu.
//
// VẤN ĐỀ GÂY LỖI "xóa đơn rồi mà dữ liệu chuyến của đơn đó vẫn còn":
//
// Xóa một đơn KHÔNG xóa chuyến của nó, trừ khi người dùng chọn rõ
// "Xóa đơn và xóa luôn N chuyến". Chọn "chỉ xóa đơn" thì các chuyến vẫn
// còn đó — đúng như thiết kế, vì đơn khôi phục được.
//
// Nhưng trang Dữ liệu chuyến chỉ nghe Realtime trên bảng phieu. Xóa đơn
// là thay đổi trên bảng don_hang, nên trang đó không nhận được tín hiệu
// nào và giữ nguyên số cũ: chuyến của đơn đã xóa vẫn nằm trong tab
// "Chi tiết chuyến" và vẫn cộng vào khối lượng.
//
// HAI LỐI BỔ SUNG, dùng cả hai:
//  1. Realtime: trang Dữ liệu chuyến nghe thêm bảng don_hang (trong
//     js/trang-du-lieu-chuyen.js). Đây là cách chính, tức thì.
//  2. Module này: Realtime KHÔNG tới được trang đang bị trình duyệt đóng
//     băng (điện thoại tắt màn hình, tab bị hoãn). Nên bên xóa còn ghi
//     id đơn vào localStorage; trang kia tự kiểm tra lúc mở lại và lúc
//     quay lại tab.
//
// Vì sao không ghi cả vào database: đây là tín hiệu giao diện tạm, hết
// tác dụng ngay khi trang kia tải lại. Đổ vào bảng dữ liệu thật sẽ để lại
// rác và phải dọn.
// =====================================================================

import { luuTru } from './nen-tang.js';

const KHOA = 'tsgtnt.don_vua_xoa';
const SO_LUU = 50; // chỉ giữ vài chục đơn gần nhất

// Id đơn đã biết trong phiên này của trang đang chạy
const daBiet = new Set();

/**
 * Báo rằng một đơn vừa bị xóa (kèm chuyến, hoặc chỉ đánh dấu đã xóa).
 * Gọi NGAY SAU khi lệnh xóa trả về ok.
 */
export function baoDonVuaXoa(idDon) {
  if (!idDon) return;
  try {
    const cu = JSON.parse(luuTru.doc(KHOA) || '[]');
    const ds = Array.isArray(cu) ? cu : [];
    const moi = [idDon, ...ds.filter((x) => x !== idDon)].slice(0, SO_LUU);
    luuTru.ghi(KHOA, JSON.stringify(moi));
  } catch {
    // localStorage bị chặn (chế độ riêng tư): bỏ qua. Realtime vẫn lo phần
    // chính, đây chỉ là lưới an toàn.
  }
}

/**
 * Có đơn vừa bị xóa mà trang này chưa biết không?
 * Có: đánh dấu đã biết, dọn khỏi danh sách nhắc và trả về true — gọi
 * taiDuLieu() để số liệu khớp lại.
 */
export function coDonVuaXoaChuaBiet() {
  let ds = [];
  try {
    const goc = JSON.parse(luuTru.doc(KHOA) || '[]');
    ds = Array.isArray(goc) ? goc : [];
  } catch {
    ds = [];
  }

  const chuaBiet = ds.filter((id) => id && !daBiet.has(id));
  if (!chuaBiet.length) return false;

  for (const id of chuaBiet) daBiet.add(id);
  try {
    luuTru.ghi(KHOA, JSON.stringify(ds.filter((id) => !chuaBiet.includes(id))));
  } catch {
    // Không dọn được cũng không sao: đã nhớ trong biến daBiet cho phiên này.
  }
  return true;
}
