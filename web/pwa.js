// =====================================================================
// web/pwa.js — theo dõi kết nối + thanh báo mạng + service worker +
// cài ứng dụng + lưu hồ sơ đăng nhập để mở lại khi mất mạng.
// Nạp trên MỌI trang (kể cả trang đăng nhập và trang in).
// =====================================================================

(function () {
  'use strict';

  var KHOA_HO_SO = 'tsgtnt.ho_so';

  // -------------------------------------------------------------------
  // 1. Thanh báo mạng + thăm dò máy chủ
  // -------------------------------------------------------------------
  var HAN_THAM_DO_MS = 6000;
  var KHOANG_OK_MS = 60000;
  var KHOANG_CHAP_CHON_MS = 20000;

  var trangThai = 'ok'; // 'ok' | 'mat' | 'chap_chon'
  var lanThamDoCuoi = 0;
  var daTungMat = false;
  var henThamDo = null;
  var henAn = null;
  var thanh = null;
  var dangThamDo = null;
  var daKhoiDongMang = false;

  function damBaoThanh() {
    if (typeof document === 'undefined' || !document.body) return null;
    if (thanh && document.body.contains(thanh)) return thanh;
    thanh = document.createElement('div');
    thanh.className = 'bang-ket-noi-pro';
    thanh.id = 'bang-ket-noi-pro';
    thanh.setAttribute('role', 'status');
    thanh.setAttribute('aria-live', 'polite');
    thanh.hidden = true;
    document.body.appendChild(thanh);
    return thanh;
  }

  function datThanh(loai, chu, tuAn) {
    var o = damBaoThanh();
    if (!o) return;

    if (henAn) {
      clearTimeout(henAn);
      henAn = null;
    }
    o.className = 'bang-ket-noi-pro' + (loai ? ' bang-ket-noi-pro--' + loai : '');
    o.textContent = chu;
    o.hidden = false;

    if (tuAn) {
      henAn = setTimeout(function () {
        if (thanh) thanh.hidden = true;
      }, 2800);
    }
  }

  function capNhatThanh() {
    if (trangThai === 'mat') {
      datThanh(
        'mat',
        'Mất kết nối máy chủ. Vẫn lập phiếu bình thường — dữ liệu sẽ tự đồng bộ khi có mạng.',
        false
      );
      return;
    }
    if (trangThai === 'chap_chon') {
      datThanh(
        'chap_chon',
        'Kết nối máy chủ chập chờn. Dữ liệu có thể chậm hơn — app vẫn tự thử lại.',
        false
      );
    }
  }

  function chuyenTrangThai(moi) {
    var cu = trangThai;
    trangThai = moi;

    if (typeof window === 'undefined') return;

    if (moi === 'ok') {
      if (cu !== 'ok' || daTungMat) {
        datThanh('lai', 'Đã có kết nối trở lại. Dữ liệu sẽ tự đồng bộ.', true);
        daTungMat = false;
        window.dispatchEvent(
          new CustomEvent('tsgtnt:mang-thay-doi', {
            detail: { trangThai: 'ok', coMang: true }
          })
        );
      } else if (thanh) {
        thanh.hidden = true;
      }
      return;
    }

    if (moi === 'mat') daTungMat = true;
    capNhatThanh();
    window.dispatchEvent(
      new CustomEvent('tsgtnt:mang-thay-doi', {
        detail: { trangThai: moi, coMang: moi === 'ok' }
      })
    );
  }

  function dangKetNoiMay() {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  async function thamDoThat() {
    if (!dangKetNoiMay()) {
      chuyenTrangThai('mat');
      return false;
    }

    var dieuKhien = null;
    var hen = null;

    try {
      if (typeof AbortController !== 'undefined') {
        dieuKhien = new AbortController();
        hen = setTimeout(function () {
          dieuKhien.abort();
        }, HAN_THAM_DO_MS);
      }

      var dap = await fetch('/api/mang', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin',
        signal: dieuKhien ? dieuKhien.signal : undefined
      });

      if (dap.ok || dap.status < 500) {
        chuyenTrangThai('ok');
        return true;
      }
      chuyenTrangThai('chap_chon');
      return false;
    } catch (e) {
      chuyenTrangThai('chap_chon');
      return false;
    } finally {
      if (hen) clearTimeout(hen);
      lanThamDoCuoi = Date.now();
    }
  }

  function thamDo() {
    if (dangThamDo) return dangThamDo;
    dangThamDo = thamDoThat();
    var xong = function () {
      dangThamDo = null;
    };
    dangThamDo.then(xong, xong);
    return dangThamDo;
  }

  function henLai(ms) {
    if (typeof window === 'undefined') return;
    if (henThamDo) clearTimeout(henThamDo);
    henThamDo = setTimeout(async function () {
      henThamDo = null;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      var ok = await thamDo();
      henLai(ok ? KHOANG_OK_MS : KHOANG_CHAP_CHON_MS);
    }, Math.max(1000, ms));
  }

  function batDauTheoDoiKetNoi() {
    if (daKhoiDongMang || typeof window === 'undefined') return;
    daKhoiDongMang = true;

    window.addEventListener('offline', function () {
      chuyenTrangThai('mat');
    });

    window.addEventListener('online', async function () {
      var ok = await thamDo();
      henLai(ok ? KHOANG_OK_MS : KHOANG_CHAP_CHON_MS);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') return;
      if (trangThai !== 'ok' || Date.now() - lanThamDoCuoi > 15000) {
        thamDo().then(function (ok) {
          henLai(ok ? KHOANG_OK_MS : KHOANG_CHAP_CHON_MS);
        });
      }
    });

    thamDo().then(function (ok) {
      henLai(ok ? KHOANG_OK_MS : KHOANG_CHAP_CHON_MS);
    });
  }

  window.tsgtntMang = {
    dangKetNoi: function () {
      return trangThai === 'ok';
    },
    dangKetNoiMay: dangKetNoiMay,
    trangThai: function () {
      return trangThai;
    }
  };

  // -------------------------------------------------------------------
  // 2. Thông báo nổi dùng chung
  // -------------------------------------------------------------------
  window.tsgtntBao = function (noiDung, loai, ms) {
    if (typeof document === 'undefined' || !document.body) return null;
    var khung = document.querySelector('.khung-thong-bao');
    if (!khung) {
      khung = document.createElement('div');
      khung.className = 'khung-thong-bao';
      khung.setAttribute('role', 'status');
      khung.setAttribute('aria-live', 'polite');
      document.body.appendChild(khung);
    }

    var hop = document.createElement('div');
    hop.className = 'thong-bao thong-bao--' + (loai || 'thanh-cong');
    var span = document.createElement('span');
    span.className = 'thong-bao__noi-dung';
    span.textContent = noiDung;
    var dong = document.createElement('button');
    dong.type = 'button';
    dong.className = 'thong-bao__dong';
    dong.setAttribute('aria-label', 'Đóng thông báo');
    dong.textContent = '×';
    dong.addEventListener('click', function () {
      hop.remove();
    });
    hop.appendChild(span);
    hop.appendChild(dong);
    khung.appendChild(hop);

    setTimeout(function () {
      hop.classList.add('thong-bao--an');
      setTimeout(function () {
        hop.remove();
      }, 300);
    }, Math.max(1500, Number(ms) || 6000));
    return hop;
  };

  // -------------------------------------------------------------------
  // 3. Service worker (giữ bản lưu để mở app khi mất mạng)
  // -------------------------------------------------------------------
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    var anToan =
      location.protocol === 'https:' ||
      ['localhost', '127.0.0.1', '[::1]'].indexOf(location.hostname) >= 0;

    if (anToan) {
      var dangKy = function () {
        navigator.serviceWorker.register('/sw.js').catch(function (loi) {
          if (typeof console !== 'undefined' && console.warn) {
            console.warn('Không đăng ký được service worker:', loi && loi.message ? loi.message : loi);
          }
        });
      };
      if (document.readyState === 'complete') dangKy();
      else window.addEventListener('load', dangKy);
    }
  }

  // -------------------------------------------------------------------
  // 4. Cài ứng dụng (PWA) + hướng dẫn cài trên iPhone Safari
  // -------------------------------------------------------------------
  var KHOA_DA_HIEU_IPHONE = 'tsgtnt.da_hieu_cai_iphone';
  var suKienCai = null;
  var nutCaiDat = document.getElementById('nut-cai-dat');
  var huongDanIphone = null;
  var dangMoHuongDanIphone = false;

  function laSafariTrenIphone() {
    if (typeof navigator === 'undefined') return false;
    var ua = String(navigator.userAgent || '');
    if (!/iPhone/i.test(ua)) return false;
    if (!/Safari/i.test(ua)) return false;
    if (/(CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|YaBrowser|DuckDuckGo)/i.test(ua)) return false;
    return true;
  }

  function dangOChuongTrinhUngDung() {
    try {
      if (typeof navigator !== 'undefined' && navigator.standalone === true) return true;
      if (
        window.matchMedia &&
        window.matchMedia('(display-mode: standalone)').matches
      ) {
        return true;
      }
    } catch (e) {
      /* bỏ qua */
    }
    return false;
  }

  function daHieuCaiIphone() {
    try {
      return window.sessionStorage.getItem(KHOA_DA_HIEU_IPHONE) === '1';
    } catch (e) {
      return false;
    }
  }

  function danhDauDaHieuCaiIphone() {
    try {
      window.sessionStorage.setItem(KHOA_DA_HIEU_IPHONE, '1');
    } catch (e) {
      /* bỏ qua */
    }
  }

  function canHuongDanIphone() {
    return laSafariTrenIphone() && !dangOChuongTrinhUngDung() && !daHieuCaiIphone();
  }

  function capNhatNutCai() {
    if (!nutCaiDat || !document.body || !document.body.contains(nutCaiDat)) {
      nutCaiDat = document.getElementById('nut-cai-dat');
    }
    if (nutCaiDat) nutCaiDat.hidden = !(suKienCai || canHuongDanIphone());
  }

  window.addEventListener('beforeinstallprompt', function (suKien) {
    suKien.preventDefault();
    suKienCai = suKien;
    capNhatNutCai();
  });

  window.addEventListener('appinstalled', function () {
    suKienCai = null;
    capNhatNutCai();
  });

  function taoHuongDanIphone() {
    if (huongDanIphone && document.body.contains(huongDanIphone)) return huongDanIphone;

    var lop = document.createElement('div');
    lop.className = 'lop-phu huong-dan-iphone-lop';
    lop.id = 'huong-dan-iphone';
    lop.hidden = true;
    lop.setAttribute('role', 'dialog');
    lop.setAttribute('aria-modal', 'true');
    lop.setAttribute('aria-labelledby', 'huong-dan-iphone-tieu-de');
    lop.innerHTML =
      '<div class="hop-thoai huong-dan-iphone-hop">' +
        '<div class="huong-dan-iphone__dau">' +
          '<img class="huong-dan-iphone__anh" src="/assets/icon.png?v=0.3.2" alt="">' +
          '<h2 class="huong-dan-iphone__tieu-de" id="huong-dan-iphone-tieu-de">Cài TSGTNT vào iPhone</h2>' +
          '<button class="nut nut--vien nut--icon nut--nho" type="button" id="huong-dan-iphone-dong" title="Đóng" aria-label="Đóng">' +
            '<svg class="bieu-tuong" aria-hidden="true"><use href="/assets/icons.svg?v=0.3.2#ico-dong"></use></svg>' +
          '</button>' +
        '</div>' +
        '<div class="huong-dan-iphone__danh-sach">' +
          '<div class="huong-dan-iphone__buoc">' +
            '<span class="huong-dan-iphone__icon" aria-hidden="true">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                '<path d="M12 3v12"/><path d="M8 7l4-4 4 4"/>' +
                '<path d="M6 11H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1"/>' +
              '</svg>' +
            '</span>' +
            '<div class="huong-dan-iphone__noi-dung">' +
              '<strong class="huong-dan-iphone__dong-chinh">Bấm nút Chia sẻ trên thanh Safari.</strong>' +
              '<span class="huong-dan-iphone__phu">Biểu tượng ô vuông có mũi tên hướng lên.</span>' +
            '</div>' +
          '</div>' +
          '<div class="huong-dan-iphone__buoc">' +
            '<span class="huong-dan-iphone__icon" aria-hidden="true">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>' +
              '</svg>' +
            '</span>' +
            '<div class="huong-dan-iphone__noi-dung">' +
              '<strong class="huong-dan-iphone__dong-chinh">Chọn “Thêm vào Màn hình chính”.</strong>' +
              '<span class="huong-dan-iphone__phu">Trong bảng Chia sẻ hiện ra, cuộn xuống nếu cần.</span>' +
            '</div>' +
          '</div>' +
          '<div class="huong-dan-iphone__buoc">' +
            '<span class="huong-dan-iphone__icon" aria-hidden="true">' +
              '<span class="huong-dan-iphone__chu">Thêm</span>' +
            '</span>' +
            '<div class="huong-dan-iphone__noi-dung">' +
              '<strong class="huong-dan-iphone__dong-chinh">Bấm “Thêm” để hoàn tất.</strong>' +
              '<span class="huong-dan-iphone__phu">Biểu tượng TSGTNT sẽ nằm trên màn hình chính.</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<button class="nut nut--chinh nut--rong huong-dan-iphone__hieu" type="button" id="huong-dan-iphone-hieu">Đã hiểu</button>' +
      '</div>';
    document.body.appendChild(lop);
    huongDanIphone = lop;

    lop.addEventListener('click', function (e) {
      if (e.target === lop) dongHuongDanIphone(false);
    });
    var nutDong = lop.querySelector('#huong-dan-iphone-dong');
    if (nutDong) {
      nutDong.addEventListener('click', function () {
        dongHuongDanIphone(false);
      });
    }
    var nutHieu = lop.querySelector('#huong-dan-iphone-hieu');
    if (nutHieu) {
      nutHieu.addEventListener('click', function () {
        dongHuongDanIphone(true);
      });
    }
    document.addEventListener('keydown', function (e) {
      if (!dangMoHuongDanIphone) return;
      if (e.key === 'Escape' || e.key === 'Esc') dongHuongDanIphone(false);
    });
    return lop;
  }

  function moHuongDanIphone() {
    var lop = taoHuongDanIphone();
    if (!lop) return;
    dangMoHuongDanIphone = true;
    lop.hidden = false;
    if (document.body) document.body.classList.add('huong-dan-iphone-dang-mo');
    var nutDong = lop.querySelector('#huong-dan-iphone-dong');
    if (nutDong && typeof nutDong.focus === 'function') {
      try {
        nutDong.focus();
      } catch (e) {
        /* bỏ qua */
      }
    }
  }

  function dongHuongDanIphone(daHieu) {
    if (daHieu) danhDauDaHieuCaiIphone();
    if (huongDanIphone) huongDanIphone.hidden = true;
    dangMoHuongDanIphone = false;
    if (document.body) document.body.classList.remove('huong-dan-iphone-dang-mo');
    if (daHieu) {
      capNhatNutCai();
      return;
    }
    var nut = document.getElementById('nut-cai-dat');
    if (nut && !nut.hidden && typeof nut.focus === 'function') {
      try {
        nut.focus();
      } catch (e) {
        /* bỏ qua */
      }
    }
  }

  if (nutCaiDat) {
    nutCaiDat.addEventListener('click', async function () {
      if (canHuongDanIphone()) {
        moHuongDanIphone();
        return;
      }
      if (!suKienCai) {
        window.tsgtntBao(
          'Trình duyệt chưa cho cài lúc này. Trên iPhone: mở Safari → Chia sẻ → Thêm vào MH chính.',
          'canh-bao'
        );
        return;
      }
      var suKien = suKienCai;
      suKienCai = null;
      try {
        suKien.prompt();
        var luaChon = await suKien.userChoice;
        if (!luaChon || luaChon.outcome !== 'accepted') {
          window.tsgtntBao('Bạn chưa cài. Bấm lại khi muốn cài ứng dụng.', 'canh-bao');
        }
      } catch (e) {
        window.tsgtntBao('Không mở được hộp thoại cài đặt. Thử lại sau.', 'loi');
      }
      capNhatNutCai();
    });
  }
  capNhatNutCai();

  // -------------------------------------------------------------------
  // 5. Hồ sơ đăng nhập lưu trên máy + thông báo ở trang đăng nhập
  // -------------------------------------------------------------------
  function docHoSo() {
    try {
      var raw = window.localStorage.getItem(KHOA_HO_SO);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return obj && obj.userId ? obj : null;
    } catch (e) {
      return null;
    }
  }

  function luuHoSoTuTrang() {
    var o = document.getElementById('tsgtnt-ho-so');
    if (!o) return;
    var userId = String(o.getAttribute('data-user-id') || '').trim();
    if (!userId) return;
    try {
      window.localStorage.setItem(
        KHOA_HO_SO,
        JSON.stringify({
          userId: userId,
          email: String(o.getAttribute('data-email') || ''),
          hoTen: String(o.getAttribute('data-ho-ten') || ''),
          vaiTro: String(o.getAttribute('data-vai-tro') || ''),
          tenVaiTro: String(o.getAttribute('data-ten-vai-tro') || ''),
          luc: Date.now()
        })
      );
    } catch (e) {
      /* trình duyệt chặn lưu trữ: bỏ qua */
    }
  }

  function xoaHoSoKhiDangXuat() {
    var formThoat = document.querySelector('form.thanh-tren__dang-xuat');
    if (!formThoat) return;
    formThoat.addEventListener('submit', function () {
      try {
        window.localStorage.removeItem(KHOA_HO_SO);
        window.localStorage.removeItem('tsgtnt.danh_muc');
      } catch (e) {
        /* bỏ qua */
      }
      try {
        window.sessionStorage.removeItem(KHOA_DA_HIEU_IPHONE);
      } catch (e) {
        /* bỏ qua */
      }
    });
  }

  function dangMatMang() {
    return (
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      trangThai !== 'ok'
    );
  }

  function capNhatCanhBaoDangNhap() {
    if (typeof document === 'undefined' || !document.body) return;
    if (!document.body.classList.contains('trang-dang-nhap')) return;

    var cu = document.getElementById('canh-bao-ngoai-tuyen');
    var hoSo = docHoSo();
    if (!dangMatMang() || !hoSo) {
      if (cu) cu.remove();
      return;
    }
    if (cu) return;

    var hop = document.querySelector('.hop-dang-nhap');
    if (!hop) return;

    var div = document.createElement('div');
    div.className = 'hop-canh-bao';
    div.id = 'canh-bao-ngoai-tuyen';

    var strong = document.createElement('strong');
    strong.textContent = 'Bạn đang mất mạng.';
    div.appendChild(strong);

    var ten = hoSo.hoTen ? ' (' + hoSo.hoTen + ')' : '';
    div.appendChild(
      document.createTextNode(
        ' Phiếu đã lập trên máy vẫn được giữ' + ten + ' và tự gửi khi có mạng.'
      )
    );

    var a = document.createElement('a');
    a.href = '/don-hang';
    a.textContent = 'Mở lại trang đơn hàng';
    a.style.display = 'block';
    a.style.marginTop = '6px';
    div.appendChild(a);

    var form = hop.querySelector('#form-dang-nhap');
    if (form && form.parentNode === hop) hop.insertBefore(div, form);
    else hop.appendChild(div);
  }

  window.addEventListener('tsgtnt:mang-thay-doi', capNhatCanhBaoDangNhap);

  // -------------------------------------------------------------------
  // 6. Khởi động
  // -------------------------------------------------------------------
  batDauTheoDoiKetNoi();
  luuHoSoTuTrang();
  xoaHoSoKhiDangXuat();
  capNhatCanhBaoDangNhap();
})();
