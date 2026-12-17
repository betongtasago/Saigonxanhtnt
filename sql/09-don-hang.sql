-- =====================================================================
-- 09-don-hang.sql
-- ĐƠN HÀNG — bước chuẩn bị trước khi cấp hàng.
--
-- Chạy SAU 08-sua-quyen-view.sql (hoặc sau 05-rls.sql nếu chưa chạy 08).
-- Cách chạy: Supabase Dashboard -> SQL Editor -> New query -> dán -> Run.
-- Kỳ vọng: "Success. No rows returned".
--
-- CÓ HAI LOẠI ĐƠN:
--   chinh      — đơn hàng chính. Kế toán và điều độ lập.
--   phat_sinh  — đơn hàng phát sinh. Chỉ điều độ lập. Có thể tạo bằng cách
--                sao chép từ một đơn chính; khi đó don_goc_id trỏ về đơn gốc.
--
-- VÌ SAO TÁCH ĐƠN HÀNG RA KHỎI PHIẾU:
--   Đơn hàng là KẾ HOẠCH giao bê tông. Phiếu là CHỨNG TỪ của từng chuyến xe.
--   Một đơn có thể có nhiều phiếu. Đơn sửa được; phiếu đã in thì không.
--
-- SỐ ĐƠN: DH0001 cho đơn chính, PS0001 cho đơn phát sinh. Số do trigger
-- cấp từ sequence, không do trình duyệt gửi lên — hai người lập cùng lúc
-- cũng không trùng.
-- =====================================================================

-- =====================================================================
-- 1. BẢNG ĐƠN HÀNG
-- =====================================================================
create table if not exists public.don_hang (
  id              uuid primary key default gen_random_uuid(),

  loai            text not null default 'chinh'
                  check (loai in ('chinh', 'phat_sinh')),

  -- Số đơn và số đơn gốc: trigger điền, không nhập tay.
  so_don          text not null,
  don_goc_id      uuid references public.don_hang(id) on delete set null,
  don_goc_so      text not null default '',

  -- ---------- khách hàng / công trình ----------
  khach_hang_id   uuid references public.khach_hang(id) on delete restrict,
  khach_hang_ten  text not null default '',
  cong_trinh_id   uuid references public.cong_trinh(id) on delete restrict,
  cong_trinh_ten  text not null default '',
  dia_diem        text not null default '',
  hang_muc        text not null default '',
  ngay_giao       date not null,

  -- ---------- hàng hóa ----------
  mac_be_tong_id  uuid references public.mac_be_tong(id) on delete restrict,
  ma_mac          text not null default '',
  mac_be_tong_ten text not null default '',
  do_sut          text not null default '',
  don_vi          text not null default 'm3',
  khoi_luong      numeric(12, 2) not null
                  check (khoi_luong > 0),
  ghi_chu         text not null default '',

  -- ---------- trạng thái ----------
  --   moi : còn hiệu lực, dùng để cấp hàng
  --   huy : đã hủy, phải ghi lý do. Không xóa dữ liệu.
  trang_thai      text not null default 'moi'
                  check (trang_thai in ('moi', 'huy')),
  ly_do_huy       text,

  -- ---------- người lập ----------
  created_by      uuid references public.profiles(id),
  nguoi_tao_ten   text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint don_hang_so_don_key unique (so_don)
);

-- Chạy lại file này sau khi đã có bảng từ bản trước: thêm cột còn thiếu
-- và siết ràng buộc. Câu lệnh dưới không làm mất dữ liệu đã có.
alter table public.don_hang add column if not exists don_goc_so text not null default '';
alter table public.don_hang alter column so_don set not null;
alter table public.don_hang alter column khoi_luong drop default;

comment on table  public.don_hang             is 'Đơn hàng bê tông: đơn chính (kế toán, điều độ) và đơn phát sinh (điều độ)';
comment on column public.don_hang.loai        is 'chinh | phat_sinh';
comment on column public.don_hang.so_don      is 'DH0001 (chính) hoặc PS0001 (phát sinh). Trigger cấp, không sửa tay';
comment on column public.don_hang.don_goc_id  is 'Đơn chính đã được sao chép ra đơn phát sinh này';
comment on column public.don_hang.don_goc_so  is 'Số của đơn gốc, chép sẵn để hiện trên danh sách';

-- =====================================================================
-- 2. SEQUENCE CẤP SỐ ĐƠN
--    Hai dải số riêng để nhìn số là biết loại đơn.
-- =====================================================================
create sequence if not exists public.don_hang_chinh_seq;
create sequence if not exists public.don_hang_phat_sinh_seq;

-- =====================================================================
-- 3. TRIGGER: CẤP SỐ ĐƠN, ÉP NGƯỜI TẠO, KIỂM TRA ĐƠN GỐC
-- =====================================================================
create or replace function public.fn_don_hang_truoc_khi_tao()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ten text;
begin
  -- Số đơn luôn do trigger cấp. Client gửi lên gì cũng bị bỏ qua, nên
  -- không ai tạo được hai đơn cùng số hoặc số tự đặt.
  if new.loai = 'phat_sinh' then
    new.so_don := 'PS' || lpad(nextval('public.don_hang_phat_sinh_seq')::text, 4, '0');
  else
    new.so_don := 'DH' || lpad(nextval('public.don_hang_chinh_seq')::text, 4, '0');
  end if;

  -- Đơn phát sinh chỉ được trỏ về đơn CHÍNH. Chặn chuỗi sao chép
  -- phát sinh -> phát sinh, vì như vậy không còn biết đơn gốc là đơn nào.
  -- Đọc luôn số đơn gốc để danh sách khỏi phải nối bảng.
  new.don_goc_so := '';
  if new.don_goc_id is not null then
    select d.so_don into new.don_goc_so
    from public.don_hang d
    where d.id = new.don_goc_id and d.loai = 'chinh';

    if new.don_goc_so is null then
      raise exception 'Đơn gốc phải là đơn hàng chính và phải còn trong hệ thống';
    end if;
  end if;

  -- Người tạo lấy từ phiên đăng nhập, không tin giá trị client gửi.
  new.created_by := auth.uid();
  select p.ho_ten into v_ten from public.profiles p where p.id = auth.uid();
  new.nguoi_tao_ten := coalesce(v_ten, '');
  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.fn_don_hang_truoc_khi_sua()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Số đơn, loại đơn và đơn gốc là thông tin định danh: không cho đổi.
  new.so_don         := old.so_don;
  new.loai           := old.loai;
  new.don_goc_id     := old.don_goc_id;
  new.don_goc_so     := old.don_goc_so;
  new.created_by     := old.created_by;
  new.nguoi_tao_ten  := old.nguoi_tao_ten;
  new.created_at     := old.created_at;
  new.updated_at     := now();
  return new;
end;
$$;

drop trigger if exists trg_don_hang_00_truoc_khi_tao on public.don_hang;
create trigger trg_don_hang_00_truoc_khi_tao
  before insert on public.don_hang
  for each row execute function public.fn_don_hang_truoc_khi_tao();

drop trigger if exists trg_don_hang_01_truoc_khi_sua on public.don_hang;
create trigger trg_don_hang_01_truoc_khi_sua
  before update on public.don_hang
  for each row execute function public.fn_don_hang_truoc_khi_sua();

-- =====================================================================
-- 4. SAO CHÉP ĐƠN CHÍNH SANG ĐƠN PHÁT SINH
--
--    Đặt trong database để chỉ có MỘT danh sách cột được chép. Nếu chép
--    bằng JavaScript, thêm một cột mới vào bảng là bản sao thiếu cột đó
--    mà không ai báo lỗi.
--
--    security invoker: hàm chạy dưới quyền người gọi, nên RLS vẫn chặn.
--    Kế toán gọi hàm này sẽ bị RLS từ chối, đúng ý đồ.
-- =====================================================================
create or replace function public.sao_chep_don_hang(p_id uuid)
returns public.don_hang
language plpgsql
security invoker
set search_path = public
as $$
declare
  goc public.don_hang;
  moi public.don_hang;
begin
  select * into goc from public.don_hang where id = p_id;

  if not found then
    raise exception 'Không tìm thấy đơn gốc';
  end if;
  if goc.loai <> 'chinh' then
    raise exception 'Chỉ sao chép được từ đơn hàng chính';
  end if;
  if goc.trang_thai = 'huy' then
    raise exception 'Đơn gốc đã hủy, không sao chép được';
  end if;

  insert into public.don_hang (
    loai, don_goc_id,
    khach_hang_id, khach_hang_ten, cong_trinh_id, cong_trinh_ten,
    dia_diem, hang_muc, ngay_giao,
    mac_be_tong_id, ma_mac, mac_be_tong_ten, do_sut, don_vi,
    khoi_luong, ghi_chu
  ) values (
    'phat_sinh', goc.id,
    goc.khach_hang_id, goc.khach_hang_ten, goc.cong_trinh_id, goc.cong_trinh_ten,
    goc.dia_diem, goc.hang_muc, goc.ngay_giao,
    goc.mac_be_tong_id, goc.ma_mac, goc.mac_be_tong_ten, goc.do_sut, goc.don_vi,
    goc.khoi_luong, goc.ghi_chu
  )
  returning * into moi;

  return moi;
end;
$$;

revoke all on function public.sao_chep_don_hang(uuid) from public, anon;
grant execute on function public.sao_chep_don_hang(uuid) to authenticated;

-- =====================================================================
-- 5. CHỈ MỤC
-- =====================================================================
-- Danh sách đơn luôn lọc theo loại và sắp mới nhất trước.
create index if not exists idx_don_hang_loai_tao
  on public.don_hang (loai, created_at desc);

create index if not exists idx_don_hang_trang_thai
  on public.don_hang (trang_thai);

-- =====================================================================
-- 6. RLS — QUYỀN THẬT NẰM Ở ĐÂY
--
--    Đọc:   quản trị, điều độ, kế toán. Tài xế không thấy đơn hàng.
--    Tạo:   quản trị, điều độ tạo cả hai loại.
--           Kế toán chỉ tạo đơn CHÍNH.
--    Sửa:   giống quyền tạo. Kế toán chỉ sửa đơn chính.
--    Xóa:   không ai. Sai thì đổi trang_thai = 'huy' kèm lý do.
-- =====================================================================
alter table public.don_hang enable row level security;

revoke all on public.don_hang from anon;
grant select, insert, update on public.don_hang to authenticated;

drop policy if exists don_hang_select on public.don_hang;
create policy don_hang_select on public.don_hang
  for select to authenticated
  using (
    public.la_quan_tri()
    or public.la_dieu_do()
    or public.la_ke_toan()
  );

drop policy if exists don_hang_insert on public.don_hang;
create policy don_hang_insert on public.don_hang
  for insert to authenticated
  with check (
    public.la_quan_tri()
    or public.la_dieu_do()
    or (public.la_ke_toan() and loai = 'chinh')
  );

drop policy if exists don_hang_update on public.don_hang;
create policy don_hang_update on public.don_hang
  for update to authenticated
  using (
    public.la_quan_tri()
    or public.la_dieu_do()
    or (public.la_ke_toan() and loai = 'chinh')
  )
  with check (
    public.la_quan_tri()
    or public.la_dieu_do()
    or (public.la_ke_toan() and loai = 'chinh')
  );

-- Sequence: chỉ dùng bên trong trigger security definer, nên thu hồi
-- quyền gọi trực tiếp. Không ai cần nextval từ trình duyệt.
revoke all on sequence public.don_hang_chinh_seq from public, anon, authenticated;
revoke all on sequence public.don_hang_phat_sinh_seq from public, anon, authenticated;

-- =====================================================================
-- 7. KIỂM TRA NHANH SAU KHI CHẠY
-- =====================================================================
-- select tablename, rowsecurity from pg_tables where tablename = 'don_hang';
--   -> rowsecurity = true
--
-- select policyname, cmd from pg_policies where tablename = 'don_hang';
--   -> đúng 3 policy: INSERT, SELECT, UPDATE. Không có DELETE.
--
-- select loai, so_don, don_goc_so, khach_hang_ten, ngay_giao, khoi_luong
--   from public.don_hang order by created_at desc limit 10;
