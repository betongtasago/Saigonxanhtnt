-- =====================================================================
-- 05-rls.sql
-- Row Level Security — lớp bảo vệ thật sự của dữ liệu.
--
-- Chạy SAU 04-seed.sql
--
-- NGUYÊN TẮC: giao diện chỉ ẩn/hiện nút cho đẹp. Quyền thật nằm ở đây.
-- Người dùng mở DevTools, gọi thẳng API bằng anon key cũng không đọc và
-- không sửa được gì ngoài phạm vi được cấp.
-- =====================================================================

-- =====================================================================
-- 0. TẮT QUYỀN MẶC ĐỊNH CỦA KHÁCH VÃNG LAI
--    Supabase cấp sẵn quyền cho role anon. Ta thu hồi hết, chỉ cấp lại
--    cho role authenticated (người đã đăng nhập).
-- =====================================================================
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Hàm: mặc định Postgres cho PUBLIC gọi được. Thu hồi hết rồi cấp lại
-- đúng cho người đã đăng nhập (policy RLS cần gọi các hàm vai trò).
revoke all on all functions in schema public from public;
revoke all on all functions in schema public from anon;

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Bảng nhật ký: người dùng chỉ được ĐỌC (và chỉ quản trị viên, xem mục 4)
revoke insert, update, delete on public.nhat_ky from authenticated;

-- =====================================================================
-- 1. BẬT RLS
--    Bật RLS mà không có policy nào = chặn sạch. Đó là mặc định an toàn.
-- =====================================================================
alter table public.profiles     enable row level security;
alter table public.khach_hang   enable row level security;
alter table public.cong_trinh   enable row level security;
alter table public.tai_di_xe    enable row level security;
alter table public.xe           enable row level security;
alter table public.mac_be_tong  enable row level security;
alter table public.phieu        enable row level security;
alter table public.nhat_ky      enable row level security;

-- =====================================================================
-- 2. PROFILES
--    Ai cũng đọc được dòng của mình (để biết vai trò). Quản trị viên đọc
--    tất cả. Chỉ quản trị viên đổi vai trò / khóa tài khoản.
-- =====================================================================
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.la_quan_tri());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.la_quan_tri())
  with check (id = auth.uid() or public.la_quan_tri());

drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles
  for delete to authenticated
  using (public.la_quan_tri());

-- Không có policy INSERT: dòng profiles do trigger security definer tạo.
-- Người dùng không thể tự chèn hồ sơ với vai trò tùy ý.

-- Chặn tự nâng quyền: RLS không phân biệt được theo CỘT, nên phải dùng trigger.
create or replace function public.fn_chan_tu_nang_quyen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- auth.uid() = null nghĩa là đang chạy từ SQL Editor / service_role,
  -- tức là quản trị viên hệ thống, không phải một phiên người dùng.
  -- Không có nhánh này thì chính bạn cũng không sửa được vai trò bằng SQL.
  if auth.uid() is null then
    return new;
  end if;

  if public.la_quan_tri() then
    return new;
  end if;

  -- Người thường chỉ được sửa họ tên của chính mình
  if new.vai_tro is distinct from old.vai_tro
     or new.active is distinct from old.active
     or new.email  is distinct from old.email then
    raise exception 'Chỉ quản trị viên được đổi vai trò hoặc khóa tài khoản';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_chan_tu_nang_quyen on public.profiles;
create trigger trg_chan_tu_nang_quyen
  before update on public.profiles
  for each row execute function public.fn_chan_tu_nang_quyen();

-- =====================================================================
-- 3. DANH MỤC (5 bảng)
--    Đọc: mọi người đã đăng nhập (cần cho ô chọn ở trang cấp hàng).
--    Ghi: quản trị viên + điều độ. Xóa: chỉ quản trị viên.
--    Khuyến nghị dùng cờ active = false thay vì xóa.
-- =====================================================================
do $$
declare
  t text;
begin
  foreach t in array array['khach_hang', 'cong_trinh', 'tai_di_xe', 'xe', 'mac_be_tong']
  loop
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format(
      'create policy %1$s_select on public.%1$s
       for select to authenticated using (true)', t);

    execute format('drop policy if exists %1$s_insert on public.%1$s', t);
    execute format(
      'create policy %1$s_insert on public.%1$s
       for insert to authenticated
       with check (public.la_quan_tri() or public.la_dieu_do())', t);

    execute format('drop policy if exists %1$s_update on public.%1$s', t);
    execute format(
      'create policy %1$s_update on public.%1$s
       for update to authenticated
       using (public.la_quan_tri() or public.la_dieu_do())
       with check (public.la_quan_tri() or public.la_dieu_do())', t);

    execute format('drop policy if exists %1$s_delete on public.%1$s', t);
    execute format(
      'create policy %1$s_delete on public.%1$s
       for delete to authenticated using (public.la_quan_tri())', t);
  end loop;
end;
$$;

-- =====================================================================
-- 4. NHẬT KÝ
--    Chỉ quản trị viên đọc. Không ai ghi tay: trigger security definer
--    ghi hộ, nên không cần policy INSERT/UPDATE/DELETE.
-- =====================================================================
drop policy if exists nhat_ky_select on public.nhat_ky;
create policy nhat_ky_select on public.nhat_ky
  for select to authenticated
  using (public.la_quan_tri());

-- =====================================================================
-- 5. PHIẾU — trái tim của hệ thống
-- =====================================================================

-- 5.1 ĐỌC
--     Quản trị viên, điều độ, kế toán: thấy tất cả.
--     Tài xế: chỉ thấy phiếu có tai_xe_id trùng hồ sơ tài xế gắn với
--     tài khoản đang đăng nhập.
drop policy if exists phieu_select on public.phieu;
create policy phieu_select on public.phieu
  for select to authenticated
  using (
    public.duoc_xem_tat_ca()
    or (public.la_tai_xe() and tai_xe_id = public.tai_xe_id_cua_toi())
  );

-- 5.2 TẠO
--     Chỉ quản trị viên và điều độ.
--     created_by không cần kiểm ở đây: trigger trg_phieu_00_truoc_khi_tao
--     chạy TRƯỚC khi RLS kiểm dòng, và nó ghi đè created_by = auth.uid().
--     Client có gửi lên giá trị gì cũng bị thay bằng người thật.
drop policy if exists phieu_insert on public.phieu;
create policy phieu_insert on public.phieu
  for insert to authenticated
  with check (public.duoc_cap_hang());

-- 5.3 SỬA
--     Quản trị viên: mọi phiếu, mọi trạng thái.
--     Điều độ: chỉ phiếu còn nháp, và chỉ được chốt (nhap -> chot).
--     Tài xế: chỉ phiếu của mình (trigger 02-functions.sql giới hạn
--     tiếp xuống mức cột: chỉ được bổ sung giờ đến / xả bơm / chấm dứt /
--     ghi chú).
--
--     using  = dòng nào được phép chạm vào
--     with check = dòng sau khi sửa phải thỏa điều kiện gì
drop policy if exists phieu_update on public.phieu;
create policy phieu_update on public.phieu
  for update to authenticated
  using (
    public.la_quan_tri()
    or (public.la_dieu_do() and trang_thai = 'nhap')
    or (public.la_tai_xe() and tai_xe_id = public.tai_xe_id_cua_toi())
  )
  with check (
    public.la_quan_tri()
    or (public.la_dieu_do() and trang_thai in ('nhap', 'chot'))
    or (public.la_tai_xe() and tai_xe_id = public.tai_xe_id_cua_toi())
  );

-- 5.4 XÓA
--     KHÔNG AI ĐƯỢC XÓA. Phiếu là chứng từ đã in và đã giao cho khách.
--     Sai thì đánh dấu trang_thai = 'huy' kèm lý do, để còn truy vết.
--     Không tạo policy DELETE nào ở đây, đó chính là điều đang muốn.

-- =====================================================================
-- 7. BẬT REALTIME CHO BẢNG PHIẾU
--    Trang báo cáo tự cập nhật khi có phiếu mới hoặc phiếu bị sửa.
--    replica identity full: sự kiện UPDATE mang theo cả giá trị cũ, đủ
--    để client biết phiếu nào vừa đổi mà không phải tải lại toàn bộ.
-- =====================================================================
alter table public.phieu replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'phieu'
  ) then
    alter publication supabase_realtime add table public.phieu;
  end if;
end;
$$;

-- =====================================================================
-- 8. KIỂM TRA NHANH SAU KHI CHẠY
--    Chạy 3 câu dưới để xác nhận RLS đã bật đúng.
-- =====================================================================
-- select tablename, rowsecurity from pg_tables
--   where schemaname = 'public' order by tablename;
--   -> cả 8 bảng phải có rowsecurity = true

-- select tablename, policyname, cmd from pg_policies
--   where schemaname = 'public' order by tablename, policyname;
--   -> phieu phải có đúng 3 policy: INSERT, SELECT, UPDATE (không có DELETE)

-- select * from public.v_phieu limit 5;
--   -> chạy được, cột cong_don có giá trị
