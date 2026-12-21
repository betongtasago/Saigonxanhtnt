-- =====================================================================
-- sql/30-va-fk-don-goc.sql
-- VÁ KHOÁ NGOẠI DON_GOC_ID BỊ THIẾU TRÊN DATABASE
--
-- Phát hiện ngày 21/12/2026 khi kiểm tra liên kết dữ liệu:
--   PS0001 và PS0002 trỏ don_goc_id về id đơn gốc DH0001 đã bị xóa hẳn,
--   nhưng FK vẫn còn nguyên giá trị chết. Thử chèn dòng mới với
--   don_goc_id là id chết vẫn THÀNH CÔNG -- chứng minh ràng buộc
--   don_hang_don_goc_id_fkey KHÔNG tồn tại trong database thật,
--   dù sql/09-don-hang.sql có khai báo:
--     don_goc_id uuid references public.don_hang(id) on delete set null
--   (nhiều khả năng database được tạo trước khi chạy sql/09, hoặc
--   sql/09 chạy lỗi một phần và không ai để ý).
--
-- Hệ quả: xóa đơn gốc không tự set null đơn phát sinh trỏ về nó --
-- tạo ra "đơn mồ côi" như PS0001/PS0002.
--
-- CÁCH CHẠY: Supabase Dashboard -> SQL Editor -> dán toàn bộ file -> Run.
-- Script idempotent: chạy lại nhiều lần không sao.
--
-- BƯỚC 1 làm SẠCH dữ liệu mồ côi hiện có trước khi bật lại ràng buộc
-- (nếu không, ADD CONSTRAINT sẽ fail vì dòng cũ vi phạm).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Dọn dữ liệu mồ côi: don_goc_id trỏ tới id không còn tồn tại
--    -> đặt về NULL và ghi chú vào ghi_chu để không mất dấu.
--    (Ghi chú: Postgres coi NULL || 'abc' là 'abc', nên không cần
--    tách trường hợp ghi_chu rỗng bằng CASE.)
-- ---------------------------------------------------------------------
update public.don_hang d
set ghi_chu = btrim(
      coalesce(d.ghi_chu, '') || char(10) ||
      '[hệ thống 30: đơn gốc ' || coalesce(d.don_goc_so, '?') ||
      ' không còn tồn tại -- đã gỡ liên kết ngày 2026-12-21]'
    ),
    don_goc_id = null
where d.don_goc_id is not null
  and not exists (
    select 1 from public.don_hang g where g.id = d.don_goc_id
  );

-- ---------------------------------------------------------------------
-- 2. Bật lại ràng buộc khoá ngoại đúng như sql/09 khai báo:
--    xóa đơn gốc -> đơn phát sinh con tự set null (không mất dòng,
--    nhưng không còn trỏ vào id chết).
-- ---------------------------------------------------------------------
alter table public.don_hang
  drop constraint if exists don_hang_don_goc_id_fkey;

alter table public.don_hang
  add constraint don_hang_don_goc_id_fkey
  foreign key (don_goc_id) references public.don_hang (id)
  on delete set null;

-- ---------------------------------------------------------------------
-- 3. Tự kiểm tra sau khi vá (chạy các câu sau nếu muốn xem kết quả):
--
--    - Không còn dòng mồ côi (phải ra 0):
--      select count(*) from public.don_hang d
--      where d.don_goc_id is not null
--        and not exists (select 1 from public.don_hang g
--                        where g.id = d.don_goc_id);
--
--    - Ràng buộc đã tồn tại (phải thấy don_hang_don_goc_id_fkey):
--       select conname from pg_constraint
--       where conrelid = 'public.don_hang'::regclass
--         and contype = 'f';
-- =====================================================================