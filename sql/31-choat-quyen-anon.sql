-- =====================================================================
-- sql/31-choat-quyen-anon.sql
-- DONG CUA VAO 2 BANG MA NGUOI CHUA DANG NHAP CO THE GOI TRUC TIEP
--
-- Phat hien khi kiem tra bao mat 2026-12-21: 2 bang duoi day de nguong
-- role anon goi truc tiep du da bat RLS - khac voi 9 bang con lai da
-- thu hoi het. RLS hien dang chan du lieu, nhung ke lo nay se thanh
-- lo hong neu sau nay mot policy nao do duoc nới ra cho rong hon.
--
-- Chay: Supabase Dashboard -> SQL Editor -> dan toan bo -> Run.
-- Idempotent: chay lai nhieu lan khong sao.
-- =====================================================================

-- 1. Thu hoi quyen bang cap cua nguoi chua dang nhap va moi role khac.
--    Nhom da dang nhap van giuyen nguyen - app khong bi anh huong.
revoke all on public.can_xe from anon, public;
revoke all on public.cham_cong_tai_xe from anon, public;

-- 2. Tu kiem tra sau khi va - bo dau -- va chay:
--
--    - Phai ra 0 dong:
-- select table_name from information_schema.role_table_grants
-- where grantee = 'anon' and table_schema = 'public';