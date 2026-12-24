// =====================================================================
// web/don-hang.js — phần tương tác nhỏ phía trình duyệt cho trang
// Đơn hàng của bản Rust:
//   - xác nhận trước khi xóa phiếu / sao chép đơn
//   - tự điền địa điểm công trình, mã mác, đơn vị, tài xế theo xe
//   - ô vẽ chữ ký người điều hành, lưu trên máy này (localStorage)
// Phần nghiệp vụ chính (lưu, cấp số, kiểm quyền) nằm ở máy chủ Rust.
// =====================================================================

(function () {
  'use strict';

  // ---------- 1. Hộp xác nhận cho form có data-xac-nhan ----------
  document.querySelectorAll('form[data-xac-nhan]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      var cau = form.getAttribute('data-xac-nhan') || '';
      if (cau && !window.confirm(cau)) e.preventDefault();
    });
  });

  // ---------- 2. Tự đóng thông báo sau một lúc ----------
  document.querySelectorAll('.khung-thong-bao .thong-bao').forEach(function (hop) {
    setTimeout(function () {
      hop.classList.add('thong-bao--an');
      setTimeout(function () { hop.remove(); }, 300);
    }, 6000);
  });

  // ---------- 3. Dữ liệu danh mục cho các ô gợi ý ----------
  var theJson = document.getElementById('du-lieu-danh-muc');
  var duLieu = { cong_trinh: [], mac: [], xe: [] };
  if (theJson) {
    try { duLieu = JSON.parse(theJson.textContent || '{}'); } catch (e) { /* dữ liệu lỗi: bỏ qua */ }
    if (!duLieu.cong_trinh) duLieu.cong_trinh = [];
    if (!duLieu.mac) duLieu.mac = [];
    if (!duLieu.xe) duLieu.xe = [];
  }

  function chuanHoa(s) {
    return String(s || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
  }

  function soDoSut(chuoi) {
    var s = String(chuoi || '').trim();
    var m = s.match(/^(\d+(?:[.,]\d+)?)/);
    return m ? m[1].replace(',', '.') : '';
  }

  // ---------- 4. Form đơn hàng: công trình, mác, đơn vị ----------
  var oKhachHang = document.getElementById('khach-hang');
  var oCongTrinh = document.getElementById('cong-trinh');
  var oDiaDiem = document.getElementById('dia-diem');
  var oDatalist = document.getElementById('ds-cong-trinh');
  var oMac = document.getElementById('mac-be-tong');
  var oMaMac = document.getElementById('ma-mac');
  var oDoSut = document.getElementById('do-sut');
  var oCapBen = document.getElementById('cap-ben');
  var oPhuGia = document.getElementById('phu-gia');
  var oDonVi = document.getElementById('don-vi');

  function veGoiYCongTrinh() {
    if (!oDatalist) return;
    var khId = oKhachHang ? oKhachHang.value : '';
    oDatalist.replaceChildren();
    (duLieu.cong_trinh || []).forEach(function (ct) {
      if (khId && ct.khach_hang_id && ct.khach_hang_id !== khId) return;
      var ten = ct.ten || '';
      var diaChi = String(ct.dia_diem || '').trim();
      var km = (ct.so_km !== null && ct.so_km !== undefined && ct.so_km !== '')
        ? (Number(ct.so_km).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' km')
        : '';
      var chu = [diaChi, km].filter(Boolean).join(' — ');
      var op = document.createElement('option');
      op.value = ten;
      op.label = chu ? ten + ' — ' + chu : ten;
      oDatalist.appendChild(op);
    });
  }

  function timCongTrinhTheoTen(ten) {
    var chuan = chuanHoa(ten);
    if (!chuan) return null;
    var ds = (duLieu.cong_trinh || []).filter(function (ct) {
      return chuanHoa(ct.ten) === chuan;
    });
    return ds.length ? ds[0] : null;
  }

  function capNhatMaMac() {
    if (!oMaMac) return;
    var mac = null;
    if (oMac && oMac.value) {
      mac = (duLieu.mac || []).find(function (m) { return m.id === oMac.value; }) || null;
    }
    var ma = mac ? String(mac.ma_mac || '').trim() : '';
    var ds = soDoSut(oDoSut ? oDoSut.value : '');
    var cb = String(oCapBen ? oCapBen.value : '').trim().toUpperCase();
    var pg = String(oPhuGia ? oPhuGia.value : '').trim().toUpperCase();
    if (!ma && !ds && !cb && !pg) { oMaMac.value = ''; return; }
    oMaMac.value = ma + (ds ? 'S' + ds : '') + cb + pg;
  }

  if (oKhachHang) {
    oKhachHang.addEventListener('change', veGoiYCongTrinh);
  }
  if (oCongTrinh) {
    oCongTrinh.addEventListener('change', function () {
      var ct = timCongTrinhTheoTen(oCongTrinh.value);
      if (ct && oDiaDiem) oDiaDiem.value = ct.dia_diem || '';
    });
  }
  if (oMac) {
    oMac.addEventListener('change', function () {
      var mac = (duLieu.mac || []).find(function (m) { return m.id === oMac.value; }) || null;
      if (oDoSut) oDoSut.value = '';
      if (oDonVi) oDonVi.value = mac && mac.don_vi ? mac.don_vi : 'm3';
      capNhatMaMac();
    });
  }
  [oDoSut, oCapBen, oPhuGia].forEach(function (o) {
    if (o) o.addEventListener('input', capNhatMaMac);
  });
  veGoiYCongTrinh();
  capNhatMaMac();

  // ---------- 5. Form cấp hàng: chọn xe thì tự chọn tài xế mặc định ----------
  var oSoXe = document.getElementById('ch-so-xe');
  var oTaiXe = document.getElementById('ch-tai-xe');
  if (oSoXe && oTaiXe) {
    oSoXe.addEventListener('change', function () {
      var xe = (duLieu.xe || []).find(function (x) { return x.id === oSoXe.value; });
      if (xe && xe.tai_xe_id) oTaiXe.value = xe.tai_xe_id;
    });
  }

  // ---------- 6. Ô vẽ chữ ký người điều hành (lưu trên máy này) ----------
  var KHOA_CHU_KY = 'tsgtnt.chu_ky_nguoi_dieu_hanh';
  var oAnh = document.getElementById('chu-ky-anh');
  var oChua = document.getElementById('chu-ky-chua');
  var oDuLieuKy = document.getElementById('chu-ky-du-lieu');
  var oNutKyLai = document.getElementById('nut-ky-lai');
  var oKhuVe = document.getElementById('khu-ve-chu-ky');
  var oCanvas = document.getElementById('canvas-chu-ky');
  var oNutXoaNet = document.getElementById('nut-xoa-net');
  var oNutLuuKy = document.getElementById('nut-luu-chu-ky');

  function docChuKy() {
    try { return window.localStorage.getItem(KHOA_CHU_KY) || ''; } catch (e) { return ''; }
  }

  function hienChuKy(anh) {
    if (oDuLieuKy) oDuLieuKy.value = anh || '';
    if (oAnh) {
      if (anh) { oAnh.src = anh; oAnh.hidden = false; } else { oAnh.removeAttribute('src'); oAnh.hidden = true; }
    }
    if (oChua) oChua.hidden = !!anh;
  }

  hienChuKy(docChuKy());

  var daVe = false;
  var dangVe = false;
  var diemCuoi = null;
  var ctx = oCanvas ? oCanvas.getContext('2d') : null;

  function chuanBiCanvas() {
    if (!oCanvas || !ctx) return;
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
    if (!oCanvas || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, oCanvas.width, oCanvas.height);
    ctx.restore();
    daVe = false;
  }

  if (oCanvas && ctx) {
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
  }

  if (oNutKyLai && oKhuVe) {
    oNutKyLai.addEventListener('click', function () {
      oKhuVe.hidden = false;
      chuanBiCanvas();
    });
  }
  if (oNutXoaNet) oNutXoaNet.addEventListener('click', xoaNet);
  if (oNutLuuKy && oCanvas) {
    oNutLuuKy.addEventListener('click', function () {
      if (!daVe) { window.alert('Chưa có nét ký để lưu.'); return; }
      var anh = null;
      try { anh = oCanvas.toDataURL('image/png'); } catch (e) { anh = null; }
      if (!anh) { window.alert('Không chụp được chữ ký. Thử lại.'); return; }
      try {
        window.localStorage.setItem(KHOA_CHU_KY, anh);
      } catch (e) {
        window.alert('Trình duyệt chặn lưu trữ. Không lưu được chữ ký trên máy này.');
        return;
      }
      hienChuKy(anh);
      if (oKhuVe) oKhuVe.hidden = true;
    });
  }
  window.addEventListener('resize', function () {
    if (!oCanvas || !ctx) return;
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
})();
