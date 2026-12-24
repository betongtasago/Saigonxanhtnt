# Bot Zalo cá nhân — Báo cáo sản xuất từ ảnh trong nhóm

Bot dùng tài khoản Zalo cá nhân (qua thư viện **zca-js**, không chính thức của Zalo) để:

- Đăng nhập bằng mã QR trên trang `/bot`.
- Vào nhóm bằng link mời (`/vaonhom https://zalo.me/g/...`) hoặc được thêm vào nhóm như một thành viên.
- Nghe lệnh trong nhóm, đọc lịch sử ảnh của nhóm trong ngày được yêu cầu.
- Gửi từng ảnh cho **Gemini** (đọc ảnh tiếng Việt) để trích số liệu sản xuất / khối lượng / phiếu giao hàng.
- Tổng hợp thành báo cáo **theo từng công ty – công trình – ngày**, gửi lại vào nhóm Zalo.

## Cảnh báo quan trọng

- zca-js mô phỏng Zalo Web bằng tài khoản cá nhân, **không phải API chính thức**. Zalo có thể hạn chế hoặc khoá tài khoản dùng theo cách này. **Nên dùng một tài khoản Zalo riêng (số phụ) làm bot**, không dùng số chính.
- Đừng mở Zalo Web trên máy tính bằng đúng tài khoản bot khi bot đang chạy: Zalo sẽ đẩy kết nối của bot ra (mã 3000). Ứng dụng Zalo trên điện thoại thì dùng bình thường.
- Bot chỉ trả lời lệnh khi tiến trình đang chạy và còn phiên đăng nhập. Trên Cloud Run / FreeMilk, ổ đĩa là tạm thời và instance có thể tắt khi rảnh: **mất phiên thì phải quét QR lại**, và bot không nghe lệnh khi instance đã tắt. Muốn chạy 24/7 ổn định, chạy cùng Docker image trên một máy chủ / VPS có ổ đĩa gắn vào `/app/bot/data` và bật CPU thường trực.
- Zalo chỉ trả về lịch sử nhóm trong phạm vi tài khoản được phép xem (từ khi vào nhóm / còn trong đám mây của Zalo). Ảnh quá cũ hoặc đã bị xoá sẽ không đọc được. Mỗi báo cáo đọc tối đa 30 ảnh đầu tiên (đổi bằng `BOT_MAX_IMAGES`), tối đa 40 trang lịch sử.

## Cách dùng

1. Mở `https://<địa-chỉ-app>/bot/` (trên bản xem trước: `https://<slug>--preview.freemilk.app/bot/`).
2. Nếu có đặt `BOT_PASSWORD`, nhập mật khẩu. Sau đó bấm **Đăng nhập bằng mã QR** và quét mã bằng ứng dụng Zalo trên điện thoại của tài khoản bot (Zalo → biểu tượng **Quét mã QR** → xác nhận đăng nhập trên điện thoại).
3. Thêm tài khoản bot vào các nhóm cần lấy báo cáo (bằng Zalo trên điện thoại), hoặc dán link mời nhóm vào trang `/bot` / nhắn riêng cho bot.
4. Trong nhóm, gõ lệnh (bắt đầu bằng `/` hoặc `!`):

| Lệnh | Việc làm |
|---|---|
| `/baocao 24/12/2026` | Đọc ảnh gửi trong ngày 24/12/2026, gửi báo cáo vào nhóm |
| `/baocao 24/12` | Tự lấy năm hiện tại |
| `/baocao hôm nay` · `/baocao hôm qua` | Báo cáo ngày hôm nay / hôm qua |
| `/baocao 24/12 Cty ABC` | Chỉ lọc công ty / công trình / hạng mục khớp từ khoá |
| `/baocao` | Báo cáo hôm nay |
| `/help` | Xem hướng dẫn |
| `/vaonhom https://zalo.me/g/...` | Nhắn riêng cho bot để vào nhóm bằng link mời |

Trang `/bot` cũng có form chọn nhóm + ngày + từ khoá để lập báo cáo và xem trước, có thể tick gửi vào nhóm.

## Cách bot đọc ảnh

- Bé/Người dùng gửi ảnh vào nhóm trong ngày. Bot lấy các tin nhắn ảnh (`chat.photo`), tải ảnh và gửi Gemini kèm lời nhắc trích xuất JSON:
  - `cong_ty`, `cong_trinh`, `ngay`, `chi_tieu` (tên, đơn vị, số lượng), `tom_ket`, `la_bao_cao_san_xuat`, `do_tin_cay`.
  - Ảnh phiếu giao hàng / phiếu cân bê tông cũng được hiểu: mỗi phiếu thành một chỉ tiêu khối lượng (`m3`), công ty là bên nhận, công trình là địa điểm nhận.
- Bot gom các ảnh cùng công ty + công trình (bỏ dấu, bỏ tiền tố "Công ty"/"Cty"/"Công trình"), cộng các chỉ tiêu cùng tên + đơn vị, rồi dựng báo cáo chữ gửi Zalo. Ảnh không phải báo cáo sản xuất hoặc lỗi đọc được đếm riêng vào phần "bỏ qua".

## Biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `GEMINI_API_KEY` | (trống) | Khoá Gemini API để đọc ảnh. Tạo miễn phí tại https://aistudio.google.com/apikey |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Tên mô hình Gemini |
| `BOT_PASSWORD` | (trống) | Mật khẩu bảo vệ trang `/bot` và API điều khiển. Đặt càng tốt (trong FreeMilk nhập qua mục khoá `BOT_PASSWORD`). Trống = ai có link cũng điều khiển được. |
| `BOT_MAX_IMAGES` | `30` | Số ảnh tối đa đọc trong một báo cáo (1–100) |
| `BOT_AI_RPM` | `0` | Giới hạn lượt gọi Gemini mỗi phút (0 = không giới hạn). Gói miễn phí nên đặt 8–10 để tránh lỗi 429. |
| `BOT_DATA_DIR` | `bot/data` | Nơi lưu `zalo-session.json` (cookies đăng nhập). Trên Docker nên gắn volume vào `/app/bot/data`. |
| `BOT_INTERNAL_PORT` | `8081` | Cổng nội bộ của máy chủ Rust (webapp TSGTNT) phía sau Node |
| `PORT` | `8080` | Cổng công khai của container (Cloud Run tự đặt) |

Ghi chú: `GEMINI_API_KEY` và `BOT_PASSWORD` đăng ký bằng `set_api_key` của FreeMilk (giá trị do bạn nhập trong ứng dụng, không nằm trong mã nguồn). Trang `/bot` sẽ cảnh báo nếu thiếu khoá Gemini.

## Thành phần

| Tệp | Việc |
|---|---|
| `index.js` | Máy chủ HTTP: phục vụ `/bot`, API điều khiển, chạy & chuyển tiếp sang Rust |
| `zalo-bot.js` | Đăng nhập QR, listener, lấy lịch sử nhóm, xử lý lệnh, gửi báo cáo |
| `gemini.js` | Tải ảnh + gọi Gemini API đọc ảnh |
| `report.js` | Logic thuần: ngày giờ VN, lệnh, gom số liệu, dựng & chia văn bản |
| `image.js` | Lấy URL ảnh từ nội dung tin nhắn Zalo |
| `config.js` | Đọc biến môi trường |
| `selftest.js` | Kiểm tra logic thuần (chạy khi build Docker) |
| `public/` | Trang điều khiển `/bot` |

## Chạy thử trên máy / Docker

```bash
# Trong thư mục gốc dự án (có Dockerfile)
docker build -t tsgtnt .
docker run --rm -p 8080:8080 \
  -e GEMINI_API_KEY=... \
  -e BOT_PASSWORD=... \
  -v tsgtnt-bot-data:/app/bot/data \
  tsgtnt
# Mở http://localhost:8080/bot/
```

Chạy riêng bot bằng Node (không cần Rust; trang `/` sẽ báo chưa sẵn sàng nếu chưa build Rust):

```bash
cd bot
npm install
GEMINI_API_KEY=... BOT_PASSWORD=... node index.js
```

Khi build Docker, các bước `node --check` và `node bot/selftest.js` tự chạy để kiểm tra cú pháp và logic báo cáo.

## Bảo mật

- `bot/data/zalo-session.json` chứa cookie đăng nhập Zalo — đã nằm trong `.gitignore` và `.dockerignore`, không bao giờ commit hay đưa vào image.
- Trang `/bot` nên đặt `BOT_PASSWORD`; không chia sẻ link preview công khai khi chưa đặt mật khẩu.
- Bot chỉ đọc ảnh trong nhóm mà tài khoản bot đã tham gia; nội dung ảnh được gửi cho Gemini API để đọc. Đừng dùng bot trong nhóm có tài liệu bạn không muốn gửi cho nhà cung cấp AI.
