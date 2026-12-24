// =====================================================================
// src/handlers/orders.rs
// TRANG ĐƠN HÀNG — lập đơn, cấp hàng cho đơn, sửa / xóa phiếu.
// Bản Rust của don-hang.html + js/trang-don-hang.js (phần máy chủ).
// =====================================================================

use askama::Template;
use axum::extract::{Form, Path, Query, State};
use axum::http::HeaderMap;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::auth::{quyen_cua, Quyen};
use crate::format::*;
use crate::handlers::*;
use crate::ma_mac::{ma_mac_hien_thi, sinh_ma_mac};
use crate::repo::{
    self, CongTrinh, DonHang, KhachHang, MacBeTong, Phieu, TaiDiXe, Xe,
};
use crate::supabase::ApiError;

// =====================================================================
// KIỂU DỮ LIỆU ĐƯA RA TEMPLATE
// =====================================================================

#[derive(Template)]
#[template(path = "don_hang.html")]
pub struct DonHangTemplate {
    pub tieu_de: String,
    pub ten_cong_ty: String,
    pub phien_ban: String,
    pub logo: String,
    pub nguoi_dung: NguoiDungView,
    pub menu: Vec<MenuItem>,
    pub loai: String,
    pub la_chinh: bool,
    pub la_phat_sinh: bool,
    pub ngay_loc: String,
    pub tu_khoa: String,
    pub thong_bao: Option<ThongBaoView>,
    pub khong_co_quyen: bool,
    pub duoc_tao_loai: bool,
    pub nhan_nut_tao: String,
    pub href_them_don: String,
    pub href_dong_form_don: String,
    pub href_tab_chinh: String,
    pub href_tab_phat_sinh: String,
    pub href_tai_lai: String,
    pub href_xoa_trang: String,
    pub hien_khu_tim: bool,
    pub form_don_mo: bool,
    pub form_don: Option<DonFormView>,
    pub ds_don: Vec<DonRowView>,
    pub ds_don_trong: bool,
    pub dong_trong_text: String,
    pub trang_thai_loc: String,
    pub cap_hang: Option<CapHangView>,
    pub json_danh_muc: String,
    pub ma_may: String,
}

pub struct DonFormView {
    pub tieu_de: String,
    pub action: String,
    pub loai: String,
    pub khach_hang_id: String,
    pub cong_trinh: String,
    pub dia_diem: String,
    pub hang_muc: String,
    pub ngay_giao: String,
    pub mac_be_tong_id: String,
    pub ma_mac: String,
    pub do_sut: String,
    pub don_vi: String,
    pub khoi_luong: String,
    pub bttd: String,
    pub nv_giao_nhan: String,
    pub ghi_chu: String,
    pub ds_khach_hang: Vec<LuaChon>,
    pub ds_mac: Vec<LuaChon>,
    pub ds_cong_trinh: Vec<CongTrinhGoiY>,
    pub ds_cap_ben: Vec<LuaChon>,
    pub ds_phu_gia: Vec<LuaChon>,
    pub ds_loai_bom: Vec<LuaChon>,
    pub quay_ve_loai: String,
    pub quay_ve_ngay: String,
    pub quay_ve_q: String,
}

#[derive(Clone)]
pub struct CongTrinhGoiY {
    pub ten: String,
    pub nhan: String,
}

pub struct DonRowView {
    pub so_don: String,
    pub la_phat_sinh: bool,
    pub co_don_goc: bool,
    pub don_goc_so: String,
    pub ngay_giao: String,
    pub khach_hang_ten: String,
    pub cong_trinh_ten: String,
    pub mac_ten: String,
    pub do_sut: String,
    pub khoi_luong: String,
    pub da_huy: bool,
    pub trang_thai_text: String,
    pub trang_thai_class: String,
    pub nguoi_tao_ten: String,
    pub co_the_cap_hang: bool,
    pub cap_hang_href: String,
    pub co_the_sua: bool,
    pub sua_href: String,
    pub co_the_huy: bool,
    pub huy_action: String,
    pub co_the_sao_chep: bool,
    pub sao_chep_action: String,
    pub quay_ve_loai: String,
    pub quay_ve_ngay: String,
    pub quay_ve_q: String,
}

pub struct CapHangView {
    pub so_don: String,
    pub tom_tat: Vec<MucTomTat>,
    pub da_cap_text: String,
    pub ds_phieu: Vec<PhieuRowView>,
    pub co_phieu: bool,
    pub hien_nut_them: bool,
    pub form: Option<PhieuFormView>,
    pub href_them_phieu: String,
    pub href_dong_cap_hang: String,
    pub href_dong_form_phieu: String,
}

pub struct MucTomTat {
    pub nhan: String,
    pub gia_tri: String,
}

pub struct PhieuRowView {
    pub so_phieu: String,
    pub ngay_giao: String,
    pub luong_xuat: String,
    pub so_km: String,
    pub tai_xe_ten: String,
    pub so_xe: String,
    pub trang_thai_text: String,
    pub trang_thai_class: String,
    pub co_the_sua: bool,
    pub sua_href: String,
    pub co_the_sao_chep: bool,
    pub sao_chep_href: String,
    pub in_href: String,
    pub co_the_in_can: bool,
    pub in_can_href: String,
    pub co_the_chup_anh: bool,
    pub chup_anh_href: String,
    pub co_the_xoa: bool,
    pub xoa_action: String,
    pub xoa_xac_nhan: String,
    pub quay_ve_loai: String,
    pub quay_ve_ngay: String,
    pub quay_ve_q: String,
    pub quay_ve_don: String,
}

pub struct PhieuFormView {
    pub tieu_de: String,
    pub action: String,
    pub la_sua: bool,
    pub so_phieu: String,
    pub luong_xuat: String,
    pub niem_chi: String,
    pub so_km: String,
    pub bttd: String,
    pub gio_khoi_hanh: String,
    pub ghi_chu: String,
    pub ds_tai_xe: Vec<LuaChon>,
    pub ds_xe: Vec<LuaChon>,
    pub da_co_chu_ky: bool,
    pub quay_ve_loai: String,
    pub quay_ve_ngay: String,
    pub quay_ve_q: String,
    pub quay_ve_don: String,
}

// =====================================================================
// DANH MỤC VÀ CÁC HÀM TRA CỨU
// =====================================================================

struct DanhMuc {
    khach_hang: Vec<KhachHang>,
    cong_trinh: Vec<CongTrinh>,
    mac: Vec<MacBeTong>,
    tai_xe: Vec<TaiDiXe>,
    xe: Vec<Xe>,
}

async fn tai_danh_muc(st: &St, phien: &Phien) -> Result<DanhMuc, ApiError> {
    let token = phien.access_token.as_str();
    Ok(DanhMuc {
        khach_hang: repo::ds_khach_hang(&st.sb, token).await?,
        cong_trinh: repo::ds_cong_trinh(&st.sb, token).await?,
        mac: repo::ds_mac_be_tong(&st.sb, token).await?,
        tai_xe: repo::ds_tai_di_xe(&st.sb, token).await?,
        xe: repo::ds_xe(&st.sb, token).await?,
    })
}

fn duoc_tao(loai_don: &str, quyen: &Quyen) -> bool {
    if loai_don == "phat_sinh" {
        quyen.tao_don_phat_sinh
    } else {
        quyen.tao_don_chinh
    }
}

fn tim_cong_trinh_theo_ten_va_dia_chi<'a>(
    dm: &'a DanhMuc,
    ten: &str,
    dia_diem: &str,
    so_san: bool,
) -> Option<&'a CongTrinh> {
    let chuan = chuan_hoa_ten(ten);
    if chuan.is_empty() {
        return None;
    }
    let dia_chi = chuan_hoa_ten(dia_diem);
    let cung_ten: Vec<&CongTrinh> = dm
        .cong_trinh
        .iter()
        .filter(|c| chuan_hoa_ten(&c.ten) == chuan)
        .collect();
    if cung_ten.is_empty() {
        return None;
    }
    if !dia_chi.is_empty() {
        for c in &cung_ten {
            if chuan_hoa_ten(c.dia_diem.as_deref().unwrap_or("")) == dia_chi {
                return Some(*c);
            }
        }
    } else {
        for c in &cung_ten {
            if chuan_hoa_ten(c.dia_diem.as_deref().unwrap_or("")).is_empty() {
                return Some(*c);
            }
        }
    }
    if so_san {
        None
    } else {
        Some(cung_ten[0])
    }
}

fn km_cua_cong_trinh(dm: &DanhMuc, don: &DonHang) -> String {
    let ct = don
        .cong_trinh_id
        .as_deref()
        .and_then(|id| dm.cong_trinh.iter().find(|c| c.id == id))
        .or_else(|| {
            tim_cong_trinh_theo_ten_va_dia_chi(dm, &don.cong_trinh_ten, &don.dia_diem, true)
        });
    match ct.and_then(|c| c.so_km) {
        Some(v) if v.is_finite() => so_vn(v),
        _ => String::new(),
    }
}

/// Bảo đảm công trình gõ tay có id trong danh mục, đúng theo địa chỉ —
/// giống damBaoCongTrinh trong js/trang-don-hang.js.
async fn dam_bao_cong_trinh(
    st: &St,
    phien: &Phien,
    dm: &DanhMuc,
    ten: &str,
    khach_hang_id: Option<&str>,
    dia_diem: &str,
) -> Option<String> {
    let ten_sach = ten.trim();
    if ten_sach.is_empty() {
        return None;
    }
    let dia_chi = dia_diem.trim();
    if let Some(ct) = tim_cong_trinh_theo_ten_va_dia_chi(dm, ten_sach, dia_chi, true) {
        let hop = match (&ct.khach_hang_id, khach_hang_id) {
            (Some(a), Some(b)) => a == b,
            _ => true,
        };
        if hop {
            return Some(ct.id.clone());
        }
    }
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.quan_ly_danh_muc {
        return None;
    }
    match repo::tao_cong_trinh(&st.sb, &phien.access_token, ten_sach, khach_hang_id, dia_chi).await
    {
        Ok(ct) => Some(ct.id),
        Err(_) => None,
    }
}

fn tinh_loai_chuyen(cong_suat: &Option<f64>, luong: f64) -> Option<String> {
    if !luong.is_finite() || luong <= 0.0 {
        return None;
    }
    let dt = cong_suat
        .filter(|v| v.is_finite() && *v > 0.0)
        .unwrap_or(10.0);
    let nguong = if dt >= 9.5 {
        6.0
    } else if dt >= 7.5 {
        3.0
    } else {
        dt * 0.6
    };
    Some(if luong >= nguong {
        "lon".to_string()
    } else {
        "nho".to_string()
    })
}

fn chuan_bi_chu_ky(s: &str) -> Option<String> {
    let t = s.trim();
    if t.starts_with("data:image/") && t.len() <= 2_000_000 {
        Some(t.to_string())
    } else {
        None
    }
}

// =====================================================================
// LỰA CHỌN CHO Ô SELECT
// =====================================================================

fn lua_chon_khach_hang(dm: &DanhMuc, chon: &str) -> Vec<LuaChon> {
    dm.khach_hang
        .iter()
        .map(|k| {
            let ten = if k.ten.trim().is_empty() {
                "(chưa đặt tên)".to_string()
            } else {
                k.ten.clone()
            };
            let nhan = if k.active == Some(false) {
                format!("{ten} (ngừng dùng)")
            } else {
                ten
            };
            LuaChon {
                gia_tri: k.id.clone(),
                nhan,
                chon: k.id == chon,
            }
        })
        .collect()
}

fn lua_chon_mac(dm: &DanhMuc, chon: &str) -> Vec<LuaChon> {
    dm.mac
        .iter()
        .map(|m| {
            let ten = if m.ten_mac.trim().is_empty() {
                m.ma_mac.clone()
            } else {
                m.ten_mac.clone()
            };
            let nhan = if m.active == Some(false) {
                format!("{ten} (ngừng dùng)")
            } else {
                ten
            };
            LuaChon {
                gia_tri: m.id.clone(),
                nhan,
                chon: m.id == chon,
            }
        })
        .collect()
}

fn lua_chon_tuy_chon(ds: &[&str], chon: &str) -> Vec<LuaChon> {
    ds.iter()
        .map(|v| LuaChon {
            gia_tri: v.to_string(),
            nhan: v.to_string(),
            chon: *v == chon,
        })
        .collect()
}

fn lua_chon_loai_bom(chon: &str) -> Vec<LuaChon> {
    vec![
        LuaChon {
            gia_tri: "can".to_string(),
            nhan: "Cần".to_string(),
            chon: chon == "can",
        },
        LuaChon {
            gia_tri: "ngang".to_string(),
            nhan: "Ngang".to_string(),
            chon: chon == "ngang",
        },
    ]
}

fn lua_chon_tai_xe(dm: &DanhMuc, chon: &str) -> Vec<LuaChon> {
    dm.tai_xe
        .iter()
        .filter(|t| t.active != Some(false) || t.id == chon)
        .map(|t| {
            let ten = if t.ho_ten.trim().is_empty() {
                "(chưa đặt tên)".to_string()
            } else {
                t.ho_ten.clone()
            };
            LuaChon {
                gia_tri: t.id.clone(),
                nhan: ten,
                chon: t.id == chon,
            }
        })
        .collect()
}

fn lua_chon_xe(dm: &DanhMuc, chon: &str) -> Vec<LuaChon> {
    dm.xe
        .iter()
        .filter(|x| x.active != Some(false) || x.id == chon)
        .map(|x| LuaChon {
            gia_tri: x.id.clone(),
            nhan: x.bien_so.clone(),
            chon: x.id == chon,
        })
        .collect()
}

// =====================================================================
// URL VÀ THAM SỐ QUAY VỀ
// =====================================================================

fn url_don_hang(loai: &str, ngay: &str, q: &str, them: &[(&str, &str)]) -> String {
    let mut phan: Vec<String> = Vec::new();
    phan.push(format!("loai={}", ma_hoa_url(loai)));
    phan.push(format!("ngay={}", ma_hoa_url(ngay)));
    if !q.is_empty() {
        phan.push(format!("q={}", ma_hoa_url(q)));
    }
    for (k, v) in them {
        phan.push(format!("{}={}", k, ma_hoa_url(v)));
    }
    format!("/don-hang?{}", phan.join("&"))
}

#[derive(Clone, Debug, Default)]
struct QuayVe {
    loai: String,
    ngay: String,
    q: String,
    don: String,
}

fn qv_tu(loai: &str, ngay: &str, q: &str, don: &str) -> QuayVe {
    let ngay = ngay.trim();
    QuayVe {
        loai: if loai.trim() == "phat_sinh" {
            "phat_sinh".to_string()
        } else {
            "chinh".to_string()
        },
        ngay: if ngay.is_empty() || chuoi_ngay_hop_le(ngay) {
            ngay.to_string()
        } else {
            String::new()
        },
        q: q.trim().chars().take(80).collect(),
        don: don.trim().to_string(),
    }
}

fn url_quay_ve(qv: &QuayVe, them: &[(&str, &str)], tb: Option<(&str, &str)>) -> String {
    let mut extra: Vec<(&str, &str)> = them.to_vec();
    if !qv.don.is_empty() {
        extra.push(("don", qv.don.as_str()));
    }
    if let Some((noi_dung, kieu)) = tb {
        extra.push(("tb", noi_dung));
        extra.push(("kieu_tb", kieu));
    }
    url_don_hang(&qv.loai, &qv.ngay, &qv.q, &extra)
}

fn quay_ve_response(qv: &QuayVe, tb: Option<(&str, &str)>) -> Response {
    chuyen_huong(&url_quay_ve(qv, &[], tb))
}

// =====================================================================
// XEM TRANG ĐƠN HÀNG
// =====================================================================

#[derive(Deserialize, Default, Debug)]
pub struct DonHangQuery {
    pub loai: Option<String>,
    pub ngay: Option<String>,
    pub q: Option<String>,
    pub don: Option<String>,
    pub them_don: Option<String>,
    pub sua_don: Option<String>,
    pub phieu: Option<String>,
    pub phieu_sua: Option<String>,
    pub phieu_mau: Option<String>,
    pub tb: Option<String>,
    pub kieu_tb: Option<String>,
}

fn don_row_view(
    don: &DonHang,
    quyen: &Quyen,
    loai_tab: &str,
    ngay_loc: &str,
    tu_khoa: &str,
) -> DonRowView {
    let da_huy = don.trang_thai.as_deref() == Some("huy");
    let la_ps = don.loai == "phat_sinh";
    let con_sua_duoc = !da_huy;

    let so_don = if don.so_don.trim().is_empty() {
        "—".to_string()
    } else {
        don.so_don.clone()
    };
    let khach_hang = if don.khach_hang_ten.trim().is_empty() {
        "—".to_string()
    } else {
        don.khach_hang_ten.clone()
    };
    let cong_trinh = if don.cong_trinh_ten.trim().is_empty() {
        "—".to_string()
    } else {
        don.cong_trinh_ten.clone()
    };
    let mac_ten = if don.mac_be_tong_ten.trim().is_empty() {
        "—".to_string()
    } else {
        don.mac_be_tong_ten.clone()
    };
    let do_sut = if don.do_sut.trim().is_empty() {
        "—".to_string()
    } else {
        don.do_sut.clone()
    };
    let nguoi_tao = if don.nguoi_tao_ten.trim().is_empty() {
        "—".to_string()
    } else {
        don.nguoi_tao_ten.clone()
    };
    let don_vi = if don.don_vi.trim().is_empty() {
        "m3"
    } else {
        don.don_vi.trim()
    };
    let khoi_luong = format!("{} {}", so_vn(don.khoi_luong.unwrap_or(0.0)), don_vi);

    let cap_hang_href = url_don_hang(loai_tab, ngay_loc, tu_khoa, &[("don", don.id.as_str())]);
    let sua_href = url_don_hang(loai_tab, ngay_loc, tu_khoa, &[("sua_don", don.id.as_str())]);

    DonRowView {
        so_don,
        la_phat_sinh: la_ps,
        co_don_goc: la_ps && !don.don_goc_so.trim().is_empty(),
        don_goc_so: don.don_goc_so.clone(),
        ngay_giao: ngay_vn(&don.ngay_giao),
        khach_hang_ten: khach_hang,
        cong_trinh_ten: cong_trinh,
        mac_ten,
        do_sut,
        khoi_luong,
        da_huy,
        trang_thai_text: if da_huy {
            "Đã hủy".to_string()
        } else {
            "Mới".to_string()
        },
        trang_thai_class: if da_huy {
            "nhan-trang-thai--huy".to_string()
        } else {
            "nhan-trang-thai--nhap".to_string()
        },
        nguoi_tao_ten: nguoi_tao,
        co_the_cap_hang: quyen.tao_phieu && !da_huy,
        cap_hang_href: cap_hang_href.clone(),
        co_the_sua: con_sua_duoc && duoc_tao(&don.loai, quyen),
        sua_href,
        co_the_huy: con_sua_duoc && duoc_tao(&don.loai, quyen),
        huy_action: format!("/don-hang/{}/huy", don.id),
        co_the_sao_chep: con_sua_duoc && don.loai == "chinh" && quyen.tao_don_phat_sinh,
        sao_chep_action: format!("/don-hang/{}/sao-chep", don.id),
        quay_ve_loai: loai_tab.to_string(),
        quay_ve_ngay: ngay_loc.to_string(),
        quay_ve_q: tu_khoa.to_string(),
    }
}

fn them_tom_tat(ds: &mut Vec<MucTomTat>, nhan: &str, gia_tri: &str) {
    let t = gia_tri.trim();
    if !t.is_empty() {
        ds.push(MucTomTat {
            nhan: nhan.to_string(),
            gia_tri: t.to_string(),
        });
    }
}

pub async fn trang_don_hang(
    State(st): State<St>,
    headers: HeaderMap,
    Query(q): Query<DonHangQuery>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/don-hang").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let loai = if q.loai.as_deref() == Some("phat_sinh") {
        "phat_sinh".to_string()
    } else {
        "chinh".to_string()
    };
    let la_chinh = loai == "chinh";
    let ngay_loc = match q.ngay.as_deref() {
        None => hom_nay_iso(),
        Some(s) => {
            let s = s.trim();
            if s.is_empty() {
                String::new()
            } else if chuoi_ngay_hop_le(s) {
                s.to_string()
            } else {
                hom_nay_iso()
            }
        }
    };
    let tu_khoa: String = q.q.as_deref().unwrap_or("").trim().chars().take(80).collect();
    let quyen_tao_loai = if la_chinh {
        quyen.tao_don_chinh
    } else {
        quyen.tao_don_phat_sinh
    };

    let href_them_don = url_don_hang(&loai, &ngay_loc, &tu_khoa, &[("them_don", "1")]);
    let href_dong_form_don = url_don_hang(&loai, &ngay_loc, &tu_khoa, &[]);

    let mut tpl = DonHangTemplate {
        tieu_de: "Đơn hàng".to_string(),
        ten_cong_ty: st.cfg.ten_cong_ty.clone(),
        phien_ban: PHIEN_BAN.to_string(),
        logo: format!("/{}", st.cfg.logo_phieu.trim_start_matches('/')),
        nguoi_dung: nguoi_dung_view(&phien),
        menu: menu_theo_quyen(&phien, "/don-hang"),
        loai: loai.clone(),
        la_chinh,
        la_phat_sinh: !la_chinh,
        ngay_loc: ngay_loc.clone(),
        tu_khoa: tu_khoa.clone(),
        thong_bao: thong_bao_tu_query(q.tb.as_deref(), q.kieu_tb.as_deref()),
        khong_co_quyen: !quyen.xem_don_hang,
        duoc_tao_loai: quyen.xem_don_hang && quyen_tao_loai,
        nhan_nut_tao: if la_chinh {
            "Tạo đơn hàng chính".to_string()
        } else {
            "Tạo đơn phát sinh".to_string()
        },
        href_them_don,
        href_dong_form_don: href_dong_form_don.clone(),
        href_tab_chinh: url_don_hang("chinh", &hom_nay_iso(), &tu_khoa, &[]),
        href_tab_phat_sinh: url_don_hang("phat_sinh", &hom_nay_iso(), &tu_khoa, &[]),
        href_tai_lai: url_don_hang(&loai, &ngay_loc, &tu_khoa, &[]),
        href_xoa_trang: url_don_hang(&loai, "", "", &[]),
        hien_khu_tim: false,
        form_don_mo: false,
        form_don: None,
        ds_don: Vec::new(),
        ds_don_trong: true,
        dong_trong_text: "Bạn không có quyền xem đơn hàng.".to_string(),
        trang_thai_loc: String::new(),
        cap_hang: None,
        json_danh_muc: "{}".to_string(),
        ma_may: ma_may_cua(&headers, &st.cfg),
    };

    if !quyen.xem_don_hang {
        return render(tpl);
    }

    let dm = match tai_danh_muc(&st, &phien).await {
        Ok(d) => d,
        Err(e) => {
            tpl.thong_bao = Some(ThongBaoView {
                noi_dung: format!("Không tải được danh mục: {}", e.hien_thi()),
                loai: "loi".to_string(),
            });
            tpl.dong_trong_text = "Không tải được danh sách.".to_string();
            return render(tpl);
        }
    };

    // Dữ liệu cho JavaScript (gợi ý công trình, mác, xe)
    let json_dm = json!({
        "cong_trinh": dm.cong_trinh.iter().filter(|c| c.active != Some(false)).map(|c| json!({
            "ten": c.ten.clone(),
            "dia_diem": c.dia_diem.clone().unwrap_or_default(),
            "so_km": c.so_km,
            "khach_hang_id": c.khach_hang_id.clone(),
        })).collect::<Vec<_>>(),
        "mac": dm.mac.iter().map(|m| json!({
            "id": m.id.clone(),
            "ma_mac": m.ma_mac.clone(),
            "don_vi": m.don_vi.clone(),
        })).collect::<Vec<_>>(),
        "xe": dm.xe.iter().map(|x| json!({
            "id": x.id.clone(),
            "tai_xe_id": x.tai_xe_id.clone(),
        })).collect::<Vec<_>>(),
    });
    tpl.json_danh_muc = json_dm.to_string().replace("</", "<\\/");

    let ds_goi_y_cong_trinh: Vec<CongTrinhGoiY> = dm
        .cong_trinh
        .iter()
        .filter(|c| c.active != Some(false))
        .map(|c| {
            let ten = c.ten.clone();
            let dia_chi = c.dia_diem.clone().unwrap_or_default().trim().to_string();
            let km = c
                .so_km
                .filter(|v| v.is_finite())
                .map(|v| format!("{} km", so_vn(v)))
                .unwrap_or_default();
            let chu = [dia_chi, km]
                .into_iter()
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(" — ");
            let nhan = if chu.is_empty() {
                ten.clone()
            } else {
                format!("{ten} — {chu}")
            };
            CongTrinhGoiY { ten, nhan }
        })
        .collect();

    // Danh sách đơn hàng
    let ngay_filter = if ngay_loc.is_empty() {
        None
    } else {
        Some(ngay_loc.as_str())
    };
    let q_filter = if tu_khoa.is_empty() {
        None
    } else {
        Some(tu_khoa.as_str())
    };
    let ds_don = match repo::ds_don_hang(
        &st.sb,
        &phien.access_token,
        &loai,
        ngay_filter,
        q_filter,
    )
    .await
    {
        Ok(ds) => ds,
        Err(e) => {
            tpl.thong_bao = Some(ThongBaoView {
                noi_dung: format!("Không tải được đơn hàng: {}", e.hien_thi()),
                loai: "loi".to_string(),
            });
            Vec::new()
        }
    };

    let mut phan_loc: Vec<String> = Vec::new();
    if !ngay_loc.is_empty() {
        phan_loc.push(format!("ngày giao {}", ngay_vn(&ngay_loc)));
    }
    if !tu_khoa.is_empty() {
        phan_loc.push(format!("tìm \"{tu_khoa}\""));
    }
    tpl.trang_thai_loc = format!(
        "{}{}",
        if phan_loc.is_empty() {
            String::new()
        } else {
            format!("Đang lọc: {}.", phan_loc.join(", "))
        },
        if ds_don.len() >= 300 {
            " Đang hiện 300 đơn gần nhất."
        } else {
            ""
        }
    );
    tpl.dong_trong_text = if phan_loc.is_empty() {
        "Chưa có đơn nào.".to_string()
    } else {
        format!("Không có đơn nào khớp bộ lọc ({}).", phan_loc.join(", "))
    };
    tpl.ds_don = ds_don
        .iter()
        .map(|don| don_row_view(don, &quyen, &loai, &ngay_loc, &tu_khoa))
        .collect();
    tpl.ds_don_trong = tpl.ds_don.is_empty();

    // ----- Form tạo / sửa đơn hàng -----
    let mut form_don: Option<DonFormView> = None;
    if q.them_don.is_some() && q.sua_don.is_none() && quyen_tao_loai {
        form_don = Some(DonFormView {
            tieu_de: if la_chinh {
                "Tạo đơn hàng chính".to_string()
            } else {
                "Tạo đơn hàng phát sinh".to_string()
            },
            action: "/don-hang/tao".to_string(),
            loai: loai.clone(),
            khach_hang_id: String::new(),
            cong_trinh: String::new(),
            dia_diem: String::new(),
            hang_muc: String::new(),
            ngay_giao: hom_nay_iso(),
            mac_be_tong_id: String::new(),
            ma_mac: String::new(),
            do_sut: String::new(),
            don_vi: "m3".to_string(),
            khoi_luong: String::new(),
            bttd: String::new(),
            nv_giao_nhan: String::new(),
            ghi_chu: String::new(),
            ds_khach_hang: lua_chon_khach_hang(&dm, ""),
            ds_mac: lua_chon_mac(&dm, ""),
            ds_cong_trinh: ds_goi_y_cong_trinh.clone(),
            ds_cap_ben: lua_chon_tuy_chon(&["R3", "R7", "R14", "R28"], ""),
            ds_phu_gia: lua_chon_tuy_chon(
                &["B4", "B6", "B8", "B10", "B12", "W4", "W6", "W8", "W10", "W12"],
                "",
            ),
            ds_loai_bom: lua_chon_loai_bom(""),
            quay_ve_loai: loai.clone(),
            quay_ve_ngay: ngay_loc.clone(),
            quay_ve_q: tu_khoa.clone(),
        });
    } else if let Some(sua_id) = q.sua_don.as_deref().filter(|s| !s.is_empty()) {
        if let Ok(Some(don)) = repo::doc_don_hang(&st.sb, &phien.access_token, sua_id).await {
            let con_sua = don.trang_thai.as_deref() != Some("huy")
                && don.trang_thai.as_deref() != Some("xoa");
            if duoc_tao(&don.loai, &quyen) && con_sua {
                let kh_id = don.khach_hang_id.clone().unwrap_or_default();
                let mac_id = don.mac_be_tong_id.clone().unwrap_or_default();
                let loai_bom = don.loai_bom.clone().unwrap_or_default();
                form_don = Some(DonFormView {
                    tieu_de: format!("Sửa đơn hàng {}", don.so_don),
                    action: format!("/don-hang/{}/sua", don.id),
                    loai: loai.clone(),
                    khach_hang_id: kh_id.clone(),
                    cong_trinh: don.cong_trinh_ten.clone(),
                    dia_diem: don.dia_diem.clone(),
                    hang_muc: don.hang_muc.clone(),
                    ngay_giao: don.ngay_giao.clone(),
                    mac_be_tong_id: mac_id.clone(),
                    ma_mac: don.ma_mac.clone(),
                    do_sut: don.do_sut.clone(),
                    don_vi: if don.don_vi.trim().is_empty() {
                        "m3".to_string()
                    } else {
                        don.don_vi.clone()
                    },
                    khoi_luong: don.khoi_luong.map(so_vn).unwrap_or_default(),
                    bttd: don.bttd.map(so_vn).unwrap_or_default(),
                    nv_giao_nhan: don.nv_giao_nhan.clone(),
                    ghi_chu: don.ghi_chu.clone(),
                    ds_khach_hang: lua_chon_khach_hang(&dm, &kh_id),
                    ds_mac: lua_chon_mac(&dm, &mac_id),
                    ds_cong_trinh: ds_goi_y_cong_trinh.clone(),
                    ds_cap_ben: lua_chon_tuy_chon(&["R3", "R7", "R14", "R28"], &don.cap_ben),
                    ds_phu_gia: lua_chon_tuy_chon(
                        &["B4", "B6", "B8", "B10", "B12", "W4", "W6", "W8", "W10", "W12"],
                        &don.phu_gia,
                    ),
                    ds_loai_bom: lua_chon_loai_bom(&loai_bom),
                    quay_ve_loai: loai.clone(),
                    quay_ve_ngay: ngay_loc.clone(),
                    quay_ve_q: tu_khoa.clone(),
                });
            }
        }
    }
    tpl.form_don_mo = form_don.is_some();
    if tpl.form_don_mo {
        tpl.href_them_don = tpl.href_dong_form_don.clone();
    }
    tpl.form_don = form_don;

    // ----- Khu cấp hàng cho một đơn -----
    if let Some(don_id) = q.don.as_deref().filter(|s| !s.is_empty()) {
        match repo::doc_don_hang(&st.sb, &phien.access_token, don_id).await {
            Ok(Some(don)) => {
                let ds_phieu = repo::ds_phieu_cua_don(&st.sb, &phien.access_token, &don.id)
                    .await
                    .unwrap_or_default();

                let da_cap: f64 = ds_phieu
                    .iter()
                    .filter(|p| p.trang_thai.as_deref() != Some("huy"))
                    .map(|p| p.luong_xuat.unwrap_or(0.0))
                    .sum();
                let don_vi_don = if don.don_vi.trim().is_empty() {
                    "m3".to_string()
                } else {
                    don.don_vi.trim().to_string()
                };
                let da_cap_text = if don.khoi_luong.unwrap_or(0.0) > 0.0 {
                    format!(
                        "— đã cấp {} / {} {}",
                        so_vn(da_cap),
                        so_vn(don.khoi_luong.unwrap_or(0.0)),
                        don_vi_don
                    )
                } else if da_cap > 0.0 {
                    format!("— đã cấp {} {}", so_vn(da_cap), don_vi_don)
                } else {
                    String::new()
                };

                let mut tom_tat: Vec<MucTomTat> = Vec::new();
                them_tom_tat(&mut tom_tat, "Công ty", &don.khach_hang_ten);
                them_tom_tat(&mut tom_tat, "Công trình", &don.cong_trinh_ten);
                them_tom_tat(&mut tom_tat, "Địa chỉ", &don.dia_diem);
                them_tom_tat(&mut tom_tat, "Hạng mục", &don.hang_muc);
                them_tom_tat(&mut tom_tat, "Ngày giao", &ngay_vn(&don.ngay_giao));
                let mac_hien = if don.ma_mac.trim().is_empty() {
                    don.mac_be_tong_ten.clone()
                } else if don.mac_be_tong_ten.trim().is_empty() {
                    don.ma_mac.clone()
                } else {
                    format!("{} — {}", don.ma_mac, don.mac_be_tong_ten)
                };
                them_tom_tat(&mut tom_tat, "Mác", &mac_hien);
                them_tom_tat(
                    &mut tom_tat,
                    "Khối lượng đặt",
                    &format!(
                        "{} {}",
                        so_vn(don.khoi_luong.unwrap_or(0.0)),
                        don_vi_don
                    ),
                );

                let don_da_huy = don.trang_thai.as_deref() == Some("huy");
                let mut ds_p_rows: Vec<PhieuRowView> = Vec::new();
                for p in &ds_phieu {
                    let (tt_text, tt_class) = match p.trang_thai.as_deref() {
                        Some("nhap") => ("Nháp".to_string(), "nhan-trang-thai--nhap".to_string()),
                        Some("chot") => ("Đã cấp".to_string(), "nhan-trang-thai--chot".to_string()),
                        Some("huy") => ("Đã hủy".to_string(), "nhan-trang-thai--huy".to_string()),
                        _ => (
                            p.trang_thai.clone().unwrap_or_default(),
                            "nhan-trang-thai--ngung".to_string(),
                        ),
                    };
                    let da_huy_p = p.trang_thai.as_deref() == Some("huy");
                    let co_the_sua = quyen.tao_phieu
                        && !don_da_huy
                        && (p.trang_thai.as_deref() == Some("nhap") || quyen.sua_phieu_da_chot);
                    let co_the_sao_chep = quyen.tao_phieu && !don_da_huy && !da_huy_p;
                    let so_phieu = if p.so_phieu.trim().is_empty() {
                        "—".to_string()
                    } else {
                        p.so_phieu.clone()
                    };
                    let ngay_giao = if p.ngay_giao.trim().is_empty() {
                        "—".to_string()
                    } else {
                        ngay_vn(&p.ngay_giao)
                    };
                    let don_vi_p = if p.don_vi.trim().is_empty() {
                        "m3"
                    } else {
                        p.don_vi.trim()
                    };
                    let luong_xuat = format!("{} {}", so_vn(p.luong_xuat.unwrap_or(0.0)), don_vi_p);
                    let so_km = p.so_km.map(so_vn).unwrap_or_else(|| "—".to_string());
                    let tai_xe_ten = if p.tai_xe_ten.trim().is_empty() {
                        "—".to_string()
                    } else {
                        p.tai_xe_ten.clone()
                    };
                    let so_xe = if p.so_xe.trim().is_empty() {
                        "—".to_string()
                    } else {
                        p.so_xe.clone()
                    };
                    let sua_href = url_don_hang(
                        &loai,
                        &ngay_loc,
                        &tu_khoa,
                        &[("don", don.id.as_str()), ("phieu_sua", p.id.as_str())],
                    );
                    let sao_chep_href = url_don_hang(
                        &loai,
                        &ngay_loc,
                        &tu_khoa,
                        &[("don", don.id.as_str()), ("phieu_mau", p.id.as_str())],
                    );
                    ds_p_rows.push(PhieuRowView {
                        so_phieu: so_phieu.clone(),
                        ngay_giao,
                        luong_xuat,
                        so_km,
                        tai_xe_ten,
                        so_xe,
                        trang_thai_text: tt_text,
                        trang_thai_class: tt_class,
                        co_the_sua,
                        sua_href,
                        co_the_sao_chep,
                        sao_chep_href,
                        in_href: format!("/in-phieu?id={}", ma_hoa_url(&p.id)),
                        co_the_in_can: p.trang_thai.as_deref() == Some("chot"),
                        in_can_href: format!("/in-can-xe?phieu={}", ma_hoa_url(&p.id)),
                        co_the_chup_anh: !da_huy_p,
                        chup_anh_href: format!(
                            "/in-phieu?id={}&chup=1",
                            ma_hoa_url(&p.id)
                        ),
                        co_the_xoa: quyen.xoa_tat_ca,
                        xoa_action: format!("/phieu/{}/xoa", p.id),
                        xoa_xac_nhan: format!(
                            "Xóa phiếu {so_phieu}? Phiếu sẽ bị xóa hẳn khỏi hệ thống và không in lại được. Lịch sử thao tác vẫn giữ bản ghi cũ. Không thể hoàn tác."
                        ),
                        quay_ve_loai: loai.clone(),
                        quay_ve_ngay: ngay_loc.clone(),
                        quay_ve_q: tu_khoa.clone(),
                        quay_ve_don: don.id.clone(),
                    });
                }

                // ----- Form lập / sửa / sao chép phiếu -----
                let ma_may = ma_may_cua(&headers, &st.cfg);
                let mut form_phieu: Option<PhieuFormView> = None;

                if q.phieu.as_deref() == Some("them") && q.phieu_sua.is_none() && q.phieu_mau.is_none() {
                    if quyen.tao_phieu && !don_da_huy {
                        let so_moi = match repo::so_thu_tu_tiep_theo(
                            &st.sb,
                            &phien.access_token,
                            &ma_may,
                        )
                        .await
                        {
                            Ok(n) => format!("{}{:04}", ma_may, n.max(1)),
                            Err(_) => "—".to_string(),
                        };
                        form_phieu = Some(phieu_form_moi(
                            &don,
                            &dm,
                            &loai,
                            &ngay_loc,
                            &tu_khoa,
                            &so_moi,
                        ));
                    }
                } else if let Some(id) = q.phieu_sua.as_deref().filter(|s| !s.is_empty()) {
                    if let Some(p) = ds_phieu.iter().find(|p| p.id == id) {
                        let cho_phep = quyen.tao_phieu
                            && !don_da_huy
                            && (p.trang_thai.as_deref() == Some("nhap") || quyen.sua_phieu_da_chot);
                        if cho_phep {
                            form_phieu =
                                Some(phieu_form_sua(p, &don, &dm, &loai, &ngay_loc, &tu_khoa));
                        }
                    }
                } else if let Some(id) = q.phieu_mau.as_deref().filter(|s| !s.is_empty()) {
                    if let Some(p) = ds_phieu.iter().find(|p| p.id == id) {
                        if quyen.tao_phieu && !don_da_huy && p.trang_thai.as_deref() != Some("huy") {
                            let so_moi = match repo::so_thu_tu_tiep_theo(
                                &st.sb,
                                &phien.access_token,
                                &ma_may,
                            )
                            .await
                            {
                                Ok(n) => format!("{}{:04}", ma_may, n.max(1)),
                                Err(_) => "—".to_string(),
                            };
                            form_phieu = Some(phieu_form_sao_chep(
                                p,
                                &don,
                                &dm,
                                &loai,
                                &ngay_loc,
                                &tu_khoa,
                                &so_moi,
                            ));
                        }
                    }
                }

                let href_dong_cap_hang = url_don_hang(&loai, &ngay_loc, &tu_khoa, &[]);
                let href_them_phieu = url_don_hang(
                    &loai,
                    &ngay_loc,
                    &tu_khoa,
                    &[("don", don.id.as_str()), ("phieu", "them")],
                );
                let href_dong_form_phieu = url_don_hang(
                    &loai,
                    &ngay_loc,
                    &tu_khoa,
                    &[("don", don.id.as_str())],
                );
                let co_phieu = !ds_p_rows.is_empty();
                let hien_nut_them = form_phieu.is_none();
                tpl.cap_hang = Some(CapHangView {
                    so_don: don.so_don.clone(),
                    tom_tat,
                    da_cap_text,
                    ds_phieu: ds_p_rows,
                    co_phieu,
                    hien_nut_them,
                    form: form_phieu,
                    href_them_phieu,
                    href_dong_cap_hang,
                    href_dong_form_phieu,
                });
            }
            Ok(None) => {}
            Err(e) => {
                tpl.thong_bao = Some(ThongBaoView {
                    noi_dung: format!("Không tải được đơn hàng: {}", e.hien_thi()),
                    loai: "loi".to_string(),
                });
            }
        }
    }
    tpl.hien_khu_tim = tpl.cap_hang.is_none();
    render(tpl)
}

fn phieu_form_moi(
    don: &DonHang,
    dm: &DanhMuc,
    loai: &str,
    ngay_loc: &str,
    tu_khoa: &str,
    so_phieu: &str,
) -> PhieuFormView {
    PhieuFormView {
        tieu_de: format!("Lập phiếu cho đơn {}", don.so_don),
        action: format!("/don-hang/{}/phieu", don.id),
        la_sua: false,
        so_phieu: so_phieu.to_string(),
        luong_xuat: String::new(),
        niem_chi: String::new(),
        so_km: km_cua_cong_trinh(dm, don),
        bttd: don.bttd.map(so_vn).unwrap_or_default(),
        gio_khoi_hanh: String::new(),
        ghi_chu: String::new(),
        ds_tai_xe: lua_chon_tai_xe(dm, ""),
        ds_xe: lua_chon_xe(dm, ""),
        da_co_chu_ky: false,
        quay_ve_loai: loai.to_string(),
        quay_ve_ngay: ngay_loc.to_string(),
        quay_ve_q: tu_khoa.to_string(),
        quay_ve_don: don.id.clone(),
    }
}

fn phieu_form_sua(
    p: &Phieu,
    don: &DonHang,
    dm: &DanhMuc,
    loai: &str,
    ngay_loc: &str,
    tu_khoa: &str,
) -> PhieuFormView {
    let tx_id = p.tai_xe_id.clone().unwrap_or_default();
    let xe_id = p.xe_id.clone().unwrap_or_default();
    let so_km = match p.so_km {
        Some(v) => so_vn(v),
        None => km_cua_cong_trinh(dm, don),
    };
    let bttd = match p.bttd {
        Some(v) => so_vn(v),
        None => don.bttd.map(so_vn).unwrap_or_default(),
    };
    PhieuFormView {
        tieu_de: format!("Sửa phiếu {}", p.so_phieu),
        action: format!("/phieu/{}/sua", p.id),
        la_sua: true,
        so_phieu: p.so_phieu.clone(),
        luong_xuat: p.luong_xuat.map(so_vn).unwrap_or_default(),
        niem_chi: p.niem_chi.clone(),
        so_km,
        bttd,
        gio_khoi_hanh: gio_vn_opt(p.gio_khoi_hanh.as_deref()),
        ghi_chu: p.ghi_chu.clone(),
        ds_tai_xe: lua_chon_tai_xe(dm, &tx_id),
        ds_xe: lua_chon_xe(dm, &xe_id),
        da_co_chu_ky: p.chu_ky_luc.is_some(),
        quay_ve_loai: loai.to_string(),
        quay_ve_ngay: ngay_loc.to_string(),
        quay_ve_q: tu_khoa.to_string(),
        quay_ve_don: don.id.clone(),
    }
}

#[allow(clippy::too_many_arguments)]
fn phieu_form_sao_chep(
    p: &Phieu,
    don: &DonHang,
    dm: &DanhMuc,
    loai: &str,
    ngay_loc: &str,
    tu_khoa: &str,
    so_phieu: &str,
) -> PhieuFormView {
    let tx_id = p.tai_xe_id.clone().unwrap_or_default();
    let xe_id = p.xe_id.clone().unwrap_or_default();
    let so_km = match p.so_km {
        Some(v) => so_vn(v),
        None => km_cua_cong_trinh(dm, don),
    };
    let bttd = match p.bttd {
        Some(v) => so_vn(v),
        None => don.bttd.map(so_vn).unwrap_or_default(),
    };
    PhieuFormView {
        tieu_de: format!("Sao chép phiếu {} để cấp xe tiếp theo", p.so_phieu),
        action: format!("/don-hang/{}/phieu", don.id),
        la_sua: false,
        so_phieu: so_phieu.to_string(),
        // Lượng xuất để trống: mỗi xe thực tế một lượng, người dùng tự nhập.
        luong_xuat: String::new(),
        niem_chi: p.niem_chi.clone(),
        so_km,
        bttd,
        gio_khoi_hanh: String::new(),
        ghi_chu: String::new(),
        ds_tai_xe: lua_chon_tai_xe(dm, &tx_id),
        ds_xe: lua_chon_xe(dm, &xe_id),
        da_co_chu_ky: false,
        quay_ve_loai: loai.to_string(),
        quay_ve_ngay: ngay_loc.to_string(),
        quay_ve_q: tu_khoa.to_string(),
        quay_ve_don: don.id.clone(),
    }
}

// =====================================================================
// LƯU ĐƠN HÀNG
// =====================================================================

#[derive(Deserialize, Debug, Default)]
pub struct FormDon {
    #[serde(default)]
    pub quay_ve_loai: String,
    #[serde(default)]
    pub quay_ve_ngay: String,
    #[serde(default)]
    pub quay_ve_q: String,
    #[serde(default)]
    pub quay_ve_don: String,
    #[serde(default)]
    pub loai: String,
    #[serde(default)]
    pub khach_hang_id: String,
    #[serde(default)]
    pub cong_trinh: String,
    #[serde(default)]
    pub dia_diem: String,
    #[serde(default)]
    pub hang_muc: String,
    #[serde(default)]
    pub ngay_giao: String,
    #[serde(default)]
    pub mac_be_tong_id: String,
    #[serde(default)]
    pub do_sut: String,
    #[serde(default)]
    pub cap_ben: String,
    #[serde(default)]
    pub phu_gia: String,
    #[serde(default)]
    pub don_vi: String,
    #[serde(default)]
    pub khoi_luong: String,
    #[serde(default)]
    pub bttd: String,
    #[serde(default)]
    pub loai_bom: String,
    #[serde(default)]
    pub nv_giao_nhan: String,
    #[serde(default)]
    pub ghi_chu: String,
}

async fn chuan_bi_don(
    st: &St,
    phien: &Phien,
    dm: &DanhMuc,
    f: &FormDon,
) -> Result<Value, String> {
    let kh_id = f.khach_hang_id.trim();
    let kh = dm
        .khach_hang
        .iter()
        .find(|k| k.id == kh_id)
        .ok_or_else(|| "Chọn công ty. Chưa có tên thì tạo ở trang Công ty.".to_string())?;

    let ten_ct = f.cong_trinh.trim();
    if ten_ct.is_empty() {
        return Err("Nhập tên công trình để đơn hàng biết giao cho đâu.".to_string());
    }
    let ngay = f.ngay_giao.trim();
    if !chuoi_ngay_hop_le(ngay) {
        return Err("Chọn ngày giao bê tông.".to_string());
    }
    let khoi_luong = doc_so(&f.khoi_luong)
        .filter(|v| v.is_finite() && *v > 0.0)
        .ok_or_else(|| "Nhập số khối lớn hơn 0, ví dụ 120,5.".to_string())?;

    let mac_id = f.mac_be_tong_id.trim();
    let mac = if mac_id.is_empty() {
        None
    } else {
        dm.mac.iter().find(|m| m.id == mac_id)
    };
    let do_sut = f.do_sut.trim().to_string();
    let cap_ben = f.cap_ben.trim().to_string();
    let phu_gia = f.phu_gia.trim().to_string();
    let ma_mac = match mac {
        Some(m) => {
            let gop = sinh_ma_mac(&m.ma_mac, &do_sut, &cap_ben, &phu_gia);
            if gop.is_empty() {
                m.ma_mac.clone()
            } else {
                gop
            }
        }
        None => sinh_ma_mac("", &do_sut, &cap_ben, &phu_gia),
    };
    let mac_ten = mac.map(|m| m.ten_mac.clone()).unwrap_or_default();
    let don_vi = {
        let nhap = f.don_vi.trim();
        if !nhap.is_empty() {
            nhap.to_string()
        } else if let Some(m) = mac {
            if m.don_vi.trim().is_empty() {
                "m3".to_string()
            } else {
                m.don_vi.trim().to_string()
            }
        } else {
            "m3".to_string()
        }
    };

    let dia_diem = f.dia_diem.trim().to_string();
    let ct_id = dam_bao_cong_trinh(
        st,
        phien,
        dm,
        ten_ct,
        Some(kh.id.as_str()),
        &dia_diem,
    )
    .await;

    let loai_bom = match f.loai_bom.trim() {
        "can" => Some("can"),
        "ngang" => Some("ngang"),
        _ => None,
    };
    let bttd = {
        let s = f.bttd.trim();
        if s.is_empty() {
            None
        } else {
            doc_so(s).filter(|v| v.is_finite() && *v >= 0.0)
        }
    };

    Ok(json!({
        "khach_hang_id": kh.id,
        "khach_hang_ten": kh.ten,
        "cong_trinh_id": ct_id,
        "cong_trinh_ten": ten_ct,
        "dia_diem": dia_diem,
        "hang_muc": f.hang_muc.trim(),
        "ngay_giao": ngay,
        "mac_be_tong_id": if mac_id.is_empty() { None::<String> } else { Some(mac_id.to_string()) },
        "ma_mac": ma_mac,
        "mac_be_tong_ten": mac_ten,
        "do_sut": do_sut,
        "cap_ben": cap_ben,
        "phu_gia": phu_gia,
        "don_vi": don_vi,
        "khoi_luong": khoi_luong,
        "bttd": bttd,
        "loai_bom": loai_bom,
        "nv_giao_nhan": f.nv_giao_nhan.trim(),
        "ghi_chu": f.ghi_chu.trim(),
    }))
}

// POST /don-hang/tao
pub async fn xu_ly_tao_don(
    State(st): State<St>,
    headers: HeaderMap,
    Form(f): Form<FormDon>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/don-hang").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let mut qv = qv_tu(
        &f.quay_ve_loai,
        &f.quay_ve_ngay,
        &f.quay_ve_q,
        &f.quay_ve_don,
    );
    qv.don = String::new();

    let loai = if f.loai.trim() == "phat_sinh" {
        "phat_sinh"
    } else {
        "chinh"
    };
    let duoc = if loai == "phat_sinh" {
        quyen.tao_don_phat_sinh
    } else {
        quyen.tao_don_chinh
    };
    if !duoc {
        let url = url_quay_ve(
            &qv,
            &[("them_don", "1")],
            Some(("Bạn không có quyền lập loại đơn này.", "loi")),
        );
        return chuyen_huong(&url);
    }

    let dm = match tai_danh_muc(&st, &phien).await {
        Ok(d) => d,
        Err(e) => {
            let tb = format!("Không tải được danh mục: {}", e.hien_thi());
            let url = url_quay_ve(&qv, &[("them_don", "1")], Some((tb.as_str(), "loi")));
            return chuyen_huong(&url);
        }
    };

    let mut body = match chuan_bi_don(&st, &phien, &dm, &f).await {
        Ok(b) => b,
        Err(loi) => {
            let url = url_quay_ve(&qv, &[("them_don", "1")], Some((loi.as_str(), "loi")));
            return chuyen_huong(&url);
        }
    };
    if let Value::Object(ref mut m) = body {
        m.insert("loai".to_string(), json!(loai));
    }

    match repo::tao_don_hang(&st.sb, &phien.access_token, &body).await {
        Ok(don) => {
            let tb = format!("Đã tạo đơn {}.", don.so_don);
            quay_ve_response(&qv, Some((tb.as_str(), "thanh-cong")))
        }
        Err(e) => {
            let tb = format!("Không lưu được đơn hàng: {}", e.hien_thi());
            let url = url_quay_ve(&qv, &[("them_don", "1")], Some((tb.as_str(), "loi")));
            chuyen_huong(&url)
        }
    }
}

// POST /don-hang/:id/sua
pub async fn xu_ly_sua_don(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(f): Form<FormDon>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/don-hang").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let mut qv = qv_tu(
        &f.quay_ve_loai,
        &f.quay_ve_ngay,
        &f.quay_ve_q,
        &f.quay_ve_don,
    );
    qv.don = String::new();

    let don = match repo::doc_don_hang(&st.sb, &phien.access_token, &id).await {
        Ok(Some(d)) => d,
        Ok(None) => return quay_ve_response(&qv, Some(("Không tìm thấy đơn hàng.", "loi"))),
        Err(e) => {
            let tb = e.hien_thi();
            return quay_ve_response(&qv, Some((tb.as_str(), "loi")));
        }
    };
    if !duoc_tao(&don.loai, &quyen) {
        return quay_ve_response(
            &qv,
            Some(("Bạn không có quyền sửa đơn hàng này.", "loi")),
        );
    }

    let dm = match tai_danh_muc(&st, &phien).await {
        Ok(d) => d,
        Err(e) => {
            let tb = format!("Không tải được danh mục: {}", e.hien_thi());
            return quay_ve_response(&qv, Some((tb.as_str(), "loi")));
        }
    };

    let body = match chuan_bi_don(&st, &phien, &dm, &f).await {
        Ok(b) => b,
        Err(loi) => {
            let url = url_quay_ve(
                &qv,
                &[("sua_don", id.as_str())],
                Some((loi.as_str(), "loi")),
            );
            return chuyen_huong(&url);
        }
    };

    match repo::sua_don_hang(&st.sb, &phien.access_token, &id, &body).await {
        Ok(Some(d)) => {
            let tb = format!("Đã cập nhật đơn {}.", d.so_don);
            quay_ve_response(&qv, Some((tb.as_str(), "thanh-cong")))
        }
        Ok(None) => quay_ve_response(
            &qv,
            Some(("Không sửa được đơn hàng này (có thể bạn không có quyền).", "loi")),
        ),
        Err(e) => {
            let tb = format!("Không cập nhật được đơn: {}", e.hien_thi());
            quay_ve_response(&qv, Some((tb.as_str(), "loi")))
        }
    }
}

#[derive(Deserialize, Debug, Default)]
pub struct FormHuyDon {
    #[serde(default)]
    pub quay_ve_loai: String,
    #[serde(default)]
    pub quay_ve_ngay: String,
    #[serde(default)]
    pub quay_ve_q: String,
    #[serde(default)]
    pub quay_ve_don: String,
    #[serde(default)]
    pub ly_do: String,
}

// POST /don-hang/:id/huy
pub async fn xu_ly_huy_don(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(f): Form<FormHuyDon>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/don-hang").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let mut qv = qv_tu(
        &f.quay_ve_loai,
        &f.quay_ve_ngay,
        &f.quay_ve_q,
        &f.quay_ve_don,
    );
    // Đơn hủy biến khỏi danh sách làm việc → đóng khu cấp hàng.
    qv.don = String::new();

    let don = match repo::doc_don_hang(&st.sb, &phien.access_token, &id).await {
        Ok(Some(d)) => d,
        Ok(None) => return quay_ve_response(&qv, Some(("Không tìm thấy đơn hàng.", "loi"))),
        Err(e) => {
            let tb = e.hien_thi();
            return quay_ve_response(&qv, Some((tb.as_str(), "loi")));
        }
    };
    if !duoc_tao(&don.loai, &quyen) {
        return quay_ve_response(
            &qv,
            Some(("Bạn không có quyền hủy đơn hàng này.", "loi")),
        );
    }
    let ly = f.ly_do.trim();
    if ly.is_empty() {
        return quay_ve_response(&qv, Some(("Phải nhập lý do hủy để còn truy vết.", "loi")));
    }

    match repo::huy_don_hang(&st.sb, &phien.access_token, &id, ly).await {
        Ok(Some(_)) => {
            let tb = format!("Đã hủy đơn {}.", don.so_don);
            quay_ve_response(&qv, Some((tb.as_str(), "thanh-cong")))
        }
        Ok(None) => quay_ve_response(
            &qv,
            Some(("Không hủy được đơn hàng này (có thể bạn không có quyền).", "loi")),
        ),
        Err(e) => {
            let tb = format!("Không hủy được đơn: {}", e.hien_thi());
            quay_ve_response(&qv, Some((tb.as_str(), "loi")))
        }
    }
}

#[derive(Deserialize, Debug, Default)]
pub struct FormSaoChep {
    #[serde(default)]
    pub quay_ve_loai: String,
    #[serde(default)]
    pub quay_ve_ngay: String,
    #[serde(default)]
    pub quay_ve_q: String,
    #[serde(default)]
    pub quay_ve_don: String,
}

// POST /don-hang/:id/sao-chep — tạo đơn phát sinh từ đơn chính (RPC database)
pub async fn xu_ly_sao_chep(
    State(st): State<St>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Form(f): Form<FormSaoChep>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/don-hang").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let mut qv = qv_tu(
        &f.quay_ve_loai,
        &f.quay_ve_ngay,
        &f.quay_ve_q,
        &f.quay_ve_don,
    );
    qv.don = String::new();

    if !quyen.tao_don_phat_sinh {
        return quay_ve_response(
            &qv,
            Some(("Bạn không có quyền tạo đơn phát sinh.", "loi")),
        );
    }
    let don_goc = repo::doc_don_hang(&st.sb, &phien.access_token, &id)
        .await
        .ok()
        .flatten();
    let so_goc = don_goc.map(|d| d.so_don).unwrap_or_default();

    match repo::sao_chep_don_hang(&st.sb, &phien.access_token, &id).await {
        Ok(v) => {
            let so_moi = v
                .get("so_don")
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .to_string();
            let tb = format!("Đã tạo đơn phát sinh {so_moi} từ đơn {so_goc}.");
            let url = url_don_hang(
                "phat_sinh",
                &hom_nay_iso(),
                "",
                &[("tb", &tb), ("kieu_tb", "thanh-cong")],
            );
            chuyen_huong(&url)
        }
        Err(e) => {
            let tb = format!("Không tạo được đơn phát sinh: {}", e.hien_thi());
            quay_ve_response(&qv, Some((tb.as_str(), "loi")))
        }
    }
}

// =====================================================================
// PHIẾU CẤP HÀNG
// =====================================================================

#[derive(Deserialize, Debug, Default)]
pub struct FormPhieu {
    #[serde(default)]
    pub quay_ve_loai: String,
    #[serde(default)]
    pub quay_ve_ngay: String,
    #[serde(default)]
    pub quay_ve_q: String,
    #[serde(default)]
    pub quay_ve_don: String,
    #[serde(default)]
    pub luong_xuat: String,
    #[serde(default)]
    pub tai_xe_id: String,
    #[serde(default)]
    pub xe_id: String,
    #[serde(default)]
    pub niem_chi: String,
    #[serde(default)]
    pub so_km: String,
    #[serde(default)]
    pub bttd: String,
    #[serde(default)]
    pub gio_khoi_hanh: String,
    #[serde(default)]
    pub ghi_chu: String,
    #[serde(default)]
    pub chu_ky: String,
}

struct DuLieuChuyen {
    luong: f64,
    tai_xe_id: String,
    tai_xe_ten: String,
    xe_id: String,
    so_xe: String,
    niem_chi: String,
    so_km: Option<f64>,
    bttd: Option<f64>,
    loai_chuyen: Option<String>,
    ghi_chu: String,
}

fn doc_du_lieu_chuyen(dm: &DanhMuc, f: &FormPhieu) -> Result<DuLieuChuyen, String> {
    let luong = doc_so(&f.luong_xuat)
        .filter(|v| v.is_finite() && *v > 0.0)
        .ok_or_else(|| "Nhập lượng xuất là số lớn hơn 0. Ví dụ: 7,5".to_string())?;
    let tai_xe_id = f.tai_xe_id.trim();
    let tai_xe = dm
        .tai_xe
        .iter()
        .find(|t| t.id == tai_xe_id)
        .ok_or_else(|| "Chọn tài xế.".to_string())?;
    let xe_id = f.xe_id.trim();
    let xe = dm
        .xe
        .iter()
        .find(|x| x.id == xe_id)
        .ok_or_else(|| "Chọn số xe.".to_string())?;
    let so_km = if f.so_km.trim().is_empty() {
        None
    } else {
        Some(
            doc_so(&f.so_km)
                .filter(|v| v.is_finite() && *v >= 0.0)
                .ok_or_else(|| {
                    "Số km chuyến phải là số, ví dụ 12,5. Để trống nếu không có.".to_string()
                })?,
        )
    };
    let bttd = if f.bttd.trim().is_empty() {
        None
    } else {
        Some(
            doc_so(&f.bttd)
                .filter(|v| v.is_finite() && *v >= 0.0)
                .ok_or_else(|| {
                    "BTTD chuyến phải là số, ví dụ 6,8. Để trống nếu không có.".to_string()
                })?,
        )
    };
    Ok(DuLieuChuyen {
        luong,
        tai_xe_id: tai_xe.id.clone(),
        tai_xe_ten: tai_xe.ho_ten.clone(),
        xe_id: xe.id.clone(),
        so_xe: xe.bien_so.clone(),
        niem_chi: f.niem_chi.trim().to_string(),
        so_km,
        bttd,
        loai_chuyen: tinh_loai_chuyen(&xe.cong_suat_m3, luong),
        ghi_chu: f.ghi_chu.trim().to_string(),
    })
}

fn than_phieu_moi(
    don: &DonHang,
    dm: &DanhMuc,
    f: &FormPhieu,
    ct_id: Option<String>,
    ky_hieu_phieu: &str,
) -> Result<Value, String> {
    let dl = doc_du_lieu_chuyen(dm, f)?;
    let mac = don
        .mac_be_tong_id
        .as_deref()
        .and_then(|id| dm.mac.iter().find(|m| m.id == id));
    let ma_mac = if !don.ma_mac.trim().is_empty() {
        don.ma_mac.clone()
    } else {
        mac.map(|m| m.ma_mac.clone()).unwrap_or_default()
    };
    let mac_ten = if !don.mac_be_tong_ten.trim().is_empty() {
        don.mac_be_tong_ten.clone()
    } else {
        mac.map(|m| m.ten_mac.clone()).unwrap_or_default()
    };
    let don_vi = if !don.don_vi.trim().is_empty() {
        don.don_vi.trim().to_string()
    } else if let Some(m) = mac {
        if m.don_vi.trim().is_empty() {
            "m3".to_string()
        } else {
            m.don_vi.trim().to_string()
        }
    } else {
        "m3".to_string()
    };
    let do_sut = if !don.do_sut.trim().is_empty() {
        don.do_sut.clone()
    } else {
        mac.map(|m| m.do_sut.clone()).unwrap_or_default()
    };
    let chu_ky = chuan_bi_chu_ky(&f.chu_ky);
    let co_chu_ky = chu_ky.is_some();
    let chu_ky_luc = if co_chu_ky {
        Some(chrono::Utc::now().to_rfc3339())
    } else {
        None
    };
    let gio_khoi_hanh = gio_iso_tu_gio(&f.gio_khoi_hanh, &don.ngay_giao);

    Ok(json!({
        "ky_hieu": ky_hieu_phieu,
        "ngay_lap": hom_nay_iso(),
        "so_trang": "1",
        "don_hang_id": don.id,
        "khach_hang_id": don.khach_hang_id,
        "khach_hang_ten": don.khach_hang_ten,
        "cong_trinh_id": ct_id,
        "cong_trinh_ten": don.cong_trinh_ten,
        "dia_diem": don.dia_diem,
        "hang_muc": don.hang_muc,
        "ngay_giao": don.ngay_giao,
        "mac_be_tong_id": don.mac_be_tong_id,
        "ma_mac": ma_mac,
        "mac_be_tong_ten": mac_ten,
        "don_vi": don_vi,
        "do_sut": do_sut,
        "luong_xuat": dl.luong,
        "ghi_chu": dl.ghi_chu,
        "tai_xe_id": dl.tai_xe_id,
        "tai_xe_ten": dl.tai_xe_ten,
        "xe_id": dl.xe_id,
        "so_xe": dl.so_xe,
        "niem_chi": dl.niem_chi,
        "so_km": dl.so_km,
        "bttd": dl.bttd,
        "loai_chuyen": dl.loai_chuyen,
        "loai_bom": don.loai_bom,
        "nv_giao_nhan": don.nv_giao_nhan,
        "gio_khoi_hanh": gio_khoi_hanh,
        "chu_ky_nguoi_dieu_hanh": chu_ky,
        "chu_ky_luc": chu_ky_luc,
        "trang_thai": "chot",
    }))
}

// POST /don-hang/:id/phieu — lập phiếu mới cho đơn
pub async fn xu_ly_tao_phieu(
    State(st): State<St>,
    headers: HeaderMap,
    Path(don_id): Path<String>,
    Form(f): Form<FormPhieu>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/don-hang").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let mut qv = qv_tu(
        &f.quay_ve_loai,
        &f.quay_ve_ngay,
        &f.quay_ve_q,
        &f.quay_ve_don,
    );
    qv.don = don_id.clone();

    if !quyen.tao_phieu {
        return quay_ve_response(
            &qv,
            Some((
                "Bạn không có quyền lập phiếu. Chỉ quản trị viên và điều độ được cấp hàng.",
                "loi",
            )),
        );
    }

    let don = match repo::doc_don_hang(&st.sb, &phien.access_token, &don_id).await {
        Ok(Some(d)) => d,
        Ok(None) => return quay_ve_response(&qv, Some(("Không tìm thấy đơn hàng.", "loi"))),
        Err(e) => {
            let tb = e.hien_thi();
            return quay_ve_response(&qv, Some((tb.as_str(), "loi")));
        }
    };
    if don.trang_thai.as_deref() == Some("huy") {
        return quay_ve_response(&qv, Some(("Đơn này đã hủy, không cấp hàng được.", "loi")));
    }

    let dm = match tai_danh_muc(&st, &phien).await {
        Ok(d) => d,
        Err(e) => {
            let tb = format!("Không tải được danh mục: {}", e.hien_thi());
            return quay_ve_response(&qv, Some((tb.as_str(), "loi")));
        }
    };

    let ct_id = dam_bao_cong_trinh(
        &st,
        &phien,
        &dm,
        &don.cong_trinh_ten,
        don.khach_hang_id.as_deref(),
        &don.dia_diem,
    )
    .await;

    let du_lieu = match than_phieu_moi(&don, &dm, &f, ct_id, &st.cfg.ky_hieu_phieu) {
        Ok(v) => v,
        Err(loi) => return quay_ve_response(&qv, Some((loi.as_str(), "loi"))),
    };

    let ma_may = ma_may_cua(&headers, &st.cfg);
    let mut so_thu_tu = match repo::so_thu_tu_tiep_theo(&st.sb, &phien.access_token, &ma_may)
        .await
    {
        Ok(n) => n.max(1),
        Err(e) => {
            let tb = format!("Không lấy được số phiếu: {}", e.hien_thi());
            return quay_ve_response(&qv, Some((tb.as_str(), "loi")));
        }
    };

    for _ in 0..50 {
        let so_phieu = format!("{}{:04}", ma_may, so_thu_tu);
        let mut body = du_lieu.clone();
        if let Value::Object(ref mut m) = body {
            m.insert("id".to_string(), json!(uuid::Uuid::new_v4().to_string()));
            m.insert("so_phieu".to_string(), json!(so_phieu));
            m.insert("thiet_bi".to_string(), json!(ma_may));
            m.insert("so_thu_tu".to_string(), json!(so_thu_tu));
        }
        match repo::tao_phieu(&st.sb, &phien.access_token, &body).await {
            Ok(p) => {
                let tb = format!("Đã lưu phiếu {} cho đơn {}.", p.so_phieu, don.so_don);
                return quay_ve_response(&qv, Some((tb.as_str(), "thanh-cong")));
            }
            Err(e) if e.code == "23505" => {
                so_thu_tu += 1;
                continue;
            }
            Err(e) => {
                let tb = format!("Không lưu được phiếu: {}", e.hien_thi());
                return quay_ve_response(&qv, Some((tb.as_str(), "loi")));
            }
        }
    }
    quay_ve_response(
        &qv,
        Some(("Không cấp được số phiếu còn trống. Thử lại sau.", "loi")),
    )
}

// POST /phieu/:id/sua — sửa phiếu đã lập
pub async fn xu_ly_sua_phieu(
    State(st): State<St>,
    headers: HeaderMap,
    Path(phieu_id): Path<String>,
    Form(f): Form<FormPhieu>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/don-hang").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let mut qv = qv_tu(
        &f.quay_ve_loai,
        &f.quay_ve_ngay,
        &f.quay_ve_q,
        &f.quay_ve_don,
    );

    let cu = match repo::doc_phieu(&st.sb, &phien.access_token, &phieu_id).await {
        Ok(Some(p)) => p,
        Ok(None) => return quay_ve_response(&qv, Some(("Không tìm thấy phiếu.", "loi"))),
        Err(e) => {
            let tb = e.hien_thi();
            return quay_ve_response(&qv, Some((tb.as_str(), "loi")));
        }
    };
    let don_id = cu.don_hang_id.clone().unwrap_or_default();
    if !don_id.is_empty() {
        qv.don = don_id.clone();
    }

    if !quyen.tao_phieu {
        return quay_ve_response(&qv, Some(("Bạn không có quyền sửa phiếu.", "loi")));
    }
    let don = match repo::doc_don_hang(&st.sb, &phien.access_token, &don_id).await {
        Ok(Some(d)) => d,
        Ok(None) => {
            return quay_ve_response(&qv, Some(("Không tìm thấy đơn hàng của phiếu.", "loi")))
        }
        Err(e) => {
            let tb = e.hien_thi();
            return quay_ve_response(&qv, Some((tb.as_str(), "loi")));
        }
    };
    if don.trang_thai.as_deref() == Some("huy") {
        return quay_ve_response(&qv, Some(("Đơn này đã hủy, không sửa phiếu được.", "loi")));
    }
    if !(cu.trang_thai.as_deref() == Some("nhap") || quyen.sua_phieu_da_chot) {
        return quay_ve_response(
            &qv,
            Some(("Phiếu đã chốt, chỉ quản trị viên được sửa.", "loi")),
        );
    }

    let dm = match tai_danh_muc(&st, &phien).await {
        Ok(d) => d,
        Err(e) => {
            let tb = format!("Không tải được danh mục: {}", e.hien_thi());
            return quay_ve_response(&qv, Some((tb.as_str(), "loi")));
        }
    };

    let dl = match doc_du_lieu_chuyen(&dm, &f) {
        Ok(x) => x,
        Err(loi) => return quay_ve_response(&qv, Some((loi.as_str(), "loi"))),
    };

    let mut body = json!({
        "luong_xuat": dl.luong,
        "ghi_chu": dl.ghi_chu,
        "tai_xe_id": dl.tai_xe_id,
        "tai_xe_ten": dl.tai_xe_ten,
        "xe_id": dl.xe_id,
        "so_xe": dl.so_xe,
        "niem_chi": dl.niem_chi,
        "so_km": dl.so_km,
        "bttd": dl.bttd,
        "loai_chuyen": dl.loai_chuyen,
        "loai_bom": don.loai_bom,
        "nv_giao_nhan": don.nv_giao_nhan,
        "gio_khoi_hanh": gio_iso_tu_gio(&f.gio_khoi_hanh, &don.ngay_giao),
    });
    // Phiếu đã có chữ ký thì giữ nguyên chữ ký cũ; chỉ gắn khi phiếu chưa ký.
    if cu.chu_ky_luc.is_none() {
        if let Some(ck) = chuan_bi_chu_ky(&f.chu_ky) {
            if let Value::Object(ref mut m) = body {
                m.insert(
                    "chu_ky_nguoi_dieu_hanh".to_string(),
                    json!(ck),
                );
                m.insert(
                    "chu_ky_luc".to_string(),
                    json!(chrono::Utc::now().to_rfc3339()),
                );
            }
        }
    }

    let version = cu.version.unwrap_or(1);
    match repo::sua_phieu(&st.sb, &phien.access_token, &phieu_id, version, &body).await {
        Ok(Some(_)) => {
            let tb = format!("Đã cập nhật phiếu {}.", cu.so_phieu);
            quay_ve_response(&qv, Some((tb.as_str(), "thanh-cong")))
        }
        Ok(None) => quay_ve_response(
            &qv,
            Some((
                "Phiếu đã được người khác sửa. Đóng rồi mở lại đơn để lấy dữ liệu mới.",
                "loi",
            )),
        ),
        Err(e) => {
            let tb = format!("Không cập nhật được phiếu: {}", e.hien_thi());
            quay_ve_response(&qv, Some((tb.as_str(), "loi")))
        }
    }
}

#[derive(Deserialize, Debug, Default)]
pub struct FormXoaPhieu {
    #[serde(default)]
    pub quay_ve_loai: String,
    #[serde(default)]
    pub quay_ve_ngay: String,
    #[serde(default)]
    pub quay_ve_q: String,
    #[serde(default)]
    pub quay_ve_don: String,
}

// POST /phieu/:id/xoa — xóa hẳn phiếu (chỉ quản trị viên)
pub async fn xu_ly_xoa_phieu(
    State(st): State<St>,
    headers: HeaderMap,
    Path(phieu_id): Path<String>,
    Form(f): Form<FormXoaPhieu>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/don-hang").await {
        Ok(p) => p,
        Err(r) => return r,
    };
    let quyen = quyen_cua(&phien.vai_tro);
    let mut qv = qv_tu(
        &f.quay_ve_loai,
        &f.quay_ve_ngay,
        &f.quay_ve_q,
        &f.quay_ve_don,
    );

    let cu = repo::doc_phieu(&st.sb, &phien.access_token, &phieu_id)
        .await
        .ok()
        .flatten();
    if let Some(p) = &cu {
        if let Some(don_id) = &p.don_hang_id {
            if !don_id.is_empty() {
                qv.don = don_id.clone();
            }
        }
    }
    let so_phieu = cu
        .as_ref()
        .map(|p| p.so_phieu.clone())
        .unwrap_or_default();

    if !quyen.xoa_tat_ca {
        return quay_ve_response(&qv, Some(("Chỉ quản trị viên được xóa phiếu.", "loi")));
    }

    match repo::xoa_phieu(&st.sb, &phien.access_token, &phieu_id).await {
        Ok(true) => {
            let tb = format!("Đã xóa phiếu {so_phieu}.");
            quay_ve_response(&qv, Some((tb.as_str(), "thanh-cong")))
        }
        Ok(false) => quay_ve_response(
            &qv,
            Some(("Không xóa được phiếu. Có thể bạn không có quyền.", "loi")),
        ),
        Err(e) => {
            let tb = format!("Không xóa được phiếu: {}", e.hien_thi());
            quay_ve_response(&qv, Some((tb.as_str(), "loi")))
        }
    }
}

// Giữ import dùng trong tương lai gần (in phiếu dùng ma_mac_hien_thi ở print.rs).
#[allow(dead_code)]
fn _giu_import_ma_mac(p: &Phieu) -> String {
    ma_mac_hien_thi(&p.ma_mac, &p.do_sut, &p.cap_ben, &p.phu_gia)
}

// =====================================================================
// POST /don-hang/:id/phieu-ngoai-tuyen — nhận phiếu lập lúc mất mạng
// (hàng đợi trên máy gửi lên). Dữ liệu do máy chủ tự dựng lại theo đơn
// và danh mục hiện tại; id phiếu do máy khách sinh để gửi lại không trùng.
// =====================================================================

#[derive(Deserialize, Debug, Default)]
pub struct YeuCauPhieuNgoaiTuyen {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub so_phieu: String,
    #[serde(default)]
    pub thiet_bi: String,
    #[serde(default)]
    pub so_thu_tu: i64,
    #[serde(default)]
    pub luong_xuat: String,
    #[serde(default)]
    pub tai_xe_id: String,
    #[serde(default)]
    pub xe_id: String,
    #[serde(default)]
    pub niem_chi: String,
    #[serde(default)]
    pub so_km: String,
    #[serde(default)]
    pub bttd: String,
    #[serde(default)]
    pub gio_khoi_hanh: String,
    #[serde(default)]
    pub ghi_chu: String,
    #[serde(default)]
    pub chu_ky: String,
}

fn id_hop_le(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn ma_may_hop_le(s: &str) -> bool {
    s.len() == 1 && s.as_bytes()[0].is_ascii_uppercase()
}

pub async fn xu_ly_tao_phieu_ngoai_tuyen(
    State(st): State<St>,
    headers: HeaderMap,
    Path(don_id): Path<String>,
    Json(yc): Json<YeuCauPhieuNgoaiTuyen>,
) -> Response {
    let phien = match xac_thuc(&st, &headers, "/don-hang").await {
        Ok(p) => p,
        Err(_) => {
            return Json(json!({
                "ok": false,
                "ma": "PHIEN",
                "loi": "Phiên đăng nhập đã hết hạn."
            }))
            .into_response();
        }
    };
    let quyen = quyen_cua(&phien.vai_tro);
    if !quyen.tao_phieu {
        return Json(json!({
            "ok": false,
            "ma": "QUYEN",
            "loi": "Bạn không có quyền lập phiếu. Chỉ quản trị viên và điều độ được cấp hàng."
        }))
        .into_response();
    }

    let mut id = yc.id.trim().to_string();
    if id.is_empty() {
        id = uuid::Uuid::new_v4().to_string();
    }
    if !id_hop_le(&id) {
        return Json(json!({
            "ok": false,
            "ma": "DU_LIEU",
            "loi": "Mã phiếu không hợp lệ."
        }))
        .into_response();
    }

    // Đã gửi thành công trước đó (gửi lại sau khi mất mạng): coi là xong.
    if let Ok(Some(cu)) = repo::doc_phieu(&st.sb, &phien.access_token, &id).await {
        return Json(json!({
            "ok": true,
            "id": cu.id,
            "so_phieu": cu.so_phieu,
            "thiet_bi": cu.thiet_bi,
            "so_thu_tu": cu.so_thu_tu.unwrap_or(0),
            "da_co": true
        }))
        .into_response();
    }

    let don = match repo::doc_don_hang(&st.sb, &phien.access_token, &don_id).await {
        Ok(Some(d)) => d,
        Ok(None) => {
            return Json(json!({
                "ok": false,
                "ma": "DON",
                "loi": "Không tìm thấy đơn hàng."
            }))
            .into_response();
        }
        Err(e) => {
            return Json(json!({
                "ok": false,
                "ma": e.code.clone(),
                "loi": e.hien_thi()
            }))
            .into_response();
        }
    };
    if don.trang_thai.as_deref() == Some("huy") {
        return Json(json!({
            "ok": false,
            "ma": "DON",
            "loi": "Đơn này đã hủy, không cấp hàng được."
        }))
        .into_response();
    }

    let dm = match tai_danh_muc(&st, &phien).await {
        Ok(d) => d,
        Err(e) => {
            return Json(json!({
                "ok": false,
                "ma": "MANG",
                "loi": format!("Không tải được danh mục: {}", e.hien_thi())
            }))
            .into_response();
        }
    };

    let ct_id = dam_bao_cong_trinh(
        &st,
        &phien,
        &dm,
        &don.cong_trinh_ten,
        don.khach_hang_id.as_deref(),
        &don.dia_diem,
    )
    .await;

    let form = FormPhieu {
        quay_ve_loai: String::new(),
        quay_ve_ngay: String::new(),
        quay_ve_q: String::new(),
        quay_ve_don: String::new(),
        luong_xuat: yc.luong_xuat.clone(),
        tai_xe_id: yc.tai_xe_id.clone(),
        xe_id: yc.xe_id.clone(),
        niem_chi: yc.niem_chi.clone(),
        so_km: yc.so_km.clone(),
        bttd: yc.bttd.clone(),
        gio_khoi_hanh: yc.gio_khoi_hanh.clone(),
        ghi_chu: yc.ghi_chu.clone(),
        chu_ky: yc.chu_ky.clone(),
    };
    let du_lieu = match than_phieu_moi(&don, &dm, &form, ct_id, &st.cfg.ky_hieu_phieu) {
        Ok(v) => v,
        Err(loi) => {
            return Json(json!({
                "ok": false,
                "ma": "DU_LIEU",
                "loi": loi
            }))
            .into_response();
        }
    };

    let ma_may = if ma_may_hop_le(yc.thiet_bi.trim()) {
        yc.thiet_bi.trim().to_string()
    } else {
        ma_may_cua(&headers, &st.cfg)
    };
    let mut so_thu_tu = if yc.so_thu_tu > 0 {
        yc.so_thu_tu
    } else {
        // Suy từ so_phieu máy khách gửi (nếu có), không thì 1.
        yc.so_phieu
            .trim()
            .strip_prefix(ma_may.as_str())
            .and_then(|s| s.parse::<i64>().ok())
            .filter(|n| *n > 0)
            .unwrap_or(1)
    };

    for _ in 0..20 {
        let so_phieu = format!("{}{:04}", ma_may, so_thu_tu.max(0));
        let mut body = du_lieu.clone();
        if let Value::Object(ref mut m) = body {
            m.insert("id".to_string(), json!(id));
            m.insert("so_phieu".to_string(), json!(so_phieu));
            m.insert("thiet_bi".to_string(), json!(ma_may));
            m.insert("so_thu_tu".to_string(), json!(so_thu_tu));
        }
        match repo::tao_phieu(&st.sb, &phien.access_token, &body).await {
            Ok(p) => {
                return Json(json!({
                    "ok": true,
                    "id": p.id,
                    "so_phieu": p.so_phieu,
                    "thiet_bi": ma_may,
                    "so_thu_tu": so_thu_tu
                }))
                .into_response();
            }
            Err(e) if e.code == "23505" => {
                if let Ok(Some(cu)) = repo::doc_phieu(&st.sb, &phien.access_token, &id).await {
                    return Json(json!({
                        "ok": true,
                        "id": cu.id,
                        "so_phieu": cu.so_phieu,
                        "thiet_bi": cu.thiet_bi,
                        "so_thu_tu": cu.so_thu_tu.unwrap_or(so_thu_tu),
                        "da_co": true
                    }))
                    .into_response();
                }
                // Trùng số phiếu (máy khác đã dùng): nhảy sang số server cho.
                let tiep = repo::so_thu_tu_tiep_theo(&st.sb, &phien.access_token, &ma_may)
                    .await
                    .ok()
                    .map(|n| n.max(1))
                    .unwrap_or(so_thu_tu + 1);
                so_thu_tu = if tiep > so_thu_tu { tiep } else { so_thu_tu + 1 };
                continue;
            }
            Err(e) => {
                return Json(json!({
                    "ok": false,
                    "ma": e.code.clone(),
                    "loi": e.hien_thi()
                }))
                .into_response();
            }
        }
    }

    Json(json!({
        "ok": false,
        "ma": "SO_PHIEU",
        "loi": "Không cấp được số phiếu còn trống. Thử lại sau."
    }))
    .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loai_chuyen_theo_xe_va_luong() {
        assert_eq!(tinh_loai_chuyen(&Some(10.0), 6.0).as_deref(), Some("lon"));
        assert_eq!(tinh_loai_chuyen(&Some(10.0), 5.9).as_deref(), Some("nho"));
        assert_eq!(tinh_loai_chuyen(&Some(8.0), 3.0).as_deref(), Some("lon"));
        assert_eq!(tinh_loai_chuyen(&Some(8.0), 2.9).as_deref(), Some("nho"));
        // Xe chưa khai dung tích: tạm coi là xe 10 m3.
        assert_eq!(tinh_loai_chuyen(&None, 6.0).as_deref(), Some("lon"));
        assert_eq!(tinh_loai_chuyen(&None, 1.0).as_deref(), Some("nho"));
    }

    #[test]
    fn chu_ky_hop_le() {
        assert!(chuan_bi_chu_ky("data:image/png;base64,AAA").is_some());
        assert!(chuan_bi_chu_ky("").is_none());
        assert!(chuan_bi_chu_ky("abc").is_none());
    }
}
