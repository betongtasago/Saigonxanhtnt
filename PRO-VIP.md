# TSGTNT Pro VIP — bản 0.3.2

Bản nâng cấp về **tốc độ**, **khả năng kết nối** và **tối ưu giữa điện thoại / máy tính**.
Không cần chạy thêm file SQL nào — database giữ nguyên.

---

## 1. Tốc độ

| Việc | Trước | Bây giờ |
|---|---|---|
| Đọc 5 danh mục mỗi lần mở trang | Luôn gọi 5 yêu cầu mạng | Lưu trên máy 60 giây — mở trang trả ngay, không gọi mạng (`js/bo-nho.js`) |
| Hai chỗ cùng hỏi một dữ liệu | Hai yêu cầu mạng | Gộp thành một yêu cầu đang chạy |
| Mạng chậm / treo | Chờ vô hạn | Tự cắt sau 20 giây với câu báo rõ (`js/db.js → chay`) |
| Lỗi đường truyền | Báo lỗi ngay | Tự thử lại 1–2 lần (không thử lại khi lỗi quyền / dữ liệu) |
| Tải lại giao diện mỗi lần mở trang | Tải từ mạng | Service worker giữ CSS/JS/ảnh/thư viện trên máy (`sw.js`) |
| CDN thư viện Supabase | Tải mỗi lần | Cache trên máy, nền tự làm mới |
| Trên Vercel | Không có header cache | `vercel.json`: cache CSS/JS/ảnh, HTML luôn kiểm tra bản mới |

**Lưu ý:** bộ nhớ đệm danh mục có **khóa theo tài khoản** (máy dùng chung không lộ dữ liệu
người trước). Đăng xuất là xóa sạch. Thêm / sửa / xóa danh mục trên máy này thì cache tĩnh
bị xóa ngay; thay đổi từ máy khác sẽ thấy trong vòng tối đa 60 giây.

## 2. Kết nối

- **Thanh báo mạng toàn ứng dụng** (`js/mang.js`) — hiện trên mọi trang, kể cả đăng nhập:
  - đỏ: mất kết nối máy chủ (vẫn lập phiếu được);
  - vàng: trình duyệt báo online nhưng máy chủ không trả lời (wifi quán cà phê…);
  - xanh: "Đã có kết nối trở lại" trong 3 giây.
  App tự thăm dò máy chủ bằng một yêu cầu rất nhỏ (`/auth/v1/health`), không cache.
- **Tự đồng bộ hàng đợi phiếu trên mọi trang** (`js/offline.js → batDauDongBoTuDong`):
  - không còn phải mở trang Cấp hàng mới gửi được phiếu tồn;
  - thử lại theo cấp số nhân 15s → 30s → 60s → … tối đa 5 phút, dừng khi tab ẩn;
  - **khóa liên tab** (`navigator.locks`) để hai tab không cùng gửi trùng / nhảy số phiếu;
  - báo cho tab khác qua `BroadcastChannel` để bảng "Phiếu chờ gửi" cập nhật theo.
- **Nút "Phiếu chờ gửi" trên thanh trên** — có chấm đếm số phiếu đang chờ ở mọi trang; bấm
  để gửi ngay. Nút tự ẩn khi không còn phiếu chờ.
- **Báo cáo / Dữ liệu chuyến**: có mạng trở lại là tự tải lại; kênh realtime kết nối lại
  (SUBSCRIBED) thì tự đọc lại số liệu để không lỡ thay đổi.
- **In lại phiếu cũ khi mất mạng**: phiếu đã mở/in một lần được lưu trên máy, mở lại vẫn in được.
  Báo cáo, danh sách đơn, danh sách chuyến, chấm công: đọc mạng trước, mất mạng thì dùng bản
  lưu gần nhất trên máy thay vì màn hình lỗi.
- **Mở app khi mất mạng**: hồ sơ người đang đăng nhập được lưu trên máy (khóa theo tài khoản)
  nên mở lại app lúc mất mạng vẫn vào được bằng phiên đăng nhập cũ; có mạng thì luôn đọc hồ sơ
  mới từ máy chủ.

## 3. Tối ưu điện thoại / máy tính

- **Điện thoại cảm ứng** (`css/pro.css`, `@media (pointer: coarse)`):
  - nút ≥ 42px, nút icon 42×42, mục menu 38px — bấm một tay, đeo găng vẫn được;
  - ô nhập 16px — iOS không tự phóng to trang khi chạm;
  - ô tích 20px, cột tích rộng hơn;
  - phản hồi khi chạm thay cho hover (hover dễ dính trên cảm ứng).
- **Máy tính** (≥ 1024px): thanh trên và nội dung thoáng hơn, nút cao 36px, `scrollbar-gutter`
  giữ chỗ thanh cuộn để bố cục không nhảy.
- **Khi cài như app** (PWA standalone): chừa vùng tai thỏ trên và thanh cử chỉ dưới.
- **Xoay ngang điện thoại**: thanh trên gọn lại.
- **Tôn trọng giảm chuyển động** và ẩn thanh báo mạng khi in.

## 4. Cài như ứng dụng (PWA)

- Có `manifest.webmanifest` + `sw.js` + nút **Cài đặt ứng dụng** trên thanh trên (hiện khi
  trình duyệt cho cài — Chrome, Edge, Android). Trên iPhone: Safari → Chia sẻ → Thêm vào MH chính.
- Mở app từ màn hình chính: chạy toàn màn hình, có icon và màu thương hiệu.
- **Cài xong vẫn cần mạng lần đầu** để đăng nhập và lấy dữ liệu (dữ liệu Supabase không cache
  trong service worker — cache dữ liệu do `js/bo-nho.js` lo, có khóa theo tài khoản).

## 4b. Sẵn sàng đóng gói thành app PC + iOS / Android

Xem **`docs/APP-DA-NEN-TANG.md`**. Tóm tắt:

- `js/nen-tang.js` (mới) bọc mọi chỗ phụ thuộc trình duyệt: lưu trữ (`localStorage` →
  cầu nối `luuTru` của vỏ app), mở trang in (web: tab mới; app: **cùng tab**, giữ phiên),
  in (`window.print` → cầu nối/plugin máy in), tải/chia sẻ file (thẻ download → bảng chia
  sẻ hệ điều hành), rung, nút Back Android, mất mạng (thêm plugin Network của Capacitor).
- `js/config.js` đọc thêm `window.TSGTNT_CAU_HINH` do vỏ app đặt trước (URL/key công khai
  theo môi trường, không phải sửa file); vẫn chỉ dùng publishable/anon key.
- Vỏ app có thể đặt `window.TSGTNT_NEN_TANG` (hợp đồng ghi trong `js/nen-tang.js` và
  `docs/APP-DA-NEN-TANG.md`) cho lưu trữ đồng bộ, in, tải file, chia sẻ.
- `scripts/dong-goi-app.mjs` + `npm run dong-goi` gom đúng file cần vào `www/` (đã
  `.gitignore`); `capacitor.config.json` đã trỏ `webDir: "www"` (appId `vn.tsgtnt.caphang`)
  nên `npx cap add android ios` / `npx cap sync` dùng được ngay.
- `css/pro.css` thêm lớp `nen-tang--*` gắn vào `<html>` để tối ưu riêng trong app; web
  không có lớp nên giữ nguyên.
- `js/kiem-tra.js` nhắc nếu ai lỡ gọi thẳng `localStorage` / `window.open` / `window.print`
  / `window.close` / `window.opener` / `navigator.onLine` trong `js/` (ngoài `nen-tang.js`
  và `mang.js`).

---

## Cách triển khai

1. Commit và push lên GitHub, Vercel tự deploy như trước. `vercel.json` mới thêm header cache
   tĩnh (HTML `must-revalidate`, CSS/JS/ảnh cache dài, `sw.js` không cache để cập nhật ngay).
2. **Khi sửa CSS/JS/HTML ở lần sau:** đổi `PHIEN_BAN` trong `sw.js` (ví dụ thành
   `'tsgtnt-pro-0.3.1'`) để người dùng nhận bản mới; không đổi thì service worker vẫn phục vụ
   bản cũ trong cache.
3. Chạy kiểm tra cú pháp trên máy có Node: `npm run check` (tức `node js/kiem-tra.js`).

## Cách thử nhanh

- **Tốc độ:** mở Đơn hàng → chuyển sang Báo cáo → quay lại Đơn hàng. Lần thứ hai không còn
  chờ tải danh mục.
- **Mất mạng:** DevTools → Network → Offline. Mở trang khác trong app: giao diện vẫn mở, thanh
  đỏ hiện dưới; lập một phiếu → phiếu vào "Phiếu chờ gửi". Chọn Online: thanh xanh hiện và
  phiếu tự gửi (chấm đếm về 0).
- **Hai tab:** mở hai tab cùng lúc đang mất mạng rồi bật mạng lại — chỉ một tab gửi, số phiếu
  không nhảy.
- **Điện thoại:** mở trên điện thoại thật; kiểm tra nút bấm vừa ngón tay, chạm ô nhập không bị
  phóng to trang.
- **Cài app:** Chrome → biểu tượng cài trên thanh địa chỉ (hoặc nút cài trên thanh trên) → cài →
  mở từ màn hình chính.

## 7. Sửa lỗi bản 0.3.2 — Excel đúng bảng đang xem & kết nối

Đã chạy kiểm tra thật trên preview (trang kiểm tra tạm, đã xóa sau khi xong): 37 file JS
đúng cú pháp, mọi import tồn tại, HTML/CSS hợp lệ, không còn chỗ gọi thẳng API web ngoài
`js/nen-tang.js` / `js/mang.js`, và toàn bộ test dữ liệu + bung file XLSX ra đọc từng ô đều
đạt.

- **Xuất Excel Báo cáo ngày** (`js/bao-cao-xuat.js` mới): dùng chung `gomTheoCongTrinh()`
  và `taoRowsBaoCaoNgay()` với bảng màn hình — cùng nhóm công ty/công trình, cùng thứ tự
  (khối lượng nhiều trước), cùng tổng, cùng ô **Tìm nhanh**, cùng bỏ phiếu hủy, cùng liệt kê
  tối đa 3 giá trị `… (N)`, cùng thời gian cấp của chuyến đầu tiên. Thêm **LŨY KẾ THÁNG**,
  **LŨY KẾ NĂM** (dùng chung `tinhLuyKeTuBang()` với ba thẻ số liệu), đầu file ghi rõ
  `LỌC: "…"` khi đang lọc. Chuyển sang `js/xlsx.js` nên có `mergeCells`, khổ ngang, lặp tiêu
  đề khi in nhiều trang; chữ ký đặt đúng cột (ô có `cell.col`).
- **Xuất Excel Dữ liệu chuyến** (`js/chuyen-xuat.js` mới + nút **Xuất Excel** ở đầu trang):
  tab **Tổng hợp theo tài xế** xuất đúng bảng tổng hợp (kể cả tài xế 0 chuyến, dòng tổng);
  tab **Chi tiết chuyến** xuất đúng các dòng đang xem (kể cả đang lọc theo xe — tiêu đề ghi
  rõ `LỌC THEO XE: …`, nhãn tổng ghi `xe đang lọc`; chuyến đã hủy vẫn có dòng `Đã hủy`
  nhưng không cộng vào tổng; BTTD/Km rỗng khi chưa nhập). Thêm dòng tổng quan khớp các thẻ.
- **Sửa lỗi cột Mã xe / Biển số xe** ở tab Chi tiết chuyến: `xeCuaPhieu()` trả `{ ma,
  bienSo }` nhưng bảng lại đọc `xe.maGoc` / `xe.bienSoGoc` (không tồn tại) nên cột luôn
  trống. Nay dùng chung `xeCuaPhieu(p, danhMucXe)` của `js/chuyen-xuat.js` — cả bảng, bộ lọc
  theo xe và Excel đều cùng một kết quả (tra theo `xe_id`, không có thì theo `so_xe`).
- **Sửa lỗi số liệu chuyến**: thẻ đầu trang, dòng tổng bảng và Excel cùng gọi
  `tinhChiSoChuyen()` / `gomTheoTaiXe()` / `mocMotChuyen()` — không còn ba nơi tự tính riêng.
- **Bộ dựng XLSX dùng chung** (`js/xlsx.js`): thêm style 14 (đậm, canh giữa), 15 (đậm, kẻ
  trên, giữa), 16 (đậm, kẻ trên, phải); tôn trọng `cell.col` khi ghi ô (cần cho chữ ký và ô
  tổng cách quãng); vẫn qua `kiemTraStyleXlsx()` = `[]`.
- **Kết nối**: `js/bo-nho.js` và `js/offline.js` dùng `dangKetNoiMay()` (plugin Network của
  vỏ app nếu có) thay vì gọi thẳng `navigator.onLine`; `sw.js` thêm `js/bao-cao-xuat.js`,
  `js/chuyen-xuat.js` vào precache.
- **Giao diện**: `.dau-trang__cap-nhat` xuống dòng gọn trên điện thoại khi có thêm nút Xuất
  Excel; `HUONG-DAN.md` cập nhật cách dùng Báo cáo & Dữ liệu chuyến; phiên bản 0.3.2 (đổi cả
  `PHIEN_BAN` trong `sw.js` để người dùng web nhận bản mới).

## Giới hạn đã biết

- Service worker chỉ đăng ký trên `https://` hoặc `localhost`. Mở bằng IP LAN (`http://192.168.x.x:8080`)
  vẫn chạy đủ tính năng khác nhưng không có service worker (trình duyệt không cho).
- iOS không có `beforeinstallprompt` nên nút "Cài đặt ứng dụng" ẩn trên iPhone; dùng Chia sẻ →
  Thêm vào MH chính như trên.
- Realtime của Supabase có thể mất vài giây để kết nối lại sau khi có mạng; trang tự đọc lại khi
  kênh báo `SUBSCRIBED`.
- `navigator.locks` cần trình duyệt mới (Safari 15.4+, Chrome 69+). Trình duyệt cũ vẫn chạy,
  chỉ không có khóa liên tab (vẫn có cờ chặn trùng trong cùng tab).
