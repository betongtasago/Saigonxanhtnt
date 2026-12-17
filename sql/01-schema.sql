-- =====================================================================
-- 01-schema.sql
-- Webapp cấp hàng bê tông — CÔNG TY CỔ PHẦN SX KD DV BÊ TÔNG TSG TNT
-- Tạo toàn bộ bảng, khóa ngoại, ràng buộc và chỉ mục.
--
-- CÁCH CHẠY: Supabase Dashboard -> SQL Editor -> New query -> dán -> Run
-- THỨ TỰ BẮT BUỘC: 01 -> 02 -> 03 -> 04 -> 05
-- =====================================================================

create extension if not exists pgcrypto;

-- =====================================================================
-- 1. HỒ SƠ NGƯỜI DÙNG
--    Mỗi tài khoản đăng nhập (auth.users) có đúng 1 dòng ở đây.
--    Cột vai_tro quyết định quyền; các hàm RLS đọc bảng này.
-- =====================================================================
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  ho_ten     text not null default '',
  vai_tro    text not null default 'tai_xe'
             check (vai_tro in ('quan_tri', 'dieu_do', 'ke_toan', 'tai_xe')),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

comment on table  public.profiles          is 'Hồ sơ người dùng và nhóm quyền';
comment on column public.profiles.vai_tro  is 'quan_tri | dieu_do | ke_toan | tai_xe';

-- =====================================================================
-- 2. DANH MỤC
--    Dùng cờ active thay vì xóa, để phiếu cũ không gãy khóa ngoại.
-- =====================================================================

-- 2.1 Khách hàng
create table if not exists public.khach_hang (
  id         uuid primary key default gen_random_uuid(),
  ma         text not null default '',
  ten        text not null,
  dia_chi    text not null default '',
  dien_thoai text not null default '',
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  constraint khach_hang_ten_key unique (ten)
);

-- 2.2 Công trình (thuộc một khách hàng, có địa điểm mặc định)
create table if not exists public.cong_trinh (
  id            uuid primary key default gen_random_uuid(),
  ma            text not null default '',
  ten           text not null,
  khach_hang_id uuid references public.khach_hang(id) on delete restrict,
  dia_diem      text not null default '',
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  constraint cong_trinh_ten_key unique (ten)
);

-- 2.3 Tài xế (user_id nối tới tài khoản đăng nhập của tài xế, có thể để trống)
create table if not exists public.tai_di_xe (
  id            uuid primary key default gen_random_uuid(),
  ma            text not null default '',
  ho_ten        text not null,
  dien_thoai    text not null default '',
  user_id       uuid references public.profiles(id) on delete set null,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  constraint tai_di_xe_ho_ten_key unique (ho_ten)
);

-- 2.4 Xe (gắn tài xế mặc định để chọn nhanh)
create table if not exists public.xe (
  id         uuid primary key default gen_random_uuid(),
  ma         text not null default '',
  bien_so    text not null,
  tai_xe_id  uuid references public.tai_di_xe(id) on delete set null,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  constraint xe_bien_so_key unique (bien_so)
);

-- 2.5 Mác bê tông
--     ma_mac chỉ được LƯU và HIỂN THỊ đúng giá trị nhập vào.
--     Không suy luận ý nghĩa các ký tự trong mã.
create table if not exists public.mac_be_tong (
  id         uuid primary key default gen_random_uuid(),
  ma_mac     text not null,
  ten_mac    text not null,
  do_sut     text not null default '',
  don_vi     text not null default 'm3',
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  constraint mac_be_tong_ma_mac_key unique (ma_mac)
);

-- =====================================================================
-- 3. PHIẾU GIAO NHẬN BÊ TÔNG  (nguồn dữ liệu duy nhất của toàn hệ thống)
--
--    * id: UUID sinh ngay trên trình duyệt -> đẩy lại nhiều lần vẫn 1 phiếu
--    * so_phieu: duy nhất toàn hệ thống (ràng buộc unique bên dưới)
--    * Các cột *_ten / ma_mac / do_sut là BẢN CHỤP tại thời điểm lập phiếu.
--      Nhờ vậy đổi tên danh mục về sau không làm thay đổi phiếu đã in.
--    * cong_don KHÔNG lưu ở đây — do view v_phieu tính (xem 03-views.sql)
-- =====================================================================
create table if not exists public.phieu (
  -- ---------- đầu phiếu ----------
  id              uuid primary key,                        -- UUID từ trình duyệt
  so_phieu        text not null,                           -- A0012 = mã máy + số thứ tự trong ngày
  ky_hieu         text not null default 'TSG',
  ngay_lap        date not null default current_date,
  so_trang        text not null default '1',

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
  don_vi          text not null default 'm3',
  do_sut          text not null default '',
  luong_xuat      numeric(12, 2) not null check (luong_xuat > 0),
  ghi_chu         text not null default '',

  -- ---------- vận chuyển ----------
  tai_xe_id       uuid references public.tai_di_xe(id) on delete restrict,
  tai_xe_ten      text not null default '',
  xe_id           uuid references public.xe(id) on delete restrict,
  so_xe           text not null default '',
  niem_chi        text not null default '',
  gio_khoi_hanh   timestamptz,
  gio_den         timestamptz,
  gio_xa_bom      timestamptz,
  gio_cham_dut    timestamptz,

  -- ---------- chữ ký NGƯỜI ĐIỀU HÀNH (PNG base64 vẽ trên canvas) ----------
  -- Tài xế KHÔNG ký trên phiếu này; ô "Đại Diện Bên Giao" và
  -- "Đại Diện Bên Nhận" ký tay trên giấy khi in ra.
  chu_ky_nguoi_dieu_hanh text,
  chu_ky_luc             timestamptz,

  -- ---------- trạng thái và kiểm soát ----------
  trang_thai      text not null default 'nhap'
                  check (trang_thai in ('nhap', 'chot', 'huy')),
  ly_do_huy       text,

  -- version: tăng mỗi lần sửa -> dùng để phát hiện hai người sửa cùng lúc
  version         integer not null default 1,

  -- thiet_bi + so_thu_tu: mã máy 1 ký tự + bộ đếm cục bộ của máy đó.
  -- Số phiếu = thiet_bi || so_thu_tu (4 chữ số), ví dụ A0012.
  -- Bộ đếm KHÔNG reset theo ngày, chỉ tăng, nên không bao giờ trùng.
  -- Quản trị viên gán cho mỗi máy một chữ cái khác nhau ở trang quản trị.
  thiet_bi        text not null default 'A',
  so_thu_tu       integer not null default 0,

  created_by      uuid references public.profiles(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint phieu_so_phieu_key unique (so_phieu),
  constraint phieu_gio_den_sau_khoi_hanh
    check (gio_den is null or gio_khoi_hanh is null or gio_den >= gio_khoi_hanh),
  constraint phieu_cham_dut_sau_xa_bom
    check (gio_cham_dut is null or gio_xa_bom is null or gio_cham_dut >= gio_xa_bom)
);

comment on table  public.phieu             is 'Phiếu giao nhận bê tông — chỉ trang cấp hàng ghi vào bảng này. Cột cong_don KHÔNG có ở đây: đọc từ view v_phieu (03-views.sql)';
comment on column public.phieu.thiet_bi    is 'Mã máy 1 ký tự (A-Z). Mỗi máy cấp hàng một chữ khác nhau, ghép với so_thu_tu thành số phiếu';

-- =====================================================================
-- 4. NHẬT KÝ THAO TÁC (ai, làm gì, lúc nào, trước và sau)
--    Ghi tự động bằng trigger ở 02-functions.sql — người dùng không ghi tay.
-- =====================================================================
create table if not exists public.nhat_ky (
  id              bigserial primary key,
  bang            text not null,
  ban_ghi_id      uuid,
  hanh_dong       text not null
                  check (hanh_dong in ('tao', 'sua', 'huy', 'bo_sung', 'danh_muc')),
  nguoi_thuc_hien uuid references public.profiles(id),
  nguoi_ten       text not null default '',
  luc             timestamptz not null default now(),
  gia_tri_truoc   jsonb,
  gia_tri_sau     jsonb,
  ly_do           text
);

comment on table public.nhat_ky is 'Nhật ký thao tác, chỉ quản trị viên đọc được';

-- =====================================================================
-- 5. CHỈ MỤC
-- =====================================================================

-- Báo cáo lọc theo ngày giao
create index if not exists idx_phieu_ngay_giao
  on public.phieu (ngay_giao desc);

-- View lũy kế: partition + order đúng thứ tự này
create index if not exists idx_phieu_luy_ke
  on public.phieu (cong_trinh_id, mac_be_tong_id, ngay_giao, created_at, so_thu_tu);

-- Tài xế chỉ thấy phiếu của mình
create index if not exists idx_phieu_tai_xe
  on public.phieu (tai_xe_id, ngay_giao desc);

-- Lọc theo trạng thái
create index if not exists idx_phieu_trang_thai
  on public.phieu (trang_thai);

-- Đồng bộ / phân trang theo thời điểm tạo
create index if not exists idx_phieu_created_at
  on public.phieu (created_at desc);

create index if not exists idx_nhat_ky_luc
  on public.nhat_ky (luc desc);

create index if not exists idx_nhat_ky_ban_ghi
  on public.nhat_ky (ban_ghi_id);

create index if not exists idx_tai_di_xe_user
  on public.tai_di_xe (user_id);

create index if not exists idx_cong_trinh_khach_hang
  on public.cong_trinh (khach_hang_id);
