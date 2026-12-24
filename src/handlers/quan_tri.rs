// =====================================================================
// src/handlers/quan_tri.rs
// TRANG QUẢN TRỊ (/quan-tri) — bản Rust của quan-tri.html +
// js/trang-quan-tri.js.
//
// Gồm các tab: Tài khoản, Danh mục (mác bê tông, tài xế, xe), Máy cấp
// hàng, Chữ ký, Lịch sử thao tác, Cài đặt database.
// QUYỀN: chỉ người quản lý danh mục hoặc quản lý tài khoản mới vào
// được (điều độ chỉ thấy phần danh mục + chữ ký). RLS trong database
// là chốt chặn thật.
// =====================================================================

use std::collections::{HashMap, HashSet};

use askama::Template;
use axum::body::Body;
use axum::extract::{Form, Path, Query, State};
use axum::Json;
use axum::http::{header, HeaderMap, HeaderValue};
use axum::response::{IntoResponse, Response};
use serde::Deserialize;
use serde_json::{json, Map, Value};

use crate::auth::{quyen_cua, ten_vai_tro};
use crate::cham_cong;
use crate::format::*;
use crate::handlers::*;
use crate::quan_tri as logic;
use crate::repo;
use crate::session::{cookie_ma_may, Phien};
use crate::supabase::ApiError;

// =====================================================================
// KIỂU DỮ LIỆU ĐƯA RA TEMPLATE
// =====================================================================

#[derive(Clone)]
pub struct TabView {
    pub nhan: String,
    pub href: String,
    pub dang_o: bool,
}

#[derive(Clone)]
pub struct OView {
    pub nhan: String,
    pub gia_tri: String,
}

#[derive(Clone)]
pub struct TaiKhoanRowView {
    pub ho_ten: String,
    pub email: String,
    pub vai_tro: Vec<LuaChon>,
    pub trang_thai_text: String,
    pub trang_thai_class: String,
    pub href_sua_ten: String,
    pub href_mat_khau: String,
    pub action_vai_tro: String,
    pub la_toi: bool,
    pub action_trang_thai: String,
    pub nhan_trang_thai: String,
    pub icon_khoa: String,
    pub active_moi: String,
    pub co_xac_nhan: bool,
    pub xac_nhan: String,
    pub action_xoa: String,
    pub xac_nhan_xoa: String,
}

#[derive(Clone)]
pub struct FormSuaTenView {
    pub tieu_de: String,
    pub nhan: String,
    pub action: String,
    pub ho_ten: String,
}

#[derive(Clone)]
pub struct FormMatKhauView {
    pub tieu_de: String,
    pub nhan: String,
    pub goi_y: String,
    pub action: String,
}

#[derive(Clone)]
pub struct DmDongView {
    pub cac_o: Vec<OView>,
    pub ngung: bool,
    pub trang_thai_text: String,
    pub trang_thai_class: String,
    pub href_sua: String,
    pub action_trang_thai: String,
    pub active_moi: String,
    pub nhan_trang_thai: String,
    pub co_xac_nhan: bool,
    pub xac_nhan: String,
    pub action_xoa: String,
    pub xac_nhan_xoa: String,
    pub hien_xoa: bool,
}

#[derive(Clone)]
pub struct TruongView {
    pub ten: String,
    pub nhan: String,
    pub goi_y: String,
    pub gia_tri: String,
    pub kieu_input: String,
    pub la_so: bool,
    pub bat_buoc: bool,
    pub la_chon: bool,
    pub placeholder_chon: String,
    pub lua_chon: Vec<LuaChon>,
}

#[derive(Clone)]
pub struct FormDmView {
    pub tieu_de: String,
    pub action: String,
    pub href_dong: String,
    pub truong: Vec<TruongView>,
}

#[derive(Clone)]
pub struct NhatKyRowView {
    pub thoi_diem: String,
    pub nguoi: String,
    pub hanh_dong: String,
    pub doi_tuong: String,
    pub chi_tiet: String,
    pub co_khoi_phuc: bool,
    pub action_khoi_phuc: String,
    pub xac_nhan_khoi_phuc: String,
    pub tieu_de_khoi_phuc: String,
    pub co_xoa_don: bool,
    pub action_xoa_don: String,
    pub xac_nhan_xoa_don: String,
    pub tieu_de_xoa_don: String,
    pub hien_xoa_dong: bool,
    pub action_xoa_dong: String,
    pub xac_nhan_xoa_dong: String,
}

#[derive(Clone)]
pub struct NhomFileView {
    pub ten_file: String,
    pub muc: Vec<String>,
}

#[derive(Clone)]
pub struct KiemTraDbView {
    pub ok: bool,
    pub loi: String,
    pub tom_tat: String,
    pub co_thieu: bool,
    pub nhom_file: Vec<NhomFileView>,
}

#[derive(Clone)]
pub struct CcNgayView {
    pub nhan: String,
    pub thu: String,
    pub la_cn: bool,
}

#[derive(Clone)]
pub struct CcOCellView {
    pub ngay: u32,
    pub trang_thai: String,
    pub ky: String,
    pub lop: String,
    pub title: String,
    pub aria: String,
}

#[derive(Clone)]
pub struct CcDongView {
    pub stt: usize,
    pub tai_xe_id: String,
    pub ho_ten: String,
    pub o_ngay: Vec<CcOCellView>,
    pub tc: String,
    pub ghi_chu: String,
}

#[derive(Clone)]
pub struct CcTongNgayView {
    pub ngay: u32,
    pub so: String,
}

#[derive(Template)]
#[template(path = "quan_tri.html")]
pub struct QuanTriTemplate {
    pub tieu_de: String,
    pub ten_cong_ty: String,
    pub phien_ban: String,
    pub logo: String,
    pub nguoi_dung: NguoiDungView,
    pub menu: Vec<MenuItem>,
    pub thong_bao: Option<ThongBaoView>,
    pub ds_tab: Vec<TabView>,
    pub la_tai_khoan: bool,
    pub la_danh_muc: bool,
    pub la_cham_cong: bool,
    pub la_may: bool,
    pub la_chu_ky: bool,
    pub la_nhat_ky: bool,
    pub la_cai_dat: bool,
    pub la_quan_tri: bool,
    // Tài khoản
    pub ds_tai_khoan: Vec<TaiKhoanRowView>,
    pub co_tai_khoan: bool,
    pub form_tao_mo: bool,
    pub href_tao: String,
    pub href_dong_tao: String,
    pub ds_vai_tro_tao: Vec<LuaChon>,
    pub form_sua_ten: Option<FormSuaTenView>,
    pub form_mat_khau: Option<FormMatKhauView>,
    // Danh mục
    pub dm_tab: Vec<TabView>,
    pub dm: String,
    pub tieu_de_danh_muc: String,
    pub hien_ngung: bool,
    pub cot: Vec<String>,
    pub cot_span: usize,
    pub ds_dong: Vec<DmDongView>,
    pub co_dong: bool,
    pub dong_trong_text: String,
    pub href_them_dm: String,
    pub form_dm: Option<FormDmView>,
    // Chấm công
    pub cc_thang: String,
    pub cc_so_ngay: usize,
    pub cc_dong_thang: String,
    pub cc_ngay: Vec<CcNgayView>,
    pub cc_dong: Vec<CcDongView>,
    pub cc_co_dong: bool,
    pub cc_dong_trong: String,
    pub cc_tong_ngay: Vec<CcTongNgayView>,
    pub cc_tong_tc: String,
    pub cc_tom_tat: String,
    pub cc_href_truoc: String,
    pub cc_href_sau: String,
    pub cc_href_xuat_excel: String,
    pub cc_co_quyen_sua: bool,
    // Máy cấp hàng
    pub ma_may: String,
    pub co_canh_bao: bool,
    pub canh_bao_ma_may: String,
    // Chữ ký
    pub chu_ky_trang_thai: String,
    // Lịch sử thao tác
    pub ds_nhat_ky: Vec<NhatKyRowView>,
    pub co_nhat_ky: bool,
    pub nhat_ky_trong: String,
    pub href_tai_lai_nhat_ky: String,
    // Cài đặt database
    pub kiem_tra: Option<KiemTraDbView>,
    pub href_kiem_tra_lai: String,
}

#[derive(Deserialize, Default, Debug)]
pub struct QuanTriQuery {
    pub tab: Option<String>,
    pub dm: Option<String>,
    pub them: Option<String>,
    pub sua: Option<String>,
    pub mk: Option<String>,
    pub hien_ngung: Option<String>,
    pub thang: Option<String>,
    pub tb: Option<String>,
    pub kieu_tb: Option<String>,
}

#[derive(Deserialize, Default, Debug)]
pub struct YeuCauLuuChamCong {
    #[serde(default)]
    pub thang: String,
    #[serde(default)]
    pub dong: Vec<DongLuuChamCong>,
}

#[derive(Deserialize, Default, Debug)]
pub struct DongLuuChamCong {
    #[serde(default)]
    pub tai_xe_id: String,
    #[serde(default)]
    pub days: Vec<Option<String>>,
    #[serde(default)]
    pub ghi_chu: Option<String>,
}

#[derive(Deserialize, Default, Debug)]
pub struct FormTaoTaiKhoan {
    #[serde(default)]
    pub ho_ten: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub mat_khau: String,
    #[serde(default)]
    pub vai_tro: String,
}

#[derive(Deserialize, Default, Debug)]
pub struct FormHoTen {
    #[serde(default)]
    pub ho_ten: String,
}

#[derive(Deserialize, Default, Debug)]
pub struct FormMatKhau {
    #[serde(default)]
    pub mat_khau: String,
}

#[derive(Deserialize, Default, Debug)]
pub struct FormVaiTro {
    #[serde(default)]
    pub vai_tro: String,
}

#[derive(Deserialize, Default, Debug)]
pub struct FormActive {
    #[serde(default)]
    pub active: String,
    #[serde(default)]
    pub hien_ngung: String,
}

#[derive(Deserialize, Default, Debug)]
pub struct FormHienNgung {
    #[serde(default)]
    pub hien_ngung: String,
}

#[derive(Deserialize, Default, Debug)]
pub struct FormMaMay {
    #[serde(default)]
    pub ma: String,
}

#[derive(Deserialize, Default, Debug)]
pub struct FormDanhMuc {
    #[serde(default)]
    pub ma: String,
    #[serde(default)]
    pub ma_mac: String,
    #[serde(default)]
    pub ten_mac: String,
    #[serde(default)]
    pub do_sut: String,
    #[serde(default)]
    pub don_vi: String,
    #[serde(default)]
    pub ho_ten: String,
    #[serde(default)]
    pub dien_thoai: String,
    #[serde(default)]
    pub user_id: String,
    #[serde(default)]
    pub bien_so: String,
    #[serde(default)]
    pub cong_suat_m3: String,
    #[serde(default)]
    pub bi_xe_kg: String,
    #[serde(default)]
    pub tai_xe_id: String,
    #[serde(default)]
    pub hien_ngung: String,
}

impl FormDanhMuc {
    fn truong(&self, ten: &str) -> String {
        match ten {
            "ma" => self.ma.clone(),
            "ma_mac" => self.ma_mac.clone(),
            "ten_mac" => self.ten_mac.clone(),
            "do_sut" => self.do_sut.clone(),
            "don_vi" => self.don_vi.clone(),
            "ho_ten" => self.ho_ten.clone(),
            "dien_thoai" => self.dien_thoai.clone(),
            "user_id" => self.user_id.clone(),
            "bien_so" => self.bien_so.clone(),
            "cong_suat_m3" => self.cong_suat_m3.clone(),
            "bi_xe_kg" => self.bi_xe_kg.clone(),
            "tai_xe_id" => self.tai_xe_id.clone(),
            _ => String::new(),
        }
        .trim()
        .to_string()
    }
}

// =====================================================================
// TRỢ GIÚP: ĐƯỜNG DẪN, CHUYỂN TRANG, DỮ LIỆU DANH MỤC
// =====================================================================

fn duong_dan(
    tab: &str,
    dm: &str,
    them: bool,
    sua: Option<&str>,
    mk: Option<&str>,
    hien_ngung: bool,
    tb: Option<(&str, &str)>,
) -> String {
    let mut phan: Vec<String> = Vec::new();
    if !tab.is_empty() {
        phan.push(format!("tab={}", ma_hoa_url(tab)));
    }
    if !dm.is_empty() {
        phan.push(format!("dm={}", ma_hoa_url(dm)));
    }
    if hien_ngung {
        phan.push("hien_ngung=1".to_string());
    }
    if them {
        phan.push("them=1".to_string());
    }
    if let Some(id) = sua.filter(|s| !s.is_empty()) {
        phan.push(format!("sua={}", ma_hoa_url(id)));
    }
    if let Some(id) = mk.filter(|s| !s.is_empty()) {
        phan.push(format!("mk={}", ma_hoa_url(id)));
    }
    if let Some((noi_dung, kieu)) = tb {
        phan.push(format!("tb={}", ma_hoa_url(noi_dung)));
        phan.push(format!("kieu_tb={}", ma_hoa_url(kieu)));
    }
    if phan.is_empty() {
        "/quan-tri".to_string()
    } else {
        format!("/quan-tri?{}", phan.join("&"))
    }
}

fn ve_tai_khoan(tb: (&str, &str)) -> Response {
    chuyen_huong(&duong_dan("tai-khoan", "", false, None, None, false, Some(tb)))
}

fn ve_tai_khoan_them(tb: (&str, &str)) -> Response {
    chuyen_huong(&duong_dan("tai-khoan", "", true, None, None, false, Some(tb)))
}

fn ve_tai_khoan_sua(id: &str, tb: (&str, &str)) -> Response {
    chuyen_huong(&duong_dan(
        "tai-khoan",
        "",
        false,
        Some(id),
        None,
        false,
        Some(tb),
    ))
}

fn ve_tai_khoan_mk(id: &str, tb: (&str, &str)) -> Response {
    chuyen_huong(&duong_dan(
        "tai-khoan",
        "",
        false,
        None,
        Some(id),
        false,
        Some(tb),
    ))
}

fn ve_danh_muc(bang: &str, hien_ngung: bool, tb: (&str, &str)) -> Response {
    chuyen_huong(&duong_dan(
        "danh-muc",
        bang,
        false,
        None,
        None,
        hien_ngung,
        Some(tb),
    ))
}

fn ve_danh_muc_them(bang: &str, hien_ngung: bool, tb: (&str, &str)) -> Response {
    chuyen_huong(&duong_dan(
        "danh-muc",
        bang,
        true,
        None,
        None,
        hien_ngung,
        Some(tb),
    ))
}

fn ve_danh_muc_sua(bang: &str, id: &str, hien_ngung: bool, tb: (&str, &str)) -> Response {
    chuyen_huong(&duong_dan(
        "danh-muc",
        bang,
        false,
        Some(id),
        None,
        hien_ngung,
        Some(tb),
    ))
}

fn ve_may(tb: (&str, &str)) -> Response {
    chuyen_huong(&duong_dan("may", "", false, None, None, false, Some(tb)))
}

fn ve_nhat_ky(tb: (&str, &str)) -> Response {
    chuyen_huong(&duong_dan("nhat-ky", "", false, None, None, false, Some(tb)))
}

fn bang_hop_le(bang: &str) -> bool {
    matches!(bang, "mac_be_tong" | "tai_di_xe" | "xe")
}

fn nhan_dm(bang: &str) -> &'static str {
    match bang {
        "mac_be_tong" => "Mác bê tông",
        "tai_di_xe" => "Tài xế",
        "xe" => "Xe",
        _ => "",
    }
}

fn cot_dm(bang: &str) -> Vec<&'static str> {
    match bang {
        "mac_be_tong" => vec!["Mã mác", "Mác bê tông", "Độ sụt", "Đơn vị"],
        "tai_di_xe" => vec!["Mã", "Họ tên tài xế", "Điện thoại", "Tài khoản đăng nhập"],
        "xe" => vec![
            "Mã",
            "Biển số",
            "Dung tích thùng (m3)",
            "Bì xe (kg)",
            "Tài xế mặc định",
        ],
        _ => Vec::new(),
    }
}

#[derive(Clone, Copy)]
enum KieuTruong {
    Text,
    Tel,
    So,
    ChonTaiKhoan,
    ChonTaiXe,
}

struct DinhNghiaTruong {
    ten: &'static str,
    nhan: &'static str,
    kieu: KieuTruong,
    bat_buoc: bool,
    goi_y: &'static str,
}

fn dinh_nghia_dm(bang: &str) -> Vec<DinhNghiaTruong> {
    match bang {
        "mac_be_tong" => vec![
            DinhNghiaTruong {
                ten: "ma_mac",
                nhan: "Mã mác",
                kieu: KieuTruong::Text,
                bat_buoc: true,
                goi_y: "M10S1028",
            },
            DinhNghiaTruong {
                ten: "ten_mac",
                nhan: "Mác bê tông",
                kieu: KieuTruong::Text,
                bat_buoc: true,
                goi_y: "M100R28",
            },
            DinhNghiaTruong {
                ten: "do_sut",
                nhan: "Độ sụt",
                kieu: KieuTruong::Text,
                bat_buoc: false,
                goi_y: "Ví dụ: 10 +/-2 (tự nhập khi lập đơn/phiếu)",
            },
            DinhNghiaTruong {
                ten: "don_vi",
                nhan: "Đơn vị",
                kieu: KieuTruong::Text,
                bat_buoc: false,
                goi_y: "m3",
            },
        ],
        "tai_di_xe" => vec![
            DinhNghiaTruong {
                ten: "ma",
                nhan: "Mã",
                kieu: KieuTruong::Text,
                bat_buoc: false,
                goi_y: "TX001",
            },
            DinhNghiaTruong {
                ten: "ho_ten",
                nhan: "Họ tên tài xế",
                kieu: KieuTruong::Text,
                bat_buoc: true,
                goi_y: "",
            },
            DinhNghiaTruong {
                ten: "dien_thoai",
                nhan: "Điện thoại",
                kieu: KieuTruong::Tel,
                bat_buoc: false,
                goi_y: "",
            },
            DinhNghiaTruong {
                ten: "user_id",
                nhan: "Tài khoản đăng nhập",
                kieu: KieuTruong::ChonTaiKhoan,
                bat_buoc: false,
                goi_y: "",
            },
        ],
        "xe" => vec![
            DinhNghiaTruong {
                ten: "ma",
                nhan: "Mã",
                kieu: KieuTruong::Text,
                bat_buoc: false,
                goi_y: "XE001",
            },
            DinhNghiaTruong {
                ten: "bien_so",
                nhan: "Biển số",
                kieu: KieuTruong::Text,
                bat_buoc: true,
                goi_y: "51C-123.45",
            },
            DinhNghiaTruong {
                ten: "cong_suat_m3",
                nhan: "Dung tích thùng (m3)",
                kieu: KieuTruong::So,
                bat_buoc: false,
                goi_y: "Ví dụ: 10 hoặc 8",
            },
            DinhNghiaTruong {
                ten: "bi_xe_kg",
                nhan: "Bì xe (kg)",
                kieu: KieuTruong::So,
                bat_buoc: false,
                goi_y: "Ví dụ: 14370",
            },
            DinhNghiaTruong {
                ten: "tai_xe_id",
                nhan: "Tài xế mặc định",
                kieu: KieuTruong::ChonTaiXe,
                bat_buoc: false,
                goi_y: "",
            },
        ],
        _ => Vec::new(),
    }
}

/// Một dòng danh mục đã chuẩn bị sẵn để vẽ bảng và mở form sửa.
struct MucDm {
    id: String,
    ten: String,
    ngung: bool,
    o: Vec<OView>,
    gia_tri: HashMap<String, String>,
}

fn dong_dm_view(
    bang: &str,
    muc: &MucDm,
    hien_ngung: bool,
    la_quan_tri: bool,
) -> DmDongView {
    let nhan_lower = nhan_dm(bang).to_lowercase();
    DmDongView {
        cac_o: muc.o.clone(),
        ngung: muc.ngung,
        trang_thai_text: if muc.ngung {
            "Ngừng dùng".to_string()
        } else {
            "Đang dùng".to_string()
        },
        trang_thai_class: if muc.ngung {
            "nhan-trang-thai--ngung".to_string()
        } else {
            "nhan-trang-thai--chot".to_string()
        },
        href_sua: duong_dan(
            "danh-muc",
            bang,
            false,
            Some(muc.id.as_str()),
            None,
            hien_ngung,
            None,
        ),
        action_trang_thai: format!("/quan-tri/danh-muc/{bang}/{}/trang-thai", muc.id),
        active_moi: if muc.ngung { "1" } else { "0" }.to_string(),
        nhan_trang_thai: if muc.ngung {
            "Dùng lại".to_string()
        } else {
            "Ngừng dùng".to_string()
        },
        co_xac_nhan: muc.ngung,
        xac_nhan: if muc.ngung {
            format!(
                "Ngừng dùng mục này?\nMục \"{}\" sẽ không hiện khi cấp hàng mới. Phiếu cũ vẫn giữ nguyên tên đã dùng.",
                muc.ten
            )
        } else {
            String::new()
        },
        action_xoa: format!("/quan-tri/danh-muc/{bang}/{}/xoa", muc.id),
        xac_nhan_xoa: format!(
            "Xóa {} \"{}\"?\nMục sẽ bị xóa hẳn khỏi danh mục. Đơn và phiếu cũ vẫn giữ tên đã lưu. Không thể hoàn tác.",
            nhan_lower, muc.ten
        ),
        hien_xoa: la_quan_tri,
    }
}

fn tao_form_dm(
    bang: &str,
    dm: &str,
    hien_ngung: bool,
    sua_id: Option<&str>,
    them: bool,
    ds_muc: &[MucDm],
    tk_tx: &[repo::TaiKhoanTaiXe],
    ds_tx: &[repo::TaiDiXe],
) -> Option<FormDmView> {
    let dang_sua = sua_id.and_then(|id| ds_muc.iter().find(|m| m.id == id));
    let (tieu_de, action, muc) = if let Some(m) = dang_sua {
        (
            format!("Sửa: {}", m.ten),
            format!("/quan-tri/danh-muc/{bang}/{}/sua", m.id),
            Some(m),
        )
    } else if sua_id.is_some() {
        return None;
    } else if them {
        (
            format!("Thêm {} mới", nhan_dm(bang).to_lowercase()),
            format!("/quan-tri/danh-muc/{bang}/tao"),
            None,
        )
    } else {
        return None;
    };

    let mut truong: Vec<TruongView> = Vec::new();
    for d in dinh_nghia_dm(bang) {
        let gia_tri = muc
            .and_then(|m| m.gia_tri.get(d.ten))
            .cloned()
            .unwrap_or_default();
        match d.kieu {
            KieuTruong::Text | KieuTruong::Tel | KieuTruong::So => {
                truong.push(TruongView {
                    ten: d.ten.to_string(),
                    nhan: d.nhan.to_string(),
                    goi_y: d.goi_y.to_string(),
                    gia_tri,
                    kieu_input: if matches!(d.kieu, KieuTruong::Tel) {
                        "tel".to_string()
                    } else {
                        "text".to_string()
                    },
                    la_so: matches!(d.kieu, KieuTruong::So),
                    bat_buoc: d.bat_buoc,
                    la_chon: false,
                    placeholder_chon: String::new(),
                    lua_chon: Vec::new(),
                });
            }
            KieuTruong::ChonTaiKhoan => {
                let lua_chon = tk_tx
                    .iter()
                    .map(|tk| LuaChon {
                        gia_tri: tk.id.clone(),
                        nhan: tk.ho_ten.clone(),
                        chon: tk.id == gia_tri,
                    })
                    .collect();
                let placeholder = if tk_tx.is_empty() {
                    "— Không gắn tài khoản — (chưa có tài khoản vai trò tài xế)".to_string()
                } else {
                    "— Không gắn tài khoản —".to_string()
                };
                truong.push(TruongView {
                    ten: d.ten.to_string(),
                    nhan: d.nhan.to_string(),
                    goi_y: String::new(),
                    gia_tri,
                    kieu_input: "text".to_string(),
                    la_so: false,
                    bat_buoc: d.bat_buoc,
                    la_chon: true,
                    placeholder_chon: placeholder,
                    lua_chon,
                });
            }
            KieuTruong::ChonTaiXe => {
                let lua_chon = ds_tx
                    .iter()
                    .map(|tx| LuaChon {
                        gia_tri: tx.id.clone(),
                        nhan: tx.ho_ten.clone(),
                        chon: tx.id == gia_tri,
                    })
                    .collect();
                truong.push(TruongView {
                    ten: d.ten.to_string(),
                    nhan: d.nhan.to_string(),
                    goi_y: String::new(),
                    gia_tri,
                    kieu_input: "text".to_string(),
                    la_so: false,
                    bat_buoc: d.bat_buoc,
                    la_chon: true,
                    placeholder_chon: "— Không gắn —".to_string(),
                    lua_chon,
                });
            }
        }
    }

    Some(FormDmView {
        tieu_de,
        action,
        href_dong: duong_dan("danh-muc", dm, false, None, None, hien_ngung, None),
        truong,
    })
}

// =====================================================================
// GET /quan-tri
// =====================================================================

fn tab_view(khoa: &str, nhan: &str) -> TabView {
    TabView {
        nhan: nhan.to_string(),
        href: duong_dan(khoa, "", false, None, None, false, None),
        dang_o: false,
    }
}

fn tab_hop_le(tab: &str, q: &crate::auth::Quyen) -> bool {
    match tab {
        "tai-khoan" => q.quan_ly_tai_khoan,
        "danh-muc" => q.quan_ly_danh_muc,
        "cham-cong" => q.quan_ly_danh_muc || q.quan_ly_tai_khoan,
        "may" => q.quan_ly_tai_khoan,
        "chu-ky" => q.tao_phieu,
        "nhat-ky" => q.quan_ly_tai_khoan && q.xem_nhat_ky,
        "cai-dat" => q.quan_ly_tai_khoan,
        _ => false,
    }
}

fn duong_dan_cham_cong(thang: &str) -> String {
    format!(
        "/quan-tri?tab=cham-cong&thang={}",
        ma_hoa_url(thang.trim())
    )
}

fn thang_chon(q: &QuanTriQuery) -> String {
    let t = q.thang.as_deref().unwrap_or("").trim();
    if cham_cong::thang_hop_le(t) {
        t.to_string()
    } else {
        cham_cong::thang_nay_vn()
    }
}

pub async fn trang_quan_tri(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<QuanTriQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_danh_muc && !quyen.quan_ly_tai_khoan {
        let url = format!(
            "/don-hang?tb={}&kieu_tb=canh-bao",
            ma_hoa_url("Bạn không có quyền vào trang Quản trị.")
        );
        return chuyen_huong_tam(&url);
    }

    let la_quan_tri = quyen.xoa_tat_ca;

    // Các tab được phép thấy, theo đúng thứ tự bản gốc.
    let mut ds_tab: Vec<TabView> = Vec::new();
    if quyen.quan_ly_tai_khoan {
        ds_tab.push(tab_view("tai-khoan", "Tài khoản"));
    }
    if quyen.quan_ly_danh_muc {
        ds_tab.push(tab_view("danh-muc", "Danh mục"));
    }
    ds_tab.push(tab_view("cham-cong", "Chấm công"));
    if quyen.quan_ly_tai_khoan {
        ds_tab.push(tab_view("may", "Máy cấp hàng"));
    }
    if quyen.tao_phieu {
        ds_tab.push(tab_view("chu-ky", "Chữ ký"));
    }
    if quyen.quan_ly_tai_khoan && quyen.xem_nhat_ky {
        ds_tab.push(tab_view("nhat-ky", "Lịch sử thao tác"));
    }
    if quyen.quan_ly_tai_khoan {
        ds_tab.push(tab_view("cai-dat", "Cài đặt database"));
    }

    let mac_dinh = if quyen.quan_ly_tai_khoan {
        "tai-khoan"
    } else {
        "danh-muc"
    };
    let mut tab = q.tab.clone().unwrap_or_else(|| mac_dinh.to_string());
    if !tab_hop_le(&tab, &quyen) {
        tab = mac_dinh.to_string();
    }
    for t in ds_tab.iter_mut() {
        t.dang_o = t.href == duong_dan(&tab, "", false, None, None, false, None);
    }

    let mut tpl = QuanTriTemplate {
        tieu_de: "Quản trị".to_string(),
        ten_cong_ty: st.cfg.ten_cong_ty.clone(),
        phien_ban: PHIEN_BAN.to_string(),
        logo: format!("/{}", st.cfg.logo_phieu.trim_start_matches('/')),
        nguoi_dung: nguoi_dung_view(&phien),
        menu: menu_theo_quyen(&phien, "/quan-tri"),
        thong_bao: thong_bao_tu_query(q.tb.as_deref(), q.kieu_tb.as_deref()),
        ds_tab,
        la_tai_khoan: false,
        la_danh_muc: false,
        la_cham_cong: false,
        la_may: false,
        la_chu_ky: false,
        la_nhat_ky: false,
        la_cai_dat: false,
        la_quan_tri,
        ds_tai_khoan: Vec::new(),
        co_tai_khoan: false,
        form_tao_mo: false,
        href_tao: String::new(),
        href_dong_tao: duong_dan("tai-khoan", "", false, None, None, false, None),
        ds_vai_tro_tao: Vec::new(),
        form_sua_ten: None,
        form_mat_khau: None,
        dm_tab: Vec::new(),
        dm: String::new(),
        tieu_de_danh_muc: String::new(),
        hien_ngung: false,
        cot: Vec::new(),
        cot_span: 0,
        ds_dong: Vec::new(),
        co_dong: false,
        dong_trong_text: "Chưa có mục nào.".to_string(),
        href_them_dm: String::new(),
        form_dm: None,
        cc_thang: String::new(),
        cc_so_ngay: 0,
        cc_dong_thang: String::new(),
        cc_ngay: Vec::new(),
        cc_dong: Vec::new(),
        cc_co_dong: false,
        cc_dong_trong: String::new(),
        cc_tong_ngay: Vec::new(),
        cc_tong_tc: String::new(),
        cc_tom_tat: String::new(),
        cc_href_truoc: String::new(),
        cc_href_sau: String::new(),
        cc_href_xuat_excel: String::new(),
        cc_co_quyen_sua: false,
        ma_may: String::new(),
        co_canh_bao: false,
        canh_bao_ma_may: String::new(),
        chu_ky_trang_thai: "Máy này chưa cài chữ ký.".to_string(),
        ds_nhat_ky: Vec::new(),
        co_nhat_ky: false,
        nhat_ky_trong: "Chưa có thao tác nào được ghi.".to_string(),
        href_tai_lai_nhat_ky: duong_dan("nhat-ky", "", false, None, None, false, None),
        kiem_tra: None,
        href_kiem_tra_lai: "/quan-tri?tab=cai-dat&kiem_tra=1".to_string(),
    };

    match tab.as_str() {
        "tai-khoan" => {
            tpl.la_tai_khoan = true;
            let sua_id = q.sua.clone().filter(|s| !s.is_empty());
            let mk_id = q.mk.clone().filter(|s| !s.is_empty());
            let ds = match repo::ds_tat_ca_ho_so(&st.sb, &phien.access_token).await {
                Ok(d) => d,
                Err(e) => {
                    tpl.thong_bao = Some(ThongBaoView {
                        noi_dung: format!("Không tải được danh sách tài khoản: {}", e.hien_thi()),
                        loai: "loi".to_string(),
                    });
                    Vec::new()
                }
            };
            tpl.co_tai_khoan = !ds.is_empty();
            for hs in &ds {
                let la_toi = hs.id == phien.user_id;
                let ten_hien = if hs.ho_ten.trim().is_empty() {
                    "(chưa đặt tên)".to_string()
                } else {
                    hs.ho_ten.clone()
                };
                let email = hs.email.clone().unwrap_or_default();
                let vai_tro: Vec<LuaChon> = ["quan_tri", "dieu_do", "ke_toan", "tai_xe"]
                    .iter()
                    .map(|vt| LuaChon {
                        gia_tri: vt.to_string(),
                        nhan: ten_vai_tro(vt).to_string(),
                        chon: hs.vai_tro == *vt,
                    })
                    .collect();
                let ten_goi = {
                    let t = hsl_ten(&hs.ho_ten, &email);
                    if t.is_empty() {
                        "tài khoản".to_string()
                    } else {
                        t
                    }
                };
                tpl.ds_tai_khoan.push(TaiKhoanRowView {
                    ho_ten: ten_hien,
                    email: email.clone(),
                    vai_tro,
                    trang_thai_text: if hs.active {
                        "Đang dùng".to_string()
                    } else {
                        "Đã khóa".to_string()
                    },
                    trang_thai_class: if hs.active {
                        "nhan-trang-thai--chot".to_string()
                    } else {
                        "nhan-trang-thai--ngung".to_string()
                    },
                    href_sua_ten: duong_dan(
                        "tai-khoan",
                        "",
                        false,
                        Some(hs.id.as_str()),
                        None,
                        false,
                        None,
                    ),
                    href_mat_khau: duong_dan(
                        "tai-khoan",
                        "",
                        false,
                        None,
                        Some(hs.id.as_str()),
                        false,
                        None,
                    ),
                    action_vai_tro: format!("/quan-tri/tai-khoan/{}/vai-tro", hs.id),
                    la_toi,
                    action_trang_thai: format!("/quan-tri/tai-khoan/{}/trang-thai", hs.id),
                    nhan_trang_thai: if hs.active {
                        "Khóa".to_string()
                    } else {
                        "Mở khóa".to_string()
                    },
                    icon_khoa: if hs.active {
                        "ico-khoa".to_string()
                    } else {
                        "ico-mo-khoa".to_string()
                    },
                    active_moi: if hs.active { "0" } else { "1" }.to_string(),
                    co_xac_nhan: true,
                    xac_nhan: if hs.active {
                        format!(
                            "Khóa tài khoản?\n{} sẽ không đăng nhập được nữa. Phiếu cũ vẫn giữ nguyên.",
                            ten_goi
                        )
                    } else {
                        format!("Mở khóa tài khoản?\n{} sẽ đăng nhập lại được.", ten_goi)
                    },
                    action_xoa: format!("/quan-tri/tai-khoan/{}/xoa", hs.id),
                    xac_nhan_xoa: format!(
                        "Xóa tài khoản {}?\nTài khoản sẽ bị xóa hẳn và không đăng nhập được nữa. Phiếu, đơn hàng và lịch sử thao tác vẫn giữ nguyên. Không thể hoàn tác.",
                        ten_goi
                    ),
                });
            }

            // Form tạo tài khoản
            tpl.form_tao_mo = q.them.as_deref() == Some("1");
            tpl.href_tao = if tpl.form_tao_mo {
                duong_dan("tai-khoan", "", false, None, None, false, None)
            } else {
                duong_dan("tai-khoan", "", true, None, None, false, None)
            };
            tpl.ds_vai_tro_tao = vec![
                LuaChon {
                    gia_tri: "tai_xe".to_string(),
                    nhan: "Tài xế — chỉ thấy phiếu của mình".to_string(),
                    chon: true,
                },
                LuaChon {
                    gia_tri: "dieu_do".to_string(),
                    nhan: "Điều độ — đơn hàng, cấp hàng, chốt phiếu".to_string(),
                    chon: false,
                },
                LuaChon {
                    gia_tri: "ke_toan".to_string(),
                    nhan: "Kế toán — đơn hàng chính, xem và xuất báo cáo".to_string(),
                    chon: false,
                },
                LuaChon {
                    gia_tri: "quan_tri".to_string(),
                    nhan: "Quản trị viên — toàn quyền".to_string(),
                    chon: false,
                },
            ];

            if let Some(id) = sua_id.as_deref() {
                if let Some(hs) = ds.iter().find(|x| x.id == id) {
                    let email = hs.email.clone().unwrap_or_default();
                    tpl.form_sua_ten = Some(FormSuaTenView {
                        tieu_de: "Sửa họ tên".to_string(),
                        nhan: format!("Họ tên mới của {email}"),
                        action: format!("/quan-tri/tai-khoan/{}/ho-ten", hs.id),
                        ho_ten: hs.ho_ten.clone(),
                    });
                }
            }
            if let Some(id) = mk_id.as_deref() {
                if let Some(hs) = ds.iter().find(|x| x.id == id) {
                    let ten_goi = hsl_ten(&hs.ho_ten, hs.email.as_deref().unwrap_or(""));
                    let ten_goi = if ten_goi.is_empty() {
                        "tài khoản".to_string()
                    } else {
                        ten_goi
                    };
                    tpl.form_mat_khau = Some(FormMatKhauView {
                        tieu_de: "Đặt lại mật khẩu".to_string(),
                        nhan: format!("Mật khẩu mới cho {ten_goi} (ít nhất 6 ký tự)"),
                        goi_y: "Ví dụ: tsg2026".to_string(),
                        action: format!("/quan-tri/tai-khoan/{}/mat-khau", hs.id),
                    });
                }
            }
        }
        "danh-muc" => {
            tpl.la_danh_muc = true;
            let mut dm = q.dm.clone().unwrap_or_else(|| "mac_be_tong".to_string());
            if !bang_hop_le(&dm) {
                dm = "mac_be_tong".to_string();
            }
            let hien_ngung = q.hien_ngung.as_deref() == Some("1");
            tpl.dm = dm.clone();
            tpl.tieu_de_danh_muc = nhan_dm(&dm).to_string();
            tpl.hien_ngung = hien_ngung;
            tpl.href_them_dm = duong_dan(
                "danh-muc",
                &dm,
                true,
                None,
                None,
                hien_ngung,
                None,
            );
            let cot = cot_dm(&dm);
            tpl.cot = cot.iter().map(|s| s.to_string()).collect();
            tpl.cot_span = cot.len() + 2;

            for b in ["mac_be_tong", "tai_di_xe", "xe"] {
                tpl.dm_tab.push(TabView {
                    nhan: nhan_dm(b).to_string(),
                    href: duong_dan("danh-muc", b, false, None, None, hien_ngung, None),
                    dang_o: b == dm,
                });
            }

            let mut ds_muc: Vec<MucDm> = Vec::new();
            let mut tk_tx: Vec<repo::TaiKhoanTaiXe> = Vec::new();
            let mut ds_tx: Vec<repo::TaiDiXe> = Vec::new();

            if dm == "mac_be_tong" {
                match repo::ds_mac_be_tong(&st.sb, &phien.access_token).await {
                    Ok(ds) => {
                        for m in ds {
                            let ngung = m.active == Some(false);
                            let o = vec![
                                OView {
                                    nhan: "Mã mác".to_string(),
                                    gia_tri: m.ma_mac.clone(),
                                },
                                OView {
                                    nhan: "Mác bê tông".to_string(),
                                    gia_tri: m.ten_mac.clone(),
                                },
                                OView {
                                    nhan: "Độ sụt".to_string(),
                                    gia_tri: m.do_sut.clone(),
                                },
                                OView {
                                    nhan: "Đơn vị".to_string(),
                                    gia_tri: m.don_vi.clone(),
                                },
                            ];
                            let mut gt = HashMap::new();
                            gt.insert("ma_mac".to_string(), m.ma_mac.clone());
                            gt.insert("ten_mac".to_string(), m.ten_mac.clone());
                            gt.insert("do_sut".to_string(), m.do_sut.clone());
                            gt.insert("don_vi".to_string(), m.don_vi.clone());
                            ds_muc.push(MucDm {
                                id: m.id,
                                ten: m.ten_mac,
                                ngung,
                                o,
                                gia_tri: gt,
                            });
                        }
                    }
                    Err(e) => {
                        tpl.thong_bao = Some(ThongBaoView {
                            noi_dung: format!("Không tải được mác bê tông: {}", e.hien_thi()),
                            loai: "loi".to_string(),
                        });
                    }
                }
            } else if dm == "tai_di_xe" {
                tk_tx = repo::ds_tai_khoan_tai_xe(&st.sb, &phien.access_token)
                    .await
                    .unwrap_or_default();
                match repo::ds_tai_di_xe(&st.sb, &phien.access_token).await {
                    Ok(ds) => {
                        for m in ds {
                            let ngung = m.active == Some(false);
                            let tk_ten = m
                                .user_id
                                .as_deref()
                                .filter(|s| !s.is_empty())
                                .and_then(|id| tk_tx.iter().find(|x| x.id == id))
                                .map(|x| x.ho_ten.clone())
                                .unwrap_or_default();
                            let o = vec![
                                OView {
                                    nhan: "Mã".to_string(),
                                    gia_tri: m.ma.clone(),
                                },
                                OView {
                                    nhan: "Họ tên tài xế".to_string(),
                                    gia_tri: m.ho_ten.clone(),
                                },
                                OView {
                                    nhan: "Điện thoại".to_string(),
                                    gia_tri: m.dien_thoai.clone(),
                                },
                                OView {
                                    nhan: "Tài khoản đăng nhập".to_string(),
                                    gia_tri: tk_ten,
                                },
                            ];
                            let mut gt = HashMap::new();
                            gt.insert("ma".to_string(), m.ma.clone());
                            gt.insert("ho_ten".to_string(), m.ho_ten.clone());
                            gt.insert("dien_thoai".to_string(), m.dien_thoai.clone());
                            gt.insert(
                                "user_id".to_string(),
                                m.user_id.clone().unwrap_or_default(),
                            );
                            ds_muc.push(MucDm {
                                id: m.id,
                                ten: m.ho_ten,
                                ngung,
                                o,
                                gia_tri: gt,
                            });
                        }
                    }
                    Err(e) => {
                        tpl.thong_bao = Some(ThongBaoView {
                            noi_dung: format!("Không tải được tài xế: {}", e.hien_thi()),
                            loai: "loi".to_string(),
                        });
                    }
                }
            } else if dm == "xe" {
                ds_tx = repo::ds_tai_di_xe(&st.sb, &phien.access_token)
                    .await
                    .unwrap_or_default();
                match repo::ds_xe(&st.sb, &phien.access_token).await {
                    Ok(ds) => {
                        for m in ds {
                            let ngung = m.active == Some(false);
                            let tx_ten = m
                                .tai_xe_id
                                .as_deref()
                                .filter(|s| !s.is_empty())
                                .and_then(|id| ds_tx.iter().find(|x| x.id == id))
                                .map(|x| x.ho_ten.clone())
                                .unwrap_or_default();
                            let dt_text = m
                                .cong_suat_m3
                                .map(|v| format!("{} m3", so_vn(v)))
                                .unwrap_or_default();
                            let bi_text = m
                                .bi_xe_kg
                                .map(|v| format!("{} kg", so_vn(v)))
                                .unwrap_or_default();
                            let o = vec![
                                OView {
                                    nhan: "Mã".to_string(),
                                    gia_tri: m.ma.clone(),
                                },
                                OView {
                                    nhan: "Biển số".to_string(),
                                    gia_tri: m.bien_so.clone(),
                                },
                                OView {
                                    nhan: "Dung tích thùng (m3)".to_string(),
                                    gia_tri: dt_text,
                                },
                                OView {
                                    nhan: "Bì xe (kg)".to_string(),
                                    gia_tri: bi_text,
                                },
                                OView {
                                    nhan: "Tài xế mặc định".to_string(),
                                    gia_tri: tx_ten,
                                },
                            ];
                            let mut gt = HashMap::new();
                            gt.insert("ma".to_string(), m.ma.clone());
                            gt.insert("bien_so".to_string(), m.bien_so.clone());
                            gt.insert(
                                "cong_suat_m3".to_string(),
                                m.cong_suat_m3.map(so_vn).unwrap_or_default(),
                            );
                            gt.insert(
                                "bi_xe_kg".to_string(),
                                m.bi_xe_kg.map(so_vn).unwrap_or_default(),
                            );
                            gt.insert(
                                "tai_xe_id".to_string(),
                                m.tai_xe_id.clone().unwrap_or_default(),
                            );
                            ds_muc.push(MucDm {
                                id: m.id,
                                ten: m.bien_so,
                                ngung,
                                o,
                                gia_tri: gt,
                            });
                        }
                    }
                    Err(e) => {
                        tpl.thong_bao = Some(ThongBaoView {
                            noi_dung: format!("Không tải được xe: {}", e.hien_thi()),
                            loai: "loi".to_string(),
                        });
                    }
                }
            }

            for m in &ds_muc {
                if m.ngung && !hien_ngung {
                    continue;
                }
                tpl.ds_dong
                    .push(dong_dm_view(&dm, m, hien_ngung, la_quan_tri));
            }
            tpl.co_dong = !tpl.ds_dong.is_empty();

            if quyen.quan_ly_danh_muc {
                let sua_id = q.sua.clone().filter(|s| !s.is_empty());
                let them = q.them.as_deref() == Some("1");
                tpl.form_dm = tao_form_dm(
                    &dm,
                    &dm,
                    hien_ngung,
                    sua_id.as_deref(),
                    them,
                    &ds_muc,
                    &tk_tx,
                    &ds_tx,
                );
            }
        }
        "cham-cong" => {
            tpl.la_cham_cong = true;
            let thang = thang_chon(&q);
            tpl.cc_thang = thang.clone();
            tpl.cc_href_truoc = duong_dan_cham_cong(&cham_cong::doi_thang(&thang, -1));
            tpl.cc_href_sau = duong_dan_cham_cong(&cham_cong::doi_thang(&thang, 1));
            tpl.cc_href_xuat_excel = format!(
                "/quan-tri/cham-cong/xuat-excel?thang={}",
                ma_hoa_url(&thang)
            );
            tpl.cc_co_quyen_sua = quyen.quan_ly_danh_muc;
            tpl.cc_so_ngay = cham_cong::so_ngay_trong_thang(&thang);
            tpl.cc_dong_thang = cham_cong::tieu_de_thang(&thang);
            match tai_bang_cham_cong(&st, &phien.access_token, &thang).await {
                Ok(b) => {
                    tpl.cc_so_ngay = b.so_ngay;
                    tpl.cc_dong_thang = cham_cong::tieu_de_thang(&b.thang);
                    tpl.cc_ngay = b.ngay;
                    tpl.cc_dong = b.dong;
                    tpl.cc_co_dong = !tpl.cc_dong.is_empty();
                    tpl.cc_dong_trong = "Chưa có tài xế nào trong danh mục.".to_string();
                    tpl.cc_tong_ngay = b.tong_ngay;
                    tpl.cc_tong_tc = b.tong_tc.to_string();
                    tpl.cc_tom_tat = cham_cong::mo_ta_tom_tat(
                        &b.thang,
                        b.so_ngay,
                        b.da_cham,
                        b.so_tai_xe,
                        false,
                    );
                }
                Err(loi) => {
                    tpl.thong_bao = Some(ThongBaoView {
                        noi_dung: format!("Không tải được bảng chấm công: {loi}"),
                        loai: "loi".to_string(),
                    });
                    tpl.cc_dong_trong = "Không tải được dữ liệu chấm công.".to_string();
                    tpl.cc_tom_tat = String::new();
                }
            }
        }
        "may" => {
            tpl.la_may = true;
            let ma_hien_tai = ma_may_cua(&headers, &st.cfg);
            let co_cookie = lay_cookie_hop_le(&headers);
            tpl.ma_may = ma_hien_tai.clone();
            tpl.co_canh_bao = !co_cookie;
            tpl.canh_bao_ma_may = if co_cookie {
                String::new()
            } else {
                format!(
                    "Máy này chưa đặt mã riêng — đang dùng mã mặc định {}. Chọn một chữ cái A–Z cho máy này để nhớ cho lần sau.",
                    ma_hien_tai
                )
            };
        }
        "chu-ky" => {
            tpl.la_chu_ky = true;
        }
        "nhat-ky" => {
            tpl.la_nhat_ky = true;
            let ds_ky = match repo::ds_nhat_ky(&st.sb, &phien.access_token, 300).await {
                Ok(d) => d,
                Err(e) => {
                    tpl.thong_bao = Some(ThongBaoView {
                        noi_dung: format!("Không tải được lịch sử thao tác: {}", e.hien_thi()),
                        loai: "loi".to_string(),
                    });
                    tpl.nhat_ky_trong = "Không tải được lịch sử thao tác.".to_string();
                    Vec::new()
                }
            };
            let ds_don = repo::ds_don_hang_gom_huy(&st.sb, &phien.access_token, 500)
                .await
                .unwrap_or_default();
            let mut don_theo_id: HashMap<String, repo::DonHang> = HashMap::new();
            for d in ds_don {
                don_theo_id.insert(d.id.clone(), d);
            }

            let mut da_gap_don: HashSet<String> = HashSet::new();
            for n in &ds_ky {
                let ban_ghi = logic::ban_ghi_cua_dong(
                    &n.hanh_dong,
                    n.gia_tri_truoc.as_ref(),
                    n.gia_tri_sau.as_ref(),
                );
                let doi_tuong = logic::mo_ta_doi_tuong(&n.bang, ban_ghi);
                let chi_tiet = logic::mo_ta_chi_tiet(
                    &n.bang,
                    ban_ghi,
                    n.ly_do.as_deref(),
                    &n.hanh_dong,
                );
                let nguoi = if n.nguoi_ten.trim().is_empty() {
                    "(không rõ)".to_string()
                } else {
                    n.nguoi_ten.clone()
                };

                let mut co_khoi_phuc = false;
                let mut action_khoi_phuc = String::new();
                let mut xac_nhan_khoi_phuc = String::new();
                let mut tieu_de_khoi_phuc = String::new();
                let mut co_xoa_don = false;
                let mut action_xoa_don = String::new();
                let mut xac_nhan_xoa_don = String::new();
                let mut tieu_de_xoa_don = String::new();

                let don = n
                    .ban_ghi_id
                    .as_deref()
                    .and_then(|id| don_theo_id.get(id));
                if let Some(don) = don {
                    let trang_thai = don.trang_thai.as_deref().unwrap_or("");
                    let la_dong_huy = n.bang == "don_hang"
                        && (n.hanh_dong == "huy" || n.hanh_dong == "xoa")
                        && (trang_thai == "huy" || trang_thai == "xoa");
                    if la_dong_huy && !da_gap_don.contains(&don.id) {
                        da_gap_don.insert(don.id.clone());
                        co_khoi_phuc = true;
                        action_khoi_phuc = format!("/quan-tri/nhat-ky/khoi-phuc/{}", don.id);
                        xac_nhan_khoi_phuc = format!(
                            "Khôi phục đơn {}\nĐơn trở về trạng thái Mới và dùng lại được để cấp hàng.",
                            don.so_don
                        );
                        tieu_de_khoi_phuc = format!("Khôi phục đơn {}", don.so_don);
                        co_xoa_don = la_quan_tri;
                        action_xoa_don = format!("/quan-tri/nhat-ky/xoa-don/{}", don.id);
                        xac_nhan_xoa_don = format!(
                            "Xóa đơn {}?\nCác chuyến của đơn (nếu có) sẽ bị xóa hẳn khỏi Dữ liệu chuyến và Báo cáo. Đơn được đánh dấu đã xóa (khôi phục được trong Lịch sử thao tác), nhưng các chuyến đã xóa thì không khôi phục lại được.",
                            don.so_don
                        );
                        tieu_de_xoa_don = format!("Xóa đơn {}", don.so_don);
                    }
                }

                tpl.ds_nhat_ky.push(NhatKyRowView {
                    thoi_diem: gio_phut_vn(n.luc.as_deref().unwrap_or("")),
                    nguoi,
                    hanh_dong: logic::nhan_hanh_dong(&n.hanh_dong),
                    doi_tuong,
                    chi_tiet,
                    co_khoi_phuc,
                    action_khoi_phuc,
                    xac_nhan_khoi_phuc,
                    tieu_de_khoi_phuc,
                    co_xoa_don,
                    action_xoa_don,
                    xac_nhan_xoa_don,
                    tieu_de_xoa_don,
                    hien_xoa_dong: la_quan_tri,
                    action_xoa_dong: format!("/quan-tri/nhat-ky/{}/xoa", n.id),
                    xac_nhan_xoa_dong: "Xóa dòng lịch sử này?\nChỉ xóa dòng thông báo này khỏi lịch sử. Đơn hàng, phiếu và dữ liệu gốc KHÔNG bị ảnh hưởng. Không thể hoàn tác.".to_string(),
                });
            }
            tpl.co_nhat_ky = !tpl.ds_nhat_ky.is_empty();
        }
        "cai-dat" => {
            tpl.la_cai_dat = true;
            tpl.kiem_tra = Some(chay_kiem_tra(&st, &phien.access_token).await);
        }
        _ => {}
    }

    render(tpl)
}

/// Tên hiển thị để hỏi xác nhận: họ tên nếu có, không thì email.
fn hsl_ten(ho_ten: &str, email: &str) -> String {
    let t = ho_ten.trim();
    if !t.is_empty() {
        return t.to_string();
    }
    email.trim().to_string()
}

// =====================================================================
// CHẤM CÔNG: TẢI BẢNG THÁNG
// =====================================================================

struct BangChamCong {
    thang: String,
    so_ngay: usize,
    ngay: Vec<CcNgayView>,
    dong: Vec<CcDongView>,
    tong_ngay: Vec<CcTongNgayView>,
    tong_tc: usize,
    da_cham: usize,
    so_tai_xe: usize,
}

async fn tai_bang_cham_cong(
    st: &St,
    token: &str,
    thang: &str,
) -> Result<BangChamCong, String> {
    let so_ngay = cham_cong::so_ngay_trong_thang(thang);
    let mut ds_tx = repo::ds_tai_di_xe(&st.sb, token)
        .await
        .map_err(|e| e.hien_thi())?;
    ds_tx.retain(|x| x.active != Some(false));
    ds_tx.sort_by(|a, b| {
        chuan_hoa_ten(&a.ho_ten)
            .cmp(&chuan_hoa_ten(&b.ho_ten))
            .then_with(|| a.ho_ten.cmp(&b.ho_ten))
    });

    let ds_cc = repo::ds_cham_cong_thang(&st.sb, token, thang)
        .await
        .map_err(|e| e.hien_thi())?;
    let mut theo_id: HashMap<String, (Vec<Option<String>>, String)> = HashMap::new();
    for row in ds_cc {
        let days = cham_cong::days_tu_json(row.days.as_ref());
        let ghi_chu = row.ghi_chu.unwrap_or_default();
        theo_id.insert(row.tai_xe_id, (days, ghi_chu));
    }

    let mut ngay: Vec<CcNgayView> = Vec::with_capacity(so_ngay);
    for d in 1..=so_ngay as u32 {
        let thu = cham_cong::thu_trong_tuan(thang, d);
        ngay.push(CcNgayView {
            nhan: format!("{d:02}"),
            la_cn: thu == "CN",
            thu,
        });
    }

    let mut dong: Vec<CcDongView> = Vec::new();
    let mut tong_ngay: Vec<usize> = vec![0; so_ngay];
    let mut tong_tc = 0usize;
    let mut da_cham = 0usize;
    for (i, tx) in ds_tx.iter().enumerate() {
        let (days, ghi_chu) = theo_id
            .get(&tx.id)
            .cloned()
            .unwrap_or_else(|| (Vec::new(), String::new()));
        let ho_ten = tx.ho_ten.clone();
        let mut o_ngay: Vec<CcOCellView> = Vec::with_capacity(so_ngay);
        let mut co_tich = false;
        for ngay_idx in 0..so_ngay {
            let tt = days
                .get(ngay_idx)
                .and_then(|x| x.clone())
                .unwrap_or_default();
            if !tt.is_empty() {
                co_tich = true;
            }
            let ky = if tt.is_empty() {
                String::new()
            } else {
                cham_cong::ky_hieu(&tt).to_string()
            };
            let lop = if tt.is_empty() {
                String::new()
            } else {
                format!(" {}", cham_cong::lop_trang_thai(&tt))
            };
            let nhan = if tt.is_empty() {
                "chưa tích"
            } else {
                cham_cong::nhan_trang_thai(&tt)
            };
            if cham_cong::tinh_vao_tong_cong(&tt) {
                tong_ngay[ngay_idx] += 1;
            }
            o_ngay.push(CcOCellView {
                ngay: (ngay_idx + 1) as u32,
                trang_thai: tt,
                ky,
                lop,
                title: format!("Ngày {}: {}", ngay_idx + 1, nhan),
                aria: format!("{}, ngày {}: {}", ho_ten, ngay_idx + 1, nhan),
            });
        }
        if co_tich {
            da_cham += 1;
        }
        let tc = cham_cong::dem_tc(&days);
        tong_tc += tc;
        dong.push(CcDongView {
            stt: i + 1,
            tai_xe_id: tx.id.clone(),
            ho_ten,
            o_ngay,
            tc: tc.to_string(),
            ghi_chu,
        });
    }

    let ds_tong: Vec<CcTongNgayView> = (0..so_ngay)
        .map(|i| CcTongNgayView {
            ngay: (i + 1) as u32,
            so: tong_ngay[i].to_string(),
        })
        .collect();
    let so_tai_xe = ds_tx.len();
    Ok(BangChamCong {
        thang: thang.to_string(),
        so_ngay,
        ngay,
        dong,
        tong_ngay: ds_tong,
        tong_tc,
        da_cham,
        so_tai_xe,
    })
}

fn lay_cookie_hop_le(headers: &HeaderMap) -> bool {
    lay_cookie(headers, crate::session::TEN_COOKIE_MA_MAY)
        .map(|v| {
            let c = v.trim().to_uppercase();
            c.len() == 1 && c.as_bytes()[0].is_ascii_uppercase()
        })
        .unwrap_or(false)
}

// =====================================================================
// KIỂM TRA CÀI ĐẶT DATABASE
// =====================================================================

async fn chay_kiem_tra(st: &St, token: &str) -> KiemTraDbView {
    let ds = logic::danh_sach_kiem_tra();
    let tong = ds.len();
    let mut handles = Vec::new();
    for muc in ds {
        let sb = st.sb.clone();
        let token = token.to_string();
        handles.push(tokio::spawn(async move {
            let kq: Result<(), ApiError> = match muc.thu {
                logic::ThuKiemTra::Doc(bang, cot) => sb
                    .select(
                        &token,
                        bang,
                        &[
                            ("select", cot.to_string()),
                            ("limit", "1".to_string()),
                        ],
                    )
                    .await
                    .map(|_| ()),
                logic::ThuKiemTra::CapNhatDonXoa => sb
                    .update(
                        &token,
                        "don_hang",
                        &[("id", format!("eq.{}", logic::ID_RONG))],
                        &json!({ "trang_thai": "xoa" }),
                    )
                    .await
                    .map(|_| ()),
                logic::ThuKiemTra::Rpc(ham, tham_so) => {
                    sb.rpc(&token, ham, &tham_so).await.map(|_| ())
                }
            };
            (muc.nhom, muc.ten, muc.file, kq)
        }));
    }

    let mut thieu: Vec<(String, String, String)> = Vec::new();
    let mut mat_ket_noi = 0usize;
    for h in handles {
        if let Ok((nhom, ten, file, kq)) = h.await {
            if let Err(e) = kq {
                if logic::la_loi_thieu_doi_tuong(&e) {
                    thieu.push((nhom.to_string(), ten.to_string(), file.to_string()));
                } else if e.code == "MANG" {
                    mat_ket_noi += 1;
                }
            }
        }
    }

    if tong > 0 && mat_ket_noi == tong {
        return KiemTraDbView {
            ok: false,
            loi: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.".to_string(),
            tom_tat: String::new(),
            co_thieu: false,
            nhom_file: Vec::new(),
        };
    }

    if thieu.is_empty() {
        return KiemTraDbView {
            ok: true,
            loi: String::new(),
            tom_tat: format!("Đủ {tong} mục. Database đã cài đầy đủ."),
            co_thieu: false,
            nhom_file: Vec::new(),
        };
    }

    let nhom = logic::gom_thieu_theo_file(&thieu);
    let so_thieu = thieu.len();
    KiemTraDbView {
        ok: true,
        loi: String::new(),
        tom_tat: format!(
            "Thiếu {so_thieu}/{tong} mục. Chạy các file dưới đây trong Supabase → SQL Editor, theo đúng thứ tự, rồi bấm Kiểm tra lại."
        ),
        co_thieu: true,
        nhom_file: nhom
            .into_iter()
            .map(|n| NhomFileView {
                ten_file: n.ten_file,
                muc: n.muc,
            })
            .collect(),
    }
}

// =====================================================================
// TÀI KHOẢN: TẠO / SỬA HỌ TÊN / MẬT KHẨU / VAI TRÒ / KHÓA / XÓA
// =====================================================================

fn email_hop_le(s: &str) -> bool {
    if s.chars().any(|c| c.is_whitespace()) {
        return false;
    }
    let mut phan = s.split('@');
    let local = phan.next().unwrap_or("");
    let domain = phan.next().unwrap_or("");
    if local.is_empty() || domain.is_empty() || phan.next().is_some() {
        return false;
    }
    if !domain.contains('.') {
        return false;
    }
    domain.split('.').all(|p| !p.is_empty())
}

fn vai_tro_hop_le(vt: &str) -> bool {
    matches!(vt, "quan_tri" | "dieu_do" | "ke_toan" | "tai_xe")
}

pub async fn xu_ly_tao_tai_khoan(
    State(st): State<St>,
    headers: HeaderMap,
    Form(f): Form<FormTaoTaiKhoan>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_tai_khoan {
        return ve_tai_khoan(("Chỉ quản trị viên được tạo tài khoản.", "loi"));
    }
    let ho_ten = f.ho_ten.trim().to_string();
    let email = f.email.trim().to_string();
    let mat_khau = f.mat_khau.clone();
    let vai_tro = {
        let vt = f.vai_tro.trim();
        if vt.is_empty() {
            "tai_xe".to_string()
        } else {
            vt.to_string()
        }
    };

    if ho_ten.is_empty() {
        return ve_tai_khoan_them(("Chưa nhập họ tên.", "loi"));
    }
    if email.is_empty() {
        return ve_tai_khoan_them(("Chưa nhập email.", "loi"));
    }
    if !email_hop_le(&email) {
        return ve_tai_khoan_them((
            "Email không đúng định dạng. Ví dụ: taixe1@congty.vn",
            "loi",
        ));
    }
    if mat_khau.chars().count() < 6 {
        return ve_tai_khoan_them(("Mật khẩu phải có ít nhất 6 ký tự.", "loi"));
    }
    if !vai_tro_hop_le(&vai_tro) {
        return ve_tai_khoan_them(("Vai trò không hợp lệ.", "loi"));
    }

    match repo::tao_tai_khoan(
        &st.sb,
        &phien.access_token,
        &email,
        &mat_khau,
        &ho_ten,
        &vai_tro,
    )
    .await
    {
        Ok(()) => {
            let tb = format!("Đã tạo tài khoản cho {ho_ten}. Gửi email và mật khẩu cho họ.");
            ve_tai_khoan((tb.as_str(), "thanh-cong"))
        }
        Err(e) => {
            let m = e.message.to_lowercase();
            let loi = if m.contains("đã có tài khoản") {
                "Email này đã có tài khoản. Dùng email khác hoặc đặt lại mật khẩu cho tài khoản cũ."
                    .to_string()
            } else if m.contains("ít nhất 6 ký tự") {
                "Mật khẩu phải có ít nhất 6 ký tự.".to_string()
            } else if m.contains("định dạng") {
                "Email không đúng định dạng. Ví dụ: taixe1@congty.vn".to_string()
            } else {
                e.hien_thi()
            };
            ve_tai_khoan_them((loi.as_str(), "loi"))
        }
    }
}

pub async fn xu_ly_sua_ho_ten(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(f): Form<FormHoTen>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_tai_khoan {
        return ve_tai_khoan(("Chỉ quản trị viên được sửa tài khoản.", "loi"));
    }
    let ten = f.ho_ten.trim().to_string();
    if ten.is_empty() {
        return ve_tai_khoan_sua(&id, ("Họ tên không được để trống.", "loi"));
    }
    match repo::sua_bang(
        &st.sb,
        &phien.access_token,
        "profiles",
        &id,
        &json!({ "ho_ten": ten }),
    )
    .await
    {
        Ok(true) => {
            if id == phien.user_id {
                let mut p2 = phien.clone();
                p2.ho_ten = ten.clone();
                st.kho_phien.luu(p2);
            }
            let tb = format!("Đã đổi họ tên thành {ten}.");
            ve_tai_khoan((tb.as_str(), "thanh-cong"))
        }
        Ok(false) => ve_tai_khoan_sua(
            &id,
            ("Không lưu được họ tên (có thể bạn không có quyền).", "loi"),
        ),
        Err(e) => {
            let tb = e.hien_thi();
            ve_tai_khoan_sua(&id, (tb.as_str(), "loi"))
        }
    }
}

pub async fn xu_ly_dat_lai_mat_khau(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(f): Form<FormMatKhau>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_tai_khoan {
        return ve_tai_khoan(("Chỉ quản trị viên được đặt lại mật khẩu.", "loi"));
    }
    let mat_khau = f.mat_khau.clone();
    if mat_khau.chars().count() < 6 {
        return ve_tai_khoan_mk(&id, ("Mật khẩu phải có ít nhất 6 ký tự.", "loi"));
    }
    match repo::dat_lai_mat_khau(&st.sb, &phien.access_token, &id, &mat_khau).await {
        Ok(()) => ve_tai_khoan((
            "Đã đặt lại mật khẩu. Đọc mật khẩu mới cho người dùng và nhắc họ đổi sau lần đăng nhập đầu.",
            "thanh-cong",
        )),
        Err(e) => {
            let loi = if e.message.to_lowercase().contains("ít nhất 6 ký tự") {
                "Mật khẩu phải có ít nhất 6 ký tự.".to_string()
            } else {
                e.hien_thi()
            };
            ve_tai_khoan_mk(&id, (loi.as_str(), "loi"))
        }
    }
}

pub async fn xu_ly_doi_vai_tro(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(f): Form<FormVaiTro>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_tai_khoan {
        return ve_tai_khoan(("Chỉ quản trị viên được đổi vai trò.", "loi"));
    }
    let vai_tro = f.vai_tro.trim().to_string();
    if !vai_tro_hop_le(&vai_tro) {
        return ve_tai_khoan(("Vai trò không hợp lệ.", "loi"));
    }
    if id == phien.user_id && vai_tro != "quan_tri" {
        return ve_tai_khoan((
            "Không tự hạ quyền của chính mình. Nhờ một quản trị viên khác đổi giúp.",
            "loi",
        ));
    }
    let ten = lay_ten_ho_so(&st, &phien, &id).await;
    match repo::sua_bang(
        &st.sb,
        &phien.access_token,
        "profiles",
        &id,
        &json!({ "vai_tro": vai_tro }),
    )
    .await
    {
        Ok(true) => {
            let nhan_vt = ten_vai_tro(&vai_tro);
            let tb = if ten.is_empty() {
                format!("Đã đổi vai trò thành {nhan_vt}.")
            } else {
                format!("Đã đổi vai trò của {ten} thành {nhan_vt}.")
            };
            ve_tai_khoan((tb.as_str(), "thanh-cong"))
        }
        Ok(false) => ve_tai_khoan((
            "Không đổi được vai trò (có thể bạn không có quyền).",
            "loi",
        )),
        Err(e) => {
            let tb = e.hien_thi();
            ve_tai_khoan((tb.as_str(), "loi"))
        }
    }
}

pub async fn xu_ly_khoa_tai_khoan(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(f): Form<FormActive>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_tai_khoan {
        return ve_tai_khoan(("Chỉ quản trị viên được khóa tài khoản.", "loi"));
    }
    let active = f.active.trim() == "1";
    if id == phien.user_id && !active {
        return ve_tai_khoan(("Không thể tự khóa tài khoản của chính mình.", "loi"));
    }
    match repo::sua_bang(
        &st.sb,
        &phien.access_token,
        "profiles",
        &id,
        &json!({ "active": active }),
    )
    .await
    {
        Ok(true) => {
            if active {
                ve_tai_khoan(("Đã mở khóa tài khoản.", "thanh-cong"))
            } else {
                ve_tai_khoan(("Đã khóa tài khoản.", "thanh-cong"))
            }
        }
        Ok(false) => ve_tai_khoan((
            "Không đổi được trạng thái tài khoản (có thể bạn không có quyền).",
            "loi",
        )),
        Err(e) => {
            let tb = e.hien_thi();
            ve_tai_khoan((tb.as_str(), "loi"))
        }
    }
}

pub async fn xu_ly_xoa_tai_khoan(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.xoa_tat_ca {
        return ve_tai_khoan(("Chỉ quản trị viên được xóa tài khoản.", "loi"));
    }
    let ten = lay_ten_ho_so(&st, &phien, &id).await;
    match repo::xoa_tai_khoan(&st.sb, &phien.access_token, &id).await {
        Ok(()) => {
            let tb = if ten.trim().is_empty() {
                "Đã xóa tài khoản.".to_string()
            } else {
                format!("Đã xóa tài khoản {ten}.")
            };
            ve_tai_khoan((tb.as_str(), "thanh-cong"))
        }
        Err(e) => {
            let m = e.message.to_lowercase();
            let loi = if m.contains("tự xóa") {
                "Không thể tự xóa tài khoản của chính mình.".to_string()
            } else if m.contains("ít nhất một quản trị") {
                "Phải còn ít nhất một quản trị viên đang hoạt động.".to_string()
            } else if m.contains("không tìm thấy") {
                "Không tìm thấy tài khoản này.".to_string()
            } else {
                e.hien_thi()
            };
            ve_tai_khoan((loi.as_str(), "loi"))
        }
    }
}

async fn lay_ten_ho_so(st: &St, phien: &Phien, id: &str) -> String {
    match repo::doc_ho_so(&st.sb, &phien.access_token, id).await {
        Ok(Some(hs)) => hsl_ten(&hs.ho_ten, hs.email.as_deref().unwrap_or("")),
        _ => String::new(),
    }
}

// =====================================================================
// DANH MỤC: THÊM / SỬA / NGỪNG DÙNG / XÓA
// =====================================================================

async fn xu_ly_luu_danh_muc(
    st: &St,
    token: &str,
    bang: &str,
    sua_id: Option<&str>,
    f: &FormDanhMuc,
    hien_ngung: bool,
) -> Response {
    let mut obj: Map<String, Value> = Map::new();
    for d in dinh_nghia_dm(bang) {
        let raw = f.truong(d.ten);
        match d.kieu {
            KieuTruong::Text | KieuTruong::Tel => {
                if d.bat_buoc && raw.is_empty() {
                    let msg = format!("Chưa nhập \"{}\". Ô này bắt buộc.", d.nhan);
                    return match sua_id {
                        Some(id) => ve_danh_muc_sua(bang, id, hien_ngung, (msg.as_str(), "loi")),
                        None => ve_danh_muc_them(bang, hien_ngung, (msg.as_str(), "loi")),
                    };
                }
                obj.insert(d.ten.to_string(), json!(raw));
            }
            KieuTruong::ChonTaiKhoan | KieuTruong::ChonTaiXe => {
                if raw.is_empty() {
                    obj.insert(d.ten.to_string(), Value::Null);
                } else {
                    obj.insert(d.ten.to_string(), json!(raw));
                }
            }
            KieuTruong::So => {
                if raw.is_empty() {
                    obj.insert(d.ten.to_string(), Value::Null);
                } else {
                    match doc_so(&raw) {
                        Some(n) if n.is_finite() && n >= 0.0 => {
                            obj.insert(d.ten.to_string(), json!(n));
                        }
                        _ => {
                            let msg =
                                format!("\"{}\" phải là số lớn hơn hoặc bằng 0.", d.nhan);
                            return match sua_id {
                                Some(id) => {
                                    ve_danh_muc_sua(bang, id, hien_ngung, (msg.as_str(), "loi"))
                                }
                                None => ve_danh_muc_them(bang, hien_ngung, (msg.as_str(), "loi")),
                            };
                        }
                    }
                }
            }
        }
    }
    if bang == "mac_be_tong" {
        let trong = obj
            .get("don_vi")
            .and_then(|v| v.as_str())
            .map(|s| s.is_empty())
            .unwrap_or(true);
        if trong {
            obj.insert("don_vi".to_string(), json!("m3"));
        }
    }

    let du_lieu = Value::Object(obj);
    let ket_qua: Result<bool, ApiError> = match sua_id {
        Some(id) => {
            repo::sua_bang(&st.sb, token, bang, id, &du_lieu)
                .await
        }
        None => repo::them_bang(&st.sb, token, bang, &du_lieu)
            .await
            .map(|_| true),
    };

    match ket_qua {
        Ok(true) => {
            let tb = if sua_id.is_some() {
                "Đã lưu thay đổi."
            } else {
                "Đã thêm mới."
            };
            ve_danh_muc(bang, hien_ngung, (tb, "thanh-cong"))
        }
        Ok(false) => {
            let msg = "Không lưu được mục này (có thể bạn không có quyền).";
            match sua_id {
                Some(id) => ve_danh_muc_sua(bang, id, hien_ngung, (msg, "loi")),
                None => ve_danh_muc_them(bang, hien_ngung, (msg, "loi")),
            }
        }
        Err(e) => {
            let msg = format!("Không lưu được: {}", e.hien_thi());
            match sua_id {
                Some(id) => ve_danh_muc_sua(bang, id, hien_ngung, (msg.as_str(), "loi")),
                None => ve_danh_muc_them(bang, hien_ngung, (msg.as_str(), "loi")),
            }
        }
    }
}

pub async fn xu_ly_tao_danh_muc(
    State(st): State<St>,
    headers: HeaderMap,
    Path(bang): Path<String>,
    Form(f): Form<FormDanhMuc>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !bang_hop_le(&bang) {
        return chuyen_huong(&duong_dan(
            "danh-muc",
            "",
            false,
            None,
            None,
            false,
            Some(("Danh mục không tồn tại.", "loi")),
        ));
    }
    let hien_ngung = f.hien_ngung.trim() == "1";
    if !quyen.quan_ly_danh_muc {
        return ve_danh_muc(
            &bang,
            hien_ngung,
            ("Bạn không có quyền thêm mục trong danh mục.", "loi"),
        );
    }
    xu_ly_luu_danh_muc(&st, &phien.access_token, &bang, None, &f, hien_ngung).await
}

pub async fn xu_ly_sua_danh_muc(
    State(st): State<St>,
    headers: HeaderMap,
    Path((bang, id)): Path<(String, String)>,
    Form(f): Form<FormDanhMuc>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !bang_hop_le(&bang) {
        return chuyen_huong(&duong_dan(
            "danh-muc",
            "",
            false,
            None,
            None,
            false,
            Some(("Danh mục không tồn tại.", "loi")),
        ));
    }
    let hien_ngung = f.hien_ngung.trim() == "1";
    if !quyen.quan_ly_danh_muc {
        return ve_danh_muc_sua(
            &bang,
            &id,
            hien_ngung,
            ("Bạn không có quyền sửa mục trong danh mục.", "loi"),
        );
    }
    xu_ly_luu_danh_muc(
        &st,
        &phien.access_token,
        &bang,
        Some(id.as_str()),
        &f,
        hien_ngung,
    )
    .await
}

pub async fn xu_ly_trang_thai_danh_muc(
    State(st): State<St>,
    headers: HeaderMap,
    Path((bang, id)): Path<(String, String)>,
    Form(f): Form<FormActive>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !bang_hop_le(&bang) {
        return chuyen_huong(&duong_dan(
            "danh-muc",
            "",
            false,
            None,
            None,
            false,
            Some(("Danh mục không tồn tại.", "loi")),
        ));
    }
    let hien_ngung = f.hien_ngung.trim() == "1";
    if !quyen.quan_ly_danh_muc {
        return ve_danh_muc(
            &bang,
            hien_ngung,
            ("Bạn không có quyền đổi trạng thái mục trong danh mục.", "loi"),
        );
    }
    let active = f.active.trim() == "1";
    match repo::sua_bang(
        &st.sb,
        &phien.access_token,
        &bang,
        &id,
        &json!({ "active": active }),
    )
    .await
    {
        Ok(true) => {
            if active {
                ve_danh_muc(&bang, hien_ngung, ("Đã dùng lại.", "thanh-cong"))
            } else {
                ve_danh_muc(&bang, hien_ngung, ("Đã ngừng dùng.", "thanh-cong"))
            }
        }
        Ok(false) => ve_danh_muc(
            &bang,
            hien_ngung,
            ("Không đổi được trạng thái (có thể bạn không có quyền).", "loi"),
        ),
        Err(e) => {
            let tb = format!("Không đổi được trạng thái: {}", e.hien_thi());
            ve_danh_muc(&bang, hien_ngung, (tb.as_str(), "loi"))
        }
    }
}

async fn ten_muc_danh_muc(st: &St, token: &str, bang: &str, id: &str) -> String {
    match bang {
        "mac_be_tong" => repo::ds_mac_be_tong(&st.sb, token)
            .await
            .ok()
            .and_then(|ds| ds.into_iter().find(|x| x.id == id).map(|x| x.ten_mac))
            .unwrap_or_default(),
        "tai_di_xe" => repo::ds_tai_di_xe(&st.sb, token)
            .await
            .ok()
            .and_then(|ds| ds.into_iter().find(|x| x.id == id).map(|x| x.ho_ten))
            .unwrap_or_default(),
        "xe" => repo::ds_xe(&st.sb, token)
            .await
            .ok()
            .and_then(|ds| ds.into_iter().find(|x| x.id == id).map(|x| x.bien_so))
            .unwrap_or_default(),
        _ => String::new(),
    }
}

pub async fn xu_ly_xoa_danh_muc(
    State(st): State<St>,
    headers: HeaderMap,
    Path((bang, id)): Path<(String, String)>,
    Form(f): Form<FormHienNgung>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !bang_hop_le(&bang) {
        return chuyen_huong(&duong_dan(
            "danh-muc",
            "",
            false,
            None,
            None,
            false,
            Some(("Danh mục không tồn tại.", "loi")),
        ));
    }
    let hien_ngung = f.hien_ngung.trim() == "1";
    if !quyen.xoa_tat_ca {
        return ve_danh_muc(
            &bang,
            hien_ngung,
            ("Chỉ quản trị viên được xóa mục trong danh mục.", "loi"),
        );
    }
    let ten = ten_muc_danh_muc(&st, &phien.access_token, &bang, &id).await;
    match repo::xoa_bang(&st.sb, &phien.access_token, &bang, &id).await {
        Ok(true) => {
            let tb = if ten.trim().is_empty() {
                "Đã xóa.".to_string()
            } else {
                format!("Đã xóa \"{ten}\".")
            };
            ve_danh_muc(&bang, hien_ngung, (tb.as_str(), "thanh-cong"))
        }
        Ok(false) => ve_danh_muc(
            &bang,
            hien_ngung,
            ("Không xóa được mục này. Có thể bạn không có quyền.", "loi"),
        ),
        Err(e) => {
            let tb = format!("Không xóa được: {}", e.hien_thi());
            ve_danh_muc(&bang, hien_ngung, (tb.as_str(), "loi"))
        }
    }
}

// =====================================================================
// MÁY CẤP HÀNG
// =====================================================================

pub async fn xu_ly_luu_ma_may(
    State(st): State<St>,
    headers: HeaderMap,
    Form(f): Form<FormMaMay>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_tai_khoan {
        return ve_may(("Chỉ quản trị viên được đổi mã máy.", "loi"));
    }
    let ma = f.ma.trim().to_uppercase();
    let hop_le = ma.len() == 1 && ma.as_bytes()[0].is_ascii_uppercase();
    if !hop_le {
        return ve_may(("Mã máy phải là một chữ cái từ A đến Z.", "loi"));
    }
    let tb = format!("Đã lưu mã máy {ma} cho máy này.");
    let url = duong_dan(
        "may",
        "",
        false,
        None,
        None,
        false,
        Some((tb.as_str(), "thanh-cong")),
    );
    let mut resp = chuyen_huong(&url);
    if let Ok(v) = HeaderValue::from_str(&cookie_ma_may(&ma)) {
        resp.headers_mut().append(header::SET_COOKIE, v);
    }
    resp
}

// =====================================================================
// LỊCH SỬ THAO TÁC: KHÔI PHỤC ĐƠN / XÓA ĐƠN / XÓA DÒNG LOG
// =====================================================================

pub async fn xu_ly_khoi_phuc_don(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.xem_nhat_ky {
        return ve_nhat_ky(("Bạn không có quyền khôi phục đơn hàng.", "loi"));
    }
    match repo::khoi_phuc_don_hang(&st.sb, &phien.access_token, &id).await {
        Ok(Some(dh)) => {
            let tb = if dh.so_don.trim().is_empty() {
                "Đã khôi phục đơn.".to_string()
            } else {
                format!("Đã khôi phục đơn {}.", dh.so_don)
            };
            ve_nhat_ky((tb.as_str(), "thanh-cong"))
        }
        Ok(None) => ve_nhat_ky((
            "Không tìm thấy đơn cần khôi phục hoặc đơn không còn ở trạng thái hủy/đã xóa.",
            "loi",
        )),
        Err(e) => {
            let tb = format!("Không khôi phục được đơn: {}", e.hien_thi());
            ve_nhat_ky((tb.as_str(), "loi"))
        }
    }
}

pub async fn xu_ly_xoa_don_trong_lich_su(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.xoa_tat_ca {
        return ve_nhat_ky(("Chỉ quản trị viên được xóa đơn hàng.", "loi"));
    }
    let don = repo::doc_don_hang(&st.sb, &phien.access_token, &id)
        .await
        .ok()
        .flatten();
    let so_don = don.as_ref().map(|d| d.so_don.clone()).unwrap_or_default();

    let ds_chuyen = repo::ds_phieu_cua_don(&st.sb, &phien.access_token, &id)
        .await
        .unwrap_or_default();
    let tong = ds_chuyen.len();
    let mut da_xoa = 0usize;
    for p in &ds_chuyen {
        match repo::xoa_phieu(&st.sb, &phien.access_token, &p.id).await {
            Ok(true) => da_xoa += 1,
            _ => break,
        }
    }
    if tong > 0 && da_xoa < tong {
        let tb = format!(
            "Đã xóa {}/{} chuyến của đơn {}, nhưng phải dừng ở đây (có thể thiếu quyền xóa phiếu). Đơn chưa bị xóa.",
            da_xoa, tong, so_don
        );
        return ve_nhat_ky((tb.as_str(), "loi"));
    }

    match repo::xoa_mem_don_hang(&st.sb, &phien.access_token, &id).await {
        Ok(Some(_)) => {
            let tb = if da_xoa > 0 {
                format!("Đã xóa đơn {} và {} chuyến.", so_don, da_xoa)
            } else {
                format!(
                    "Đã xóa đơn {}. Khôi phục được trong Lịch sử thao tác.",
                    so_don
                )
            };
            ve_nhat_ky((tb.as_str(), "thanh-cong"))
        }
        Ok(None) => ve_nhat_ky((
            "Không xóa được đơn hàng. Có thể bạn không có quyền, hoặc database chưa chạy sql/21-khoi-phuc-don.sql.",
            "loi",
        )),
        Err(e) => {
            let tb = if da_xoa > 0 {
                format!(
                    "Đã xóa {} chuyến nhưng không đánh dấu được đơn đã xóa: {}",
                    da_xoa,
                    e.hien_thi()
                )
            } else {
                format!("Không xóa được đơn: {}", e.hien_thi())
            };
            ve_nhat_ky((tb.as_str(), "loi"))
        }
    }
}

pub async fn xu_ly_xoa_dong_nhat_ky(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.xoa_tat_ca {
        return ve_nhat_ky(("Chỉ quản trị viên được xóa lịch sử thao tác.", "loi"));
    }
    match repo::xoa_dong_nhat_ky(&st.sb, &phien.access_token, id).await {
        Ok(()) => ve_nhat_ky(("Đã xóa dòng lịch sử.", "thanh-cong")),
        Err(e) => {
            let tb = format!("Không xóa được dòng lịch sử: {}", e.hien_thi());
            ve_nhat_ky((tb.as_str(), "loi"))
        }
    }
}



// =====================================================================
// CHẤM CÔNG: LƯU THÁNG (JSON) VÀ XUẤT EXCEL
// =====================================================================

pub async fn luu_cham_cong_api(
    State(st): State<St>,
    headers: HeaderMap,
    Json(yeu_cau): Json<YeuCauLuuChamCong>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_danh_muc {
        return Json(json!({ "ok": false, "loi": "Bạn không có quyền sửa chấm công." }))
            .into_response();
    }
    let thang = yeu_cau.thang.trim().to_string();
    if !cham_cong::thang_hop_le(&thang) {
        return Json(json!({ "ok": false, "loi": "Tháng không đúng định dạng YYYY-MM." }))
            .into_response();
    }
    let so_ngay = cham_cong::so_ngay_trong_thang(&thang);
    let sua_luc = chrono::Utc::now().to_rfc3339();

    let mut ds_viec: Vec<(String, Value)> = Vec::new();
    for d in &yeu_cau.dong {
        let tai_xe_id = d.tai_xe_id.trim().to_string();
        if tai_xe_id.is_empty() {
            return Json(json!({ "ok": false, "loi": "Thiếu tài xế." })).into_response();
        }
        if d.days.len() > so_ngay {
            let loi = format!(
                "Tháng {thang} chỉ có {so_ngay} ngày, không lưu được {} ngày.",
                d.days.len()
            );
            return Json(json!({ "ok": false, "loi": loi })).into_response();
        }
        let sach = match cham_cong::chuan_hoa_days_luu(&d.days) {
            Ok(v) => v,
            Err(loi) => return Json(json!({ "ok": false, "loi": loi })).into_response(),
        };
        let ghi_chu = d.ghi_chu.as_deref().unwrap_or("").trim().to_string();
        let ghi_chu_val = if ghi_chu.is_empty() {
            Value::Null
        } else {
            json!(ghi_chu)
        };
        let du_lieu = json!({
            "tai_xe_id": tai_xe_id.as_str(),
            "thang": thang.as_str(),
            "days": sach,
            "sua_boi": phien.user_id.as_str(),
            "sua_luc": sua_luc.as_str(),
            "ghi_chu": ghi_chu_val,
        });
        ds_viec.push((tai_xe_id, du_lieu));
    }

    let mut ds_id: Vec<String> = Vec::new();
    let mut handles = Vec::new();
    for (id, du_lieu) in ds_viec {
        ds_id.push(id);
        let sb = st.sb.clone();
        let token = phien.access_token.clone();
        handles.push(tokio::spawn(async move {
            repo::luu_cham_cong(&sb, &token, &du_lieu).await
        }));
    }
    let mut da_luu = 0usize;
    let mut ket_qua: Vec<Value> = Vec::new();
    for (i, h) in handles.into_iter().enumerate() {
        let id = ds_id[i].clone();
        match h.await {
            Ok(Ok(())) => {
                da_luu += 1;
                ket_qua.push(json!({ "tai_xe_id": id, "ok": true, "loi": "" }));
            }
            Ok(Err(e)) => {
                ket_qua.push(json!({ "tai_xe_id": id, "ok": false, "loi": e.hien_thi() }));
            }
            Err(_) => {
                ket_qua.push(json!({ "tai_xe_id": id, "ok": false, "loi": "Lỗi máy chủ khi lưu." }));
            }
        }
    }
    Json(json!({ "ok": true, "da_luu": da_luu, "ket_qua": ket_qua })).into_response()
}

pub async fn xuat_excel_cham_cong(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<QuanTriQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/quan-tri").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_danh_muc && !quyen.quan_ly_tai_khoan {
        let url = format!(
            "/don-hang?tb={}&kieu_tb=canh-bao",
            ma_hoa_url("Bạn không có quyền vào trang Quản trị.")
        );
        return chuyen_huong_tam(&url);
    }
    let thang = thang_chon(&q);
    let bang = match tai_bang_cham_cong(&st, &phien.access_token, &thang).await {
        Ok(b) => b,
        Err(loi) => {
            let tb = format!("Không xuất được bảng chấm công: {loi}");
            let mut url = duong_dan_cham_cong(&thang);
            url.push_str(&format!("&tb={}&kieu_tb=loi", ma_hoa_url(&tb)));
            return chuyen_huong(&url);
        }
    };
    let ds: Vec<cham_cong::DongExcel> = bang
        .dong
        .iter()
        .map(|d| cham_cong::DongExcel {
            ho_ten: d.ho_ten.clone(),
            days: d
                .o_ngay
                .iter()
                .map(|o| {
                    if o.trang_thai.is_empty() {
                        None
                    } else {
                        Some(o.trang_thai.clone())
                    }
                })
                .collect(),
            ghi_chu: d.ghi_chu.clone(),
        })
        .collect();
    let bytes = match cham_cong::tao_excel_cham_cong(&st.cfg.ten_cong_ty, &thang, &ds) {
        Ok(b) => b,
        Err(e) => {
            let tb = format!("Không xuất được file: {e}");
            let mut url = duong_dan_cham_cong(&thang);
            url.push_str(&format!("&tb={}&kieu_tb=loi", ma_hoa_url(&tb)));
            return chuyen_huong(&url);
        }
    };
    let ten_file = format!("bang-cham-cong-{thang}.xlsx");
    let mut resp = Response::new(Body::from(bytes));
    resp.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ),
    );
    if let Ok(v) = HeaderValue::from_str(&format!("attachment; filename=\"{ten_file}\"")) {
        resp.headers_mut().insert(header::CONTENT_DISPOSITION, v);
    }
    resp
}
