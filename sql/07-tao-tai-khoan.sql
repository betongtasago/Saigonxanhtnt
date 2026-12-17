-- =====================================================================
-- 07-tao-tai-khoan.sql
-- Hàm tạo tài khoản cho người khác, dùng từ trang Quản trị.
--
-- Chạy SAU 06-fix-vai-tro.sql
--
-- VÌ SAO PHẢI LÀM Ở ĐÂY, KHÔNG LÀM Ở TRÌNH DUYỆT:
--   supabase.auth.signUp() tạo user VÀ ĐĂNG NHẬP LUÔN thành user đó.
--   Quản trị viên bấm "tạo tài khoản cho tài xế" sẽ bị đá ra khỏi phiên
--   của chính mình. Không dùng được.
--
--   Cách đúng: một hàm Postgres chạy bằng quyền chủ sở hữu (security
--   definer), tự kiểm tra người gọi có phải quản trị viên không, rồi
--   ghi thẳng vào auth.users. Trình duyệt chỉ gọi hàm, không đụng bảng
--   auth. Người dùng thường gọi hàm này sẽ bị chặn ngay dòng đầu.
-- =====================================================================

-- =====================================================================
-- A. TẠO TÀI KHOẢN
-- =====================================================================
create or replace function public.tao_tai_khoan(
  p_email    text,
  p_mat_khau text,
  p_ho_ten   text,
  p_vai_tro  text
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_id       uuid := gen_random_uuid();
  v_email    text;
  v_vai_tro  text;
  v_co_provider_id boolean;
begin
  -- ---- 1. Chỉ quản trị viên ----
  if not public.la_quan_tri() then
    raise exception 'Chỉ quản trị viên được tạo tài khoản';
  end if;

  -- ---- 2. Kiểm tra đầu vào ----
  v_email := lower(trim(coalesce(p_email, '')));

  if v_email = '' or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Email không đúng định dạng';
  end if;

  if length(coalesce(p_mat_khau, '')) < 6 then
    raise exception 'Mật khẩu phải có ít nhất 6 ký tự';
  end if;

  v_vai_tro := coalesce(p_vai_tro, 'tai_xe');
  if v_vai_tro not in ('quan_tri', 'dieu_do', 'ke_toan', 'tai_xe') then
    raise exception 'Vai trò không hợp lệ';
  end if;

  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Email này đã có tài khoản';
  end if;

  -- ---- 3. Tạo user trong auth.users ----
  -- email_confirmed_at = now(): khỏi phải xác nhận qua email, dùng được ngay.
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000',
    v_id,
    'authenticated',
    'authenticated',
    v_email,
    crypt(p_mat_khau, gen_salt('bf')),
    now(), now(), now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    jsonb_build_object('ho_ten', coalesce(nullif(trim(p_ho_ten), ''), v_email), 'vai_tro', v_vai_tro),
    '', '', '', ''
  );

  -- ---- 4. Tạo identity cho provider email ----
  -- Supabase cần dòng này để đăng nhập bằng email/mật khẩu hoạt động.
  -- Một số phiên bản cũ không có cột provider_id, nên kiểm tra trước.
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'auth'
      and table_name = 'identities'
      and column_name = 'provider_id'
  ) into v_co_provider_id;

  if v_co_provider_id then
    execute
      'insert into auth.identities
         (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
       values (gen_random_uuid(), $1, $2, $3, ''email'', now(), now(), now())'
    using v_id, v_id::text,
          jsonb_build_object('sub', v_id::text, 'email', v_email);
  else
    execute
      'insert into auth.identities
         (id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
       values (gen_random_uuid(), $1, $2, ''email'', now(), now(), now())'
    using v_id,
          jsonb_build_object('sub', v_id::text, 'email', v_email);
  end if;

  -- ---- 5. Hồ sơ ----
  -- Trigger fn_tao_ho_so_moi đã tạo hồ sơ từ metadata ở bước 3.
  -- Ghi đè lại cho chắc, phòng khi trigger bị thay đổi về sau.
  insert into public.profiles (id, email, ho_ten, vai_tro, active)
  values (v_id, v_email, coalesce(nullif(trim(p_ho_ten), ''), v_email), v_vai_tro, true)
  on conflict (id) do update
    set email   = excluded.email,
        ho_ten  = excluded.ho_ten,
        vai_tro = excluded.vai_tro,
        active  = true;

  return v_id;
end;
$$;

revoke all on function public.tao_tai_khoan(text, text, text, text) from public;
revoke all on function public.tao_tai_khoan(text, text, text, text) from anon;
grant execute on function public.tao_tai_khoan(text, text, text, text) to authenticated;

comment on function public.tao_tai_khoan(text, text, text, text) is
  'Quản trị viên tạo tài khoản mới. Trả về uuid của user vừa tạo.';

-- =====================================================================
-- B. ĐẶT LẠI MẬT KHẨU CHO NGƯỜI KHÁC
--    Tài xế quên mật khẩu, gọi quản trị viên. Không cần vào Dashboard.
-- =====================================================================
create or replace function public.dat_lai_mat_khau(
  p_user_id  uuid,
  p_mat_khau text
)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
begin
  if not public.la_quan_tri() then
    raise exception 'Chỉ quản trị viên được đặt lại mật khẩu';
  end if;

  if length(coalesce(p_mat_khau, '')) < 6 then
    raise exception 'Mật khẩu phải có ít nhất 6 ký tự';
  end if;

  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'Không tìm thấy tài khoản này';
  end if;

  update auth.users
  set encrypted_password = crypt(p_mat_khau, gen_salt('bf')),
      updated_at         = now()
  where id = p_user_id;
end;
$$;

revoke all on function public.dat_lai_mat_khau(uuid, text) from public;
revoke all on function public.dat_lai_mat_khau(uuid, text) from anon;
grant execute on function public.dat_lai_mat_khau(uuid, text) to authenticated;

-- =====================================================================
-- C. DANH SÁCH TÀI KHOẢN TÀI XẾ (để gắn vào danh mục Tài xế)
--
--    Vấn đề: RLS của profiles chỉ cho mỗi người đọc dòng của mình, cộng
--    quản trị viên đọc tất cả. Điều độ quản lý danh mục Tài xế nhưng
--    không đọc được danh sách tài khoản -> ô chọn rỗng.
--
--    Không mở toàn bảng profiles (sẽ lộ email của mọi người). Thay vào
--    đó một hàm security definer trả về ĐÚNG hai cột cần dùng: id và
--    họ tên, chỉ của tài khoản vai trò tài xế đang hoạt động.
-- =====================================================================
create or replace function public.ds_tai_khoan_tai_xe()
returns table (id uuid, ho_ten text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.ho_ten
  from public.profiles p
  where p.vai_tro = 'tai_xe'
    and p.active
  order by p.ho_ten
$$;

revoke all on function public.ds_tai_khoan_tai_xe() from public;
revoke all on function public.ds_tai_khoan_tai_xe() from anon;
grant execute on function public.ds_tai_khoan_tai_xe() to authenticated;

-- =====================================================================
-- D. KIỂM TRA SAU KHI CHẠY
-- =====================================================================
-- select proname, prosecdef from pg_proc
--   where proname in ('tao_tai_khoan', 'dat_lai_mat_khau', 'ds_tai_khoan_tai_xe');
--   -> 3 dòng, prosecdef (security definer) phải là true
