-- =====================================================================
-- sql/27-bao-sua-phiieu-can.sql
-- SỬA RÀNG BUỘC PHIẾU CÂN: MỖI PHIẾU MỘT LẦN CÂN
--
-- VẤN ĐỀ:
--   sql/25 khóa unique theo (don_hang_id, phieu_id). Nếu database của
--   bạn đang còn ràng buộc đó, một đơn giao nhiều chuyến sẽ chỉ chuyến
--   đầu tiên cân được.
--
--   Đúng ra mỗi PHIẾU (mỗi chuyến) chỉ cân MỘT lần — khóa theo
--   phieu_id.
--
-- CÁCH CHẠY: mở Supabase SQL Editor, dán toàn bộ file, Run.
-- Chạy lại nhiều lần không sao (có if exists / if not exists).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Bỏ ràng buộc unique cũ theo (don_hang_id, phieu_id), nếu còn
-- ---------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select distinct con.conname
    from pg_constraint con
    where con.conrelid = 'public.can_xe'::regclass
      and con.contype in ('u', 'p')
      and (
        select count(*)
        from unnest(con.conkey) k
        join pg_attribute a on a.attnum = k
        where a.attname in ('don_hang_id', 'phieu_id')
      ) >= 2
  loop
    execute format('alter table public.can_xe drop constraint %I', r.conname);
    raise notice 'Da bo rang buoc cu: %', r.conname;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 2. Khóa unique theo từng phiếu: mỗi chuyến cân đúng một lần
--    (bỏ qua các phiếu chưa gắn vào chuyến — phieu_id null)
-- ---------------------------------------------------------------------
create unique index if not exists can_xe_phieu_id_key
  on public.can_xe (phieu_id)
  where phieu_id is not null;

comment on index public.can_xe_phieu_id_key is
  'Moi phieu (chuyen) chi co mot phieu can. Don nhieu chuyen van can duoc.';

-- ---------------------------------------------------------------------
-- 3. KIỂM TRA SAU KHI CHẠY — dán 2 câu này và Run:
--
--    select indexname from pg_indexes where tablename = 'can_xe';
--    thấy can_xe_phieu_id_key là được.
--
--    select conname, pg_get_constraintdef(oid)
--    from pg_constraint where conrelid = 'public.can_xe'::regclass;
--    không còn ràng buộc nào chứa cả don_hang_id lẫn phieu_id.
-- ---------------------------------------------------------------------