-- =====================================================================
-- 02-functions.sql
-- Hàm đọc vai trò, trigger tạo hồ sơ, trigger phiên bản,
-- trigger chặn sửa trái phép, trigger ghi nhật ký.
--
-- Chạy SAU 01-schema.sql
-- =====================================================================

-- =====================================================================
-- A. HÀM ĐỌC VAI TRÒ
--
--    security definer + set search_path: hàm chạy bằng quyền chủ sở hữu,
--    nên đọc được profiles mà không bị RLS của profiles chặn -> tránh
--    vòng lặp đệ quy "policy của profiles lại gọi profiles".
-- =====================================================================
create or replace function public.vai_tro_cua_toi()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.vai_tro
  from public.profiles p
  where p.id = auth.uid()
    and p.active
$$;

create or replace function public.la_quan_tri() returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce(public.vai_tro_cua_toi() = 'quan_tri', false) $$;

create or replace function public.la_dieu_do() returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce(public.vai_tro_cua_toi() = 'dieu_do', false) $$;

create or replace function public.la_ke_toan() returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce(public.vai_tro_cua_toi() = 'ke_toan', false) $$;

create or replace function public.la_tai_xe() returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce(public.vai_tro_cua_toi() = 'tai_xe', false) $$;

-- Ai được tạo phiếu
create or replace function public.duoc_cap_hang() returns boolean
language sql stable security definer set search_path = public
as $$ select public.la_quan_tri() or public.la_dieu_do() $$;

-- Ai được xem toàn bộ phiếu (tài xế không nằm trong nhóm này)
create or replace function public.duoc_xem_tat_ca() returns boolean
language sql stable security definer set search_path = public
as $$ select public.la_quan_tri() or public.la_dieu_do() or public.la_ke_toan() $$;

-- Hồ sơ tài xế gắn với tài khoản đang đăng nhập (nếu có)
create or replace function public.tai_xe_id_cua_toi() returns uuid
language sql stable security definer set search_path = public
as $$
  select t.id
  from public.tai_di_xe t
  where t.user_id = auth.uid()
  limit 1
$$;

-- =====================================================================
-- B. TỰ TẠO HỒ SƠ KHI CÓ TÀI KHOẢN MỚI
--
--    Quản trị viên tạo tài khoản trong Supabase Dashboard
--    (Authentication -> Users -> Add user). Trigger này tự sinh dòng
--    profiles tương ứng, vai_tro mặc định 'tai_xe'.
--    Sau đó quản trị viên đổi vai trò ở trang quan-tri.html.
-- =====================================================================
create or replace function public.fn_tao_ho_so_moi()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vai_tro text;
  v_da_co_qt boolean;
begin
  -- Chỉ chấp nhận 4 giá trị hợp lệ, còn lại rơi về 'tai_xe'
  v_vai_tro := coalesce(new.raw_user_meta_data ->> 'vai_tro', 'tai_xe');
  if v_vai_tro not in ('quan_tri', 'dieu_do', 'ke_toan', 'tai_xe') then
    v_vai_tro := 'tai_xe';
  end if;

  -- BOOTSTRAP: nếu hệ thống CHƯA có quản trị viên nào, tài khoản đầu tiên
  -- tự động thành quản trị viên. Không có nhánh này thì lần đầu cài đặt
  -- rất dễ kẹt: tạo user xong mới phát hiện quên dán metadata, mà muốn
  -- sửa vai trò thì phải là quản trị viên. Vòng luẩn quẩn.
  select exists (
    select 1 from public.profiles where vai_tro = 'quan_tri'
  ) into v_da_co_qt;

  if not v_da_co_qt then
    v_vai_tro := 'quan_tri';
  end if;

  insert into public.profiles (id, email, ho_ten, vai_tro)
  values (
    new.id,
    new.email,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'ho_ten', ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ),
    v_vai_tro
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists trg_tao_ho_so_moi on auth.users;
create trigger trg_tao_ho_so_moi
  after insert on auth.users
  for each row execute function public.fn_tao_ho_so_moi();

-- =====================================================================
-- C. TRIGGER PHIẾU — chạy theo thứ tự tên (01, 02, 03)
-- =====================================================================

-- C.1 Trước khi tạo: ép người tạo và thời điểm tạo, không cho client giả mạo.
--     created_at do client gửi lên được GIỮ LẠI nếu có, vì phiếu tạo offline
--     phải giữ đúng giờ lúc lập (dùng để sắp thứ tự lũy kế).
create or replace function public.fn_phieu_truoc_khi_tao()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.created_by := auth.uid();
  new.created_at := coalesce(new.created_at, now());
  new.updated_at := now();
  new.version    := 1;
  return new;
end;
$$;

-- C.2 Trước khi sửa: chặn sửa trái quyền ở mức CỘT.
--     RLS chỉ chặn được theo DÒNG; muốn chặn "tài xế không được đổi
--     lượng xuất" thì phải kiểm tra ở đây.
create or replace function public.fn_kiem_tra_quyen_sua_phieu()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vai_tro text;
begin
  -- SQL Editor chạy TRỰC TIẾP trên database (Postgres), không qua
-- người dùng nào: auth.uid() rỗng. Đây là cách chạy script chỉnh sửa
-- dữ liệu của quản trị hệ thống — cho phép, vì ai mở được SQL Editor
-- là người quản trị database rồi.
  if auth.uid() is null then
    return new;
  end if;

  v_vai_tro := public.vai_tro_cua_toi();

  -- Quản trị viên: toàn quyền
  if v_vai_tro = 'quan_tri' then
    return new;
  end if;

  -- Không ai ngoài quản trị viên được HỦY phiếu
  if new.trang_thai = 'huy' and old.trang_thai <> 'huy' then
    raise exception 'Chỉ quản trị viên được hủy phiếu';
  end if;

  -- Điều độ: sửa và chốt phiếu còn ở trạng thái nháp
  if v_vai_tro = 'dieu_do' then
    if old.trang_thai <> 'nhap' then
      raise exception 'Phiếu đã chốt, chỉ quản trị viên được sửa';
    end if;
    if new.trang_thai not in ('nhap', 'chot') then
      raise exception 'Điều độ chỉ được chốt phiếu, không được đổi sang trạng thái khác';
    end if;
    return new;
  end if;

  -- Tài xế: chỉ được bổ sung các trường phát sinh sau khi xe chạy.
  -- KHÔNG được ký thay người điều hành, không được đổi bất kỳ trường nào khác.
  if v_vai_tro = 'tai_xe' then
    if new.so_phieu       is distinct from old.so_phieu
    or new.khach_hang_id  is distinct from old.khach_hang_id
    or new.khach_hang_ten is distinct from old.khach_hang_ten
    or new.cong_trinh_id  is distinct from old.cong_trinh_id
    or new.cong_trinh_ten is distinct from old.cong_trinh_ten
    or new.dia_diem       is distinct from old.dia_diem
    or new.hang_muc       is distinct from old.hang_muc
    or new.ngay_giao      is distinct from old.ngay_giao
    or new.mac_be_tong_id is distinct from old.mac_be_tong_id
    or new.ma_mac         is distinct from old.ma_mac
    or new.mac_be_tong_ten is distinct from old.mac_be_tong_ten
    or new.don_vi         is distinct from old.don_vi
    or new.do_sut         is distinct from old.do_sut
    or new.luong_xuat     is distinct from old.luong_xuat
    or new.tai_xe_id      is distinct from old.tai_xe_id
    or new.tai_xe_ten     is distinct from old.tai_xe_ten
    or new.xe_id          is distinct from old.xe_id
    or new.so_xe          is distinct from old.so_xe
    or new.niem_chi       is distinct from old.niem_chi
    or new.gio_khoi_hanh  is distinct from old.gio_khoi_hanh
    or new.chu_ky_nguoi_dieu_hanh is distinct from old.chu_ky_nguoi_dieu_hanh
    then
      raise exception 'Tài xế chỉ được bổ sung giờ đến, giờ xả bơm, giờ chấm dứt và ghi chú';
    end if;
    return new;
  end if;

  raise exception 'Bạn không có quyền sửa phiếu';
end;
$$;

-- C.3 Trước khi sửa: tăng version, cập nhật updated_at
create or replace function public.fn_phieu_phien_ban()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  new.version    := coalesce(old.version, 1) + 1;
  return new;
end;
$$;

-- C.4 Sau khi ghi: ghi nhật ký
--     Bỏ cột chữ ký khỏi bản ghi log để bảng nhật ký không phình.
create or replace function public.fn_ghi_nhat_ky_phieu()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ten      text;
  v_hanh_dong text;
begin
  select p.ho_ten into v_ten
  from public.profiles p
  where p.id = auth.uid();

  if tg_op = 'INSERT' then
    insert into public.nhat_ky
      (bang, ban_ghi_id, hanh_dong, nguoi_thuc_hien, nguoi_ten, gia_tri_sau)
    values
      ('phieu', new.id, 'tao', auth.uid(), coalesce(v_ten, ''),
       to_jsonb(new) - 'chu_ky_nguoi_dieu_hanh');
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.trang_thai = 'huy' and old.trang_thai <> 'huy' then
      v_hanh_dong := 'huy';
    else
      v_hanh_dong := 'sua';
    end if;

    insert into public.nhat_ky
      (bang, ban_ghi_id, hanh_dong, nguoi_thuc_hien, nguoi_ten,
       gia_tri_truoc, gia_tri_sau, ly_do)
    values
      ('phieu', new.id, v_hanh_dong, auth.uid(), coalesce(v_ten, ''),
       to_jsonb(old) - 'chu_ky_nguoi_dieu_hanh',
       to_jsonb(new) - 'chu_ky_nguoi_dieu_hanh',
       new.ly_do_huy);
    return new;
  end if;

  return null;
end;
$$;

-- Gắn trigger (thứ tự chạy theo tên: 01 -> 02 -> 03)
drop trigger if exists trg_phieu_01_kiem_tra_quyen on public.phieu;
create trigger trg_phieu_01_kiem_tra_quyen
  before update on public.phieu
  for each row execute function public.fn_kiem_tra_quyen_sua_phieu();

drop trigger if exists trg_phieu_02_phien_ban on public.phieu;
create trigger trg_phieu_02_phien_ban
  before update on public.phieu
  for each row execute function public.fn_phieu_phien_ban();

drop trigger if exists trg_phieu_00_truoc_khi_tao on public.phieu;
create trigger trg_phieu_00_truoc_khi_tao
  before insert on public.phieu
  for each row execute function public.fn_phieu_truoc_khi_tao();

drop trigger if exists trg_phieu_03_nhat_ky on public.phieu;
create trigger trg_phieu_03_nhat_ky
  after insert or update on public.phieu
  for each row execute function public.fn_ghi_nhat_ky_phieu();

-- =====================================================================
-- D. NHẬT KÝ DANH MỤC
--    Đổi tên khách hàng / mác bê tông cũng phải truy vết được.
-- =====================================================================
create or replace function public.fn_ghi_nhat_ky_danh_muc()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ten     text;
  v_id      uuid;
  v_truoc   jsonb;
  v_sau     jsonb;
begin
  select p.ho_ten into v_ten from public.profiles p where p.id = auth.uid();

  -- Với DELETE, NEW chưa được gán: tuyệt đối không đọc new.* ở nhánh này.
  if tg_op = 'DELETE' then
    v_id    := old.id;
    v_truoc := to_jsonb(old);
    v_sau   := null;
  elsif tg_op = 'INSERT' then
    v_id    := new.id;
    v_truoc := null;
    v_sau   := to_jsonb(new);
  else
    v_id    := new.id;
    v_truoc := to_jsonb(old);
    v_sau   := to_jsonb(new);
  end if;

  insert into public.nhat_ky
    (bang, ban_ghi_id, hanh_dong, nguoi_thuc_hien, nguoi_ten,
     gia_tri_truoc, gia_tri_sau)
  values (
    tg_table_name, v_id, 'danh_muc', auth.uid(), coalesce(v_ten, ''),
    v_truoc, v_sau
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['khach_hang', 'cong_trinh', 'tai_di_xe', 'xe', 'mac_be_tong']
  loop
    execute format('drop trigger if exists trg_nhat_ky_%1$s on public.%1$s', t);
    execute format(
      'create trigger trg_nhat_ky_%1$s after insert or update or delete on public.%1$s
       for each row execute function public.fn_ghi_nhat_ky_danh_muc()', t);
  end loop;
end;
$$;
