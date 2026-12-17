-- =====================================================================
-- 08-sua-quyen-view.sql
-- Cấp quyền đọc các VIEW cho người đã đăng nhập.
--
-- Chạy SAU 07-tao-tai-khoan.sql. Chạy lại nhiều lần cũng không sao.
--
-- VÌ SAO CẦN FILE NÀY:
--   File 05-rls.sql cấp quyền bằng câu:
--       grant select on all tables in schema public to authenticated;
--   Câu đó chỉ áp dụng cho những bảng/view TỒN TẠI LÚC NÓ CHẠY.
--   Nếu bạn chạy 05 trước 03 (hoặc chạy lại 03 sau khi đã chạy 05),
--   các view v_phieu, v_tong_hop_* không có quyền cho authenticated.
--
--   Triệu chứng: đăng nhập được, đọc được danh mục, nhưng trang cấp hàng
--   và báo cáo báo lỗi "permission denied for view v_phieu".
--   Lỗi này rất dễ bị hiểu nhầm là lỗi RLS.
--
--   File này cấp quyền tường minh cho từng view, không phụ thuộc thứ tự.
--
-- GHI CHÚ: các view đã được khai báo security_invoker = true trong
-- 03-views.sql, nên RLS trên bảng gốc vẫn có hiệu lực — tài xế đọc
-- v_phieu chỉ thấy phiếu của mình. Không cần sửa gì thêm ở phần đó.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Cấp quyền đọc view cho người đã đăng nhập
-- ---------------------------------------------------------------------
grant usage on schema public to authenticated;

grant select on public.v_phieu                    to authenticated;
grant select on public.v_tong_hop_cong_trinh_mac  to authenticated;
grant select on public.v_tong_hop_tai_xe          to authenticated;
grant select on public.v_tong_hop_theo_ngay       to authenticated;

-- anon không được đọc gì cả. Nhắc lại cho chắc, phòng khi có file nào
-- lỡ cấp quyền rộng.
revoke all on public.v_phieu                    from anon;
revoke all on public.v_tong_hop_cong_trinh_mac  from anon;
revoke all on public.v_tong_hop_tai_xe          from anon;
revoke all on public.v_tong_hop_theo_ngay       from anon;

-- ---------------------------------------------------------------------
-- 2. KIỂM TRA
-- ---------------------------------------------------------------------

-- Câu 1: authenticated phải có quyền SELECT trên cả 4 view
select
  table_name,
  string_agg(privilege_type, ', ' order by privilege_type) as quyen
from information_schema.role_table_grants
where grantee = 'authenticated'
  and table_schema = 'public'
  and table_name like 'v\_%'
group by table_name
order by table_name;

-- Kỳ vọng: 4 dòng, cột quyen = SELECT

-- Câu 2: cả 4 view phải chạy bằng quyền người đọc (RLS có hiệu lực)
select
  c.relname     as view,
  c.reloptions  as tuy_chon
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'v_phieu', 'v_tong_hop_cong_trinh_mac',
    'v_tong_hop_tai_xe', 'v_tong_hop_theo_ngay'
  )
order by c.relname;

-- Kỳ vọng: 4 dòng, cột tuy_chon chứa security_invoker=true
