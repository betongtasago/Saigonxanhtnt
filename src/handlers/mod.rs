// =====================================================================
// src/handlers/mod.rs
// Dùng chung cho các trang: trạng thái ứng dụng, cookie, phiên đăng nhập,
// quyền menu và các kiểu dữ liệu đưa ra template.
// =====================================================================

pub mod auth_pages;
pub mod bao_cao;
pub mod chuyen;
pub mod cong_trinh;
pub mod cong_ty;
pub mod in_can_xe;
pub mod orders;
pub mod print;
pub mod quan_tri;

use std::sync::Arc;

use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{Html, IntoResponse, Response};

use crate::auth::quyen_cua;
use crate::config::Config;
use crate::format::ma_hoa_url;
use crate::repo;
use crate::session::{bay_gio, KhoPhien, Phien, TEN_COOKIE, TEN_COOKIE_MA_MAY};
use crate::supabase::Supabase;

pub type St = Arc<AppState>;

pub struct AppState {
    pub cfg: Arc<Config>,
    pub sb: Arc<Supabase>,
    pub kho_phien: Arc<KhoPhien>,
}

pub const PHIEN_BAN: &str = "0.3.2 Pro";

#[derive(Clone, Debug)]
pub struct NguoiDungView {
    pub user_id: String,
    pub email: String,
    pub vai_tro: String,
    pub ho_ten: String,
    pub ten_vai_tro: String,
}

#[derive(Clone, Debug)]
pub struct MenuItem {
    pub nhan: String,
    pub href: String,
    pub dang_o: bool,
}

#[derive(Clone, Debug)]
pub struct ThongBaoView {
    pub noi_dung: String,
    pub loai: String,
}

#[derive(Clone, Debug)]
pub struct LuaChon {
    pub gia_tri: String,
    pub nhan: String,
    pub chon: bool,
}

/// Đọc một cookie từ header Cookie.
pub fn lay_cookie(headers: &HeaderMap, ten: &str) -> Option<String> {
    let header = headers.get(header::COOKIE)?.to_str().ok()?;
    for phan in header.split(';') {
        let phan = phan.trim();
        if let Some(gia_tri) = phan.strip_prefix(&format!("{ten}=")) {
            return Some(gia_tri.to_string());
        }
    }
    None
}

/// Mã máy cấp hàng của máy này: cookie riêng từng máy, chưa đặt thì
/// dùng mặc định trong cấu hình.
pub fn ma_may_cua(headers: &HeaderMap, cfg: &Config) -> String {
    if let Some(v) = lay_cookie(headers, TEN_COOKIE_MA_MAY) {
        let c = v.trim().to_uppercase();
        if c.len() == 1 && c.as_bytes()[0].is_ascii_uppercase() {
            return c;
        }
    }
    cfg.ma_may_mac_dinh.clone()
}

fn chuyen_huong_trang_thai(to: &str, status: StatusCode) -> Response {
    let mut resp = status.into_response();
    if let Ok(v) = HeaderValue::from_str(to) {
        resp.headers_mut().insert(header::LOCATION, v);
    }
    resp
}

/// Chuyển trang sau khi xử lý form (303).
pub fn chuyen_huong(to: &str) -> Response {
    chuyen_huong_trang_thai(to, StatusCode::SEE_OTHER)
}

/// Chuyển trang cho yêu cầu đọc (302).
pub fn chuyen_huong_tam(to: &str) -> Response {
    chuyen_huong_trang_thai(to, StatusCode::FOUND)
}

pub fn render<T: askama::Template>(tpl: T) -> Response {
    match tpl.render() {
        Ok(s) => Html(s).into_response(),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            format!("Lỗi hiển thị trang: {e}"),
        )
            .into_response(),
    }
}

fn chuyen_dang_nhap(quay_lai: &str, het_phien: bool) -> Response {
    let mut phan: Vec<String> = Vec::new();
    if het_phien {
        phan.push("loi=het-phien".to_string());
    }
    if !quay_lai.is_empty() && quay_lai != "/" {
        phan.push(format!("quay-lai={}", ma_hoa_url(quay_lai)));
    }
    let url = if phan.is_empty() {
        "/".to_string()
    } else {
        format!("/?{}", phan.join("&"))
    };
    chuyen_huong_tam(&url)
}

/// Bắt buộc đã đăng nhập. Lỗi trả về là response chuyển về trang đăng nhập.
pub async fn xac_thuc(st: &St, headers: &HeaderMap, quay_lai: &str) -> Result<Phien, Response> {
    let ma = match lay_cookie(headers, TEN_COOKIE) {
        Some(m) if !m.is_empty() => m,
        _ => return Err(chuyen_dang_nhap(quay_lai, false)),
    };
    let mut phien = match st.kho_phien.lay(&ma) {
        Some(p) => p,
        None => return Err(chuyen_dang_nhap(quay_lai, true)),
    };

    // Token sắp/đã hết hạn: làm mới rồi đọc lại hồ sơ (vai trò, khóa tài khoản).
    if phien.het_han - 60 <= bay_gio() {
        match st.sb.lam_moi(&phien.refresh_token).await {
            Ok(kq) => {
                phien.access_token = kq.access_token;
                phien.refresh_token = kq.refresh_token;
                phien.het_han = kq.expires_at;
                match repo::doc_ho_so(&st.sb, &phien.access_token, &phien.user_id).await {
                    Ok(Some(hs)) => {
                        if !hs.active {
                            st.kho_phien.xoa(&ma);
                            return Err(chuyen_huong_tam("/?loi=bi-khoa"));
                        }
                        phien.ho_ten = hs.ho_ten;
                        phien.vai_tro = hs.vai_tro;
                    }
                    Ok(None) => {
                        st.kho_phien.xoa(&ma);
                        return Err(chuyen_dang_nhap(quay_lai, true));
                    }
                    Err(_) => {}
                }
                st.kho_phien.luu(phien.clone());
            }
            Err(_) => {
                st.kho_phien.xoa(&ma);
                return Err(chuyen_dang_nhap(quay_lai, true));
            }
        }
    }
    Ok(phien)
}

pub fn nguoi_dung_view(phien: &Phien) -> NguoiDungView {
    NguoiDungView {
        user_id: phien.user_id.clone(),
        email: phien.email.clone(),
        vai_tro: phien.vai_tro.clone(),
        ho_ten: phien.ho_ten.clone(),
        ten_vai_tro: crate::auth::ten_vai_tro(&phien.vai_tro).to_string(),
    }
}

/// Thăm dò máy chủ rất nhẹ cho thanh báo mạng (không cần đăng nhập).
pub async fn api_mang() -> Response {
    let mut resp = axum::Json(serde_json::json!({ "ok": true })).into_response();
    resp.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    resp
}

/// Menu lọc theo quyền — giống js/thanh-tren.js (MENU + quyenCanCo).
/// Các mục chưa chuyển sang Rust chưa nối vào, sẽ bật khi có trang tương ứng.
pub fn menu_theo_quyen(phien: &Phien, dang_o: &str) -> Vec<MenuItem> {
    let q = quyen_cua(&phien.vai_tro);
    let mut ds: Vec<MenuItem> = Vec::new();
    if q.xem_don_hang {
        ds.push(MenuItem {
            nhan: "Đơn hàng".to_string(),
            href: "/don-hang".to_string(),
            dang_o: dang_o == "/don-hang",
        });
    }
    if q.xem_tat_ca_phieu {
        ds.push(MenuItem {
            nhan: "Dữ liệu chuyến".to_string(),
            href: "/du-lieu-chuyen".to_string(),
            dang_o: dang_o == "/du-lieu-chuyen",
        });
    }
    // Công trình: mọi vai trò đăng nhập đều xem được (chỉ người quản lý
    // danh mục mới thêm / sửa).
    ds.push(MenuItem {
        nhan: "Công trình".to_string(),
        href: "/cong-trinh".to_string(),
        dang_o: dang_o == "/cong-trinh",
    });
    if q.quan_ly_danh_muc {
        ds.push(MenuItem {
            nhan: "Công ty".to_string(),
            href: "/cong-ty".to_string(),
            dang_o: dang_o == "/cong-ty",
        });
    }
    // Báo cáo: mọi vai trò đăng nhập đều thấy trên menu (vai trò không
    // được xem báo cáo sẽ thấy lời nhắc ngay trong trang, như bản JS).
    ds.push(MenuItem {
        nhan: "Báo cáo".to_string(),
        href: "/bao-cao".to_string(),
        dang_o: dang_o == "/bao-cao",
    });
    if q.quan_ly_danh_muc {
        ds.push(MenuItem {
            nhan: "Quản trị".to_string(),
            href: "/quan-tri".to_string(),
            dang_o: dang_o == "/quan-tri",
        });
    }
    ds
}

pub fn thong_bao_tu_query(tb: Option<&str>, kieu: Option<&str>) -> Option<ThongBaoView> {
    let noi_dung = tb?.trim();
    if noi_dung.is_empty() {
        return None;
    }
    let loai = match kieu {
        Some("loi") => "loi",
        Some("canh-bao") => "canh-bao",
        _ => "thanh-cong",
    };
    Some(ThongBaoView {
        noi_dung: noi_dung.chars().take(500).collect(),
        loai: loai.to_string(),
    })
}
