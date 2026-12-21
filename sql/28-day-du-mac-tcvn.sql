-- =====================================================================
-- sql/28-day-du-mac-tcvn.sql
-- ĐẦY ĐỦ MÁC BÊ TÔNG THEO TCVN 3118:2015 (mác theo CƯỜNG ĐỘ NÉN LÚC
-- 28 NGÀY, ký hiệu Mxxx) + các mác thường dùng theo TCVN 3112:2017
-- (mác theo CƯỜNG ĐỘ KÉO UỐN, ký hiệu MxxxRyyyy = mác nén R28 / kéo).
--
-- ĐỘ SỤT: để trống deliberately. Độ sụt KHÔNG gắn mặc định theo mác —
-- người dùng tự nhập khi tạo đơn hàng / phiếu (ô "Độ sụt" trên form).
--
-- Chạy file này trong Supabase SQL Editor rồi bấm Run.
-- Chạy lại nhiều lần không sao (on conflict do nothing).
--
-- Ghi chú tương thích: mã mác cũ của nhà máy (M10S1028, M25S1028,
-- M30S1228 trong sql/04-seed.sql) vẫn giữ nguyên, không đụng tới.
-- =====================================================================

-- ---------- A. MÁC THEO CƯỜNG ĐỘ NÉN (TCVN 3118:2015) ----------
insert into public.mac_be_tong (ma_mac, ten_mac, do_sut, don_vi) values
  -- Mác thấp (bê tông nền, lót, không chịu lực lớn)
  ('M50',  'M50B28',   '', 'm3'),
  ('M75',  'M75B28',   '', 'm3'),
  ('M100', 'M100B28',  '', 'm3'),
  -- Mác trung bình (dầm, sàn, cột nhà dân dụng, bê tông thương phẩm phổ thông)
  ('M150', 'M150B28',  '', 'm3'),
  ('M200', 'M200B28',  '', 'm3'),
  ('M250', 'M250B28',  '', 'm3'),
  ('M300', 'M300B28',  '', 'm3'),
  ('M350', 'M350B28',  '', 'm3'),
  ('M400', 'M400B28',  '', 'm3'),
  -- Mác cao (cột, dầm lớn, móng, kết cấu chịu lực, Pre-stress thấp)
  ('M450', 'M450B28',  '', 'm3'),
  ('M500', 'M500B28',  '', 'm3'),
  ('M550', 'M550B28',  '', 'm3'),
  ('M600', 'M600B28',  '', 'm3')
on conflict (ma_mac) do nothing;

-- ---------- B. MÁC KÉO THEO TCVN 3112:2017 (MxxxRyy) ----------
-- Ryy = mác kéo 28 ngày, ghi kèm sau mác nén. Nhà máy dùng nhiều nên
-- thêm các cặp mác phổ biến; không có gì ràng buộc, mác lạ vẫn thêm
-- được từ Quản trị -> Mác bê tông.
insert into public.mac_be_tong (ma_mac, ten_mac, do_sut, don_vi) values
  ('M250R28',  'M250B28/M250R28',  '', 'm3'),
  ('M300R28',  'M300B28/M300R28',  '', 'm3'),
  ('M350R28',  'M350B28/M350R28',  '', 'm3'),
  ('M400R28',  'M400B28/M400R28',  '', 'm3'),
  ('M450R28',  'M450B28/M450R28',  '', 'm3'),
  ('M500R28',  'M500B28/M500R28',  '', 'm3')
on conflict (ma_mac) do nothing;

-- ---------- C. KIỂM TRA ----------
-- select ma_mac, ten_mac, do_sut from public.mac_be_tong
-- order by ma_mac;