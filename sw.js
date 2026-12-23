// =====================================================================
// sw.js — SERVICE WORKER của webapp TSGTNT (bản Pro VIP)
//
// VÌ SAO CÓ: giữ bản lưu của trang + CSS + JS + ảnh + thư viện Supabase
// trên máy, để:
//   - Mở app tức thì (không phải tải lại giao diện từ mạng mỗi lần).
//   - Mất mạng vẫn mở được giao diện, xem phiếu/báo cáo đã lưu tạm.
//
// KHÔNG CACHE DỮ LIỆU SUPABASE: dữ liệu theo tài khoản (RLS) và có thể
// thay đổi mỗi giây. Bộ nhớ đệm dữ liệu nằm ở js/bo-nho.js (khóa theo
// tài khoản). Ở đây chỉ cache tài nguyên tĩnh.
//
// ĐỔI PHIÊN BẢN: khi deploy bản mới có sửa CSS/JS/HTML, đổi PHIEN_BAN
// dưới đây (ví dụ 0.3.1). Trình duyệt tải SW mới, xóa cache cũ.
// =====================================================================

const PHIEN_BAN = 'tsgtnt-pro-0.3.2';
const CACHE_TINH = PHIEN_BAN + '-tinh';
const CACHE_NGOAI = PHIEN_BAN + '-cdn';

// Danh sách tài nguyên cần có để app mở được ngay cả khi mất mạng.
// Ảnh nặng (icon.png, nen-dang-nhap.png) không đưa vào đây — chúng được
// lưu khi dùng lần đầu (cache động), để lần cài đặt đầu tiên nhẹ nhàng.
const TAI_NGUYEN = [
  './',
  './index.html',
  './don-hang.html',
  './bao-cao.html',
  './cap-hang.html',
  './cong-trinh.html',
  './cong-ty.html',
  './du-lieu-chuyen.html',
  './in-phieu.html',
  './in-can-xe.html',
  './quan-tri.html',

  './css/style.css',
  './css/pro.css',
  './css/don-hang.css',
  './css/cap-hang.css',
  './css/bao-cao.css',
  './css/du-lieu-chuyen.css',
  './css/in-phieu.css',
  './css/in-can-xe.css',

  './js/am-thanh.js',
  './js/auth.js',
  './js/bao-cao-xuat.js',
  './js/bo-nho.js',
  './js/cham-cong-bang.js',
  './js/cham-cong.js',
  './js/chuyen-xuat.js',
  './js/chu-ky.js',
  './js/chup-phieu.js',
  './js/config.js',
  './js/db.js',
  './js/doc-so.js',
  './js/don-da-xoa.js',
  './js/in-tu-dong.js',
  './js/ma-mac.js',
  './js/mang.js',
  './js/nen-tang.js',
  './js/nut-len-dau.js',
  './js/offline.js',
  './js/pwa.js',
  './js/supabase-client.js',
  './js/thanh-tren.js',
  './js/trang-bao-cao.js',
  './js/trang-cap-hang.js',
  './js/trang-cong-trinh.js',
  './js/trang-cong-ty.js',
  './js/trang-dang-nhap.js',
  './js/trang-don-hang.js',
  './js/trang-du-lieu-chuyen.js',
  './js/trang-in-can-xe.js',
  './js/trang-in-phieu.js',
  './js/trang-quan-tri.js',
  './js/ui.js',
  './js/xlsx.js',

  './vendor/html2canvas-pro.min.js',

  './assets/icons.svg',
  './assets/favicon.png',
  './assets/apple-touch-icon.png',
  './assets/logo-tsg-tnt.webp',
  './assets/logo.svg',
  './manifest.webmanifest',
];

// ---------------------------------------------------------------------
// Cài đặt: tải trước tài nguyên. Một file lỗi không làm hỏng cả lần cài.
// ---------------------------------------------------------------------
self.addEventListener('install', (suKien) => {
  suKien.waitUntil(
    (async () => {
      const boNho = await caches.open(CACHE_TINH);
      await Promise.allSettled(
        TAI_NGUYEN.map((duongDan) =>
          boNho.add(new Request(duongDan, { cache: 'reload' })).catch(() => {})
        )
      );
      await self.skipWaiting();
    })()
  );
});

// ---------------------------------------------------------------------
// Kích hoạt: xóa bộ nhớ của phiên bản cũ, giành quyền điều khiển tabs.
// ---------------------------------------------------------------------
self.addEventListener('activate', (suKien) => {
  suKien.waitUntil(
    (async () => {
      const ten = await caches.keys();
      await Promise.all(
        ten
          .filter((t) => t !== CACHE_TINH && t !== CACHE_NGOAI)
          .map((t) => caches.delete(t))
      );
      await self.clients.claim();
    })()
  );
});

// ---------------------------------------------------------------------
// Chiến lược
// ---------------------------------------------------------------------

function coTheLuu(dap) {
  return Boolean(dap) && (dap.ok || dap.type === 'opaque') && dap.status !== 206;
}

function luuNen(boNho, yeuCau, dap) {
  if (!coTheLuu(dap)) return;
  boNho.put(yeuCau, dap.clone()).catch(() => {});
}

/** Trang HTML: ra mạng trước (luôn có bản mới), chậm/rớt thì lấy bản lưu. */
async function mangTruoc(yeuCau, thoiGianChoMs) {
  const boNho = await caches.open(CACHE_TINH);
  let dieuKhien = null;
  let hen = null;

  try {
    if (typeof AbortController !== 'undefined') {
      dieuKhien = new AbortController();
      hen = setTimeout(() => dieuKhien.abort(), thoiGianChoMs);
    }

    // Với trang điều hướng: gọi theo URL thay vì Request để mọi trình
    // duyệt (Safari cũ) không vướng lỗi "request mode navigate".
    const dap =
      yeuCau.mode === 'navigate'
        ? await fetch(yeuCau.url, { signal: dieuKhien ? dieuKhien.signal : undefined })
        : await fetch(yeuCau, dieuKhien ? { signal: dieuKhien.signal } : undefined);
    if (coTheLuu(dap)) {
      boNho.put(yeuCau, dap.clone()).catch(() => {});
      return dap;
    }
    throw new Error('Máy chủ trả lời lỗi');
  } catch {
    // Rớt mạng / quá chậm: dùng bản đã lưu (bỏ qua query string).
    const luu =
      (await boNho.match(yeuCau, { ignoreSearch: true })) ||
      (yeuCau.mode === 'navigate'
        ? await boNho.match('./index.html', { ignoreSearch: true })
        : null);

    if (luu) return luu;

    // Chưa có bản lưu (lần mở đầu tiên, mạng chậm quá thời gian chờ):
    // thử lại không giới hạn thời gian trước khi báo "chưa có bản lưu".
    try {
      const dap = await fetch(yeuCau.mode === 'navigate' ? yeuCau.url : yeuCau);
      if (coTheLuu(dap)) boNho.put(yeuCau, dap.clone()).catch(() => {});
      return dap;
    } catch {
      return new Response(
        '<!DOCTYPE html><html lang="vi"><meta charset="utf-8">' +
          '<meta name="viewport" content="width=device-width, initial-scale=1">' +
          '<body style="font-family:sans-serif;padding:32px;max-width:560px;margin:auto">' +
          '<h1>Chưa có bản lưu trên máy</h1>' +
          '<p>Trang này chưa được mở lần nào khi có mạng. Kết nối mạng rồi tải lại.</p>' +
          '</body></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    }
  } finally {
    if (hen) clearTimeout(hen);
  }
}

/** Tĩnh (CSS/JS/ảnh/CDN): lấy bản lưu trước, nền tự làm mới. */
async function cacheTruoc(yeuCau, tenBoNho) {
  const boNho = await caches.open(tenBoNho);
  const giuQuery = yeuCau.destination === 'document';
  const luu = await boNho.match(yeuCau, { ignoreSearch: !giuQuery });

  if (luu) {
    // Làm mới bản lưu ở phía sau, không bắt người dùng chờ.
    fetch(yeuCau)
      .then((dap) => luuNen(boNho, yeuCau, dap))
      .catch(() => {});
    return luu;
  }

  try {
    const dap = await fetch(yeuCau);
    luuNen(boNho, yeuCau, dap);
    return dap;
  } catch {
    return new Response('Không có kết nối mạng.', { status: 503, statusText: 'Offline' });
  }
}

// ---------------------------------------------------------------------
// Bắt yêu cầu
// ---------------------------------------------------------------------
self.addEventListener('fetch', (suKien) => {
  const yeuCau = suKien.request;
  if (yeuCau.method !== 'GET') return;

  let diaChi;
  try {
    diaChi = new URL(yeuCau.url);
  } catch {
    return;
  }

  // API Supabase (dữ liệu theo tài khoản): luôn ra mạng, KHÔNG cache ở
  // đây. Cache dữ liệu do js/bo-nho.js lo, có khóa theo tài khoản.
  if (diaChi.hostname.endsWith('.supabase.co')) return;

  // Thư viện từ CDN: cache trước — dùng được cả khi mất mạng.
  if (diaChi.hostname === 'cdn.jsdelivr.net') {
    suKien.respondWith(cacheTruoc(yeuCau, CACHE_NGOAI));
    return;
  }

  if (diaChi.origin !== self.location.origin) return;

  // Trang HTML: ưu tiên mạng (luôn có bản mới), chậm/rớt thì lấy bản lưu.
  const laTrang =
    yeuCau.mode === 'navigate' || diaChi.pathname.endsWith('.html') || diaChi.pathname === '/';
  if (laTrang) {
    suKien.respondWith(mangTruoc(yeuCau, 3500));
    return;
  }

  // CSS / JS / ảnh / icon: lấy bản lưu trước, nền tự làm mới.
  suKien.respondWith(cacheTruoc(yeuCau, CACHE_TINH));
});
