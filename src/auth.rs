// =====================================================================
// src/auth.rs
// Bảng phân quyền 4 vai trò — chép nguyên từ js/auth.js (QUYEN).
// Giao diện chỉ ẩn/hiện nút; quyền thật nằm ở RLS trong database.
// =====================================================================

#[derive(Clone, Debug, Default)]
pub struct Quyen {
    pub xem_tat_ca_phieu: bool,
    pub tao_phieu: bool,
    pub sua_phieu_da_chot: bool,
    pub huy_phieu: bool,
    pub chot_phieu: bool,
    pub in_phieu: bool,
    pub xuat_bao_cao: bool,
    pub quan_ly_danh_muc: bool,
    pub quan_ly_tai_khoan: bool,
    pub xem_nhat_ky: bool,
    pub xem_don_hang: bool,
    pub tao_don_chinh: bool,
    pub tao_don_phat_sinh: bool,
    pub xoa_tat_ca: bool,
}

pub fn quyen_cua(vai_tro: &str) -> Quyen {
    match vai_tro {
        "quan_tri" => Quyen {
            xem_tat_ca_phieu: true,
            tao_phieu: true,
            sua_phieu_da_chot: true,
            huy_phieu: true,
            chot_phieu: true,
            in_phieu: true,
            xuat_bao_cao: true,
            quan_ly_danh_muc: true,
            quan_ly_tai_khoan: true,
            xem_nhat_ky: true,
            xem_don_hang: true,
            tao_don_chinh: true,
            tao_don_phat_sinh: true,
            xoa_tat_ca: true,
        },
        "dieu_do" => Quyen {
            sua_phieu_da_chot: false,
            xem_tat_ca_phieu: true,
            tao_phieu: true,
            huy_phieu: false,
            chot_phieu: true,
            in_phieu: true,
            xuat_bao_cao: true,
            quan_ly_danh_muc: true,
            quan_ly_tai_khoan: false,
            xem_nhat_ky: false,
            xem_don_hang: true,
            tao_don_chinh: true,
            tao_don_phat_sinh: true,
            xoa_tat_ca: false,
        },
        "ke_toan" => Quyen {
            xem_tat_ca_phieu: true,
            tao_phieu: false,
            sua_phieu_da_chot: false,
            huy_phieu: false,
            chot_phieu: false,
            in_phieu: true,
            xuat_bao_cao: true,
            quan_ly_danh_muc: false,
            quan_ly_tai_khoan: false,
            xem_nhat_ky: false,
            xem_don_hang: true,
            tao_don_chinh: true,
            tao_don_phat_sinh: false,
            xoa_tat_ca: false,
        },
        // tai_xe và mọi giá trị lạ: quyền thấp nhất
        _ => Quyen {
            in_phieu: true,
            ..Quyen::default()
        },
    }
}

pub fn ten_vai_tro(vai_tro: &str) -> &'static str {
    match vai_tro {
        "quan_tri" => "Quản trị viên",
        "dieu_do" => "Điều độ",
        "ke_toan" => "Kế toán",
        "tai_xe" => "Tài xế",
        _ => "Tài xế",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quyen_theo_vai_tro() {
        let qt = quyen_cua("quan_tri");
        assert!(qt.xoa_tat_ca && qt.tao_phieu && qt.sua_phieu_da_chot);

        let dd = quyen_cua("dieu_do");
        assert!(dd.tao_phieu && dd.tao_don_phat_sinh && !dd.xoa_tat_ca);
        assert!(!dd.sua_phieu_da_chot);

        let kt = quyen_cua("ke_toan");
        assert!(kt.xem_don_hang && kt.tao_don_chinh && !kt.tao_phieu);
        assert!(!kt.tao_don_phat_sinh);

        let tx = quyen_cua("tai_xe");
        assert!(tx.in_phieu && !tx.xem_don_hang && !tx.tao_phieu);
    }
}
