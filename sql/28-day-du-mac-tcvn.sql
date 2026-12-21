-- =====================================================================
-- sql/28-day-du-mac-tcvn.sql  (BẢN LÀM LẠI 2026-12-21)
-- DANH MỤC MÁC BÊ TÔNG THEO YÊU CẦU: 3 LOẠI — M, B, C.
--
--   M: mác theo cường độ NÉN lúc 28 ngày (TCVN 3118:2015) — M50 … M600.
--   B: mác theo cường độ NÉN mẫu vuông 15cm (quy ước kiểu châu Âu)
--      — B20 … B60, bước 5 MPa.
--   C: mác theo ký hiệu C (cường độ mẫu trụ / cường độ mẫu vuông),
--      ghi 2 số kiểu Cxx/yy — C12/15 … C50/60.
--
-- ĐỘ SỤT: cột do_sut để trống; người dùng tự nhập khi tạo đơn / phiếu.
--
-- Bản này DỌN LẠI danh mục đã thêm lần trước:
--   * các dòng "MxxxR28" (combo kéo) bị xóa nếu chưa đơn/phiếu nào dùng;
--   * tên mác dòng M được đặt gọn theo mã (M100, M200, ...).
--
-- Chạy trong Supabase SQL Editor rồi bấm Run. Chạy lại nhiều lần không sao.
-- =====================================================================

-- ---------- A. DỌN LẠI ----------
-- A1. Xóa các dòng combo Ryy (chưa có đơn/phiếu nào dùng mới xóa).
delete from public.mac_be_tong m
where m.ma_mac ~ '^M\d+R\d+$'
  and not exists (select 1 from public.don_hang d where d.ma_mac = m.ma_mac)
  and not exists (select 1 from public.phieu p where p.ma_mac = m.ma_mac);

-- A2. Tên mác dòng M cho gọn theo mã (bỏ hậu tố cũ kiểu B28/R28).
update public.mac_be_tong
set ten_mac = ma_mac
where ma_mac ~ '^M\d+$'
  and ten_mac <> ma_mac;

-- ---------- B. MÁC LOẠI M (TCVN 3118:2015) ----------
insert into public.mac_be_tong (ma_mac, ten_mac, do_sut, don_vi) values
  ('M50',  'M50',  '', 'm3'),
  ('M75',  'M75',  '', 'm3'),
  ('M100', 'M100', '', 'm3'),
  ('M150', 'M150', '', 'm3'),
  ('M200', 'M200', '', 'm3'),
  ('M250', 'M250', '', 'm3'),
  ('M300', 'M300', '', 'm3'),
  ('M350', 'M350', '', 'm3'),
  ('M400', 'M400', '', 'm3'),
  ('M450', 'M450', '', 'm3'),
  ('M500', 'M500', '', 'm3'),
  ('M550', 'M550', '', 'm3'),
  ('M600', 'M600', '', 'm3')
on conflict (ma_mac) do update
  set ten_mac = excluded.ten_mac,
      don_vi  = excluded.don_vi;

-- ---------- C. MÁC LOẠI B (Bxx — cường độ nén mẫu vuông, MPa) ----------
insert into public.mac_be_tong (ma_mac, ten_mac, do_sut, don_vi) values
  ('B20', 'B20', '', 'm3'),
  ('B25', 'B25', '', 'm3'),
  ('B30', 'B30', '', 'm3'),
  ('B35', 'B35', '', 'm3'),
  ('B40', 'B40', '', 'm3'),
  ('B45', 'B45', '', 'm3'),
  ('B50', 'B50', '', 'm3'),
  ('B55', 'B55', '', 'm3'),
  ('B60', 'B60', '', 'm3')
on conflict (ma_mac) do nothing;

-- ---------- D. MÁC LOẠI C (Cxx/yy — ký hiệu Eurocode/TCVN) ----------
insert into public.mac_be_tong (ma_mac, ten_mac, do_sut, don_vi) values
  ('C12/15', 'C12/15', '', 'm3'),
  ('C16/20', 'C16/20', '', 'm3'),
  ('C20/25', 'C20/25', '', 'm3'),
  ('C25/30', 'C25/30', '', 'm3'),
  ('C30/37', 'C30/37', '', 'm3'),
  ('C35/45', 'C35/45', '', 'm3'),
  ('C40/50', 'C40/50', '', 'm3'),
  ('C45/55', 'C45/55', '', 'm3'),
  ('C50/60', 'C50/60', '', 'm3')
on conflict (ma_mac) do nothing;

-- ---------- E. KIỂM TRA ----------
-- select ma_mac, ten_mac from public.mac_be_tong where active order by ma_mac;