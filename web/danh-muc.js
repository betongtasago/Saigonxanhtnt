// =====================================================================
// web/danh-muc.js — phần tương tác nhỏ cho hai trang danh mục Công ty
// và Công trình của bản Rust:
//   - lọc ngay trên bảng theo ô tìm và ô "Hiện mục đã ngừng dùng"
//   - hộp xác nhận trước khi ngừng dùng / xóa
//   - cuộn tới form và đặt con trỏ vào ô tên khi mở form thêm / sửa
// =====================================================================

(function () {
  'use strict';

  // Tự đóng thông báo sau một lúc
  document.querySelectorAll('.khung-thong-bao .thong-bao').forEach(function (hop) {
    setTimeout(function () {
      hop.classList.add('thong-bao--an');
      setTimeout(function () { hop.remove(); }, 300);
    }, 6000);
  });

  // ---------- Lọc ngay trên bảng ----------
  var bang = document.getElementById('bang-dm');
  var oTim = document.getElementById('dm-tim');
  var oNgung = document.getElementById('dm-ngung');
  var dongTrong = document.getElementById('dong-loc-trong');

  if (bang) {
    var cacDong = function () {
      return Array.prototype.slice.call(bang.querySelectorAll('tbody tr[data-tim]'));
    };
    var apDung = function () {
      var tim = (oTim && oTim.value ? oTim.value : '').trim().toLowerCase();
      var hienNgung = !!(oNgung && oNgung.checked);
      var dem = 0;
      cacDong().forEach(function (tr) {
        var ngung = tr.getAttribute('data-ngung') === '1';
        var khop = (hienNgung || !ngung) &&
          (!tim || (tr.getAttribute('data-tim') || '').indexOf(tim) !== -1);
        tr.hidden = !khop;
        if (khop) dem += 1;
      });
      if (dongTrong) dongTrong.hidden = dem > 0;
    };
    if (oTim) oTim.addEventListener('input', apDung);
    if (oNgung) oNgung.addEventListener('change', apDung);
    apDung();
  }

  // ---------- Hộp xác nhận trước khi ngừng dùng / xóa ----------
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest
      ? e.target.closest('[data-xac-nhan]')
      : null;
    if (!b) return;
    var cau = b.getAttribute('data-xac-nhan') || '';
    if (cau && !window.confirm(cau)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  // ---------- Mở form thêm / sửa: cuộn tới và đặt con trỏ ----------
  var khuForm = document.getElementById('khu-form-danh-muc');
  if (khuForm) {
    var ts = '';
    try { ts = new URLSearchParams(window.location.search); } catch (e2) { ts = null; }
    var dangMo = (ts && (ts.get('them') === '1' || ts.get('sua'))) ||
      /(\?|&)(them=1|sua=)/.test(window.location.search);
    if (dangMo) {
      try {
        khuForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (e3) {
        khuForm.scrollIntoView();
      }
      var oTen = document.getElementById('ct-ten');
      if (oTen) oTen.focus();
    }
  }
})();
