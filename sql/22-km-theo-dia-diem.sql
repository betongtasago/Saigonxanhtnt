-- =====================================================================
-- 22 — Số km theo ĐỊA CHỈ công trình, không theo công ty
-- ---------------------------------------------------------------------
-- Bối cảnh
--   Một công ty (khách hàng) có thể đổ bê tông ở nhiều công trình, mỗi
--   công trình một địa chỉ và một số km từ nhà máy khác nhau. Số km vì
--   thế phải gắn với công trình + địa chỉ, không được lấy theo công ty.
--
-- File này làm đúng một việc:
--   Bỏ ràng buộc "tên công trình là duy nhất" (cong_trinh_ten_key).
--
-- why cần bỏ nó:
--   Ràng buộc cũ chỉ cho phép MỘT dòng duy nhất cho mỗi tên công trình.
--   Cùng một tên công trình mà hai địa chỉ đổ bê tông khác nhau (ví dụ
--   "Công trình TAM ĐÀO — đường Nguyễn Du" và "... — KCN Trảng Bàng")
--   thì không thêm vào được: database báo lỗi trùng tên. Khi đó người
--   dùng sẽ chọn lại dòng cũ và số km bị lấy theo địa chỉ sai.
--
--   Sau khi bỏ ràng buộc, mỗi địa chỉ là MỘT dòng công trình riêng, có
--   số km riêng. Trang Đơn hàng / Cấp hàng tra km theo đúng công trình
--   đang chọn nên km tự đi theo địa chỉ.
--
-- An toàn:
--   - Chỉ DROP ràng buộc, không sửa, không xoá dữ liệu nào.
--   - Chạy lại nhiều lần không sao (có "if exists").
--   - Không đụng tới đơn hàng, phiếu, tài xế, cộng dồn.
-- =====================================================================

-- ---------- 1. Bỏ ràng buộc tên công trình duy nhất ----------
alter table public.cong_trinh
  drop constraint if exists cong_trinh_ten_key;

comment on table public.cong_trinh is
  'Công trình — MỖI DÒNG LÀ MỘT ĐỊA CHỈ ĐỔ BÊ TÔNG của công ty. Cùng tên công trình nhưng địa chỉ khác thì thêm dòng mới, kèm số km riêng. Số km áp theo địa chỉ công trình, không theo công ty.';

comment on column public.cong_trinh.so_km is
  'Số km từ nhà máy tới ĐỊA CHỈ công trình này. Phiếu tự điền theo công trình đang chọn trong đơn cấp hàng; mỗi địa chỉ một số km riêng.';

-- ---------- 2. Kiểm tra lại ----------
-- Lệnh sau phải báo "khong con rang buoc ten duy nhat" nếu thành công.
select count(*) as "con_rang_buoc_ten"
from pg_constraint
where conname = 'cong_trinh_ten_key';

-- Xem các công trình đang có, kiểm tra cùng tên khác địa chỉ:
--   select ten, dia_diem, so_km from public.cong_trinh order by ten, dia_diem;
