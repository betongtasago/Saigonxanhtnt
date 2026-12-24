/* =====================================================================
   bot/public/app.js — điều khiển trang bot Zalo
   Không dùng thư viện ngoài. Toàn bộ dữ liệu từ máy chủ được gán bằng
   textContent / new Option để tránh chèn HTML lạ.
   ===================================================================== */
(function () {
  'use strict';

  var $ = function (id) {
    return document.getElementById(id);
  };

  var MO_TA_TRANG_THAI = {
    chua_dang_nhap: ['Chưa đăng nhập Zalo', 'Bấm “Đăng nhập bằng mã QR” rồi quét mã bằng ứng dụng Zalo trên điện thoại.', 'xam'],
    dang_tao_qr: ['Đang tạo mã QR…', 'Chờ vài giây để Zalo trả mã đăng nhập.', 'vang'],
    cho_quet_qr: ['Chờ quét mã QR', 'Mở Zalo trên điện thoại và quét mã bên dưới.', 'vang'],
    da_quet: ['Đã quét mã', 'Bấm “Xác nhận đăng nhập” trên điện thoại để hoàn tất.', 'vang'],
    het_han_qr: ['Mã QR hết hạn', 'Bấm “Tạo mã QR mới” để lấy mã khác.', 'do'],
    tu_choi: ['Đăng nhập bị từ chối', 'Có thể thử lại bằng mã QR mới.', 'do'],
    dang_ket_noi: ['Đang kết nối Zalo…', 'Bot đang mở kết nối tới Zalo. Chờ vài giây.', 'vang'],
    da_ket_noi: ['Đã kết nối — bot đang nghe tin nhắn', '', 'xanh'],
    loi: ['Có lỗi đăng nhập', 'Thử đăng nhập lại bằng mã QR.', 'do'],
  };

  var matKhau = '';
  var daThuMatKhau = false;
  var dangTaiTrangThai = false;
  var dangTaiNhom = false;
  var nhomDaTai = false;
  var jobId = null;
  var henJob = null;

  try {
    matKhau = sessionStorage.getItem('bot_mat_khau') || '';
  } catch (e) {
    matKhau = '';
  }
  daThuMatKhau = !!matKhau;

  function datThongBao(id, noiDung, loai) {
    var el = $(id);
    if (!el) return;
    if (!noiDung) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.textContent = noiDung;
    el.className = 'thong-bao ' + (loai || 'loi');
  }

  async function goiApi(duong, tuyChon) {
    var tc = Object.assign({}, tuyChon || {});
    var headers = Object.assign({}, tc.headers || {});
    if (matKhau) headers['x-bot-password'] = matKhau;
    if (tc.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    tc.headers = headers;
    tc.cache = 'no-store';

    var res = await fetch(duong, tc);
    var d = null;
    try {
      d = await res.json();
    } catch (e) {
      d = null;
    }
    if (res.status === 401) {
      var loiQuyen = new Error('Cần mật khẩu trang bot.');
      loiQuyen.canMatKhau = true;
      throw loiQuyen;
    }
    if (!res.ok || (d && d.ok === false)) {
      throw new Error((d && (d.error || d.loi)) || 'Máy chủ trả lỗi ' + res.status + '.');
    }
    return d || {};
  }

  function hienMatKhau(thongBao) {
    $('the-mat-khau').hidden = false;
    $('noi-dung-chinh').hidden = true;
    datThongBao('loi-mat-khau', thongBao || '');
    setTimeout(function () {
      var o = $('o-mat-khau');
      if (o && !$('the-mat-khau').hidden) o.focus();
    }, 80);
  }

  async function taiTrangThai() {
    if (dangTaiTrangThai) return;
    dangTaiTrangThai = true;
    try {
      var st = await goiApi('/bot/api/status');
      $('the-mat-khau').hidden = true;
      $('noi-dung-chinh').hidden = false;
      datThongBao('loi-he-thong', '');
      veTrangThai(st);
    } catch (e) {
      if (e.canMatKhau) {
        matKhau = '';
        try {
          sessionStorage.removeItem('bot_mat_khau');
        } catch (err) {
          /* trình duyệt chặn storage */
        }
        hienMatKhau(daThuMatKhau ? 'Mật khẩu không đúng. Nhập lại.' : 'Nhập mật khẩu để mở trang điều khiển bot.');
        daThuMatKhau = true;
      } else {
        datThongBao('loi-he-thong', 'Không gọi được máy chủ: ' + (e.message || e));
        if ($('noi-dung-chinh').hidden) $('noi-dung-chinh').hidden = false;
      }
    } finally {
      dangTaiTrangThai = false;
    }
  }

  function veTrangThai(st) {
    var mo = MO_TA_TRANG_THAI[st.trangThai] || ['Đang kiểm tra…', '', 'xam'];
    $('trang-thai-text').textContent = mo[0];
    $('cham-trang-thai').className = 'cham ' + mo[2];

    var moTa = mo[1] || '';
    if (st.daKetNoi) {
      moTa =
        'Bot sẽ nhận lệnh /baocao và tự tra cứu khi thấy biển số xe trong các nhóm mà tài khoản này đã tham gia.';
    }

    var hopTaiKhoan = $('thong-tin-tai-khoan');
    if (st.taiKhoan && st.taiKhoan.ten) {
      hopTaiKhoan.hidden = false;
      hopTaiKhoan.textContent =
        'Tài khoản bot: ' + st.taiKhoan.ten + (st.daKetNoi ? ' · đang hoạt động' : ' · chưa kết nối');
    } else {
      hopTaiKhoan.hidden = true;
      hopTaiKhoan.textContent = '';
    }
    $('trang-thai-mo-ta').textContent = moTa;

    if (st.qrAnh) {
      $('vung-qr').hidden = false;
      if ($('anh-qr').getAttribute('src') !== st.qrAnh) $('anh-qr').src = st.qrAnh;
    } else {
      $('vung-qr').hidden = true;
      $('anh-qr').removeAttribute('src');
    }

    var chuaDangNhap = !st.daDangNhap;
    $('nut-dang-nhap').hidden = !(chuaDangNhap && ['chua_dang_nhap', 'loi'].indexOf(st.trangThai) >= 0);
    $('nut-tao-ma-moi').hidden = !(chuaDangNhap && ['het_han_qr', 'tu_choi'].indexOf(st.trangThai) >= 0);
    $('nut-ket-noi-lai').hidden = !(st.daDangNhap && !st.daKetNoi);
    $('nut-dang-xuat').hidden = !st.daDangNhap;

    datThongBao('loi-ket-noi', st.loi || '');

    if (!st.coGemini) {
      datThongBao(
        'canh-bao-gemini',
        'Chưa có khoá Gemini API (GEMINI_API_KEY) nên bot chưa đọc được ảnh. Hãy nhập khoá Gemini theo hướng dẫn của ứng dụng rồi tải lại trang.',
        'canh-bao',
      );
    } else {
      datThongBao('canh-bao-gemini', '');
    }

    if (!st.daDangNhap) {
      if (nhomDaTai) {
        $('chon-nhom').replaceChildren(new Option('Chưa đăng nhập Zalo', ''));
        nhomDaTai = false;
        datThongBao('loi-nhom', '');
      }
    } else if (st.daKetNoi && !nhomDaTai && !dangTaiNhom) {
      taiNhom();
    }
  }

  async function taiNhom() {
    if (dangTaiNhom) return;
    dangTaiNhom = true;
    nhomDaTai = true;
    datThongBao('loi-nhom', '');
    var sel = $('chon-nhom');
    var giuLai = sel.value;
    sel.disabled = true;
    if (sel.options.length === 0 || !sel.value) {
      sel.replaceChildren(new Option('Đang tải nhóm…', ''));
    }
    try {
      var d = await goiApi('/bot/api/groups');
      var ds = Array.isArray(d.groups) ? d.groups : [];
      sel.replaceChildren();
      if (ds.length === 0) {
        sel.appendChild(new Option('Chưa có nhóm nào', ''));
        datThongBao(
          'loi-nhom',
          'Tài khoản bot chưa tham gia nhóm nào, hoặc Zalo không trả về danh sách nhóm.',
          'canh-bao',
        );
      } else {
        ds.forEach(function (g) {
          var ten = String(g.ten || g.id || 'Nhóm');
          sel.appendChild(new Option(ten, String(g.id || '')));
        });
        if (giuLai && ds.some(function (g) { return String(g.id) === giuLai; })) {
          sel.value = giuLai;
        }
      }
    } catch (e) {
      sel.replaceChildren(new Option('Không tải được nhóm', ''));
      datThongBao('loi-nhom', 'Không tải được danh sách nhóm: ' + (e.message || e));
    } finally {
      sel.disabled = false;
      dangTaiNhom = false;
    }
  }

  function capNhatTienDo(job) {
    var moTa = 'Đang xử lý…';
    var phanTram = 0;
    if (job.trangThai === 'xong') {
      moTa = 'Đã xong.';
      phanTram = 100;
    } else if (job.trangThai === 'loi') {
      moTa = 'Có lỗi.';
    } else if (job.buoc === 'tim_tin') {
      moTa = 'Đang đọc lịch sử tin nhắn của nhóm…';
      phanTram = 4;
    } else if (job.buoc === 'phan_tich') {
      moTa = 'Đang đọc ảnh ' + (job.xong || 0) + '/' + (job.tong || 0) + '…';
      phanTram = job.tong > 0 ? Math.min(95, Math.round((job.xong / job.tong) * 95)) : 5;
    } else if (job.buoc === 'tong_hop') {
      moTa = 'Đang tổng hợp báo cáo…';
      phanTram = 96;
    } else if (job.buoc === 'gui') {
      moTa = 'Đang gửi báo cáo vào nhóm Zalo…';
      phanTram = 98;
    }
    $('tien-do-text').textContent = moTa;
    $('thanh-day').style.width = phanTram + '%';
  }

  async function doiJob(id) {
    if (henJob) {
      clearTimeout(henJob);
      henJob = null;
    }
    try {
      var d = await goiApi('/bot/api/job/' + encodeURIComponent(id));
      var job = d.job || {};
      capNhatTienDo(job);
      if (job.trangThai === 'dang_chay') {
        henJob = setTimeout(function () { doiJob(id); }, 1800);
        return;
      }
      jobId = null;
      $('nut-lap').disabled = false;
      if (job.trangThai === 'loi') {
        $('tien-do').hidden = true;
        datThongBao('loi-bao-cao', job.loi || 'Không lập được báo cáo.', 'loi');
        return;
      }
      $('tien-do').hidden = true;
      $('van-ban-bao-cao').textContent = job.vanBan || '';
      $('ket-qua').hidden = false;
      $('da-gui').textContent = job.daGui
        ? '✅ Đã gửi báo cáo vào nhóm Zalo.'
        : 'Chưa gửi vào nhóm Zalo (chỉ xem trên trang).';
      $('ket-qua').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      jobId = null;
      $('nut-lap').disabled = false;
      $('tien-do').hidden = true;
      datThongBao('loi-bao-cao', 'Không theo dõi được báo cáo: ' + (e.message || e), 'loi');
    }
  }

  // --- Mật khẩu trang bot ---
  $('form-mat-khau').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var v = $('o-mat-khau').value.trim();
    if (!v) return;
    matKhau = v;
    try {
      sessionStorage.setItem('bot_mat_khau', v);
    } catch (e) {
      /* trình duyệt chặn storage */
    }
    daThuMatKhau = true;
    $('o-mat-khau').value = '';
    datThongBao('loi-mat-khau', '');
    await taiTrangThai();
  });

  // --- Đăng nhập / kết nối / đăng xuất ---
  async function batDauQR() {
    $('nut-dang-nhap').disabled = true;
    $('nut-tao-ma-moi').disabled = true;
    datThongBao('loi-ket-noi', '');
    try {
      var st = await goiApi('/bot/api/login/start', { method: 'POST' });
      veTrangThai(st);
    } catch (e) {
      datThongBao('loi-ket-noi', 'Không tạo được mã QR: ' + (e.message || e));
    } finally {
      $('nut-dang-nhap').disabled = false;
      $('nut-tao-ma-moi').disabled = false;
    }
  }

  $('nut-dang-nhap').addEventListener('click', batDauQR);
  $('nut-tao-ma-moi').addEventListener('click', batDauQR);

  $('nut-ket-noi-lai').addEventListener('click', async function () {
    $('nut-ket-noi-lai').disabled = true;
    datThongBao('loi-ket-noi', '');
    try {
      var st = await goiApi('/bot/api/connect', { method: 'POST' });
      veTrangThai(st);
    } catch (e) {
      datThongBao('loi-ket-noi', 'Không kết nối lại được: ' + (e.message || e));
    } finally {
      $('nut-ket-noi-lai').disabled = false;
    }
  });

  $('nut-dang-xuat').addEventListener('click', async function () {
    if (!window.confirm('Đăng xuất tài khoản Zalo khỏi bot? Bot sẽ ngừng nhận lệnh cho đến khi đăng nhập lại.')) {
      return;
    }
    $('nut-dang-xuat').disabled = true;
    try {
      var st = await goiApi('/bot/api/logout', { method: 'POST' });
      nhomDaTai = false;
      $('chon-nhom').replaceChildren(new Option('Chưa đăng nhập Zalo', ''));
      $('ket-qua').hidden = true;
      $('tien-do').hidden = true;
      datThongBao('loi-nhom', '');
      datThongBao('loi-bao-cao', '');
      veTrangThai(st);
    } catch (e) {
      datThongBao('loi-ket-noi', 'Không đăng xuất được: ' + (e.message || e));
    } finally {
      $('nut-dang-xuat').disabled = false;
    }
  });

  // --- Tải nhóm + lập báo cáo ---
  $('nut-tai-nhom').addEventListener('click', async function () {
    nhomDaTai = false;
    await taiNhom();
  });

  $('form-bao-cao').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    if (jobId) return;
    datThongBao('loi-bao-cao', '');
    var groupId = $('chon-nhom').value;
    var date = $('chon-ngay').value;
    var boLoc = $('o-tu-khoa').value.trim();
    var send = $('o-gui-nhom').checked;

    if (!groupId) {
      datThongBao('loi-bao-cao', 'Chưa chọn nhóm Zalo. Bấm “Tải lại nhóm” nếu danh sách trống.', 'loi');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      datThongBao('loi-bao-cao', 'Chọn ngày hợp lệ.', 'loi');
      return;
    }

    $('nut-lap').disabled = true;
    $('ket-qua').hidden = true;
    $('tien-do').hidden = false;
    capNhatTienDo({ trangThai: 'dang_chay', buoc: 'tim_tin', xong: 0, tong: 0 });

    try {
      var d = await goiApi('/bot/api/report', {
        method: 'POST',
        body: JSON.stringify({ groupId: groupId, date: date, boLoc: boLoc, send: send }),
      });
      if (!d.jobId) throw new Error('Máy chủ không trả về mã báo cáo.');
      jobId = d.jobId;
      doiJob(jobId);
    } catch (e) {
      $('nut-lap').disabled = false;
      $('tien-do').hidden = true;
      datThongBao('loi-bao-cao', e.message || String(e), 'loi');
    }
  });

  $('nut-chep').addEventListener('click', async function () {
    var noiDung = $('van-ban-bao-cao').textContent || '';
    var nut = $('nut-chep');
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(noiDung);
      } else {
        var o = document.createElement('textarea');
        o.value = noiDung;
        o.style.position = 'fixed';
        o.style.opacity = '0';
        document.body.appendChild(o);
        o.focus();
        o.select();
        document.execCommand('copy');
        o.remove();
      }
      nut.textContent = 'Đã chép';
      setTimeout(function () {
        nut.textContent = 'Chép văn bản';
      }, 1500);
    } catch (e) {
      nut.textContent = 'Không chép được';
      setTimeout(function () {
        nut.textContent = 'Chép văn bản';
      }, 1500);
    }
  });

  // --- Vào nhóm bằng link ---
  $('form-vao-nhom').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var link = $('o-link-nhom').value.trim();
    var out = $('ket-qua-vao-nhom');
    if (!link) return;
    out.hidden = false;
    out.className = 'thong-bao';
    out.textContent = 'Đang vào nhóm…';
    try {
      await goiApi('/bot/api/join', { method: 'POST', body: JSON.stringify({ link: link }) });
      out.className = 'thong-bao thanh-cong';
      out.textContent = '✅ Bot đã vào nhóm. Nếu nhóm bật duyệt thành viên, quản trị nhóm cần duyệt.';
      $('o-link-nhom').value = '';
      nhomDaTai = false;
      await taiNhom();
    } catch (e) {
      out.className = 'thong-bao loi';
      out.textContent = '⚠️ ' + (e.message || e);
    }
  });

  // --- Khởi động ---
  var homNayVn = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  $('chon-ngay').value = homNayVn;

  taiTrangThai();
  setInterval(function () {
    if (document.visibilityState === 'visible' && $('the-mat-khau').hidden) taiTrangThai();
  }, 2500);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && $('the-mat-khau').hidden) taiTrangThai();
  });
})();
