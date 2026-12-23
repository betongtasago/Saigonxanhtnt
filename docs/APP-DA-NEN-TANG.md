# ĐÓNG GÓI THÀNH ỨNG DỤNG PC + ĐIỆN THOẠI (iOS / Android)

Webapp đã sẵn sàng để sau này đóng gói thành app mà **không phải sửa logic
trang**. Tài liệu này nói rõ lớp nền tảng `js/nen-tang.js` làm gì, vỏ app phải
cung cấp gì, và các bước đóng gói cho từng nền tảng.

> Hôm nay vẫn chạy web như cũ: `node server.js` → http://localhost:8080.
> Không cần cài gì thêm để dùng web; các bước dưới chỉ dùng khi làm app.

---

## 1. Lớp nền tảng `js/nen-tang.js`

Mọi chỗ từng gọi thẳng API của trình duyệt đã chuyển qua lớp này:

| Việc | Web (như trước) | Trong app |
|---|---|---|
| Lưu trữ (bộ đệm, hàng đợi phiếu, mã máy, chữ ký, lịch sử) | `localStorage` | Cầu nối `luuTru` của vỏ app; không có thì `localStorage` của WebView |
| Mở trang in phiếu | Tab mới (`window.open`) | **Cùng tab** `in-phieu.html?id=...` — giữ phiên đăng nhập; ghi lại trang đang dở |
| In | `window.print()` | Cầu nối `in()` → plugin máy in Capacitor → `window.print` |
| Quay lại từ trang in | Đóng tab (`window.close`) | Về trang đã mở trang in → lùi lịch sử → về Đơn hàng |
| Tải file Excel / ảnh phiếu | Thẻ `<a download>` | Bảng chia sẻ của hệ điều hành (Filesystem + Share) |
| Chia sẻ ảnh phiếu | Sao chép vào bộ nhớ tạm | Bảng chia sẻ của hệ điều hành |
| Rung khi lưu/xóa | Không có | Plugin Haptics (nhẹ / vừa / nặng) |
| Nút Back Android | Nút Back trình duyệt | Đóng hộp thoại → lùi trang → về Đơn hàng → thoát app |
| Service worker (PWA) | Có | **Không** đăng ký (vỏ app đã giữ tài nguyên) |
| Mất mạng | `navigator.onLine` + thăm dò máy chủ | Plugin Network của Capacitor (nếu có) + vẫn thăm dò máy chủ |

Lớp này tự nhận biết môi trường (`nenTang.loai`, `.trongApp`, `.heDieuHanh`,
`.laDiDong`, `.laMayTinh`) và gắn lớp vào `<html>`:

```
nen-tang--trong-app | nen-tang--tren-web
nen-tang--electron | nen-tang--tauri | nen-tang--capacitor
nen-tang--ios | nen-tang--android | nen-tang--windows | nen-tang--macos | nen-tang--linux
nen-tang--di-dong | nen-tang--may-tinh
```

`css/pro.css` dùng các lớp đó cho ô nhập 16px (iOS không tự phóng to), chừa
vùng tai thỏ, chặn kéo quá trang trong app. Trên web không có lớp nào nên giao
diện giữ nguyên.

### `window.TSGTNT_CAU_HINH` — cấu hình theo môi trường

Vỏ app có thể đặt trước khi nạp trang (preload script) để đổi URL/key mà không
sửa `js/config.js`:

```js
window.TSGTNT_CAU_HINH = {
  SUPABASE_URL: 'https://xxx.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_...',   // chỉ key CÔNG KHAI
  TEN_CONG_TY: '...',        // không bắt buộc
  KY_HIEU_PHIEU: 'TSG',      // không bắt buộc
  LOGO_PHIEU: 'assets/...',  // không bắt buộc
  MA_MAY_MAC_DINH: 'A',      // không bắt buộc — máy nào cũng có thể đặt riêng
};
```

Giá trị đặt trong đó được ưu tiên hơn giá trị trong `js/config.js`. Cùng quy tắc
an toàn: **không bao giờ đưa secret key (`sb_secret_...` / service_role)** vào
trình duyệt/WebView.

### Hợp đồng với vỏ app — `window.TSGTNT_NEN_TANG`

Vỏ app (preload script) có thể cung cấp các hàm sau. **Không bắt buộc**: thiếu
hàm nào thì lớp nền tự dùng cách của web hoặc plugin Capacitor chuẩn.

```js
window.TSGTNT_NEN_TANG = {
  loai: 'electron',              // hoặc 'tauri' | 'capacitor'
  heDieuHanh: 'windows',          // 'macos' | 'linux' | 'ios' | 'android'

  // Lưu trữ ĐỒNG BỘ — bắt buộc đồng bộ vì hàng đợi phiếu và bộ đếm số
  // phiếu phải đọc ngay lúc trang khởi động (nếu Promise thì có thể trễ và
  // cấp trùng số phiếu). Cùng dạng với localStorage:
  luuTru: {
    doc(khoa) { /* -> chuoi | null */ },
    ghi(khoa, chuoi) { /* -> void */ },
    xoa(khoa) { /* -> void */ },
    cacKhoa() { /* -> string[] */ },
  },

  in() { /* in trang hiện tại; -> true | Promise<true> */ },
  taiFile(blob, tenFile) { /* -> true | Promise<true> */ },
  chiaSeFile(file, tieuDe) { /* -> true | Promise<true> */ },
  rung(kieu) { /* 'nhe' | 'vua' | 'nang'; không bắt buộc */ },
  thoatApp() { /* không bắt buộc */ },
};
```

- `in()`: Electron gọi `webContents.print(...)` qua IPC; iOS/Android gọi plugin
  máy in. Trả `false` để rơi xuống `window.print()`.
- `taiFile`: Electron mở hộp thoại "Lưu thành…" qua `dialog.showSaveDialog` +
  ghi file; iOS/Android mở bảng chia sẻ (`Share.share`). Trả `false` để rơi
  xuống thẻ `<a download>`.
- `chiaSeFile`: mở bảng chia sẻ của hệ điều hành với ảnh phiếu. Trả `false`
  để dùng cách cũ (sao chép vào bộ nhớ tạm).
- `luuTru`: Electron đọc/ghi một file JSON trong `app.getPath('userData')`
  qua `ipcRenderer.sendSync`; iOS/Android đọc/ghi một bản sao đồng bộ (preload
  script nạp sẵn Preferences vào bộ nhớ) — xem ghi chú dưới.

> **Vì sao `luuTru` phải đồng bộ:** `js/offline.js` đọc bộ đếm số phiếu ngay
> lúc trang khởi động, trước cả khi trang vẽ xong. Nếu đọc bất đồng bộ (như
> `@capacitor/preferences` mặc định) thì lúc mở app bộ đếm có thể đọc ra 0 và
> cấp lại số phiếu đã dùng. Với Capacitor: một preload script dùng
> `Preferences.get(...)` lúc nạp trang, chờ xong rồi mới cho module chạy
> (`window.TSGTNT_NEN_TANG` được tạo bởi một script chạy TRƯỚC các module
> app — chèn `<script src="nen-tang-cau-noi.js"></script>` trước các
> `<script type="module">` trong `www/*.html`, hoặc dùng
> `capacitor.config.json → plugins.CapacitorCookies`... — xem mẫu ở mục 4).

---

## 2. Gom file để đóng gói

```bash
npm run dong-goi       # = node scripts/dong-goi-app.mjs
```

Lệnh này tạo lại thư mục `www/` (đã nằm trong `.gitignore`) chỉ gồm:
10 trang HTML, `css/`, `js/`, `assets/`, `vendor/`, `manifest.webmanifest`,
`sw.js`. Không gồm `sql/`, `docs/`, `scripts/`, `HUONG-DAN.md`, `PRO-VIP.md`,
`server.js`, `capacitor.config.json`.

Mỗi lần sửa webapp, chạy lại `npm run dong-goi` trước khi `npx cap sync`
(hoặc `tauri build`).

---

## 3. Điện thoại — Capacitor (iOS + Android)

Đã có sẵn `capacitor.config.json` (`webDir: "www"`, `appId: vn.tsgtnt.caphang`,
`androidScheme: "https"`). Khi bắt đầu làm app:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npm run dong-goi        # tạo www/ trước — cap add cần webDir có sẵn
npx cap add android
npx cap add ios
npx cap sync
npx cap open android    # Android Studio — bấm Run
npx cap open ios        # Xcode — chọn Team, bấm Run
```

### Plugin nên cài (để đủ tính năng như app)

```bash
npm install @capacitor/app @capacitor/network @capacitor/filesystem \
            @capacitor/share @capacitor/haptics
npx cap sync
```

Lớp nền tự dùng các plugin này khi có (không cần sửa `js/nen-tang.js`):
- `@capacitor/network` → thanh báo mạng đúng khi mất wifi.
- `@capacitor/filesystem` + `@capacitor/share` → tải/chia sẻ file Excel, ảnh phiếu.
- `@capacitor/haptics` → rung nhẹ khi lưu/xóa.
- `@capacitor/app` → nút Back Android: đóng hộp thoại → về trang trước → về
  Đơn hàng → thoát app.

### In trong app iOS/Android

`window.print()` trên WebView iOS **không mở hộp thoại in**. Cần một trong hai:

1. **Cầu nối `in()`** (khuyến nghị): thêm plugin máy in
   ([Capacitor Community Printer](https://github.com/capacitor-community/printer)
   hoặc plugin tương đương) và một preload script đặt
   `window.TSGTNT_NEN_TANG.in = () => Printer.printWebView(...)`.
   `js/nen-tang.js` cũng gọi `Capacitor.Plugins.Printer.printWebView({name})`
   nếu có.
2. Hoặc plugin máy in riêng của bạn qua `capsule` — vẫn dùng cầu nối `in()`.

Trang in mở **cùng tab** trong app (xem mục 1) nên vẫn còn phiên đăng nhập;
in xong bấm mũi tên "Về trang đơn hàng" hoặc phím Back/Esc để về trang trước.

### Lưu trữ bền trên điện thoại

- WebView Capacitor **vẫn giữ `localStorage`** qua lần mở sau, nên app chạy được
  ngay cả khi không có cầu nối `luuTru`. Tuy vậy, hệ điều hành có thể xóa
  `localStorage` khi máy hết chỗ — hàng đợi phiếu và bộ đếm nên đặt vào bộ nhớ
  bền (Preferences).
- Cách chuẩn: preload script nạp `@capacitor/preferences` vào một Map lúc khởi
  động, tạo `window.TSGTNT_NEN_TANG.luuTru` đọc/ghi Map + `Preferences.set`
  (không chờ), và lưu trước các khóa `tsgtnt.*` (bộ đếm, hàng đợi, mã máy,
  chữ ký, lịch sử, bộ đệm). Xem `js/nen-tang.js` để biết các tiền tố khóa.
- **Không dùng `@capacitor/preferences` trực tiếp trong trang mà không có bản
  đồng bộ trong bộ nhớ** — như trên, sẽ có lúc đọc ra 0 lúc khởi động.

### Cấu hình riêng cho app

Tạo một preload script đặt `window.TSGTNT_CAU_HINH` (URL/key công khai) trước
khi các module app chạy — ví dụ trong `www/index.html` và mỗi trang, chèn
`<script src="nen-tang-cau-hinh.js"></script>` trước thẻ `<script
type="module">` (file này không có trong repo; thêm sau, không commit key thật
vào Git nếu không muốn — nó là key công khai nên cũng được).

---

## 4. Máy tính — Tauri (khuyến nghị) hoặc Electron

### Tauri (nhẹ, dùng WebView của hệ điều hành — WebView2 trên Windows, WKWebView trên macOS, WebKitGTK trên Linux)

1. Cài Rust + Tauri CLI (`cargo install tauri-cli` hoặc `npm create tauri-app`).
2. Trỏ `frontendDist` vào `../www` (hoặc copy `www/` vào `dist/` của dự án Tauri).
3. Đăng ký giao thức `app://` (Tauri mặc định dùng `tauri://localhost` /
   `http://tauri.localhost` — ES module chạy được vì là http(s) nội bộ, không
   vướng CORS của `file://`).
4. Cầu nối `window.TSGTNT_NEN_TANG` trong init script (`withGlobalTauri` +
   `invoke`):
   - `luuTru`: đọc/ghi file JSON trong `app_data_dir` (Rust `std::fs`, hoặc
     gọi `invoke` — nhưng phải **đồng bộ**; Tauri `invoke` là Promise nên cần
     dùng một file JSON nhỏ nạp đồng bộ vào bộ nhớ trước, hoặc chấp nhận
     `localStorage` của WebView cho đến khi có bản đồng bộ — xem lưu ý ở mục 1).
   - `in()`: Tauri không có API in sẵn — dùng plugin máy in (ví dụ gọi lệnh hệ
     thống: `lp` trên macOS/Linux, `ShellExecute`/PowerShell `Start-Process -Verb Print`
     trên Windows) hoặc plugin.
   - `taiFile`: `dialog.save` + `fs.writeFile`; `chiaSeFile`: `opener`/`shell.open`
     hoặc bảng chia sẻ của OS.
   - `thoatApp`: `appWindow.close()`.
5. Bật `withGlobalTauri: true` nếu muốn dùng `window.__TAURI__` (lớp nền tự
   nhận `__TAURI__` / `__TAURI_INTERNALS__`).

### Electron (quen thuộc, nhưng lưu ý `file://` và ES module)

- **Lỗi hay gặp:** `loadFile('www/index.html')` dùng địa chỉ `file://`; trình
  duyệt chặn ES module trên `file://` (CORS) → màn hình trắng. Cách sửa:
  - Phục vụ `www/` qua giao thức riêng (`protocol.handle('app', ...)` + đăng
    ký `app` privileged với `standard: true, secure: true`), rồi
    `win.loadURL('app://www/index.html')`; hoặc
  - Chạy `server.js` của project trên `http://127.0.0.1:<cổng>` và
    `win.loadURL(...)`; hoặc
  - Bật `webPreferences: { webSecurity: false }` (không khuyến nghị — giảm an
    toàn).
- **Preload script** (`webPreferences.preload`) đặt `window.TSGTNT_NEN_TANG`
  với `luuTru` bằng `ipcRenderer.sendSync` đọc/ghi file JSON trong
  `app.getPath('userData')`, `in()` bằng `webContents.print()` qua IPC,
  `taiFile` bằng `dialog.showSaveDialog` + `fs.writeFile`, `chiaSeFile` bằng
  `shell.openPath` hoặc `shell.showItemInFolder`.
- Lưu ý: preload chạy trong context cách ly; dùng `contextBridge.exposeInMainWorld`
  cho các hàm; nhưng `luuTru` vẫn gọi được đồng bộ nếu preload làm
  `ipcRenderer.sendSync` hoặc giữ Map đồng bộ.
- Nếu đóng gói cho Windows/macOS/Linux: electron-builder hoặc forge.

---

## 5. Bảo mật — mọi nền tảng

- **Chỉ dùng key công khai** (`sb_publishable_...` / anon `eyJ...`) trong
  `js/config.js` hoặc `window.TSGTNT_CAU_HINH`. Secret key / service_role bỏ
  qua RLS — ai đọc được cũng xóa sạch được dữ liệu. Quyền thật vẫn nằm ở RLS
  trong database.
- `js/nen-tang.js` gọi mỗi yêu cầu thăm dò `/auth/v1/health` bằng
  `fetch` — Supabase CORS cho phép từ `tauri://`, `capacitor://`, `app://`,
  `https://localhost`, `http://localhost` và `file://` (nếu dùng).
- Trang in trong app mở cùng tab, cùng WebView → cùng phiên đăng nhập, không
  cần đăng nhập lại (khác với mở tab mới ở trình duyệt hệ thống).
- Đăng xuất vẫn xóa sạch bộ nhớ đệm của mọi tài khoản (xem `js/auth.js`,
  `js/bo-nho.js`) — máy dùng chung không để dữ liệu người trước lại.

---

## 6. Việc cần kiểm tra trước khi phát hành app

- [ ] `npm run dong-goi` → `www/` đủ file; mở thử bằng `npm run check`.
- [ ] Chạy app ở mạng chậm: thanh báo "chập chờn" hiện sau ~6 giây; lập phiếu vẫn được.
- [ ] Tắt mạng hoàn toàn: mở app vẫn vào được (phiên + hồ sơ đã lưu); lập phiếu;
      phiếu vào "Phiếu chờ gửi"; bật mạng lại → phiếu tự gửi.
- [ ] In một phiếu trong app: mở trang in cùng tab, bấm In → plugin máy in; quay lại
      về đúng trang cũ.
- [ ] Tải Excel (Báo cáo, Chấm công) và ảnh phiếu trong app → bảng chia sẻ/ lưu file.
- [ ] Nút Back Android: đóng hộp thoại đang mở, về trang trước, ở trang chính thì
      thoát app.
- [ ] Không có `window.open` / `localStorage` / `window.print` / `window.close` trong
      `js/` ngoài `js/nen-tang.js` — `npm run check` sẽ nhắc.
- [ ] Đổi `PHIEN_BAN` trong `sw.js` khi sửa CSS/JS/HTML (web PWA).
