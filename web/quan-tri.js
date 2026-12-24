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
        nutXoa.innerHTML = '<svg class="bieu-tuong" aria-hidden="true"><use href="/assets/icons.svg?v=0.3.2#ico-xoa"></use></svg>';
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

  // ---------- Chấm công theo ngày ----------
  var bangCc = document.getElementById('bang-cham-cong');
  if (bangCc) {
    var TRANG_THAI_CC = ['cong', 'nghi', 'k_phep', 'tre', 'som', 'khong'];
    var VONG_BAM = ['cong', 'nghi', 'k_phep', 'tre', 'som', 'khong', null];
    var KY_HIEU_CC = { cong: '1', nghi: 'P', k_phep: 'KP', tre: 'T', som: 'VS', khong: 'K' };
    var NHAN_CC = {
      cong: 'Công',
      nghi: 'Nghỉ phép',
      k_phep: 'Nghỉ không phép',
      tre: 'Đi trễ',
      som: 'Về sớm',
      khong: 'Không chấm'
    };
    var LOP_CC = {
      cong: 'cc-ngay--cong',
      nghi: 'cc-ngay--nghi',
      k_phep: 'cc-ngay--k-phep',
      tre: 'cc-ngay--tre',
      som: 'cc-ngay--som',
      khong: 'cc-ngay--khong'
    };
    var CAC_LOP_CC = ['cc-ngay--cong', 'cc-ngay--nghi', 'cc-ngay--k-phep',
      'cc-ngay--tre', 'cc-ngay--som', 'cc-ngay--khong'];

    var thangDangXem = bangCc.getAttribute('data-thang') || '';
    var soNgay = Number(bangCc.getAttribute('data-so-ngay')) || 0;
    var oTomTat = document.getElementById('cham-cong-tom-tat');
    var duLieu = new Map();
    var thuTu = [];
    var bienDoi = false;
    var dangLuu = false;

    function kyHieuCc(t) { return t ? (KY_HIEU_CC[t] || '') : ''; }
    function nhanCc(t) { return t ? (NHAN_CC[t] || 'chưa tích') : 'chưa tích'; }
    function tinhTc(days) {
      var n = 0;
      for (var i = 0; i < days.length; i++) {
        if (days[i] === 'cong' || days[i] === 'tre' || days[i] === 'som') n += 1;
      }
      return n;
    }
    function giongGoc(row) {
      for (var i = 0; i < soNgay; i++) {
        var a = row.goc[i] || null;
        var b = row.days[i] || null;
        if (a !== b) return false;
      }
      return (row.ghiChu || '') === (row.gocGhi || '');
    }
    function tenThang() {
      var phan = thangDangXem.split('-');
      return phan.length === 2
        ? ('Tháng ' + Number(phan[1]) + '/' + phan[0])
        : thangDangXem;
    }

    // Đọc dữ liệu ban đầu từ bảng do máy chủ vẽ sẵn.
    Array.prototype.forEach.call(bangCc.querySelectorAll('tr.cc-dong-tai-xe'), function (tr) {
      var id = tr.getAttribute('data-tai-xe') || '';
      if (!id) return;
      var days = [];
      for (var i = 0; i < soNgay; i++) days.push(null);
      Array.prototype.forEach.call(tr.querySelectorAll('td.cc-td--ngay'), function (td) {
        var ngay = Number(td.getAttribute('data-ngay'));
        if (ngay >= 1 && ngay <= soNgay) {
          var tt = td.getAttribute('data-trang-thai') || '';
          days[ngay - 1] = tt || null;
        }
      });
      var oGhi = tr.querySelector('input.cc-ghi-chu');
      var oTen = tr.querySelector('td.cc-td--ten');
      duLieu.set(id, {
        hoTen: oTen ? oTen.textContent : '',
        days: days,
        goc: days.slice(),
        ghiChu: oGhi ? oGhi.value : '',
        gocGhi: oGhi ? oGhi.value : '',
        tr: tr
      });
      thuTu.push(id);
    });

    function moTaTat() {
      var daCham = 0;
      thuTu.forEach(function (id) {
        var row = duLieu.get(id);
        if (row && row.days.some(function (t) { return !!t; })) daCham += 1;
      });
      var soTx = thuTu.length;
      var chua = Math.max(0, soTx - daCham);
      var chuoi = tenThang() + ' · ' + soNgay + ' ngày · đã tích ' + daCham + '/' + soTx + ' tài xế';
      if (chua > 0) chuoi += ' — còn ' + chua + ' người chưa tích';
      if (bienDoi) chuoi += ' · CHƯA LƯU (bấm "Lưu tháng")';
      return chuoi;
    }

    function capNhatSoLieu() {
      var tongTc = 0;
      var theoNgay = [];
      for (var d = 0; d < soNgay; d++) theoNgay.push(0);
      thuTu.forEach(function (id) {
        var row = duLieu.get(id);
        if (!row) return;
        var tc = tinhTc(row.days);
        tongTc += tc;
        for (var i = 0; i < soNgay; i++) {
          var t = row.days[i];
          if (t === 'cong' || t === 'tre' || t === 'som') theoNgay[i] += 1;
        }
        var oTc = row.tr.querySelector('td.cc-td--so');
        if (oTc && oTc.textContent !== String(tc)) oTc.textContent = String(tc);
        row.tr.classList.toggle('cc-dong--da-sua', !giongGoc(row));
      });
      var oTongTc = bangCc.querySelector('tr.cc-dong-tong td.cc-td--so--tong');
      if (oTongTc) oTongTc.textContent = String(tongTc);
      for (var n = 0; n < soNgay; n++) {
        var o = bangCc.querySelector('tr.cc-dong-tong td.cc-td--so--ngay[data-ngay="' + (n + 1) + '"]');
        if (o) o.textContent = String(theoNgay[n]);
      }
      if (oTomTat) oTomTat.textContent = moTaTat();
    }

    function cssChay(s) { return String(s).replace(/["\\]/g, '\\$&'); }

    function timO(txId, ngay) {
      return bangCc.querySelector(
        'td.cc-td--ngay[data-tai-xe="' + cssChay(txId) + '"][data-ngay="' + ngay + '"]'
      );
    }

    function capNhatO(txId, ngay, tt) {
      var row = duLieu.get(txId);
      var td = timO(txId, ngay);
      if (!td) return;
      var nhan = nhanCc(tt);
      td.textContent = kyHieuCc(tt);
      td.setAttribute('data-trang-thai', tt || '');
      for (var i = 0; i < CAC_LOP_CC.length; i++) td.classList.remove(CAC_LOP_CC[i]);
      if (tt && LOP_CC[tt]) td.classList.add(LOP_CC[tt]);
      td.title = 'Ngày ' + ngay + ': ' + nhan;
      td.setAttribute('aria-label', (row ? row.hoTen : '') + ', ngày ' + ngay + ': ' + nhan);
    }

    function datTrangThai(txId, ngay, tt) {
      var row = duLieu.get(txId);
      if (!row) return;
      row.days[ngay - 1] = tt || null;
      bienDoi = true;
      capNhatO(txId, ngay, tt);
      capNhatSoLieu();
    }

    // ---------- Menu chọn thẳng trạng thái ----------
    var menuDangMo = null;
    var tatMenuNgoai = null;
    var tatMenuEsc = null;

    function dongMenu() {
      if (menuDangMo) {
        menuDangMo.remove();
        menuDangMo = null;
      }
      if (tatMenuNgoai) {
        document.removeEventListener('mousedown', tatMenuNgoai, true);
        tatMenuNgoai = null;
      }
      if (tatMenuEsc) {
        document.removeEventListener('keydown', tatMenuEsc);
        tatMenuEsc = null;
      }
    }

    function moMenu(td, txId, ngay) {
      dongMenu();
      var row = duLieu.get(txId);
      var dang = row ? row.days[ngay - 1] : null;
      var menu = document.createElement('div');
      menu.className = 'cc-menu';
      menu.setAttribute('role', 'menu');

      var tieuDe = document.createElement('div');
      tieuDe.className = 'cc-menu__tieu-de';
      tieuDe.textContent = 'Ngày ' + ngay + ' · ' + (row ? row.hoTen : '');
      menu.appendChild(tieuDe);

      function taoNut(t, ky, nhan, laXoa) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cc-menu__nut' + (laXoa ? ' cc-menu__nut--xoa' : '') + (t === dang ? ' dang-o' : '');
        b.setAttribute('role', 'menuitemradio');
        b.setAttribute('aria-checked', t === dang ? 'true' : 'false');
        var sKy = document.createElement('span');
        sKy.className = 'cc-menu__ky';
        sKy.textContent = ky;
        var sNhan = document.createElement('span');
        sNhan.textContent = nhan;
        b.appendChild(sKy);
        b.appendChild(sNhan);
        b.addEventListener('click', function () {
          datTrangThai(txId, ngay, t);
          dongMenu();
        });
        return b;
      }

      TRANG_THAI_CC.forEach(function (t) {
        menu.appendChild(taoNut(t, KY_HIEU_CC[t] || '·', nhanCc(t), false));
      });
      menu.appendChild(taoNut(null, '—', 'Chưa tích', true));
      document.body.appendChild(menu);

      var h = td.getBoundingClientRect();
      var chieuCao = menu.offsetHeight || 240;
      var tren = h.bottom + 4;
      if (tren + chieuCao > window.innerHeight - 8) tren = Math.max(8, h.top - chieuCao - 4);
      var ben = h.left;
      var chieuRong = menu.offsetWidth || 190;
      if (ben + chieuRong > window.innerWidth - 8) ben = Math.max(8, window.innerWidth - chieuRong - 8);
      menu.style.top = tren + 'px';
      menu.style.left = ben + 'px';
      menuDangMo = menu;

      var ngoai = function (e) {
        if (menuDangMo && !menuDangMo.contains(e.target)) dongMenu();
      };
      tatMenuNgoai = ngoai;
      setTimeout(function () {
        if (tatMenuNgoai === ngoai) document.addEventListener('mousedown', ngoai, true);
      }, 0);
      tatMenuEsc = function (e) {
        if (e.key === 'Escape') dongMenu();
      };
      document.addEventListener('keydown', tatMenuEsc);
    }

    // ---------- Sự kiện trên bảng ----------
    var keo = null;
    var keoDaVao = null;
    var boQuaMouseDen = 0;

    function oTuThe(the) {
      if (!the || !the.closest) return null;
      var td = the.closest('td.cc-td--ngay');
      if (!td || !bangCc.contains(td)) return null;
      var ngay = Number(td.getAttribute('data-ngay'));
      var txId = td.getAttribute('data-tai-xe');
      if (!isFinite(ngay) || !txId) return null;
      return { td: td, ngay: ngay, txId: txId };
    }

    bangCc.addEventListener('contextmenu', function (e) {
      var tt = oTuThe(e.target);
      if (!tt) return;
      e.preventDefault();
      moMenu(tt.td, tt.txId, tt.ngay);
    });

    bangCc.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      var tt = oTuThe(e.target);
      if (!tt) return;
      if (Date.now() < boQuaMouseDen) {
        e.preventDefault();
        return;
      }
      dongMenu();
      var row = duLieu.get(tt.txId);
      var dang = row ? (row.days[tt.ngay - 1] || null) : null;
      var i = VONG_BAM.indexOf(dang);
      var keTiep = VONG_BAM[(i + 1) % VONG_BAM.length];
      keo = { txId: tt.txId, trangThai: keTiep, daKeo: false };
      keoDaVao = {};
      datTrangThai(tt.txId, tt.ngay, keTiep);
      keoDaVao[tt.txId + ':' + tt.ngay] = true;
      e.preventDefault();
    });

    bangCc.addEventListener('mouseover', function (e) {
      if (!keo) return;
      var tt = oTuThe(e.target);
      if (!tt || tt.txId !== keo.txId) return;
      var khoa = tt.txId + ':' + tt.ngay;
      if (keoDaVao[khoa]) return;
      keoDaVao[khoa] = true;
      keo.daKeo = true;
      datTrangThai(tt.txId, tt.ngay, keo.trangThai);
    });

    function ketThucKeo() { keo = null; keoDaVao = null; }
    document.addEventListener('mouseup', ketThucKeo);
    window.addEventListener('blur', ketThucKeo);

    bangCc.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var tt = oTuThe(e.target);
      if (!tt) return;
      e.preventDefault();
      var row = duLieu.get(tt.txId);
      var dang = row ? (row.days[tt.ngay - 1] || null) : null;
      var i = VONG_BAM.indexOf(dang);
      datTrangThai(tt.txId, tt.ngay, VONG_BAM[(i + 1) % VONG_BAM.length]);
    });

    var giuLong = null;
    bangCc.addEventListener('touchstart', function (e) {
      var tt = oTuThe(e.target);
      if (!tt) return;
      if (giuLong) clearTimeout(giuLong);
      giuLong = setTimeout(function () {
        giuLong = null;
        moMenu(tt.td, tt.txId, tt.ngay);
        boQuaMouseDen = Date.now() + 900;
      }, 450);
    }, { passive: true });
    function boGiuLong() {
      if (giuLong) { clearTimeout(giuLong); giuLong = null; }
    }
    bangCc.addEventListener('touchend', boGiuLong);
    bangCc.addEventListener('touchmove', boGiuLong);
    bangCc.addEventListener('touchcancel', boGiuLong);

    bangCc.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.classList || !t.classList.contains('cc-ghi-chu')) return;
      var id = t.getAttribute('data-tai-xe');
      var row = duLieu.get(id);
      if (!row) return;
      row.ghiChu = t.value;
      bienDoi = true;
      capNhatSoLieu();
    });

    // ---------- Lưu tháng ----------
    var nutLuu = document.getElementById('nut-luu-bang');
    if (nutLuu) {
      nutLuu.addEventListener('click', function () {
        if (dangLuu) return;
        var seLuu = [];
        thuTu.forEach(function (id) {
          var row = duLieu.get(id);
          if (!row) return;
          var coTich = row.days.some(function (t) { return !!t; });
          var coGhi = String(row.ghiChu || '').trim().length > 0;
          // Người đã có dữ liệu lưu trước đó vẫn gửi lại: nếu người chấm
          // xóa hết ô của họ thì lần lưu này ghi đúng trạng thái rỗng.
          var daCoLuu = row.goc.some(function (t) { return !!t; }) ||
            String(row.gocGhi || '').trim().length > 0;
          if (coTich || coGhi || daCoLuu) {
            seLuu.push({
              tai_xe_id: id,
              days: row.days.slice(),
              ghi_chu: String(row.ghiChu || '').trim()
            });
          }
        });
        if (seLuu.length === 0) {
          bao('Chưa tích ô nào để lưu.', 'loi');
          return;
        }
        dangLuu = true;
        var chuCu = nutLuu.textContent;
        nutLuu.disabled = true;
        nutLuu.textContent = 'Đang lưu...';
        fetch('/quan-tri/cham-cong/luu', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ thang: thangDangXem, dong: seLuu })
        }).then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        }).then(function (kq) {
          if (!kq || !kq.ok) {
            bao((kq && kq.loi) || 'Không lưu được bảng công.', 'loi');
            return;
          }
          var thatBai = [];
          var ketQua = Array.isArray(kq.ket_qua) ? kq.ket_qua : [];
          var daXet = {};
          ketQua.forEach(function (k) {
            daXet[k.tai_xe_id] = true;
            var row = duLieu.get(k.tai_xe_id);
            if (k.ok) {
              if (row) {
                row.goc = row.days.slice();
                row.gocGhi = row.ghiChu || '';
              }
            } else {
              var ten = row ? (row.hoTen || '') : '';
              thatBai.push(ten + ': ' + (k.loi || 'Lỗi không rõ'));
            }
          });
          seLuu.forEach(function (d) {
            if (!daXet[d.tai_xe_id]) {
              var row = duLieu.get(d.tai_xe_id);
              var ten = row ? (row.hoTen || '') : '';
              thatBai.push(ten + ': Không rõ kết quả lưu.');
            }
          });
          if (thatBai.length > 0) {
            bienDoi = true;
            bao('Lưu được ' + (kq.da_luu || 0) + ' người, ' + thatBai.length +
              ' người lỗi: ' + thatBai.slice(0, 3).join(' | '), 'loi');
            capNhatSoLieu();
            return;
          }
          bienDoi = false;
          capNhatSoLieu();
          bao('Đã lưu ' + (kq.da_luu || 0) + ' tài xế — ' + tenThang() + '.', 'thanh-cong');
        }).catch(function () {
          bao('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.', 'loi');
        }).then(function () {
          dangLuu = false;
          nutLuu.disabled = false;
          nutLuu.textContent = chuCu;
        });
      });
    }

    // ---------- Xuất Excel ----------
    var nutXuat = document.getElementById('nut-xuat-excel-cham-cong');
    if (nutXuat) {
      nutXuat.addEventListener('click', function (e) {
        if (bienDoi) {
          e.preventDefault();
          bao('Còn ô chưa lưu. Bấm "Lưu tháng" trước khi xuất.', 'loi');
        }
      });
    }

    // ---------- Chọn tháng + tự theo lịch ----------
    function thangHienTai() {
      var d = new Date();
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    }
    function xacNhanBoDoi() {
      if (!bienDoi) return true;
      return window.confirm(
        'Bỏ thay đổi chưa lưu?\nBảng công còn ô đã tích nhưng chưa bấm "Lưu tháng". Bỏ đi sẽ mất phần chưa lưu đó.'
      );
    }

    var oThang = document.getElementById('cham-cong-thang');
    var formThang = document.getElementById('form-cham-cong-thang');
    if (oThang && formThang) {
      oThang.addEventListener('change', function () {
        var v = String(oThang.value || '').trim();
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) {
          oThang.value = thangDangXem;
          return;
        }
        if (v === thangDangXem) return;
        if (!xacNhanBoDoi()) {
          oThang.value = thangDangXem;
          return;
        }
        formThang.submit();
      });
    }
    function chanChuyenThang(e) {
      if (!xacNhanBoDoi()) e.preventDefault();
    }
    var nutTruoc = document.getElementById('nut-thang-truoc');
    var nutSau = document.getElementById('nut-thang-sau');
    if (nutTruoc) nutTruoc.addEventListener('click', chanChuyenThang);
    if (nutSau) nutSau.addEventListener('click', chanChuyenThang);

    var thangLich = thangHienTai();
    function kiemTraLich() {
      var homNay = thangHienTai();
      if (homNay === thangLich) return;
      thangLich = homNay;
      if (!xacNhanBoDoi()) return;
      window.location.href = '/quan-tri?tab=cham-cong&thang=' + encodeURIComponent(homNay);
    }
    setInterval(kiemTraLich, 60 * 1000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) kiemTraLich();
    });
    window.addEventListener('focus', kiemTraLich);
  }
})();
