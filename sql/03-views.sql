-- =====================================================================
-- 03-views.sql
-- View lũy kế và view tổng hợp cho báo cáo.
--
-- Chạy SAU 02-functions.sql
--
-- VÌ SAO DÙNG VIEW: trang cấp hàng, trang báo cáo và bản in đều đọc
-- đúng một cột cong_don do Postgres tính. Không có đường nào để ba nơi
-- ra ba con số khác nhau, vì chỉ có MỘT phép tính duy nhất tồn tại.
-- =====================================================================

-- =====================================================================
-- A. VIEW CHÍNH: v_phieu
--
--    Cột cong_don = tổng luong_xuat lũy kế của CÙNG công trình và
--    CÙNG mác bê tông, từ phiếu đầu tiên đến hết phiếu đang xét.
--
--    Quy tắc:
--    - Phiếu đã hủy KHÔNG được cộng vào lũy kế của bất kỳ ai.
--    - Phiếu đã hủy vẫn hiện trong view (để báo cáo in được chữ ĐÃ HỦY)
--      nhưng cong_don = null.
--    - Thứ tự cộng: ngay_giao -> created_at -> so_thu_tu -> id.
--      Thêm id ở cuối để thứ tự tuyệt đối xác định, không bao giờ nhập nhằng.
--
--    MẸO Ở PARTITION BY: biểu thức
--        case when trang_thai = 'huy' then id else null end
--    đẩy mỗi phiếu hủy vào một nhóm riêng chỉ có một dòng, nên nó không
--    làm lệch tổng của nhóm thật. Nhờ vậy một câu SQL vừa giữ được
--    phiếu hủy, vừa loại nó khỏi phép cộng.
-- =====================================================================
-- VÌ SAO DROP TRƯỚC KHI TẠO: `select p.*` được Postgres mở rộng thành
-- danh sách cột ngay lúc tạo view. Nếu sau đó bảng phieu có thêm cột
-- (ma_mac, do_sut, hang_muc, don_hang_id...), phải tạo lại view mới thấy
-- các cột mới. `create or replace view` không chèn được cột vào giữa, nên
-- drop rồi tạo lại cho chắc. Không view nào khác phụ thuộc v_phieu.
drop view if exists public.v_phieu;

create view public.v_phieu
with (security_invoker = true)   -- RLS của bảng phieu vẫn có hiệu lực
as
select
  p.*,
  case
    when p.trang_thai = 'huy' then null
    else sum(p.luong_xuat) over (
           partition by p.cong_trinh_id, p.mac_be_tong_id,
                        case when p.trang_thai = 'huy' then p.id else null end
           order by p.ngay_giao, p.created_at, p.so_thu_tu, p.id
           rows between unbounded preceding and current row
         )
  end as cong_don
from public.phieu p;

comment on view public.v_phieu is
  'Phiếu kèm cột cong_don (lũy kế theo công trình + mác bê tông, không tính phiếu hủy). Nguồn duy nhất cho trang cấp hàng, báo cáo và bản in.';

-- View vừa tạo lại cần được cấp quyền đọc cho người đã đăng nhập.
grant select on public.v_phieu to authenticated;
revoke all on public.v_phieu from anon;

-- =====================================================================
-- B. VIEW TỔNG HỢP THEO CÔNG TRÌNH + MÁC BÊ TÔNG
--    Lũy kế khối lượng và số chuyến. Bỏ phiếu hủy.
-- =====================================================================
create or replace view public.v_tong_hop_cong_trinh_mac
with (security_invoker = true)
as
select
  p.cong_trinh_id,
  p.cong_trinh_ten,
  p.khach_hang_ten,
  p.mac_be_tong_id,
  p.ma_mac,
  p.mac_be_tong_ten,
  p.don_vi,
  count(*)              as so_chuyen,
  sum(p.luong_xuat)     as tong_khoi_luong,
  min(p.ngay_giao)      as ngay_dau,
  max(p.ngay_giao)      as ngay_cuoi
from public.phieu p
where p.trang_thai <> 'huy'
group by
  p.cong_trinh_id, p.cong_trinh_ten, p.khach_hang_ten,
  p.mac_be_tong_id, p.ma_mac, p.mac_be_tong_ten, p.don_vi;

-- =====================================================================
-- C. VIEW TỔNG HỢP THEO TÀI XẾ
-- =====================================================================
create or replace view public.v_tong_hop_tai_xe
with (security_invoker = true)
as
select
  p.tai_xe_id,
  p.tai_xe_ten,
  p.so_xe,
  count(*)          as so_chuyen,
  sum(p.luong_xuat) as tong_khoi_luong,
  min(p.ngay_giao)  as ngay_dau,
  max(p.ngay_giao)  as ngay_cuoi
from public.phieu p
where p.trang_thai <> 'huy'
group by p.tai_xe_id, p.tai_xe_ten, p.so_xe;

-- =====================================================================
-- D. VIEW TỔNG HỢP THEO NGÀY
--    Báo cáo tháng / toàn bộ chỉ cần group lại từ view này ở phía client.
-- =====================================================================
create or replace view public.v_tong_hop_theo_ngay
with (security_invoker = true)
as
select
  p.ngay_giao,
  count(*)          as so_chuyen,
  sum(p.luong_xuat) as tong_khoi_luong
from public.phieu p
where p.trang_thai <> 'huy'
group by p.ngay_giao;

-- =====================================================================
-- E. HÀM KIỂM TRA SỐ PHIẾU ĐÃ TỒN TẠI CHƯA
--    Client gọi trước khi lưu để tránh va chạm số giữa hai máy.
--    Trả về true/false, không lộ dữ liệu phiếu của người khác.
-- =====================================================================
create or replace function public.so_phieu_da_ton_tai(p_so text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.phieu where so_phieu = p_so)
$$;

grant execute on function public.so_phieu_da_ton_tai(text) to authenticated;

-- =====================================================================
-- F. HÀM LẤY SỐ THỨ TỰ TIẾP THEO CHO MỘT MÁY
--
--    Số phiếu = mã máy (1 chữ cái) + số thứ tự 4 chữ số, ví dụ A0012.
--    Bộ đếm KHÔNG reset theo ngày, chỉ tăng mãi. Nhờ vậy hai phiếu của
--    cùng một máy không bao giờ trùng số, kể cả khác ngày.
--    Hai máy khác nhau có mã khác nhau nên cũng không trùng.
--
--    Khi offline, client tự tăng bộ đếm trong localStorage. Nếu lúc đẩy
--    lên bị trùng số (hiếm: do xóa localStorage hoặc hai máy bị gán
--    cùng mã), client tự nhảy sang số kế tiếp — xem js/offline.js.
-- =====================================================================
create or replace function public.so_thu_tu_tiep_theo(p_thiet_bi text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(max(so_thu_tu), 0) + 1
  from public.phieu
  where thiet_bi = p_thiet_bi
$$;

grant execute on function public.so_thu_tu_tiep_theo(text) to authenticated;
