-- =====================================================================
-- 21-khoi-phuc-don.sql
-- XÓA ĐƠN GIỜ LÀ "KHÔNG XÓA": thêm trạng thái 'xoa' để khôi phục được.
--
-- Chạy SAU 12-quyen-xoa-admin.sql.
-- Cách chạy: Supabase Dashboard -> SQL Editor -> New query -> dán -> Run.
-- Kỳ vọng: "Success. No rows returned".
--
-- VÌ SAO CẦN:
--   Trước đây "Xóa đơn" xóa HẲN khỏi database — sai thì hết cách cứu.
--   Nay "Xóa đơn" chỉ đánh dấu trang_thai = 'xoa': đơn biến khỏi danh
--   sách làm việc, hiện trong Lịch sử thao tác kèm nút "Khôi phục đơn".
--   Phiếu của đơn vẫn còn nguyên, khôi phục là đơn + phiếu về như cũ.
--   Muốn xóa hẳn thật thì dùng lệnh SQL riêng (xem cuối file).
-- =====================================================================

-- 1. Cho phép trạng thái mới 'xoa' bên cạnh 'moi' và 'huy'.
alter table public.don_hang drop constraint if exists don_hang_trang_thai_check;
alter table public.don_hang
  add constraint don_hang_trang_thai_check
  check (trang_thai in ('moi', 'huy', 'xoa'));

-- ---------------------------------------------------------------------
-- NẾU SAU NÀY MUỐN XÓA HẲN MỘT ĐƠN (và phiếu của nó) THẬT:
--   delete from public.phieu where don_hang_id = (
--     select id from public.don_hang where so_don = 'DH0000');
--   delete from public.don_hang where so_don = 'DH0000';
-- (chỉ chạy trong SQL Editor khi thật sự chắc chắn)
-- ---------------------------------------------------------------------