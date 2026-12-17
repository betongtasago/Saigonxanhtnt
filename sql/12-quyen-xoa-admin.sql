-- =====================================================================
-- 12-quyen-xoa-admin.sql
-- TOÀN QUYỀN XÓA CHO QUẢN TRỊ VIÊN.
--
-- Chạy SAU 11-lich-su-thao-tac.sql.
-- Cách chạy: Supabase Dashboard -> SQL Editor -> New query -> dán -> Run.
-- Kỳ vọng: "Success. No rows returned".
--
-- VÌ SAO CẦN:
--   Quản trị viên cần thêm / sửa / xóa được mọi mục: danh mục, công ty,
--   đơn hàng, phiếu, tài khoản. Trước đây phiếu và đơn hàng không ai xóa
--   được, còn danh mục / tài khoản đang được dùng thì khóa ngoại chặn xóa.
--
--   File này:
--     1. Cho phép hành động 'xoa' trong bảng nhật ký.
--     2. Đổi khóa ngoại sang ON DELETE SET NULL để xóa danh mục / tài khoản
--        không bị chặn; phiếu và đơn cũ vẫn giữ nguyên tên đã chụp.
--     3. Thêm policy DELETE cho phiếu và đơn hàng: CHỈ quản trị viên.
--     4. Ghi lịch sử khi xóa phiếu, đơn hàng, tài khoản.
--     5. Thêm hàm xoa_tai_khoan() để xóa hẳn tài khoản đăng nhập.
--
--   LƯU Ý: không đụng dữ liệu đang có. Xóa là việc làm một lần, có xác
--   nhận ở giao diện. Lịch sử thao tác vẫn giữ lại dấu vết.
-- =====================================================================

-- =====================================================================
-- 1. CHO PHÉP HÀNH ĐỘNG 'xoa' TRONG NHẬT KÝ
-- =====================================================================
alter table public.nhat_ky drop constraint if exists nhat_ky_hanh_dong_check;
alter table public.nhat_ky
  add constraint nhat_ky_hanh_dong_check
  check (hanh_dong in ('tao', 'sua', 'huy', 'khoi_phuc', 'xoa', 'bo_sung', 'danh_muc'));

-- =====================================================================
-- 2. KHÓA NGOẠI: XÓA MỤC ĐANG DÙNG KHÔNG BỊ CHẶN
--
--    Phiếu và đơn hàng đã chụp sẵn tên khách hàng, công trình, mác, tài xế,
--    biển số. Vì vậy khi xóa mục trong danh mục, chỉ cần để trống cột nối
--    (id), dữ liệu trên phiếu / đơn vẫn còn nguyên để đối chiếu.
-- =====================================================================

-- 2.1 Công trình thuộc khách hàng
alter table public.cong_trinh drop constraint if exists cong_trinh_khach_hang_id_fkey;
alter table public.cong_trinh
  add constraint cong_trinh_khach_hang_id_fkey
  foreign key (khach_hang_id) references public.khach_hang(id) on delete set null;

-- 2.2 Đơn hàng
alter table public.don_hang drop constraint if exists don_hang_khach_hang_id_fkey;
alter table public.don_hang
  add constraint don_hang_khach_hang_id_fkey
  foreign key (khach_hang_id) references public.khach_hang(id) on delete set null;

alter table public.don_hang drop constraint if exists don_hang_cong_trinh_id_fkey;
alter table public.don_hang
  add constraint don_hang_cong_trinh_id_fkey
  foreign key (cong_trinh_id) references public.cong_trinh(id) on delete set null;

alter table public.don_hang drop constraint if exists don_hang_mac_be_tong_id_fkey;
alter table public.don_hang
  add constraint don_hang_mac_be_tong_id_fkey
  foreign key (mac_be_tong_id) references public.mac_be_tong(id) on delete set null;

alter table public.don_hang drop constraint if exists don_hang_created_by_fkey;
alter table public.don_hang
  add constraint don_hang_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;

-- 2.3 Phiếu
alter table public.phieu drop constraint if exists phieu_khach_hang_id_fkey;
alter table public.phieu
  add constraint phieu_khach_hang_id_fkey
  foreign key (khach_hang_id) references public.khach_hang(id) on delete set null;

alter table public.phieu drop constraint if exists phieu_cong_trinh_id_fkey;
alter table public.phieu
  add constraint phieu_cong_trinh_id_fkey
  foreign key (cong_trinh_id) references public.cong_trinh(id) on delete set null;

alter table public.phieu drop constraint if exists phieu_mac_be_tong_id_fkey;
alter table public.phieu
  add constraint phieu_mac_be_tong_id_fkey
  foreign key (mac_be_tong_id) references public.mac_be_tong(id) on delete set null;

alter table public.phieu drop constraint if exists phieu_tai_xe_id_fkey;
alter table public.phieu
  add constraint phieu_tai_xe_id_fkey
  foreign key (tai_xe_id) references public.tai_di_xe(id) on delete set null;

alter table public.phieu drop constraint if exists phieu_xe_id_fkey;
alter table public.phieu
  add constraint phieu_xe_id_fkey
  foreign key (xe_id) references public.xe(id) on delete set null;

alter table public.phieu drop constraint if exists phieu_created_by_fkey;
alter table public.phieu
  add constraint phieu_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;

-- 2.4 Nhật ký: xóa tài khoản vẫn giữ lịch sử (người thực hiện để trống id,
--     tên người vẫn còn trong cột nguoi_ten)
alter table public.nhat_ky drop constraint if exists nhat_ky_nguoi_thuc_hien_fkey;
alter table public.nhat_ky
  add constraint nhat_ky_nguoi_thuc_hien_fkey
  foreign key (nguoi_thuc_hien) references public.profiles(id) on delete set null;

-- =====================================================================
-- 3. RLS: CHỈ QUẢN TRỊ VIÊN ĐƯỢC XÓA PHIẾU VÀ ĐƠN HÀNG
-- =====================================================================
grant delete on public.phieu to authenticated;
grant delete on public.don_hang to authenticated;

drop policy if exists phieu_delete on public.phieu;
create policy phieu_delete on public.phieu
  for delete to authenticated
  using (public.la_quan_tri());

drop policy if exists don_hang_delete on public.don_hang;
create policy don_hang_delete on public.don_hang
  for delete to authenticated
  using (public.la_quan_tri());

-- Danh mục (05-rls.sql) và profiles (05-rls.sql) đã có policy DELETE chỉ
-- cho quản trị viên. Không cần thêm.

-- =====================================================================
-- 4. LỊCH SỬ KHI XÓA
-- =====================================================================

-- 4.1 Phiếu
create or replace function public.fn_ghi_nhat_ky_phieu()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ten       text;
  v_hanh_dong text;
begin
  select p.ho_ten into v_ten
  from public.profiles p
  where p.id = auth.uid();

  if tg_op = 'DELETE' then
    insert into public.nhat_ky
      (bang, ban_ghi_id, hanh_dong, nguoi_thuc_hien, nguoi_ten, gia_tri_truoc)
    values
      ('phieu', old.id, 'xoa', auth.uid(), coalesce(v_ten, ''),
       to_jsonb(old) - 'chu_ky_nguoi_dieu_hanh');
    return old;
  end if;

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

drop trigger if exists trg_phieu_03_nhat_ky on public.phieu;
create trigger trg_phieu_03_nhat_ky
  after insert or update or delete on public.phieu
  for each row execute function public.fn_ghi_nhat_ky_phieu();

-- 4.2 Đơn hàng
create or replace function public.fn_ghi_nhat_ky_don_hang()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ten       text;
  v_hanh_dong text;
  v_ly_do     text;
begin
  select p.ho_ten into v_ten
  from public.profiles p
  where p.id = auth.uid();

  if tg_op = 'DELETE' then
    insert into public.nhat_ky
      (bang, ban_ghi_id, hanh_dong, nguoi_thuc_hien, nguoi_ten, gia_tri_truoc)
    values
      ('don_hang', old.id, 'xoa', auth.uid(), coalesce(v_ten, ''), to_jsonb(old));
    return old;
  end if;

  if tg_op = 'INSERT' then
    insert into public.nhat_ky
      (bang, ban_ghi_id, hanh_dong, nguoi_thuc_hien, nguoi_ten, gia_tri_sau)
    values
      ('don_hang', new.id, 'tao', auth.uid(), coalesce(v_ten, ''), to_jsonb(new));
    return new;
  end if;

  -- Hủy -> Mới là khôi phục. Mọi thay đổi khác là sửa.
  if new.trang_thai = 'huy' and old.trang_thai <> 'huy' then
    v_hanh_dong := 'huy';
    v_ly_do := new.ly_do_huy;
  elsif old.trang_thai = 'huy' and new.trang_thai = 'moi' then
    v_hanh_dong := 'khoi_phuc';
    v_ly_do := 'Khôi phục đơn đã hủy';
  else
    v_hanh_dong := 'sua';
    v_ly_do := null;
  end if;

  insert into public.nhat_ky
    (bang, ban_ghi_id, hanh_dong, nguoi_thuc_hien, nguoi_ten,
     gia_tri_truoc, gia_tri_sau, ly_do)
  values
    ('don_hang', new.id, v_hanh_dong, auth.uid(), coalesce(v_ten, ''),
     to_jsonb(old), to_jsonb(new), v_ly_do);
  return new;
end;
$$;

drop trigger if exists trg_don_hang_03_nhat_ky on public.don_hang;
create trigger trg_don_hang_03_nhat_ky
  after insert or update or delete on public.don_hang
  for each row execute function public.fn_ghi_nhat_ky_don_hang();

-- 4.3 Tài khoản
create or replace function public.fn_ghi_nhat_ky_tai_khoan()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ten text;
begin
  select p.ho_ten into v_ten
  from public.profiles p
  where p.id = auth.uid();

  if tg_op = 'DELETE' then
    insert into public.nhat_ky
      (bang, ban_ghi_id, hanh_dong, nguoi_thuc_hien, nguoi_ten, gia_tri_truoc)
    values
      ('profiles', old.id, 'xoa', auth.uid(), coalesce(v_ten, ''),
       to_jsonb(old) - 'updated_at');
    return old;
  end if;

  if tg_op = 'INSERT' then
    insert into public.nhat_ky
      (bang, ban_ghi_id, hanh_dong, nguoi_thuc_hien, nguoi_ten, gia_tri_sau)
    values
      ('profiles', new.id, 'tao', auth.uid(), coalesce(v_ten, ''), to_jsonb(new));
    return new;
  end if;

  -- Không đổi gì (chỉ chạm updated_at) thì thôi, khỏi rác lịch sử.
  if to_jsonb(new) - 'updated_at' = to_jsonb(old) - 'updated_at' then
    return new;
  end if;

  insert into public.nhat_ky
    (bang, ban_ghi_id, hanh_dong, nguoi_thuc_hien, nguoi_ten,
     gia_tri_truoc, gia_tri_sau)
  values
    ('profiles', new.id, 'sua', auth.uid(), coalesce(v_ten, ''),
     to_jsonb(old) - 'updated_at', to_jsonb(new) - 'updated_at');
  return new;
end;
$$;

drop trigger if exists trg_profiles_nhat_ky on public.profiles;
create trigger trg_profiles_nhat_ky
  after insert or update or delete on public.profiles
  for each row execute function public.fn_ghi_nhat_ky_tai_khoan();

-- =====================================================================
-- 5. XÓA HẲN TÀI KHOẢN ĐĂNG NHẬP
--
--    Xóa auth.users thì hồ sơ profiles tự xóa theo (on delete cascade).
--    Chặn tự xóa chính mình và chặn xóa quản trị viên hoạt động cuối cùng,
--    để không ai tự khóa mình khỏi hệ thống.
-- =====================================================================
create or replace function public.xoa_tai_khoan(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_vai_tro text;
begin
  if not public.la_quan_tri() then
    raise exception 'Chỉ quản trị viên được xóa tài khoản';
  end if;

  if p_user_id is null then
    raise exception 'Không tìm thấy tài khoản này';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'Không thể tự xóa tài khoản của chính mình';
  end if;

  select p.vai_tro into v_vai_tro
  from public.profiles p
  where p.id = p_user_id;

  if not found then
    raise exception 'Không tìm thấy tài khoản này';
  end if;

  if v_vai_tro = 'quan_tri' and not exists (
    select 1
    from public.profiles p
    where p.vai_tro = 'quan_tri'
      and p.active
      and p.id <> p_user_id
  ) then
    raise exception 'Phải còn ít nhất một quản trị viên đang hoạt động';
  end if;

  delete from auth.users where id = p_user_id;
end;
$$;

revoke all on function public.xoa_tai_khoan(uuid) from public;
revoke all on function public.xoa_tai_khoan(uuid) from anon;
grant execute on function public.xoa_tai_khoan(uuid) to authenticated;

comment on function public.xoa_tai_khoan(uuid) is
  'Quản trị viên xóa hẳn một tài khoản. Không cho tự xóa hoặc xóa quản trị viên cuối cùng.';

-- =====================================================================
-- 6. KIỂM TRA NHANH SAU KHI CHẠY
-- =====================================================================
-- select policyname, cmd from pg_policies
--   where tablename in ('phieu', 'don_hang') order by tablename, policyname;
--   -> phiếu có DELETE, đơn hàng có DELETE.
--
-- select proname from pg_proc where proname = 'xoa_tai_khoan';
--   -> 1 dòng.
