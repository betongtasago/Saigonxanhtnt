-- =====================================================================
-- 25-phiieu-can-xe.sql
-- PHIẾU CÂN XE — số liệu đọc trên cân, cho từng chuyến.
--
-- Chạy SAU 19-loai-chuyen.sql.
-- Cách chạy: Supabase Dashboard -> SQL Editor -> New query -> dán -> Run.
-- Kỳ vọng: "Success. No rows returned".
--
-- PHIẾU CÂN XE LÀ GÌ
--   Chứng từ do CÂN CÂY CÂN xe phát ra, không phải do công ty lập. Mẫu
--   giấy của công ty (xem ảnh phiếu cân 18/12/2026):
--
--     Số phiếu        : 169195            <- số in trên máy cân
--     Số Xe           : 50CD-00927        <- đã có trên phiếu giao nhận
--     Khách Hàng      : BE TONG TUOI      <- đã có trên phiếu giao nhận
--     Tên Kho         :                   <- thường để trống
--     Ngày Cân Vào    : 18/12/2026  13:40
--     Ngày Cân Ra     : 18/12/2026  14:21
--     Loại cân        : Xuất              (Xuất | Nhập)
--     Khối Lượng Tổng : 33,909  kg        <- xe + hàng, đọc trên cân
--     Khối Lượng Xe   : 14,370  kg        <- bì xe rỗng, đọc trên cân
--     Khối Lượng Hàng : 19,539  kg        <- TỰ TRỪ: Tổng - Xe
--
-- VÌ SAO KHÔNG LƯU "KHỐI LƯỢNG HÀNG"
--   Đó là PHÉP TRỪ của hai số trên, không phải dữ liệu gốc. Lưu ra là tạo
--   thêm một chỗ có thể lệch với hai số kia. Ở đây cột khoi_luong_hang là
--   GENERATED ... STORED: Postgres tự trừ, không ai ghi đè được, và đọc từ
--   bảng cũng có nên bảng in không thể lệch bảng dữ liệu.
--
-- VÌ SAO KHÔNG LƯU "LƯỢNG XUẤT"
--   Ô "8 m3" trên phiếu cân là lượng xuất của chuyến, đã nằm ở cột
--   luong_xuat của phiếu. Chép sang là trùng dữ liệu.
--
-- MỐI GHÉP
--   don_hang_id : đơn hàng của chuyến — bắt buộc khi lập phiếu cân, để
--                 chọn đơn là điền sẵn khách hàng, công trình, mác.
--   phieu_id    : phiếu giao nhận đã cấp cho chuyến này. Để trống được
--                 (xe đi mà chưa lập phiếu); có thì phiếu cân và phiếu
--                 giao nhận khớp nhau.
--
-- CHỈ MỘT PHIẾU CÂN MỘT CHUYẾN
--   Unique index (don_hang_id, phieu_id): hai người lập cùng lúc cho cùng
--   một chuyến thì người sau bị chặn, không nhân đôi.
-- =====================================================================

create table if not exists public.can_xe (
  id            uuid primary key default gen_random_uuid(),

  -- ---------- mối ghép ----------
  don_hang_id   uuid references public.don_hang(id) on delete cascade,
  phieu_id      uuid references public.phieu(id) on delete set null,

  -- ---------- số và mốc thời gian của máy cân ----------
  so_can        text not null default '',
  loai_can      text not null default 'xuat'
                check (loai_can in ('xuat', 'nhap')),
  ngay_can_vao  timestamptz,
  ngay_can_ra   timestamptz,

  -- ---------- số liệu trên Phiếu cân xe (kg) ----------
  khoi_luong_tong numeric(12, 3)
                check (khoi_luong_tong is null or khoi_luong_tong >= 0),
  khoi_luong_xe   numeric(12, 3)
                check (khoi_luong_xe is null or khoi_luong_xe >= 0),

  -- = KHỐI LƯỢNG HÀNG = Tổng - Xe. TRỪ RA, không nhập tay, không sửa tay.
  -- numeric(12, 3) vì cân cây cân đến kg lẻ (33,909 kg = 33 kg 909 g).
  khoi_luong_hang numeric(12, 3)
                generated always as (
                  case
                    when khoi_luong_tong is not null
                     and khoi_luong_xe   is not null
                      then round(khoi_luong_tong - khoi_luong_xe, 3)
                    else null
                  end
                ) stored,

  -- ---------- ghi chú ----------
  ten_kho       text not null default '',
  ghi_chu       text not null default '',

  -- ---------- người lập ----------
  nguoi_tao_ten text not null default '',
  created_by    uuid references public.profiles(id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  -- Ngày cân ra phải sau ngày cân vào (cùng quy tắc với phiếu giao nhận)
  constraint can_xe_can_ra_sau_can_vao
    check (ngay_can_ra is null or ngay_can_vao is null or ngay_can_ra >= ngay_can_vao)
);

comment on table  public.can_xe                 is 'Phiếu cân xe: số liệu đọc trên cân cho từng chuyến. Chỉ trang cấp hàng ghi vào';
comment on column public.can_xe.so_can          is 'Số in trên Phiếu cân xe của máy cân, ví dụ 169195';
comment on column public.can_xe.loai_can        is 'xuat | nhap';
comment on column public.can_xe.khoi_luong_tong is 'Khối Lượng Tổng (kg) = xe + hàng, đọc trên cân';
comment on column public.can_xe.khoi_luong_xe   is 'Khối Lượng Xe (kg) = bì xe rỗng, đọc trên cân';
comment on column public.can_xe.khoi_luong_hang is 'Khối Lượng Hàng (kg) = Tổng - Xe. Cột GENERATED, KHÔNG sửa tay';
comment on column public.can_xe.ten_kho         is 'Tên kho ghi trên phiếu cân (thường để trống)';

-- Một chuyến chỉ cân MỘT lần. Không đặt unique cho so_can riêng: số máy cân
-- có thể trùng giữa hai ngày khác nhau, nhưng một chuyến thì không.
create unique index if not exists can_xe_mot_don_hang_mot_phieu
  on public.can_xe (don_hang_id, phieu_id)
  where don_hang_id is not null;

-- =====================================================================
-- updated_at tự cập nhật (giống các bảng khác trong dự án)
-- =====================================================================
create or replace function public.fn_can_xe_truoc_khi_sua()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_can_xe_truoc_khi_sua on public.can_xe;
create trigger trg_can_xe_truoc_khi_sua
  before update on public.can_xe
  for each row execute function public.fn_can_xe_truoc_khi_sua();

-- =====================================================================
-- QUYỀN (RLS) — dùng đúng bộ hàm đã có ở 02-functions.sql, không viết lại.
--
--   đọc : quản trị, điều độ, kế toán  -> public.duoc_xem_tat_ca()
--         Tài xế KHÔNG đọc: số cân là số liệu đối soát tiền hàng, còn tài
--         xế chỉ cần Phiếu giao nhận của mình.
--   ghi : quản trị + điều độ          -> public.duoc_cap_hang()
--         Cùng bộ đã dùng để lập phiếu giao nhận.
--   xóa : chỉ quản trị.
-- =====================================================================

alter table public.can_xe enable row level security;

drop policy if exists can_xe_select on public.can_xe;
create policy can_xe_select on public.can_xe
  for select to authenticated
  using (public.duoc_xem_tat_ca());

drop policy if exists can_xe_insert on public.can_xe;
create policy can_xe_insert on public.can_xe
  for insert to authenticated
  with check (public.duoc_cap_hang());

drop policy if exists can_xe_update on public.can_xe;
create policy can_xe_update on public.can_xe
  for update to authenticated
  using (public.duoc_cap_hang())
  with check (public.duoc_cap_hang());

drop policy if exists can_xe_delete on public.can_xe;
create policy can_xe_delete on public.can_xe
  for delete to authenticated
  using (public.la_quan_tri());

-- =====================================================================
-- KIỂM TRA SAU KHI CHẠY — bỏ comment từng câu rồi chạy
-- =====================================================================
-- 1. Bảng đã có chưa:
-- select table_name from information_schema.tables
--  where table_schema = 'public' and table_name = 'can_xe';
--
-- 2. Cột tính ra đã có chưa (phải thấy khoi_luong_hang, generation expression
--    có chữ "khoi_luong_tong - khoi_luong_xe"):
-- select column_name, is_nullable, generation_expression
--   from information_schema.columns
--  where table_schema = 'public' and table_name = 'can_xe'
--    and column_name like 'khoi_luong%';
--
-- 3. Phép trừ đúng bằng mẫu trên giấy (kỳ vọng 19.539):
-- select round(33.909 - 14.370, 3) as khoi_luong_hang;
--
-- 4. Dữ liệu đã vào:
-- select id, so_can, loai_can, khoi_luong_tong, khoi_luong_xe, khoi_luong_hang
--   from public.can_xe order by created_at desc limit 10;