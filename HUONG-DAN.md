# HƯỚNG DẪN CÀI ĐẶT — GIAI ĐOẠN A + B

> **Bản 0.3.2 Pro VIP:** sửa Báo cáo ngày xuất Excel đúng bảng đang xem (nhóm, thứ tự, tổng,
> lọc Tìm nhanh, lũy kế tháng/năm, mergeCells) và thêm Xuất Excel cho Dữ liệu chuyến (sửa cột
> Mã xe / Biển số ở Chi tiết chuyến). Xem `PRO-VIP.md`.
> Không cần chạy thêm file SQL nào cho bản này.

Webapp cấp hàng bê tông · CÔNG TY CỔ PHẦN SX KD DV BÊ TÔNG TSG TNT

**Giai đoạn A** dựng cơ sở dữ liệu trên Supabase (Bước 1–7).
**Giai đoạn B** dựng giao diện: đăng nhập, phân quyền, trang quản trị (Bước 8–11).

Làm đúng thứ tự. Bước 8 trở đi cần kết quả của Bước 7.

---

## Bước 1 — Tạo tài khoản Supabase

1. Mở https://supabase.com, bấm **Start your project**.
2. Đăng ký bằng Google hoặc GitHub. Gói **Free** là đủ dùng cho một trạm.
3. Vào **Dashboard**, bấm **New project**.
4. Điền:
   - **Name**: `tsgtnt-cap-hang`
   - **Database Password**: bấm **Generate a password**, rồi **lưu lại ngay** vào nơi an toàn. Mất mật khẩu này phải reset, phiền hơn nhiều so với việc lưu nó.
   - **Region**: `Southeast Asia (Singapore)` — gần Việt Nam nhất, độ trễ thấp nhất.
5. Bấm **Create new project**, chờ khoảng 2 phút.

---

## Bước 2 — Mở SQL Editor

1. Ở thanh bên trái, bấm biểu tượng **SQL Editor** (hình `>_`).
2. Bấm **New query**. Bạn sẽ thấy một ô trống lớn.
3. Đây là nơi dán 5 file SQL ở thư mục `sql/` của dự án.

---

## Bước 3 — Chạy các file SQL, đúng thứ tự

Mở từng file bằng Notepad hoặc VS Code, **Ctrl+A** chọn hết, **Ctrl+C**, dán vào ô SQL Editor, bấm **Run** (hoặc **Ctrl+Enter**).

| Thứ tự | File | Làm gì |
|---|---|---|
| 1 | `sql/01-schema.sql` | Tạo 8 bảng, khóa ngoại, ràng buộc, chỉ mục |
| 2 | `sql/02-functions.sql` | Hàm đọc vai trò, trigger hồ sơ, trigger chặn sửa trái quyền, trigger nhật ký |
| 3 | `sql/03-views.sql` | View lũy kế `v_phieu` + 3 view tổng hợp + hàm cấp số phiếu |
| 4 | `sql/04-seed.sql` | Danh mục mẫu (sửa lại sau) |
| 5 | `sql/05-rls.sql` | Bật RLS, toàn bộ policy, bật Realtime |
| 6 | `sql/06-fix-vai-tro.sql` | **Chỉ chạy nếu tài khoản của bạn đang là `tai_xe`** |
| 7 | `sql/07-tao-tai-khoan.sql` | 3 hàm tạo tài khoản / đặt lại mật khẩu / danh sách tài xế (Bước 8) |
| 8 | `sql/08-sua-quyen-view.sql` | Cấp quyền đọc 4 view, không phụ thuộc thứ tự (Bước 8b) |
| 9 | `sql/09-don-hang.sql` | Bảng đơn hàng, số đơn tự cấp, phân quyền đơn hàng |
| 10 | `sql/10-phieu-don-hang.sql` | Thêm cột nối phiếu với đơn hàng |
| 11 | `sql/11-lich-su-thao-tac.sql` | Ghi lịch sử thao tác cho đơn hàng và tài khoản, thêm hành động khôi phục |
| 12 | `sql/12-quyen-xoa-admin.sql` | Toàn quyền xóa cho quản trị viên: danh mục, công ty, đơn hàng, phiếu, tài khoản |
| 13 | `sql/13-km-cong-trinh.sql` | Thêm cột km công trình + km phiếu, và cột BTTD (m3) cho đơn hàng + phiếu |
| 14 | `sql/14-chuyen-lon-nho.sql` | Chuyến lớn/nhỏ tự tính theo xe + lượng xuất: cột dung tích thùng (m3) cho xe, cột loại chuyến cho phiếu |
| 15 | `sql/15-khach-hang-mau.sql` | Thêm 27 công ty khách hàng vào danh mục (không tạo trùng) |
| 16 | `sql/16-loai-bom-nv-giao-nhan.sql` | Thêm Loại bơm (Cần/Ngang) + NV giao nhận cho đơn hàng và phiếu; tạo lại view v_phieu |

Trang **Báo cáo** chỉ chọn MỘT NGÀY. Bảng gom theo công ty + công trình (lũy kế khối lượng
của cả ngày): tên công ty + công trình + địa chỉ nhận, mã mác, độ sụt, hạng mục, lũy kế khối
lượng, loại bơm, thời gian cấp (chuyến đầu tiên trong nhóm), NV giao nhận. Bấm tên công ty để
xem các chuyến đã cấp cho công ty đó trong ngày. Phiếu đã hủy không hiện và không tính vào tổng.

Nút **Xuất Excel** tạo file `.xlsx` 10 cột **đúng dữ liệu bảng đang xem** — cùng nhóm, cùng thứ
tự, cùng tổng, cùng bộ lọc Tìm nhanh, cùng bỏ phiếu hủy:
STT · TÊN CÔNG TY · CÔNG TRÌNH / ĐỊA CHỈ NHẬN BÊ TÔNG · MÃ MÁC · ĐỘ SỤT · HẠNG MỤC ·
KHỐI LƯỢNG (m3) · LOẠI BƠM · THỜI GIAN CẤP · NV GIAO NHẬN.
File có thêm TỔNG CỘNG NGÀY, LŨY KẾ THÁNG, LŨY KẾ NĂM (đúng ba thẻ số liệu trên màn hình) và
hai khối chữ ký Người lập báo cáo / Giám đốc. Đang gõ ô **Tìm nhanh** thì file chỉ có các dòng
khớp và đầu file ghi rõ `LỌC: "…"`. Nhiều mã mác / độ sụt / hạng mục / loại bơm / NV khác nhau
trong một nhóm thì liệt kê tối đa 3, hơn nữa ghi `… (N)` — y như ô trên bảng.

> Ghi chú trang Đơn hàng: danh sách luôn sắp theo **ngày giao** (mới nhất trước).
> Mở trang thì mặc định lọc theo **hôm nay**; dùng mục **Tìm đơn hàng** để chọn ngày
> khác, bấm **Xóa trắng** để xem mọi ngày. Mục tìm chỉ có ở trang danh sách đơn,
> không có trong khu cấp hàng.

**Không được đổi thứ tự.** File 2 cần bảng của file 1. File 5 cần hàm của file 2.

**Kiểm tra sau khi cài:** đăng nhập bằng tài khoản quản trị viên, mở trang
**Quản trị → tab “Cài đặt database”**. Tab này thử từng bảng, cột, view và hàm
mà ứng dụng dùng, rồi ghi rõ mục nào còn thiếu và cần chạy file SQL nào.
Trang tự chạy bước kiểm tra này một lần khi mở, nên thiếu cài đặt sẽ được báo
ngay — không phải đợi mở đúng trang bị lỗi.

Mỗi lần Run phải thấy dòng xanh **Success. No rows returned**. Nếu thấy chữ đỏ, dừng lại, đọc lỗi, đừng chạy file tiếp theo.

> **Nếu file 4 báo lỗi `duplicate key`**: bạn đã chạy nó rồi. Bỏ qua, chạy tiếp file 5.

---

## Bước 4 — Tạo tài khoản quản trị viên đầu tiên

Đây là bước **bắt buộc làm tay**, không dùng SQL.

1. Thanh bên trái, bấm **Authentication** → **Users**.
2. Bấm **Add user** → **Create new user**.
3. Điền:
   - **Email**: email thật của bạn, ví dụ `quantri@tsgtnt.vn`
   - **Password**: mật khẩu mạnh, lưu lại
   - Bật công tắc **Auto Confirm User** (để khỏi phải bấm link xác nhận trong email)
4. Mở mục **User Metadata** (có thể ghi là *Raw User Meta Data*), dán đúng đoạn JSON này:

```json
{ "ho_ten": "Quản trị viên", "vai_tro": "quan_tri" }
```

5. Bấm **Create user**.

Trigger `fn_tao_ho_so_moi` tự tạo dòng trong bảng `profiles`. **Tài khoản đầu tiên của hệ thống luôn tự động thành `quan_tri`**, dù bạn có dán metadata hay không — cơ chế này để bạn không bao giờ bị kẹt ở bước đầu.

> **Nếu tài khoản của bạn đang là `tai_xe`** (vì tạo trước khi tôi thêm cơ chế bootstrap): chạy file `sql/06-fix-vai-tro.sql`. File đó sửa cả hai trigger và nâng tài khoản của bạn lên `quan_tri` trong một lần. Nhớ sửa email ở dòng `where email = ...` cho đúng email của bạn.

> Từ tài khoản thứ hai trở đi, metadata mới quyết định vai trò. Quên dán metadata thì người đó thành `tai_xe` — đúng ý đồ, vì mặc định phải là quyền thấp nhất.

---

## Bước 5 — Lấy URL và key công khai

1. Thanh bên trái, bấm **Project Settings** (biểu tượng bánh răng) → **API Keys**.
2. Chép hai giá trị này, để dành cho Bước 9:
   - **Project URL**: dạng `https://abcdefghijkl.supabase.co`
   - **Publishable key**: bắt đầu bằng `sb_publishable_...`
     (project cũ có thể hiện tên **anon public**, dạng chuỗi dài bắt đầu bằng `eyJ...`)

### ⚠️ Đọc kỹ — chỗ này dễ sai và sai thì rất nguy hiểm

Trong cùng trang đó Supabase có **hai loại key**, trông giống nhau, nằm sát nhau:

| Loại | Trông thế nào | Dùng được trong webapp? |
|---|---|---|
| **Publishable** (hoặc anon public) | `sb_publishable_...` hoặc `eyJ...` | ✅ **Dùng cái này** |
| **Secret** (hoặc service_role) | `sb_secret_...` | ❌ **TUYỆT ĐỐI KHÔNG** |

**Vì sao.** File `js/config.js` chạy trong trình duyệt của mọi người dùng. Ai bấm
`F12` cũng đọc được key nằm trong đó. Publishable key được thiết kế cho việc này:
nó chỉ mở đúng những gì RLS cho phép. Secret key thì **bỏ qua toàn bộ RLS** —
nghĩa là người lạ đọc được key đó sẽ đọc và xóa sạch dữ liệu công ty.

Webapp có chốt chặn: dán secret key vào `js/config.js` sẽ bị từ chối chạy và hiện
cảnh báo đỏ. Nhưng chốt chặn chỉ bảo vệ được sau khi bạn đã dán. Nếu bạn **đã từng**
dán secret key ở đâu, hoặc gửi nó qua chat/email, hãy vào
**Project Settings → API Keys** và **thu hồi (revoke)** key đó ngay, rồi tạo key mới.

---

## Bước 6 — Tự kiểm tra: 4 câu SQL

Dán từng câu vào SQL Editor, bấm Run, đối chiếu kết quả.

**Kiểm tra 1 — RLS đã bật trên cả 8 bảng:**

```sql
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
```

Kỳ vọng: 8 dòng (`cong_trinh`, `khach_hang`, `mac_be_tong`, `nhat_ky`, `phieu`, `profiles`, `tai_di_xe`, `xe`), cột `rowsecurity` **toàn bộ là `true`**.

**Kiểm tra 2 — bảng phiếu không có policy DELETE:**

```sql
select policyname, cmd
from pg_policies
where schemaname = 'public' and tablename = 'phieu'
order by policyname;
```

Kỳ vọng: đúng 3 dòng — `phieu_insert` / INSERT, `phieu_select` / SELECT, `phieu_update` / UPDATE. **Không có dòng nào là DELETE.** Đó là chủ ý: phiếu là chứng từ, không ai được xóa.

**Kiểm tra 3 — hồ sơ quản trị viên đã tạo đúng:**

```sql
select email, ho_ten, vai_tro, active
from public.profiles
order by created_at;
```

Kỳ vọng: tài khoản bạn vừa tạo, `vai_tro = quan_tri`, `active = true`.

**Kiểm tra 4 — view lũy kế chạy được:**

```sql
select so_phieu, cong_trinh_ten, ma_mac, luong_xuat, cong_don, trang_thai
from public.v_phieu
order by ngay_giao;
```

Kỳ vọng: bảng rỗng (chưa có phiếu nào) nhưng **không báo lỗi**. Nếu báo `column "cong_don" does not exist` thì file `03-views.sql` chưa chạy xong.

---

## Bước 7 — Báo lại cho tôi

Chạy xong 6 bước trên, cho tôi biết:

- Cả 5 file SQL đã báo Success chưa? File nào lỗi thì dán nguyên đoạn chữ đỏ.
- Kiểm tra 1 và 2 có ra đúng số dòng như kỳ vọng không?
- Tài khoản quản trị viên đã có `vai_tro = quan_tri` chưa?

---

# GIAI ĐOẠN B — GIAO DIỆN

Bốn bước. Xong là bạn đăng nhập được, tạo được tài khoản cho nhân viên, và nhập được danh mục.

## Bước 8 — Chạy thêm file SQL số 7

File `sql/07-tao-tai-khoan.sql` thêm ba hàm cần cho trang quản trị:
tạo tài khoản, đặt lại mật khẩu, lấy danh sách tài khoản tài xế.

Mở file, dán vào **SQL Editor**, bấm **Run**. Kỳ vọng: `Success. No rows returned`.

> **Vì sao phải có file này.** Hàm `signUp()` của Supabase vừa tạo tài khoản vừa
> **đăng nhập luôn thành người đó**. Nếu trang quản trị dùng nó, bạn bấm "tạo tài khoản
> cho tài xế Bình" là bị đá ra khỏi phiên của chính mình và đăng nhập thành Bình.
> Ba hàm trong file 7 chạy bằng quyền hệ thống, tự kiểm tra người gọi có phải quản
> trị viên, nên làm được việc mà không đụng tới phiên đăng nhập của bạn.

Kiểm tra nhanh, dán vào SQL Editor:

```sql
select proname, prosecdef
from pg_proc
where proname in ('tao_tai_khoan', 'dat_lai_mat_khau', 'ds_tai_khoan_tai_xe');
```

Kỳ vọng: **3 dòng**, cột `prosecdef` toàn bộ là `true`.

## Bước 8b — Chạy file SQL số 8 (quyền đọc view)

File `sql/08-sua-quyen-view.sql` cấp quyền đọc 4 view cho người đã đăng nhập.

Mở file, dán vào **SQL Editor**, bấm **Run**. Kỳ vọng: hai bảng kết quả.

> **Vì sao cần.** File 05 cấp quyền bằng câu `grant ... on all tables in schema public`.
> Câu đó chỉ áp dụng cho những gì **tồn tại lúc nó chạy**. Nếu thứ tự chạy bị lệch,
> 4 view không có quyền, và trang cấp hàng / báo cáo sẽ báo
> `permission denied for view v_phieu` — lỗi này rất dễ bị hiểu nhầm là lỗi RLS.
> File 8 cấp quyền tường minh, không phụ thuộc thứ tự. Chạy lại nhiều lần không sao.

Kiểm tra: bảng kết quả thứ nhất phải có **4 dòng**, cột `quyen` = `SELECT`.
Bảng thứ hai phải có **4 dòng**, cột `tuy_chon` chứa `security_invoker=true`
(nghĩa là RLS vẫn có hiệu lực — tài xế chỉ thấy phiếu của mình).

## Bước 9 — Dán URL và key công khai vào `js/config.js`

Mở file `js/config.js` bằng Notepad. Sửa đúng hai dòng đầu:

```js
export const SUPABASE_URL = 'DAN_URL_SUPABASE_VAO_DAY';
export const SUPABASE_ANON_KEY = 'DAN_ANON_KEY_VAO_DAY';
```

Thay phần trong dấu nháy bằng hai giá trị bạn đã chép ở Bước 5. Giữ nguyên dấu nháy và dấu `;`.

```js
export const SUPABASE_URL = 'https://abcdefghijkl.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_xxxxxxxxxxxxxxxxxxxx';
```

Lưu file.

**Kiểm tra key trước khi dán:** key phải bắt đầu bằng `sb_publishable_` hoặc `eyJ`.
Nếu nó bắt đầu bằng `sb_secret_` thì **sai key** — xem lại bảng ở Bước 5.

Nếu dán nhầm, webapp sẽ không chạy và hiện cảnh báo đỏ ngay trên trang đăng nhập,
kèm các bước sửa. Đó là cố ý: thà chặn còn hơn để lộ dữ liệu.

## Bước 10 — Chạy webapp

Webapp dùng ES modules. Trình duyệt **chặn** ES module khi bạn bấm đúp vào file
`index.html` (địa chỉ `file:///...`). Phải chạy qua `http://`.

Mở **PowerShell** tại thư mục dự án, chạy:

```powershell
node server.js
```

Kỳ vọng:

```
  Webapp cấp hàng bê tông TSGTNT đang chạy

  Mở trình duyệt và vào:  http://localhost:8080
```

Mở Chrome hoặc Edge, vào **http://localhost:8080**. Đăng nhập bằng tài khoản quản trị
ở Bước 4.

> Cửa sổ PowerShell phải để nguyên trong lúc dùng. Đóng cửa sổ là server tắt.
> Dừng server: bấm `Ctrl+C`.

**Dùng trên điện thoại:** điện thoại phải cùng mạng wifi với máy tính. Trên máy tính
chạy `ipconfig`, tìm dòng `IPv4 Address` (dạng `192.168.1.10`). Trên điện thoại mở
`http://192.168.1.10:8080`. Nếu không vào được, Windows Firewall đang chặn cổng 8080 —
cho phép Node.js qua firewall.

## Bước 11 — Kiểm tra phân quyền đã chạy đúng

Đăng nhập bằng tài khoản quản trị. Bạn sẽ thấy trang **Cấp hàng** (bản tạm của Giai đoạn B).

Trang này hiện đúng những gì bạn cần đối chiếu:

1. **Phiên đăng nhập của bạn** — họ tên, email, vai trò. Phải là `Quản trị viên`.
2. **Quyền của vai trò này** — bảng 10 dòng, cột "Giao diện" toàn bộ là **Có** với quản trị viên.
3. **Kiểm tra kết nối database** — bấm **Thử đọc danh mục**. Phải báo đọc được N khách hàng.

Rồi vào trang **Quản trị**, làm ba việc theo thứ tự:

**a. Đặt mã máy.** Tab **Máy cấp hàng** → ô "Mã máy của máy này" → nhập `A` → **Lưu mã máy**.
Máy này sẽ cấp số phiếu `A0001`, `A0002`... Máy thứ hai (nếu có) đặt `B`.

**b. Nhập danh mục.** Tab **Danh mục** → nhập vài khách hàng, công trình, mác bê tông.
Công trình phải chọn khách hàng trước, nên nhập khách hàng trước.

**c. Tạo tài khoản cho một tài xế.** Tab **Tài khoản** → **+ Tạo tài khoản** → điền họ tên,
email, mật khẩu ít nhất 6 ký tự, vai trò **Tài xế** → **Tạo tài khoản**.

Sau đó **đăng xuất**, đăng nhập bằng tài khoản tài xế vừa tạo. Bạn phải thấy:

- Menu **không có** mục Quản trị.
- Bảng quyền: Tạo phiếu **Không**, Quản lý tài khoản **Không**, In phiếu **Có**.
- Bấm **Thử đọc phiếu**: báo "không có phiếu nào" (chưa có phiếu), không báo lỗi quyền.

Đó là bằng chứng RLS đang chạy đúng, không chỉ ẩn nút trên giao diện.

---

## Giai đoạn B đã có gì

| File | Việc |
|---|---|
| `index.html` | Trang đăng nhập |
| `cap-hang.html` | Trang cấp hàng — form nhập phiếu, chữ ký, hàng đợi offline |
| `bao-cao.html` | Trang báo cáo — bộ lọc, số liệu tổng hợp, bốn kiểu bảng, xuất Excel |
| `css/cap-hang.css` | Giao diện riêng của trang cấp hàng |
| `css/bao-cao.css` | Giao diện riêng của trang báo cáo |
| `don-hang.html` | Trang đơn hàng — hai mục: đơn chính và đơn phát sinh; cấp hàng ngay trong đơn |
| `css/don-hang.css` | Giao diện riêng của trang đơn hàng |
| `js/trang-don-hang.js` | Logic trang đơn hàng: tạo đơn, cấp hàng, tạo bản sao |
| `cong-ty.html` | Trang công ty — tạo và sửa tên công ty khách hàng |
| `js/trang-cong-ty.js` | Logic trang công ty |
| `in-phieu.html` | Trang in phiếu giao nhận theo mẫu giấy |
| `css/in-phieu.css` | Giao diện tờ phiếu và thiết lập khổ giấy in |
| `js/trang-in-phieu.js` | Logic trang in |
| `js/offline.js` | Hàng đợi phiếu trên máy, cấp số phiếu, đồng bộ |
| `js/chu-ky.js` | Ô vẽ chữ ký bằng tay |
| `js/trang-cap-hang.js` | Logic trang cấp hàng |
| `js/trang-bao-cao.js` | Logic trang báo cáo |
| `quan-tri.html` | Tài khoản, 5 danh mục, mã máy, nhật ký |
| `js/config.js` | Nơi duy nhất bạn cần sửa: URL, anon key, logo, tên công ty |
| `js/auth.js` | Đăng nhập, phiên, **bảng phân quyền** |
| `js/db.js` | Mọi câu truy vấn database đi qua đây |
| `js/ui.js` | Chống XSS, thông báo, định dạng số/ngày, hộp thoại |
| `js/thanh-tren.js` | Thanh menu, lọc theo quyền |
| `js/kiem-tra.js` | Tự kiểm tra cú pháp toàn dự án: `node js/kiem-tra.js` |
| `server.js` | Máy chủ tĩnh để chạy webapp |
| `sql/07-tao-tai-khoan.sql` | Ba hàm cho trang quản trị |
| `assets/logo.svg` | Logo tạm — thay bằng logo thật của công ty |

## Giai đoạn C và D đã có gì

**Giai đoạn C — trang cấp hàng thật:** form nhập phiếu, chữ ký vẽ tay, cấp số phiếu
ngay trên máy, hàng đợi offline, tự gửi khi có mạng.

**Giai đoạn D — trang báo cáo ngày:** chọn một ngày, thẻ số liệu ngày + lũy kế tháng + lũy kế
năm, bảng gom theo công ty / công trình, bấm xem chuyến của công ty, cập nhật tức thì, xuất Excel.

### Dùng trang Báo cáo

1. Mở **Báo cáo** trên thanh menu. Mặc định là **hôm nay**.
2. Chọn ngày khác ở ô ngày, bấm **Hôm nay** để về hôm nay, gõ **Tìm nhanh** (công ty, công
   trình, địa chỉ, mã mác, độ sụt, hạng mục, NV giao nhận, tài xế, biển số, số phiếu) để lọc
   ngay trên bảng. Bấm **Tải lại** (biểu tượng) để đọc số mới.
3. Ba thẻ phía trên: khối lượng ngày, **lũy kế tháng** (từ đầu tháng đến ngày xem) và **lũy kế
   năm** (từ 01/01 đến ngày xem). Phiếu hủy **không** được tính vào cả ba.
4. Bảng gom theo công ty + công trình: lũy kế khối lượng của cả ngày, liệt kê tối đa 3 mã mác /
   độ sụt / hạng mục / loại bơm / NV giao nhận khác nhau, thời gian cấp của chuyến đầu tiên.
   Bấm tên công ty để mở bảng chuyến đã cấp cho công ty đó trong ngày, bấm số phiếu để in.
5. Bấm **Xuất Excel** để tải file `.xlsx` **đúng phần bảng đang xem** (kể cả đang lọc Tìm nhanh),
   kèm TỔNG CỘNG NGÀY, LŨY KẾ THÁNG, LŨY KẾ NĂM và chữ ký. Mở bằng Excel, không cần cài gì.

Khi người khác lập phiếu, báo cáo tự cập nhật sau khoảng một giây. Nếu mạng chập chờn, bấm
**Tải lại** để đọc số mới. Trang tải tối đa 2000 phiếu một lần — chạm giới hạn thì chọn ngày khác.

### Dùng trang Dữ liệu chuyến

1. Mục **Dữ liệu chuyến** trên thanh menu (quản trị, điều độ, kế toán; tài xế không vào được).
2. Hai tab: **Tổng hợp theo tài xế** (một dòng mỗi tài xế nhà máy, kể cả tài xế chưa có chuyến
   hiện số 0; sắp nhiều chuyến trước) và **Chi tiết chuyến** (một dòng mỗi chuyến; lọc theo xe
   bằng biển số ở ô **Lọc theo xe**).
3. Năm thẻ phía trên tính trên **tất cả** chuyến (không tính chuyến đã hủy): số chuyến, khối
   lượng, lớn/nhỏ, tổng km (kèm số chuyến chưa nhập km) và BTTD.
4. Bấm **Xuất Excel**: tab nào xuất đúng tab đó — Tổng hợp theo tài xế (kèm tài xế 0 chuyến và
   dòng tổng) hoặc Chi tiết chuyến (đúng các dòng đang xem, kể cả đang lọc theo xe; tiêu đề ghi
   rõ xe đang lọc; chuyến đã hủy vẫn có dòng "Đã hủy" nhưng không cộng vào TỔNG CỘNG).
5. Chuyến đã hủy không tính vào mọi số liệu; nút **Xóa đã chọn** chỉ dành cho quản trị viên.

# GIAI ĐOẠN E — IN PHIẾU

Trang in phiếu giao nhận theo mẫu giấy, dùng được trên máy in thường.

### Cách in

1. Ở trang **Cấp hàng**, lập phiếu rồi bấm **In phiếu này**.
   Hoặc ở trang **Báo cáo**, bấm số phiếu, rồi bấm **In phiếu**.
2. Trình duyệt mở trang in trong tab mới và hiện sẵn hộp thoại in.
3. Chọn máy in, rồi bấm **In**. Xong.

Trang in chỉ đọc phiếu, không sửa gì. In lại một phiếu cũ ra y hệt bản đầu,
vì mọi con số lấy đúng giá trị đã lưu, kể cả cột cộng dồn.

Mẫu giấy theo tờ phiếu của công ty: đầu phiếu có logo, tên công ty, tên phiếu và
bốn dòng Ký Hiệu / Ngày / Trang / Số ở góc phải; dưới đó là các dòng thông tin
Khách Hàng, Công Trình, Địa Điểm, Hạng Mục, Ngày Giao Bê Tông; rồi bảng hàng hóa
có dòng TỔNG CỘNG; rồi bảng vận chuyển. Cuối phiếu có ba ô ký: **NGƯỜI ĐIỀU HÀNH**
(có chữ ký điện tử đã vẽ lúc lập phiếu), **ĐẠI DIỆN BÊN GIAO** và **ĐẠI DIỆN BÊN NHẬN**
để trống cho ký tay.

### Khổ giấy

Mặc định in **Letter dọc** (8.5 × 11 inch) — khổ giấy mặc định của máy in kim
Epson (LQ-310, LX-300...). Muốn đổi khổ, mở `css/in-phieu.css`, sửa ở hai chỗ:

1. Trong khối `@page` (phần `@media print`): dòng `size: Letter portrait;`
2. Ở đầu file, khối `.to-in`: `width: 216mm; min-height: 279mm;`

Các giá trị thường dùng:

| Khổ giấy | `size:` | `width` / `min-height` của `.to-in` |
|---|---|---|
| Letter dọc (mặc định) | `Letter portrait` | `216mm` / `279mm` |
| A4 dọc | `A4 portrait` | `210mm` / `297mm` |
| A5 dọc (nửa tờ A4) | `A5 portrait` | `148mm` / `210mm` |
| A4 ngang | `A4 landscape` | `297mm` / `210mm` |

Máy in kim: đặt khổ giấy trong Driver máy in là **Letter**, lề **None** hoặc
**Minimum**. Nếu để lề mặc định, máy có thể đẩy nội dung sang trang thứ hai.

### Phiếu đã hủy

In ra có chữ **ĐÃ HỦY** mờ chéo tờ phiếu và một khung ghi lý do hủy.
Số liệu vẫn đọc được để đối chiếu.

### Hai điều nên kiểm tra một lần trước khi dùng thật

1. In thử một phiếu trên máy in thật, xem dòng kẻ và cỡ chữ có vừa khổ giấy không.
2. Mở `css/in-phieu.css` nếu cần đổi logo, khổ giấy hoặc thêm dòng địa chỉ công ty.

---

# GIAI ĐOẠN F — ĐƠN HÀNG

Đơn hàng là kế hoạch giao bê tông, đứng trước phiếu. Một đơn hàng có thể có
nhiều phiếu. Đơn sửa được; phiếu đã in thì không.

**Trước khi dùng: chạy `sql/09-don-hang.sql`** trong Supabase SQL Editor, giống
các file SQL khác. Sau đó tải lại trang web.

### Hai mục đơn hàng

Thanh menu có thêm mục **Đơn hàng**. Trang chia hai tab:

| Mục | Ai lập | Dùng để làm gì |
|---|---|---|
| **Đơn hàng chính** | Kế toán, điều độ, quản trị viên | Đơn gốc đã thỏa thuận với khách |
| **Đơn hàng phát sinh** | Điều độ, quản trị viên | Phần tăng thêm trong lúc thi công |

Kế toán **không** tạo được đơn phát sinh. Quyền này chặn ở database, không chỉ
ẩn nút trên giao diện.

### Tạo đơn hàng

1. Chọn tab **Đơn hàng chính** hoặc **Đơn hàng phát sinh**.
2. Bấm **+ Tạo đơn hàng**.
3. Chọn **Tên công ty** trong danh sách. Tên công ty được tạo ở trang **Công ty**
   (mục dưới). Không thấy tên thì nhờ quản trị viên hoặc điều độ thêm trước.
4. Gõ **Công trình**: chọn một gợi ý có sẵn, hoặc gõ tên mới cho đơn này.
   Tên mới được tự thêm vào danh mục công trình.
5. Sửa **Địa chỉ công trình** nếu lần này giao chỗ khác. Ô tự điền theo công trình
   có sẵn, nhưng luôn sửa được.
6. Chọn mác — mã mác, độ sụt, đơn vị tự điền.
7. Nhập **ngày giao** và **khối lượng đặt**, bấm **Lưu đơn hàng**.

Số đơn do hệ thống cấp: `DH0001` cho đơn chính, `PS0001` cho đơn phát sinh.
Không nhập tay, không trùng số.

### Tạo bản sao từ đơn chính sang đơn phát sinh

1. Ở tab **Đơn hàng chính**, tìm dòng đơn cần sao chép.
2. Bấm **Tạo đơn phát sinh**.
3. Đọc hộp thoại rồi bấm **Tạo bản sao**.

Hệ thống tạo một đơn phát sinh mới: giữ nguyên khách hàng, công trình, địa điểm,
hạng mục, mác và khối lượng; có **số đơn riêng**; tự mở tab Đơn hàng phát sinh.
Bấm **Sửa** để chỉnh khối lượng cho đúng thực tế.

### Cấp hàng trong đơn hàng

**Trước khi dùng: chạy `sql/10-phieu-don-hang.sql`.** Thiếu bước này thì khi lưu
phiếu, database báo lỗi vì chưa có cột nối.

Cấp hàng nằm ngay trong trang Đơn hàng. Không còn mục **Cấp hàng** riêng trên menu.

1. Ở trang **Đơn hàng**, bấm **số đơn** hoặc **tên công ty** trong dòng đơn,
   hoặc bấm nút **Cấp hàng**. Khu cấp hàng mở ra ngay dưới form đơn.
2. Khu cấp hàng điền sẵn từ đơn: công ty, công trình, địa chỉ, hạng mục, mã mác,
   độ sụt, đơn vị và ngày giao. Đơn đặt bao nhiêu, đã cấp bao nhiêu, còn bao nhiêu
   hiện ngay dưới ô lượng xuất.
3. Nhập **lượng xuất** của chuyến này, chọn tài xế và xe, nhập giờ và ký.
   Ô **Số km chuyến** tự điền theo "Số km" khai báo trong danh mục công trình
   (Quản trị → Danh mục → Công trình). Chuyến đi đường khác thì sửa trực tiếp;
   số km này dùng để tổng hợp ở trang Dữ liệu chuyến.
   Ô **BTTD chuyến (m3)** tự điền theo "BTTD (m3)" khai trong đơn hàng, và có
   thể sửa theo từng tài xế; BTTD này cộng dồn vào **Tổng hợp theo tài xế** ở
   trang Báo cáo và trang Dữ liệu chuyến.
   Ô **Loại chuyến** KHÔNG phải chọn tay — hệ thống tự tính theo xe + lượng
   xuất: xe bồn 10 m3 chở ≥ 6 m3 là chuyến lớn, xe 8 m3 chở ≥ 3 m3 là
   chuyến lớn, còn lại là chuyến nhỏ.
   Muốn tự tính được, khai **Dung tích thùng (m3)** cho từng xe ở
   Quản trị → Danh mục → Xe (10 hoặc 8). Phiếu đã lưu giữ bản ghi lúc cấp,
   đổi dung tích về sau không làm thay đổi phiếu cũ.
4. Bấm **Lưu phiếu**. Số phiếu do máy tự cấp, giống trang cấp hàng cũ.
5. Khu cấp hàng chỉ hiện bảng **Phiếu đã cấp cho đơn này** (kèm tổng đã cấp). Mỗi phiếu
   có các nút: **Sửa phiếu**, **Sao chép**, **In**; quản trị viên có thêm **Xóa phiếu**.
   - **Sửa phiếu**: mở form với dữ liệu phiếu đó để chỉnh rồi lưu. Điều độ sửa được
     phiếu nháp; quản trị viên sửa được cả phiếu đã cấp và phiếu đã hủy.
   - **Xóa phiếu** (chỉ quản trị viên): xóa hẳn phiếu sau khi xác nhận. Lịch sử thao tác
     vẫn giữ bản ghi cũ.
   - **Sao chép**: mở form lập phiếu mới đã điền sẵn tài xế, xe, niêm chì của phiếu đó;
     lượng xuất gợi ý bằng phần còn lại của đơn. Lưu xong, phiếu mới cộng dồn vào tổng.
   - Nút **+** ở đầu khu cấp hàng mở form lập phiếu trống cho đơn.

### Cài chữ ký (trang Quản trị)

Chữ ký người điều hành được cài **một lần** cho mỗi máy: mở **Quản trị → Chữ ký**,
ký vào khung rồi bấm **Lưu**. Form cấp hàng tự lấy chữ ký đã cài, không bắt ký lại
mỗi phiếu. Sửa phiếu đã có chữ ký thì giữ nguyên chữ ký cũ.

Phiếu vẫn lưu bản chụp riêng của mình. Nhờ vậy sửa hay hủy đơn hàng về sau
**không** làm thay đổi phiếu đã in. Phiếu chờ gửi vẫn được giữ trên máy và tự
gửi khi có mạng, như trước.

### Trang Công ty

Tên công ty khách hàng được tạo ở trang **Công ty** trên thanh menu.
Chỉ quản trị viên và điều độ vào được trang này.

1. Bấm **+ Thêm công ty**.
2. Nhập **Tên công ty** (bắt buộc). Mã, địa chỉ và điện thoại không bắt buộc.
3. Bấm **Lưu**. Tên mới hiện ngay trong ô chọn ở trang Đơn hàng.

Sửa tên một lần là mọi đơn mới thấy tên mới. Đơn và phiếu cũ vẫn giữ tên đã dùng.
Không dùng nữa thì bấm **Ngừng dùng**. Quản trị viên có thêm nút **Xóa công ty**; đơn và phiếu cũ vẫn giữ tên đã lưu.

Quản trị viên cũng có nút **Xóa** ở từng mục trong **Quản trị → Danh mục** (khách hàng, công trình, mác bê tông, tài xế, xe).

### Sửa và hủy đơn

- **Sửa**: chỉ đơn còn trạng thái **Mới**. Số đơn và loại đơn không đổi được.
- **Hủy đơn**: bắt buộc nhập lý do. Đơn không bị xóa và không còn hiện trong danh
  sách đơn; đơn chuyển sang mục **Lịch sử thao tác** (trang Quản trị) để còn truy vết.
- **Khôi phục đơn hủy**: trong **Lịch sử thao tác**, đơn còn đang hủy có nút **Khôi phục**,
  bấm vào và xác nhận để đơn trở về trạng thái **Mới** như ban đầu.
- **Xóa đơn** (chỉ quản trị viên): xóa hẳn đơn sau khi xác nhận. Phiếu đã cấp vẫn giữ
  nguyên nhưng không còn gắn với đơn. Đơn đã hủy cũng xóa được ngay trong **Lịch sử thao tác**.
- **Xóa tài khoản** (chỉ quản trị viên): xóa hẳn tài khoản trong **Quản trị → Tài khoản**.
  Không tự xóa được tài khoản của chính mình và phải còn ít nhất một quản trị viên đang dùng.
  Quản trị viên cũng sửa được họ tên của tài khoản.
- Mọi thao tác lập, sửa, hủy, khôi phục, xóa — và các thao tác trên trang — đều được
  ghi tự động trong **Lịch sử thao tác**.

### Ai thấy gì

| Vai trò | Đơn hàng chính | Đơn hàng phát sinh |
|---|---|---|
| Quản trị viên | Tạo, sửa, hủy, sao chép, xóa | Tạo, sửa, hủy, xóa |
| Điều độ | Tạo, sửa, hủy, sao chép | Tạo, sửa, hủy |
| Kế toán | Tạo, sửa, hủy; không sao chép | Không thấy nút tạo |
| Tài xế | Không vào được mục Đơn hàng | Không vào được mục Đơn hàng |

---

## Đã đủ 6 giai đoạn

A (cơ sở dữ liệu), B (đăng nhập và phân quyền), C (cấp hàng), D (báo cáo),
E (in phiếu), F (đơn hàng). Còn việc của bạn là dùng thử và báo lại chỗ nào
chưa khớp với cách làm thật của công ty.

---

## Ghi chú kỹ thuật — những quyết định bạn nên biết

**Vì sao `cong_don` không nằm trong bảng `phieu`.**
Nếu lưu cột này, mỗi lần sửa một phiếu cũ bạn phải tính lại toàn bộ phiếu phía sau nó. Quên một lần là báo cáo sai vĩnh viễn. Để nó trong view thì Postgres tính lại mỗi lần đọc, luôn đúng, và trang cấp hàng, báo cáo, bản in dùng chung một phép tính duy nhất.

**Vì sao phiếu chỉ quản trị viên được xóa.**
Phiếu đã in và giao cho khách là chứng từ. Cách xử lý thông thường là đánh dấu `trang_thai = 'huy'` kèm lý do — bản in sẽ có chữ ĐÃ HỦY mờ chéo, và lũy kế tự loại nó ra. Khi thật sự cần (phiếu lập nhầm), quản trị viên có nút **Xóa phiếu**; thao tác xóa vẫn được ghi trong lịch sử.

**Vì sao có cả RLS lẫn trigger chặn quyền.**
RLS chỉ chặn được theo *dòng* ("tài xế không thấy phiếu người khác"). Nó không chặn được theo *cột* ("tài xế không được đổi lượng xuất"). Trigger `fn_kiem_tra_quyen_sua_phieu` làm việc thứ hai. Thiếu một trong hai là hở.

**Vì sao `so_phieu` có mã máy.**
Số phiếu chỉ là `A0012` — một chữ cái mã máy, bốn chữ số thứ tự. Chữ `A` do quản trị viên gán riêng cho từng máy cấp hàng ở trang quản trị (máy 1 là `A`, máy 2 là `B`, máy dự phòng là `C`...). Bộ đếm **không reset theo ngày**, chỉ tăng mãi, nên cùng một máy không bao giờ lặp số dù qua năm mới. Hai máy khác mã thì không thể trùng. Nhờ vậy cấp hàng offline vẫn có số ngay, in được ngay, không phải chờ mạng.

Điều kiện duy nhất: **không gán cùng một chữ cho hai máy.** Nếu lỡ gán trùng, lúc đẩy lên Supabase sẽ báo trùng số và app tự nhảy sang số kế tiếp — phiếu không mất, nhưng số bị nhảy cóc. Gán đúng ngay từ đầu thì không bao giờ gặp.

**Chữ ký trên phiếu.**
Chỉ có **một** chữ ký điện tử: của **NGƯỜI ĐIỀU HÀNH**, vẽ tay trên canvas và lưu vào cột `chu_ky_nguoi_dieu_hanh`. Bản in đặt ảnh chữ ký này vào ô `NGƯỜI ĐIỀU HÀNH`. Hai ô `ĐẠI DIỆN BÊN GIAO` và `ĐẠI DIỆN BÊN NHẬN` để trống cho ký tay trên giấy. Tài xế **không ký** trên phiếu — tài xế chỉ bổ sung giờ đến, giờ xả bơm, giờ chấm dứt.
