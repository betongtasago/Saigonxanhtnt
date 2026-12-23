// =====================================================================
// js/chu-ky.js
// Ô vẽ chữ ký bằng tay trên canvas.
//
// Dùng cho ô "NGƯỜI ĐIỀU HÀNH". Tài xế không ký trên phiếu này —
// hai ô "Đại Diện Bên Giao" và "Đại Diện Bên Nhận" để trống cho ký tay
// trên giấy sau khi in.
//
// BA ĐIỀU DỄ SAI VỚI CANVAS TRÊN ĐIỆN THOẠI:
//
// 1. TỌA ĐỘ BỊ LỆCH.
//    Canvas có hai kích thước: kích thước hiển thị (CSS) và kích thước
//    điểm ảnh thật (thuộc tính width/height). Trên màn hình nét cao,
//    hai số này khác nhau, và nét vẽ sẽ lệch khỏi ngón tay nếu không
//    quy đổi. Hàm toaDoTrongCanvas() làm việc đó.
//
// 2. CUỘN TRANG KHI ĐANG VẼ.
//    Trên điện thoại, kéo ngón tay để vẽ sẽ cuộn trang nếu không chặn.
//    Phải gọi preventDefault và đặt touch-action: none trong CSS.
//
// 3. NÉT VẼ BỊ RỖ.
//    Phải nhân ma trận vẽ với tỉ lệ điểm ảnh, nếu không nét sẽ nhòe
//    hoặc mảnh như sợi chỉ trên màn hình retina.
// =====================================================================

// ---------------------------------------------------------------------
// CHỮ KÝ ĐÃ CÀI (lưu trên máy này)
//
// Vì sao lưu localStorage: chữ ký là của người điều hành ngồi ở máy
// cấp hàng, cài một lần ở trang Quản trị rồi dùng lại cho mọi phiếu.
// Không lưu theo phiếu và không bắt ký lại mỗi lần lập phiếu.
// ---------------------------------------------------------------------
import { luuTru } from './nen-tang.js';

const KHOA_CHU_KY = 'tsgtnt.chu_ky_nguoi_dieu_hanh';

/** Ảnh chữ ký đã cài (data:image/png;base64,...) hoặc chuỗi rỗng. */
export function docChuKyDaLuu() {
  try {
    return luuTru.doc(KHOA_CHU_KY) || '';
  } catch {
    return '';
  }
}

/** Lưu ảnh chữ ký cho máy này. Trả về { ok, loi }. */
export function luuChuKyDaLuu(anh) {
  if (!anh || typeof anh !== 'string' || !anh.startsWith('data:image/')) {
    return { ok: false, loi: 'Chưa có nét ký để lưu.' };
  }
  try {
    if (!luuTru.ghi(KHOA_CHU_KY, anh)) {
      return { ok: false, loi: 'Trình duyệt chặn lưu trữ. Không lưu được chữ ký trên máy này.' };
    }
    return { ok: true, loi: '' };
  } catch {
    return { ok: false, loi: 'Trình duyệt chặn lưu trữ. Không lưu được chữ ký trên máy này.' };
  }
}

export function xoaChuKyDaLuu() {
  try {
    luuTru.xoa(KHOA_CHU_KY);
  } catch {
    // Không đọc/ghi được thì coi như chưa cài.
  }
}

/**
 * Gắn chức năng vẽ vào một canvas.
 *
 *   const chuKy = taoOVeChuKy(canvas);
 *   chuKy.coNet()      -> true nếu đã có nét vẽ
 *   chuKy.layAnh()     -> chuỗi data:image/png;base64,... hoặc null
 *   chuKy.xoa()        -> xóa trắng
 *   chuKy.ganAnh(url)  -> vẽ lại một ảnh đã lưu (khi sửa phiếu)
 */
export function taoOVeChuKy(canvas, { mauNet = '#111827', doDayNet = 2.2 } = {}) {
  const ctx = canvas.getContext('2d');
  let daVe = false;
  let dangVe = false;
  let diemCuoi = null;

  // -------------------------------------------------------------------
  // 1. Chuẩn bị canvas theo tỉ lệ điểm ảnh thật
  // -------------------------------------------------------------------
  function chuanBi() {
    const tiLe = window.devicePixelRatio || 1;
    const rongHienThi = canvas.clientWidth || canvas.width;
    const caoHienThi = canvas.clientHeight || canvas.height;

    if (rongHienThi === 0 || caoHienThi === 0) return;

    // Chỉ đổi kích thước khi thật sự khác, để không xóa nét đang vẽ
    const rongThat = Math.round(rongHienThi * tiLe);
    const caoThat = Math.round(caoHienThi * tiLe);
    if (canvas.width !== rongThat || canvas.height !== caoThat) {
      canvas.width = rongThat;
      canvas.height = caoThat;
    }

    ctx.setTransform(tiLe, 0, 0, tiLe, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = mauNet;
    ctx.lineWidth = doDayNet;
  }

  function xoaTrang() {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    daVe = false;
  }

  // -------------------------------------------------------------------
  // 2. Đổi tọa độ chuột/ngón tay sang tọa độ trong canvas
  // -------------------------------------------------------------------
  function toaDoTrongCanvas(suKien) {
    const hop = canvas.getBoundingClientRect();
    const tiLeX = canvas.clientWidth / hop.width || 1;
    const tiLeY = canvas.clientHeight / hop.height || 1;
    return {
      x: (suKien.clientX - hop.left) * tiLeX,
      y: (suKien.clientY - hop.top) * tiLeY,
    };
  }

  // -------------------------------------------------------------------
  // 3. Vẽ
  // -------------------------------------------------------------------
  function batDau(diem) {
    dangVe = true;
    diemCuoi = diem;
    // Chấm một điểm: bấm một cái cũng phải để lại dấu
    ctx.beginPath();
    ctx.arc(diem.x, diem.y, doDayNet / 2, 0, Math.PI * 2);
    ctx.fillStyle = mauNet;
    ctx.fill();
    daVe = true;
  }

  function veToi(diem) {
    if (!dangVe || !diemCuoi) return;
    ctx.beginPath();
    ctx.moveTo(diemCuoi.x, diemCuoi.y);
    ctx.lineTo(diem.x, diem.y);
    ctx.stroke();
    diemCuoi = diem;
    daVe = true;
  }

  function ketThuc() {
    dangVe = false;
    diemCuoi = null;
  }

  // -------------------------------------------------------------------
  // 4. Sự kiện chuột (máy tính)
  // -------------------------------------------------------------------
  canvas.addEventListener('pointerdown', (e) => {
    // Chỉ nhận chuột trái / ngón tay / bút
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    chuanBi();
    batDau(toaDoTrongCanvas(e));
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dangVe) return;
    e.preventDefault();
    veToi(toaDoTrongCanvas(e));
  });

  canvas.addEventListener('pointerup', (e) => {
    e.preventDefault();
    ketThuc();
  });

  canvas.addEventListener('pointercancel', ketThuc);
  canvas.addEventListener('pointerleave', (e) => {
    // Rời khỏi canvas khi đang vẽ (chuột ra ngoài): kết thúc nét
    if (dangVe && e.pointerType === 'mouse') ketThuc();
  });

  // Chặn menu chuột phải khi đang vẽ, tránh bấm nhầm
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // -------------------------------------------------------------------
  // 5. Đổi kích thước cửa sổ: giữ lại nét đã vẽ
  // -------------------------------------------------------------------
  let anhTruocKhiDoi = null;
  window.addEventListener('resize', () => {
    if (!daVe) {
      chuanBi();
      return;
    }
    // Lưu ảnh cũ, đổi kích thước, vẽ lại
    try {
      anhTruocKhiDoi = canvas.toDataURL('image/png');
    } catch {
      anhTruocKhiDoi = null;
    }
    chuanBi();
    if (anhTruocKhiDoi) {
      const anh = new Image();
      anh.onload = () => {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
        ctx.drawImage(anh, 0, 0, canvas.clientWidth, canvas.clientHeight);
      };
      anh.src = anhTruocKhiDoi;
    }
  });

  // Khởi tạo
  chuanBi();

  // -------------------------------------------------------------------
  // 6. API trả ra
  // -------------------------------------------------------------------
  return {
    coNet: () => daVe,

    /**
     * Ảnh PNG base64 của chữ ký. null nếu chưa vẽ gì.
     * Ảnh này được lưu vào cột chu_ky_nguoi_dieu_hanh và in lên phiếu.
     */
    layAnh() {
      if (!daVe) return null;
      try {
        return canvas.toDataURL('image/png');
      } catch {
        return null;
      }
    },

    xoa() {
      xoaTrang();
    },

    /** Vẽ lại một ảnh đã lưu — dùng khi mở phiếu cũ để sửa. */
    ganAnh(url) {
      if (!url) {
        xoaTrang();
        return;
      }
      const anh = new Image();
      anh.onload = () => {
        chuanBi();
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
        ctx.drawImage(anh, 0, 0, canvas.clientWidth, canvas.clientHeight);
        daVe = true;
      };
      anh.onerror = () => xoaTrang();
      anh.src = url;
    },

    /** Vẽ lại kích thước — gọi khi canvas vừa được hiện ra (tab, hộp thoại). */
    lamMoi() {
      chuanBi();
    },
  };
}
