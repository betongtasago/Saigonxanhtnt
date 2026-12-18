-- =====================================================================
-- sql/23-cham-cong-theo-thang.sql
-- CHẤM CÔNG THEO THÁNG cho danh sách tài xế.
--
-- Bối cảnh
--   Nhà máy cần biết mỗi tháng tài xế nào đi bao nhiêu ngày. Đây là dữ
--   liệu HÀNH CHÍNH (chấm công), hoàn toàn khác với dữ liệu KỸ THUẬT ở
--   bảng phieu. Vì vậy tách riêng một bảng, không nhồi thêm cột vào
--   tai_di_xe.
--
-- File này làm 4 việc, tất cả chạy lại nhiều lần không sao:
--   1. Tạo bảng cham_cong_tai_xe.
--   2. Bật RLS + 3 policy đọc / ghi / xóa.
--   3. Bật realtime để chấm công ở máy khác hiện ngay.
--   4. Tự dọn những dòng dữ liệu rỗng (không có ký hiệu nào) nếu có.
--
-- An toàn:
--   - Không đụng tới bảng nào khác: không sửa phieu, don_hang, tai_di_xe.
--   - Không xóa, không đổi dữ liệu cũ.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. BẢNG CHẤM CÔNG
--
--   Tai xe id  NOT NULL: không có tài khoản, không chấm được. Có nghĩa
--     là xóa một tài xế thì chấm công của người đó cũng mất theo — đã
--     nói rõ trong hộp thoại xóa tài xế ở giao diện.
--
--   Thang 6 ký hiệu, mỗi tài xế mỗi tháng chỉ MỘT dòng:
--     'cong'  Công           — đi làm
--     'nghi'  Nghỉ           — nghỉ có phép
--     'k_phep' Nghỉ không phép
--     'tre'   Đi trễ
--     'som'   Về sớm
--     'khong' Không chấm    — hôm đó không có mặt
--
--   Vì sao lưu ký hiệu, không lưu số:
--     Lưu số ngày thì không biết ngày đó là ngày gì. Lưu ký hiệu thì
--     vẫn đếm ra được số công, đồng thời ghi lại đúng thực tế — cuối
--     tháng còn giải thích được vì sao thiếu một ngày.
--
--   unique(tai_xe_id, thang): đây là thứ giữ cho mỗi người mỗi tháng
--     chỉ có MỘT dòng. Không có nó, bấm hai lần là thành hai dòng và
--     số công bị đếm đôi.
-- ---------------------------------------------------------------------
create table if not exists public.cham_cong_tai_xe (
  id           uuid primary key default gen_random_uuid(),
  tai_xe_id    uuid not null references public.tai_di_xe(id) on delete cascade,
  thang        text not null,                        -- định dạng 'YYYY-MM'
  so_cong      integer not null default 0 check (so_cong      >= 0),
  so_nghi      integer not null default 0 check (so_nghi      >= 0),
  so_khong_phep integer not null default 0 check (so_khong_phep >= 0),
  so_tre       integer not null default 0 check (so_tre       >= 0),
  so_som       integer not null default 0 check (so_som       >= 0),
  so_khong     integer not null default 0 check (so_khong     >= 0),
  ghi_chu      text,
  sua_boi       uuid references public.profiles(id),
  sua_luc       timestamptz not null default now(),
  created_at    timestamptz not null default now(),

  constraint cham_cong_thang_dung_dinh_dang
    check (thang ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),

  constraint cham_cong_moi_thang_mot_dong
    unique (tai_xe_id, thang)
);

-- Chuỗi ghi chú viết MỘT dòng liền, không nối bằng || xuống dòng mới:
-- Supabase SQL Editor tách từng dòng thành một câu riêng, nên dòng bắt
-- đầu bằng || sẽ báo "syntax error at or near ||" (đã gặp).
comment on table public.cham_cong_tai_xe is 'Chấm công theo tháng của tài xế. Mỗi tài xế mỗi tháng một dòng. Là dữ liệu hành chính, tách rời dữ liệu kỹ thuật ở bảng phieu.';

comment on column public.cham_cong_tai_xe.thang is 'Tháng theo định dạng ''YYYY-MM'', ví dụ 2026-12. Định dạng này chọn được tháng so sánh theo chữ, nên 2026-12 lớn hơn 2026-11 là đúng.';

create index if not exists cham_cong_thang_idx
  on public.cham_cong_tai_xe (thang);

-- ---------------------------------------------------------------------
-- 2. RLS
--
--   Đọc: duoc_xem_tat_ca() (quản trị viên, điều độ, kế toán) thấy tất cả;
--     tài xế CHỈ thấy đúng dòng của mình.
--   Ghi: quản trị viên và điều độ.
--   Xóa: chỉ quản trị viên (giống mọi bảng khác, xem 05-rls.sql).
--
--   Tài xế tra được tháng của mình qua tai_di_xe.user_id, dùng lại
--   hàm tai_xe_id_cua_toi() đã có sẵn trong 02-functions.sql.
-- ---------------------------------------------------------------------
alter table public.cham_cong_tai_xe enable row level security;

drop policy if exists cham_cong_select on public.cham_cong_tai_xe;
create policy cham_cong_select on public.cham_cong_tai_xe
  for select to authenticated
  using (
    public.duoc_xem_tat_ca()
    or (public.la_tai_xe() and tai_xe_id = public.tai_xe_id_cua_toi())
  );

drop policy if exists cham_cong_insert on public.cham_cong_tai_xe;
create policy cham_cong_insert on public.cham_cong_tai_xe
  for insert to authenticated
  with check (public.la_quan_tri() or public.la_dieu_do());

drop policy if exists cham_cong_update on public.cham_cong_tai_xe;
create policy cham_cong_update on public.cham_cong_tai_xe
  for update to authenticated
  using (public.la_quan_tri() or public.la_dieu_do())
  with check (public.la_quan_tri() or public.la_dieu_do());

drop policy if exists cham_cong_delete on public.cham_cong_tai_xe;
create policy cham_cong_delete on public.cham_cong_tai_xe
  for delete to authenticated
  using (public.la_quan_tri());

-- ---------------------------------------------------------------------
-- 3. REALTIME — chấm công ở máy khác hiện ngay
-- ---------------------------------------------------------------------
alter table public.cham_cong_tai_xe replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'cham_cong_tai_xe'
  ) then
    alter publication supabase_realtime add table public.cham_cong_tai_xe;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. DỌN DÒNG RỖNG (chỉ khi có; lần chạy đầu không làm gì)
--
--   Một dòng mà cả sáu ô số đều bằng 0 và không có ghi chú thì không
--   mang thông tin gì, chỉ làm bảng dài ra. Xóa chúng để lần sau mở
--   tháng đó nhìn vào là thấy ngay "chưa chấm".
-- ---------------------------------------------------------------------
delete from public.cham_cong_tai_xe
where so_cong = 0 and so_nghi = 0 and so_khong_phep = 0
  and so_tre = 0 and so_som = 0 and so_khong = 0
  and coalesce(btrim(ghi_chu), '') = '';

-- ---------------------------------------------------------------------
-- 5. KIỂM TRA LẠI — chạy 2 câu dưới, phải ra đúng kết quả ghi chú.
-- ---------------------------------------------------------------------
-- select tablename, rowsecurity from pg_tables
--   where schemaname = 'public' and tablename = 'cham_cong_tai_xe';
--   -> rowsecurity phải = true
--
-- select policyname, cmd from pg_policies
--   where schemaname = 'public' and tablename = 'cham_cong_tai_xe';
--   -> phải có 4 dòng: INSERT, SELECT, UPDATE, DELETE