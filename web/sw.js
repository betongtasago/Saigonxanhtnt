// =====================================================================
// web/sw.js — SERVICE WORKER của webapp TSGTNT (bản Rust)
//
// Giữ bản lưu trang + CSS + JS + ảnh trên máy để:
//   - Mở app tức thì, không phải tải lại giao diện từ mạng mỗi lần.
//   - Mất mạng vẫn mở được trang đã xem, kể cả phiếu đã in.
//
// KHÔNG CACHE /api/*: dữ liệu luôn hỏi máy chủ. Trang HTML đi mạng trước
// (luôn có bản mới), chậm hoặc rớt mạng thì lấy bản đã lưu.
// =====================================================================

var PHIEN_BAN = 'tsgtnt-rust-0.3.2-pro-2';
var CACHE_TINH = PHIEN_BAN + '-tinh';

// Tài nguyên tĩnh cần có để app mở được ngay cả khi mất mạng.
var TAI_NGUYEN = [
  '/css/style.css',
  '/css/pro.css',
  '/css/don-hang.css',
  '/css/cap-hang.css',
  '/css/bao-cao.css',
  '/css/du-lieu-chuyen.css',
  '/css/in-phieu.css',
  '/css/in-can-xe.css',

  '/app/tsgtnt.css',
  '/app/pwa.js',
  '/app/offline.js',
  '/app/danh-muc.js',
  '/app/don-hang.js',
  '/app/bao-cao.js',
  '/app/du-lieu-chuyen.js',
  '/app/quan-tri.js',
  '/app/in-phieu.js',

  '/vendor/html2canvas-pro.min.js',

  '/assets/icons.svg',
  '/assets/favicon.png',
  '/assets/apple-touch-icon.png',
  '/assets/logo-tsg-tnt.webp',
  '/assets/logo.svg',
  '/assets/icon.png',
  '/assets/nen-dang-nhap.png',
  '/manifest.webmanifest'
];

// ---------------------------------------------------------------------
// Cài đặt: tải trước tài nguyên. Một tệp lỗi không làm hỏng cả lần cài.
// ---------------------------------------------------------------------
self.addEventListener('install', function (suKien) {
  suKien.waitUntil(
    (async function () {
      var boNho = await caches.open(CACHE_TINH);
      await Promise.allSettled(
        TAI_NGUYEN.map(function (duongDan) {
          return boNho
            .add(new Request(duongDan, { cache: 'reload' }))
            .catch(function () {});
        })
      );
      await self.skipWaiting();
    })()
  );
});

// ---------------------------------------------------------------------
// Kích hoạt: xóa bộ nhớ của phiên bản cũ, giành quyền điều khiển tabs.
// ---------------------------------------------------------------------
self.addEventListener('activate', function (suKien) {
  suKien.waitUntil(
    (async function () {
      var ten = await caches.keys();
      await Promise.all(
        ten
          .filter(function (t) {
            return t !== CACHE_TINH;
          })
          .map(function (t) {
            return caches.delete(t);
          })
      );
      await self.clients.claim();
    })()
  );
});

// ---------------------------------------------------------------------
// Chiến lược
// ---------------------------------------------------------------------

function coTheLuu(dap) {
  return (
    Boolean(dap) &&
    dap.ok &&
    dap.type === 'basic' &&
    !dap.redirected &&
    dap.status !== 206
  );
}

function luuNen(boNho, yeuCau, dap) {
  if (!coTheLuu(dap)) return;
  boNho.put(yeuCau, dap.clone()).catch(function () {});
}

function trangLoiNgoaiTuyen(noiDung) {
  return new Response(
    '<!DOCTYPE html><html lang="vi"><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<body style="font-family:sans-serif;padding:32px;max-width:560px;margin:auto">' +
      '<h1>Chưa có bản lưu trên máy</h1>' +
      '<p>' +
      noiDung +
      '</p></body></html>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

/**
 * Tìm bản lưu cho một trang điều hướng.
 *  - /in-phieu và /in-can-xe: khớp đúng phiếu (cùng id / phieu), để in lại
 *    đúng tờ phiếu đã xem, không bao giờ trả nhầm phiếu khác.
 *  - Các trang khác: bỏ qua query string (mở lại trang cũ khi mất mạng).
 */
async function timBanLuu(boNho, yeuCau, url) {
  var duong = url.pathname;

  if (duong === '/in-phieu' || duong === '/in-can-xe') {
    var dung = await boNho.match(yeuCau);
    if (dung) return dung;

    var khoa = null;
    if (duong === '/in-phieu') {
      var id = url.searchParams.get('id');
      var so = url.searchParams.get('so');
      if (id) khoa = { param: 'id', giaTri: id };
      else if (so) khoa = { param: 'so', giaTri: so };
    } else {
      var phieu = url.searchParams.get('phieu');
      if (phieu) khoa = { param: 'phieu', giaTri: phieu };
    }
    if (!khoa) return null;

    var dsKhoa = await boNho.keys();
    for (var i = 0; i < dsKhoa.length; i++) {
      var u;
      try {
        u = new URL(dsKhoa[i].url);
      } catch (e) {
        continue;
      }
      if (u.pathname !== duong) continue;
      if (u.searchParams.get(khoa.param) === khoa.giaTri) {
        var ban = await boNho.match(dsKhoa[i]);
        if (ban) return ban;
      }
    }
    return null;
  }

  var luu = await boNho.match(yeuCau, { ignoreSearch: true });
  if (luu) return luu;
  if (duong === '/') {
    return boNho.match('/', { ignoreSearch: true });
  }
  return null;
}

/** Trang HTML: ra mạng trước (luôn có bản mới), chậm/rớt thì lấy bản lưu. */
async function mangTruoc(yeuCau, thoiGianChoMs) {
  var boNho = await caches.open(CACHE_TINH);
  var dieuKhien = null;
  var hen = null;
  var url;
  try {
    url = new URL(yeuCau.url);
  } catch (e) {
    url = new URL(yeuCau.url, self.location.origin);
  }

  try {
    if (typeof AbortController !== 'undefined') {
      dieuKhien = new AbortController();
      hen = setTimeout(function () {
        dieuKhien.abort();
      }, thoiGianChoMs);
    }

    var dap = await fetch(
      yeuCau.mode === 'navigate' ? yeuCau.url : yeuCau,
      dieuKhien ? { signal: dieuKhien.signal } : undefined
    );
    if (coTheLuu(dap)) {
      boNho.put(yeuCau, dap.clone()).catch(function () {});
      return dap;
    }
    // Chuyển hướng (chưa đăng nhập) hoặc phản hồi lạ: trả nguyên cho trình duyệt.
    if (dap && dap.ok) return dap;
    throw new Error('Máy chủ trả lời lỗi');
  } catch (e) {
    var banLuu = await timBanLuu(boNho, yeuCau, url);
    if (banLuu) return banLuu;

    // Chưa có bản lưu: thử lại không giới hạn thời gian trước khi báo lỗi.
    try {
      var dap2 = await fetch(yeuCau.mode === 'navigate' ? yeuCau.url : yeuCau);
      if (coTheLuu(dap2)) boNho.put(yeuCau, dap2.clone()).catch(function () {});
      return dap2;
    } catch (e2) {
      var thongDiep =
        url.pathname === '/in-phieu' || url.pathname === '/in-can-xe'
          ? 'Phiếu này chưa được mở lần nào khi có mạng. Kết nối mạng rồi tải lại để xem hoặc in phiếu.'
          : 'Trang này chưa được mở lần nào khi có mạng. Kết nối mạng rồi tải lại.';
      return trangLoiNgoaiTuyen(thongDiep);
    }
  } finally {
    if (hen) clearTimeout(hen);
  }
}

/** Tĩnh (CSS / JS / ảnh): lấy bản lưu trước, nền tự làm mới. */
async function cacheTruoc(yeuCau) {
  var boNho = await caches.open(CACHE_TINH);
  var luu = await boNho.match(yeuCau, { ignoreSearch: true });

  if (luu) {
    fetch(yeuCau)
      .then(function (dap) {
        luuNen(boNho, yeuCau, dap);
      })
      .catch(function () {});
    return luu;
  }

  try {
    var dap = await fetch(yeuCau);
    luuNen(boNho, yeuCau, dap);
    return dap;
  } catch (e) {
    return new Response('Không có kết nối mạng.', {
      status: 503,
      statusText: 'Offline'
    });
  }
}

// ---------------------------------------------------------------------
// Bắt yêu cầu
// ---------------------------------------------------------------------
self.addEventListener('fetch', function (suKien) {
  var yeuCau = suKien.request;
  if (yeuCau.method !== 'GET') return;

  var diaChi;
  try {
    diaChi = new URL(yeuCau.url);
  } catch (e) {
    return;
  }

  if (diaChi.origin !== self.location.origin) return;

  // API (thăm dò mạng, đồng bộ phiếu): luôn ra mạng, không cache.
  if (diaChi.pathname.indexOf('/api/') === 0) return;
  if (diaChi.pathname === '/sw.js') return;

  var laTrang =
    yeuCau.mode === 'navigate' ||
    diaChi.pathname === '/' ||
    diaChi.pathname.indexOf('/don-hang') === 0 ||
    diaChi.pathname.indexOf('/bao-cao') === 0 ||
    diaChi.pathname.indexOf('/du-lieu-chuyen') === 0 ||
    diaChi.pathname.indexOf('/cong-ty') === 0 ||
    diaChi.pathname.indexOf('/cong-trinh') === 0 ||
    diaChi.pathname.indexOf('/quan-tri') === 0 ||
    diaChi.pathname.indexOf('/in-phieu') === 0 ||
    diaChi.pathname.indexOf('/in-can-xe') === 0;

  if (laTrang) {
    suKien.respondWith(mangTruoc(yeuCau, 3500));
    return;
  }

  suKien.respondWith(cacheTruoc(yeuCau));
});
