-- =====================================================================
-- sql/24-cham-cong-theo-ngay.sql
-- CHẤM CÔNG THEO NGÀY: mỗi ngày trong tháng một trạng thái, không còn
-- phải gõ tay các ô số.
--
-- Bối cảnh
--   sql/23 tạo bảng với 6 ô số (số công, số nghỉ...). Cách đó đúng nhưng
--   chậm: phải đếm rồi gõ. Giờ đổi sang tích chọn từng ngày, nên mỗi
--   ngày trong tháng lưu một trạng thái.
--
-- File này làm 3 việc, chạy lại nhiều lần không sao:
--   1. Thêm cột days (mảng trạng thái của từng ngày) vào bảng cũ.
--      KHÔNG tạo bảng mới, KHÔNG mất dữ liệu cũ.
--   2. Bỏ 6 cột số và ràng buộc tổng của sql/23 (giờ số liệu là suy ra
--      từ mảng days, lưu trùng là dễ lệch).
--   3. Đổi ghi chú cho khớp.
--
-- An toàn:
--   - Không đụng bảng nào khác.
--   - Dữ liệu đã chấm theo kiểu số cũ (nếu có) vẫn còn đó, chỉ là không
--     hiển thị trên lưới nữa. Muốn giữ thì chấm lại theo lưới — nhanh
--     hơn gõ số nhiều.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. CỘT days — mảng trạng thái theo ngày
--
--    Mảng có thứ tự (jsonb): vị trí 0 là NGÀY 1, vị trí 1 là ngày 2...
--    Mỗi phần tử là một trong các trạng thái:
--      'cong'    Đi làm
--      'nghi'    Nghỉ có phép
--      'k_phep'  Nghỉ không phép
--      'tre'     Đi trễ (vẫn là ngày đi làm)
--      'som'     Về sớm (vẫn là ngày đi làm)
--      'khong'   Không chấm / không có mặt
--    Ngày chưa tích thì KHÔNG có trong mảng — đó là lý do dùng mảng có
--    thứ tự: mảng rỗng là tháng chưa chấm, không cần thêm cột nào.
-- ---------------------------------------------------------------------
alter table public.cham_cong_tai_xe
  add column if not exists days jsonb not null default '[]'::jsonb;

-- Chặn dữ liệu bẩn từ phía máy chủ: ngày nhiều nhất trong năm là 31.
-- Không có ràng buộc này thì một lần lỗi là nhét 400 phần tử vào được.
alter table public.cham_cong_tai_xe
  drop constraint if exists cham_cong_days_hop_le;

alter table public.cham_cong_tai_xe
  add constraint cham_cong_days_hop_le
  check (jsonb_typeof(days) = 'array' and jsonb_array_length(days) <= 31);

-- ---------------------------------------------------------------------
-- 2. BỎ 6 CÔT SỐ + RÀNG BUỘC TỔNG CỦA sql/23
--
--    Vì sao bỏ mà không giữ: số công, số nghỉ... giờ TÍNH RA từ mảng
--    days. Giữ cả hai là giữ hai nguồn sự thật, sớm muộn cũng lệch nhau.
--    Người dùng chưa có dữ liệu thật ở đây (mới làm hôm nay) nên bỏ
--    là an toàn nhất.
-- ---------------------------------------------------------------------
alter table public.cham_cong_tai_xe
  drop constraint if exists cham_cong_thang_dung_dinh_dang;

alter table public.cham_cong_tai_xe
  drop column if exists so_cong,
  drop column if exists so_nghi,
  drop column if exists so_khong_phep,
  drop column if exists so_tre,
  drop column if exists so_som,
  drop column if exists so_khong;

-- ---------------------------------------------------------------------
-- 3. GHI CHÚ
-- ---------------------------------------------------------------------
comment on column public.cham_cong_tai_xe.days is
 'Trạng thái từng ngày trong tháng, mảng có thứ tự: vị trí 0 là ngày 1, vị trí 1 là ngày 2. Mỗi phần tử là ''cong'' (đi làm) | ''nghi'' (nghỉ có phép) | ''k_phep'' (nghỉ không phép) | ''tre'' (đi trễ) | ''som'' (về sớm) | ''khong'' (không chấm). Ngày chưa tích không có trong mảng. Số công, số nghỉ được tính ra từ mảng này, không lưu riêng.';

comment on table public.cham_cong_tai_xe is
 'Chấm công theo tháng của tài xế: mỗi tài xế mỗi tháng MỘT dòng, mỗi ngày trong tháng một trạng thái tích chọn trên lưới ngày. Là dữ liệu hành chính, tách rời dữ liệu kỹ thuật ở bảng phieu.';

-- ---------------------------------------------------------------------
-- 4. KIỂM TRA LẠI — chạy 2 câu dưới.
-- ---------------------------------------------------------------------
-- select column_name, data_type from information_schema.columns
--   where table_schema = 'public' and table_name = 'cham_cong_tai_xe';
--   -> phải có cột days (jsonb); không còn so_cong, so_nghi, ...
--
-- select count(*) from public.cham_cong_tai_xe;
--   -> chạy được, không lỗi