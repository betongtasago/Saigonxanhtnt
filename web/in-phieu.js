// =====================================================================
// web/in-phieu.js — nút In và tự mở hộp thoại in cho trang /in-phieu,
// /in-can-xe; và chụp ảnh phiếu (?chup=1) để sao chép vào bộ nhớ tạm
// dán vào Zalo như bản JS (js/chup-phieu.js).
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

  // -------------------------------------------------------------------
  // CHỤP ẢNH PHIẾU (?chup=1) — không in, tự chụp rồi sao chép ảnh
  // -------------------------------------------------------------------
  if (thamSo.get('chup') === '1') {
    chupPhieu();
    return;
  }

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

  // -------------------------------------------------------------------
  // Hàm chụp ảnh phiếu và sao chép vào bộ nhớ tạm
  // -------------------------------------------------------------------
  function bao(noiDung, loai) {
    var khung = document.createElement('div');
    khung.className = 'khung-thong-bao';
    khung.setAttribute('role', 'status');
    khung.setAttribute('aria-live', 'polite');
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
    dong.addEventListener('click', function () { khung.remove(); });
    hop.appendChild(span);
    hop.appendChild(dong);
    khung.appendChild(hop);
    document.body.appendChild(khung);
    setTimeout(function () {
      hop.classList.add('thong-bao--an');
      setTimeout(function () { khung.remove(); }, 300);
    }, 6000);
  }

  function taiThuVien() {
    if (layHam()) return Promise.resolve();
    return new Promise(function (xong, loi) {
      var s = document.createElement('script');
      s.src = '/vendor/html2canvas-pro.min.js?v=0.3.2';
      s.onload = xong;
      s.onerror = function () { loi(new Error('Không tải được thư viện chụp ảnh.')); };
      document.head.appendChild(s);
    });
  }

  function layHam() {
    var h = window.html2canvas;
    if (typeof h === 'function') return h;
    if (h) {
      if (typeof h.default === 'function') return h.default;
      if (typeof h.html2canvas === 'function') return h.html2canvas;
    }
    return null;
  }

  function choAnh(anh) {
    if (!anh || anh.complete) return Promise.resolve();
    return new Promise(function (xong) {
      anh.addEventListener('load', xong, { once: true });
      anh.addEventListener('error', xong, { once: true });
    });
  }

  function chupAnh(toInEl) {
    return taiThuVien().then(function () {
      var ham = layHam();
      if (!ham) throw new Error('Không tải được thư viện chụp ảnh.');
      var anh = Array.prototype.slice.call(toInEl.querySelectorAll('img'));
      return Promise.all(anh.map(choAnh)).then(function () {
        return Promise.resolve(ham(toInEl, {
          scale: 2,
          backgroundColor: '#ffffff',
          useCORS: true
        }));
      });
    }).then(function (canvas) {
      return new Promise(function (xong, loi) {
        if (canvas && typeof canvas.toBlob === 'function') {
          canvas.toBlob(function (b) {
            if (b) xong(b);
            else loi(new Error('Không tạo được ảnh.'));
          }, 'image/png');
        } else if (canvas && typeof canvas.convertToBlob === 'function') {
          canvas.convertToBlob({ type: 'image/png' }).then(xong, loi);
        } else {
          loi(new Error('Không tạo được ảnh.'));
        }
      });
    });
  }

  function taiVeMay(blob, tenFile) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = tenFile;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  function hienNutSaoChep(file) {
    var cu = document.getElementById('nut-sao-chep-anh');
    if (cu) cu.remove();

    var nutCopy = document.createElement('button');
    nutCopy.id = 'nut-sao-chep-anh';
    nutCopy.type = 'button';
    nutCopy.textContent = 'Sao chép ảnh phiếu';
    nutCopy.setAttribute('style', [
      'position:fixed', 'inset:0', 'margin:auto', 'width:max-content',
      'height:max-content', 'z-index:9999', 'padding:14px 28px',
      'font:600 16px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif',
      'color:#fff', 'background:#0f4569', 'border:0', 'border-radius:12px',
      'box-shadow:0 6px 20px rgba(15,69,105,.35)', 'cursor:pointer'
    ].join(';'));

    var hen = function () { setTimeout(function () { nutCopy.remove(); }, 60000); };

    nutCopy.addEventListener('click', function () {
      try {
        navigator.clipboard.write([new ClipboardItem({ 'image/png': file })])
          .then(function () {
            nutCopy.remove();
            bao('Đã sao chép ảnh phiếu. Dán (Ctrl+V) vào Zalo hoặc nơi khác để gửi.', 'thanh-cong');
          })
          .catch(function () {
            bao('Trình duyệt vẫn chưa cho sao chép. Bấm đúp vào ảnh phiếu để chọn, Ctrl+C rồi dán (Ctrl+V).', 'loi');
            hen();
          });
      } catch (e) {
        bao('Trình duyệt vẫn chưa cho sao chép. Bấm đúp vào ảnh phiếu để chọn, Ctrl+C rồi dán (Ctrl+V).', 'loi');
        hen();
      }
    });

    document.body.appendChild(nutCopy);
    nutCopy.focus();
    bao('Trình duyệt yêu cầu bấm nút một lần để được sao chép ảnh phiếu vào bộ nhớ tạm.', 'canh-bao');
    hen();
  }

  function chupPhieu() {
    var soPhieu = (document.getElementById('so-phieu') || {}).textContent || '';
    soPhieu = soPhieu.trim();
    if (soPhieu === '—') soPhieu = '';
    var tenFile = 'phieu-' + String(soPhieu || 'phieu').replace(/[^\w.-]/g, '') + '.png';

    chupAnh(toIn).then(function (blob) {
      var file = new File([blob], tenFile, { type: 'image/png' });
      if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        var viet;
        try {
          viet = navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]);
        } catch (e) {
          hienNutSaoChep(file);
          return;
        }
        return viet.then(function () {
          bao('Đã sao chép ảnh phiếu. Dán (Ctrl+V) vào Zalo hoặc nơi khác để gửi.', 'thanh-cong');
        }).catch(function () {
          hienNutSaoChep(file);
        });
      }
      taiVeMay(blob, tenFile);
      bao('Trình duyệt này chưa hỗ trợ sao chép ảnh nên đã tải ảnh phiếu về máy. Đính kèm ảnh để gửi.', 'canh-bao');
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      bao('Không chụp được ảnh phiếu: ' + (err && err.message ? err.message : err), 'loi');
    });
  }
})();
