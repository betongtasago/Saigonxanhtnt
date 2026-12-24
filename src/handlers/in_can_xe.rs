// =====================================================================
// src/handlers/in_can_xe.rs
// TRANG IN PHIẾU CÂN XE — /in-can-xe?phieu=<uuid>.
// Bản in theo mẫu giấy của công ty; số liệu ưu tiên phiếu cân đã lưu
// trong database, chưa có thì tính theo quy ước (lượng xuất × mật độ
// mác, bì xe, giờ cân cố định theo phiếu).
// =====================================================================

use askama::Template;
use axum::extract::{Query, State};
use axum::http::HeaderMap;
use axum::response::Response;
use serde::Deserialize;

use crate::handlers::*;
use crate::in_can_xe as logic;
use crate::repo;

#[derive(Template)]
#[template(path = "in_can_xe.html")]
pub struct InCanXeTemplate {
    pub tieu_de: String,
    pub ten_cong_ty: String,
    pub co_phieu: bool,
    pub loi: Option<String>,
    pub so_phieu: String,
    pub khach_hang: String,
    pub ten_hang: String,
    pub so_xe: String,
    pub khoi_luong_tong: String,
    pub ngay_can_vao: String,
    pub khoi_luong_xe: String,
    pub ngay_can_ra: String,
    pub khoi_luong_hang: String,
    pub loai_can: String,
}

#[derive(Deserialize, Default)]
pub struct InCanXeQuery {
    pub phieu: Option<String>,
}

fn trang_trong(st: &St) -> InCanXeTemplate {
    InCanXeTemplate {
        tieu_de: "In phiếu cân · Cấp hàng bê tông TSG TNT".to_string(),
        ten_cong_ty: st.cfg.ten_cong_ty.clone(),
        co_phieu: false,
        loi: None,
        so_phieu: String::new(),
        khach_hang: String::new(),
        ten_hang: String::new(),
        so_xe: String::new(),
        khoi_luong_tong: String::new(),
        ngay_can_vao: String::new(),
        khoi_luong_xe: String::new(),
        ngay_can_ra: String::new(),
        khoi_luong_hang: String::new(),
        loai_can: "Xuất".to_string(),
    }
}

fn tim_xe<'a>(p: &repo::Phieu, ds_xe: &'a [repo::Xe]) -> Option<&'a repo::Xe> {
    if let Some(id) = p.xe_id.as_deref().filter(|s| !s.is_empty()) {
        if let Some(x) = ds_xe.iter().find(|x| x.id == id) {
            return Some(x);
        }
    }
    let tim = p.so_xe.trim().to_lowercase();
    if !tim.is_empty() {
        if let Some(x) = ds_xe.iter().find(|x| {
            x.bien_so.trim().to_lowercase() == tim
                || (!x.ma.trim().is_empty() && x.ma.trim().to_lowercase() == tim)
        }) {
            return Some(x);
        }
    }
    None
}

pub async fn trang_in_can_xe(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<InCanXeQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/don-hang").await {
        Ok(p) => p,
        Err(r) => return r,
    };

    let mut t = trang_trong(&st);
    let id = q.phieu.as_deref().unwrap_or("").trim().to_string();
    if id.is_empty() {
        t.loi = Some(
            "Thiếu mã phiếu. Mở phiếu từ trang Đơn hàng, khu cấp hàng.".to_string(),
        );
        return render(t);
    }

    let p = match repo::doc_phieu(&st.sb, &phien.access_token, &id).await {
        Ok(Some(p)) => p,
        Ok(None) => {
            t.loi = Some(
                "Không tìm thấy phiếu này. Có thể phiếu đã bị xóa, hoặc bạn không có quyền xem phiếu của người khác."
                    .to_string(),
            );
            return render(t);
        }
        Err(e) => {
            t.loi = Some(format!("Không đọc được phiếu giao: {}", e.hien_thi()));
            return render(t);
        }
    };

    // Phiếu cân đã lưu (nếu có và người dùng có quyền đọc). Lỗi đọc
    // không chặn việc in: khi đó dùng quy ước tính.
    let can_xe = repo::doc_can_xe_cua_phieu(&st.sb, &phien.access_token, &p.id)
        .await
        .ok()
        .flatten();
    let ds_xe = repo::ds_xe(&st.sb, &phien.access_token)
        .await
        .unwrap_or_default();
    let xe = tim_xe(&p, &ds_xe);

    // ---------- Số phiếu cân ----------
    let so_phieu = can_xe
        .as_ref()
        .map(|c| c.so_can.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            let t = p.niem_chi.trim();
            if t.is_empty() {
                None
            } else {
                Some(t.to_string())
            }
        })
        .or_else(|| {
            let t = p.so_phieu.trim();
            if t.is_empty() {
                None
            } else {
                Some(t.to_string())
            }
        })
        .unwrap_or_else(|| "......".to_string());

    // ---------- Số xe là biển số ----------
    let so_xe = xe
        .map(|x| x.bien_so.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| p.so_xe.trim().to_string());

    // ---------- Khối lượng (kg) ----------
    let mat_do = logic::mat_do_tu_ma(&p.ma_mac, &p.mac_be_tong_ten);
    let hang_tinh = p
        .luong_xuat
        .map(|l| logic::tinh_khoi_luong_hang(l, mat_do));
    let xe_tinh = xe.and_then(|x| x.bi_xe_kg);
    let mut kg_hang = hang_tinh;
    let mut kg_xe = xe_tinh;
    let mut kg_tong = match (hang_tinh, xe_tinh) {
        (Some(h), Some(x)) => Some(logic::lam_tron3(h + x)),
        _ => None,
    };
    if let Some(cx) = &can_xe {
        if cx.khoi_luong_xe.is_some() {
            kg_xe = cx.khoi_luong_xe;
        }
        if let Some(tong_saved) = cx.khoi_luong_tong {
            kg_tong = Some(tong_saved);
            if let Some(x) = kg_xe {
                kg_hang = Some(logic::lam_tron3(tong_saved - x));
            }
        } else if let (Some(h), Some(x)) = (kg_hang, kg_xe) {
            kg_tong = Some(logic::lam_tron3(h + x));
        }
        if kg_tong.is_none() {
            if let (Some(h), Some(x)) = (kg_hang, kg_xe) {
                kg_tong = Some(logic::lam_tron3(h + x));
            }
        }
    }

    // ---------- Giờ cân: ưu tiên giờ đã lưu, không có thì theo quy ước ----------
    let neo = logic::neo_thoi_gian(
        p.gio_khoi_hanh.as_deref(),
        &p.ngay_giao,
        p.created_at.as_deref(),
    );
    let (vao_tinh, ra_tinh) = logic::moc_can(neo, &p.id, &p.so_phieu);
    let ngay_giao = logic::ngay_giao_vn(&p.ngay_giao);
    let mut ngay_can_vao = format!("{}  {}", ngay_giao, logic::gio_giay_vn(&vao_tinh));
    let mut ngay_can_ra = format!("{}  {}", ngay_giao, logic::gio_giay_vn(&ra_tinh));
    if let Some(cx) = &can_xe {
        if let Some(v) = cx.ngay_can_vao.as_deref().and_then(logic::ngay_gio_tu_iso) {
            ngay_can_vao = v;
        }
        if let Some(v) = cx.ngay_can_ra.as_deref().and_then(logic::ngay_gio_tu_iso) {
            ngay_can_ra = v;
        }
    }

    t.co_phieu = true;
    t.tieu_de = format!("Phiếu cân chuyến {} · TSGTNT", p.so_phieu);
    t.so_phieu = so_phieu;
    t.khach_hang = p.khach_hang_ten.clone();
    t.ten_hang = p.mac_be_tong_ten.clone();
    t.so_xe = so_xe;
    t.khoi_luong_tong = kg_tong.map(logic::dinh_dang_kg).unwrap_or_default();
    t.khoi_luong_xe = kg_xe.map(logic::dinh_dang_kg).unwrap_or_default();
    t.khoi_luong_hang = kg_hang.map(logic::dinh_dang_kg).unwrap_or_default();
    t.ngay_can_vao = ngay_can_vao;
    t.ngay_can_ra = ngay_can_ra;
    t.loai_can = "Xuất".to_string();
    render(t)
}
