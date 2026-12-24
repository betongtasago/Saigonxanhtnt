// =====================================================================
// src/handlers/cong_ty.rs
// TRANG CÔNG TY (/cong-ty) — bản Rust của cong-ty.html +
// js/trang-cong-ty.js.
//
// QUYỀN: chỉ quản trị viên và điều độ (quyền quanLyDanhMuc); RLS trong
// database (sql/05-rls.sql) là chốt chặn thật.
// =====================================================================

use askama::Template;
use axum::extract::{Form, Path, Query, State};
use axum::http::HeaderMap;
use axum::response::Response;
use serde::Deserialize;
use serde_json::json;

use crate::auth::quyen_cua;
use crate::format::*;
use crate::handlers::*;
use crate::repo;

// =====================================================================
// KIỂU DỮ LIỆU ĐƯA RA TEMPLATE
// =====================================================================

#[derive(Clone)]
pub struct CongTyRowView {
    pub id: String,
    pub ma: String,
    pub ten: String,
    pub dia_chi: String,
    pub dien_thoai: String,
    pub tim_khoa: String,
    pub ngung: bool,
    pub trang_thai_text: String,
    pub trang_thai_class: String,
    pub href_sua: String,
    pub action_trang_thai: String,
    pub nhan_trang_thai: String,
    pub active_moi: String,
    pub co_xac_nhan: bool,
    pub xac_nhan: String,
    pub action_xoa: String,
    pub xac_nhan_xoa: String,
}

#[derive(Clone)]
pub struct CongTyFormView {
    pub tieu_de: String,
    pub action: String,
    pub ma: String,
    pub ten: String,
    pub dia_chi: String,
    pub dien_thoai: String,
}

#[derive(Template)]
#[template(path = "cong_ty.html")]
pub struct CongTyTemplate {
    pub tieu_de: String,
    pub ten_cong_ty: String,
    pub phien_ban: String,
    pub logo: String,
    pub nguoi_dung: NguoiDungView,
    pub menu: Vec<MenuItem>,
    pub thong_bao: Option<ThongBaoView>,
    pub khong_du_quyen: bool,
    pub co_quyen: bool,
    pub la_quan_tri: bool,
    pub href_them: String,
    pub form_mo: bool,
    pub href_dong_form: String,
    pub form: Option<CongTyFormView>,
    pub ds: Vec<CongTyRowView>,
    pub co_dong: bool,
    pub dong_trong_text: String,
    pub dong_loc_text: String,
    pub q: String,
    pub hien_ngung: bool,
}

#[derive(Deserialize, Default, Debug)]
pub struct CongTyQuery {
    pub q: Option<String>,
    pub hien_ngung: Option<String>,
    pub them: Option<String>,
    pub sua: Option<String>,
    pub tb: Option<String>,
    pub kieu_tb: Option<String>,
}

fn url_cong_ty(tb: Option<(&str, &str)>, them: bool, sua: Option<&str>) -> String {
    let mut phan: Vec<String> = Vec::new();
    if them {
        phan.push("them=1".to_string());
    }
    if let Some(id) = sua {
        phan.push(format!("sua={}", ma_hoa_url(id)));
    }
    if let Some((noi_dung, kieu)) = tb {
        phan.push(format!("tb={}", ma_hoa_url(noi_dung)));
        phan.push(format!("kieu_tb={}", ma_hoa_url(kieu)));
    }
    if phan.is_empty() {
        "/cong-ty".to_string()
    } else {
        format!("/cong-ty?{}", phan.join("&"))
    }
}

fn quay_ve(tb: (&str, &str), them: bool, sua: Option<&str>) -> Response {
    chuyen_huong(&url_cong_ty(Some(tb), them, sua))
}

// =====================================================================
// GET /cong-ty
// =====================================================================

pub async fn trang_cong_ty(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<CongTyQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/cong-ty").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let co_quyen = quyen.quan_ly_danh_muc;
    let la_quan_tri = quyen.xoa_tat_ca;
    let tim: String = q.q.as_deref().unwrap_or("").trim().chars().take(100).collect();
    let hien_ngung = q.hien_ngung.as_deref() == Some("1");
    let form_mo = q.them.is_some() || q.sua.is_some();

    let mut tpl = CongTyTemplate {
        tieu_de: "Công ty".to_string(),
        ten_cong_ty: st.cfg.ten_cong_ty.clone(),
        phien_ban: PHIEN_BAN.to_string(),
        logo: format!("/{}", st.cfg.logo_phieu.trim_start_matches('/')),
        nguoi_dung: nguoi_dung_view(&phien),
        menu: menu_theo_quyen(&phien, "/cong-ty"),
        thong_bao: thong_bao_tu_query(q.tb.as_deref(), q.kieu_tb.as_deref()),
        khong_du_quyen: !co_quyen,
        co_quyen,
        la_quan_tri,
        href_them: if form_mo {
            "/cong-ty".to_string()
        } else {
            "/cong-ty?them=1".to_string()
        },
        form_mo,
        href_dong_form: "/cong-ty".to_string(),
        form: None,
        ds: Vec::new(),
        co_dong: false,
        dong_trong_text: "Chưa có công ty nào.".to_string(),
        dong_loc_text: "Không có công ty nào khớp ô tìm.".to_string(),
        q: tim.clone(),
        hien_ngung,
    };

    if !co_quyen {
        return render(tpl);
    }

    let ds_all = match repo::ds_khach_hang(&st.sb, &phien.access_token).await {
        Ok(d) => d,
        Err(e) => {
            let loi = e.hien_thi();
            tpl.thong_bao = Some(ThongBaoView {
                noi_dung: format!("Không tải được danh sách công ty: {loi}"),
                loai: "loi".to_string(),
            });
            tpl.dong_trong_text = "Không tải được danh sách công ty.".to_string();
            return render(tpl);
        }
    };

    tpl.co_dong = !ds_all.is_empty();
    if ds_all.is_empty() {
        tpl.dong_trong_text = "Chưa có công ty nào.".to_string();
    }

    tpl.ds = ds_all
        .iter()
        .map(|ct| {
            let ngung = ct.active == Some(false);
            CongTyRowView {
                id: ct.id.clone(),
                ma: ct.ma.clone(),
                ten: ct.ten.clone(),
                dia_chi: ct.dia_chi.clone(),
                dien_thoai: ct.dien_thoai.clone(),
                tim_khoa: format!("{} {} {} {}", ct.ten, ct.ma, ct.dien_thoai, ct.dia_chi)
                    .to_lowercase(),
                ngung,
                trang_thai_text: if ngung {
                    "Ngừng dùng".to_string()
                } else {
                    "Đang dùng".to_string()
                },
                trang_thai_class: if ngung {
                    "nhan-trang-thai--ngung".to_string()
                } else {
                    "nhan-trang-thai--chot".to_string()
                },
                href_sua: format!("/cong-ty?sua={}", ma_hoa_url(&ct.id)),
                action_trang_thai: format!("/cong-ty/{}/trang-thai", ct.id),
                nhan_trang_thai: if ngung {
                    "Dùng lại".to_string()
                } else {
                    "Ngừng dùng".to_string()
                },
                active_moi: if ngung { "1" } else { "0" }.to_string(),
                co_xac_nhan: !ngung,
                xac_nhan: if ngung {
                    String::new()
                } else {
                    format!(
                        "Ngừng dùng công ty này?\n\"{}\" sẽ không hiện khi tạo đơn mới. Đơn và phiếu cũ vẫn giữ nguyên tên đã dùng.",
                        ct.ten
                    )
                },
                action_xoa: format!("/cong-ty/{}/xoa", ct.id),
                xac_nhan_xoa: format!(
                    "Xóa công ty \"{}\"?\nCông ty sẽ bị xóa hẳn khỏi danh mục. Đơn và phiếu cũ vẫn giữ tên đã lưu. Không thể xóa lại được.",
                    ct.ten
                ),
            }
        })
        .collect();

    // ----- Form thêm / sửa -----
    if q.sua.is_some() {
        if let Some(id) = q.sua.as_deref().filter(|s| !s.is_empty()) {
            if let Some(ct) = ds_all.iter().find(|c| c.id == id) {
                tpl.form = Some(CongTyFormView {
                    tieu_de: format!("Sửa công ty: {}", ct.ten),
                    action: format!("/cong-ty/{}/sua", ct.id),
                    ma: ct.ma.clone(),
                    ten: ct.ten.clone(),
                    dia_chi: ct.dia_chi.clone(),
                    dien_thoai: ct.dien_thoai.clone(),
                });
            }
        }
    } else if q.them.is_some() {
        tpl.form = Some(CongTyFormView {
            tieu_de: "Thêm công ty mới".to_string(),
            action: "/cong-ty/tao".to_string(),
            ma: String::new(),
            ten: String::new(),
            dia_chi: String::new(),
            dien_thoai: String::new(),
        });
    }
    tpl.form_mo = tpl.form.is_some();
    if tpl.form_mo {
        tpl.href_them = "/cong-ty".to_string();
    } else {
        tpl.href_them = "/cong-ty?them=1".to_string();
    }

    render(tpl)
}

// =====================================================================
// THÊM / SỬA / NGỪNG DÙNG / XÓA
// =====================================================================

#[derive(Deserialize, Default, Debug)]
pub struct FormCongTy {
    #[serde(default)]
    pub ma: String,
    #[serde(default)]
    pub ten: String,
    #[serde(default)]
    pub dia_chi: String,
    #[serde(default)]
    pub dien_thoai: String,
}

fn loi_trung(loi: &crate::supabase::ApiError) -> String {
    if loi.code == "23505" {
        "Tên công ty này đã có trong danh sách.".to_string()
    } else {
        format!("Không lưu được công ty: {}", loi.hien_thi())
    }
}

// POST /cong-ty/tao
pub async fn xu_ly_tao_cong_ty(
    State(st): State<St>,
    headers: HeaderMap,
    Form(f): Form<FormCongTy>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/cong-ty").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_danh_muc {
        return quay_ve(("Bạn không có quyền thêm công ty.", "loi"), false, None);
    }
    let ten = f.ten.trim();
    if ten.is_empty() {
        return quay_ve(("Nhập tên công ty. Ô này bắt buộc.", "loi"), true, None);
    }
    let du_lieu = json!({
        "ma": f.ma.trim(),
        "ten": ten,
        "dia_chi": f.dia_chi.trim(),
        "dien_thoai": f.dien_thoai.trim(),
    });
    match repo::them_bang(&st.sb, &phien.access_token, "khach_hang", &du_lieu).await {
        Ok(()) => quay_ve(("Đã thêm công ty mới.", "thanh-cong"), false, None),
        Err(e) => {
            let loi = loi_trung(&e);
            quay_ve((loi.as_str(), "loi"), true, None)
        }
    }
}

// POST /cong-ty/:id/sua
pub async fn xu_ly_sua_cong_ty(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(f): Form<FormCongTy>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/cong-ty").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_danh_muc {
        return quay_ve(("Bạn không có quyền sửa công ty.", "loi"), false, None);
    }
    let ten = f.ten.trim();
    if ten.is_empty() {
        return quay_ve(
            ("Nhập tên công ty. Ô này bắt buộc.", "loi"),
            false,
            Some(id.as_str()),
        );
    }
    let du_lieu = json!({
        "ma": f.ma.trim(),
        "ten": ten,
        "dia_chi": f.dia_chi.trim(),
        "dien_thoai": f.dien_thoai.trim(),
    });
    match repo::sua_bang(&st.sb, &phien.access_token, "khach_hang", &id, &du_lieu).await {
        Ok(true) => quay_ve(("Đã lưu thay đổi.", "thanh-cong"), false, None),
        Ok(false) => quay_ve(
            (
                "Không lưu được công ty (có thể bạn không có quyền).",
                "loi",
            ),
            false,
            Some(id.as_str()),
        ),
        Err(e) => {
            let loi = loi_trung(&e);
            quay_ve((loi.as_str(), "loi"), false, Some(id.as_str()))
        }
    }
}

#[derive(Deserialize, Default, Debug)]
pub struct FormTrangThai {
    #[serde(default)]
    pub active: String,
}

// POST /cong-ty/:id/trang-thai
pub async fn xu_ly_trang_thai_cong_ty(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(f): Form<FormTrangThai>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/cong-ty").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_danh_muc {
        return quay_ve(("Bạn không có quyền đổi trạng thái công ty.", "loi"), false, None);
    }
    let active = f.active.trim() == "1";
    match repo::sua_bang(
        &st.sb,
        &phien.access_token,
        "khach_hang",
        &id,
        &json!({ "active": active }),
    )
    .await
    {
        Ok(true) => {
            if active {
                quay_ve(("Đã dùng lại công ty.", "thanh-cong"), false, None)
            } else {
                quay_ve(("Đã ngừng dùng công ty.", "thanh-cong"), false, None)
            }
        }
        Ok(false) => quay_ve(
            (
                "Không đổi được trạng thái công ty (có thể bạn không có quyền).",
                "loi",
            ),
            false,
            None,
        ),
        Err(e) => {
            let tb = format!("Không đổi được trạng thái công ty: {}", e.hien_thi());
            quay_ve((tb.as_str(), "loi"), false, None)
        }
    }
}

// POST /cong-ty/:id/xoa — chỉ quản trị viên
pub async fn xu_ly_xoa_cong_ty(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/cong-ty").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.xoa_tat_ca {
        return quay_ve(("Chỉ quản trị viên được xóa công ty.", "loi"), false, None);
    }
    let ten = repo::ds_khach_hang(&st.sb, &phien.access_token)
        .await
        .ok()
        .and_then(|ds| ds.into_iter().find(|c| c.id == id).map(|c| c.ten))
        .unwrap_or_default();

    match repo::xoa_bang(&st.sb, &phien.access_token, "khach_hang", &id).await {
        Ok(true) => {
            let tb = if ten.trim().is_empty() {
                "Đã xóa công ty.".to_string()
            } else {
                format!("Đã xóa công ty \"{ten}\".")
            };
            quay_ve((tb.as_str(), "thanh-cong"), false, None)
        }
        Ok(false) => quay_ve(
            (
                "Không xóa được công ty (có thể bạn không có quyền).",
                "loi",
            ),
            false,
            None,
        ),
        Err(e) => {
            let tb = format!("Không xóa được công ty: {}", e.hien_thi());
            quay_ve((tb.as_str(), "loi"), false, None)
        }
    }
}
