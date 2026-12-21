-- =====================================================================
-- sql/32-kiem-tra-bao-mat.sql
-- CHAY READ-ONLY, KHONG SUA GI CA. Dan toan bo vao Supabase SQL Editor
-- -> Run. File nay chi doc danh muc quyen, khong tao/xoa/dua vao nao.
--
-- Muc dich: kiem tra that tren DB song - khong chi dua vao file .sql - rang
-- khong con lo hong nao:
--   1. Bang nao trong schema public CHUA bat Row Level Security.
--   2. Role anon, nguoi chua dang nhap, con duoc gi quyen tren bang,
--      sequence, function nao khong.
--   3. Bang nao da bat RLS nhung KHONG co policy nao. Day la trang thai
--      on toan, nhung can biet de phan biet co y chan hay thieu set.
--
-- Cach doc ket qua: moi cau tra ve mot bang nho. Cau nao ra 0 dong = sach.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Bang CHUA bat RLS. Ky vong: KHONG con dong nao (het bang deu co RLS).
--    Neu ra ten bang -> bang do khong co lop chan nao, can xem lai.
-- ---------------------------------------------------------------------
select
  n.nspname  as schema,
  c.relname  as bang,
  case when c.relrowsecurity then 'DA BAT RLS' else 'CHUA BAT RLS (CAN XEM)' end as trang_thai
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'          -- 'r' = bang thuong (khongView, khong table partition)
order by c.relname;

-- ---------------------------------------------------------------------
-- 2. Role anon con quyen gi khong. Ky vong: CA HAI CAU DUYEN DEU 0 dong.
-- ---------------------------------------------------------------------
-- 2a. Quyen tren BANG cua anon.
select table_schema, table_name, privilege_type
from information_schema.role_table_grants
where grantee = 'anon' and table_schema = 'public'
order by table_name, privilege_type;

-- 2b. Quyen tren FUNCTION / SEQUENCE cua anon.
select routine_schema, routine_name, routine_type, privilege_type
from information_schema.routine_privileges
where grantee = 'anon' and routine_schema = 'public'
order by routine_name;

-- ---------------------------------------------------------------------
-- 3. Bang da bat RLS nhung khong co policy (chan sach, hoac thieu set).
--    Chi de tham chieu - khong phai loi.
-- ---------------------------------------------------------------------
select
  c.relname as bang,
  c.relrowsecurity as rls_bat,
  (select count(*) from pg_policies p
    where p.schemaname = 'public' and p.tablename = c.relname) as so_policy
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
order by so_policy, c.relname;

-- ---------------------------------------------------------------------
-- 4. Tong quat vai tro moi role. Ky vong: anon, authenticated,
--    service_role deu ton tai; anon khong nam trong bat ky role quyen
--    han nao.
-- ---------------------------------------------------------------------
select r.rolname as role, r.rolcanlogin as dang_nhap_duoc
from pg_roles r
where r.rolname in ('anon', 'authenticated', 'service_role', 'postgres')
order by r.rolname;

-- 4b. anon co phai thanh vien nhom nao khong? Ky vong: 0 dong.
select m.roleid::regrole as nhom, m.member::regrole as thanh_vien
from pg_auth_members m
where m.member = 'anon'::regrole;

-- =====================================================================
-- CACH DOC TONG THE:
--   Cau 1: moi bang deu "DA BAT RLS".
--   Cau 2a + 2b: 0 dong (anon sach han).
--   Cau 3: phieu/don_hang/phieu_can... co so_policy >= 1.
--   Cau 4: anon khong thanh vien cua bat ky role quyen han nao.
-- =====================================================================