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

import { nenTang } from './nen-tang.js';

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

  // Trong app có plugin rung: rung nhẹ kèm tiếng; trên web không làm gì.
  nenTang.rung(loai === 'tho' ? 'nang' : 'nhe');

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

/**
 * TẮT/BẬT tạm các tiếng "tít" thường.
 *
 * Dùng cho thao tác HÀNG LOẠT: xóa 20 dòng là 20 lệnh ghi, mỗi lệnh
 * gọi tit('xoa') một lần — nghe như tiếng bíp liên tục rất khó chịu.
 * Khi tắt, cả nhóm im lặng và sau khi xong chỉ phát MỘT tiếng
 * "hoangSo" vang cho cả nhóm.
 */
export function tamImLang(dung = true) {
  imLang = !!dung;
}

/**
 * TIẾNG HOANG SỐ cho thao tác hàng loạt: vang, rõ, CHỈ MỘT lần.
 * Hai lớp sóng lệch pha + một harmonics, to gấp nhiều lần tiếng tít
 * thường và có tiếng ngân ngắn — nghe "đanh" hơn hẳn giữa tiếng ồn
 * nhà máy.
 */
export function hoangSo() {
  if (imLang) return;
  try {
    const ctx = lamContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const batDau = ctx.currentTime + 0.01;
    // Lớp 1: cao, to, dài
    chuoiVang(batDau, 1318, 0.22, 0.28);
    // Lớp 2: lệch pha nhẹ (~1310 Hz) tạo tiếng ngân dày
    chuoiVang(batDau + 0.004, 1310, 0.22, 0.18);
    // Harmonics: thêm "đout" kim loại
    chuoiVang(batDau, 2637, 0.12, 0.08);
  } catch {
    // Không có Web Audio — bỏ qua.
  }
}

/** Một tiếng vang: dùng cho hoangSo. to hơn chuoi() ~4 lần. */
function chuoiVang(batDau, tanSo, doDai, vol) {
  const osc = context.createOscillator();
  const tang = context.createGain();

  osc.type = 'triangle'; // dày hơn sine
  osc.frequency.value = tanSo;

  const len = batDau + doDai + 0.05;
  tang.gain.setValueAtTime(0.0001, batDau);
  tang.gain.exponentialRampToValueAtTime(vol, batDau + 0.008); // lên rất nhanh
  tang.gain.exponentialRampToValueAtTime(0.0001, len); // tắt dần

  osc.connect(tang).connect(context.destination);
  osc.start(batDau);
  osc.stop(len + 0.02);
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
