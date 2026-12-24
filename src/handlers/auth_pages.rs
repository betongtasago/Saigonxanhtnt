// =====================================================================
// src/handlers/auth_pages.rs
// Trang đăng nhập (GET /), xử lý đăng nhập (POST /dang-nhap) và đăng
// xuất (POST /dang-xuat) — bản Rust của index.html + js/trang-dang-nhap.js.
// =====================================================================

use askama::Template;
use axum::extract::{Form, Query, State};
use axum::http::{header, HeaderMap, HeaderValue};
use axum::response::Response;
use serde::Deserialize;

use crate::handlers::*;
use crate::repo;
use crate::session::{cookie_phien, cookie_xoa_phien, Phien, TEN_COOKIE};

#[derive(Template)]
#[template(path = "login.html")]
pub struct LoginTemplate {
    pub tieu_de: String,
    pub ten_cong_ty: String,
    pub phien_ban: String,
    pub logo: String,
    pub email: String,
    pub quay_lai: String,
    pub loi_dang_nhap: Option<String>,
    pub canh_bao_chung: Option<String>,
}

#[derive(Deserialize, Default)]
pub struct ThamSoDangNhap {
    pub loi: Option<String>,
    pub quay_lai: Option<String>,
}

fn quay_lai_hop_le(s: &str) -> String {
    let t = s.trim();
    if t.starts_with('/')
        && !t.starts_with("//")
        && !t.contains('\n')
        && !t.contains('\r')
        && t.len() <= 300
    {
        t.to_string()
    } else {
        String::new()
    }
}

fn dung_login(
    st: &AppState,
    email: String,
    quay_lai: String,
    loi: Option<String>,
    canh_bao: Option<String>,
) -> Response {
    let tpl = LoginTemplate {
        tieu_de: "Đăng nhập · Cấp hàng bê tông TSG TNT".to_string(),
        ten_cong_ty: st.cfg.ten_cong_ty.clone(),
        phien_ban: PHIEN_BAN.to_string(),
        logo: format!("/{}", st.cfg.logo_phieu.trim_start_matches('/')),
        email,
        quay_lai,
        loi_dang_nhap: loi,
        canh_bao_chung: canh_bao,
    };
    render(tpl)
}

// GET /
pub async fn trang_dang_nhap(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<ThamSoDangNhap>,
) -> Response {
    // Đã đăng nhập sẵn thì vào thẳng trang Đơn hàng.
    if let Some(ma) = lay_cookie(&headers, TEN_COOKIE) {
        if st.kho_phien.lay(&ma).is_some() {
            return chuyen_huong_tam("/don-hang");
        }
    }

    let canh_bao = match q.loi.as_deref() {
        Some("bi-khoa") => Some(
            "Tài khoản của bạn đã bị quản trị viên khóa. Liên hệ quản trị viên để mở lại."
                .to_string(),
        ),
        Some("het-phien") => {
            Some("Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục.".to_string())
        }
        _ => None,
    };
    let quay_lai = q
        .quay_lai
        .as_deref()
        .map(quay_lai_hop_le)
        .unwrap_or_default();
    dung_login(&st, String::new(), quay_lai, None, canh_bao)
}

#[derive(Deserialize, Default)]
pub struct FormDangNhap {
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub mat_khau: String,
    #[serde(default)]
    pub quay_lai: String,
}

// POST /dang-nhap
pub async fn xu_ly_dang_nhap(
    State(st): State<St>,
    Form(f): Form<FormDangNhap>,
) -> Response {
    let email = f.email.trim().to_string();
    let quay_lai = quay_lai_hop_le(&f.quay_lai);

    if email.is_empty() {
        return dung_login(
            &st,
            email,
            quay_lai,
            Some("Chưa nhập email.".to_string()),
            None,
        );
    }
    let hop_le_email = match email.split_once('@') {
        Some((truoc, sau)) => {
            !truoc.is_empty()
                && sau.contains('.')
                && !sau.starts_with('.')
                && !sau.ends_with('.')
                && !email.contains(' ')
        }
        None => false,
    };
    if !hop_le_email {
        return dung_login(
            &st,
            email,
            quay_lai,
            Some("Email không đúng định dạng. Ví dụ: ten@congty.vn".to_string()),
            None,
        );
    }
    if f.mat_khau.is_empty() {
        return dung_login(
            &st,
            email,
            quay_lai,
            Some("Chưa nhập mật khẩu.".to_string()),
            None,
        );
    }

    let kq = match st.sb.dang_nhap(&email, &f.mat_khau).await {
        Ok(k) => k,
        Err(e) => {
            return dung_login(&st, email, quay_lai, Some(e.hien_thi()), None);
        }
    };

    let ho_so = match repo::doc_ho_so(&st.sb, &kq.access_token, &kq.user_id).await {
        Ok(Some(hs)) => hs,
        Ok(None) => {
            return dung_login(
                &st,
                email,
                quay_lai,
                Some("Tài khoản chưa có hồ sơ người dùng. Liên hệ quản trị viên.".to_string()),
                None,
            );
        }
        Err(e) => {
            return dung_login(&st, email, quay_lai, Some(e.hien_thi()), None);
        }
    };

    if !ho_so.active {
        return chuyen_huong_tam("/?loi=bi-khoa");
    }

    let ma_phien = format!(
        "{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    );
    let phien = Phien {
        ma: ma_phien.clone(),
        user_id: kq.user_id.clone(),
        email: if kq.email.is_empty() {
            email.clone()
        } else {
            kq.email.clone()
        },
        ho_ten: ho_so.ho_ten.clone(),
        vai_tro: ho_so.vai_tro.clone(),
        access_token: kq.access_token.clone(),
        refresh_token: kq.refresh_token.clone(),
        het_han: kq.expires_at,
    };
    st.kho_phien.luu(phien);

    let dich = if quay_lai.is_empty() {
        "/don-hang".to_string()
    } else {
        quay_lai
    };
    let mut resp = chuyen_huong_tam(&dich);
    if let Ok(v) = HeaderValue::from_str(&cookie_phien(&ma_phien)) {
        resp.headers_mut().insert(header::SET_COOKIE, v);
    }
    resp
}

// POST /dang-xuat
pub async fn dang_xuat(State(st): State<St>, headers: HeaderMap) -> Response {
    if let Some(ma) = lay_cookie(&headers, TEN_COOKIE) {
        st.kho_phien.xoa(&ma);
    }
    let mut resp = chuyen_huong_tam("/");
    if let Ok(v) = HeaderValue::from_str(&cookie_xoa_phien()) {
        resp.headers_mut().insert(header::SET_COOKIE, v);
    }
    resp
}
