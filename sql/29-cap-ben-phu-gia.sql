-- =====================================================================
-- sql/29-cap-ben-phu-gia.sql
-- Thêm 2 cột cho CẤP BỀN và PHỤ GIA CHỐNG THẤM vào phiếu + đơn hàng.
--
-- Cấp bền: R3 / R7 / R14 / R28 (mác cường độ ở 3, 7, 14, 28 ngày —
--           TCVN 3118:2015).
-- Phụ gia chống thấm: B4, B6, B8, B10, B12, W4, W6, W8W, W10, W12.
--
-- Đây là 2 giá trị NGƯỜI DÙNG CHỌN TAY khi lập đơn / cấp hàng (không
-- suy ra từ danh mục mác). Mã mác hiển thị sẽ tự GỘP theo quy tắc:
--     M{mac}S{độ sụt}{cấp bền}{phụ gia}
-- ví dụ: mac 200, độ sụt 10, R28, B6  ->  M200S10R28B6
--
-- Chạy file này trong Supabase SQL Editor rồi bấm Run.
-- Chạy lại nhiều lần không sao (add column if not exists).
-- =====================================================================

-- ---------- A. BẢNG PHIẾU ----------
alter table public.phieu
  add column if not exists cap_ben  text not null default '',
  add column if not exists phu_gia  text not null default '';

-- ---------- B. BẢNG ĐƠN HÀNG ----------
alter table public.don_hang
  add column if not exists cap_ben  text not null default '',
  add column if not exists phu_gia  text not null default '';

-- ---------- C. VIEW v_phieu ----------
-- View dùng `select p.*` nên phải tạo lại mới thấy cột mới (giống ghi chú
-- trong 03-views.sql). Drop rồi tạo lại, cấp quyền đọc cho người đăng nhập.
drop view if exists public.v_phieu;

create view public.v_phieu
with (security_invoker = true)
as
select
  p.*,
  case
    when p.trang_thai = 'huy' then null
    else sum(p.luong_xuat) over (
           partition by p.cong_trinh_id, p.mac_be_tong_id,
                        case when p.trang_thai = 'huy' then p.id else null end
           order by p.ngay_giao, p.created_at, p.so_thu_tu, p.id
           rows between unbounded preceding and current row
         )
  end as cong_don
from public.phieu p;

comment on view public.v_phieu is
  'Phiếu kèm cột cộng dồn (lũy kế theo công trình + mác bê tông, không tính phiếu hủy). Nguần duy nhất cho trang cấp hàng, báo cáo và bản in.';

grant select on public.v_phieu to authenticated;
revoke all on public.v_phieu from anon;

-- ---------- D. KIỂM TRA ----------
-- select cap_ben, phu_gia from public.phieu limit 5;
-- select cap_ben, phu_gia from public.don_hang limit 5;