-- =====================================================================
-- sql/14-chuyen-lon-nho.sql
-- Chuyến LỚN / NHỎ tính TỰ ĐỘNG theo xe + lượng xuất, không chọn tay:
--
--   xe.cong_suat_m3  — dung tích thùng xe bồn (m3), ví dụ 10 hoặc 8.
--
--   Quy tắc (theo đúng yêu cầu):
--     xe 10 m3 : lượng xuất >= 6 m3  -> chuyến LỚN, còn lại là NHỎ
--     xe  8 m3 : lượng xuất >= 3 m3  -> chuyến LỚN, còn lại là NHỎ
--     xe khác  — hoặc thiếu dung tích — thì chưa phân loại.
--
--   loai_chuyen trên phiếu chỉ còn là BẢN GHI lúc cấp hàng (tự tính),
--   cột loai_chuyen_mac_dinh trên công trình KHÔNG dùng nữa.
--
-- CHẠY MỘT LẦN trong Supabase SQL Editor. Chạy lại nhiều lần không sao.
-- =====================================================================

-- ---------- 1. Dung tích thùng xe bồn (m3) ----------
alter table if exists public.xe
  add column if not exists cong_suat_m3 numeric(5, 2)
  check (cong_suat_m3 is null or (cong_suat_m3 > 0 and cong_suat_m3 <= 100));

comment on column public.xe.cong_suat_m3 is
  'Dung tích thùng xe bồn (m3), ví dụ 10 hoặc 8. Dùng tính chuyến lớn/nhỏ.';

-- ---------- 2. Loại chuyến trên phiếu: bản ghi tự tính ----------
alter table if exists public.phieu
  add column if not exists loai_chuyen text
  check (loai_chuyen in ('lon', 'nho'));

comment on column public.phieu.loai_chuyen is
  'Chuyến lớn/nhỏ TỰ TÍNH theo xe + lượng xuất lúc cấp hàng (xem quy tắc trong file 14).';

create index if not exists idx_phieu_loai_chuyen
  on public.phieu (loai_chuyen)
  where loai_chuyen is not null;

-- ---------- 3. Bỏ cột "loại chuyến mặc định" của công trình (nếu đã chạy bản cũ) ----------
alter table if exists public.cong_trinh
  drop column if exists loai_chuyen_mac_dinh;

-- ---------- 4. Tạo lại view v_phieu để thấy cột loai_chuyen ----------
-- View dùng `select p.*` nên danh sách cột bị chốt lúc tạo view. Sau khi
-- thêm cột, phải drop và tạo lại view thì trang Báo cáo (đọc v_phieu) mới
-- thấy cột loai_chuyen. Không view nào khác phụ thuộc v_phieu.
drop view if exists public.v_phieu;

create view public.v_phieu
with (security_invoker = true)   -- RLS của bảng phieu vẫn có hiệu lực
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
  'Phiếu kèm cột cong_don (lũy kế theo công trình + mác bê tông, không tính phiếu hủy). Nguồn duy nhất cho trang cấp hàng, báo cáo và bản in.';

grant select on public.v_phieu to authenticated;
revoke all on public.v_phieu from anon;

-- ---------- 5. Gắn lại loại chuyến cho các phiếu CŨ (theo xe + lượng xuất) ----------
-- Chỉ ghi phiếu chưa có loai_chuyen; phiếu đã có (bản ghi lúc cấp) giữ nguyên.
-- Xe nào chưa khai dung tích (cong_suat_m3 null) thì bỏ qua, không đoán.
update public.phieu p
set loai_chuyen = case
      when x.cong_suat_m3 >= 9.5 and p.luong_xuat >= 6 then 'lon'
      when x.cong_suat_m3 < 9.5 and p.luong_xuat >= 3 then 'lon'
      else 'nho'
    end
from public.xe x
where p.xe_id = x.id
  and p.loai_chuyen is null
  and x.cong_suat_m3 is not null;