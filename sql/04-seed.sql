-- =====================================================================
-- 04-seed.sql
-- Dữ liệu danh mục khởi tạo + hướng dẫn tạo quản trị viên đầu tiên.
--
-- Chạy SAU 03-views.sql
-- PHẦN A LÀ TÙY CHỌN — sửa hoặc bỏ qua đều được.
-- PHẦN B BẮT BUỘC LÀM TAY, xem hướng dẫn trong file HUONG-DAN.md
-- =====================================================================

-- =====================================================================
-- A. DANH MỤC MẪU
--    Chỉ là điểm khởi đầu để bạn thấy giao diện có dữ liệu.
--    Vào trang quan-tri.html sửa lại theo thực tế của trạm.
-- =====================================================================

insert into public.khach_hang (ma, ten, dia_chi, dien_thoai) values
  ('KH001', 'Công ty TNHH Xây dựng Minh Phát', 'Quận 12, TP.HCM', ''),
  ('KH002', 'Công ty CP Đầu tư Hạ tầng Tân Thịnh', 'Thủ Đức, TP.HCM', '')
on conflict (ten) do nothing;

insert into public.cong_trinh (ma, ten, khach_hang_id, dia_diem)
select 'CT001', 'Chung cư Minh Phát Riverside',
       (select id from public.khach_hang where ten = 'Công ty TNHH Xây dựng Minh Phát'),
       'Lô B, đường số 8, Quận 12, TP.HCM'
on conflict (ten) do nothing;

insert into public.cong_trinh (ma, ten, khach_hang_id, dia_diem)
select 'CT002', 'Cầu Tân Thịnh',
       (select id from public.khach_hang where ten = 'Công ty CP Đầu tư Hạ tầng Tân Thịnh'),
       'Xã Tân Thịnh, huyện Củ Chi, TP.HCM'
on conflict (ten) do nothing;

insert into public.tai_di_xe (ma, ho_ten, dien_thoai) values
  ('TX001', 'Nguyễn Văn An', ''),
  ('TX002', 'Trần Minh Bình', '')
on conflict (ho_ten) do nothing;

insert into public.xe (ma, bien_so, tai_xe_id)
select 'XE001', '51C-123.45', (select id from public.tai_di_xe where ho_ten = 'Nguyễn Văn An')
on conflict (bien_so) do nothing;

insert into public.xe (ma, bien_so, tai_xe_id)
select 'XE002', '51C-678.90', (select id from public.tai_di_xe where ho_ten = 'Trần Minh Bình')
on conflict (bien_so) do nothing;

-- Mã mác: chỉ lưu đúng chuỗi bạn nhập, không suy luận ý nghĩa ký tự.
insert into public.mac_be_tong (ma_mac, ten_mac, do_sut, don_vi) values
  ('M10S1028', 'M100R28', '10 +/-2', 'm3'),
  ('M25S1028', 'M250R28', '10 +/-2', 'm3'),
  ('M30S1228', 'M300R28', '12 +/-2', 'm3')
on conflict (ma_mac) do nothing;

-- =====================================================================
-- B. TẠO QUẢN TRỊ VIÊN ĐẦU TIÊN
--
--    KHÔNG tạo tài khoản bằng SQL. Làm bằng giao diện, 4 bước:
--
--    1. Supabase Dashboard -> Authentication -> Users -> Add user
--       -> Create new user.
--    2. Nhập email và mật khẩu. BẬT "Auto Confirm User" để khỏi phải
--       xác nhận qua email.
--    3. Mở "User Metadata" (hoặc Raw User Meta Data), dán đúng đoạn JSON:
--          { "ho_ten": "Quản trị viên", "vai_tro": "quan_tri" }
--    4. Bấm Create user. Trigger fn_tao_ho_so_moi tự tạo dòng profiles
--       với vai_tro = 'quan_tri'.
--
--    Kiểm tra lại bằng câu SQL dưới đây — phải thấy đúng 1 dòng vai_tro
--    là quan_tri:
-- =====================================================================
-- select id, email, ho_ten, vai_tro, active from public.profiles order by created_at;

-- =====================================================================
-- C. NÂNG QUYỀN MỘT TÀI KHOẢN ĐÃ CÓ (nếu lỡ tạo sai metadata)
--    Bỏ dấu -- ở hai dòng dưới, sửa email, rồi Run.
-- =====================================================================
-- update public.profiles set vai_tro = 'quan_tri'
-- where email = 'email-cua-ban@congty.vn';
