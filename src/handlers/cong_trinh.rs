// =====================================================================
// src/handlers/cong_trinh.rs
// TRANG CÔNG TRÌNH (/cong-trinh) — bản Rust của cong-trinh.html +
// js/trang-cong-trinh.js.
//
// QUYỀN: mọi người đã đăng nhập đều xem được danh sách và số km; chỉ
// người quản lý danh mục (quản trị viên, điều độ) mới thêm / sửa /
// ngừng dùng, quản trị viên mới xóa được. RLS trong database chốt lại.
// =====================================================================

use std::collections::HashMap;

use askama::Template;
use axum::extract::{Form, Path, Query, State};
use axum::http::HeaderMap;
use axum::response::Response;
use serde::Deserialize;
use serde_json::json;

use crate::auth::quyen_cua;
use crate::format::*;
use crate::handlers::cong_ty::FormTrangThai;
use crate::handlers::*;
use crate::repo;

// =====================================================================
// KIỂU DỮ LIỆU ĐƯA RA TEMPLATE
// =====================================================================

#[derive(Clone)]
pub struct CongTrinhRowView {
    pub id: String,
    pub ma: String,
    pub cong_ty_ten: String,
    pub ten: String,
    pub dia_diem: String,
    pub so_km_text: String,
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
pub struct CongTrinhFormView {
    pub tieu_de: String,
    pub action: String,
    pub ma: String,
    pub ten: String,
    pub dia_diem: String,
    pub so_km: String,
    pub ds_cong_ty: Vec<LuaChon>,
}

#[derive(Template)]
#[template(path = "cong_trinh.html")]
pub struct CongTrinhTemplate {
    pub tieu_de: String,
    pub ten_cong_ty: String,
    pub phien_ban: String,
    pub logo: String,
    pub nguoi_dung: NguoiDungView,
    pub menu: Vec<MenuItem>,
    pub thong_bao: Option<ThongBaoView>,
    pub co_quyen: bool,
    pub la_quan_tri: bool,
    pub href_them: String,
    pub form_mo: bool,
    pub href_dong_form: String,
    pub form: Option<CongTrinhFormView>,
    pub ds: Vec<CongTrinhRowView>,
    pub co_dong: bool,
    pub dong_trong_text: String,
    pub dong_loc_text: String,
    pub q: String,
    pub hien_ngung: bool,
}

#[derive(Deserialize, Default, Debug)]
pub struct CongTrinhQuery {
    pub q: Option<String>,
    pub hien_ngung: Option<String>,
    pub them: Option<String>,
    pub sua: Option<String>,
    pub tb: Option<String>,
    pub kieu_tb: Option<String>,
}

fn url_cong_trinh(tb: Option<(&str, &str)>, them: bool, sua: Option<&str>) -> String {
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
        "/cong-trinh".to_string()
    } else {
        format!("/cong-trinh?{}", phan.join("&"))
    }
}

fn quay_ve(tb: (&str, &str), them: bool, sua: Option<&str>) -> Response {
    chuyen_huong(&url_cong_trinh(Some(tb), them, sua))
}

fn ds_cong_ty_chon(ds_kh: &[repo::KhachHang], chon: &str) -> Vec<LuaChon> {
    ds_kh
        .iter()
        .filter(|x| x.active != Some(false))
        .map(|x| LuaChon {
            gia_tri: x.id.clone(),
            nhan: x.ten.clone(),
            chon: x.id == chon,
        })
        .collect()
}

// =====================================================================
// GET /cong-trinh
// =====================================================================

pub async fn trang_cong_trinh(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<CongTrinhQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/cong-trinh").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let co_quyen = quyen.quan_ly_danh_muc;
    let la_quan_tri = quyen.xoa_tat_ca;
    let tim: String = q.q.as_deref().unwrap_or("").trim().chars().take(100).collect();
    let hien_ngung = q.hien_ngung.as_deref() == Some("1");
    let form_mo = co_quyen && (q.them.is_some() || q.sua.is_some());

    let mut tpl = CongTrinhTemplate {
        tieu_de: "Công trình".to_string(),
        ten_cong_ty: st.cfg.ten_cong_ty.clone(),
        phien_ban: PHIEN_BAN.to_string(),
        logo: format!("/{}", st.cfg.logo_phieu.trim_start_matches('/')),
        nguoi_dung: nguoi_dung_view(&phien),
        menu: menu_theo_quyen(&phien, "/cong-trinh"),
        thong_bao: thong_bao_tu_query(q.tb.as_deref(), q.kieu_tb.as_deref()),
        co_quyen,
        la_quan_tri,
        href_them: if form_mo {
            "/cong-trinh".to_string()
        } else {
            "/cong-trinh?them=1".to_string()
        },
        form_mo,
        href_dong_form: "/cong-trinh".to_string(),
        form: None,
        ds: Vec::new(),
        co_dong: false,
        dong_trong_text: "Chưa có công trình nào. Bấm nút + để thêm công trình đầu tiên."
            .to_string(),
        dong_loc_text: "Không có công trình nào khớp ô tìm.".to_string(),
        q: tim.clone(),
        hien_ngung,
    };

    let ds_ct = match repo::ds_cong_trinh(&st.sb, &phien.access_token).await {
        Ok(d) => d,
        Err(e) => {
            let loi = e.hien_thi();
            tpl.thong_bao = Some(ThongBaoView {
                noi_dung: format!("Không tải được danh sách công trình: {loi}"),
                loai: "loi".to_string(),
            });
            tpl.dong_trong_text = "Không tải được danh sách công trình.".to_string();
            return render(tpl);
        }
    };
    let ds_kh = repo::ds_khach_hang(&st.sb, &phien.access_token)
        .await
        .unwrap_or_default();
    let ten_cong_ty_theo_id: HashMap<&str, &str> = ds_kh
        .iter()
        .map(|k| (k.id.as_str(), k.ten.as_str()))
        .collect();

    let mut ds_sap_xep: Vec<&repo::CongTrinh> = ds_ct.iter().collect();
    ds_sap_xep.sort_by(|a, b| {
        let ta = ten_cong_ty_theo_id
            .get(a.khach_hang_id.as_deref().unwrap_or(""))
            .copied()
            .unwrap_or("");
        let tb = ten_cong_ty_theo_id
            .get(b.khach_hang_id.as_deref().unwrap_or(""))
            .copied()
            .unwrap_or("");
        ta.to_lowercase()
            .cmp(&tb.to_lowercase())
            .then_with(|| a.ten.to_lowercase().cmp(&b.ten.to_lowercase()))
            .then_with(|| {
                a.dia_diem
                    .clone()
                    .unwrap_or_default()
                    .to_lowercase()
                    .cmp(&b.dia_diem.clone().unwrap_or_default().to_lowercase())
            })
    });

    tpl.co_dong = !ds_sap_xep.is_empty();

    tpl.ds = ds_sap_xep
        .iter()
        .map(|ct| {
            let ngung = ct.active == Some(false);
            let cong_ty_ten = ct
                .khach_hang_id
                .as_deref()
                .and_then(|id| ten_cong_ty_theo_id.get(id).copied())
                .unwrap_or("")
                .to_string();
            let cong_ty_hien = if cong_ty_ten.trim().is_empty() {
                "—".to_string()
            } else {
                cong_ty_ten.clone()
            };
            let dia_diem = ct.dia_diem.clone().unwrap_or_default();
            let so_km_vn = ct.so_km.map(so_vn).unwrap_or_default();
            let so_km_text = match ct.so_km {
                Some(v) => format!("{} km", so_vn(v)),
                None => "—".to_string(),
            };
            CongTrinhRowView {
                id: ct.id.clone(),
                ma: ct.ma.clone(),
                cong_ty_ten: cong_ty_hien,
                ten: ct.ten.clone(),
                dia_diem: dia_diem.clone(),
                so_km_text,
                tim_khoa: format!(
                    "{} {} {} {} {}",
                    ct.ten, ct.ma, dia_diem, cong_ty_ten, so_km_vn
                )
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
                href_sua: format!("/cong-trinh?sua={}", ma_hoa_url(&ct.id)),
                action_trang_thai: format!("/cong-trinh/{}/trang-thai", ct.id),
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
                        "Ngừng dùng công trình này?\n\"{} — {}\" sẽ không hiện khi tạo đơn mới. Đơn và phiếu cũ vẫn giữ nguyên.",
                        ct.ten, dia_diem
                    )
                },
                action_xoa: format!("/cong-trinh/{}/xoa", ct.id),
                xac_nhan_xoa: format!(
                    "Xóa công trình \"{}\"?\nĐịa điểm: {}. Công trình sẽ bị xóa hẳn khỏi danh mục. Đơn và phiếu cũ vẫn giữ tên đã lưu. Không thể xóa lại được.",
                    ct.ten,
                    if dia_diem.trim().is_empty() {
                        "(trống)"
                    } else {
                        dia_diem.as_str()
                    }
                ),
            }
        })
        .collect();

    // ----- Form thêm / sửa (chỉ người quản lý danh mục) -----
    if co_quyen {
        if let Some(id) = q.sua.as_deref().filter(|s| !s.is_empty()) {
            if let Some(ct) = ds_ct.iter().find(|c| c.id == id) {
                let kh_id = ct.khach_hang_id.clone().unwrap_or_default();
                tpl.form = Some(CongTrinhFormView {
                    tieu_de: format!("Sửa công trình: {}", ct.ten),
                    action: format!("/cong-trinh/{}/sua", ct.id),
                    ma: ct.ma.clone(),
                    ten: ct.ten.clone(),
                    dia_diem: ct.dia_diem.clone().unwrap_or_default(),
                    so_km: ct.so_km.map(so_vn).unwrap_or_default(),
                    ds_cong_ty: ds_cong_ty_chon(&ds_kh, &kh_id),
                });
            }
        } else if q.them.is_some() {
            tpl.form = Some(CongTrinhFormView {
                tieu_de: "Thêm công trình mới".to_string(),
                action: "/cong-trinh/tao".to_string(),
                ma: String::new(),
                ten: String::new(),
                dia_diem: String::new(),
                so_km: String::new(),
                ds_cong_ty: ds_cong_ty_chon(&ds_kh, ""),
            });
        }
        tpl.form_mo = tpl.form.is_some();
        if tpl.form_mo {
            tpl.href_them = "/cong-trinh".to_string();
        } else {
            tpl.href_them = "/cong-trinh?them=1".to_string();
        }
    }

    render(tpl)
}

// =====================================================================
// THÊM / SỬA / NGỪNG DÙNG / XÓA
// =====================================================================

#[derive(Deserialize, Default, Debug)]
pub struct FormCongTrinh {
    #[serde(default)]
    pub ma: String,
    #[serde(default)]
    pub khach_hang_id: String,
    #[serde(default)]
    pub ten: String,
    #[serde(default)]
    pub dia_diem: String,
    #[serde(default)]
    pub so_km: String,
}

fn chuan_bi_cong_trinh(f: &FormCongTrinh) -> Result<serde_json::Value, String> {
    let kh_id = f.khach_hang_id.trim();
    if kh_id.is_empty() {
        return Err("Chọn công ty. Ô này bắt buộc.".to_string());
    }
    let ten = f.ten.trim();
    if ten.is_empty() {
        return Err("Nhập tên công trình. Ô này bắt buộc.".to_string());
    }
    let dia_diem = f.dia_diem.trim();
    if dia_diem.is_empty() {
        return Err("Nhập địa điểm — số km gắn với địa điểm này.".to_string());
    }
    let so_km: Option<f64> = if f.so_km.trim().is_empty() {
        None
    } else {
        let v = doc_so(&f.so_km)
            .ok_or_else(|| "Số km phải là số. Ví dụ: 12,5".to_string())?;
        if !v.is_finite() || v < 0.0 {
            return Err("Số km phải là số lớn hơn hoặc bằng 0.".to_string());
        }
        Some(v)
    };
    Ok(json!({
        "ma": f.ma.trim(),
        "khach_hang_id": kh_id,
        "ten": ten,
        "dia_diem": dia_diem,
        "so_km": so_km,
    }))
}

// POST /cong-trinh/tao
pub async fn xu_ly_tao_cong_trinh(
    State(st): State<St>,
    headers: HeaderMap,
    Form(f): Form<FormCongTrinh>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/cong-trinh").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_danh_muc {
        return quay_ve(("Bạn không có quyền thêm công trình.", "loi"), false, None);
    }
    let du_lieu = match chuan_bi_cong_trinh(&f) {
        Ok(v) => v,
        Err(loi) => return quay_ve((loi.as_str(), "loi"), true, None),
    };
    match repo::them_bang(&st.sb, &phien.access_token, "cong_trinh", &du_lieu).await {
        Ok(()) => quay_ve(("Đã thêm công trình mới.", "thanh-cong"), false, None),
        Err(e) => {
            let tb = format!("Không lưu được công trình: {}", e.hien_thi());
            quay_ve((tb.as_str(), "loi"), true, None)
        }
    }
}

// POST /cong-trinh/:id/sua
pub async fn xu_ly_sua_cong_trinh(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(f): Form<FormCongTrinh>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/cong-trinh").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_danh_muc {
        return quay_ve(("Bạn không có quyền sửa công trình.", "loi"), false, None);
    }
    let du_lieu = match chuan_bi_cong_trinh(&f) {
        Ok(v) => v,
        Err(loi) => return quay_ve((loi.as_str(), "loi"), false, Some(id.as_str())),
    };
    match repo::sua_bang(&st.sb, &phien.access_token, "cong_trinh", &id, &du_lieu).await {
        Ok(true) => quay_ve(("Đã lưu thay đổi công trình.", "thanh-cong"), false, None),
        Ok(false) => quay_ve(
            (
                "Không lưu được công trình (có thể bạn không có quyền).",
                "loi",
            ),
            false,
            Some(id.as_str()),
        ),
        Err(e) => {
            let tb = format!("Không lưu được công trình: {}", e.hien_thi());
            quay_ve((tb.as_str(), "loi"), false, Some(id.as_str()))
        }
    }
}

// POST /cong-trinh/:id/trang-thai
pub async fn xu_ly_trang_thai_cong_trinh(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(f): Form<FormTrangThai>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/cong-trinh").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_danh_muc {
        return quay_ve(
            ("Bạn không có quyền đổi trạng thái công trình.", "loi"),
            false,
            None,
        );
    }
    let active = f.active.trim() == "1";
    match repo::sua_bang(
        &st.sb,
        &phien.access_token,
        "cong_trinh",
        &id,
        &json!({ "active": active }),
    )
    .await
    {
        Ok(true) => {
            if active {
                quay_ve(("Đã dùng lại công trình.", "thanh-cong"), false, None)
            } else {
                quay_ve(("Đã ngừng dùng công trình.", "thanh-cong"), false, None)
            }
        }
        Ok(false) => quay_ve(
            (
                "Không đổi được trạng thái công trình (có thể bạn không có quyền).",
                "loi",
            ),
            false,
            None,
        ),
        Err(e) => {
            let tb = format!("Không đổi được trạng thái công trình: {}", e.hien_thi());
            quay_ve((tb.as_str(), "loi"), false, None)
        }
    }
}

// POST /cong-trinh/:id/xoa — chỉ quản trị viên
pub async fn xu_ly_xoa_cong_trinh(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/cong-trinh").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.xoa_tat_ca {
        return quay_ve(
            ("Chỉ quản trị viên được xóa công trình.", "loi"),
            false,
            None,
        );
    }
    let ten = repo::ds_cong_trinh(&st.sb, &phien.access_token)
        .await
        .ok()
        .and_then(|ds| ds.into_iter().find(|c| c.id == id).map(|c| c.ten))
        .unwrap_or_default();

    match repo::xoa_bang(&st.sb, &phien.access_token, "cong_trinh", &id).await {
        Ok(true) => {
            let tb = if ten.trim().is_empty() {
                "Đã xóa công trình.".to_string()
            } else {
                format!("Đã xóa công trình \"{ten}\".")
            };
            quay_ve((tb.as_str(), "thanh-cong"), false, None)
        }
        Ok(false) => quay_ve(
            (
                "Không xóa được công trình (có thể bạn không có quyền).",
                "loi",
            ),
            false,
            None,
        ),
        Err(e) => {
            let tb = format!("Không xóa được công trình: {}", e.hien_thi());
            quay_ve((tb.as_str(), "loi"), false, None)
        }
    }
}
