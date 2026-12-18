# =====================================================================
# sql/27-bao-sua-phiieu-can.sql
# SỬA RÀNG BUỘC PHIẾU CÂN: MỖI PHIẾU MỘT LẦN CÂN
#
# VẤN ĐỀ:
#   sql/25 khóa unique theo (don_hang_id, phieu_id) và sql/26 đã bỏ
#   ràng buộc đó. Nếu database của bạn đang còn ràng buộc cũ, một đơn
#   giao nhiều chuyến sẽ chỉ chuyến đầu tiên cân được.
#
#   Đúng ra mỗi PHIẾU (mỗi chuyến) chỉ cân MỘT lần — khóa theo
#   phieu_id.
#
# CÁCH CHẠY: mở Supabase SQL Editor, dán toàn bộ file, Run.
# Chạy lại nhiều lần không sao (có if not exists).
# =====================================================================

-- Bỏ ràng buộc unique cũ theo (don_hang_id, phieu_id), nếu còn
do $$
declare
  r record;
begin
  for r in
    select con.conname
    from pg_constraint con
    join pg_attribute a  on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
    where con.conrelid = 'public.can_xe'::regclass
      and con.contype = 'u'
      and a.attname in ('don_hang_id', 'phieu_id')
  loop
    execute format('alter table public.can_xe drop constraint %I', r.conname);
    raise notice 'Đã bỏ ràng buộc unique cũ: %', r.conname;
  end loop;
end $$;

-- Khóa unique theo từng phiếu: mỗi chuyến cân đúng một lần
create unique index if not exists can_xe_phieu_id_key
  on public.can_xe (phieu_id)
  where phieu_id is not null;

comment on index public.can_xe_phieu_id_key is
  'Mỗi phiếu (chuyến) chỉ có một phiếu cân. Đơn nhiều chuyến vẫn cân được.';

-- =====================================================================
-- KIỂM TRA SAU KHI CHẠY:
--   select indexname from pg_indexes where tablename = 'can_xe';
-- thấy can_xe_phieu_id_key là được.
-- =====================================================================