// =====================================================================
// src/handlers/chuyen.rs
// TRANG DỮ LIỆU CHUYẾN (/du-lieu-chuyen) — bản Rust của
// du-lieu-chuyen.html + js/trang-du-lieu-chuyen.js.
//
//   GET  /du-lieu-chuyen              trang (2 tab + lọc theo xe)
//   GET  /du-lieu-chuyen/xuat-excel   tải file .xlsx đúng tab đang xem
//   POST /du-lieu-chuyen/xoa          quản trị viên xóa chuyến đã chọn
// =====================================================================

use askama::Template;
use axum::body::Body;
use axum::extract::{Form, Query, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use serde::Deserialize;

use crate::auth::quyen_cua;
use crate::chuyen::*;
use crate::format::*;
use crate::handlers::*;
use crate::repo;

// =====================================================================
// KIỂU DỮ LIỆU ĐƯA RA TEMPLATE
// =====================================================================

#[derive(Clone)]
pub struct DongTaiXeView {
    pub ma: String,
    pub ten: String,
    pub ma_xe: String,
    pub bien_so: String,
    pub so_chuyen: String,
    pub lon: String,
    pub nho: String,
    pub khoi_luong: String,
    pub bttd: String,
    pub km: String,
}

#[derive(Clone)]
pub struct DongChiTietView {
    pub id: String,
    pub ngay_giao: String,
    pub so_phieu: String,
    pub ma_tai_xe: String,
    pub tai_xe: String,
    pub ma_xe: String,
    pub bien_so: String,
    pub khach_hang: String,
    pub cong_trinh: String,
    pub mac: String,
    pub luong_xuat: String,
    pub bttd: String,
    pub loai_chuyen: String,
    pub km: String,
    pub gio_chuyen: String,
    pub trang_thai_text: String,
    pub trang_thai_class: String,
    pub in_href: String,
    pub xoa_xac_nhan: String,
    pub da_huy: bool,
}

#[derive(Template)]
#[template(path = "du_lieu_chuyen.html")]
pub struct DuLieuChuyenTemplate {
    pub tieu_de: String,
    pub ten_cong_ty: String,
    pub phien_ban: String,
    pub logo: String,
    pub nguoi_dung: NguoiDungView,
    pub menu: Vec<MenuItem>,
    pub thong_bao: Option<ThongBaoView>,
    pub khong_co_quyen: bool,
    pub co_quyen: bool,
    pub cap_nhat_text: String,
    pub href_tai_lai: String,
    pub href_xuat_excel: String,
    pub so_chuyen_text: String,
    pub khoi_luong_text: String,
    pub lon_nho_text: String,
    pub km_text: String,
    pub km_phu_text: String,
    pub bttd_text: String,
    pub la_tai_xe: bool,
    pub la_chi_tiet: bool,
    pub href_tab_tai_xe: String,
    pub href_tab_chi_tiet: String,
    pub xe: String,
    pub q: String,
    pub ds_xe_loc: Vec<LuaChon>,
    pub xe_chon_duoc: bool,
    pub co_loc_xe: bool,
    pub href_bo_loc: String,
    pub href_xoa_trang: String,
    pub loc_xe_so: String,
    pub tieu_de_bang: String,
    pub so_dong_bang: String,
    pub ds_tai_xe: Vec<DongTaiXeView>,
    pub ds_chi_tiet: Vec<DongChiTietView>,
    pub co_dong: bool,
    pub dong_trong_text: String,
    pub ft_nhan: String,
    pub ft_so_chuyen: String,
    pub ft_lon: String,
    pub ft_nho: String,
    pub ft_khoi_luong: String,
    pub ft_bttd: String,
    pub ft_km: String,
    pub chi_tiet_tong_khoi_luong: String,
    pub chi_tiet_tong_bttd: String,
    pub chi_tiet_tong_km: String,
    pub la_quan_tri: bool,
    pub co_chon_xoa: bool,
}

// =====================================================================
// URL
// =====================================================================

fn tao_url_chuyen(tab: &str, xe: &str, q: &str, tb: Option<(&str, &str)>) -> String {
    let mut phan: Vec<String> = vec![format!("tab={}", ma_hoa_url(tab))];
    if !xe.is_empty() {
        phan.push(format!("xe={}", ma_hoa_url(xe)));
    }
    if !q.is_empty() {
        phan.push(format!("q={}", ma_hoa_url(q)));
    }
    if let Some((noi_dung, kieu)) = tb {
        phan.push(format!("tb={}", ma_hoa_url(noi_dung)));
        phan.push(format!("kieu_tb={}", ma_hoa_url(kieu)));
    }
    format!("/du-lieu-chuyen?{}", phan.join("&"))
}

fn tao_url_excel(tab: &str, xe: &str, q: &str) -> String {
    let mut phan: Vec<String> = vec![format!("tab={}", ma_hoa_url(tab))];
    if !xe.is_empty() {
        phan.push(format!("xe={}", ma_hoa_url(xe)));
    }
    if !q.is_empty() {
        phan.push(format!("q={}", ma_hoa_url(q)));
    }
    format!("/du-lieu-chuyen/xuat-excel?{}", phan.join("&"))
}

/// Danh sách xe cho ô lọc: cộng danh mục xe với xe có mặt trong chuyến,
/// gộp theo biển số (khóa), sắp theo tên để tìm nhanh.
fn danh_sach_xe_loc(ds: &[PhieuChuyen], danh_muc_xe: &[XeChuyen]) -> Vec<(String, String)> {
    let mut ds_loc: Vec<(String, String)> = Vec::new();
    {
        let mut them = |ma: &str, bien_so: &str| {
            let bien = bien_so.trim();
            if bien.is_empty() {
                return;
            }
            let khoa = bien
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
                .to_lowercase();
            if ds_loc.iter().any(|(k, _)| k == &khoa) {
                return;
            }
            let ma_c = ma.trim();
            let nhan = if ma_c.is_empty() {
                bien.to_string()
            } else {
                format!("{ma_c} · {bien}")
            };
            ds_loc.push((khoa, nhan));
        };
        for x in danh_muc_xe {
            them(&x.ma, &x.bien_so);
        }
        for p in ds {
            let xe = xe_cua_phieu(p, danh_muc_xe);
            them(&xe.ma, &xe.bien_so);
        }
    }
    ds_loc.sort_by(|a, b| a.1.to_lowercase().cmp(&b.1.to_lowercase()));
    ds_loc
}

#[derive(Deserialize, Default, Debug)]
pub struct ChuyenQuery {
    pub tab: Option<String>,
    pub xe: Option<String>,
    pub q: Option<String>,
    pub tb: Option<String>,
    pub kieu_tb: Option<String>,
}

// =====================================================================
// GET /du-lieu-chuyen
// =====================================================================

pub async fn trang_du_lieu_chuyen(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<ChuyenQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/du-lieu-chuyen").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let tab = if q.tab.as_deref() == Some("chi-tiet") {
        "chi-tiet"
    } else {
        "tai-xe"
    };
    let la_tai_xe = tab == "tai-xe";
    let xe_param: String = q
        .xe
        .as_deref()
        .unwrap_or("")
        .trim()
        .chars()
        .take(100)
        .collect();
    let tu_khoa: String = q
        .q
        .as_deref()
        .unwrap_or("")
        .trim()
        .chars()
        .take(100)
        .collect();

    let mut tpl = DuLieuChuyenTemplate {
        tieu_de: "Dữ liệu chuyến".to_string(),
        ten_cong_ty: st.cfg.ten_cong_ty.clone(),
        phien_ban: PHIEN_BAN.to_string(),
        logo: format!("/{}", st.cfg.logo_phieu.trim_start_matches('/')),
        nguoi_dung: nguoi_dung_view(&phien),
        menu: menu_theo_quyen(&phien, "/du-lieu-chuyen"),
        thong_bao: thong_bao_tu_query(q.tb.as_deref(), q.kieu_tb.as_deref()),
        khong_co_quyen: !quyen.xem_tat_ca_phieu,
        co_quyen: quyen.xem_tat_ca_phieu,
        cap_nhat_text: "—".to_string(),
        href_tai_lai: tao_url_chuyen(tab, &xe_param, &tu_khoa, None),
        href_xuat_excel: tao_url_excel(tab, &xe_param, &tu_khoa),
        so_chuyen_text: "—".to_string(),
        khoi_luong_text: "—".to_string(),
        lon_nho_text: "—".to_string(),
        km_text: "—".to_string(),
        km_phu_text: "tổng km các chuyến đã nhập".to_string(),
        bttd_text: "—".to_string(),
        la_tai_xe,
        la_chi_tiet: !la_tai_xe,
        href_tab_tai_xe: tao_url_chuyen("tai-xe", "", &tu_khoa, None),
        href_tab_chi_tiet: tao_url_chuyen("chi-tiet", &xe_param, &tu_khoa, None),
        xe: xe_param.clone(),
        q: tu_khoa.clone(),
        ds_xe_loc: Vec::new(),
        xe_chon_duoc: false,
        co_loc_xe: false,
        href_bo_loc: tao_url_chuyen("chi-tiet", "", &tu_khoa, None),
        href_xoa_trang: tao_url_chuyen(tab, "", "", None),
        loc_xe_so: String::new(),
        tieu_de_bang: if la_tai_xe {
            "Tổng hợp theo tài xế".to_string()
        } else {
            "Chi tiết chuyến".to_string()
        },
        so_dong_bang: String::new(),
        ds_tai_xe: Vec::new(),
        ds_chi_tiet: Vec::new(),
        co_dong: false,
        dong_trong_text: if la_tai_xe {
            "Chưa có tài xế nào trong danh mục tài xế.".to_string()
        } else {
            "Không có chuyến nào khớp bộ lọc đang chọn.".to_string()
        },
        ft_nhan: String::new(),
        ft_so_chuyen: String::new(),
        ft_lon: String::new(),
        ft_nho: String::new(),
        ft_khoi_luong: String::new(),
        ft_bttd: String::new(),
        ft_km: String::new(),
        chi_tiet_tong_khoi_luong: String::new(),
        chi_tiet_tong_bttd: String::new(),
        chi_tiet_tong_km: String::new(),
        la_quan_tri: quyen.xoa_tat_ca,
        co_chon_xoa: false,
    };

    if !quyen.xem_tat_ca_phieu {
        return render(tpl);
    }

    let ds = match repo::ds_chuyen(&st.sb, &phien.access_token).await {
        Ok(d) => d,
        Err(e) => {
            let loi = e.hien_thi();
            tpl.thong_bao = Some(ThongBaoView {
                noi_dung: format!("Không tải được dữ liệu chuyến: {loi}"),
                loai: "loi".to_string(),
            });
            tpl.dong_trong_text = format!("Không tải được dữ liệu chuyến: {loi}");
            return render(tpl);
        }
    };
    let ds_tai_xe = repo::ds_tai_xe_chuyen(&st.sb, &phien.access_token)
        .await
        .unwrap_or_default();
    let ds_xe = repo::ds_xe_chuyen(&st.sb, &phien.access_token)
        .await
        .unwrap_or_default();

    let cs = tinh_chi_so_chuyen(&ds);
    tpl.cap_nhat_text = format!(
        "Cập nhật lúc {} · {} chuyến (tất cả đơn hàng)",
        gio_hien_tai_vn(),
        so_vn(ds.len() as f64)
    );
    tpl.so_chuyen_text = so_vn(cs.so_chuyen as f64);
    tpl.khoi_luong_text = format!("{} m3", so_vn(cs.khoi_luong));
    tpl.lon_nho_text = format!("{} / {}", so_vn(cs.lon as f64), so_vn(cs.nho as f64));
    tpl.km_text = so_vn(cs.tong_km);
    tpl.km_phu_text = if cs.so_khong_km > 0 {
        format!("{} chuyến chưa nhập km", cs.so_khong_km)
    } else {
        "tổng km các chuyến đã nhập".to_string()
    };
    tpl.bttd_text = if cs.tong_bttd > 0.0 {
        format!("{} m3", so_vn(cs.tong_bttd))
    } else {
        "—".to_string()
    };

    // Bộ lọc theo xe: chỉ giữ lựa chọn nếu xe đó còn trong dữ liệu.
    let ds_loc = danh_sach_xe_loc(&ds, &ds_xe);
    let mut xe = xe_param.clone();
    if !ds_loc.iter().any(|(k, _)| k == &xe) {
        xe.clear();
    }
    tpl.xe = xe.clone();
    tpl.ds_xe_loc = ds_loc
        .iter()
        .map(|(k, n)| LuaChon {
            gia_tri: k.clone(),
            nhan: n.clone(),
            chon: k == &xe,
        })
        .collect();
    tpl.xe_chon_duoc = ds_loc.len() >= 2;
    tpl.co_loc_xe = !xe.is_empty();
    tpl.href_tai_lai = tao_url_chuyen(tab, &xe, &tu_khoa, None);
    tpl.href_xuat_excel = tao_url_excel(tab, &xe, &tu_khoa);
    tpl.href_tab_chi_tiet = tao_url_chuyen("chi-tiet", &xe, &tu_khoa, None);
    tpl.href_tab_tai_xe = tao_url_chuyen("tai-xe", "", &tu_khoa, None);
    tpl.href_bo_loc = tao_url_chuyen("chi-tiet", "", &tu_khoa, None);
    tpl.href_xoa_trang = tao_url_chuyen(tab, "", "", None);

    if la_tai_xe {
        let ds_nhom = gom_theo_tai_xe_loc(&ds, &ds_tai_xe, &ds_xe, &tu_khoa);
        if ds_nhom.is_empty() && !tu_khoa.is_empty() {
            tpl.dong_trong_text = format!(
                "Không có tài xế hoặc chuyến nào khớp \"{tu_khoa}\". Bấm Xóa trắng để xem tất cả."
            );
        }
        let mut tong_chuyen: usize = 0;
        let mut tong_khoi_luong = 0.0f64;
        let mut tong_bttd = 0.0f64;
        let mut tong_lon: usize = 0;
        let mut tong_nho: usize = 0;
        let mut tong_km = 0.0f64;
        for g in &ds_nhom {
            tong_chuyen += g.so_chuyen;
            tong_khoi_luong += g.khoi_luong;
            tong_bttd += g.bttd;
            tong_lon += g.lon;
            tong_nho += g.nho;
            tong_km += g.km;
        }
        let mut don_vi_chung = ds_nhom
            .iter()
            .find(|g| !g.don_vi.trim().is_empty())
            .map(|g| g.don_vi.clone())
            .unwrap_or_else(|| "m3".to_string());
        for g in &ds_nhom {
            if !g.don_vi.trim().is_empty() && g.don_vi != don_vi_chung {
                don_vi_chung.clear();
                break;
            }
        }

        tpl.ft_nhan = format!("Tổng {} tài xế", so_vn(ds_nhom.len() as f64));
        tpl.ft_so_chuyen = so_vn(tong_chuyen as f64);
        tpl.ft_lon = so_vn(tong_lon as f64);
        tpl.ft_nho = so_vn(tong_nho as f64);
        tpl.ft_khoi_luong = format!(
            "{}{}",
            so_vn(tong_khoi_luong),
            if don_vi_chung.is_empty() {
                String::new()
            } else {
                format!(" {don_vi_chung}")
            }
        );
        tpl.ft_bttd = so_vn(tong_bttd);
        tpl.ft_km = so_vn(tong_km);

        tpl.ds_tai_xe = ds_nhom.iter().map(dong_tai_xe_view).collect();
        tpl.co_dong = !tpl.ds_tai_xe.is_empty();
        tpl.so_dong_bang = format!("{} dòng", so_vn(tpl.ds_tai_xe.len() as f64));
    } else {
        let chu = tu_khoa.trim().to_lowercase();
        let chung_ta: Vec<&PhieuChuyen> = ds
            .iter()
            .filter(|p| xe.is_empty() || xe_cua_phieu(p, &ds_xe).khoa == xe)
            .filter(|p| chu.is_empty() || khop_phieu_chuyen(p, &ds_tai_xe, &ds_xe, &chu))
            .collect();
        if !xe.is_empty() || !chu.is_empty() {
            tpl.loc_xe_so = format!(
                "{} / {} chuyến",
                so_vn(chung_ta.len() as f64),
                so_vn(ds.len() as f64)
            );
        }
        if chung_ta.is_empty() {
            if !chu.is_empty() {
                tpl.dong_trong_text = format!(
                    "Không có chuyến nào khớp \"{tu_khoa}\". Bấm Xóa trắng để xem tất cả."
                );
            } else if !xe.is_empty() {
                tpl.dong_trong_text =
                    "Xe này chưa có chuyến nào. Bấm \"Bỏ lọc\" để xem tất cả.".to_string();
            }
        }

        let mut tong_khoi_luong = 0.0f64;
        let mut tong_bttd = 0.0f64;
        let mut tong_km = 0.0f64;
        let mut don_vi = "m3".to_string();
        let mut ds_chi_tiet: Vec<DongChiTietView> = Vec::new();

        for p in &chung_ta {
            let m = moc_mot_chuyen(p, &ds_tai_xe, &ds_xe);
            if !m.la_huy {
                tong_khoi_luong += m.luong_xuat;
                if !p.don_vi.trim().is_empty() {
                    don_vi = p.don_vi.clone();
                }
                tong_bttd += m.bttd.unwrap_or(0.0);
                tong_km += m.km.unwrap_or(0.0);
            }
            let (lop_tt, chu_tt) = match p.trang_thai.as_deref() {
                Some("nhap") => ("nhan-trang-thai--nhap", "Nháp".to_string()),
                Some("chot") => ("nhan-trang-thai--chot", "Đã cấp".to_string()),
                Some("huy") => ("nhan-trang-thai--huy", "Đã hủy".to_string()),
                _ => (
                    "nhan-trang-thai--ngung",
                    trang_thai_chu(p.trang_thai.as_deref()),
                ),
            };
            let so_phieu = if m.so_phieu.trim().is_empty() {
                "—".to_string()
            } else {
                m.so_phieu.clone()
            };
            let chu = |s: &str| -> String {
                if s.trim().is_empty() {
                    "—".to_string()
                } else {
                    s.trim().to_string()
                }
            };
            ds_chi_tiet.push(DongChiTietView {
                id: m.id.clone(),
                ngay_giao: if m.ngay_giao.trim().is_empty() {
                    "—".to_string()
                } else {
                    m.ngay_giao.clone()
                },
                so_phieu: so_phieu.clone(),
                ma_tai_xe: chu(&m.ma_tai_xe),
                tai_xe: chu(&m.tai_xe),
                ma_xe: chu(&m.ma_xe),
                bien_so: chu(&m.bien_so),
                khach_hang: chu(&m.khach_hang),
                cong_trinh: chu(&m.cong_trinh),
                mac: chu(&m.mac),
                luong_xuat: format!("{} {}", so_vn(m.luong_xuat), m.don_vi),
                bttd: m.bttd.map(so_vn).unwrap_or_else(|| "—".to_string()),
                loai_chuyen: chu(&m.loai_chuyen),
                km: m.km.map(so_vn).unwrap_or_else(|| "—".to_string()),
                gio_chuyen: chu(&m.gio_chuyen),
                trang_thai_text: chu_tt,
                trang_thai_class: lop_tt.to_string(),
                in_href: format!("/in-phieu?id={}", ma_hoa_url(&m.id)),
                xoa_xac_nhan: format!(
                    "Xóa phiếu {so_phieu}? Phiếu sẽ bị xóa hẳn khỏi hệ thống và không in lại được. Lịch sử thao tác vẫn giữ bản ghi cũ. Không thể hoàn tác."
                ),
                da_huy: m.la_huy,
            });
        }

        tpl.chi_tiet_tong_khoi_luong = format!("{} {}", so_vn(tong_khoi_luong), don_vi);
        tpl.chi_tiet_tong_bttd = so_vn(tong_bttd);
        tpl.chi_tiet_tong_km = so_vn(tong_km);
        tpl.co_dong = !ds_chi_tiet.is_empty();
        tpl.so_dong_bang = format!("{} dòng", so_vn(ds_chi_tiet.len() as f64));
        tpl.ds_chi_tiet = ds_chi_tiet;
    }

    tpl.co_chon_xoa = !la_tai_xe && quyen.xoa_tat_ca;
    render(tpl)
}

fn dong_tai_xe_view(g: &NhomTaiXe) -> DongTaiXeView {
    let mut ma_xes: Vec<&str> = Vec::new();
    for (_, ma) in &g.xe {
        let t = ma.trim();
        if !t.is_empty() && !ma_xes.contains(&t) {
            ma_xes.push(t);
        }
    }
    let ma_xe = ma_xes.join(", ");
    let bien_so = g
        .xe
        .iter()
        .map(|(bs, _)| bs.as_str())
        .collect::<Vec<_>>()
        .join(", ");
    let don_vi = if g.don_vi.trim().is_empty() {
        "m3"
    } else {
        g.don_vi.trim()
    };
    DongTaiXeView {
        ma: if g.ma.trim().is_empty() {
            "—".to_string()
        } else {
            g.ma.clone()
        },
        ten: g.ten.clone(),
        ma_xe: if ma_xe.is_empty() {
            "—".to_string()
        } else {
            ma_xe
        },
        bien_so: if bien_so.is_empty() {
            "—".to_string()
        } else {
            bien_so
        },
        so_chuyen: so_vn(g.so_chuyen as f64),
        lon: if g.lon > 0 {
            so_vn(g.lon as f64)
        } else {
            String::new()
        },
        nho: if g.nho > 0 {
            so_vn(g.nho as f64)
        } else {
            String::new()
        },
        khoi_luong: format!("{} {}", so_vn(g.khoi_luong), don_vi),
        bttd: if g.bttd > 0.0 {
            so_vn(g.bttd)
        } else {
            "—".to_string()
        },
        km: if g.km > 0.0 {
            so_vn(g.km)
        } else {
            "—".to_string()
        },
    }
}

// =====================================================================
// GET /du-lieu-chuyen/xuat-excel
// =====================================================================

#[derive(Deserialize, Default)]
pub struct XuatChuyenQuery {
    pub tab: Option<String>,
    pub xe: Option<String>,
    pub q: Option<String>,
}

pub async fn xuat_excel_chuyen(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<XuatChuyenQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/du-lieu-chuyen").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.xem_tat_ca_phieu {
        return (StatusCode::FORBIDDEN, "Không có quyền xem dữ liệu chuyến.").into_response();
    }
    let tab = if q.tab.as_deref() == Some("chi-tiet") {
        "chi-tiet"
    } else {
        "tai-xe"
    };
    let la_chi_tiet = tab == "chi-tiet";
    let xe_param: String = q
        .xe
        .as_deref()
        .unwrap_or("")
        .trim()
        .chars()
        .take(100)
        .collect();
    let tu_khoa: String = q
        .q
        .as_deref()
        .unwrap_or("")
        .trim()
        .chars()
        .take(100)
        .collect();
    let chu = tu_khoa.trim().to_lowercase();

    let ds = match repo::ds_chuyen(&st.sb, &phien.access_token).await {
        Ok(d) => d,
        Err(e) => {
            let tb = format!("Không tải được dữ liệu chuyến: {}", e.hien_thi());
            return chuyen_huong(&tao_url_chuyen(
                tab,
                &xe_param,
                &tu_khoa,
                Some((tb.as_str(), "loi")),
            ));
        }
    };
    let ds_tai_xe = repo::ds_tai_xe_chuyen(&st.sb, &phien.access_token)
        .await
        .unwrap_or_default();
    let ds_xe = repo::ds_xe_chuyen(&st.sb, &phien.access_token)
        .await
        .unwrap_or_default();
    let cs = tinh_chi_so_chuyen(&ds);
    let in_luc = format!(
        "Cập nhật lúc {} · {} chuyến (tất cả đơn hàng)",
        gio_hien_tai_vn(),
        so_vn(ds.len() as f64)
    );

    let mut loai_file = "tong-hop-tai-xe";
    let bytes: Result<Vec<u8>, rust_xlsxwriter::XlsxError>;

    if la_chi_tiet {
        loai_file = "chi-tiet";
        let ds_loc = danh_sach_xe_loc(&ds, &ds_xe);
        let mut xe = xe_param.clone();
        let mut loc_nhan = String::new();
        if !xe.is_empty() {
            match ds_loc.iter().find(|(k, _)| k == &xe) {
                Some((_, n)) => loc_nhan = n.clone(),
                None => xe.clear(),
            }
        }
        let chung_ta: Vec<&PhieuChuyen> = ds
            .iter()
            .filter(|p| xe.is_empty() || xe_cua_phieu(p, &ds_xe).khoa == xe)
            .filter(|p| chu.is_empty() || khop_phieu_chuyen(p, &ds_tai_xe, &ds_xe, &chu))
            .collect();
        if chung_ta.is_empty() {
            let tb = if !tu_khoa.is_empty() {
                format!("Không có chuyến nào khớp \"{tu_khoa}\" để xuất.")
            } else if !xe.is_empty() {
                "Xe này chưa có chuyến nào để xuất.".to_string()
            } else {
                "Chưa có chuyến nào để xuất.".to_string()
            };
            return chuyen_huong(&tao_url_chuyen(
                tab,
                &xe_param,
                &tu_khoa,
                Some((tb.as_str(), "loi")),
            ));
        }
        let du_lieu: Vec<ChuyenView> = chung_ta
            .iter()
            .map(|p| moc_mot_chuyen(p, &ds_tai_xe, &ds_xe))
            .collect();
        let cs_xuat = if chu.is_empty() {
            cs
        } else {
            let loc_phieu: Vec<PhieuChuyen> = chung_ta.iter().map(|p| (**p).clone()).collect();
            tinh_chi_so_chuyen(&loc_phieu)
        };
        bytes = tao_excel_chi_tiet(
            &st.cfg.ten_cong_ty,
            &in_luc,
            &du_lieu,
            &loc_nhan,
            &cs_xuat,
        );
    } else {
        let ds_nhom = gom_theo_tai_xe_loc(&ds, &ds_tai_xe, &ds_xe, &tu_khoa);
        if ds_nhom.is_empty() {
            let tb = if !tu_khoa.is_empty() {
                format!("Không có tài xế hoặc chuyến nào khớp \"{tu_khoa}\" để xuất.")
            } else {
                "Chưa có tài xế nào trong danh mục tài xế để xuất.".to_string()
            };
            return chuyen_huong(&tao_url_chuyen(
                tab,
                &xe_param,
                &tu_khoa,
                Some((tb.as_str(), "loi")),
            ));
        }
        let cs_xuat = if chu.is_empty() {
            cs
        } else {
            let loc_phieu: Vec<PhieuChuyen> = ds
                .iter()
                .filter(|p| khop_phieu_chuyen(p, &ds_tai_xe, &ds_xe, &chu))
                .cloned()
                .collect();
            tinh_chi_so_chuyen(&loc_phieu)
        };
        bytes = tao_excel_tai_xe(&st.cfg.ten_cong_ty, &in_luc, &ds_nhom, &cs_xuat);
    }

    let bytes = match bytes {
        Ok(b) => b,
        Err(e) => {
            let tb = format!("Không xuất được file: {e}");
            return chuyen_huong(&tao_url_chuyen(
                tab,
                &xe_param,
                &tu_khoa,
                Some((tb.as_str(), "loi")),
            ));
        }
    };

    let ten_file = format!("du-lieu-chuyen-{loai_file}-{}.xlsx", ma_thoi_gian_vn());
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

// =====================================================================
// POST /du-lieu-chuyen/xoa — quản trị viên xóa chuyến đã chọn
// =====================================================================

#[derive(Deserialize, Debug, Default)]
pub struct FormXoaChuyen {
    #[serde(default)]
    pub tab: String,
    #[serde(default)]
    pub xe: String,
    #[serde(default)]
    pub q: String,
    /// Danh sách id chuyến đã tích (cách nhau dấu phẩy, do JS gom lại).
    #[serde(default)]
    pub ids: String,
    /// Nút xóa từng dòng: id của chuyến cần xóa.
    #[serde(default)]
    pub xoa_mot: String,
}

pub async fn xu_ly_xoa_chuyen(
    State(st): State<St>,
    headers: HeaderMap,
    Form(f): Form<FormXoaChuyen>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/du-lieu-chuyen").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let tab = if f.tab.trim() == "chi-tiet" {
        "chi-tiet"
    } else {
        "tai-xe"
    };
    let xe: String = f.xe.trim().chars().take(100).collect();
    let tu_khoa: String = f.q.trim().chars().take(100).collect();

    if !quyen.xoa_tat_ca {
        let tb = "Chỉ quản trị viên được xóa phiếu.";
        return chuyen_huong(&tao_url_chuyen(tab, &xe, &tu_khoa, Some((tb, "loi"))));
    }

    let mut ds_id: Vec<String> = Vec::new();
    let mot = f.xoa_mot.trim();
    if !mot.is_empty() {
        ds_id.push(mot.to_string());
    } else {
        for phan in f.ids.split(',') {
            let t = phan.trim();
            if !t.is_empty() && !ds_id.iter().any(|x| x == t) {
                ds_id.push(t.to_string());
            }
        }
    }
    ds_id.truncate(500);

    if ds_id.is_empty() {
        return chuyen_huong(&tao_url_chuyen(
            tab,
            &xe,
            &tu_khoa,
            Some(("Chưa chọn chuyến nào để xóa.", "loi")),
        ));
    }

    let mut ok: usize = 0;
    let mut that_bai: usize = 0;
    let mut loi_dau: Option<String> = None;
    for id in &ds_id {
        match repo::xoa_phieu(&st.sb, &phien.access_token, id).await {
            Ok(true) => ok += 1,
            Ok(false) => {
                that_bai += 1;
                if loi_dau.is_none() {
                    loi_dau =
                        Some("Không xóa được phiếu. Có thể bạn không có quyền.".to_string());
                }
            }
            Err(e) => {
                that_bai += 1;
                if loi_dau.is_none() {
                    loi_dau = Some(e.hien_thi());
                }
            }
        }
    }

    if ok > 0 && that_bai == 0 {
        let tb = format!("Đã xóa {ok} chuyến.");
        chuyen_huong(&tao_url_chuyen(
            tab,
            &xe,
            &tu_khoa,
            Some((tb.as_str(), "thanh-cong")),
        ))
    } else if ok > 0 {
        let tb = format!("Đã xóa {ok} chuyến, còn {that_bai} chuyến chưa xóa được.");
        chuyen_huong(&tao_url_chuyen(
            tab,
            &xe,
            &tu_khoa,
            Some((tb.as_str(), "canh-bao")),
        ))
    } else {
        let tb = match loi_dau {
            Some(l) => format!("Không xóa được phiếu: {l}"),
            None => "Không xóa được phiếu.".to_string(),
        };
        chuyen_huong(&tao_url_chuyen(
            tab,
            &xe,
            &tu_khoa,
            Some((tb.as_str(), "loi")),
        ))
    }
}
