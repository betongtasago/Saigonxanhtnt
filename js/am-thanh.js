// =====================================================================
// js/am-thanh.js
// ÂM THANH "TÍT" NHẸ CHO THAO TÁC — tạo/xóa/sửa dữ liệu xong.
//
// Vì sao dùng Web Audio thay vì file mp3: không cần tải file nào, âm
// thanh được tổng hợp ngay trong trình duyệt, chạy được cả khi app
// đang chạy offline.
//
// Cách dùng (từ db.js — mọi lệnh ghi dữ liệu đi qua đó, nên chỉ cần
// gắn một chỗ):
//   import { tit } from './am-thanh.js';
//   tit('ok');     // thành công — 2 tiếng tít cao lên
//   tit('tho');    // lỗi      — 1 tiếng trầm
//   tit('xoa');    // đã xóa   — 2 tiếng tít xuống
//
// Hai điều quan trọng:
//  1. Trình duyệt CHẶN âm thanh nếu chưa có thao tác chạm/click nào.
//     Nên đây là "phần thưởng" sau thao tác, không bao giờ là âm thanh
//     tự phát — và thao tác đầu tiên có thể không có tiếng.
//  2. imLang = true thì im lặng hoàn toàn (dùng trong kiểm tra tự động).
// =====================================================================

let imLang = false;
let context = null; // AudioContext tạo LAZY — tạo sớm sẽ bị trình duyệt suspend

/** Bật/tắt im lặng (kiểm tra tự động bật để không phát tiếng). */
export function batImLang(dung = true) {
  imLang = !!dung;
}

/**
 * Phát một tiếng "tít".
 * @param {'ok'|'tho'|'xoa'} loai
 */
export function tit(loai = 'ok') {
  if (imLang) return;
  try {
    const ctx = lamContext();
    if (!ctx) return;

    // someTrình duyệt suspend context cho tới khi có tương tác người dùng
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const batDau = ctx.currentTime + 0.01;
    switch (loai) {
      case 'tho':
        chuoi(batDau, 660, 0.10, 90); // 1 tiếng
        break;
      case 'xoa':
        chuoi(batDau, 880, 0.07, 0);
        chuoi(batDau + 0.09, 587, 0.12, 0); // xuống — "đã xóa"
        break;
      case 'ok':
      default:
        chuoi(batDau, 880, 0.07, 0);
        chuoi(batDau + 0.09, 1175, 0.11, 0); // lên — "xong rồi"
        break;
    }
  } catch {
    // Không có Web Audio (trình duyệt cũ) — bỏ qua, không làm gián đoạn
    // thao tác của người dùng.
  }
}

/** Một tiếng tít: sóng sin ngắn, có envelope cho mềm tai, không "bốp". */
function chuoi(batDau, tanSo, doDai, doLech) {
  const osc = context.createOscillator();
  const tang = context.createGain();

  osc.type = 'sine';
  osc.frequency.value = tanSo;

  const vol = 0.07; // nhẹ — chỉ là tín hiệu báo, không phải chuông
  const len = batDau + doDai + doLech;
  tang.gain.setValueAtTime(0.0001, batDau);
  tang.gain.exponentialRampToValueAtTime(vol, batDau + 0.012); // lên nhanh
  tang.gain.exponentialRampToValueAtTime(0.0001, len); // tắt dần

  osc.connect(tang).connect(context.destination);
  osc.start(batDau);
  osc.stop(len + 0.02);
}

function lamContext() {
  if (!context) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    context = new C();
  }
  return context;
}
