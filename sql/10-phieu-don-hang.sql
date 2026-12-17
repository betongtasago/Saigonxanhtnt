-- =====================================================================
-- 10-phieu-don-hang.sql
-- NỐI PHIẾU VỚI ĐƠN HÀNG.
--
-- Chạy SAU 09-don-hang.sql.
-- Cách chạy: Supabase Dashboard -> SQL Editor -> New query -> dán -> Run.
-- Kỳ vọng: "Success. No rows returned".
--
-- Thêm một cột duy nhất vào bảng phiếu: phiếu này cấp cho đơn hàng nào.
-- Cột được phép để trống, vì:
--   * phiếu cũ lập trước khi có đơn hàng vẫn phải còn nguyên;
--   * vẫn cho lập phiếu không qua đơn (khách gọi trực tiếp).
--
-- KHÔNG chép số liệu từ đơn sang phiếu ở đây. Phiếu vẫn lưu bản chụp
-- riêng của mình (khách hàng, công trình, mác, khối lượng...). Nhờ vậy
-- sửa hay hủy đơn hàng về sau không làm thay đổi phiếu đã in.
-- =====================================================================

alter table public.phieu
  add column if not exists don_hang_id uuid
  references public.don_hang(id) on delete set null;

comment on column public.phieu.don_hang_id
  is 'Đơn hàng mà phiếu này cấp cho (có thể trống). Số liệu trên phiếu vẫn là bản chụp riêng';

create index if not exists idx_phieu_don_hang
  on public.phieu (don_hang_id);

-- =====================================================================
-- KIỂM TRA NHANH
-- =====================================================================
-- select column_name, data_type, is_nullable
--   from information_schema.columns
--   where table_name = 'phieu' and column_name = 'don_hang_id';
--   -> 1 dòng, is_nullable = YES
--
-- select count(*) from public.phieu where don_hang_id is not null;
--   -> số phiếu đã nối với đơn hàng
