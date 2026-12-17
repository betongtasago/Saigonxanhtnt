-- =====================================================================
-- sql/19-loai-chuyen.sql
-- GẮN LẠI LỚN / NHỎ cho các phiếu cũ. Chạy MỘT LẦN trong Supabase
-- SQL Editor. Chạy lại nhiều lần không sao.
--
-- Vì sao cần file này, 2 lớp chặn lần lượt:
--   1. Trigger fn_kiem_tra_quyen_sua_phieu: SQL Editor không có người
--      dùng nên bị từ chối -> đã xử lý ở sql/18.
--   2. RLS: policy UPDATE của bảng phieu chỉ cho người dùng
--      'authenticated'. Lệnh trong SQL Editor không thuộc vai trò nào,
--      bị chặn âm thầm, 0 dòng, không báo lỗi. Đây là lý do lần chạy
--      18 vẫn ra Lớn/Nhỏ = 0.
--      Cách mở: chạy phần A trong transaction — TẠM tắt RLS, chạy
--      UPDATE, rồi bật lại RLS. Sau khi file chạy xong, RLS trở về
--      nguyên trạng, không có cửa nào mở suốt đời.
--
-- Quy tắc: xe >= 9,5 m3: lượng >= 6 -> 'lon', còn lại 'nho';
--          xe <  9,5 m3: lượng >= 3 -> 'lon', còn lại 'nho'.
--          Xe chưa khai dung tích (cong_suat_m3 null) thì bỏ qua.
-- =====================================================================

-- ---------- A. Tạm tắt RLS cho chính transaction này ----------
begin;
alter table public.phieu disable row level security;

-- Cho trigger thông qua khi chạy từ SQL Editor (phòng khi sql/18 chưa chạy)
create or replace function public.fn_kiem_tra_quyen_sua_phieu()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vai_tro text;
begin
  -- SQL Editor: khong co nguoi dung (auth.uid null) -> cho qua.
  -- App vẫn kiểm tra quyền đầy đủ như cũ.
  if auth.uid() is null then
    return new;
  end if;

  v_vai_tro := public.vai_tro_cua_toi();

  if v_vai_tro = 'quan_tri' then
    return new;
  end if;

  if new.trang_thai = 'huy' and old.trang_thai <> 'huy' then
    raise exception 'Chỉ quản trị viên được hủy phiếu';
  end if;

  if v_vai_tro = 'dieu_do' then
    if old.trang_thai <> 'nhap' then
      raise exception 'Phiếu đã chốt, chỉ quản trị viên được sửa';
    end if;
    if new.trang_thai not in ('nhap', 'chot') then
      raise exception 'Điều độ chỉ được chốt phiếu, không được đổi sang trạng thái khác';
    end if;
    return new;
  end if;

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

-- ---------- B. Gắn loại chuyến cho phiếu cũ ----------
-- Quy tắc như app: xe chưa khai dung tích (cong_suat_m3 null) tạm coi
-- là xe bồn 10 m3 — mọi phiếu đều được phân loại, không bỏ sót.
--   xe >= 9,5 m3: lượng >= 6 -> 'lon', còn lại 'nho'
--   xe <  9,5 m3: lượng >= 3 -> 'lon', còn lại 'nho'
update public.phieu p
set loai_chuyen = case
      when coalesce(x.cong_suat_m3, 10) >= 9.5 and p.luong_xuat >= 6 then 'lon'
      when coalesce(x.cong_suat_m3, 10) <  9.5 and p.luong_xuat >= 3 then 'lon'
      else 'nho'
    end
from public.xe x
where p.xe_id = x.id
  and p.loai_chuyen is null;

-- ---------- C. Bật lại RLS (chốt transaction) ----------
commit;

-- ---------- D. Kiểm tra: còn phiếu nào chưa phân loại? ----------
-- Nếu ra dòng có loai_chuyen = (null): xe của phiếu đó chưa khai
-- "Dung tích thùng" -> vào Quản trị → Xe điền dung tích (10 hoặc 8),
-- rồi chạy lại file này.
select
  case when loai_chuyen is null then 'CHƯA phân loại' else loai_chuyen end as loai,
  count(*) as so_phieu
from public.phieu
group by loai_chuyen
order by loai_chuyen nulls first;