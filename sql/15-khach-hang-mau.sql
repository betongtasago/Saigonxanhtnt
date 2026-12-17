-- =====================================================================
-- sql/15-khach-hang-mau.sql
-- Thêm 27 khách hàng (công ty) vào danh mục.
--
-- an toàn: theo tên — chạy lại nhiều lần không tạo trùng (bảng có ràng
-- buộc unique(ten), dùng on conflict nothing). Công ty nào anh đã tự thêm
-- tay trước đó với cùng tên sẽ được giữ nguyên, không ghi đè.
--
-- CHẠY MỘT LẦN trong Supabase SQL Editor.
-- =====================================================================

insert into public.khach_hang (ten)
values
  ('CÔNG TY TNHH HIỂN QUANG VINH'),
  ('CÔNG TY CỔ PHẦN ĐẦU TƯ VÀ XÂY DỰNG CÔNG TRÌNH TAM ĐẢO'),
  ('CÔNG TY TNHH VÀ XÂY DỰNG KẾT CẤU THÉP ĐẠI TÍN'),
  ('CÔNG TY TNHH XÂY DỰNG TÂN NHẤT NGUYỆT'),
  ('CÔNG TY CỔ PHẦN ĐẦU TƯ XÂY DỰNG PHÚC VƯƠNG'),
  ('CÔNG TY TNHH XÂY DỰNG VÀ PHÁT TRIỂN KHU CÔNG NGHIỆP KIM NGUYÊN LONG'),
  ('CÔNG TY THIÊN HOÀNG'),
  ('CÔNG TY THIÊN PHƯƠNG'),
  ('CÔNG TY CỔ PHẦN ĐẦU TƯ XÂY DỰNG RICONS'),
  ('CÔNG TY CỔ PHẦN XÂY DỰNG CÔNG NGHIỆP CHÍ THÀNH'),
  ('CÔNG TY CỔ PHẦN TƯ VẤN XÂY DỰNG HOÀNG ANH KIỆT'),
  ('CÔNG TY TNHH THƯƠNG MẠI DỊCH VỤ ĐÔNG HÒNG HÀ'),
  ('CÔNG TY CỔ PHẦN THIẾT KẾ VÀ XÂY DỰNG TTQ'),
  ('CÔNG TY TNHH TƯ VẤN THIẾT KẾ & XÂY DỰNG SOVI'),
  ('CÔNG TY CỔ PHẦN DỊCH VỤ VÀ KỸ THUẬT SMC'),
  ('CÔNG TY TNHH SẢN XUẤT XÂY DỰNG THƯƠNG MẠI ĐẠI Á CHÂU'),
  ('CÔNG TY CỔ PHẦN XÂY DỰNG NOVA'),
  ('CÔNG TY CỔ PHẦN DEVELOPMENT'),
  ('CÔNG TY CỔ PHẦN ĐẦU TƯ XÂY DỰNG BÀN THẠCH'),
  ('CÔNG TY TNHH XÂY DỰNG VÀ THƯƠNG MẠI AN TÂM'),
  ('CÔNG TY CP TV XÂY DỰNG TNT'),
  ('CÔNG TY TNHH ĐẦU TƯ XÂY DỰNG PHÚ THÀNH SG'),
  ('CÔNG TY CỔ PHẦN TỔNG THẦU XÂY DỰNG EPC'),
  ('CÔNG TY TNHH CƠ KHÍ XÂY DỰNG CAO DƯ'),
  ('CTY TNHH MTV SEEN MIỀN NAM'),
  ('CÔNG TY TNHH THƯƠNG MẠI XÂY DỰNG HỢP VIỄN')
on conflict (ten) do nothing;