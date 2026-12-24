// =====================================================================
// web/in-phieu.js — nút In và tự mở hộp thoại in cho trang /in-phieu.
// Giống bản JS cũ: ?in=1 thì in ngay; không có thì xem trước, hết ~40
// giây không thao tác gì mới tự mở hộp thoại in.
// =====================================================================

(function () {
  'use strict';

  var nut = document.getElementById('nut-in');
  var toIn = document.getElementById('to-in');
  if (!toIn) return;

  function inNgay() {
    var anhChuaXong = Array.prototype.slice.call(document.images).filter(function (a) {
      return !a.complete;
    });
    var xong = function () { window.print(); };
    if (!anhChuaXong.length) {
      requestAnimationFrame(function () { requestAnimationFrame(xong); });
      return;
    }
    var con = anhChuaXong.length;
    var giam = function () {
      con -= 1;
      if (con === 0) requestAnimationFrame(function () { requestAnimationFrame(xong); });
    };
    anhChuaXong.forEach(function (a) {
      a.addEventListener('load', giam, { once: true });
      a.addEventListener('error', giam, { once: true });
    });
  }

  if (nut) nut.addEventListener('click', inNgay);

  var thamSo = new URLSearchParams(window.location.search);
  if (thamSo.get('in') === '1') {
    window.addEventListener('load', function () { setTimeout(inNgay, 100); });
    return;
  }

  // Tự in sau 40 giây không thao tác; có thao tác thì huỷ vĩnh viễn.
  var conDem = true;
  var huy = function () { conDem = false; };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (s) {
    window.addEventListener(s, huy, { passive: true, capture: true });
  });
  if (nut) nut.addEventListener('click', huy, { capture: true });

  var daDem = 0;
  var buocMs = 250;
  var timer = setInterval(function () {
    if (!conDem) { clearInterval(timer); return; }
    if (document.hidden) return;
    daDem += buocMs;
    if (daDem >= 40 * 1000) {
      clearInterval(timer);
      if (conDem && !document.hidden) inNgay();
    }
  }, buocMs);
})();
