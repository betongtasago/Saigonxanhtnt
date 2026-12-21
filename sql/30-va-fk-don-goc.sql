-- =====================================================================
-- sql/30-va-fk-don-goc.sql  (ban 2 - don gian hoa cu phap)
-- VÁ KHOÁ NGOẠI DON_GOC_ID BỊ THIẾU TRÊN DATABASE
--
-- Chay: Supabase Dashboard -> SQL Editor -> dan toan bo -> Run.
-- Script idempotent: chay lai nhieu lan khong sao.
-- =====================================================================

-- 1. Don du lieu mo co: don_goc_id tro toi id khong con ton tai
--    -> set null, ghi chu vao ghi_chu.
update public.don_hang
set don_goc_id = null,
    ghi_chu = '[he thong 30: don goc ' || coalesce(don_goc_so, '?') ||
               ' khong con ton tai - da go lien ket ngay 2026-12-21]'
where don_goc_id is not null
  and not exists (
    select 1 from public.don_hang g where g.id = public.don_hang.don_goc_id
  );

-- 2. Bat lai rang buoc khoa ngoai dung khai bao trong sql/09.
alter table public.don_hang
  drop constraint if exists don_hang_don_goc_id_fkey;

alter table public.don_hang
  add constraint don_hang_don_goc_id_fkey
  foreign key (don_goc_id) references public.don_hang (id)
  on delete set null;

-- 3. Tu kiem tra sau khi va - chay tung cau neu muon xem ket qua:
--
--    - Cau a: phai ra 0, tuc khong con dong mo co nao:
-- select count(*) from public.don_hang d
-- where d.don_goc_id is not null
--   and not exists
--     (select 1 from public.don_hang g where g.id = d.don_goc_id);
--
--    - Cau b: phai thay don_hang_don_goc_id_fkey trong danh sach FK:
-- select conname from pg_constraint
-- where conrelid = 'public.don_hang'::regclass
--   and contype = 'f';