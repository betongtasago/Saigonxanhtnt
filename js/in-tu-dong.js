// =====================================================================
// js/in-tu-dong.js
// TỰ ĐỘNG MỞ HỘP THOẠI IN — xem trước phiếu, hết ~40 giây không có ai
// thao tác gì thì tự chuyển sang mục in (window.print).
//
// CÁCH DÙNG (mỗi trang in gọi một lần trong khoiDong, sau khi đã vẽ
// phiếu xong và gán listener cho nút in):
//
//   import { batTuDongIn } from './in-tu-dong.js';
//   batTuDongIn(moHopThoaiIn, { nut: 'nut-in' });
//
// QUY TẮC:
//   - Đếm ngược 40 giây kể từ lúc phiếu vẽ xong.
//   - Hết 40 giây KHÔNG có thao tác gì -> tự mở hộp thoại in.
//   - Có thao tác (chuột, phím, chạm, cuộn) -> HỦY vĩnh viễn lần tự
//     động này: người đang đọc thì không bị bất ngờ.
//   - Bấm nút in tay -> hủy đếm ngược, in ngay (hành vi cũ giữ nguyên).
//   - Tab đang nền (document.hidden) -> tạm dừng đếm, chờ tab hiện lại
//     rồi đếm tiếp, tránh mở hộp thoại in lúc không ai thấy.
//   - Không chạy ở nơi không in được (window.print không là hàm).
// =====================================================================

import { nenTang } from './nen-tang.js';

/** Số giây chờ không thao tác rồi tự in (theo yêu cầu 21/12/2026). */
const SO_GIOY_CHO = 40;

/** Các sự kiện được coi là "đang thao tác" -> hủy tự động in. */
const SU_KIEN_THAO_TAC = ['pointerdown', 'keydown', 'wheel', 'touchstart'];

/**
 * Bật đếm ngược tự động in cho trang hiện tại.
 *
 * @param {() => void|Promise<void>} moHopThoaiIn  hàm mở hộp thoại in
 *        (chính là moHopThoaiIn sẵn có của trang).
 * @param {{nut?: string, giay?: number}} tuyChon
 *        nut  = id nút in trên trang (mặc định 'nut-in'). Bấm nút này
 *               sẽ hủy đếm ngược rồi in ngay.
 *        giay = số giây chờ, mặc định 40.
 */
export function batTuDongIn(moHopThoaiIn, tuyChon = {}) {
  if (typeof moHopThoaiIn !== 'function') return;
  if (!nenTang.coTheIn()) return; // không in được thì thôi

  const nutId = tuyChon.nut || 'nut-in';
  const giay = Number(tuyChon.giay) > 0 ? Number(tuyChon.giay) : SO_GIOY_CHO;

  /** Còn đếm hay không — mọi thao tác người hoặc nút in tay sẽ đặt về false. */
  let conDem = true;

  const huy = () => {
    conDem = false;
  };

  // ---- Nút in tay: hủy đếm ngược rồi in ngay (listener của trang) ----
  const nut = document.getElementById(nutId);
  if (nut && !nut.dataset.tuDongIn) {
    nut.dataset.tuDongIn = '1';
    // capture để chạy trước listener in gốc của trang
    nut.addEventListener('click', huy, { capture: true });
  }

  // ---- Mọi thao tác của người: hủy vĩnh viễn ----
  for (const suKien of SU_KIEN_THAO_TAC) {
    window.addEventListener(suKien, huy, { passive: true, capture: true });
  }

  // ---- Đếm ngược từng giây, có tạm dừng khi tab nền ----
  const buocMs = 250;
  let daDem = 0; // mili-giây đã đếm (chỉ khi tab hiển hiện)

  const timer = setInterval(() => {
    if (!conDem) {
      clearInterval(timer);
      return;
    }
    if (document.hidden) return; // tab nền: không tính, chờ hiện lại

    daDem += buocMs;
    if (daDem >= giay * 1000) {
      clearInterval(timer);
      if (!conDem || document.hidden) return; // an toàn kiểm thêm lần cuối
      moHopThoaiIn();
    }
  }, buocMs);
}