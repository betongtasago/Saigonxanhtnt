// =====================================================================
// src/handlers/print.rs
// TRANG IN PHIẾU — /in-phieu?id=<uuid> (hoặc ?so=<số phiếu>).
// Bản in chỉ đọc ĐÚNG những gì đã lưu trong phiếu (bản chụp lúc cấp),
// không tính lại, không ghép lại tên từ danh mục.
// =====================================================================

use askama::Template;
use axum::extract::{Query, State};
use axum::http::HeaderMap;
use axum::response::Response;
use serde::Deserialize;

use crate::format::*;
use crate::handlers::*;
use crate::ma_mac::ma_mac_hien_thi;
use crate::repo;
use crate::supabase::ApiError;

#[derive(Template)]
#[template(path = "in_phieu.html")]
pub struct InPhieuTemplate {
    pub tieu_de: String,
    pub ten_cong_ty: String,
    pub phien_ban: String,
    pub logo: String,
    pub co_phieu: bool,
    pub loi: Option<String>,
    pub so_phieu: String,
    pub ky_hieu: String,
    pub ngay_lap: String,
    pub so_trang: String,
    pub khach_hang: String,
    pub cong_trinh: String,
    pub dia_diem: String,
    pub hang_muc: String,
    pub ngay_giao: String,
    pub ma_mac: String,
    pub ten_mac: String,
    pub don_vi: String,
    pub do_sut: String,
    pub luong_xuat: String,
    pub cong_don: String,
    pub ghi_chu: String,
    pub tai_xe: String,
    pub so_xe: String,
    pub niem_chi: String,
    pub gio_khoi_hanh: String,
    pub gio_den: String,
    pub gio_xa_bom: String,
    pub gio_cham_dut: String,
    pub chu_ky: Option<String>,
    pub da_huy: bool,
    pub ly_do_huy: String,
}

#[derive(Deserialize, Default)]
pub struct InPhieuQuery {
    pub id: Option<String>,
    pub so: Option<String>,
}

fn trang_trong(st: &AppState) -> InPhieuTemplate {
    InPhieuTemplate {
        tieu_de: "In phiếu · Cấp hàng bê tông TSG TNT".to_string(),
        ten_cong_ty: st.cfg.ten_cong_ty.clone(),
        phien_ban: PHIEN_BAN.to_string(),
        logo: format!("/{}", st.cfg.logo_phieu.trim_start_matches('/')),
        co_phieu: false,
        loi: None,
        so_phieu: String::new(),
        ky_hieu: String::new(),
        ngay_lap: String::new(),
        so_trang: String::new(),
        khach_hang: String::new(),
        cong_trinh: String::new(),
        dia_diem: String::new(),
        hang_muc: String::new(),
        ngay_giao: String::new(),
        ma_mac: String::new(),
        ten_mac: String::new(),
        don_vi: String::new(),
        do_sut: String::new(),
        luong_xuat: String::new(),
        cong_don: String::new(),
        ghi_chu: String::new(),
        tai_xe: String::new(),
        so_xe: String::new(),
        niem_chi: String::new(),
        gio_khoi_hanh: String::new(),
        gio_den: String::new(),
        gio_xa_bom: String::new(),
        gio_cham_dut: String::new(),
        chu_ky: None,
        da_huy: false,
        ly_do_huy: String::new(),
    }
}

pub async fn trang_in_phieu(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<InPhieuQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/don-hang").await {
        Ok(p) => p,
        Err(r) => return r,
    };

    let mut t = trang_trong(&st);
    let id = q.id.as_deref().unwrap_or("").trim().to_string();
    let so = q.so.as_deref().unwrap_or("").trim().to_string();

    if id.is_empty() && so.is_empty() {
        t.loi = Some(
            "Thiếu số phiếu cần in. Mở phiếu từ trang Đơn hàng, Dữ liệu chuyến hoặc Báo cáo."
                .to_string(),
        );
        return render(t);
    }

    let ket_qua: Result<Option<repo::Phieu>, ApiError> = if !id.is_empty() {
        repo::doc_phieu(&st.sb, &phien.access_token, &id).await
    } else {
        repo::doc_phieu_theo_so(&st.sb, &phien.access_token, &so).await
    };

    let p = match ket_qua {
        Ok(Some(p)) => p,
        Ok(None) => {
            t.loi = Some(
                "Không tìm thấy phiếu này. Có thể phiếu đã bị xóa, hoặc bạn không có quyền xem phiếu của người khác."
                    .to_string(),
            );
            return render(t);
        }
        Err(e) => {
            t.loi = Some(format!("Không đọc được phiếu: {}", e.hien_thi()));
            return render(t);
        }
    };

    let cong_don = repo::cong_don_cua_phieu(&st.sb, &phien.access_token, &p.id)
        .await
        .ok()
        .flatten();
    let da_huy = p.trang_thai.as_deref() == Some("huy");

    t.co_phieu = true;
    t.tieu_de = format!("Phiếu {} · TSGTNT", p.so_phieu);
    t.so_phieu = if p.so_phieu.trim().is_empty() {
        "—".to_string()
    } else {
        p.so_phieu.clone()
    };
    t.ky_hieu = if p.ky_hieu.trim().is_empty() {
        st.cfg.ky_hieu_phieu.clone()
    } else {
        p.ky_hieu.clone()
    };
    let ngay_lap = p.ngay_lap.clone().unwrap_or_default();
    t.ngay_lap = if !ngay_lap.trim().is_empty() {
        ngay_vn(&ngay_lap)
    } else {
        ngay_vn(p.created_at.as_deref().unwrap_or(""))
    };
    t.so_trang = if p.so_trang.trim().is_empty() {
        "1".to_string()
    } else {
        p.so_trang.clone()
    };
    t.khach_hang = p.khach_hang_ten.clone();
    t.cong_trinh = p.cong_trinh_ten.clone();
    t.dia_diem = p.dia_diem.clone();
    t.hang_muc = p.hang_muc.clone();
    t.ngay_giao = ngay_vn(&p.ngay_giao);
    t.ma_mac = ma_mac_hien_thi(&p.ma_mac, &p.do_sut, &p.cap_ben, &p.phu_gia);
    t.ten_mac = p.mac_be_tong_ten.clone();
    t.don_vi = p.don_vi.clone();
    t.do_sut = p.do_sut.clone();
    t.luong_xuat = so_vn(p.luong_xuat.unwrap_or(0.0));
    t.cong_don = cong_don.map(so_vn).unwrap_or_else(|| "—".to_string());
    t.ghi_chu = p.ghi_chu.clone();
    t.tai_xe = p.tai_xe_ten.clone();
    t.so_xe = p.so_xe.clone();
    t.niem_chi = p.niem_chi.clone();
    t.gio_khoi_hanh = gio_vn_opt(p.gio_khoi_hanh.as_deref());
    t.gio_den = gio_vn_opt(p.gio_den.as_deref());
    t.gio_xa_bom = gio_vn_opt(p.gio_xa_bom.as_deref());
    t.gio_cham_dut = gio_vn_opt(p.gio_cham_dut.as_deref());
    t.chu_ky = p
        .chu_ky_nguoi_dieu_hanh
        .clone()
        .filter(|s| s.starts_with("data:image/"));
    t.da_huy = da_huy;
    t.ly_do_huy = p.ly_do_huy.clone().unwrap_or_default();
    if da_huy && t.ly_do_huy.trim().is_empty() {
        t.ly_do_huy = "(không ghi lý do)".to_string();
    }

    render(t)
}
