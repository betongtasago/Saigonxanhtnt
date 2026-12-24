// =====================================================================
// web/quan-tri.js — phần tương tác phía trình duyệt cho trang Quản trị
// của bản Rust:
//   - tự đóng thông báo, hộp xác nhận trước khi khóa / ngừng dùng / xóa
//   - kiểm tra nhanh các form (tạo tài khoản, danh mục, mật khẩu)
//   - ô vẽ chữ ký người điều hành (lưu trên máy này)
//   - sổ mã máy cấp hàng (lưu trên máy này)
// =====================================================================

(function () {
  'use strict';

  // ---------- Thông báo nổi ----------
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

  document.querySelectorAll('.khung-thong-bao .thong-bao').forEach(function (hop) {
    setTimeout(function () {
      hop.classList.add('thong-bao--an');
      setTimeout(function () { hop.remove(); }, 300);
    }, 6000);
  });

  // ---------- Hộp xác nhận ----------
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

  // ---------- Ô "Hiện mục đã ngừng dùng": đổi là lọc lại ----------
  var oNgung = document.getElementById('hien-ngung-dung');
  var formNgung = document.getElementById('form-hien-ngung');
  if (oNgung && formNgung) {
    oNgung.addEventListener('change', function () { formNgung.submit(); });
  }

  // ---------- Mở form: cuộn tới và đặt con trỏ ----------
  ['khu-tao-tai-khoan', 'khu-sua-ho-ten', 'khu-dat-lai-mat-khau', 'khu-form-danh-muc'].forEach(function (id) {
    var khu = document.getElementById(id);
    if (!khu) return;
    try {
      khu.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      khu.scrollIntoView();
    }
    var oDau = khu.querySelector('input, select');
    if (oDau) oDau.focus();
  });

  // ---------- Kiểm tra form tại chỗ ----------
  function hienLoi(id, msg) {
    var p = document.getElementById(id);
    if (!p) return;
    p.textContent = msg || '';
    p.hidden = !msg;
  }

  // Đọc số kiểu Việt Nam — cùng cách với src/format.rs (doc_so).
  function docSo(chuoi) {
    var s = String(chuoi == null ? '' : chuoi).trim().replace(/\s+/g, '');
    if (!s) return null;
    var am = false;
    if (s.charAt(0) === '-') { am = true; s = s.slice(1); }
    else if (s.charAt(0) === '+') { s = s.slice(1); }
    var coCham = s.indexOf('.') !== -1;
    var coPhay = s.indexOf(',') !== -1;
    var s2;
    if (coCham && coPhay) {
      var cuoiCham = s.lastIndexOf('.') > s.lastIndexOf(',');
      var thap = cuoiCham ? '.' : ',';
      var ngan = cuoiCham ? ',' : '.';
      s2 = s.split(ngan).join('');
      s2 = s2.replace(thap, '.');
    } else if (coCham) {
      var sau = s.split('.')[1] || '';
      if (!sau) return null;
      if (sau.length <= 2 && /^[0-9]+$/.test(sau)) s2 = s;
      else s2 = s.split('.').join('');
    } else if (coPhay) {
      var sauP = s.split(',')[1] || '';
      if (sauP && sauP.length <= 2 && /^[0-9]+$/.test(sauP)) s2 = s.replace(',', '.');
      else s2 = s.split(',').join('');
    } else {
      s2 = s;
    }
    if (!s2 || !/^[0-9.]+$/.test(s2) || (s2.match(/\./g) || []).length > 1) return null;
    var n = parseFloat(s2);
    if (!isFinite(n)) return null;
    return am ? -n : n;
  }

  // Form tạo tài khoản
  var formTaoTk = document.getElementById('form-tao-tai-khoan');
  if (formTaoTk) {
    formTaoTk.addEventListener('submit', function (e) {
      var hoTen = (document.getElementById('tk-ho-ten').value || '').trim();
      var email = (document.getElementById('tk-email').value || '').trim();
      var matKhau = document.getElementById('tk-mat-khau').value || '';
      hienLoi('loi-tk-ho-ten', '');
      hienLoi('loi-tk-email', '');
      hienLoi('loi-tk-mat-khau', '');
      hienLoi('loi-tk-vai-tro', '');
      var hopLe = true;
      if (!hoTen) {
        hienLoi('loi-tk-ho-ten', 'Chưa nhập họ tên.');
        hopLe = false;
      }
      if (!email) {
        hienLoi('loi-tk-email', 'Chưa nhập email.');
        hopLe = false;
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        hienLoi('loi-tk-email', 'Email không đúng định dạng. Ví dụ: taixe1@congty.vn');
        hopLe = false;
      }
      if (!matKhau || matKhau.length < 6) {
        hienLoi('loi-tk-mat-khau', 'Mật khẩu phải có ít nhất 6 ký tự.');
        hopLe = false;
      }
      if (!hopLe) e.preventDefault();
    });
  }

  // Form sửa họ tên
  var formSuaTen = document.getElementById('form-sua-ho-ten');
  if (formSuaTen) {
    formSuaTen.addEventListener('submit', function (e) {
      var ten = (document.getElementById('sua-ho-ten').value || '').trim();
      if (!ten) {
        hienLoi('loi-sua-ho-ten', 'Họ tên không được để trống.');
        e.preventDefault();
      } else {
        hienLoi('loi-sua-ho-ten', '');
      }
    });
  }

  // Form đặt lại mật khẩu
  var formMk = document.getElementById('form-dat-lai-mat-khau');
  if (formMk) {
    formMk.addEventListener('submit', function (e) {
      var mk = document.getElementById('mk-mat-khau').value || '';
      if (mk.length < 6) {
        hienLoi('loi-mk-mat-khau', 'Mật khẩu phải có ít nhất 6 ký tự.');
        e.preventDefault();
      } else {
        hienLoi('loi-mk-mat-khau', '');
      }
    });
  }

  // Form danh mục
  var formDm = document.getElementById('form-dm');
  if (formDm) {
    formDm.addEventListener('submit', function (e) {
      var cacTruong = formDm.querySelectorAll('#cac-truong-danh-muc .truong[data-truong]');
      var hopLe = true;
      Array.prototype.forEach.call(cacTruong, function (khoi) {
        var ten = khoi.getAttribute('data-ten') || '';
        var nhan = khoi.getAttribute('data-nhan') || '';
        var batBuoc = khoi.getAttribute('data-bat-buoc') === '1';
        var o = document.getElementById('dm-' + ten);
        if (!o) return;
        var giaTri = (o.value || '').trim();
        hienLoi('loi-dm-' + ten, '');
        if (batBuoc && !giaTri) {
          hienLoi('loi-dm-' + ten, 'Chưa nhập "' + nhan + '". Ô này bắt buộc.');
          hopLe = false;
          return;
        }
        if (o.getAttribute('inputmode') === 'decimal' && giaTri !== '') {
          var n = docSo(giaTri);
          if (n === null || n < 0) {
            hienLoi('loi-dm-' + ten, '"' + nhan + '" phải là số lớn hơn hoặc bằng 0.');
            hopLe = false;
          }
        }
      });
      if (!hopLe) e.preventDefault();
    });
  }

  // ---------- Ô vẽ chữ ký người điều hành ----------
  var KHOA_CHU_KY = 'tsgtnt.chu_ky_nguoi_dieu_hanh';
  var oCanvas = document.getElementById('canvas-chu-ky');
  if (oCanvas && oCanvas.getContext) {
    var oAnh = document.getElementById('anh-chu-ky-da-luu');
    var oKhoiAnh = document.getElementById('xem-chu-ky-da-luu');
    var oTrangThai = document.getElementById('chu-ky-trang-thai');
    var oGoiY = document.getElementById('goi-y-chu-ky');
    var oNutXoa = document.getElementById('nut-xoa-chu-ky');
    var oNutLuu = document.getElementById('nut-luu-chu-ky');
    var ctx = oCanvas.getContext('2d');
    var daVe = false;
    var dangVe = false;
    var diemCuoi = null;

    function docChuKy() {
      try { return window.localStorage.getItem(KHOA_CHU_KY) || ''; } catch (e) { return ''; }
    }

    function veChuKyDaCai() {
      var anh = docChuKy();
      if (oAnh && oKhoiAnh) {
        oKhoiAnh.hidden = !anh;
        if (anh) oAnh.src = anh;
        else oAnh.removeAttribute('src');
      }
      if (oTrangThai) {
        oTrangThai.textContent = anh
          ? 'Máy này đã cài chữ ký.'
          : 'Máy này chưa cài chữ ký.';
      }
    }

    function chuanBiCanvas() {
      var tiLe = window.devicePixelRatio || 1;
      var rongHien = oCanvas.clientWidth || oCanvas.width;
      var caoHien = oCanvas.clientHeight || oCanvas.height;
      if (rongHien === 0 || caoHien === 0) return;
      var rongThat = Math.round(rongHien * tiLe);
      var caoThat = Math.round(caoHien * tiLe);
      if (oCanvas.width !== rongThat || oCanvas.height !== caoThat) {
        oCanvas.width = rongThat;
        oCanvas.height = caoThat;
      }
      ctx.setTransform(tiLe, 0, 0, tiLe, 0, 0);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 2.2;
    }

    function toaDo(e) {
      var hop = oCanvas.getBoundingClientRect();
      var tiLeX = oCanvas.clientWidth / hop.width || 1;
      var tiLeY = oCanvas.clientHeight / hop.height || 1;
      return { x: (e.clientX - hop.left) * tiLeX, y: (e.clientY - hop.top) * tiLeY };
    }

    function xoaNet() {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, oCanvas.width, oCanvas.height);
      ctx.restore();
      daVe = false;
    }

    oCanvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      if (oCanvas.setPointerCapture) oCanvas.setPointerCapture(e.pointerId);
      chuanBiCanvas();
      dangVe = true;
      diemCuoi = toaDo(e);
      ctx.beginPath();
      ctx.arc(diemCuoi.x, diemCuoi.y, 1.1, 0, Math.PI * 2);
      ctx.fillStyle = '#111827';
      ctx.fill();
      daVe = true;
      if (oGoiY) oGoiY.hidden = true;
    });
    oCanvas.addEventListener('pointermove', function (e) {
      if (!dangVe || !diemCuoi) return;
      e.preventDefault();
      var d = toaDo(e);
      ctx.beginPath();
      ctx.moveTo(diemCuoi.x, diemCuoi.y);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
      diemCuoi = d;
    });
    ['pointerup', 'pointercancel'].forEach(function (ten) {
      oCanvas.addEventListener(ten, function () { dangVe = false; diemCuoi = null; });
    });
    oCanvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    if (oNutXoa) {
      oNutXoa.addEventListener('click', function () {
        xoaNet();
        if (oGoiY) oGoiY.hidden = false;
      });
    }
    if (oNutLuu) {
      oNutLuu.addEventListener('click', function () {
        if (!daVe) {
          bao('Chưa có nét ký. Ký vào khung trước khi lưu.', 'loi');
          return;
        }
        var anh = null;
        try { anh = oCanvas.toDataURL('image/png'); } catch (e) { anh = null; }
        if (!anh) {
          bao('Chưa có nét ký để lưu.', 'loi');
          return;
        }
        try {
          window.localStorage.setItem(KHOA_CHU_KY, anh);
        } catch (e2) {
          bao('Trình duyệt chặn lưu trữ. Không lưu được chữ ký trên máy này.', 'loi');
          return;
        }
        bao('Đã lưu chữ ký cho máy này.', 'thanh-cong');
        veChuKyDaCai();
      });
    }

    window.addEventListener('resize', function () {
      if (!daVe) { chuanBiCanvas(); return; }
      var cu = null;
      try { cu = oCanvas.toDataURL('image/png'); } catch (e) { cu = null; }
      chuanBiCanvas();
      if (cu) {
        var anh = new Image();
        anh.onload = function () {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, oCanvas.width, oCanvas.height);
          ctx.restore();
          ctx.drawImage(anh, 0, 0, oCanvas.clientWidth, oCanvas.clientHeight);
        };
        anh.src = cu;
      }
    });

    chuanBiCanvas();
    veChuKyDaCai();
  }

  // ---------- Sổ mã máy đang dùng (lưu trên máy này) ----------
  var KHOA_SO_MA_MAY = 'tsgtnt.so_ma_may';
  var bangMaMay = document.getElementById('bang-ma-may');
  if (bangMaMay) {
    var oMaMay = document.getElementById('o-ma-may');
    var oMaMoi = document.getElementById('so-ma-may-moi');
    var oTenMoi = document.getElementById('ten-ma-may-moi');
    var oNutThem = document.getElementById('nut-them-ma-may');
    var tbody = bangMaMay.querySelector('tbody');

    function docSoMaMay() {
      try {
        var v = JSON.parse(window.localStorage.getItem(KHOA_SO_MA_MAY) || '[]');
        return Array.isArray(v) ? v : [];
      } catch (e) {
        return [];
      }
    }

    function ghiSoMaMay(ds) {
      try {
        window.localStorage.setItem(KHOA_SO_MA_MAY, JSON.stringify(ds));
        return true;
      } catch (e) {
        bao('Trình duyệt chặn lưu trữ. Không ghi được sổ mã máy.', 'loi');
        return false;
      }
    }

    function o(nhan, noiDung) {
      var td = document.createElement('td');
      td.setAttribute('data-label', nhan);
      if (noiDung && noiDung.nodeType) td.appendChild(noiDung);
      else td.textContent = noiDung || '';
      return td;
    }

    function veSoMaMay() {
      while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
      var ds = docSoMaMay();
      var hienTai = (oMaMay && oMaMay.value || '').trim().toUpperCase();

      if (ds.length === 0) {
        var trTrong = document.createElement('tr');
        var tdTrong = document.createElement('td');
        tdTrong.className = 'bang__trong';
        tdTrong.colSpan = 3;
        tdTrong.textContent = 'Chưa ghi mã máy nào.';
        trTrong.appendChild(tdTrong);
        tbody.appendChild(trTrong);
        return;
      }

      ds.forEach(function (muc, i) {
        var tr = document.createElement('tr');

        var tdMa = o('Mã');
        var strong = document.createElement('strong');
        strong.textContent = muc.ma || '';
        tdMa.appendChild(strong);
        if (muc.ma === hienTai) {
          tdMa.appendChild(document.createTextNode(' '));
          var nhan = document.createElement('span');
          nhan.className = 'nhan-trang-thai nhan-trang-thai--chot';
          nhan.textContent = 'máy này';
          tdMa.appendChild(nhan);
        }
        tr.appendChild(tdMa);

        tr.appendChild(o('Máy / người dùng', muc.ten || ''));

        var tdNut = o('Thao tác');
        tdNut.className = 'phai';
        var nutXoa = document.createElement('button');
        nutXoa.type = 'button';
        nutXoa.className = 'nut nut--vien nut--icon nut--nho';
        nutXoa.title = 'Xóa';
        nutXoa.setAttribute('aria-label', 'Xóa');
        nutXoa.innerHTML = '<svg class="bieu-tuong" aria-hidden="true"><use href="/assets/icons.svg#ico-xoa"></use></svg>';
        nutXoa.addEventListener('click', function () {
          var dsMoi = docSoMaMay().filter(function (_, j) { return j !== i; });
          if (ghiSoMaMay(dsMoi)) veSoMaMay();
        });
        tdNut.appendChild(nutXoa);
        tr.appendChild(tdNut);
        tbody.appendChild(tr);
      });
    }

    if (oNutThem) {
      oNutThem.addEventListener('click', function () {
        var ma = (oMaMoi && oMaMoi.value || '').trim().toUpperCase();
        var ten = (oTenMoi && oTenMoi.value || '').trim();
        if (!/^[A-Z]$/.test(ma)) {
          bao('Mã máy phải là một chữ cái từ A đến Z.', 'loi');
          return;
        }
        var ds = docSoMaMay();
        if (ds.some(function (m) { return m.ma === ma; })) {
          bao('Mã ' + ma + ' đã có trong sổ. Mỗi máy phải một chữ khác nhau.', 'loi');
          return;
        }
        ds.push({ ma: ma, ten: ten });
        ds.sort(function (a, b) { return String(a.ma).localeCompare(String(b.ma)); });
        if (!ghiSoMaMay(ds)) return;
        if (oMaMoi) oMaMoi.value = '';
        if (oTenMoi) oTenMoi.value = '';
        veSoMaMay();
        bao('Đã ghi mã ' + ma + ' vào sổ.', 'thanh-cong');
      });
    }

    if (oMaMay) {
      oMaMay.addEventListener('input', function () {
        oMaMay.value = oMaMay.value.toUpperCase();
      });
    }

    veSoMaMay();
  }
})();
