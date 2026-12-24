// =====================================================================
// src/handlers/bao_cao.rs
// TRANG BÁO CÁO NGÀY (/bao-cao) — bản Rust của bao-cao.html +
// js/trang-bao-cao.js.
//
//   GET /bao-cao              trang đầy đủ (chọn ngày + tìm nhanh)
//   GET /bao-cao/noi-dung     phần nội dung để cập nhật không rời trang
//   GET /bao-cao/phien-ban    dấu vân tay dữ liệu để tự làm mới
//   GET /bao-cao/xuat-excel   tải file .xlsx đúng bảng đang xem
// =====================================================================

use askama::Template;
use axum::body::Body;
use axum::extract::{Query, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use serde::Deserialize;

use crate::auth::quyen_cua;
use crate::bao_cao::*;
use crate::format::*;
use crate::handlers::*;
use crate::repo;
use crate::session::Phien;

// =====================================================================
// DỮ LIỆU ĐƯA RA TEMPLATE
// =====================================================================

#[derive(Clone)]
pub struct NhomView {
    pub khach_hang_ten: String,
    pub cong_trinh: String,
    pub dia_diem: String,
    pub co_dia_diem: bool,
    pub ma_mac: String,
    pub do_sut: String,
    pub hang_muc: String,
    pub khoi_luong_text: String,
    pub loai_bom: String,
    pub thoi_gian: String,
    pub nv_giao_nhan: String,
    pub href_chi_tiet: String,
    pub ten_cong_ty_data: String,
}

#[derive(Clone)]
pub struct ChuyenView {
    pub in_href: String,
    pub so_phieu: String,
    pub cong_trinh: String,
    pub ma_mac: String,
    pub khoi_luong_text: String,
    pub loai_bom: String,
    pub thoi_gian: String,
    pub nv_giao_nhan: String,
    pub trang_thai_text: String,
}

#[derive(Clone)]
pub struct ChiTietView {
    pub tieu_de: String,
    pub href_dong: String,
    pub ds_chuyen: Vec<ChuyenView>,
    pub co_chuyen: bool,
    pub trong_text: String,
    pub tong_nhan: String,
    pub tong_text: String,
}

#[derive(Clone)]
pub struct NoiDungBaoCao {
    pub phien_ban_du_lieu: String,
    pub cap_nhat_text: String,
    pub excel_href: String,
    pub kl_ngay_text: String,
    pub ngay_phu_text: String,
    pub luy_ke_thang_text: String,
    pub thang_phu_text: String,
    pub luy_ke_nam_text: String,
    pub nam_phu_text: String,
    pub tieu_de_bang: String,
    pub so_dong_text: String,
    pub ds_nhom: Vec<NhomView>,
    pub co_nhom: bool,
    pub dong_trong_text: String,
    pub tong_text: String,
    pub chi_tiet: Option<ChiTietView>,
}

impl NoiDungBaoCao {
    fn rong() -> Self {
        Self {
            phien_ban_du_lieu: String::new(),
            cap_nhat_text: "—".to_string(),
            excel_href: "/bao-cao/xuat-excel".to_string(),
            kl_ngay_text: "—".to_string(),
            ngay_phu_text: "không tính chuyến đã hủy".to_string(),
            luy_ke_thang_text: "—".to_string(),
            thang_phu_text: String::new(),
            luy_ke_nam_text: "—".to_string(),
            nam_phu_text: String::new(),
            tieu_de_bang: "Báo cáo cấp bê tông trong ngày".to_string(),
            so_dong_text: String::new(),
            ds_nhom: Vec::new(),
            co_nhom: false,
            dong_trong_text: String::new(),
            tong_text: String::new(),
            chi_tiet: None,
        }
    }
}

#[derive(Template)]
#[template(path = "partials/bao_cao_noi_dung.html")]
pub struct NoiDungTemplate {
    pub noi_dung: NoiDungBaoCao,
}

#[derive(Template)]
#[template(path = "bao_cao.html")]
pub struct BaoCaoTemplate {
    pub tieu_de: String,
    pub ten_cong_ty: String,
    pub phien_ban: String,
    pub logo: String,
    pub nguoi_dung: NguoiDungView,
    pub menu: Vec<MenuItem>,
    pub thong_bao: Option<ThongBaoView>,
    pub khong_co_quyen: bool,
    pub ngay: String,
    pub q: String,
    pub hom_nay: String,
    pub href_hom_nay: String,
    pub href_tai_lai: String,
    pub href_xuat_excel: String,
    pub noi_dung: NoiDungBaoCao,
}

// =====================================================================
// URL
// =====================================================================

fn tao_url(goc: &str, ngay: &str, q: &str, cty: &str, tb: Option<(&str, &str)>) -> String {
    let mut phan: Vec<String> = vec![format!("ngay={}", ma_hoa_url(ngay))];
    if !q.is_empty() {
        phan.push(format!("q={}", ma_hoa_url(q)));
    }
    if !cty.is_empty() {
        phan.push(format!("cty={}", ma_hoa_url(cty)));
    }
    if let Some((noi_dung, kieu)) = tb {
        phan.push(format!("tb={}", ma_hoa_url(noi_dung)));
        phan.push(format!("kieu_tb={}", ma_hoa_url(kieu)));
    }
    format!("{goc}?{}", phan.join("&"))
}

// =====================================================================
// TẢI VÀ DỰNG NỘI DUNG
// =====================================================================

#[derive(Deserialize, Default, Debug)]
pub struct BaoCaoQuery {
    pub ngay: Option<String>,
    pub q: Option<String>,
    pub cty: Option<String>,
    pub tb: Option<String>,
    pub kieu_tb: Option<String>,
}

fn ngay_chon(q: &BaoCaoQuery) -> String {
    match q.ngay.as_deref().map(|s| s.trim()) {
        Some(s) if chuoi_ngay_hop_le(s) => s.to_string(),
        _ => hom_nay_iso(),
    }
}

struct DuLieuBaoCao {
    ds: Vec<PhieuNgay>,
    bang_thang: Option<Vec<DongNgay>>,
    bang_nam: Option<Vec<DongNgay>>,
    phien_ban: String,
    loi: Option<String>,
}

async fn tai_du_lieu(st: &St, phien: &Phien, ngay: &str) -> DuLieuBaoCao {
    match repo::ds_phieu_bao_cao(&st.sb, &phien.access_token, ngay).await {
        Ok(ds) => {
            let dau_thang = format!("{}-01", &ngay[0..7]);
            let dau_nam = format!("{}-01-01", &ngay[0..4]);
            let bang_thang = repo::ds_tong_hop_ngay(&st.sb, &phien.access_token, &dau_thang, ngay)
                .await
                .ok();
            let bang_nam = repo::ds_tong_hop_ngay(&st.sb, &phien.access_token, &dau_nam, ngay)
                .await
                .ok();
            let phien_ban = bam_phien_ban(&ds);
            DuLieuBaoCao {
                ds,
                bang_thang,
                bang_nam,
                phien_ban,
                loi: None,
            }
        }
        Err(e) => DuLieuBaoCao {
            ds: Vec::new(),
            bang_thang: None,
            bang_nam: None,
            phien_ban: String::new(),
            loi: Some(e.hien_thi()),
        },
    }
}

fn dung_noi_dung(
    du_lieu: &DuLieuBaoCao,
    ngay: &str,
    tu_khoa: &str,
    cty: &str,
) -> NoiDungBaoCao {
    let ngay_vn_text = ngay_vn(ngay);
    let dau_thang = format!("{}-01", &ngay[0..7]);
    let nam = &ngay[0..4];
    let excel_href = tao_url("/bao-cao/xuat-excel", ngay, tu_khoa, "", None);

    if let Some(loi) = &du_lieu.loi {
        return NoiDungBaoCao {
            phien_ban_du_lieu: String::new(),
            cap_nhat_text: "Lỗi tải dữ liệu".to_string(),
            excel_href,
            kl_ngay_text: "—".to_string(),
            ngay_phu_text: "không tính chuyến đã hủy".to_string(),
            luy_ke_thang_text: "—".to_string(),
            thang_phu_text: format!("từ {} đến {}", ngay_vn(&dau_thang), ngay_vn_text),
            luy_ke_nam_text: "—".to_string(),
            nam_phu_text: format!("từ 01/01/{} đến {}", nam, ngay_vn_text),
            tieu_de_bang: format!("Báo cáo cấp bê tông ngày {}", ngay_vn_text),
            so_dong_text: String::new(),
            ds_nhom: Vec::new(),
            co_nhom: false,
            dong_trong_text: format!("Không tải được báo cáo: {loi}"),
            tong_text: String::new(),
            chi_tiet: None,
        };
    }

    let ds = &du_lieu.ds;
    let hop_le: Vec<&PhieuNgay> = ds
        .iter()
        .filter(|p| p.trang_thai.as_deref() != Some("huy"))
        .collect();
    let tong_ngay: f64 = hop_le.iter().map(|p| p.luong_xuat.unwrap_or(0.0)).sum();
    let so_chuyen = hop_le.len();
    let luy_ke_thang = tinh_luy_ke(ngay, tong_ngay, du_lieu.bang_thang.as_deref());
    let luy_ke_nam = tinh_luy_ke(ngay, tong_ngay, du_lieu.bang_nam.as_deref());

    let (cac_nhom, tong_loc) = gom_theo_cong_trinh(ds, tu_khoa);
    let ds_nhom: Vec<NhomView> = cac_nhom
        .iter()
        .map(|g| NhomView {
            khach_hang_ten: if g.khach_hang_ten.trim().is_empty() {
                "—".to_string()
            } else {
                g.khach_hang_ten.clone()
            },
            cong_trinh: g.cong_trinh_ten.clone(),
            dia_diem: g.dia_diem.clone(),
            co_dia_diem: !g.dia_diem.trim().is_empty(),
            ma_mac: g.ma_mac.clone(),
            do_sut: g.do_sut.clone(),
            hang_muc: g.hang_muc.clone(),
            khoi_luong_text: format!("{} {}", so_vn(g.tong), g.don_vi),
            loai_bom: g.loai_bom.clone(),
            thoi_gian: g.thoi_gian.clone(),
            nv_giao_nhan: g.nv_giao_nhan.clone(),
            href_chi_tiet: tao_url("/bao-cao", ngay, tu_khoa, &g.khach_hang_ten, None),
            ten_cong_ty_data: g.khach_hang_ten.clone(),
        })
        .collect();

    let co_nhom = !ds_nhom.is_empty();
    let dong_trong_text = if !tu_khoa.is_empty() {
        format!("Không có phiếu nào khớp \"{tu_khoa}\" trong ngày này.")
    } else {
        "Ngày này chưa có chuyến nào.".to_string()
    };

    // Bảng "Chuyến đã cấp cho công ty" khi bấm tên công ty.
    let chi_tiet = if !cty.is_empty() {
        let chuyen: Vec<&PhieuNgay> = ds.iter().filter(|p| p.khach_hang_ten == cty).collect();
        let tong_cty: f64 = chuyen
            .iter()
            .filter(|p| p.trang_thai.as_deref() != Some("huy"))
            .map(|p| p.luong_xuat.unwrap_or(0.0))
            .sum();
        let ds_chuyen: Vec<ChuyenView> = chuyen
            .iter()
            .map(|p| {
                let da_huy = p.trang_thai.as_deref() == Some("huy");
                let don_vi = if p.don_vi.trim().is_empty() {
                    "m3"
                } else {
                    p.don_vi.trim()
                };
                let khoi_luong_text = format!(
                    "{} {}{}",
                    so_vn(p.luong_xuat.unwrap_or(0.0)),
                    don_vi,
                    if da_huy { " (đã hủy)" } else { "" }
                );
                let tg = moc_thoi_gian(p, false);
                ChuyenView {
                    in_href: format!("/in-phieu?id={}", ma_hoa_url(&p.id)),
                    so_phieu: if p.so_phieu.trim().is_empty() {
                        "—".to_string()
                    } else {
                        p.so_phieu.clone()
                    },
                    cong_trinh: if p.cong_trinh_ten.trim().is_empty() {
                        "—".to_string()
                    } else {
                        p.cong_trinh_ten.clone()
                    },
                    ma_mac: if p.ma_mac.trim().is_empty() {
                        "—".to_string()
                    } else {
                        p.ma_mac.clone()
                    },
                    khoi_luong_text,
                    loai_bom: nhan_loai_bom(p.loai_bom.as_deref()).to_string(),
                    thoi_gian: if tg.is_empty() { "—".to_string() } else { tg },
                    nv_giao_nhan: if p.nv_giao_nhan.trim().is_empty() {
                        "—".to_string()
                    } else {
                        p.nv_giao_nhan.clone()
                    },
                    trang_thai_text: if da_huy {
                        "Đã hủy".to_string()
                    } else {
                        "Đã cấp".to_string()
                    },
                }
            })
            .collect();
        Some(ChiTietView {
            tieu_de: format!("Chuyến đã cấp cho: {cty}"),
            href_dong: tao_url("/bao-cao", ngay, tu_khoa, "", None),
            co_chuyen: !ds_chuyen.is_empty(),
            trong_text: "Công ty này chưa có chuyến nào được ghi nhận.".to_string(),
            tong_nhan: format!("Tổng ({} chuyến)", so_vn(chuyen.len() as f64)),
            tong_text: format!("{} m3", so_vn(tong_cty)),
            ds_chuyen,
        })
    } else {
        None
    };

    NoiDungBaoCao {
        phien_ban_du_lieu: du_lieu.phien_ban.clone(),
        cap_nhat_text: format!(
            "Cập nhật lúc {} · {} phiếu",
            gio_hien_tai_vn(),
            so_vn(ds.len() as f64)
        ),
        excel_href,
        kl_ngay_text: format!("{} m3", so_vn(tong_ngay)),
        ngay_phu_text: format!(
            "{} chuyến · không tính chuyến đã hủy",
            so_vn(so_chuyen as f64)
        ),
        luy_ke_thang_text: format!("{} m3", so_vn(luy_ke_thang)),
        thang_phu_text: format!("từ {} đến {}", ngay_vn(&dau_thang), ngay_vn_text),
        luy_ke_nam_text: format!("{} m3", so_vn(luy_ke_nam)),
        nam_phu_text: format!("từ 01/01/{} đến {}", nam, ngay_vn_text),
        tieu_de_bang: format!("Báo cáo cấp bê tông ngày {}", ngay_vn_text),
        so_dong_text: format!("{} dòng", so_vn(ds_nhom.len() as f64)),
        ds_nhom,
        co_nhom,
        dong_trong_text,
        tong_text: format!("{} m3", so_vn(tong_loc)),
        chi_tiet,
    }
}

// =====================================================================
// GET /bao-cao
// =====================================================================

pub async fn trang_bao_cao(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<BaoCaoQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/bao-cao").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let ngay = ngay_chon(&q);
    let tu_khoa: String = q.q.as_deref().unwrap_or("").trim().chars().take(100).collect();
    let cty: String = q.cty.as_deref().unwrap_or("").trim().chars().take(200).collect();
    let hom_nay = hom_nay_iso();
    let href_xuat_excel = tao_url("/bao-cao/xuat-excel", &ngay, &tu_khoa, "", None);

    let mut tpl = BaoCaoTemplate {
        tieu_de: "Báo cáo ngày".to_string(),
        ten_cong_ty: st.cfg.ten_cong_ty.clone(),
        phien_ban: PHIEN_BAN.to_string(),
        logo: format!("/{}", st.cfg.logo_phieu.trim_start_matches('/')),
        nguoi_dung: nguoi_dung_view(&phien),
        menu: menu_theo_quyen(&phien, "/bao-cao"),
        thong_bao: thong_bao_tu_query(q.tb.as_deref(), q.kieu_tb.as_deref()),
        khong_co_quyen: !quyen.xuat_bao_cao,
        ngay: ngay.clone(),
        q: tu_khoa.clone(),
        hom_nay: hom_nay.clone(),
        href_hom_nay: tao_url("/bao-cao", &hom_nay, &tu_khoa, "", None),
        href_tai_lai: tao_url("/bao-cao", &ngay, &tu_khoa, &cty, None),
        href_xuat_excel: href_xuat_excel.clone(),
        noi_dung: NoiDungBaoCao::rong(),
    };

    if !quyen.xuat_bao_cao {
        return render(tpl);
    }

    let du_lieu = tai_du_lieu(&st, &phien, &ngay).await;
    let nd = dung_noi_dung(&du_lieu, &ngay, &tu_khoa, &cty);
    tpl.href_xuat_excel = nd.excel_href.clone();
    tpl.noi_dung = nd;
    render(tpl)
}

// =====================================================================
// GET /bao-cao/noi-dung — mảnh HTML để cập nhật không rời trang
// =====================================================================

pub async fn noi_dung_bao_cao(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<BaoCaoQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/bao-cao").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.xuat_bao_cao {
        return (StatusCode::FORBIDDEN, "Không có quyền xem báo cáo.").into_response();
    }
    let ngay = ngay_chon(&q);
    let tu_khoa: String = q.q.as_deref().unwrap_or("").trim().chars().take(100).collect();
    let cty: String = q.cty.as_deref().unwrap_or("").trim().chars().take(200).collect();
    let du_lieu = tai_du_lieu(&st, &phien, &ngay).await;
    let nd = dung_noi_dung(&du_lieu, &ngay, &tu_khoa, &cty);
    render(NoiDungTemplate { noi_dung: nd })
}

// =====================================================================
// GET /bao-cao/phien-ban — dấu vân tay dữ liệu để tự làm mới
// =====================================================================

#[derive(Deserialize, Default)]
pub struct PhienBanQuery {
    pub ngay: Option<String>,
}

pub async fn phien_ban_bao_cao(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<PhienBanQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/bao-cao").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.xuat_bao_cao {
        return (StatusCode::FORBIDDEN, "Không có quyền xem báo cáo.").into_response();
    }
    let ngay = match q.ngay.as_deref().map(|s| s.trim()) {
        Some(s) if chuoi_ngay_hop_le(s) => s.to_string(),
        _ => hom_nay_iso(),
    };
    match repo::ds_phieu_bao_cao(&st.sb, &phien.access_token, &ngay).await {
        Ok(ds) => {
            let v = bam_phien_ban(&ds);
            json_response(StatusCode::OK, serde_json::json!({ "v": v }).to_string())
        }
        Err(_) => json_response(StatusCode::OK, "{\"v\":\"\"}".to_string()),
    }
}

fn json_response(status: StatusCode, body: String) -> Response {
    let mut resp = Response::new(Body::from(body));
    *resp.status_mut() = status;
    resp.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json; charset=utf-8"),
    );
    resp.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    resp
}

// =====================================================================
// GET /bao-cao/xuat-excel — tải file .xlsx đúng bảng đang xem
// =====================================================================

pub async fn xuat_excel_bao_cao(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<BaoCaoQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/bao-cao").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.xuat_bao_cao {
        return (StatusCode::FORBIDDEN, "Không có quyền xem báo cáo.").into_response();
    }
    let ngay = ngay_chon(&q);
    let tu_khoa: String = q.q.as_deref().unwrap_or("").trim().chars().take(100).collect();

    let du_lieu = tai_du_lieu(&st, &phien, &ngay).await;
    if let Some(loi) = &du_lieu.loi {
        let tb = format!("Không tải được báo cáo: {loi}");
        return chuyen_huong(&tao_url(
            "/bao-cao",
            &ngay,
            &tu_khoa,
            "",
            Some((tb.as_str(), "loi")),
        ));
    }

    let (cac_nhom, tong_loc) = gom_theo_cong_trinh(&du_lieu.ds, &tu_khoa);
    if cac_nhom.is_empty() {
        let tb = if tu_khoa.is_empty() {
            format!("Ngày {} không có chuyến nào để xuất.", ngay_vn(&ngay))
        } else {
            format!(
                "Không có chuyến nào khớp \"{tu_khoa}\" trong ngày {} để xuất.",
                ngay_vn(&ngay)
            )
        };
        return chuyen_huong(&tao_url(
            "/bao-cao",
            &ngay,
            &tu_khoa,
            "",
            Some((tb.as_str(), "loi")),
        ));
    }

    let luy_ke_thang = tinh_luy_ke(&ngay, tong_loc, du_lieu.bang_thang.as_deref());
    let luy_ke_nam = tinh_luy_ke(&ngay, tong_loc, du_lieu.bang_nam.as_deref());

    let dl = DuLieuExcel {
        ngay: &ngay,
        ten_cong_ty: &st.cfg.ten_cong_ty,
        ten_nguoi_lap: &phien.ho_ten,
        cac_nhom: &cac_nhom,
        tong_ngay: tong_loc,
        luy_ke_thang,
        luy_ke_nam,
        tu_khoa: &tu_khoa,
    };
    let bytes = match tao_excel_bao_cao(&dl) {
        Ok(b) => b,
        Err(e) => {
            let tb = format!("Không xuất được file: {e}");
            return chuyen_huong(&tao_url(
                "/bao-cao",
                &ngay,
                &tu_khoa,
                "",
                Some((tb.as_str(), "loi")),
            ));
        }
    };

    let ten_file = format!("bao-cao-san-xuat-{ngay}.xlsx");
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
