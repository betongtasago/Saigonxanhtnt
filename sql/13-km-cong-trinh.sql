-- =====================================================================
-- sql/13-km-cong-trinh.sql
-- Thêm cột số đo (đơn vị m3) cho đơn hàng và phiếu:
--
--   1. public.cong_trinh.so_km  — số km chuẩn từ nhà máy tới công trình
--      (dòng này do người quản lý danh mục nhập ở trang Quản trị /
--      trang Công ty, dùng làm giá trị mặc định cho mọi chuyến).
--
--   2. public.phieu.so_km       — số km của RIÊNG chuyến đó. Khi cấp hàng,
--      form tự điền sẵn từ công trình; người cấp hàng có thể sửa nếu chuyến
--      này đi quãng đường khác (ví dụ xe phải đi vòng). Mỗi chuyến lưu riêng
--      để Dữ liệu chuyến tổng hợp km theo tài xế / theo công trình không bị
--      ảnh hưởng khi người ta đổi km chuẩn của công trình về sau.
--
--   3. public.don_hang.bttd / public.phieu.bttd — BTTD tính bằng m3:
--      đơn hàng có giá trị BTTD gốc do kế toán/điều độ khai khi lập đơn;
--      khi cấp hàng, từng chuyến (theo tài xế) có ô BTTD riêng, tự điền sẵn
--      từ đơn. Mỗi chuyến lưu bản chụp riêng nên sửa đơn sau không làm sai
--      số liệu báo cáo / dữ liệu chuyến của các phiếu đã cấp.
--
-- CHẠY MỘT LẦN trong Supabase SQL Editor (Dashboard → SQL → New query →
-- dán toàn bộ file → Run). Chạy lại nhiều lần không sao (idempotent).
-- =====================================================================

-- ---------- 1. Bảng công trình ----------
alter table if exists public.cong_trinh
  add column if not exists so_km numeric(8, 2);

comment on column public.cong_trinh.so_km is
  'Số km chuẩn từ nhà máy tới công trình. Giá trị mặc định cho các chuyến.';

-- Kiểm tra: km phải là số không âm, hoặc để trống (null).
-- Không đặt ràng buộc nếu cột đã có dữ liệu cũ âm; chỉ áp dụng cho dòng mới.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'cong_trinh_so_km_check'
      and conrelid = 'public.cong_trinh'::regclass
  ) then
    alter table public.cong_trinh
      add constraint cong_trinh_so_km_check
      check (so_km is null or so_km >= 0);
  end if;
end $$;

-- ---------- 2. Bảng phiếu ----------
alter table if exists public.phieu
  add column if not exists so_km numeric(8, 2);

comment on column public.phieu.so_km is
  'Số km của chuyến này. Tự điền từ cong_trinh.so_km khi lập phiếu, có thể sửa.';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'phieu_so_km_check'
      and conrelid = 'public.phieu'::regclass
  ) then
    alter table public.phieu
      add constraint phieu_so_km_check
      check (so_km is null or so_km >= 0);
  end if;
end $$;

-- ---------- 3. Index phụ trợ ----------
-- Index này phục vụ trang Dữ liệu chuyến khi tổng hợp km theo công trình /
-- tài xế trên một khoảng ngày. Bảng phieu đã có idx_phieu_* rồi nên cái này
-- chỉ là tối ưu phụ; không có cũng không lỗi.
create index if not exists idx_phieu_cong_trinh_km
  on public.phieu (cong_trinh_id, so_km)
  where so_km is not null;

-- ---------- 5. BTTD (đơn vị m3): đơn hàng + phiếu ----------
-- don_hang.bttd: giá trị BTTD gốc của đơn, do người lập đơn nhập.
alter table if exists public.don_hang
  add column if not exists bttd numeric(12, 2);

comment on column public.don_hang.bttd is
  'BTTD của đơn (đơn vị m3). Giá trị gốc để tự điền cho các phiếu cấp hàng.';

-- phieu.bttd: BTTD riêng của TỪNG chuyến (theo tài xế), bản chụp khi cấp hàng.
alter table if exists public.phieu
  add column if not exists bttd numeric(12, 2);

comment on column public.phieu.bttd is
  'BTTD của chuyến này (đơn vị m3), theo tài xế. Tự điền từ don_hang.bttd.';

-- ---------- 6. Tạo lại view v_phieu để thấy cột mới ----------

-- Kiểm tra: BTTD là số không âm, hoặc để trống (null).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'don_hang_bttd_check'
      and conrelid = 'public.don_hang'::regclass
  ) then
    alter table public.don_hang
      add constraint don_hang_bttd_check
      check (bttd is null or bttd >= 0);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'phieu_bttd_check'
      and conrelid = 'public.phieu'::regclass
  ) then
    alter table public.phieu
      add constraint phieu_bttd_check
      check (bttd is null or bttd >= 0);
  end if;
end $$;

-- ---------- 4. Trả lại quyền như các bảng khác ----------
-- RLS đã bật sẵn từ sql/05-rls.sql; cột mới tự động theo chính sách cũ của
-- bảng, không cần thêm policy. Chỉ cần cấp quyền SELECT cho view nếu có.
grant select on public.cong_trinh to authenticated;
grant select on public.phieu      to authenticated;
grant select on public.don_hang   to authenticated;
