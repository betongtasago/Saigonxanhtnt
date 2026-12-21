-- =====================================================================
-- sql/26-tu-dong-phiieu-can.sql
-- TỰ ĐỘNG TÍNH PHIẾU CÂN THEO SỐ M3 CẤP HÀNG
--
-- MỤC ĐÍCH:
--   Thay vì nhập số liệu cân, hệ thống tự tính:
--     - Khối Lượng Hàng (kg) = luong_xuat (m3) × mật độ bê tông (kg/m3)
--     - Khối Lượng Xe (kg) = bi_xe_kg từ bảng xe (bì xe rỗng, khai trong Quản trị → Xe)
--     - Khối Lượng Tổng (kg) = Hàng + Xe
--
-- CÁCH CHẠY:
--   1. Chạy file này trong Supabase SQL Editor
--   2. Vào Quản trị → Xe → khai cột "Bì xe (kg)" cho từng xe
--   3. Vào Đơn hàng → Cấp hàng → lập phiếu → hệ thống tự sinh phiếu cân
-- =====================================================================

-- =====================================================================
-- 1. Thêm cột bi_xe_kg vào bảng xe
-- =====================================================================

alter table public.xe
  add column if not exists bi_xe_kg numeric(8, 3)
  check (bi_xe_kg is null or (bi_xe_kg >= 0 and bi_xe_kg <= 100000));

comment on column public.xe.bi_xe_kg is
  'Bì xe rỗng (kg) — dùng để tự tính Khối Lượng Xe trên phiếu cân. '
  'Khai trong Quản trị → Xe.';

-- =====================================================================
-- 2. Sửa bảng can_xe: đổi logic để TỰ SINH phiếu cân theo phiếu giao
--
--   TRƯỚC: người dùng nhập khoi_luong_tong, khoi_luong_xe;
--          khoi_luong_hang = Tổng - Xe (generated)
--
--   GIỜ: người dùng chọn phiếu giao; hệ thống tự:
--     - hàng = luong_xuat × mat_do_be_tong (từ mac_be_tong)
--     - xe = bi_xe_kg (từ bảng xe, qua phieu.xe_id)
--     - tổng = hàng + xe
--
--   Không còn cột generated, thay bằng cột thường, tính trong code.
-- =====================================================================

-- 2.1. Xóa cột generated cũ nếu đã chạy sql/25
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'can_xe'
      and column_name = 'khoi_luong_hang'
      and is_generated = 'ALWAYS'
  ) then
    alter table public.can_xe
      drop column khoi_luong_hang;
    raise notice 'Đã xóa cột generated khoi_luong_hang';
  end if;
end $$;

-- 2.2. Thêm phieu_id (tham chiếu đến phiếu giao, để tự tính)
alter table public.can_xe
  add column if not exists phieu_id uuid
  references public.phieu(id) on delete set null;

create index if not exists idx_can_xe_phieu
  on public.can_xe (phieu_id)
  where phieu_id is not null;

-- 2.3. Đổi ràng buộc unique: một phiếu chỉ cân một lần
do $$
begin
  -- Xóa ràng buộc cũ nếu có
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.can_xe'::regclass
      and conname = 'can_xe_don_hang_id_phieu_id_key'
  ) then
    alter table public.can_xe
      drop constraint can_xe_don_hang_id_phieu_id_key;
  end if;

  -- Thêm ràng buộc mới theo phieu_id
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.can_xe'::regclass
      and conname = 'can_xe_phieu_id_key'
  ) then
    alter table public.can_xe
      add constraint can_xe_phieu_id_key unique (phieu_id);
  end if;
end $$;

-- 2.4. Bỏ check constraint không còn cần (Tổng, Xe không bắt buộc nữa)
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.can_xe'::regclass
      and conname = 'can_xe_khoi_luong_tong_check'
  ) then
    alter table public.can_xe drop constraint can_xe_khoi_luong_tong_check;
  end if;

  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.can_xe'::regclass
      and conname = 'can_xe_khoi_luong_xe_check'
  ) then
    alter table public.can_xe drop constraint can_xe_khoi_luong_xe_check;
  end if;
end $$;

-- =====================================================================
-- 3. Function tự tính số kg từ m3
-- =====================================================================

create or replace function public.tinh_khoi_luong_hang(
  p_luong_xuat numeric,    -- số m3 cấp
  p_mac_be_tong text       -- mác bê tông, ví dụ 'M250'
)
returns numeric
language plpgsql
immutable
as $$
declare
  v_mat_do numeric;  -- kg/m3
begin
  -- Mật độ bê tông: M250 ~2400 kg/m3, M300 ~2450, M400 ~2500, ...
  -- (ước lượng theo tiêu chuẩn, có thể điều chỉnh)
  case upper(coalesce(p_mac_be_tong, 'M250'))
    when 'M50'  then v_mat_do := 2250;
    when 'M75'  then v_mat_do := 2280;
    when 'M100' then v_mat_do := 2300;
    when 'M150' then v_mat_do := 2350;
    when 'M200' then v_mat_do := 2400;
    when 'M250' then v_mat_do := 2400;
    when 'M300' then v_mat_do := 2450;
    when 'M350' then v_mat_do := 2475;
    when 'M400' then v_mat_do := 2500;
    when 'M450' then v_mat_do := 2525;
    when 'M500' then v_mat_do := 2550;
    when 'M550' then v_mat_do := 2550;
    when 'M600' then v_mat_do := 2550;
    else v_mat_do := 2400;  -- mặc định
  end case;

  return round(coalesce(p_luong_xuat, 0) * v_mat_do, 3);
end;
$$;

comment on function public.tinh_khoi_luong_hang(numeric, text) is
  'Tính Khối Lượng Hàng (kg) từ số m3 cấp và mác bê tông.';

-- =====================================================================
-- 4. Function sinh phiếu cân tự động
-- =====================================================================

create or replace function public.tao_phiieu_can_tu_dong(
  p_phieu_id uuid
)
returns uuid
language plpgsql
security definer
as $$
declare
  v_phieu record;
  v_xe record;
  v_don record;
  v_can_id uuid;
  v_mat_do numeric;
  v_kg_hang numeric;
  v_kg_xe numeric;
  v_kg_tong numeric;
  v_so_can text;
begin
  -- Đọc phiếu giao
  select * into v_phieu
  from public.phieu
  where id = p_phieu_id;

  if not found then
    raise exception 'Không tìm thấy phiếu giao %', p_phieu_id;
  end if;

  -- Đã có phiếu cân chưa?
  if exists (select 1 from public.can_xe where phieu_id = p_phieu_id) then
    raise exception 'Phiếu % đã có phiếu cân rồi', v_phieu.so_phieu;
  end if;

  -- Đọc thông tin xe
  select * into v_xe
  from public.xe
  where id = v_phieu.xe_id;

  -- Đọc thông tin đơn (lấy mac_be_tong từ phieu hoặc don_hang)
  select * into v_don
  from public.don_hang
  where id = v_phieu.don_hang_id;

  -- Tính số kg hàng: lượng xuất x mật độ mác + lệch cân 100-300 kg
  -- (yêu cầu 21/12/2026). Mỗi chuyến một lệch cân cố định: sinh từ id
  -- phiếu nên chạy lại cùng phiếu vẫn ra cùng một số.
  v_kg_hang := public.tinh_khoi_luong_hang(
    v_phieu.luong_xuat,
    coalesce(v_phieu.mac_be_tong, v_don.mac_be_tong, 'M250')
  )
  + (100 + floor(mod(
       (hashtext(p_phieu_id::text) + 2147483648)::bigint,
       201
     )::numeric));

  -- Lấy bì xe
  v_kg_xe := coalesce(v_xe.bi_xe_kg, 0);

  -- Tổng
  v_kg_tong := round(v_kg_hang + v_kg_xe, 3);

  -- Số phiếu cân: giống máy cân, theo HHMMSS của thời điểm lập phiếu.
  -- Nếu đã có số này (2 phiếu cùng giây) thì thêm số chạy "-1", "-2", ...
  v_so_can := to_char(timezone('Asia/Ho_Chi_Minh', now()), 'HH24MISS');
  while exists (
    select 1 from public.can_xe
    where so_can = v_so_can or so_can like v_so_can || '-%'
  ) loop
    v_so_can := v_so_can || '-1';
  end loop;

  -- Tạo phiếu cân
  insert into public.can_xe (
    don_hang_id, phieu_id, so_can, loai_can,
    khoi_luong_tong, khoi_luong_xe,
    ten_kho, ghi_chu,
    created_by
  ) values (
    v_phieu.don_hang_id, p_phieu_id, v_so_can, 'xuat',
    v_kg_tong, v_kg_xe,
    '', 'Tự động sinh từ phiếu giao',
    auth.uid()
  )
  returning id into v_can_id;

  return v_can_id;
end;
$$;

comment on function public.tao_phiieu_can_tu_dong(uuid) is
  'Tự động tạo phiếu cân từ phiếu giao: tính kg hàng từ m3, lấy bì xe từ bảng xe.';

-- =====================================================================
-- 5. Trigger: tự động tạo phiếu cân khi lập phiếu giao
-- =====================================================================

create or replace function public.fn_tao_phiieu_can_tu_dong()
returns trigger
language plpgsql
security definer
as $$
begin
  -- Chỉ tạo phiếu cân khi phiếu ở trạng thái 'chot' (đã cấp)
  if new.trang_thai = 'chot' and new.luong_xuat > 0 then
    begin
      perform public.tao_phiieu_can_tu_dong(new.id);
    exception
      when others then
        -- Không để lỗi sinh phiếu cân chặn việc lưu phiếu giao
        raise warning 'Không tạo được phiếu cân cho phiếu %: %', new.so_phieu, sqlerrm;
    end;
  end if;

  return new;
end;
$$;

-- Xóa trigger cũ nếu có
drop trigger if exists trg_tao_phiieu_can_tu_dong on public.phieu;

-- Gắn trigger AFTER INSERT
create trigger trg_tao_phiieu_can_tu_dong
  after insert on public.phieu
  for each row
  execute function public.fn_tao_phiieu_can_tu_dong();

-- =====================================================================
-- 6. Kiểm tra
-- =====================================================================

-- Xem cột bi_xe_kg đã có chưa:
-- select column_name, data_type, numeric_precision, numeric_scale
-- from information_schema.columns
-- where table_name = 'xe' and column_name = 'bi_xe_kg';

-- Thử tính:
-- select public.tinh_khoi_luong_hang(6, 'M250');  -- kỳ vọng ~14400
-- select public.tinh_khoi_luong_hang(10, 'M300'); -- kỳ vọng ~24500

-- Xem các phiếu cân đã sinh:
-- select c.id, c.so_can, c.khoi_luong_tong, c.khoi_luong_xe, p.so_phieu
-- from public.can_xe c
-- join public.phieu p on p.id = c.phieu_id
-- order by c.created_at desc
-- limit 10;