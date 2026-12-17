-- =====================================================================
-- sql/18-sua-loai-chuyen-cu.sql
-- Cho phép SQL Editor chỉnh phiếu trực tiếp + gắn lại LỚN / NHỎ cho
-- các phiếu CŨ chưa có loại chuyến.
--
-- Vì sao cần: phiáº¿u cã trigger fn_kiem_tra_quyen_sua_phieu() kiểm tra
-- quyền. SQL Editor chạy trên database không qua người dùng nào
-- (auth.uid() rỗng), nên trigger từ chối "Bạn không có quyền sửa phiếu".
-- Step 1 sửa trigger: lệnh chạy từ SQL Editor (không đăng nhập người
-- dùng) được phép — ai mở được SQL Editor là quản trị database rồi.
-- Ứng dụng vẫn kiểm tra quyền đầy đủ như cũ.
--
-- CHẠY MỘT LẦN trong Supabase SQL Editor. Chạy lại nhiều lần không sao.
-- =====================================================================

-- ---------- 1.Trigger: cho SQL Editor (auth.uid() rỗng) ----------
create or replace function public.fn_kiem_tra_quyen_sua_phieu()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vai_tro text;
begin
  -- SQL Editor chay TRUC TIEP tren database (Postgres), khong qua
  -- nguoi dung nao: auth.uid() rong. Day la cach chay script chinh sua
  -- du lieu cua quan tri he thong — cho phep, vi ai mo duoc SQL Editor
  -- la nguoi quan tri database roi.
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

-- ---------- 2. Gắn loại chuyến cho phiếu CŨ ----------
-- Xe chưa khai dung tích (cong_suat_m3 null) thì bỏ qua, không đoán.
-- (Nếu anh đã chạy câu "update public.xe set cong_suat_m3 = 10 ..."
--  hôm trước và thành công, các xe đã có 10.)
update public.phieu p
set loai_chuyen = case
      when x.cong_suat_m3 >= 9.5 and p.luong_xuat >= 6 then 'lon'
      when x.cong_suat_m3 <  9.5 and p.luong_xuat >= 3 then 'lon'
      else 'nho'
    end
from public.xe x
where p.xe_id = x.id
  and p.loai_chuyen is null
  and x.cong_suat_m3 is not null;

-- ---------- 3. Kiểm tra kết quả ----------
select loai_chuyen, count(*) as so_phieu
from public.phieu
where trang_thai <> 'huy'
group by loai_chuyen
order by loai_chuyen nulls last;