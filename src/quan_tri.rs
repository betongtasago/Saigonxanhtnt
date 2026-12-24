// =====================================================================
// src/quan_tri.rs
// Phần xử lý không cần gọi mạng của trang Quản trị: nhãn hiển thị
// lịch sử thao tác và danh sách kiểm tra cài đặt database — bản Rust
// của các phần tương ứng trong js/trang-quan-tri.js và js/db.js.
// =====================================================================

use serde_json::{json, Value};

use crate::auth::ten_vai_tro;
use crate::format::{ngay_vn, so_vn};
use crate::supabase::ApiError;

// ---------------------------------------------------------------------
// LỊCH SỬ THAO TÁC
// ---------------------------------------------------------------------

pub fn nhan_hanh_dong(hanh_dong: &str) -> String {
    match hanh_dong {
        "tao" => "Tạo",
        "sua" => "Sửa",
        "huy" => "Hủy",
        "khoi_phuc" => "Khôi phục",
        "xoa" => "Xóa",
        "bo_sung" => "Bổ sung",
        "danh_muc" => "Danh mục",
        _ => return hanh_dong.to_string(),
    }
    .to_string()
}

pub fn nhan_bang(bang: &str) -> String {
    match bang {
        "phieu" => "Phiếu",
        "don_hang" => "Đơn hàng",
        "profiles" => "Tài khoản",
        "khach_hang" => "Khách hàng",
        "cong_trinh" => "Công trình",
        "tai_di_xe" => "Tài xế",
        "xe" => "Xe",
        "mac_be_tong" => "Mác bê tông",
        _ => return bang.to_string(),
    }
    .to_string()
}

fn la_object(v: Option<&Value>) -> bool {
    v.map(|x| x.is_object()).unwrap_or(false)
}

fn object_khong_rong(v: Option<&Value>) -> bool {
    v.and_then(|x| x.as_object())
        .map(|o| !o.is_empty())
        .unwrap_or(false)
}

/// Bản ghi mới nhất hay cũ nhất tùy hành động: hủy dùng bản trước, còn lại dùng bản sau.
pub fn ban_ghi_cua_dong<'a>(
    hanh_dong: &str,
    truoc: Option<&'a Value>,
    sau: Option<&'a Value>,
) -> Option<&'a Value> {
    let la_xoa = hanh_dong == "huy" || !la_object(sau);
    if la_xoa && object_khong_rong(truoc) {
        truoc
    } else if la_object(sau) {
        sau
    } else {
        truoc.filter(|v| v.is_object())
    }
}

fn chuoi(v: &Value, khoa: &str) -> String {
    v.get(khoa)
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string()
}

fn so(v: &Value, khoa: &str) -> Option<f64> {
    v.get(khoa).and_then(|x| x.as_f64())
}

pub fn mo_ta_doi_tuong(bang: &str, ban_ghi: Option<&Value>) -> String {
    if let Some(b) = ban_ghi {
        if bang == "don_hang" {
            let s = chuoi(b, "so_don");
            if !s.is_empty() {
                return format!("Đơn {s}");
            }
        }
        if bang == "phieu" {
            let s = chuoi(b, "so_phieu");
            if !s.is_empty() {
                return format!("Phiếu {s}");
            }
        }
        if bang == "profiles" {
            let s = chuoi(b, "ho_ten");
            if !s.is_empty() {
                return format!("Tài khoản {s}");
            }
        }
    }
    nhan_bang(bang)
}

/// Nội dung ngắn gọn để hiểu thao tác này là gì, không cần mở dữ liệu gốc.
pub fn mo_ta_chi_tiet(
    bang: &str,
    ban_ghi: Option<&Value>,
    ly_do: Option<&str>,
    hanh_dong: &str,
) -> String {
    let mut phan: Vec<String> = Vec::new();

    if let Some(v) = ban_ghi {
        match bang {
            "don_hang" => {
                let kh = chuoi(v, "khach_hang_ten");
                if !kh.is_empty() {
                    phan.push(kh);
                }
                let ct = chuoi(v, "cong_trinh_ten");
                if !ct.is_empty() {
                    phan.push(ct);
                }
                if let Some(kl) = so(v, "khoi_luong") {
                    let dv = {
                        let d = chuoi(v, "don_vi");
                        if d.is_empty() {
                            "m3".to_string()
                        } else {
                            d
                        }
                    };
                    phan.push(format!("KL {} {}", so_vn(kl), dv));
                }
                let ngay = chuoi(v, "ngay_giao");
                if !ngay.is_empty() {
                    phan.push(format!("giao {}", ngay_vn(&ngay)));
                }
            }
            "phieu" => {
                let kh = chuoi(v, "khach_hang_ten");
                if !kh.is_empty() {
                    phan.push(kh);
                }
                if let Some(kl) = so(v, "luong_xuat") {
                    let dv = {
                        let d = chuoi(v, "don_vi");
                        if d.is_empty() {
                            "m3".to_string()
                        } else {
                            d
                        }
                    };
                    phan.push(format!("KL {} {}", so_vn(kl), dv));
                }
            }
            "profiles" => {
                let em = chuoi(v, "email");
                if !em.is_empty() {
                    phan.push(em);
                }
                let vt = chuoi(v, "vai_tro");
                if !vt.is_empty() {
                    phan.push(ten_vai_tro(&vt).to_string());
                }
                if v.get("active").and_then(|x| x.as_bool()) == Some(false) {
                    phan.push("ngừng dùng".to_string());
                }
            }
            _ => {
                for khoa in ["ten", "ho_ten", "bien_so", "ten_mac"] {
                    let s = chuoi(v, khoa);
                    if !s.is_empty() {
                        phan.push(s);
                        break;
                    }
                }
            }
        }
    }

    if hanh_dong == "huy" {
        if let Some(ly) = ly_do {
            let ly = ly.trim();
            if !ly.is_empty() {
                phan.push(format!("Lý do: {ly}"));
            }
        }
    }
    phan.join(" · ")
}

// ---------------------------------------------------------------------
// KIỂM TRA CÀI ĐẶT DATABASE
//
// CÁCH THỬ: gọi đúng thứ mà trang sẽ gọi, nhưng bằng tham số vô hại.
//   - Bảng/cột/view: đọc 1 dòng. RLS chặn thì trả về 0 dòng, vẫn là "có".
//   - Hàm: gọi với tham số sai để hàm dừng ngay ở bước kiểm tra đầu vào,
//     không ghi gì.
// Chỉ khi Postgres trả về đúng nhóm lỗi "không có trong schema cache"
// thì mới coi là THIẾU.
// ---------------------------------------------------------------------

pub const ID_RONG: &str = "00000000-0000-0000-0000-000000000000";

pub enum ThuKiemTra {
    Doc(&'static str, &'static str),
    CapNhatDonXoa,
    Rpc(&'static str, Value),
}

pub struct MucCaiDat {
    pub nhom: &'static str,
    pub ten: &'static str,
    pub file: &'static str,
    pub thu: ThuKiemTra,
}

fn doc(bang: &'static str, cot: &'static str) -> ThuKiemTra {
    ThuKiemTra::Doc(bang, cot)
}

fn rpc(ham: &'static str, tham_so: Value) -> ThuKiemTra {
    ThuKiemTra::Rpc(ham, tham_so)
}

pub fn danh_sach_kiem_tra() -> Vec<MucCaiDat> {
    vec![
        // ---------- Bảng ----------
        MucCaiDat { nhom: "Bảng", ten: "profiles", file: "01-schema.sql", thu: doc("profiles", "id") },
        MucCaiDat { nhom: "Bảng", ten: "khach_hang", file: "01-schema.sql", thu: doc("khach_hang", "id") },
        MucCaiDat { nhom: "Bảng", ten: "cong_trinh", file: "01-schema.sql", thu: doc("cong_trinh", "id") },
        MucCaiDat { nhom: "Bảng", ten: "tai_di_xe", file: "01-schema.sql", thu: doc("tai_di_xe", "id") },
        MucCaiDat { nhom: "Bảng", ten: "xe", file: "01-schema.sql", thu: doc("xe", "id") },
        MucCaiDat { nhom: "Bảng", ten: "mac_be_tong", file: "01-schema.sql", thu: doc("mac_be_tong", "id") },
        MucCaiDat { nhom: "Bảng", ten: "phieu", file: "01-schema.sql", thu: doc("phieu", "id") },
        MucCaiDat { nhom: "Bảng", ten: "nhat_ky", file: "01-schema.sql", thu: doc("nhat_ky", "id") },
        MucCaiDat { nhom: "Bảng", ten: "don_hang", file: "09-don-hang.sql", thu: doc("don_hang", "id") },
        MucCaiDat { nhom: "Bảng", ten: "cham_cong_tai_xe", file: "23-cham-cong-theo-thang.sql", thu: doc("cham_cong_tai_xe", "id") },
        // ---------- Cột ----------
        MucCaiDat { nhom: "Cột", ten: "cham_cong_tai_xe.days", file: "24-cham-cong-theo-ngay.sql", thu: doc("cham_cong_tai_xe", "days") },
        MucCaiDat { nhom: "Cột", ten: "phieu.don_hang_id", file: "10-phieu-don-hang.sql", thu: doc("phieu", "don_hang_id") },
        MucCaiDat { nhom: "Cột", ten: "don_hang.trang_thai = 'xoa'", file: "21-khoi-phuc-don.sql", thu: ThuKiemTra::CapNhatDonXoa },
        // ---------- Hàm ----------
        MucCaiDat { nhom: "Hàm", ten: "xoa_dong_nhat_ky()", file: "20-xoa-nhat-ky.sql", thu: rpc("xoa_dong_nhat_ky", json!({ "p_id": -1 })) },
        // ---------- View ----------
        MucCaiDat { nhom: "View", ten: "v_phieu", file: "03-views.sql", thu: doc("v_phieu", "id") },
        MucCaiDat { nhom: "View", ten: "v_tong_hop_cong_trinh_mac", file: "03-views.sql", thu: doc("v_tong_hop_cong_trinh_mac", "cong_trinh_ten") },
        MucCaiDat { nhom: "View", ten: "v_tong_hop_tai_xe", file: "03-views.sql", thu: doc("v_tong_hop_tai_xe", "tai_xe_ten") },
        MucCaiDat { nhom: "View", ten: "v_tong_hop_theo_ngay", file: "03-views.sql", thu: doc("v_tong_hop_theo_ngay", "ngay_giao") },
        // ---------- Hàm ----------
        MucCaiDat { nhom: "Hàm", ten: "la_quan_tri()", file: "02-functions.sql", thu: rpc("la_quan_tri", json!({})) },
        MucCaiDat { nhom: "Hàm", ten: "ds_tai_khoan_tai_xe()", file: "07-tao-tai-khoan.sql", thu: rpc("ds_tai_khoan_tai_xe", json!({})) },
        MucCaiDat {
            nhom: "Hàm",
            ten: "tao_tai_khoan()",
            file: "07-tao-tai-khoan.sql",
            thu: rpc(
                "tao_tai_khoan",
                json!({ "p_email": "", "p_mat_khau": "", "p_ho_ten": "", "p_vai_tro": "tai_xe" }),
            ),
        },
        MucCaiDat {
            nhom: "Hàm",
            ten: "dat_lai_mat_khau()",
            file: "07-tao-tai-khoan.sql",
            thu: rpc("dat_lai_mat_khau", json!({ "p_user_id": ID_RONG, "p_mat_khau": "" })),
        },
        MucCaiDat { nhom: "Hàm", ten: "so_thu_tu_tiep_theo()", file: "03-views.sql", thu: rpc("so_thu_tu_tiep_theo", json!({ "p_thiet_bi": "Z" })) },
        MucCaiDat { nhom: "Hàm", ten: "so_phieu_da_ton_tai()", file: "03-views.sql", thu: rpc("so_phieu_da_ton_tai", json!({ "p_so": "" })) },
        MucCaiDat { nhom: "Hàm", ten: "sao_chep_don_hang()", file: "09-don-hang.sql", thu: rpc("sao_chep_don_hang", json!({ "p_id": ID_RONG })) },
        MucCaiDat { nhom: "Hàm", ten: "xoa_tai_khoan()", file: "12-quyen-xoa-admin.sql", thu: rpc("xoa_tai_khoan", json!({ "p_user_id": ID_RONG })) },
    ]
}

/// true nếu lỗi nghĩa là Postgres KHÔNG có đối tượng này.
pub fn la_loi_thieu_doi_tuong(loi: &ApiError) -> bool {
    let ma = loi.code.as_str();
    if matches!(
        ma,
        "PGRST205" | "PGRST202" | "PGRST204" | "42P01" | "42703" | "42883" | "23514"
    ) {
        return true;
    }
    let m = loi.message.to_lowercase();
    m.contains("schema cache") || m.contains("does not exist") || m.contains("could not find")
}

pub struct NhomThieuFile {
    pub ten_file: String,
    pub muc: Vec<String>,
}

/// Gom các mục còn thiếu theo file SQL, sắp theo tên file (01 trước, 10 sau —
/// đúng thứ tự chạy).
pub fn gom_thieu_theo_file(ds: &[(String, String, String)]) -> Vec<NhomThieuFile> {
    let mut sx: Vec<&(String, String, String)> = ds.iter().collect();
    sx.sort_by(|a, b| a.2.cmp(&b.2));
    let mut kq: Vec<NhomThieuFile> = Vec::new();
    for (nhom, ten, file) in sx {
        let nhan = format!("{nhom}: {ten}");
        if let Some(nf) = kq.last_mut() {
            if nf.ten_file == *file {
                nf.muc.push(nhan);
                continue;
            }
        }
        kq.push(NhomThieuFile {
            ten_file: file.clone(),
            muc: vec![nhan],
        });
    }
    kq
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn nhan_hanh_dong_va_bang() {
        assert_eq!(nhan_hanh_dong("huy"), "Hủy");
        assert_eq!(nhan_hanh_dong("khoi_phuc"), "Khôi phục");
        assert_eq!(nhan_hanh_dong("la"), "la");
        assert_eq!(nhan_bang("don_hang"), "Đơn hàng");
        assert_eq!(nhan_bang("profiles"), "Tài khoản");
        assert_eq!(nhan_bang("khac"), "khac");
    }

    #[test]
    fn mo_ta_dong_huy_dung_ban_truoc() {
        let truoc = json!({
            "so_don": "DH0001",
            "khach_hang_ten": "Công ty A",
            "cong_trinh_ten": "Cầu B",
            "khoi_luong": 12.5,
            "don_vi": "m3",
            "ngay_giao": "2026-12-09"
        });
        let sau = json!({ "so_don": "DH0001", "khach_hang_ten": "Công ty A" });
        let b = ban_ghi_cua_dong("huy", Some(&truoc), Some(&sau));
        assert_eq!(mo_ta_doi_tuong("don_hang", b), "Đơn DH0001");
        let chi_tiet = mo_ta_chi_tiet("don_hang", b, Some("Khách đổi ý"), "huy");
        assert!(chi_tiet.contains("Công ty A"));
        assert!(chi_tiet.contains("KL 12,5 m3"));
        assert!(chi_tiet.contains("giao 09/12/2026"));
        assert!(chi_tiet.contains("Lý do: Khách đổi ý"));
    }

    #[test]
    fn mo_ta_tao_moi_dung_ban_sau() {
        let sau = json!({ "so_phieu": "A0007", "khach_hang_ten": "Công ty C", "luong_xuat": 8 });
        let b = ban_ghi_cua_dong("tao", None, Some(&sau));
        assert_eq!(mo_ta_doi_tuong("phieu", b), "Phiếu A0007");
        assert_eq!(
            mo_ta_chi_tiet("phieu", b, None, "tao"),
            "Công ty C · KL 8 m3"
        );
        let hs = json!({ "email": "a@b.vn", "vai_tro": "tai_xe", "active": false });
        assert_eq!(mo_ta_doi_tuong("profiles", Some(&hs)), "Tài khoản");
        assert_eq!(
            mo_ta_chi_tiet("profiles", Some(&hs), None, "sua"),
            "a@b.vn · Tài xế · ngừng dùng"
        );
    }

    #[test]
    fn nhan_dien_loi_thieu_doi_tuong() {
        let loi = |ma: &str, m: &str| ApiError {
            code: ma.to_string(),
            message: m.to_string(),
        };
        assert!(la_loi_thieu_doi_tuong(&loi("PGRST205", "x")));
        assert!(la_loi_thieu_doi_tuong(&loi("42P01", "x")));
        assert!(la_loi_thieu_doi_tuong(&loi("", "relation does not exist")));
        assert!(la_loi_thieu_doi_tuong(&loi("", "Could not find the function")));
        assert!(!la_loi_thieu_doi_tuong(&loi("P0001", "Email không đúng định dạng")));
        assert!(!la_loi_thieu_doi_tuong(&loi("42501", "permission denied")));
    }

    #[test]
    fn danh_sach_kiem_tra_du_26_muc() {
        let ds = danh_sach_kiem_tra();
        assert_eq!(ds.len(), 26);
    }

    #[test]
    fn gom_thieu_theo_file_sap_xep() {
        let thieu = vec![
            ("Hàm".to_string(), "xoa_tai_khoan()".to_string(), "12-quyen-xoa-admin.sql".to_string()),
            ("Bảng".to_string(), "phieu".to_string(), "01-schema.sql".to_string()),
            ("Bảng".to_string(), "profiles".to_string(), "01-schema.sql".to_string()),
        ];
        let nhom = gom_thieu_theo_file(&thieu);
        assert_eq!(nhom.len(), 2);
        assert_eq!(nhom[0].ten_file, "01-schema.sql");
        assert_eq!(nhom[0].muc, vec!["Bảng: phieu".to_string(), "Bảng: profiles".to_string()]);
        assert_eq!(nhom[1].ten_file, "12-quyen-xoa-admin.sql");
        assert_eq!(nhom[1].muc, vec!["Hàm: xoa_tai_khoan()".to_string()]);
    }
}
