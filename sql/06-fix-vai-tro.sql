-- =====================================================================
-- 06-fix-vai-tro.sql
-- SỬA NGAY: tài khoản đầu tiên bị gán vai_tro = 'tai_xe'
--
-- Chạy file này MỘT LẦN, sau khi đã chạy 05-rls.sql.
-- Nó làm 3 việc:
--   1. Sửa trigger tạo hồ sơ: tài khoản đầu tiên tự thành quản trị viên.
--   2. Sửa trigger chặn nâng quyền: cho phép chạy từ SQL Editor.
--   3. Nâng chính tài khoản của bạn lên quản trị viên.
--
-- An toàn để chạy lại nhiều lần.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TRIGGER TẠO HỒ SƠ — có cơ chế bootstrap
--
--    Vấn đề gặp phải: tạo user xong mới phát hiện quên dán metadata
--    vai_tro. Mà muốn sửa vai_tro thì phải là quản trị viên. Vòng luẩn
--    quẩn, không lối ra nếu chỉ dùng giao diện.
--
--    Cách sửa: nếu hệ thống CHƯA có quản trị viên nào, tài khoản đầu
--    tiên tự động thành quản trị viên. Từ tài khoản thứ hai trở đi thì
--    metadata mới có ý nghĩa.
-- ---------------------------------------------------------------------
create or replace function public.fn_tao_ho_so_moi()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vai_tro  text;
  v_da_co_qt boolean;
begin
  v_vai_tro := coalesce(new.raw_user_meta_data ->> 'vai_tro', 'tai_xe');
  if v_vai_tro not in ('quan_tri', 'dieu_do', 'ke_toan', 'tai_xe') then
    v_vai_tro := 'tai_xe';
  end if;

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

-- ---------------------------------------------------------------------
-- 2. TRIGGER CHẶN TỰ NÂNG QUYỀN — cho phép chạy từ SQL Editor
--
--    Vấn đề gặp phải: chạy `update public.profiles set vai_tro = ...`
--    trong SQL Editor sẽ bị trigger này chặn, vì auth.uid() trả về null
--    (không có phiên người dùng) nên la_quan_tri() = false.
--
--    Cách sửa: auth.uid() is null nghĩa là đang chạy bằng quyền quản trị
--    hệ thống (SQL Editor, service_role), không phải một người dùng thật.
--    Cho qua. Người dùng thật luôn có auth.uid(), nên vẫn bị chặn đúng.
-- ---------------------------------------------------------------------
create or replace function public.fn_chan_tu_nang_quyen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;   -- SQL Editor / service_role: bỏ qua kiểm tra
  end if;

  if public.la_quan_tri() then
    return new;
  end if;

  if new.vai_tro is distinct from old.vai_tro
     or new.active is distinct from old.active
     or new.email  is distinct from old.email then
    raise exception 'Chỉ quản trị viên được đổi vai trò hoặc khóa tài khoản';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. NÂNG TÀI KHOẢN CỦA BẠN LÊN QUẢN TRỊ VIÊN
--
--    Sửa email ở dòng WHERE nếu cần. Chạy xong phải thấy "1 row".
-- ---------------------------------------------------------------------
update public.profiles
set vai_tro = 'quan_tri',
    active  = true
where email = 'thanhtgndt@gmail.com';

-- ---------------------------------------------------------------------
-- 4. KIỂM TRA — phải thấy vai_tro = quan_tri
-- ---------------------------------------------------------------------
select id, email, ho_ten, vai_tro, active
from public.profiles
order by created_at;
