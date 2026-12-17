-- =====================================================================
-- 20-xoa-nhat-ky.sql
-- CHO QUẢN TRỊ XÓA DÒNG LỊCH SỬ THAO TÁC (chỉ xóa thông báo trong log).
--
-- Chạy SAU 11-lich-su-thao-tac.sql.
-- Cách chạy: Supabase Dashboard -> SQL Editor -> New query -> dán -> Run.
-- Kỳ vọng: "Success. No rows returned".
--
-- VÌ SAO CẦN:
--   Mục "Lịch sử thao tác" giờ có nút Xóa: người dùng tích chọn các dòng
--   log và xóa. Đây CHỈ là xóa dòng ghi log — đơn, phiếu và mọi dữ liệu
--   gốc không bị đụng tới.
--   Trước đây bảng nhat_ky chặn hẳn DELETE với người dùng (sql/05-rls.sql:
--   "revoke insert, update, delete on public.nhat_ky from authenticated")
--   vì log do trigger security definer ghi. Nay cho xóa có điều kiện:
--     - chỉ quản trị viên (la_quan_tri())
--     - qua hàm security definer RIÊNG, chỉ cho phép xóa bảng nhat_ky,
--       không cho đụng bảng nào khác.
-- =====================================================================

-- 1. Hàm xóa log: quản trị xóa được, ngoài ra từ chối.
create or replace function public.xoa_dong_nhat_ky(p_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.la_quan_tri() then
    raise exception 'Chỉ quản trị viên mới được xóa lịch sử thao tác';
  end if;

  delete from public.nhat_ky where id = p_id;
end;
$$;

comment on function public.xoa_dong_nhat_ky(bigint) is
  'Xóa MỘT dòng lịch sử thao tác. Không đụng dữ liệu gốc (đơn, phiếu...).';

-- Không cho gọi hàm ngoài vai trò đã đăng nhập.
revoke execute on function public.xoa_dong_nhat_ky(bigint) from public;
grant execute on function public.xoa_dong_nhat_ky(bigint) to authenticated;