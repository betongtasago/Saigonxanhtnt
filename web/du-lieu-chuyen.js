// =====================================================================
// web/du-lieu-chuyen.js — phần tương tác phía trình duyệt cho trang
// Dữ liệu chuyến của bản Rust:
//   - đổi xe trong ô "Lọc theo xe" thì tự gửi form (lọc ngay)
//   - bộ tích chọn nhiều chuyến + nút "Xóa đã chọn" (quản trị viên)
//   - hộp xác nhận trước khi xóa, tự đóng thông báo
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

  // ---------- Lọc theo xe: đổi lựa chọn là gửi form ngay ----------
  var formLoc = document.getElementById('form-loc-xe') || document.getElementById('loc-xe');
  var oLocXe = document.getElementById('o-loc-xe');
  if (formLoc && oLocXe && formLoc.tagName === 'FORM') {
    oLocXe.addEventListener('change', function () { formLoc.submit(); });
  }

  // ---------- Chọn nhiều chuyến để xóa (chỉ quản trị viên) ----------
  var formXoa = document.getElementById('form-xoa-chuyen');
  if (!formXoa) return;

  var oIds = document.getElementById('o-ids-xoa');
  var nutXoa = document.getElementById('nut-xoa-da-chon');
  var nutTatCa = document.getElementById('nut-chon-tat-ca');
  var chuXoa = document.getElementById('chu-xoa-da-chon');
  var chuTatCa = document.getElementById('chu-chon-tat-ca');
  var hopTatCa = document.getElementById('chon-tat-ca');

  function cacHop() {
    return Array.prototype.slice.call(
      document.querySelectorAll('#bang-chuyen tbody input.tich-dong')
    );
  }
  function cacHopDung() {
    return cacHop().filter(function (h) { return !h.disabled; });
  }
  function soVN(n) {
    try { return Number(n).toLocaleString('vi-VN'); } catch (e) { return String(n); }
  }

  function capNhat() {
    var daTich = cacHop().filter(function (h) { return h.checked && !h.disabled; });
    var dung = cacHopDung();
    var het = dung.length > 0 && daTich.length === dung.length;
    if (nutXoa) {
      nutXoa.hidden = daTich.length === 0;
      if (chuXoa) chuXoa.textContent = soVN(daTich.length) + ' — Xóa đã chọn';
    }
    if (hopTatCa) {
      hopTatCa.checked = het;
      hopTatCa.indeterminate = daTich.length > 0 && daTich.length < dung.length;
    }
    if (nutTatCa && chuTatCa) {
      nutTatCa.hidden = dung.length === 0;
      chuTatCa.textContent = het
        ? 'Bỏ chọn tất cả'
        : 'Chọn tất cả (' + daTich.length + '/' + dung.length + ')';
    }
  }

  if (hopTatCa) {
    hopTatCa.addEventListener('change', function () {
      var dung = cacHopDung();
      dung.forEach(function (h) { h.checked = hopTatCa.checked; });
      capNhat();
    });
  }

  if (nutTatCa) {
    nutTatCa.addEventListener('click', function () {
      var dung = cacHopDung();
      var het = dung.length > 0 && dung.every(function (h) { return h.checked; });
      dung.forEach(function (h) { h.checked = !het; });
      capNhat();
    });
  }

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.classList || !t.classList.contains('tich-dong')) return;
    if (t.classList.contains('tich-dong--tat-ca')) return;
    capNhat();
  });

  // Hộp xác nhận cho mọi nút gửi form có data-xac-nhan; nhớ nút vừa bấm
  // để biết là xóa từng dòng (name="xoa_mot") hay xóa các dòng đã tích.
  var nutVuaBam = null;
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest
      ? e.target.closest('button[type="submit"]')
      : null;
    if (!b) return;
    nutVuaBam = b;
    var cau = b.getAttribute('data-xac-nhan') || '';
    if (cau && !window.confirm(cau)) e.preventDefault();
  }, true);

  formXoa.addEventListener('submit', function () {
    if (nutVuaBam && nutVuaBam.name === 'xoa_mot') {
      if (oIds) oIds.value = '';
      return;
    }
    var ds = cacHop()
      .filter(function (h) { return h.checked && !h.disabled; })
      .map(function (h) { return h.value; });
    if (oIds) oIds.value = ds.join(',');
  });

  capNhat();
})();
