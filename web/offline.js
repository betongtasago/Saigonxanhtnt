// =====================================================================
// web/offline.js — bộ đếm số phiếu + hàng đợi gửi khi mất mạng +
// lưu danh mục để trang Đơn hàng mở lại được khi không có mạng.
//
// - Số phiếu cấp ngay trên máy: mã máy (1 chữ cái) + số thứ tự 4 chữ số.
//   Bộ đếm lưu trong localStorage, chỉ tăng, không bao giờ lùi.
// - Phiếu vào hàng đợi ngay khi bấm Lưu, TRƯỚC khi thử gửi. Gửi được
//   thì xóa khỏi hàng đợi; không gửi được thì tự gửi lại khi có mạng.
// - id (UUID) sinh trên trình duyệt để gửi lại không tạo phiếu trùng.
// =====================================================================

(function () {
  'use strict';

  var KHOA_BO_DEM = 'tsgtnt.bo_dem';
  var KHOA_HANG_DOI = 'tsgtnt.hang_doi';
  var KHOA_DANH_MUC = 'tsgtnt.danh_muc';
  var KHOA_KHOA_DONG_BO = 'tsgtnt.khoa_dong_bo';
  var TEN_KHOA_TRINH_DUYET = 'tsgtnt.dong_bo_phieu';
  var COOKIE_MA_MAY = 'tsgtnt_ma_may';

  // Hẹn giờ tự đồng bộ (thử lại theo cấp số nhân, tối đa 5 phút).
  var daBatDongBo = false;
  var henDongBo = null;
  var lanThuDongBo = 0;

  function bao(noiDung, loai, ms) {
    if (typeof window.tsgtntBao === 'function') {
      return window.tsgtntBao(noiDung, loai, ms);
    }
    return null;
  }

  function phatSuKien(ten, detail) {
    try {
      window.dispatchEvent(new CustomEvent(ten, { detail: detail || {} }));
    } catch (e) {
      try {
        window.dispatchEvent(new Event(ten));
      } catch (e2) {
        /* trình duyệt quá cũ: bỏ qua */
      }
    }
  }

  // -------------------------------------------------------------------
  // Đọc / ghi localStorage an toàn (chế độ ẩn danh có thể chặn)
  // -------------------------------------------------------------------
  function docJson(khoa, macDinh) {
    try {
      var raw = window.localStorage.getItem(khoa);
      if (!raw) return macDinh;
      var gt = JSON.parse(raw);
      return gt === null || gt === undefined ? macDinh : gt;
    } catch (e) {
      return macDinh;
    }
  }

  function ghiJson(khoa, giaTri) {
    try {
      window.localStorage.setItem(khoa, JSON.stringify(giaTri));
      return true;
    } catch (e) {
      return false;
    }
  }

  // ===================================================================
  // PHẦN 1 — MÃ MÁY VÀ SỐ PHIẾU
  // ===================================================================

  function docCookie(ten) {
    try {
      var ds = document.cookie ? document.cookie.split(';') : [];
      for (var i = 0; i < ds.length; i++) {
        var phan = ds[i].replace(/^\s+/, '');
        if (phan.indexOf(ten + '=') === 0) {
          return decodeURIComponent(phan.slice(ten.length + 1));
        }
      }
    } catch (e) {
      /* bỏ qua */
    }
    return '';
  }

  function maMayHienTai() {
    var tuBody =
      typeof document !== 'undefined' && document.body
        ? String(document.body.getAttribute('data-ma-may') || '')
        : '';
    var c = tuBody.trim().toUpperCase();
    if (/^[A-Z]$/.test(c)) return c;

    var tuCookie = docCookie(COOKIE_MA_MAY).trim().toUpperCase();
    if (/^[A-Z]$/.test(tuCookie)) return tuCookie;
    return 'A';
  }

  function docBoDem(thietBi) {
    var tatCa = docJson(KHOA_BO_DEM, {});
    var n = Number(tatCa[thietBi]);
    return isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }

  function ghiBoDem(thietBi, soThuTu) {
    if (!/^[A-Z]$/.test(thietBi)) return;
    var n = Number(soThuTu);
    if (!isFinite(n) || n < 0) return;
    var tatCa = docJson(KHOA_BO_DEM, {});
    var hienTai = Number(tatCa[thietBi]) || 0;
    // Chỉ tăng, không bao giờ lùi.
    tatCa[thietBi] = Math.max(hienTai, Math.floor(n));
    ghiJson(KHOA_BO_DEM, tatCa);
  }

  function taoSoPhieu(thietBi, soThuTu) {
    var so = String(Math.max(0, Math.floor(Number(soThuTu) || 0)));
    while (so.length < 4) so = '0' + so;
    return String(thietBi || 'A') + so;
  }

  function capSoPhieu(thietBi) {
    var tb = /^[A-Z]$/.test(thietBi || '') ? thietBi : maMayHienTai();
    var soThuTu = docBoDem(tb) + 1;
    ghiBoDem(tb, soThuTu);
    return { thietBi: tb, soThuTu: soThuTu, soPhieu: taoSoPhieu(tb, soThuTu) };
  }

  function capNhatBoDemTuKetQua(data) {
    if (!data) return;
    var tb = String(data.thiet_bi || '').trim().toUpperCase();
    var so = Number(data.so_thu_tu);
    if (!/^[A-Z]$/.test(tb) || !isFinite(so) || so <= 0) {
      var m = String(data.so_phieu || '').trim().match(/^([A-Z])(\d{1,})$/);
      if (m) {
        tb = m[1];
        so = parseInt(m[2], 10);
      }
    }
    if (/^[A-Z]$/.test(tb) && isFinite(so) && so > 0) {
      ghiBoDem(tb, so);
    }
  }

  /** Dùng số phiếu máy chủ đang hiển thị làm mốc cho bộ đếm trên máy. */
  function napBoDemTuTrang() {
    var form = document.getElementById('form-cap-hang');
    if (!form) return;
    var action = String(form.getAttribute('action') || '');
    if (!/^\/don-hang\/[^/]+\/phieu$/.test(action)) return;
    var o = document.getElementById('cap-hang-so-phieu');
    if (!o) return;
    var m = String(o.textContent || '').trim().match(/^([A-Z])(\d{4,})$/);
    if (!m) return;
    var so = parseInt(m[2], 10);
    if (isFinite(so) && so > 1) ghiBoDem(m[1], so - 1);
  }

  // ===================================================================
  // PHẦN 2 — HÀNG ĐỢI GỬI
  // ===================================================================

  function docHangDoi() {
    var ds = docJson(KHOA_HANG_DOI, []);
    return Array.isArray(ds) ? ds : [];
  }

  function ghiHangDoi(ds) {
    return ghiJson(KHOA_HANG_DOI, ds);
  }

  function soPhieuChoGui() {
    return docHangDoi().length;
  }

  function docMucTrongHangDoi(id) {
    var ds = docHangDoi();
    for (var i = 0; i < ds.length; i++) {
      if (ds[i] && ds[i].id === id) return ds[i];
    }
    return null;
  }

  function themVaoHangDoi(muc) {
    var ds = docHangDoi();
    var viTri = -1;
    for (var i = 0; i < ds.length; i++) {
      if (ds[i] && ds[i].id === muc.id) {
        viTri = i;
        break;
      }
    }
    var moi = {
      id: muc.id,
      duLieu: muc.duLieu,
      hienThi: muc.hienThi || {},
      soLanThu: viTri >= 0 ? Number(ds[viTri].soLanThu) || 0 : 0,
      loiCuoi: '',
      lucTao: viTri >= 0 ? ds[viTri].lucTao : new Date().toISOString()
    };
    if (viTri >= 0) ds[viTri] = moi;
    else ds.push(moi);

    if (!ghiHangDoi(ds)) {
      return {
        ok: false,
        loi:
          'Trình duyệt chặn lưu trữ nên không xếp phiếu vào hàng đợi được. Đừng đóng tab; thử lưu lại khi có mạng.'
      };
    }
    phatSuKien('tsgtnt:hang-doi-moi', { so: ds.length });
    return { ok: true, loi: '' };
  }

  function xoaKhoiHangDoi(id, imLang) {
    var ds = docHangDoi().filter(function (m) {
      return m && m.id !== id;
    });
    ghiHangDoi(ds);
    if (!imLang) phatSuKien('tsgtnt:hang-doi-moi', { so: ds.length });
  }

  function danhDauLoi(id, loi) {
    var ds = docHangDoi();
    for (var i = 0; i < ds.length; i++) {
      if (ds[i] && ds[i].id === id) {
        ds[i].soLanThu = (Number(ds[i].soLanThu) || 0) + 1;
        ds[i].loiCuoi = String(loi || '').slice(0, 300);
        break;
      }
    }
    ghiHangDoi(ds);
  }

  // -------------------------------------------------------------------
  // Kết nối + gửi một phiếu lên máy chủ
  // -------------------------------------------------------------------

  function dangCoMang() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (window.tsgtntMang && typeof window.tsgtntMang.dangKetNoi === 'function') {
      return window.tsgtntMang.dangKetNoi() !== false;
    }
    return true;
  }

  async function goiApi(url, duLieu) {
    var dieuKhien = null;
    var hen = null;
    if (typeof AbortController !== 'undefined') {
      dieuKhien = new AbortController();
      hen = setTimeout(function () {
        dieuKhien.abort();
      }, 20000);
    }
    try {
      var dap = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify(duLieu),
        signal: dieuKhien ? dieuKhien.signal : undefined
      });

      var data = null;
      try {
        data = await dap.json();
      } catch (e) {
        data = null;
      }

      if (!data || typeof data !== 'object') {
        if (dap.status >= 500) {
          return { mang: true, ma: 'MAY_CHU', loi: 'Máy chủ đang lỗi (' + dap.status + ').' };
        }
        return { mang: false, ma: 'PHIEN', loi: 'Phiên đăng nhập đã hết hạn.' };
      }
      if (!dap.ok && !data.loi) {
        return {
          mang: dap.status >= 500,
          ma: String(data.ma || 'MAY_CHU'),
          loi: 'Máy chủ trả lời lỗi (' + dap.status + ').'
        };
      }
      return {
        mang: false,
        ok: !!data.ok,
        ma: String(data.ma || ''),
        loi: String(data.loi || ''),
        data: data
      };
    } catch (e) {
      return { mang: true, ma: 'MANG', loi: 'Mất kết nối máy chủ.' };
    } finally {
      if (hen) clearTimeout(hen);
    }
  }

  /**
   * Gửi một phiếu. Trả về { ok, choLai, ma, loi, data }.
   *   choLai = true: lỗi đường truyền / hết phiên / máy chủ bận -> giữ
   *   phiếu trong hàng đợi để thử lại sau.
   */
  async function guiMotPhieu(muc) {
    var duLieu = muc && muc.duLieu ? muc.duLieu : {};
    var donId = String(duLieu.don_id || '').trim();
    if (!donId) {
      return { ok: false, choLai: false, ma: 'DU_LIEU', loi: 'Phiếu thiếu mã đơn hàng.' };
    }
    var kq = await goiApi(
      '/don-hang/' + encodeURIComponent(donId) + '/phieu-ngoai-tuyen',
      duLieu
    );
    if (kq.ok) {
      return { ok: true, choLai: false, data: kq.data };
    }
    var choLai =
      kq.mang || kq.ma === 'PHIEN' || kq.ma === 'MANG' || kq.ma === 'MAY_CHU';
    return {
      ok: false,
      choLai: choLai,
      ma: kq.ma || '',
      loi: kq.loi || 'Lỗi không rõ.'
    };
  }

  // -------------------------------------------------------------------
  // Khóa liên tab: chỉ một tab đẩy hàng đợi tại một thời điểm
  // -------------------------------------------------------------------

  async function khoaLocalStorage(ham) {
    var ma = String(Date.now()) + '-' + Math.random().toString(36).slice(2);
    var batDau = Date.now();
    var daGiu = false;

    while (Date.now() - batDau < 10000) {
      var hien = docJson(KHOA_KHOA_DONG_BO, null);
      if (!hien || !hien.luc || Date.now() - Number(hien.luc) > 15000) {
        var moi = { ma: ma, luc: Date.now() };
        try {
          window.localStorage.setItem(KHOA_KHOA_DONG_BO, JSON.stringify(moi));
        } catch (e) {
          /* không ghi được: thử tiếp */
        }
        var kiem = docJson(KHOA_KHOA_DONG_BO, null);
        if (kiem && kiem.ma === ma) {
          daGiu = true;
          break;
        }
      }
      await new Promise(function (xong) {
        setTimeout(xong, 120);
      });
    }

    try {
      return await ham();
    } finally {
      if (daGiu) {
        var cuoi = docJson(KHOA_KHOA_DONG_BO, null);
        if (cuoi && cuoi.ma === ma) {
          try {
            window.localStorage.removeItem(KHOA_KHOA_DONG_BO);
          } catch (e) {
            /* bỏ qua */
          }
        }
      }
    }
  }

  function khoaLienTab(ham) {
    if (
      typeof navigator !== 'undefined' &&
      navigator.locks &&
      typeof navigator.locks.request === 'function'
    ) {
      return navigator.locks.request(TEN_KHOA_TRINH_DUYET, { mode: 'exclusive' }, ham);
    }
    return khoaLocalStorage(ham);
  }

  var hangTrongTab = Promise.resolve();

  function trongKhoaDongBo(ham) {
    var chay = function () {
      return khoaLienTab(ham);
    };
    var kq = hangTrongTab.then(chay, chay);
    hangTrongTab = kq.then(
      function () {},
      function () {}
    );
    return kq;
  }

  // -------------------------------------------------------------------
  // Đẩy toàn bộ hàng đợi
  // -------------------------------------------------------------------
  var dangDay = false;
  var huaDangDay = null;

  async function dayHangDoi() {
    if (dangDay) {
      if (!huaDangDay) return { daGui: 0, conLai: soPhieuChoGui(), loi: '' };
      var kqTruoc = await huaDangDay;
      if (soPhieuChoGui() === 0) return kqTruoc;
      if (kqTruoc && !kqTruoc.loi && kqTruoc.conLai > 0) return dayHangDoi();
      return kqTruoc;
    }
    dangDay = true;

    var hua = trongKhoaDongBo(async function () {
      var daGui = 0;
      var loiDauTien = '';

      if (soPhieuChoGui() === 0) {
        return { daGui: 0, conLai: 0, loi: '' };
      }
      if (!dangCoMang()) {
        return { daGui: 0, conLai: soPhieuChoGui(), loi: 'Chưa có kết nối mạng.' };
      }

      try {
        var daThu = {};

        while (true) {
          var ds = docHangDoi();
          var muc = null;
          for (var i = 0; i < ds.length; i++) {
            var m = ds[i];
            if (!m || !m.id) continue;
            if (!daThu[m.id]) {
              muc = m;
              break;
            }
          }
          if (!muc) break;
          daThu[muc.id] = true;

          var kq = await guiMotPhieu(muc);
          if (kq.ok) {
            capNhatBoDemTuKetQua(kq.data);
            xoaKhoiHangDoi(muc.id, true);
            daGui++;
            continue;
          }
          if (!loiDauTien) loiDauTien = kq.loi || '';
          if (kq.choLai) break;
          danhDauLoi(muc.id, kq.loi);
        }
      } finally {
        if (daGui > 0) {
          phatSuKien('tsgtnt:da-gui-hang-doi', { daGui: daGui, conLai: soPhieuChoGui() });
        }
      }

      return { daGui: daGui, conLai: soPhieuChoGui(), loi: loiDauTien };
    });

    huaDangDay = hua;
    try {
      return await hua;
    } finally {
      if (huaDangDay === hua) huaDangDay = null;
      dangDay = false;
    }
  }

  /**
   * Gửi ngay một phiếu vừa lập (đang nằm trong hàng đợi).
   * Thành công hoặc lỗi nghiệp vụ: xóa khỏi hàng đợi.
   * Lỗi đường truyền / hết phiên: giữ lại để tự gửi sau.
   */
  function guiNgayMuc(muc) {
    return trongKhoaDongBo(async function () {
      if (!dangCoMang()) {
        return { ok: false, choLai: true, ma: 'MANG', loi: 'Chưa có kết nối mạng.' };
      }
      var hienTai = docMucTrongHangDoi(muc.id) || muc;
      var kq = await guiMotPhieu(hienTai);
      if (kq.ok) {
        capNhatBoDemTuKetQua(kq.data);
        xoaKhoiHangDoi(muc.id, false);
        return { ok: true, choLai: false, data: kq.data };
      }
      if (kq.choLai) {
        return { ok: false, choLai: true, ma: kq.ma, loi: kq.loi };
      }
      xoaKhoiHangDoi(muc.id, false);
      return { ok: false, choLai: false, ma: kq.ma, loi: kq.loi };
    });
  }

  // ===================================================================
  // PHẦN 3 — TỰ ĐỘNG ĐỒNG BỘ
  // ===================================================================

  function datHenDongBo(ms) {
    if (henDongBo) clearTimeout(henDongBo);
    henDongBo = setTimeout(function () {
      henDongBo = null;
      chayTuDong();
    }, Math.max(800, ms));
  }

  async function chayTuDong() {
    if (soPhieuChoGui() === 0) {
      lanThuDongBo = 0;
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

    if (dangCoMang() && !dangDay) {
      var kq = await dayHangDoi();
      if (kq.daGui > 0 || kq.conLai === 0) {
        lanThuDongBo = 0;
        if (kq.conLai > 0) datHenDongBo(15000);
        return;
      }
    }

    lanThuDongBo = Math.min(lanThuDongBo + 1, 6);
    // 15s, 30s, 60s, 120s, 240s, 300s (tối đa 5 phút).
    var cho = Math.min(5 * 60 * 1000, 15000 * Math.pow(2, lanThuDongBo - 1));
    datHenDongBo(cho);
  }

  function batDauDongBoTuDong() {
    if (daBatDongBo || typeof window === 'undefined') return;
    daBatDongBo = true;

    var khiCoMang = function () {
      lanThuDongBo = 0;
      if (soPhieuChoGui() > 0) datHenDongBo(700);
    };
    var khiHienLai = function () {
      if (document.visibilityState === 'visible' && soPhieuChoGui() > 0) {
        lanThuDongBo = 0;
        datHenDongBo(700);
      }
    };
    var khiMangDoi = function (suKien) {
      if (suKien && suKien.detail && suKien.detail.coMang) khiCoMang();
    };
    var khiHangDoiMoi = function () {
      if (soPhieuChoGui() > 0) {
        lanThuDongBo = 0;
        datHenDongBo(900);
      }
    };

    window.addEventListener('online', khiCoMang);
    window.addEventListener('tsgtnt:hang-doi-moi', khiHangDoiMoi);
    window.addEventListener('tsgtnt:mang-thay-doi', khiMangDoi);
    document.addEventListener('visibilitychange', khiHienLai);

    if (soPhieuChoGui() > 0) datHenDongBo(1200);
  }

  // ===================================================================
  // PHẦN 4 — NÚT "PHIẾU CHỜ GỬI" TRÊN THANH TRÊN
  // ===================================================================

  function capNhatNutChoGui() {
    var nut = document.getElementById('nut-cho-gui');
    var cham = document.getElementById('cham-cho-gui');
    var so = soPhieuChoGui();
    if (nut) {
      var nhan = so > 0 ? 'Phiếu chờ gửi: ' + so + '. Bấm để gửi ngay.' : 'Phiếu chờ gửi';
      nut.title = nhan;
      nut.setAttribute('aria-label', nhan);
      nut.hidden = so === 0;
    }
    if (cham) {
      cham.hidden = so === 0;
      cham.textContent = so > 99 ? '99+' : String(so);
    }
  }

  function ganNutChoGui() {
    var nut = document.getElementById('nut-cho-gui');
    if (!nut) return;
    nut.addEventListener('click', async function () {
      if (nut.disabled) return;
      nut.disabled = true;
      try {
        var kq = await dayHangDoi();
        if (kq.daGui > 0) {
          bao('Đã gửi ' + kq.daGui + ' phiếu đang chờ.', 'thanh-cong');
        } else if (kq.conLai > 0) {
          bao(
            'Còn ' +
              kq.conLai +
              ' phiếu chưa gửi được: ' +
              (kq.loi || 'chưa có mạng') +
              '.',
            'canh-bao',
            6000
          );
        } else {
          bao('Không còn phiếu chờ gửi.', 'thanh-cong');
        }
      } finally {
        nut.disabled = false;
        capNhatNutChoGui();
      }
    });
  }

  // ===================================================================
  // PHẦN 5 — DANH MỤC LƯU TRÊN MÁY
  // ===================================================================

  function xuLyDanhMuc() {
    var the = document.getElementById('du-lieu-danh-muc');
    if (!the) return;
    var raw = String(the.textContent || '').trim();
    var duLieu = null;
    if (raw) {
      try {
        duLieu = JSON.parse(raw);
      } catch (e) {
        duLieu = null;
      }
    }
    var coDuLieu =
      duLieu && typeof duLieu === 'object' && Object.keys(duLieu).length > 0;
    if (coDuLieu) {
      try {
        window.localStorage.setItem(
          KHOA_DANH_MUC,
          JSON.stringify({ luc: Date.now(), giaTri: duLieu })
        );
      } catch (e) {
        /* bỏ qua */
      }
      return;
    }
    if (dangCoMang()) return;
    var daLuu = docJson(KHOA_DANH_MUC, null);
    if (daLuu && daLuu.giaTri && typeof daLuu.giaTri === 'object') {
      try {
        the.textContent = JSON.stringify(daLuu.giaTri);
      } catch (e) {
        /* bỏ qua */
      }
    }
  }

  // ===================================================================
  // PHẦN 6 — LẬP PHIẾU (kể cả khi mất mạng)
  // ===================================================================

  function docSo(chuoi) {
    var s = String(chuoi || '')
      .trim()
      .replace(/\s+/g, '')
      .replace(',', '.');
    if (!s) return null;
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    return Number(s);
  }

  function chuChon(o) {
    if (!o || !o.options) return '';
    var op = o.options[o.selectedIndex];
    return op ? String(op.textContent || '').trim() : '';
  }

  function layTomTat(nhanCan) {
    var spans = document.querySelectorAll('#cap-hang-tom-tat .cap-hang-tom-tat__muc');
    for (var i = 0; i < spans.length; i++) {
      var nhanEl = spans[i].querySelector('.cap-hang-tom-tat__nhan');
      var nhan = nhanEl
        ? String(nhanEl.textContent || '')
            .replace(/:\s*$/, '')
            .trim()
        : '';
      if (nhan === nhanCan) {
        var toanBo = String(spans[i].textContent || '');
        var nhanGoc = String(nhanEl.textContent || '');
        var viTri = toanBo.indexOf(nhanGoc);
        return (viTri >= 0 ? toanBo.slice(viTri + nhanGoc.length) : toanBo).trim();
      }
    }
    return '';
  }

  function taoId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    var b = new Uint8Array(16);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(b);
    } else {
      for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    }
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var hex = [];
    for (var j = 0; j < 16; j++) {
      hex.push((b[j] + 256).toString(16).slice(1));
    }
    return (
      hex[0] + hex[1] + hex[2] + hex[3] + '-' +
      hex[4] + hex[5] + '-' +
      hex[6] + hex[7] + '-' +
      hex[8] + hex[9] + '-' +
      hex[10] + hex[11] + hex[12] + hex[13] + hex[14] + hex[15]
    );
  }

  function lamMoiSauKhiLuu(thietBi) {
    var dsXoa = ['ch-luong-xuat', 'ch-niem-chi', 'ch-gio-khoi-hanh', 'ch-ghi-chu'];
    for (var i = 0; i < dsXoa.length; i++) {
      var o = document.getElementById(dsXoa[i]);
      if (o) o.value = '';
    }
    var oSo = document.getElementById('cap-hang-so-phieu');
    if (oSo) {
      var tb = /^[A-Z]$/.test(thietBi || '') ? thietBi : maMayHienTai();
      oSo.textContent = taoSoPhieu(tb, docBoDem(tb) + 1);
    }
    var oLuong = document.getElementById('ch-luong-xuat');
    if (oLuong && typeof oLuong.focus === 'function') {
      try {
        oLuong.focus();
      } catch (e) {
        /* bỏ qua */
      }
    }
  }

  function chuyenVeDon(donId, thongBao) {
    var giu = new URLSearchParams();
    try {
      var hienTai = new URL(window.location.href);
      ['loai', 'ngay', 'q'].forEach(function (k) {
        var v = hienTai.searchParams.get(k);
        if (v) giu.set(k, v);
      });
    } catch (e) {
      /* bỏ qua */
    }
    giu.set('don', donId);
    giu.set('tb', thongBao);
    giu.set('kieu_tb', 'thanh-cong');
    window.location.href = '/don-hang?' + giu.toString();
  }

  var dangGuiPhieu = false;

  async function xuLyGuiPhieu(e) {
    var form = e.currentTarget;
    var action = String(form.getAttribute('action') || '');
    var m = action.match(/^\/don-hang\/([^/]+)\/phieu$/);
    // Chỉ lập phiếu mới (hoặc sao chép). Sửa phiếu đã có thì để form gửi thường.
    if (!m) return;

    e.preventDefault();
    if (dangGuiPhieu) return;

    var donId = m[1];
    var oLuong = document.getElementById('ch-luong-xuat');
    var oTaiXe = document.getElementById('ch-tai-xe');
    var oXe = document.getElementById('ch-so-xe');
    var oNiemChi = document.getElementById('ch-niem-chi');
    var oSoKm = document.getElementById('ch-so-km');
    var oBttd = document.getElementById('ch-bttd');
    var oGio = document.getElementById('ch-gio-khoi-hanh');
    var oGhiChu = document.getElementById('ch-ghi-chu');
    var oChuKy = document.getElementById('chu-ky-du-lieu');

    function loiTruong(o, chu) {
      bao(chu, 'loi', 7000);
      if (o && typeof o.focus === 'function') {
        try {
          o.focus();
        } catch (err) {
          /* bỏ qua */
        }
      }
    }

    var luong = docSo(oLuong ? oLuong.value : '');
    if (luong === null || !isFinite(luong) || luong <= 0) {
      loiTruong(oLuong, 'Nhập lượng xuất là số lớn hơn 0. Ví dụ: 7,5');
      return;
    }
    if (!oTaiXe || !String(oTaiXe.value || '').trim()) {
      loiTruong(oTaiXe, 'Chọn tài xế.');
      return;
    }
    if (!oXe || !String(oXe.value || '').trim()) {
      loiTruong(oXe, 'Chọn số xe.');
      return;
    }
    var soKmChu = oSoKm ? String(oSoKm.value || '').trim() : '';
    if (soKmChu) {
      var soKm = docSo(soKmChu);
      if (soKm === null || !isFinite(soKm) || soKm < 0) {
        loiTruong(oSoKm, 'Số km chuyến phải là số, ví dụ 12,5. Để trống nếu không có.');
        return;
      }
    }
    var bttdChu = oBttd ? String(oBttd.value || '').trim() : '';
    if (bttdChu) {
      var bttd = docSo(bttdChu);
      if (bttd === null || !isFinite(bttd) || bttd < 0) {
        loiTruong(oBttd, 'BTTD chuyến phải là số, ví dụ 6,8. Để trống nếu không có.');
        return;
      }
    }

    dangGuiPhieu = true;
    var cap = null;
    try {
      var thietBi = maMayHienTai();
      cap = capSoPhieu(thietBi);
      var id = taoId();

      var duLieu = {
        id: id,
        so_phieu: cap.soPhieu,
        thiet_bi: cap.thietBi,
        so_thu_tu: cap.soThuTu,
        don_id: donId,
        luong_xuat: String(oLuong ? oLuong.value : '').trim(),
        tai_xe_id: String(oTaiXe.value || '').trim(),
        xe_id: String(oXe.value || '').trim(),
        niem_chi: oNiemChi ? String(oNiemChi.value || '').trim() : '',
        so_km: soKmChu,
        bttd: bttdChu,
        gio_khoi_hanh: oGio ? String(oGio.value || '') : '',
        ghi_chu: oGhiChu ? String(oGhiChu.value || '').trim() : '',
        chu_ky: oChuKy ? String(oChuKy.value || '') : ''
      };

      var hienThi = {
        soDon: String((document.getElementById('cap-hang-so-don') || {}).textContent || '').trim(),
        khachHang: layTomTat('Công ty'),
        congTrinh: layTomTat('Công trình'),
        ngayGiao: layTomTat('Ngày giao'),
        luongXuat: duLieu.luong_xuat,
        taiXe: chuChon(oTaiXe),
        soXe: chuChon(oXe)
      };

      // Vào hàng đợi TRƯỚC khi gửi: tắt máy giữa chừng cũng không mất phiếu.
      var xep = themVaoHangDoi({ id: id, duLieu: duLieu, hienThi: hienThi });
      if (!xep.ok) {
        bao(xep.loi, 'loi', 8000);
        return;
      }

      var kq = await guiNgayMuc({ id: id, duLieu: duLieu, hienThi: hienThi });

      if (kq.ok) {
        var soCuoi = String((kq.data && kq.data.so_phieu) || duLieu.so_phieu);
        chuyenVeDon(donId, 'Đã lưu phiếu ' + soCuoi + '.');
        return;
      }

      if (kq.choLai) {
        lamMoiSauKhiLuu(cap.thietBi);
        if (kq.ma === 'PHIEN') {
          bao(
            'Phiếu ' +
              cap.soPhieu +
              ' đã lưu trên máy. Phiên đăng nhập đã hết hạn — đăng nhập lại để tự gửi.',
            'canh-bao',
            9000
          );
        } else {
          bao(
            'Mất mạng. Phiếu ' +
              cap.soPhieu +
              ' đã lưu trên máy và sẽ tự gửi khi có mạng.',
            'canh-bao',
            9000
          );
        }
        return;
      }

      bao(
        'Chưa lưu được phiếu ' +
          cap.soPhieu +
          ': ' +
          (kq.loi || 'lỗi không rõ'),
        'loi',
        9000
      );
    } finally {
      dangGuiPhieu = false;
    }
  }

  // ===================================================================
  // KHỞI ĐỘNG
  // ===================================================================

  function khoiTao() {
    napBoDemTuTrang();
    xuLyDanhMuc();

    var form = document.getElementById('form-cap-hang');
    if (form) form.addEventListener('submit', xuLyGuiPhieu);

    ganNutChoGui();
    capNhatNutChoGui();

    window.addEventListener('tsgtnt:hang-doi-moi', capNhatNutChoGui);
    window.addEventListener('tsgtnt:da-gui-hang-doi', capNhatNutChoGui);
    window.addEventListener('storage', function (suKien) {
      if (!suKien || suKien.key === KHOA_HANG_DOI || suKien.key === null) {
        capNhatNutChoGui();
        if (soPhieuChoGui() > 0) {
          lanThuDongBo = 0;
          datHenDongBo(900);
        }
      }
    });

    batDauDongBoTuDong();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', khoiTao);
  } else {
    khoiTao();
  }
})();
