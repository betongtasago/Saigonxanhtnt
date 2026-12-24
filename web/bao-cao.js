// =====================================================================
// web/bao-cao.js — phần tương tác phía trình duyệt cho trang Báo cáo
// ngày của bản Rust:
//   - đổi ngày / Hôm nay / gõ Tìm nhanh: tải lại phần nội dung, không
//     rời trang (máy chủ Rust lọc và gom nhóm lại)
//   - bấm tên công ty: mở bảng chuyến của công ty trong ngày
//   - tự làm mới khi có phiếu mới (hỏi dấu vân tay dữ liệu mỗi 4 giây)
//   - cập nhật liên kết Xuất Excel theo ngày + từ khóa đang xem
// =====================================================================

(function () {
  'use strict';

  var khu = document.getElementById('khu-noi-dung');
  var form = document.getElementById('form-loc');
  var oNgay = document.getElementById('ngay-bao-cao');
  var oTim = document.getElementById('loc-tim-kiem');
  var nutXuat = document.getElementById('nut-xuat-excel');
  var nutHomNay = document.getElementById('nut-hom-nay');
  if (!khu || !form || !oNgay) return;

  var dangTai = false;
  var choTai = null; // tham số của lần tải đang chờ (nếu có)
  var demNhap = null;
  var ctyDangMo = '';
  try {
    ctyDangMo = new URLSearchParams(window.location.search).get('cty') || '';
  } catch (e) { /* bỏ qua */ }

  // Tự đóng thông báo sau một lúc
  document.querySelectorAll('.khung-thong-bao .thong-bao').forEach(function (hop) {
    setTimeout(function () {
      hop.classList.add('thong-bao--an');
      setTimeout(function () { hop.remove(); }, 300);
    }, 6000);
  });

  function homNay() {
    return khu.dataset.homNay || '';
  }

  function ngayDangChon() {
    var v = (oNgay.value || '').trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : homNay();
  }

  function tuKhoa() {
    return oTim && oTim.value ? oTim.value.trim() : '';
  }

  function noiDungRoot() {
    return document.getElementById('noi-dung-bao-cao');
  }

  function layPhienBan() {
    var nd = noiDungRoot();
    return nd ? (nd.dataset.phienBan || '') : '';
  }

  function capNhatNutXuat() {
    var nd = noiDungRoot();
    var href = nd ? (nd.dataset.excelHref || '') : '';
    if (nutXuat && href) nutXuat.href = href;
  }

  function capNhatDiaChi(ngay, q, cty) {
    try {
      var ts = new URLSearchParams();
      ts.set('ngay', ngay);
      if (q) ts.set('q', q);
      if (cty) ts.set('cty', cty);
      window.history.replaceState(null, '', window.location.pathname + '?' + ts.toString());
    } catch (e) { /* trình duyệt cũ: bỏ qua */ }
  }

  function taiNoiDung(opts) {
    opts = opts || {};
    if (dangTai) { choTai = opts; return; }
    dangTai = true;
    var ngay = ngayDangChon();
    var q = tuKhoa();
    var cty = typeof opts.cty === 'string' ? opts.cty : ctyDangMo;

    var url = '/bao-cao/noi-dung?ngay=' + encodeURIComponent(ngay);
    if (q) url += '&q=' + encodeURIComponent(q);
    if (cty) url += '&cty=' + encodeURIComponent(cty);

    fetch(url, { headers: { 'Accept': 'text/html' }, credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        // Hết phiên đăng nhập: máy chủ chuyển về trang đăng nhập — đi theo luôn.
        if (r.redirected && r.url.indexOf('/bao-cao/noi-dung') === -1) {
          window.location.href = r.url;
          return '';
        }
        return r.text();
      })
      .then(function (html) {
        if (!html) return;
        khu.innerHTML = html;
        capNhatNutXuat();
        capNhatDiaChi(ngay, q, cty);
        if (cty) {
          var el = document.getElementById('khu-chuyen-ky');
          if (el && el.scrollIntoView) {
            el.scrollIntoView({ behavior: 'smooth', block: 'end' });
          }
        }
      })
      .catch(function () { /* giữ nguyên nội dung cũ */ })
      .finally(function () {
        dangTai = false;
        if (choTai) {
          var tiep = choTai;
          choTai = null;
          taiNoiDung(tiep);
        }
      });
  }

  // ---------- Đổi ngày / gõ tìm nhanh / gửi form ----------
  oNgay.addEventListener('change', function () {
    if (!oNgay.value) oNgay.value = homNay();
    ctyDangMo = '';
    taiNoiDung();
  });

  if (oTim) {
    oTim.addEventListener('input', function () {
      if (demNhap) clearTimeout(demNhap);
      demNhap = setTimeout(function () {
        ctyDangMo = '';
        taiNoiDung();
      }, 300);
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (demNhap) clearTimeout(demNhap);
    ctyDangMo = '';
    taiNoiDung();
  });

  if (nutHomNay) {
    nutHomNay.addEventListener('click', function (e) {
      e.preventDefault();
      oNgay.value = homNay();
      ctyDangMo = '';
      taiNoiDung();
    });
  }

  // ---------- Bấm tên công ty / nút Đóng bảng chuyến ----------
  khu.addEventListener('click', function (e) {
    var dich = e.target;
    if (!dich || !dich.closest) return;

    var tenCty = dich.closest('a.lien-ket-ten[data-cty]');
    if (tenCty) {
      e.preventDefault();
      ctyDangMo = tenCty.dataset.cty || '';
      taiNoiDung({ cty: ctyDangMo });
      return;
    }

    var nutDong = dich.closest('#nut-dong-chuyen-ky');
    if (nutDong) {
      e.preventDefault();
      ctyDangMo = '';
      taiNoiDung({ cty: '' });
    }
  });

  // ---------- Tự làm mới khi có phiếu mới ----------
  function dongBoTuDong() {
    if (document.hidden || dangTai) return;
    var ngay = ngayDangChon();
    fetch('/bao-cao/phien-ban?ngay=' + encodeURIComponent(ngay), {
      credentials: 'same-origin',
      headers: { 'Accept': 'application/json' },
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (kq) {
        if (!kq || typeof kq.v !== 'string' || !kq.v) return;
        if (kq.v !== layPhienBan()) {
          taiNoiDung({ cty: ctyDangMo });
        }
      })
      .catch(function () {});
  }

  setInterval(dongBoTuDong, 4000);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) dongBoTuDong();
  });
})();
