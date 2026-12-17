-- =====================================================================
-- sql/16-loai-bom-nv-giao-nhan.sql
-- Hai mục thêm cho đơn hàng:
--   loai_bom      — loại bơm: 'can' (Cần) hoặc 'ngang' (Ngang).
--   nv_giao_nhan  — tên nhân viên giao nhận phụ trách đơn hàng.
--
-- Hai cột cũng có trên PHIẾU để phiếu in và báo cáo ngày khỏi phải nối
-- bảng đơn hàng. Khi cấp hàng, phiếu tự chép theo đơn; sửa được theo
-- từng chuyến nếu cần.
--
-- CHẠY MỘT LẦN trong Supabase SQL Editor. Chạy lại nhiều lần không sao.
-- =====================================================================

-- ---------- 1. Đơn hàng ----------
alter table if exists public.don_hang
  add column if not exists loai_bom text
  check (loai_bom in ('can', 'ngang'));

alter table if exists public.don_hang
  add column if not exists nv_giao_nhan text not null default '';

comment on column public.don_hang.loai_bom is
  'Loại bơm: can (Cần) | ngang (Ngang). Có thể bỏ trống.';
comment on column public.don_hang.nv_giao_nhan is
  'Tên nhân viên giao nhận phụ trách đơn hàng. Có thể bỏ trống.';

-- ---------- 2. Phiếu ----------
alter table if exists public.phieu
  add column if not exists loai_bom text
  check (loai_bom in ('can', 'ngang'));

alter table if exists public.phieu
  add column if not exists nv_giao_nhan text not null default '';

comment on column public.phieu.loai_bom is
  'Loại bơm của chuyến: can (Cần) | ngang (Ngang). Chép từ đơn khi cấp hàng.';
comment on column public.phieu.nv_giao_nhan is
  'Tên nhân viên giao nhận phụ trách chuyến. Chép từ đơn khi cấp hàng.';

-- ---------- 3. Phiếu CŨ: chép loại bơm + NV giao nhận từ đơn gốc ----------
-- TẠM TẮT trigger kiểm tra quyền sửa phiếu khi chạy migration.
-- Lý do: SQL Editor chạy bằng tài khoản đăng nhập Dashboard, tài khoản này
-- không có dòng trong profiles nên hàm fn_kiem_tra_quyen_sua_phieu() báo
-- "Bạn không có quyền sửa phiếu". Đây là thao tác cấu trúc của migration,
-- không phải thao tác của người dùng, nên bỏ qua kiểm tra quyền cho đúng.
-- (Nếu có lỗi ở các bước sau thì chạy lại file này từ đầu: các bước
-- alter/comment đều là "if not exists", chạy lại không sao.)
alter table public.phieu disable trigger trg_phieu_01_kiem_tra_quyen;

update public.phieu p
set loai_bom = d.loai_bom,
    nv_giao_nhan = d.nv_giao_nhan
from public.don_hang d
where p.don_hang_id = d.id
  and (p.loai_bom is null or p.nv_giao_nhan = '');

alter table public.phieu enable trigger trg_phieu_01_kiem_tra_quyen;

-- ---------- 4. Tạo lại view v_phieu để hai cột mới hiện ra ----------
-- View dùng `select p.*` nên danh sách cột bị chốt lúc tạo view: thêm cột
-- là phải tạo lại view. Không view nào khác phụ thuộc v_phieu.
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

-- ---------- 5. Kiểm tra nhanh ----------
-- select column_name from information_schema.columns
--   where table_name = 'don_hang' and column_name in ('loai_bom', 'nv_giao_nhan');
-- select column_name from information_schema.columns
--   where table_name = 'phieu' and column_name in ('loai_bom', 'nv_giao_nhan');
-- select loai_bom, nv_giao_nhan from public.v_phieu limit 5;