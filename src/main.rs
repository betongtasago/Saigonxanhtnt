// =====================================================================
// src/main.rs
// TSGTNT — bản Rust (Axum + Askama) của webapp cấp hàng bê tông.
//
// Chạy:  cargo run          (hoặc chạy bản đã biên dịch / trong Docker)
// Mở:    http://localhost:8080
//
// Biến môi trường (đều có mặc định giống js/config.js):
//   SUPABASE_URL, SUPABASE_ANON_KEY, TEN_CONG_TY, KY_HIEU_PHIEU,
//   LOGO_PHIEU, MA_MAY_MAC_DINH, PORT
// =====================================================================

mod auth;
mod bao_cao;
mod cham_cong;
mod chuyen;
mod config;
mod format;
mod handlers;
mod in_can_xe;
mod ma_mac;
mod quan_tri;
mod repo;
mod session;
mod supabase;

use std::sync::Arc;

use axum::body::Body;
use axum::http::{header, HeaderValue, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::Router;

use crate::config::Config;
use crate::handlers::AppState;
use crate::session::KhoPhien;
use crate::supabase::Supabase;

fn loai_noi_dung(duong_dan: &str) -> &'static str {
    let duoi = duong_dan
        .rsplit('.')
        .next()
        .unwrap_or("")
        .to_lowercase();
    match duoi.as_str() {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "webmanifest" => "application/manifest+json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "sql" | "md" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn phan_hoi_tinh(du_lieu: Vec<u8>, loai: &'static str) -> Response {
    let mut resp = Response::new(Body::from(du_lieu));
    resp.headers_mut()
        .insert(header::CONTENT_TYPE, HeaderValue::from_static(loai));
    resp.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    resp
}

/// Phục vụ tệp tĩnh dùng lại của bản JS: /css/*, /assets/*, /app/* (JS mới),
/// /vendor/* (thư viện nội bộ như html2canvas-pro) và hai tệp PWA ở gốc.
async fn phuc_vu_tinh(uri: Uri) -> Response {
    let duong = uri.path();
    if duong == "/manifest.webmanifest" || duong == "/sw.js" {
        let ten_file = if duong == "/sw.js" {
            "web/sw.js"
        } else {
            "web/manifest.webmanifest"
        };
        return match tokio::fs::read(ten_file).await {
            Ok(du_lieu) => phan_hoi_tinh(du_lieu, loai_noi_dung(duong)),
            Err(_) => (StatusCode::NOT_FOUND, "Không tìm thấy trang").into_response(),
        };
    }
    let (tien_to, thu_muc) = if duong.starts_with("/css/") {
        ("/css/", "css")
    } else if duong.starts_with("/assets/") {
        ("/assets/", "assets")
    } else if duong.starts_with("/app/") {
        ("/app/", "web")
    } else if duong.starts_with("/vendor/") {
        ("/vendor/", "vendor")
    } else {
        return (
            StatusCode::NOT_FOUND,
            [(header::CONTENT_TYPE, "text/html; charset=utf-8")],
            "<!DOCTYPE html><html lang=\"vi\"><meta charset=\"utf-8\"><body style=\"font-family:sans-serif;padding:40px;max-width:600px;margin:auto\"><h1>Không tìm thấy trang</h1><p><a href=\"/\">Về trang đăng nhập</a></p></body></html>",
        )
            .into_response();
    };

    let tuong_doi = &duong[tien_to.len()..];
    if tuong_doi.is_empty()
        || tuong_doi.contains("..")
        || tuong_doi.contains('\\')
        || tuong_doi.starts_with('/')
    {
        return (StatusCode::NOT_FOUND, "Không tìm thấy trang").into_response();
    }
    let ten_file = match format::giai_ma_url(tuong_doi) {
        Some(s) => s,
        None => return (StatusCode::BAD_REQUEST, "Đường dẫn không hợp lệ").into_response(),
    };
    let day_du = std::path::Path::new(thu_muc).join(&ten_file);
    match tokio::fs::read(&day_du).await {
        Ok(du_lieu) => phan_hoi_tinh(du_lieu, loai_noi_dung(&ten_file)),
        Err(_) => (StatusCode::NOT_FOUND, "Không tìm thấy trang").into_response(),
    }
}

#[tokio::main]
async fn main() {
    let cfg = Arc::new(Config::tu_moi_truong());
    let sb = Arc::new(Supabase::new(cfg.clone()));
    let state: handlers::St = Arc::new(AppState {
        cfg: cfg.clone(),
        sb,
        kho_phien: Arc::new(KhoPhien::new()),
    });

    let app = Router::new()
        .route("/", get(handlers::auth_pages::trang_dang_nhap))
        .route("/dang-nhap", post(handlers::auth_pages::xu_ly_dang_nhap))
        .route("/dang-xuat", post(handlers::auth_pages::dang_xuat))
        .route("/api/mang", get(handlers::api_mang))
        .route("/don-hang", get(handlers::orders::trang_don_hang))
        .route("/don-hang/tao", post(handlers::orders::xu_ly_tao_don))
        .route("/don-hang/:id/sua", post(handlers::orders::xu_ly_sua_don))
        .route("/don-hang/:id/huy", post(handlers::orders::xu_ly_huy_don))
        .route(
            "/don-hang/:id/sao-chep",
            post(handlers::orders::xu_ly_sao_chep),
        )
        .route(
            "/don-hang/:id/phieu",
            post(handlers::orders::xu_ly_tao_phieu),
        )
        .route(
            "/don-hang/:id/phieu-ngoai-tuyen",
            post(handlers::orders::xu_ly_tao_phieu_ngoai_tuyen),
        )
        .route("/phieu/:id/sua", post(handlers::orders::xu_ly_sua_phieu))
        .route("/phieu/:id/xoa", post(handlers::orders::xu_ly_xoa_phieu))
        .route("/in-phieu", get(handlers::print::trang_in_phieu))
        .route("/in-can-xe", get(handlers::in_can_xe::trang_in_can_xe))
        .route("/bao-cao", get(handlers::bao_cao::trang_bao_cao))
        .route(
            "/bao-cao/noi-dung",
            get(handlers::bao_cao::noi_dung_bao_cao),
        )
        .route(
            "/bao-cao/phien-ban",
            get(handlers::bao_cao::phien_ban_bao_cao),
        )
        .route(
            "/bao-cao/xuat-excel",
            get(handlers::bao_cao::xuat_excel_bao_cao),
        )
        .route(
            "/du-lieu-chuyen",
            get(handlers::chuyen::trang_du_lieu_chuyen),
        )
        .route(
            "/du-lieu-chuyen/xuat-excel",
            get(handlers::chuyen::xuat_excel_chuyen),
        )
        .route(
            "/du-lieu-chuyen/xoa",
            post(handlers::chuyen::xu_ly_xoa_chuyen),
        )
        .route("/cong-ty", get(handlers::cong_ty::trang_cong_ty))
        .route("/cong-ty/tao", post(handlers::cong_ty::xu_ly_tao_cong_ty))
        .route(
            "/cong-ty/:id/sua",
            post(handlers::cong_ty::xu_ly_sua_cong_ty),
        )
        .route(
            "/cong-ty/:id/trang-thai",
            post(handlers::cong_ty::xu_ly_trang_thai_cong_ty),
        )
        .route(
            "/cong-ty/:id/xoa",
            post(handlers::cong_ty::xu_ly_xoa_cong_ty),
        )
        .route("/cong-trinh", get(handlers::cong_trinh::trang_cong_trinh))
        .route(
            "/cong-trinh/tao",
            post(handlers::cong_trinh::xu_ly_tao_cong_trinh),
        )
        .route(
            "/cong-trinh/:id/sua",
            post(handlers::cong_trinh::xu_ly_sua_cong_trinh),
        )
        .route(
            "/cong-trinh/:id/trang-thai",
            post(handlers::cong_trinh::xu_ly_trang_thai_cong_trinh),
        )
        .route(
            "/cong-trinh/:id/xoa",
            post(handlers::cong_trinh::xu_ly_xoa_cong_trinh),
        )
        .route("/quan-tri", get(handlers::quan_tri::trang_quan_tri))
        .route(
            "/quan-tri/tai-khoan/tao",
            post(handlers::quan_tri::xu_ly_tao_tai_khoan),
        )
        .route(
            "/quan-tri/tai-khoan/:id/ho-ten",
            post(handlers::quan_tri::xu_ly_sua_ho_ten),
        )
        .route(
            "/quan-tri/tai-khoan/:id/mat-khau",
            post(handlers::quan_tri::xu_ly_dat_lai_mat_khau),
        )
        .route(
            "/quan-tri/tai-khoan/:id/vai-tro",
            post(handlers::quan_tri::xu_ly_doi_vai_tro),
        )
        .route(
            "/quan-tri/tai-khoan/:id/trang-thai",
            post(handlers::quan_tri::xu_ly_khoa_tai_khoan),
        )
        .route(
            "/quan-tri/tai-khoan/:id/xoa",
            post(handlers::quan_tri::xu_ly_xoa_tai_khoan),
        )
        .route(
            "/quan-tri/danh-muc/:bang/tao",
            post(handlers::quan_tri::xu_ly_tao_danh_muc),
        )
        .route(
            "/quan-tri/danh-muc/:bang/:id/sua",
            post(handlers::quan_tri::xu_ly_sua_danh_muc),
        )
        .route(
            "/quan-tri/danh-muc/:bang/:id/trang-thai",
            post(handlers::quan_tri::xu_ly_trang_thai_danh_muc),
        )
        .route(
            "/quan-tri/danh-muc/:bang/:id/xoa",
            post(handlers::quan_tri::xu_ly_xoa_danh_muc),
        )
        .route(
            "/quan-tri/ma-may",
            post(handlers::quan_tri::xu_ly_luu_ma_may),
        )
        .route(
            "/quan-tri/cham-cong/luu",
            post(handlers::quan_tri::luu_cham_cong_api),
        )
        .route(
            "/quan-tri/cham-cong/xuat-excel",
            get(handlers::quan_tri::xuat_excel_cham_cong),
        )
        .route(
            "/quan-tri/nhat-ky/:id/xoa",
            post(handlers::quan_tri::xu_ly_xoa_dong_nhat_ky),
        )
        .route(
            "/quan-tri/nhat-ky/khoi-phuc/:id",
            post(handlers::quan_tri::xu_ly_khoi_phuc_don),
        )
        .route(
            "/quan-tri/nhat-ky/xoa-don/:id",
            post(handlers::quan_tri::xu_ly_xoa_don_trong_lich_su),
        )
        .fallback(phuc_vu_tinh)
        .with_state(state);

    let dia_chi = format!("0.0.0.0:{}", cfg.port);
    let listener = match tokio::net::TcpListener::bind(&dia_chi).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("Không mở được cổng {dia_chi}: {e}");
            std::process::exit(1);
        }
    };
    println!();
    println!("  Webapp cấp hàng bê tông TSGTNT (bản Rust) đang chạy");
    println!();
    println!("  Mở trình duyệt và vào:  http://localhost:{}", cfg.port);
    println!();

    if let Err(e) = axum::serve(listener, app).await {
        eprintln!("Máy chủ dừng bất thường: {e}");
        std::process::exit(1);
    }
}
