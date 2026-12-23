// =====================================================================
// js/nen-tang.js
// LỚP NỀN TẢNG — để webapp sau này đóng gói thành ứng dụng PC
// (Electron / Tauri) và điện thoại iOS / Android (Capacitor) mà không
// phải sửa lại logic ở các trang.
//
// Không cần cài gì hôm nay: không có vỏ app thì mọi hàm ở đây chạy đúng
// như web hiện tại. Khi có vỏ app, vỏ app đặt trước khi nạp module một
// đối tượng (preload script / native bridge):
//
//   window.TSGTNT_NEN_TANG = {
//     loai: 'electron' | 'tauri' | 'capacitor',
//     heDieuHanh: 'ios' | 'android' | 'windows' | 'macos' | 'linux',
//     // Lưu trữ ĐỒNG BỘ (cùng giao diện với localStorage):
//     luuTru: {
//       doc(khoa) -> chuoi | null,
//       ghi(khoa, chuoi) -> void | boolean,
//       xoa(khoa) -> void,
//       cacKhoa() -> string[],
//     },
//     // In trang hiện tại (Electron: webContents.print; iOS/Android: plugin
//     // máy in). Trả true / Promise<true> khi đã nhận; false để dùng dự phòng.
//     in() -> boolean | Promise<boolean>,
//     // Lưu file (Excel, ảnh phiếu). Trả true / Promise<true>;
//     // false / Promise<false> để rơi xuống cách của web (thẻ tải xuống).
//     taiFile(blob, tenFile) -> boolean | Promise<boolean>,
//     // Mở bảng chia sẻ của hệ điều hành với một File (ảnh phiếu, xlsx).
//     chiaSeFile(file, tieuDe) -> boolean | Promise<boolean>,
//     // Rung nhẹ (không bắt buộc).
//     rung(kieu) -> void,        // kieu = 'nhe' | 'vua' | 'nang'
//     // Thoát ứng dụng (không bắt buộc, mặc định dùng Capacitor App).
//     thoatApp() -> void,
//   };
//
// Nếu KHÔNG có vỏ app nhưng có cài plugin Capacitor chuẩn (Network,
// Filesystem/Share, Haptics, App) thì lớp này tự dùng các plugin đó.
//
// CON ĐƯỜNG WEB GIỮ NGUYÊN:
//   - In: mở tab mới in-phieu.html (window.open) — như trước.
//   - Tải file: thẻ <a download> — như trước.
//   - Lưu trữ: localStorage — như trước.
// Trong app:
//   - In: mở trang in CÙNG TAB (giữ phiên đăng nhập vì cùng WebView),
//     in bằng cầu nối/plugin, đóng bằng nút quay lại hoặc phím Esc.
//   - Tải file: bảng chia sẻ của hệ điều hành (Zalo, Lưu vào Tệp...).
//   - Lưu trữ: cầu nối lưu trữ của vỏ app (nếu có), không có thì
//     localStorage của WebView (trong app cũng được lưu lại qua lần mở sau).
// =====================================================================

const G = typeof globalThis !== 'undefined' ? globalThis : window;

// ---------------------------------------------------------------------
// 1. NHẬN BIẾT MÔI TRƯỜNG
// ---------------------------------------------------------------------

const VO_APP = G.TSGTNT_NEN_TANG && typeof G.TSGTNT_NEN_TANG === 'object'
  ? G.TSGTNT_NEN_TANG
  : null;

const CAPACITOR = G.Capacitor && typeof G.Capacitor === 'object' ? G.Capacitor : null;

function loaiCapacitorLaNative() {
  try {
    if (!CAPACITOR) return false;
    if (typeof CAPACITOR.isNativePlatform === 'function') return CAPACITOR.isNativePlatform() === true;
    if (typeof CAPACITOR.getPlatform === 'function') return CAPACITOR.getPlatform() !== 'web';
  } catch { /* bỏ qua */ }
  return false;
}

function doanHeDieuHanhTuUA() {
  const ua = String((G.navigator && G.navigator.userAgent) || '');
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macos';
  if (/Linux|X11/i.test(ua)) return 'linux';
  return 'khac';
}

function doanLoai() {
  if (VO_APP && VO_APP.loai) return String(VO_APP.loai);
  if (loaiCapacitorLaNative()) return 'capacitor';
  try {
    if (G.process && G.process.versions && G.process.versions.electron) return 'electron';
  } catch { /* bỏ qua */ }
  if (/Electron/i.test(String((G.navigator && G.navigator.userAgent) || ''))) return 'electron';
  if (G.__TAURI__ || G.__TAURI_INTERNALS__) return 'tauri';
  return 'web';
}

function doanHeDieuHanh() {
  if (VO_APP && VO_APP.heDieuHanh) return String(VO_APP.heDieuHanh);
  try {
    if (CAPACITOR && typeof CAPACITOR.getPlatform === 'function') {
      const p = String(CAPACITOR.getPlatform());
      if (p === 'ios' || p === 'android') return p;
    }
  } catch { /* bỏ qua */ }
  return doanHeDieuHanhTuUA();
}

const loai = doanLoai();
const heDieuHanh = doanHeDieuHanh();
const trongApp = loai !== 'web';
const laDiDong =
  heDieuHanh === 'ios' ||
  heDieuHanh === 'android' ||
  /Android|iPhone|iPad|iPod|Mobile/i.test(String((G.navigator && G.navigator.userAgent) || ''));
const laMayTinh = !laDiDong;

// Gắn lớp vào <html> để CSS tối ưu theo từng nền tảng (xem css/pro.css).
// Dùng <html> (không phải <body>) vì script nạp cuối trang hoặc cuối body.
function danLopNenTang() {
  try {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const html = document.documentElement;
    html.classList.add('nen-tang', 'nen-tang--' + loai, 'nen-tang--' + heDieuHanh);
    html.classList.add(laDiDong ? 'nen-tang--di-dong' : 'nen-tang--may-tinh');
    html.classList.add(trongApp ? 'nen-tang--trong-app' : 'nen-tang--tren-web');
    html.dataset.nenTang = loai;
    html.dataset.heDieuHanh = heDieuHanh;
  } catch { /* bỏ qua */ }
}
danLopNenTang();

// ---------------------------------------------------------------------
// 2. LƯU TRỮ (đồng bộ)
// Đổi sang bộ nhớ của vỏ app sau này chỉ sửa một chỗ này; mọi module
// khác (bộ nhớ đệm, hàng đợi phiếu, lịch sử, mã máy...) dùng chung.
// ---------------------------------------------------------------------

function cauNoiLuuTru() {
  const c = VO_APP && VO_APP.luuTru;
  if (c && typeof c.doc === 'function' && typeof c.ghi === 'function' && typeof c.xoa === 'function') {
    return c;
  }
  return null;
}

export const luuTru = {
  /** Đọc một chuỗi đã lưu. null nếu chưa có hoặc không đọc được. */
  doc(khoa) {
    const k = String(khoa);
    const cauNoi = cauNoiLuuTru();
    if (cauNoi) {
      try {
        const v = cauNoi.doc(k);
        return v === null || v === undefined ? null : String(v);
      } catch { return null; }
    }
    try {
      const v = localStorage.getItem(k);
      return v === null || v === undefined ? null : String(v);
    } catch { return null; }
  },

  /** Ghi một chuỗi. Trả true nếu ghi được. */
  ghi(khoa, chuoi) {
    const k = String(khoa);
    const cauNoi = cauNoiLuuTru();
    if (cauNoi) {
      try {
        const kq = cauNoi.ghi(k, String(chuoi));
        return kq !== false;
      } catch { return false; }
    }
    try {
      localStorage.setItem(k, String(chuoi));
      return true;
    } catch { return false; }
  },

  /** Xóa một khóa. */
  xoa(khoa) {
    const k = String(khoa);
    const cauNoi = cauNoiLuuTru();
    if (cauNoi) {
      try { cauNoi.xoa(k); } catch { /* bỏ qua */ }
      return;
    }
    try { localStorage.removeItem(k); } catch { /* bỏ qua */ }
  },

  /** Danh sách mọi khóa đang có (để dọn bộ nhớ đệm, xóa theo tiền tố). */
  cacKhoa() {
    const cauNoi = cauNoiLuuTru();
    if (cauNoi && typeof cauNoi.cacKhoa === 'function') {
      try {
        const ds = cauNoi.cacKhoa();
        return Array.isArray(ds) ? ds.map(String) : [];
      } catch { return []; }
    }
    const ra = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k) ra.push(k);
      }
    } catch { /* bỏ qua */ }
    return ra;
  },
};

// ---------------------------------------------------------------------
// 3. IN
// ---------------------------------------------------------------------

const KHOA_QUAY_LAI_TRANG_IN = 'tsgtnt.trang_in_quay_lai';
const MAU_DUONG_DAN_QUAY_LAI = /^[a-z0-9._-]+\.html(\?.*)?$/i;

function coTheIn() {
  if (VO_APP && typeof VO_APP.in === 'function') return true;
  if (CAPACITOR && CAPACITOR.Plugins && CAPACITOR.Plugins.Printer) return true;
  return typeof G.print === 'function';
}

function layPlugin(truong) {
  if (CAPACITOR && CAPACITOR.Plugins) {
    const p = CAPACITOR.Plugins[truong];
    if (p && (typeof p === 'object' || typeof p === 'function')) return p;
  }
  return null;
}

/** In trang hiện tại: cầu nối vỏ app -> plugin Capacitor -> window.print. */
function inTrang() {
  if (VO_APP && typeof VO_APP.in === 'function') {
    try {
      const kq = VO_APP.in();
      if (kq && typeof kq.then === 'function') kq.catch(() => {});
      return;
    } catch { /* rơi xuống dưới */ }
  }

  const printer = layPlugin('Printer');
  if (printer && typeof printer.printWebView === 'function') {
    try {
      const ten = (typeof document !== 'undefined' && document.title) || 'TSGTNT';
      const kq = printer.printWebView({ name: ten });
      if (kq && typeof kq.then === 'function') kq.catch(() => {});
      return;
    } catch { /* rơi xuống window.print */ }
  }

  try {
    if (typeof G.print === 'function') G.print();
  } catch { /* bỏ qua */ }
}

function luuDuongQuayLai() {
  try {
    const trang = String((G.location && G.location.pathname) || '').split('/').pop() || '';
    const quayLai = trang + String((G.location && G.location.search) || '');
    if (MAU_DUONG_DAN_QUAY_LAI.test(quayLai)) {
      G.sessionStorage.setItem(KHOA_QUAY_LAI_TRANG_IN, quayLai);
    }
  } catch { /* bỏ qua */ }
}

/**
 * Mở trang in phiếu.
 * Web: tab mới như trước (window.open). Trả false nếu trình duyệt chặn tab.
 * App: mở CÙNG TAB — giữ phiên đăng nhập (localStorage của WebView),
 * và ghi lại trang đang dở để quay lại.
 */
function moTrangIn(url) {
  if (trongApp) {
    luuDuongQuayLai();
    try {
      G.location.href = String(url);
      return true;
    } catch {
      return false;
    }
  }

  try {
    const cuaSo = G.open(String(url), '_blank');
    return Boolean(cuaSo);
  } catch {
    return false;
  }
}

/**
 * Đóng trang in và quay về trang trước.
 * Web: đóng tab in (window.close) như trước.
 * App: về trang đã mở trang in; không có thì lùi lịch sử; cuối cùng về
 * trang Đơn hàng.
 */
function dongTrangIn() {
  if (trongApp) {
    let quayLai = '';
    try {
      quayLai = G.sessionStorage.getItem(KHOA_QUAY_LAI_TRANG_IN) || '';
      G.sessionStorage.removeItem(KHOA_QUAY_LAI_TRANG_IN);
    } catch { /* bỏ qua */ }

    if (quayLai && MAU_DUONG_DAN_QUAY_LAI.test(quayLai)) {
      try { G.location.href = quayLai; return; } catch { /* bỏ qua */ }
    }
    try {
      if (G.history && G.history.length > 1) {
        G.history.back();
        return;
      }
    } catch { /* bỏ qua */ }
    try { G.location.href = 'don-hang.html'; } catch { /* bỏ qua */ }
    return;
  }

  try {
    if (G.opener) G.close();
  } catch { /* bỏ qua */ }
}

// ---------------------------------------------------------------------
// 4. TẢI FILE / CHIA SẺ
// ---------------------------------------------------------------------

function docBlobBase64(blob) {
  return new Promise((xong, loi) => {
    try {
      const fr = new FileReader();
      fr.onload = () => {
        const kq = String(fr.result || '');
        const phan = kq.indexOf(',');
        xong(phan >= 0 ? kq.slice(phan + 1) : kq);
      };
      fr.onerror = () => loi(fr.error || new Error('Không đọc được file.'));
      fr.readAsDataURL(blob);
    } catch (e) {
      loi(e);
    }
  });
}

function taiBangTheA(blob, tenFile) {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = tenFile;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  } catch {
    return false;
  }
}

/**
 * Lưu một file (Excel, ảnh phiếu) về máy hoặc mở bảng chia sẻ.
 * Web: tải bằng thẻ <a download> như trước.
 * App: cầu nối vỏ app -> plugin Capacitor Filesystem + Share ->
 * thẻ <a download> (dự phòng).
 */
async function taiFile(blob, tenFile) {
  const ten = String(tenFile || 'tsgtnt-file');

  if (VO_APP && typeof VO_APP.taiFile === 'function') {
    try {
      const kq = await VO_APP.taiFile(blob, ten);
      if (kq !== false) return true;
    } catch { /* rơi xuống dưới */ }
  }

  const fsPlugin = layPlugin('Filesystem');
  const sharePlugin = layPlugin('Share');
  if (trongApp && fsPlugin && sharePlugin) {
    try {
      const base64 = await docBlobBase64(blob);
      const ghi = await fsPlugin.writeFile({ path: ten, data: base64, directory: 'CACHE' });
      const uri = ghi && ghi.uri;
      if (uri) {
        await sharePlugin.share({ title: ten, files: [uri] });
        return true;
      }
    } catch { /* rơi xuống thẻ tải xuống */ }
  }

  return taiBangTheA(blob, ten);
}

/**
 * Mở bảng chia sẻ của hệ điều hành với một File (ảnh phiếu).
 * Web: trả false để giữ cách web hiện tại (sao chép vào bộ nhớ tạm).
 */
async function chiaSeFile(file, tieuDe = '') {
  if (VO_APP && typeof VO_APP.chiaSeFile === 'function') {
    try {
      const kq = await VO_APP.chiaSeFile(file, String(tieuDe || ''));
      return kq !== false;
    } catch { /* thử cách dưới */ }
  }

  const fsPlugin = layPlugin('Filesystem');
  const sharePlugin = layPlugin('Share');
  if (trongApp && fsPlugin && sharePlugin && file) {
    try {
      const base64 = await docBlobBase64(file);
      const ghi = await fsPlugin.writeFile({ path: file.name, data: base64, directory: 'CACHE' });
      const uri = ghi && ghi.uri;
      if (!uri) return false;
      await sharePlugin.share({ title: String(tieuDe || file.name), files: [uri] });
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

// ---------------------------------------------------------------------
// 5. RUNG, THOÁT APP, NÚT BACK ANDROID
// ---------------------------------------------------------------------

function rung(kieu = 'nhe') {
  if (VO_APP && typeof VO_APP.rung === 'function') {
    try { VO_APP.rung(kieu); return; } catch { /* bỏ qua */ }
  }

  const haptics = layPlugin('Haptics');
  if (haptics && typeof haptics.impact === 'function') {
    try {
      const style = kieu === 'nang' ? 'HEAVY' : kieu === 'vua' ? 'MEDIUM' : 'LIGHT';
      const kq = haptics.impact({ style });
      if (kq && typeof kq.catch === 'function') kq.catch(() => {});
    } catch { /* bỏ qua */ }
  }
}

function thoatApp() {
  if (VO_APP && typeof VO_APP.thoatApp === 'function') {
    try { VO_APP.thoatApp(); return; } catch { /* bỏ qua */ }
  }
  const app = layPlugin('App');
  if (app && typeof app.exitApp === 'function') {
    try { app.exitApp(); } catch { /* bỏ qua */ }
  }
}

/**
 * Nút Back của Android: đóng hộp thoại đang mở -> lùi trang -> về trang
 * Đơn hàng -> thoát app. Chỉ có tác dụng khi cài plugin App của Capacitor
 * (không có thì không làm gì; web giữ nguyên nút Back của trình duyệt).
 */
function ganNutBackAndroid() {
  const app = layPlugin('App');
  if (!app || typeof app.addListener !== 'function') return;

  try {
    app.addListener('backButton', ({ canGoBack } = {}) => {
      const tenTrang = String((G.location && G.location.pathname) || '').split('/').pop().toLowerCase();

      // 1. Hộp thoại / lớp phủ đang mở: gửi Escape để nó tự đóng.
      const lopPhu = document.querySelector('.lop-phu');
      if (lopPhu) {
        try {
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        } catch { /* WebView cũ: bỏ qua, không thoát app nhầm */ }
        return;
      }

      // 2. Trang in: về trang trước (xem dongTrangIn).
      if (tenTrang.startsWith('in-')) {
        dongTrangIn();
        return;
      }

      // 3. Trang chính: thoát ứng dụng.
      if (tenTrang === '' || tenTrang === 'don-hang.html' || tenTrang === 'index.html') {
        thoatApp();
        return;
      }

      // 4. Trang khác: lùi lịch sử nếu được, không thì về Đơn hàng.
      if (canGoBack) {
        try { G.history.back(); return; } catch { /* bỏ qua */ }
      }
      try { G.location.href = 'don-hang.html'; } catch { /* bỏ qua */ }
    });
  } catch { /* bỏ qua */ }
}

// ---------------------------------------------------------------------
// 6. XUẤT
// ---------------------------------------------------------------------

export const nenTang = {
  loai,
  heDieuHanh,
  trongApp,
  laDiDong,
  laMayTinh,
  phienBan: '0.3.2',
  luuTru,
  coTheIn,
  in: inTrang,
  moTrangIn,
  dongTrangIn,
  taiFile,
  chiaSeFile,
  rung,
  thoatApp,
};

// Cho trang in (nếu mở trong iframe) và cho mã kiểm tra dùng chung.
try {
  G.tsgtntNenTang = nenTang;
} catch { /* bỏ qua */ }

if (trongApp) {
  ganNutBackAndroid();
}
