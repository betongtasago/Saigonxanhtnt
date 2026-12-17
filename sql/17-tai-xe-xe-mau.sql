-- =====================================================================
-- sql/17-tai-xe-xe-mau.sql
-- Thêm tài xế và xe từ danh sách nhà máy (24 cặp tài xế — biển số xe).
--
-- AN TOÀN — chạy lại nhiều lần không tạo trùng:
--   * Tài xế: theo họ tên (bảng có unique(ho_ten), on conflict nothing).
--     Tài xế anh đã có sẵn trong danh mục sẽ được GIỮ NGUYÊN, không ghi đè.
--   * Xe: theo biển số (unique(bien_so)). Xe đã có sẽ được điền thêm
--     Mã xe nếu trước đó bỏ trống.
--   * Mã tài xế tự đánh TX001, TX002... theo thứ tự trong file. Tài xế đã
--     có mã sẵn thì không bị đổi mã.
--
-- CHẠY MỘT LẦN trong Supabase SQL Editor.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tài xế: chỉ thêm ai chưa có trong danh mục
-- ---------------------------------------------------------------------
insert into public.tai_di_xe (ho_ten)
select ten
from (values
  ('Lê Văn Tính'),
  ('Nguyễn Văn Thọ'),
  ('Nguyễn Thanh Phong'),
  ('Lê Văn Nhành'),
  ('Huỳnh Minh Luận'),
  ('Trần Long An'),
  ('Nguyễn Minh Trí'),
  ('Phan Hoàng Vữ'),
  ('Võ Chí Linh'),
  ('Nguyễn Quốc Cường'),
  ('Nguyễn Hữu Hòa'),
  ('Nguyễn Văn Nghĩa'),
  ('Đặng Kim Thương'),
  ('Nguyễn Hoàng An'),
  ('Nguyễn Hoàng Vữ'),
  ('Phạm Hữu Lực'),
  ('Huỳnh Thanh Trọng'),
  ('Lê Hiền'),
  ('TUYẾN TX'),
  ('Nguyễn Thanh Phú'),
  ('Nguyễn Đình Lình'),
  ('Đoàn Công Danh'),
  ('Nguyễn Hoàng Phước'),
  ('Đỗ Tấn Vĩnh')
) as d(ten)
where not exists (
  select 1 from public.tai_di_xe tx where tx.ho_ten = d.ten
);

-- ---------------------------------------------------------------------
-- 2. Mã tài xế: gán TX001, TX002... theo thứ tự của danh sách trên,
--    chỉ cho ai chưa có mã.
-- ---------------------------------------------------------------------
update public.tai_di_xe tx
set ma = 'TX' || lpad((x.stt)::text, 3, '0')
from (
  select id, row_number() over (order by stt) as stt
  from (
    select id,
      array_position(
        array['Lê Văn Tính','Nguyễn Văn Thọ','Nguyễn Thanh Phong','Lê Văn Nhành',
              'Huỳnh Minh Luận','Trần Long An','Nguyễn Minh Trí','Phan Hoàng Vữ',
              'Võ Chí Linh','Nguyễn Quốc Cường','Nguyễn Hữu Hòa','Nguyễn Văn Nghĩa',
              'Đặng Kim Thương','Nguyễn Hoàng An','Nguyễn Hoàng Vữ','Phạm Hữu Lực',
              'Huỳnh Thanh Trọng','Lê Hiền','TUYẾN TX','Nguyễn Thanh Phú',
              'Nguyễn Đình Lình','Đoàn Công Danh','Nguyễn Hoàng Phước','Đỗ Tấn Vĩnh'],
        ho_ten) as stt
    from public.tai_di_xe
    where ho_ten = any(array['Lê Văn Tính','Nguyễn Văn Thọ','Nguyễn Thanh Phong','Lê Văn Nhành',
              'Huỳnh Minh Luận','Trần Long An','Nguyễn Minh Trí','Phan Hoàng Vữ',
              'Võ Chí Linh','Nguyễn Quốc Cường','Nguyễn Hữu Hòa','Nguyễn Văn Nghĩa',
              'Đặng Kim Thương','Nguyễn Hoàng An','Nguyễn Hoàng Vữ','Phạm Hữu Lực',
              'Huỳnh Thanh Trọng','Lê Hiền','TUYẾN TX','Nguyễn Thanh Phú',
              'Nguyễn Đình Lình','Đoàn Công Danh','Nguyễn Hoàng Phước','Đỗ Tấn Vĩnh'])
  ) dem
) x
where tx.id = x.id
  and tx.ma = ''
  and x.stt is not null;

-- ---------------------------------------------------------------------
-- 3. Xe: thêm mới theo biển số (mã xe = số trong ảnh, cột MÃ XE)
-- ---------------------------------------------------------------------
insert into public.xe (ma, bien_so)
select d.ma, d.bien_so
from (values
  ('08',  '51N-21308'),
  ('18',  '51B-33618'),
  ('19',  '51N-04419'),
  ('27',  '50CD-00927'),
  ('30',  '51L-93030'),
  ('31',  '51N-21331'),
  ('35',  '51L-73435'),
  ('45',  '51M-93245'),
  ('245', '51N-04245'),
  ('146', '51E-33146'),
  ('546', '51L-92546'),
  ('57',  '51N-04357'),
  ('63',  '51N-04063'),
  ('64',  '51L-73164'),
  ('264', '51N-04264'),
  ('65',  '51N-04265'),
  ('67',  '51M-51767'),
  ('071', '51M-23071'),
  ('571', '51M-97571'),
  ('84',  '51M-51884'),
  ('85',  '51L-74085'),
  ('91',  '51M-97691'),
  ('92',  '51L-60192'),
  ('93',  '51N-04293')
) as d(ma, bien_so)
where not exists (
  select 1 from public.xe x where x.bien_so = d.bien_so
);

-- ---------------------------------------------------------------------
-- 4. Xe đã có sẵn mà bỏ trống mã: điền mã theo biển số trong danh sách
-- ---------------------------------------------------------------------
update public.xe x
set ma = d.ma
from (values
  ('08',  '51N-21308'),
  ('18',  '51B-33618'),
  ('19',  '51N-04419'),
  ('27',  '50CD-00927'),
  ('30',  '51L-93030'),
  ('31',  '51N-21331'),
  ('35',  '51L-73435'),
  ('45',  '51M-93245'),
  ('245', '51N-04245'),
  ('146', '51E-33146'),
  ('546', '51L-92546'),
  ('57',  '51N-04357'),
  ('63',  '51N-04063'),
  ('64',  '51L-73164'),
  ('264', '51N-04264'),
  ('65',  '51N-04265'),
  ('67',  '51M-51767'),
  ('071', '51M-23071'),
  ('571', '51M-97571'),
  ('84',  '51M-51884'),
  ('85',  '51L-74085'),
  ('91',  '51M-97691'),
  ('92',  '51L-60192'),
  ('93',  '51N-04293')
) as d(ma, bien_so)
where x.bien_so = d.bien_so
  and x.ma = '';

-- ---------------------------------------------------------------------
-- 5. KIỂM TRA sau khi chạy (bỏ dấu comment và chạy để xem kết quả):
-- ---------------------------------------------------------------------
-- select ma, ho_ten from public.tai_di_xe order by ma;
-- select ma, bien_so, tai_xe_id from public.xe order by ma;