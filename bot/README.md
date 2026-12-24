# Bot Zalo cá nhân — Báo cáo sản xuất từ ảnh trong nhóm

Bot dùng tài khoản Zalo cá nhân (qua thư viện **zca-js**, không chính thức của Zalo) để:

- Đăng nhập bằng mã QR trên trang `/bot`.
- Vào nhóm bằng link mời (`/vaonhom https://zalo.me/g/...`) hoặc được thêm vào nhóm như một thành viên.
- Nghe lệnh trong nhóm, đọc lịch sử ảnh của nhóm trong ngày được yêu cầu.
- Gửi từng ảnh cho **Gemini** (đọc ảnh tiếng Việt) để trích số liệu sản xuất / khối lượng / phiếu giao hàng.
- Tổng hợp thành báo cáo **theo từng công ty – công trình – ngày**, gửi lại vào nhóm Zalo.
- Khi tài xế gửi **biển số xe** trong nhóm, bot tự tra cứu số liệu chuyến của xe đó (Tổng chuyến, chuyến lớn/nhỏ, km, BTTD) từ nguồn dữ liệu của trang **Dữ liệu chuyến** và trả lời đúng tin nhắn người hỏi.

## Cảnh báo quan trọng

- zca-js mô phỏng Zalo Web bằng tài khoản cá nhân, **không phải API chính thức**. Zalo có thể hạn chế hoặc khoá tài khoản dùng theo cách này. **Nên dùng một tài khoản Zalo riêng (số phụ) làm bot**, không dùng số chính.
- Đừng mở Zalo Web trên máy tính bằng đúng tài khoản bot khi bot đang chạy: Zalo sẽ đẩy kết nối của bot ra (mã 3000). Ứng dụng Zalo trên điện thoại thì dùng bình thường.
- Bot chỉ trả lời lệnh khi tiến trình đang chạy và còn phiên đăng nhập. Trên Cloud Run / FreeMilk, ổ đĩa là tạm thời và instance có thể tắt khi rảnh: **mất phiên thì phải quét QR lại**, và bot không nghe lệnh khi instance đã tắt. Muốn chạy 24/7 ổn định, chạy cùng Docker image trên một máy chủ / VPS có ổ đĩa gắn vào `/app/bot/data` và bật CPU thường trực.
- Zalo chỉ trả về lịch sử nhóm trong phạm vi tài khoản được phép xem (từ khi vào nhóm / còn trong đám mây của Zalo). Ảnh quá cũ hoặc đã bị xoá sẽ không đọc được. Mỗi báo cáo đọc tối đa 30 ảnh đầu tiên (đổi bằng `BOT_MAX_IMAGES`), tối đa 40 trang lịch sử.
- Quan trọng: lịch sử đám mây của Zalo thường chỉ trả tin nhắn phát sinh **sau phiên đăng nhập hiện tại** (và sau khi bot vào nhóm). Ảnh gửi trước đó có thể không thấy dù vẫn còn trong ứng dụng Zalo. Vì vậy bot luôn lưu ảnh nhận trực tiếp qua listener trong lúc đang chạy; muốn báo cáo ảnh cũ, hãy gửi lại ảnh sau khi bot đăng nhập, hoặc dùng lệnh `/kiemtra` để xem Zalo đang trả về gì.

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
| `/kiemtra 24/12/2026` | Xem Zalo trả về bao nhiêu tin nhắn, loại tin gì, bao nhiêu ảnh trong ngày, thử tải ảnh đầu và kiểm tra khoá Gemini |
| `/help` | Xem hướng dẫn |
| `/vaonhom https://zalo.me/g/...` | Nhắn riêng cho bot để vào nhóm bằng link mời |
| `51M-93245` · `51M 93245` | Gửi biển số xe trong nhóm (không cần dấu `/`) — bot tự tra Tổng chuyến, chuyến lớn/nhỏ, km, BTTD và trả lời đúng người hỏi |

Trang `/bot` cũng có form chọn nhóm + ngày + từ khoá để lập báo cáo và xem trước, có thể tick gửi vào nhóm.

## Tra cứu xe theo biển số

Khi có tin nhắn văn bản trong nhóm chứa biển số xe (ví dụ `51M-93245`, `51M 93245`, `51M93245`, `51m.932.45`), bot tự tra bảng **Dữ liệu chuyến** của xe đó rồi trả lời **quote đúng tin nhắn người hỏi** với các số:

- Tổng chuyến, chuyến lớn, chuyến nhỏ (không tính phiếu đã hủy, giống trang Dữ liệu chuyến)
- Km, BTTD (m3); nhắc thêm số chuyến chưa nhập km nếu có
- Không tìm thấy xe hoặc có lỗi thì bot báo rõ cho người hỏi

Trước khi dùng lần đầu, chạy **một lần** `sql/33-bot-zalo-tra-cuu-xe.sql` trong Supabase SQL Editor. File này tạo hàm `public.thong_ke_xe_zalo(text)` (chỉ trả số liệu tổng hợp theo biển số, không trả khách hàng/công trình/phiếu chi tiết) và cấp quyền gọi cho role `anon` để bot đọc bằng publishable key của ứng dụng. Nếu chưa chạy file SQL này, bot sẽ báo chưa tra cứu được dữ liệu.

## Cách bot đọc ảnh

- Người dùng gửi ảnh vào nhóm trong ngày. Bot lấy các tin nhắn ảnh (`chat.photo`), tải ảnh (thử lần lượt `hdUrl`, `oriUrl`, `rawUrl`, `normalUrl`, `thumbUrl` cho tới khi tải được) và gửi Gemini kèm lời nhắc trích xuất JSON:
  - `cong_ty`, `cong_trinh`, `dia_diem`, `ngay`, `chi_tieu` (tên, đơn vị, số lượng, `hang_muc`, ghi chú), `tom_ket`, `la_bao_cao_san_xuat`, `do_tin_cay`.
  - **Phiếu giao nhận bê tông (mẫu TSGTNT)**: `cong_ty` = dòng "Khách Hàng" (bên nhận), `cong_trinh` = "Công Trình", `dia_diem` = "Địa Điểm", `hang_muc` = "Hạng Mục", `ngay` = "Ngày Giao Bê Tông". Mỗi dòng bảng có "Mác Bê Tông" thành một chỉ tiêu: tên "Bê tông M250R28 (độ sụt 10±2)", đơn vị "m3", số lượng = cột **"Lượng Xuất"**. Không dùng cột "Cộng Dồn" làm số lượng và không tính thêm dòng "TỔNG CỘNG" (tránh cộng hai lần). Nếu ảnh là phiếu giao hàng / phiếu cân bê tông khác mẫu, mỗi phiếu thành một chỉ tiêu khối lượng (`m3`).
- Bot gom các ảnh cùng công ty + công trình (bỏ dấu, bỏ tiền tố "Công ty"/"Cty"/"Công trình"), cộng các chỉ tiêu cùng hạng mục + tên + đơn vị, đếm số phiếu gộp, rồi dựng báo cáo chữ gửi Zalo. Ảnh không phải báo cáo sản xuất hoặc lỗi đọc được đếm riêng vào phần "bỏ qua"; nếu ảnh lỗi, báo cáo ghi rõ lý do (ví dụ `Lỗi đọc ảnh: Gemini lỗi HTTP 400...`).

## Biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `GEMINI_API_KEY` | (trống) | Khoá Gemini API để đọc ảnh. Tạo miễn phí tại https://aistudio.google.com/apikey |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Tên mô hình Gemini. Nếu mô hình bị Google gỡ (HTTP 404), bot tự lấy danh sách mô hình hiện có và chuyển sang bản flash phù hợp. |
| `BOT_PASSWORD` | (trống) | Mật khẩu bảo vệ trang `/bot` và API điều khiển. Đặt càng tốt (trong FreeMilk nhập qua mục khoá `BOT_PASSWORD`). Trống = ai có link cũng điều khiển được. |
| `BOT_PASSWORD_2` | (trống) | Mật khẩu mới thay thế khi cần đổi mật khẩu: nếu có giá trị thì `BOT_PASSWORD_2` được dùng thay cho `BOT_PASSWORD`. |
| `BOT_MAX_IMAGES` | `30` | Số ảnh tối đa đọc trong một báo cáo (1–100) |
| `BOT_AI_RPM` | `0` | Giới hạn lượt gọi Gemini mỗi phút (0 = không giới hạn). Gói miễn phí nên đặt 8–10 để tránh lỗi 429. |
| `BOT_DATA_DIR` | `bot/data` | Nơi lưu `zalo-session.json` (cookies đăng nhập). Trên Docker nên gắn volume vào `/app/bot/data`. |
| `BOT_INTERNAL_PORT` | `8081` | Cổng nội bộ của máy chủ Rust (webapp TSGTNT) phía sau Node |
| `PORT` | `8080` | Cổng công khai của container (Cloud Run tự đặt) |
| `SUPABASE_URL` | URL Supabase hiện có của app | Địa chỉ Supabase dùng để tra cứu Dữ liệu chuyến (nên đặt giống app) |
| `SUPABASE_ANON_KEY` | Publishable key hiện có của app | Khoá công khai để bot gọi hàm tra cứu `thong_ke_xe_zalo` |

Ghi chú: `GEMINI_API_KEY` và `BOT_PASSWORD` đăng ký bằng `set_api_key` của FreeMilk (giá trị do bạn nhập trong ứng dụng, không nằm trong mã nguồn). Trang `/bot` sẽ cảnh báo nếu thiếu khoá Gemini.

## Thành phần

| Tệp | Việc |
|---|---|
| `index.js` | Máy chủ HTTP: phục vụ `/bot`, API điều khiển, chạy & chuyển tiếp sang Rust |
| `zalo-bot.js` | Đăng nhập QR, listener, lấy lịch sử nhóm, xử lý lệnh, tra cứu biển số, gửi báo cáo |
| `gemini.js` | Tải ảnh + gọi Gemini API đọc ảnh |
| `report.js` | Logic thuần: ngày giờ VN, lệnh, gom số liệu, dựng & chia văn bản |
| `chuyen.js` | Nhận diện biển số, gọi Supabase tra Dữ liệu chuyến, dựng trả lời |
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

## Lỗi thường gặp

### `zpw_sek bị thiếu hoặc không đúng` (mã 600)

Đây là lỗi phiên Zalo đã hết hiệu lực, không phải lỗi link mời nhóm:

- Thường gặp nhất: **tài khoản bot vừa mở Zalo Web** trên máy tính (đăng nhập cùng tài khoản), Zalo cấp cookie mới và huỷ phiên của bot.
- Phiên đã lưu quá cũ, bị Zalo thu hồi, hoặc đăng nhập lại bằng cookie cũ sau khi đổi mật khẩu / đăng xuất thiết bị.

Cách xử lý: bấm **Đăng xuất** (nếu còn) rồi **Đăng nhập bằng mã QR** lại bằng tài khoản bot. Nên dùng **tài khoản Zalo riêng (số phụ)** cho bot và không mở Zalo Web cùng tài khoản đó khi bot đang chạy; ứng dụng Zalo trên điện thoại thì dùng bình thường.

Khi gặp lỗi này, bot tự xoá phiên đã lưu, dừng listener và đưa trang `/bot` về trạng thái quét QR — không cần xoá dữ liệu hay làm gì thêm.

### Vì sao Docker tự build zca-js từ GitHub

Bản `zca-js` 2.4.0 trên npm (23/11/2026) chưa có hai bản sửa đăng nhập QR ngày 24/11 và 27/11/2026 cho Zalo Web hiện tại. Vì vậy `Dockerfile` build thêm một giai đoạn từ commit `7d514b9c1b761521d5763a391858efe64b291430` rồi chép `dist` đè vào `node_modules/zca-js`. Nếu chạy riêng `npm install` ngoài Docker, bạn sẽ dùng bản npm cũ và có thể gặp đúng lỗi `zpw_sek` khi đăng nhập QR — nên chạy bằng Docker image của dự án, hoặc tự build zca-js từ commit trên.

## Bảo mật

- `bot/data/zalo-session.json` chứa cookie đăng nhập Zalo — đã nằm trong `.gitignore` và `.dockerignore`, không bao giờ commit hay đưa vào image.
- Trang `/bot` nên đặt `BOT_PASSWORD`; không chia sẻ link preview công khai khi chưa đặt mật khẩu.
- Bot chỉ đọc ảnh trong nhóm mà tài khoản bot đã tham gia; nội dung ảnh được gửi cho Gemini API để đọc. Đừng dùng bot trong nhóm có tài liệu bạn không muốn gửi cho nhà cung cấp AI.
- Hàm `public.thong_ke_xe_zalo` được cấp cho role `anon` (chỉ trả số liệu tổng hợp theo biển số, không trả dữ liệu chi tiết). Vì vậy file kiểm tra bảo mật sẽ thấy đúng một hàm này trong quyền của `anon`. Nội dung tin nhắn có biển số được gửi tới Supabase để tra cứu.
