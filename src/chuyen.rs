// =====================================================================
// src/chuyen.rs
// NGHIỆP VỤ TRANG DỮ LIỆU CHUYẾN — bản Rust của js/chuyen-xuat.js:
//   - mỗi chuyến là một phiếu (đọc bảng phieu — cùng nguồn với trang in)
//   - gom theo tài xế, chi tiết chuyến, lọc theo xe
//   - năm thẻ số liệu tổng quan (không tính chuyến đã hủy)
//   - dựng file Excel .xlsx đúng bảng đang xem (dùng rust_xlsxwriter)
// =====================================================================

use std::collections::HashMap;

use rust_xlsxwriter::{Color, Format, FormatAlign, FormatBorder, Workbook};
use serde::Deserialize;

use crate::format::{gio_vn, ngay_vn, so_vn};

// =====================================================================
// DỮ LIỆU ĐỌC TỪ SUPABASE
// =====================================================================

#[derive(Deserialize, Clone, Debug, Default)]
pub struct PhieuChuyen {
    pub id: String,
    #[serde(default)]
    pub so_phieu: String,
    #[serde(default)]
    pub ngay_giao: String,
    #[serde(default)]
    pub khach_hang_ten: String,
    #[serde(default)]
    pub cong_trinh_ten: String,
    #[serde(default)]
    pub hang_muc: String,
    #[serde(default)]
    pub ma_mac: String,
    #[serde(default)]
    pub mac_be_tong_ten: String,
    #[serde(default)]
    pub do_sut: String,
    #[serde(default)]
    pub don_vi: String,
    #[serde(default)]
    pub cap_ben: String,
    #[serde(default)]
    pub phu_gia: String,
    #[serde(default)]
    pub luong_xuat: Option<f64>,
    #[serde(default)]
    pub so_km: Option<f64>,
    #[serde(default)]
    pub bttd: Option<f64>,
    #[serde(default)]
    pub loai_chuyen: Option<String>,
    #[serde(default)]
    pub loai_bom: Option<String>,
    #[serde(default)]
    pub nv_giao_nhan: String,
    #[serde(default)]
    pub cong_trinh_id: Option<String>,
    #[serde(default)]
    pub dia_diem: String,
    #[serde(default)]
    pub ghi_chu: String,
    #[serde(default)]
    pub tai_xe_id: Option<String>,
    #[serde(default)]
    pub tai_xe_ten: String,
    #[serde(default)]
    pub xe_id: Option<String>,
    #[serde(default)]
    pub so_xe: String,
    #[serde(default)]
    pub niem_chi: String,
    #[serde(default)]
    pub gio_khoi_hanh: Option<String>,
    #[serde(default)]
    pub gio_den: Option<String>,
    #[serde(default)]
    pub gio_xa_bom: Option<String>,
    #[serde(default)]
    pub gio_cham_dut: Option<String>,
    #[serde(default)]
    pub trang_thai: Option<String>,
    #[serde(default)]
    pub don_hang_id: Option<String>,
    #[serde(default)]
    pub created_at: Option<String>,
}

#[derive(Deserialize, Clone, Debug, Default)]
pub struct TaiXeChuyen {
    pub id: String,
    #[serde(default)]
    pub ma: String,
    #[serde(default)]
    pub ho_ten: String,
    #[serde(default)]
    pub active: Option<bool>,
}

#[derive(Deserialize, Clone, Debug, Default)]
pub struct XeChuyen {
    pub id: String,
    #[serde(default)]
    pub ma: String,
    #[serde(default)]
    pub bien_so: String,
    #[serde(default)]
    pub active: Option<bool>,
}

// =====================================================================
// XE VÀ TRẠNG THÁI CỦA MỘT PHIẾU
// =====================================================================

pub struct XeCuaPhieu {
    pub ma: String,
    pub bien_so: String,
    /// Khóa lọc: biển số viết thường, gộp khoảng trắng.
    pub khoa: String,
}

/// Xe của một phiếu: tra danh mục qua id; không tra được thì lấy số xe
/// ghi tay trên phiếu.
pub fn xe_cua_phieu(p: &PhieuChuyen, danh_muc_xe: &[XeChuyen]) -> XeCuaPhieu {
    let trong_dm = p
        .xe_id
        .as_deref()
        .filter(|s| !s.is_empty())
        .and_then(|id| danh_muc_xe.iter().find(|x| x.id == id));
    let ma = trong_dm
        .map(|x| x.ma.trim().to_string())
        .unwrap_or_default();
    let bien_tu_dm = trong_dm
        .map(|x| x.bien_so.trim().to_string())
        .unwrap_or_default();
    let bien_so = if !bien_tu_dm.is_empty() {
        bien_tu_dm
    } else {
        p.so_xe.trim().to_string()
    };
    let khoa = bien_so
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase();
    XeCuaPhieu { ma, bien_so, khoa }
}

pub fn loai_chuyen_chu(v: Option<&str>) -> &'static str {
    match v {
        Some("lon") => "Lớn",
        Some("nho") => "Nhỏ",
        _ => "",
    }
}

pub fn trang_thai_chu(trang_thai: Option<&str>) -> String {
    match trang_thai {
        Some("nhap") => "Nháp".to_string(),
        Some("chot") => "Đã cấp".to_string(),
        Some("huy") => "Đã hủy".to_string(),
        Some(khac) => khac.to_string(),
        None => String::new(),
    }
}

/// Gom 4 mốc giờ vào một ô — giống hệt chữ trên bảng Chi tiết chuyến.
pub fn moc_gio_chuyen(p: &PhieuChuyen) -> String {
    let moc: [(&str, Option<&str>); 4] = [
        ("KH", p.gio_khoi_hanh.as_deref()),
        ("Đến", p.gio_den.as_deref()),
        ("Xả bơm", p.gio_xa_bom.as_deref()),
        ("Dứt", p.gio_cham_dut.as_deref()),
    ];
    let mut phan: Vec<String> = Vec::new();
    for (nhan, t) in moc {
        let Some(t) = t else { continue };
        let g = gio_vn(t);
        if !g.is_empty() {
            phan.push(format!("{nhan} {g}"));
        }
    }
    phan.join(" · ")
}

// =====================================================================
// MỘT CHUYẾN ĐÃ CHUẨN HÓA — nguồn cho bảng Chi tiết chuyến và Excel
// =====================================================================

#[derive(Clone, Debug)]
pub struct ChuyenView {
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
    pub luong_xuat: f64,
    pub don_vi: String,
    pub bttd: Option<f64>,
    pub loai_chuyen: String,
    pub km: Option<f64>,
    pub gio_chuyen: String,
    pub trang_thai: String,
    pub la_huy: bool,
}

pub fn moc_mot_chuyen(
    p: &PhieuChuyen,
    tai_xe: &[TaiXeChuyen],
    danh_muc_xe: &[XeChuyen],
) -> ChuyenView {
    let ma_tai_xe = p
        .tai_xe_id
        .as_deref()
        .filter(|s| !s.is_empty())
        .and_then(|id| tai_xe.iter().find(|x| x.id == id))
        .map(|x| x.ma.clone())
        .unwrap_or_default();
    let xe = xe_cua_phieu(p, danh_muc_xe);
    let mac = format!(
        "{}{}",
        if p.ma_mac.trim().is_empty() {
            String::new()
        } else {
            format!("{} — ", p.ma_mac.trim())
        },
        p.mac_be_tong_ten.trim()
    );
    ChuyenView {
        id: p.id.clone(),
        ngay_giao: ngay_vn(&p.ngay_giao),
        so_phieu: p.so_phieu.clone(),
        ma_tai_xe,
        tai_xe: p.tai_xe_ten.clone(),
        ma_xe: xe.ma,
        bien_so: xe.bien_so,
        khach_hang: p.khach_hang_ten.clone(),
        cong_trinh: p.cong_trinh_ten.clone(),
        mac,
        luong_xuat: p.luong_xuat.unwrap_or(0.0),
        don_vi: if p.don_vi.trim().is_empty() {
            "m3".to_string()
        } else {
            p.don_vi.clone()
        },
        bttd: p.bttd,
        loai_chuyen: loai_chuyen_chu(p.loai_chuyen.as_deref()).to_string(),
        km: p.so_km,
        gio_chuyen: moc_gio_chuyen(p),
        trang_thai: trang_thai_chu(p.trang_thai.as_deref()),
        la_huy: p.trang_thai.as_deref() == Some("huy"),
    }
}

// =====================================================================
// NĂM THẺ SỐ LIỆU TỔNG QUAN — không tính chuyến đã hủy
// =====================================================================

#[derive(Clone, Debug, Default)]
pub struct ChiSoChuyen {
    pub so_chuyen: usize,
    pub khoi_luong: f64,
    pub tong_km: f64,
    pub so_khong_km: usize,
    pub tong_bttd: f64,
    pub lon: usize,
    pub nho: usize,
}

pub fn tinh_chi_so_chuyen(dong: &[PhieuChuyen]) -> ChiSoChuyen {
    let mut cs = ChiSoChuyen::default();
    for p in dong {
        if p.trang_thai.as_deref() == Some("huy") {
            continue;
        }
        cs.so_chuyen += 1;
        cs.khoi_luong += p.luong_xuat.unwrap_or(0.0);
        match p.so_km {
            Some(v) => cs.tong_km += v,
            None => cs.so_khong_km += 1,
        }
        cs.tong_bttd += p.bttd.unwrap_or(0.0);
        match p.loai_chuyen.as_deref() {
            Some("lon") => cs.lon += 1,
            Some("nho") => cs.nho += 1,
            _ => {}
        }
    }
    cs
}

fn so_bang(n: f64) -> f64 {
    (n * 100.0).round() / 100.0
}

fn dong_tong_quan(cs: &ChiSoChuyen) -> String {
    let km_phu = if cs.so_khong_km > 0 {
        format!(" ({} chuyến chưa nhập km)", so_vn(cs.so_khong_km as f64))
    } else {
        String::new()
    };
    let bttd = if cs.tong_bttd > 0.0 {
        format!("{} m3", so_vn(cs.tong_bttd))
    } else {
        "—".to_string()
    };
    format!(
        "Tất cả chuyến (không tính đã hủy): {} chuyến · Tổng khối lượng: {} m3 · \
Lớn / Nhỏ: {} / {} · Tổng km: {}{} · BTTD: {}",
        so_vn(cs.so_chuyen as f64),
        so_vn(cs.khoi_luong),
        so_vn(cs.lon as f64),
        so_vn(cs.nho as f64),
        so_vn(cs.tong_km),
        km_phu,
        bttd
    )
}

// =====================================================================
// GOM THEO TÀI XẾ — nguồn cho tab Tổng hợp theo tài xế và Excel
// =====================================================================

#[derive(Clone, Debug, Default)]
pub struct NhomTaiXe {
    pub ma: String,
    pub ten: String,
    /// Các cặp (biển số -> mã xe) theo thứ tự gặp.
    pub xe: Vec<(String, String)>,
    pub don_vi: String,
    pub so_chuyen: usize,
    pub khoi_luong: f64,
    pub bttd: f64,
    pub lon: usize,
    pub nho: usize,
    pub km: f64,
}

pub fn gom_theo_tai_xe(
    dong: &[PhieuChuyen],
    tai_xe: &[TaiXeChuyen],
    danh_muc_xe: &[XeChuyen],
) -> Vec<NhomTaiXe> {
    let mut ds: Vec<NhomTaiXe> = Vec::new();
    let mut vi_tri: HashMap<String, usize> = HashMap::new();

    // Gieo sẵn tất cả tài xế đang dùng để bảng tổng hợp có đủ
    // "tất cả tài xế nhà máy", không chỉ người đã có chuyến.
    for tx in tai_xe {
        if tx.active == Some(false) {
            continue;
        }
        vi_tri.insert(tx.id.clone(), ds.len());
        ds.push(NhomTaiXe {
            ma: tx.ma.clone(),
            ten: if tx.ho_ten.trim().is_empty() {
                "(chưa đặt tên)".to_string()
            } else {
                tx.ho_ten.clone()
            },
            ..Default::default()
        });
    }

    let ma_tai_xe_theo_id: HashMap<&str, &str> = tai_xe
        .iter()
        .map(|x| (x.id.as_str(), x.ma.as_str()))
        .collect();
    let ma_xe_theo_id: HashMap<&str, &str> = danh_muc_xe
        .iter()
        .map(|x| (x.id.as_str(), x.ma.as_str()))
        .collect();
    let ma_xe_theo_bien_so: HashMap<&str, &str> = danh_muc_xe
        .iter()
        .map(|x| (x.bien_so.as_str(), x.ma.as_str()))
        .collect();
    let bien_so_theo_id: HashMap<&str, &str> = danh_muc_xe
        .iter()
        .map(|x| (x.id.as_str(), x.bien_so.as_str()))
        .collect();

    for p in dong {
        if p.trang_thai.as_deref() == Some("huy") {
            continue;
        }

        let khoa = if let Some(id) = p.tai_xe_id.as_deref().filter(|s| !s.is_empty()) {
            id.to_string()
        } else if !p.tai_xe_ten.trim().is_empty() {
            p.tai_xe_ten.clone()
        } else {
            "(chưa ghi)".to_string()
        };

        let idx = match vi_tri.get(&khoa) {
            Some(&i) => i,
            None => {
                let i = ds.len();
                vi_tri.insert(khoa.clone(), i);
                let ma = p
                    .tai_xe_id
                    .as_deref()
                    .filter(|s| !s.is_empty())
                    .and_then(|id| ma_tai_xe_theo_id.get(id).copied())
                    .unwrap_or("")
                    .to_string();
                let ten = if p.tai_xe_ten.trim().is_empty() {
                    "(chưa ghi)".to_string()
                } else {
                    p.tai_xe_ten.clone()
                };
                let don_vi = if p.don_vi.trim().is_empty() {
                    "m3".to_string()
                } else {
                    p.don_vi.clone()
                };
                ds.push(NhomTaiXe {
                    ma,
                    ten,
                    xe: Vec::new(),
                    don_vi,
                    so_chuyen: 0,
                    khoi_luong: 0.0,
                    bttd: 0.0,
                    lon: 0,
                    nho: 0,
                    km: 0.0,
                });
                i
            }
        };
        let g = &mut ds[idx];

        // Mỗi cặp xe là MỘT phần tử (biển số -> mã xe). Biển số lấy từ
        // danh mục theo xe_id; phiếu ghi sẵn so_xe thì tin dữ liệu trên phiếu.
        if !p.xe_id.as_deref().unwrap_or("").is_empty() || !p.so_xe.is_empty() {
            let bs_dm = p
                .xe_id
                .as_deref()
                .and_then(|id| bien_so_theo_id.get(id).copied())
                .unwrap_or("");
            let bs = if bs_dm.is_empty() {
                p.so_xe.clone()
            } else {
                bs_dm.to_string()
            };
            let ma_dm = p
                .xe_id
                .as_deref()
                .and_then(|id| ma_xe_theo_id.get(id).copied())
                .unwrap_or("");
            let ma_theo_bien = ma_xe_theo_bien_so
                .get(if p.so_xe.is_empty() { bs.as_str() } else { p.so_xe.as_str() })
                .copied()
                .unwrap_or("");
            let ma = if ma_dm.is_empty() { ma_theo_bien } else { ma_dm };
            if !bs.is_empty() && !g.xe.iter().any(|(k, _)| k == &bs) {
                g.xe.push((bs, ma.to_string()));
            }
        }
        if g.don_vi.is_empty() && !p.don_vi.trim().is_empty() {
            g.don_vi = p.don_vi.clone();
        }
        g.so_chuyen += 1;
        g.khoi_luong += p.luong_xuat.unwrap_or(0.0);
        if p.loai_chuyen.as_deref() == Some("lon") {
            g.lon += 1;
        }
        if p.loai_chuyen.as_deref() == Some("nho") {
            g.nho += 1;
        }
        g.bttd += p.bttd.unwrap_or(0.0);
        if let Some(km) = p.so_km {
            g.km += km;
        }
    }

    // Sắp xếp: nhiều chuyến trước, rồi khối lượng nhiều hơn, rồi theo tên.
    ds.sort_by(|a, b| {
        b.so_chuyen
            .cmp(&a.so_chuyen)
            .then_with(|| {
                b.khoi_luong
                    .partial_cmp(&a.khoi_luong)
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
            .then_with(|| a.ten.to_lowercase().cmp(&b.ten.to_lowercase()))
    });
    ds
}

/// Phiếu có khớp từ khóa tìm nhanh không: mã / tên tài xế, mã / biển số xe,
/// số phiếu, khách hàng hoặc công trình.
pub fn khop_phieu_chuyen(
    p: &PhieuChuyen,
    tai_xe: &[TaiXeChuyen],
    danh_muc_xe: &[XeChuyen],
    chu: &str,
) -> bool {
    if chu.is_empty() {
        return true;
    }
    let xe = xe_cua_phieu(p, danh_muc_xe);
    let tx = p
        .tai_xe_id
        .as_deref()
        .filter(|s| !s.is_empty())
        .and_then(|id| tai_xe.iter().find(|x| x.id == id));
    let ma_tx = tx.map(|x| x.ma.as_str()).unwrap_or("");
    let ten_tx = tx.map(|x| x.ho_ten.as_str()).unwrap_or("");
    [
        ma_tx,
        ten_tx,
        p.tai_xe_ten.as_str(),
        xe.ma.as_str(),
        xe.bien_so.as_str(),
        p.so_xe.as_str(),
        p.so_phieu.as_str(),
        p.khach_hang_ten.as_str(),
        p.cong_trinh_ten.as_str(),
    ]
    .iter()
    .any(|x| !x.trim().is_empty() && x.to_lowercase().contains(chu))
}

fn khop_nhom_tai_xe(g: &NhomTaiXe, chu: &str) -> bool {
    if chu.is_empty() {
        return true;
    }
    if g.ma.to_lowercase().contains(chu) || g.ten.to_lowercase().contains(chu) {
        return true;
    }
    g.xe.iter()
        .any(|(bs, ma)| bs.to_lowercase().contains(chu) || ma.to_lowercase().contains(chu))
}

/// Bảng Tổng hợp theo tài xế khi có tìm nhanh: chỉ giữ các chuyến khớp từ
/// khóa, gom lại theo tài xế; tài xế chưa có chuyến chỉ hiện nếu chính mã
/// hoặc tên của họ khớp từ khóa.
pub fn gom_theo_tai_xe_loc(
    dong: &[PhieuChuyen],
    tai_xe: &[TaiXeChuyen],
    danh_muc_xe: &[XeChuyen],
    tim_kiem: &str,
) -> Vec<NhomTaiXe> {
    let chu = tim_kiem.trim().to_lowercase();
    if chu.is_empty() {
        return gom_theo_tai_xe(dong, tai_xe, danh_muc_xe);
    }
    let loc: Vec<PhieuChuyen> = dong
        .iter()
        .filter(|p| khop_phieu_chuyen(p, tai_xe, danh_muc_xe, &chu))
        .cloned()
        .collect();
    gom_theo_tai_xe(&loc, tai_xe, danh_muc_xe)
        .into_iter()
        .filter(|g| g.so_chuyen > 0 || khop_nhom_tai_xe(g, &chu))
        .collect()
}

// =====================================================================
// EXCEL — định dạng dùng chung
// =====================================================================

struct DinhDang {
    tieu_de: Format,
    dam: Format,
    dam_nen: Format,
    chu: Format,
    th: Format,
    giua: Format,
    phai: Format,
    tong: Format,
    tong_so: Format,
}

fn dinh_dang() -> DinhDang {
    DinhDang {
        tieu_de: Format::new()
            .set_bold()
            .set_font_size(14)
            .set_align(FormatAlign::Center)
            .set_text_wrap(),
        dam: Format::new().set_bold(),
        dam_nen: Format::new()
            .set_bold()
            .set_background_color(Color::RGB(0xEEEEEE))
            .set_text_wrap(),
        chu: Format::new().set_text_wrap(),
        th: Format::new()
            .set_bold()
            .set_border(FormatBorder::Thin)
            .set_align(FormatAlign::Center)
            .set_text_wrap(),
        giua: Format::new()
            .set_border(FormatBorder::Thin)
            .set_align(FormatAlign::Center)
            .set_text_wrap(),
        phai: Format::new()
            .set_border(FormatBorder::Thin)
            .set_align(FormatAlign::Right)
            .set_text_wrap(),
        tong: Format::new()
            .set_bold()
            .set_border_top(FormatBorder::Thin)
            .set_align(FormatAlign::Center),
        tong_so: Format::new()
            .set_bold()
            .set_border_top(FormatBorder::Thin)
            .set_align(FormatAlign::Right),
    }
}

const COT_XUAT_TAI_XE: [&str; 11] = [
    "STT",
    "Mã tài xế",
    "Tài xế",
    "Mã xe",
    "Biển số xe",
    "Số chuyến",
    "Lớn",
    "Nhỏ",
    "Khối lượng",
    "BTTD (m3)",
    "Tổng km",
];

const COT_XUAT_CHI_TIET: [&str; 16] = [
    "STT",
    "Ngày giao",
    "Số phiếu",
    "Mã tài xế",
    "Tài xế",
    "Mã xe",
    "Biển số xe",
    "Khách hàng",
    "Công trình",
    "Mác",
    "Lượng xuất",
    "BTTD (m3)",
    "Loại chuyến",
    "Km",
    "Giờ chuyến",
    "Trạng thái",
];

/// Danh sách mã xe khác nhau (bỏ rỗng) để ghép thành một ô.
fn ma_xe_gop(g: &NhomTaiXe) -> String {
    let mut ds: Vec<&str> = Vec::new();
    for (_, ma) in &g.xe {
        let t = ma.trim();
        if !t.is_empty() && !ds.contains(&t) {
            ds.push(t);
        }
    }
    ds.join(", ")
}

/// File Excel tab Tổng hợp theo tài xế — đúng các dòng đang thấy.
pub fn tao_excel_tai_xe(
    ten_cong_ty: &str,
    in_luc: &str,
    ds: &[NhomTaiXe],
    cs: &ChiSoChuyen,
) -> Result<Vec<u8>, rust_xlsxwriter::XlsxError> {
    let mut workbook = Workbook::new();
    let ws = workbook.add_worksheet();
    let rong = [6.0, 12.0, 24.0, 12.0, 16.0, 9.0, 7.0, 7.0, 13.0, 11.0, 11.0];
    for (i, w) in rong.iter().enumerate() {
        ws.set_column_width(i as u16, *w)?;
    }
    let dd = dinh_dang();

    let mut tong_chuyen = 0usize;
    let mut tong_khoi_luong = 0.0f64;
    let mut tong_bttd = 0.0f64;
    let mut tong_lon = 0usize;
    let mut tong_nho = 0usize;
    let mut tong_km = 0.0f64;
    for g in ds {
        tong_chuyen += g.so_chuyen;
        tong_khoi_luong += g.khoi_luong;
        tong_bttd += g.bttd;
        tong_lon += g.lon;
        tong_nho += g.nho;
        tong_km += g.km;
    }

    let tong_quan = ChiSoChuyen {
        so_chuyen: tong_chuyen,
        khoi_luong: tong_khoi_luong,
        tong_km,
        so_khong_km: cs.so_khong_km,
        tong_bttd,
        lon: tong_lon,
        nho: tong_nho,
    };

    let mut row: u32 = 0;
    ws.merge_range(row, 0, row, 10, ten_cong_ty, &dd.tieu_de)?;
    row += 1;
    ws.merge_range(
        row,
        0,
        row,
        10,
        "DỮ LIỆU CHUYẾN — TỔNG HỢP THEO TÀI XẾ",
        &dd.tieu_de,
    )?;
    row += 1;
    ws.merge_range(
        row,
        0,
        row,
        10,
        if in_luc.trim().is_empty() {
            "Tất cả đơn hàng"
        } else {
            in_luc
        },
        &dd.dam,
    )?;
    row += 1;
    ws.merge_range(row, 0, row, 10, dong_tong_quan(&tong_quan).as_str(), &dd.dam_nen)?;
    row += 1;

    for (i, t) in COT_XUAT_TAI_XE.iter().enumerate() {
        ws.write_string_with_format(row, i as u16, *t, &dd.th)?;
    }
    row += 1;

    for (i, g) in ds.iter().enumerate() {
        ws.write_number_with_format(row, 0, (i + 1) as f64, &dd.giua)?;
        ws.write_string_with_format(row, 1, g.ma.as_str(), &dd.chu)?;
        ws.write_string_with_format(row, 2, g.ten.as_str(), &dd.chu)?;
        ws.write_string_with_format(row, 3, ma_xe_gop(g).as_str(), &dd.chu)?;
        ws.write_string_with_format(
            row,
            4,
            g.xe.iter()
                .map(|(bs, _)| bs.as_str())
                .collect::<Vec<_>>()
                .join(", ")
                .as_str(),
            &dd.chu,
        )?;
        ws.write_number_with_format(row, 5, so_bang(g.so_chuyen as f64), &dd.phai)?;
        ws.write_number_with_format(row, 6, so_bang(g.lon as f64), &dd.phai)?;
        ws.write_number_with_format(row, 7, so_bang(g.nho as f64), &dd.phai)?;
        ws.write_number_with_format(row, 8, so_bang(g.khoi_luong), &dd.phai)?;
        ws.write_number_with_format(row, 9, so_bang(g.bttd), &dd.phai)?;
        ws.write_number_with_format(row, 10, so_bang(g.km), &dd.phai)?;
        row += 1;
    }

    let nhan_tong = format!("Tổng {} tài xế", so_vn(ds.len() as f64));
    ws.merge_range(row, 0, row, 4, nhan_tong.as_str(), &dd.tong)?;
    ws.write_number_with_format(row, 5, so_bang(tong_chuyen as f64), &dd.tong_so)?;
    ws.write_number_with_format(row, 6, so_bang(tong_lon as f64), &dd.tong_so)?;
    ws.write_number_with_format(row, 7, so_bang(tong_nho as f64), &dd.tong_so)?;
    ws.write_number_with_format(row, 8, so_bang(tong_khoi_luong), &dd.tong_so)?;
    ws.write_number_with_format(row, 9, so_bang(tong_bttd), &dd.tong_so)?;
    ws.write_number_with_format(row, 10, so_bang(tong_km), &dd.tong_so)?;

    workbook.save_to_buffer()
}

/// File Excel tab Chi tiết chuyến — đúng các dòng đang thấy (đã lọc theo
/// xe nếu có). Chuyến đã hủy vẫn có dòng (Trạng thái = Đã hủy) nhưng
/// KHÔNG cộng vào dòng TỔNG CỘNG.
pub fn tao_excel_chi_tiet(
    ten_cong_ty: &str,
    in_luc: &str,
    du_lieu: &[ChuyenView],
    loc_nhan: &str,
    cs: &ChiSoChuyen,
) -> Result<Vec<u8>, rust_xlsxwriter::XlsxError> {
    let mut workbook = Workbook::new();
    let ws = workbook.add_worksheet();
    let rong = [
        6.0, 11.0, 12.0, 11.0, 22.0, 10.0, 14.0, 22.0, 22.0, 24.0, 11.0, 10.0, 10.0, 9.0, 26.0,
        11.0,
    ];
    for (i, w) in rong.iter().enumerate() {
        ws.set_column_width(i as u16, *w)?;
    }
    let dd = dinh_dang();

    let mut tong_khoi_luong = 0.0f64;
    let mut tong_bttd = 0.0f64;
    let mut tong_km = 0.0f64;
    for m in du_lieu {
        if !m.la_huy {
            tong_khoi_luong += m.luong_xuat;
            tong_bttd += m.bttd.unwrap_or(0.0);
            tong_km += m.km.unwrap_or(0.0);
        }
    }

    let mut row: u32 = 0;
    ws.merge_range(row, 0, row, 15, ten_cong_ty, &dd.tieu_de)?;
    row += 1;
    let tieu_de = if loc_nhan.trim().is_empty() {
        "DỮ LIỆU CHUYẾN — CHI TIẾT CHUYẾN".to_string()
    } else {
        format!("DỮ LIỆU CHUYẾN — CHI TIẾT CHUYẾN — LỌC THEO XE: {loc_nhan}")
    };
    ws.merge_range(row, 0, row, 15, tieu_de.as_str(), &dd.tieu_de)?;
    row += 1;
    ws.merge_range(
        row,
        0,
        row,
        15,
        if in_luc.trim().is_empty() {
            "Tất cả đơn hàng"
        } else {
            in_luc
        },
        &dd.dam,
    )?;
    row += 1;
    ws.merge_range(row, 0, row, 15, dong_tong_quan(cs).as_str(), &dd.dam_nen)?;
    row += 1;

    for (i, t) in COT_XUAT_CHI_TIET.iter().enumerate() {
        ws.write_string_with_format(row, i as u16, *t, &dd.th)?;
    }
    row += 1;

    for (i, m) in du_lieu.iter().enumerate() {
        ws.write_number_with_format(row, 0, (i + 1) as f64, &dd.giua)?;
        ws.write_string_with_format(row, 1, m.ngay_giao.as_str(), &dd.chu)?;
        ws.write_string_with_format(row, 2, m.so_phieu.as_str(), &dd.chu)?;
        ws.write_string_with_format(row, 3, m.ma_tai_xe.as_str(), &dd.chu)?;
        ws.write_string_with_format(row, 4, m.tai_xe.as_str(), &dd.chu)?;
        ws.write_string_with_format(row, 5, m.ma_xe.as_str(), &dd.chu)?;
        ws.write_string_with_format(row, 6, m.bien_so.as_str(), &dd.chu)?;
        ws.write_string_with_format(row, 7, m.khach_hang.as_str(), &dd.chu)?;
        ws.write_string_with_format(row, 8, m.cong_trinh.as_str(), &dd.chu)?;
        ws.write_string_with_format(row, 9, m.mac.as_str(), &dd.chu)?;
        ws.write_number_with_format(row, 10, so_bang(m.luong_xuat), &dd.phai)?;
        match m.bttd {
            Some(v) => {
                ws.write_number_with_format(row, 11, so_bang(v), &dd.phai)?;
            }
            None => {
                ws.write_string_with_format(row, 11, "", &dd.phai)?;
            }
        }
        ws.write_string_with_format(row, 12, m.loai_chuyen.as_str(), &dd.giua)?;
        match m.km {
            Some(v) => {
                ws.write_number_with_format(row, 13, so_bang(v), &dd.phai)?;
            }
            None => {
                ws.write_string_with_format(row, 13, "", &dd.phai)?;
            }
        }
        ws.write_string_with_format(row, 14, m.gio_chuyen.as_str(), &dd.chu)?;
        ws.write_string_with_format(row, 15, m.trang_thai.as_str(), &dd.giua)?;
        row += 1;
    }

    let nhan_tong = if loc_nhan.trim().is_empty() {
        "TỔNG CỘNG (không tính đã hủy)"
    } else {
        "TỔNG CỘNG (xe đang lọc, không tính đã hủy)"
    };
    ws.merge_range(row, 0, row, 9, nhan_tong, &dd.tong)?;
    ws.write_number_with_format(row, 10, so_bang(tong_khoi_luong), &dd.tong_so)?;
    ws.write_number_with_format(row, 11, so_bang(tong_bttd), &dd.tong_so)?;
    ws.write_string_with_format(row, 12, "", &dd.tong)?;
    ws.write_number_with_format(row, 13, so_bang(tong_km), &dd.tong_so)?;
    ws.merge_range(row, 14, row, 15, "", &dd.tong)?;

    workbook.save_to_buffer()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tx(id: &str, ma: &str, ten: &str, active: bool) -> TaiXeChuyen {
        TaiXeChuyen {
            id: id.to_string(),
            ma: ma.to_string(),
            ho_ten: ten.to_string(),
            active: Some(active),
        }
    }

    fn xe(id: &str, ma: &str, bien_so: &str) -> XeChuyen {
        XeChuyen {
            id: id.to_string(),
            ma: ma.to_string(),
            bien_so: bien_so.to_string(),
            active: Some(true),
        }
    }

    fn phieu(id: &str, tai_xe_id: Option<&str>, xe_id: Option<&str>, luong: f64, huy: bool) -> PhieuChuyen {
        PhieuChuyen {
            id: id.to_string(),
            so_phieu: format!("A00{}", id),
            ngay_giao: "2026-12-17".to_string(),
            tai_xe_id: tai_xe_id.map(|s| s.to_string()),
            xe_id: xe_id.map(|s| s.to_string()),
            luong_xuat: Some(luong),
            don_vi: "m3".to_string(),
            loai_chuyen: Some(if luong >= 6.0 { "lon" } else { "nho" }.to_string()),
            so_km: Some(10.0),
            bttd: Some(1.0),
            trang_thai: Some(if huy { "huy" } else { "chot" }.to_string()),
            ..Default::default()
        }
    }

    #[test]
    fn gom_theo_tai_xe_du_tai_xe_0_chuyen_va_bo_huy() {
        let ds_tx = vec![
            tx("t1", "TX01", "An", true),
            tx("t2", "TX02", "Binh", true),
            tx("t3", "TX03", "Cu", true),
            tx("t4", "TX04", "Dung", false),
        ];
        let ds_xe = vec![xe("x1", "08", "51N-21308")];
        let ds = vec![
            phieu("1", Some("t1"), Some("x1"), 7.0, false),
            phieu("2", Some("t1"), Some("x1"), 3.0, false),
            phieu("3", Some("t2"), Some("x1"), 5.0, false),
            phieu("4", Some("t1"), Some("x1"), 99.0, true),
        ];
        let nhom = gom_theo_tai_xe(&ds, &ds_tx, &ds_xe);
        // Đủ tài xế đang dùng (kể cả người 0 chuyến), không có tài xế ngừng dùng
        assert_eq!(nhom.len(), 3);
        // Nhiều chuyến trước
        assert_eq!(nhom[0].ten, "An");
        assert_eq!(nhom[0].so_chuyen, 2);
        assert_eq!(nhom[0].khoi_luong, 10.0);
        assert_eq!(nhom[0].lon, 1);
        assert_eq!(nhom[0].nho, 1);
        assert_eq!(nhom[0].xe, vec![("51N-21308".to_string(), "08".to_string())]);
        assert_eq!(nhom[1].ten, "Binh");
        assert_eq!(nhom[2].ten, "Cu");
        assert_eq!(nhom[2].so_chuyen, 0);
    }

    #[test]
    fn chi_so_tong_quan_bo_huy_va_dem_chuyen_chua_nhap_km() {
        let mut p1 = phieu("1", Some("t1"), None, 7.0, false);
        p1.so_km = None;
        let p2 = phieu("2", Some("t1"), None, 3.0, false);
        let p3 = phieu("3", Some("t1"), None, 5.0, true);
        let cs = tinh_chi_so_chuyen(&[p1, p2, p3]);
        assert_eq!(cs.so_chuyen, 2);
        assert_eq!(cs.khoi_luong, 10.0);
        assert_eq!(cs.so_khong_km, 1);
        assert_eq!(cs.tong_km, 10.0);
        assert_eq!(cs.lon, 1);
        assert_eq!(cs.nho, 1);
        assert_eq!(cs.tong_bttd, 2.0);
    }

    #[test]
    fn loc_theo_bien_so_bang_khoa_da_chuan_hoa() {
        let danh_muc = vec![xe("x1", "08", "51N-21308")];
        let p = phieu("1", Some("t1"), Some("x1"), 5.0, false);
        let x = xe_cua_phieu(&p, &danh_muc);
        assert_eq!(x.ma, "08");
        assert_eq!(x.bien_so, "51N-21308");
        assert_eq!(x.khoa, "51n-21308");
    }

    #[test]
    fn tim_nhanh_phieu_va_nhom_tai_xe() {
        let ds_tx = vec![tx("t1", "TX01", "An", true), tx("t2", "TX02", "Binh", true)];
        let ds_xe = vec![xe("x1", "08", "51N-21308")];
        let mut p1 = phieu("1", Some("t1"), Some("x1"), 7.0, false);
        p1.khach_hang_ten = "CTY A".to_string();
        p1.cong_trinh_ten = "CT 1".to_string();
        let mut p2 = phieu("2", Some("t2"), Some("x1"), 5.0, false);
        p2.khach_hang_ten = "CTY B".to_string();
        p2.cong_trinh_ten = "CT 2".to_string();
        let ds = vec![p1, p2];

        assert!(khop_phieu_chuyen(&ds[0], &ds_tx, &ds_xe, "tx01"));
        assert!(khop_phieu_chuyen(&ds[0], &ds_tx, &ds_xe, "a001"));
        assert!(khop_phieu_chuyen(&ds[0], &ds_tx, &ds_xe, "cty a"));
        assert!(!khop_phieu_chuyen(&ds[0], &ds_tx, &ds_xe, "cty b"));

        let nhom = gom_theo_tai_xe_loc(&ds, &ds_tx, &ds_xe, "cty a");
        assert_eq!(nhom.len(), 1);
        assert_eq!(nhom[0].ten, "An");
        assert_eq!(nhom[0].so_chuyen, 1);
        let theo_ten = gom_theo_tai_xe_loc(&ds, &ds_tx, &ds_xe, "binh");
        assert_eq!(theo_ten.len(), 1);
        assert_eq!(theo_ten[0].ten, "Binh");
    }

    #[test]
    fn tao_file_excel_hop_le() {
        let ds_tx = vec![tx("t1", "TX01", "An", true)];
        let ds_xe = vec![xe("x1", "08", "51N-21308")];
        let ds = vec![phieu("1", Some("t1"), Some("x1"), 7.0, false)];
        let nhom = gom_theo_tai_xe(&ds, &ds_tx, &ds_xe);
        let cs = tinh_chi_so_chuyen(&ds);

        let bytes = tao_excel_tai_xe("CÔNG TY THỬ", "Cập nhật lúc 08:00:00", &nhom, &cs)
            .expect("tạo được Excel tổng hợp");
        assert!(bytes.len() > 1000);
        assert_eq!(&bytes[..2], &b"PK"[..]);

        let chuyen: Vec<ChuyenView> = ds
            .iter()
            .map(|p| moc_mot_chuyen(p, &ds_tx, &ds_xe))
            .collect();
        let bytes2 = tao_excel_chi_tiet("CÔNG TY THỬ", "Cập nhật lúc 08:00:00", &chuyen, "", &cs)
            .expect("tạo được Excel chi tiết");
        assert!(bytes2.len() > 1000);
        assert_eq!(&bytes2[..2], &b"PK"[..]);
    }
}
