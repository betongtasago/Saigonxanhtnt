-- =====================================================================
-- 11-lich-su-thao-tac.sql (bản cập nhật — chạy lại an toàn, chạy lại lần
--   nữa sau 21-khoi-phuc-don.sql để lịch sử phân biệt được HỦY và XÓA)
-- GHI LỊCH SỬ CHO ĐƠN HÀNG VÀ TÀI KHOẢN.
--
-- Chạy SAU 10-phieu-don-hang.sql.
-- Cách chạy: Supabase Dashboard -> SQL Editor -> New query -> dán -> Run.
-- Kỳ vọng: "Success. No rows returned".
--
-- VÌ SAO CẦN:
--   Người dùng hủy một đơn thì đơn được chuyển vào mục "Lịch sử thao tác"
--   để xem lại và khôi phục khi cần. Muốn vậy lịch sử phải ghi được:
--     tao        — lập đơn mới (hoặc sao chép ra đơn phát sinh)
--     sua        — sửa nội dung đơn
--     huy        — hủy đơn, kèm lý do
--     khoi_phuc  — đưa đơn đã hủy về trạng thái Mới
--   Và thao tác trên tài khoản (tạo, đổi vai trò, khóa/mở) cũng được ghi.
--
--   Phiếu và danh mục đã có trigger ghi lịch sử ở 02-functions.sql.
--   File này chỉ bổ sung đơn hàng, tài khoản và giá trị 'khoi_phuc'.
-- =====================================================================

-- =====================================================================
-- 1. CHO PHÉP HÀNH ĐỘNG 'khoi_phuc' TRONG BẢNG NHẬT KÝ
-- =====================================================================
alter table public.nhat_ky drop constraint if exists nhat_ky_hanh_dong_check;
alter table public.nhat_ky
  add constraint nhat_ky_hanh_dong_check
  check (hanh_dong in ('tao', 'sua', 'huy', 'xoa', 'khoi_phuc', 'bo_sung', 'danh_muc'));

-- =====================================================================
-- 2. LỊCH SỬ ĐƠN HÀNG
-- =====================================================================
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

  if tg_op = 'INSERT' then
    insert into public.nhat_ky
      (bang, ban_ghi_id, hanh_dong, nguoi_thuc_hien, nguoi_ten, gia_tri_sau)
    values
      ('don_hang', new.id, 'tao', auth.uid(), coalesce(v_ten, ''), to_jsonb(new));
    return new;
  end if;

  -- Hủy -> Mới là khôi phục. Đánh dấu xóa (21-khoi-phuc-don.sql) là
  -- 'xoa'. Mọi thay đổi khác là sửa.
  if new.trang_thai = 'huy' and old.trang_thai <> 'huy' then
    v_hanh_dong := 'huy';
    v_ly_do := new.ly_do_huy;
  elsif new.trang_thai = 'xoa' and old.trang_thai <> 'xoa' then
    v_hanh_dong := 'xoa';
    v_ly_do := 'Xóa khỏi danh sách (khôi phục được)';
  elsif old.trang_thai in ('huy', 'xoa') and new.trang_thai = 'moi' then
    v_hanh_dong := 'khoi_phuc';
    v_ly_do := 'Khôi phục đơn đã hủy / đã xóa';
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
  after insert or update on public.don_hang
  for each row execute function public.fn_ghi_nhat_ky_don_hang();

-- =====================================================================
-- 3. LỊCH SỬ TÀI KHOẢN (tạo, đổi vai trò, khóa / mở khóa, sửa họ tên)
-- =====================================================================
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
  after insert or update on public.profiles
  for each row execute function public.fn_ghi_nhat_ky_tai_khoan();

-- =====================================================================
-- KIỂM TRA NHANH SAU KHI CHẠY
-- =====================================================================
-- select tgname from pg_trigger
--   where tgname in ('trg_don_hang_03_nhat_ky', 'trg_profiles_nhat_ky');
--   -> 2 dòng.
--
-- select bang, hanh_dong, nguoi_ten, ly_do from public.nhat_ky
--   order by luc desc limit 10;
--   -> thấy các dòng đơn hàng (tao / sua / huy / khoi_phuc).
