-- =====================================================================
-- sql/33-bot-zalo-tra-cuu-xe.sql
-- HÀM TRA CỨU NHANH XE THEO BIỂN SỐ CHO BOT ZALO
--
-- Chạy MỘT LẦN trong Supabase SQL Editor (dán toàn bộ rồi Run).
-- Idempotent: chạy lại nhiều lần không sao.
--
-- Hàm trả về đúng nhóm số liệu của trang Dữ liệu chuyến cho một xe:
--   - Tổng chuyến, chuyến lớn, chuyến nhỏ
--   - Tổng km, tổng BTTD
--   - Không tính phiếu đã hủy (giống trang Dữ liệu chuyến)
--   - Chỉ trả số liệu tổng hợp, không trả khách hàng / công trình / phiếu chi tiết.
--
-- Hàm được cấp quyền gọi cho role anon để bot Zalo (Node) đọc bằng
-- publishable key của ứng dụng. Đây là hàm duy nhất được cấp cho anon;
-- file sql/32-kiem-tra-bao-mat.sql sẽ thấy 1 dòng ở mục 2b — có chủ đích.
-- =====================================================================

create or replace function public.thong_ke_xe_zalo(p_bien_so text)
returns table (
  bien_so text,
  ma_xe text,
  tong_chuyen bigint,
  chuyen_lon bigint,
  chuyen_nho bigint,
  tong_km double precision,
  so_chuyen_chua_km bigint,
  tong_bttd double precision
)
language sql
stable
security definer
set search_path = public
as $$
  with chuan as (
    select upper(
      regexp_replace(
        translate(coalesce(left(p_bien_so, 40), ''), 'Đđ', 'DD'),
        '[^0-9A-Za-z]',
        '',
        'g'
      )
    ) as khoa
  ),
  dong as (
    select
      p.trang_thai,
      p.loai_chuyen,
      p.so_km,
      p.bttd,
      coalesce(
        nullif(btrim(x.bien_so), ''),
        nullif(btrim(p.so_xe), '')
      ) as bien_so_hien,
      nullif(btrim(x.ma), '') as ma_xe_hien
    from public.phieu p
    left join public.xe x on x.id = p.xe_id
  )
  select
    coalesce(max(d.bien_so_hien), '') as bien_so,
    coalesce(max(d.ma_xe_hien), '') as ma_xe,
    count(*) filter (where d.trang_thai is distinct from 'huy')::bigint as tong_chuyen,
    count(*) filter (where d.trang_thai is distinct from 'huy' and d.loai_chuyen = 'lon')::bigint as chuyen_lon,
    count(*) filter (where d.trang_thai is distinct from 'huy' and d.loai_chuyen = 'nho')::bigint as chuyen_nho,
    coalesce(sum(d.so_km) filter (where d.trang_thai is distinct from 'huy'), 0)::double precision as tong_km,
    count(*) filter (where d.trang_thai is distinct from 'huy' and d.so_km is null)::bigint as so_chuyen_chua_km,
    coalesce(sum(d.bttd) filter (where d.trang_thai is distinct from 'huy'), 0)::double precision as tong_bttd
  from dong d
  join chuan c on true
  where c.khoa <> ''
    and upper(
      regexp_replace(
        translate(coalesce(d.bien_so_hien, ''), 'Đđ', 'DD'),
        '[^0-9A-Za-z]',
        '',
        'g'
      )
    ) = c.khoa
  group by c.khoa;
$$;

revoke all on function public.thong_ke_xe_zalo(text) from public;
grant usage on schema public to anon;
grant execute on function public.thong_ke_xe_zalo(text) to anon, authenticated;

comment on function public.thong_ke_xe_zalo(text) is
  'Bot Zalo tra cứu tổng chuyến, lớn, nhỏ, km, BTTD theo biển số xe (cùng số liệu trang Dữ liệu chuyến, không tính phiếu hủy).';

-- Kiểm tra nhanh sau khi chạy (bỏ dấu -- và chạy thử):
-- select * from public.thong_ke_xe_zalo('51M-93245');
