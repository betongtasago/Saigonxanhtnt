// =====================================================================
// src/bao_cao.rs
// NGHIỆP VỤ BÁO CÁO NGÀY — bản Rust của js/bao-cao-xuat.js và phần
// dựng file Excel của js/trang-bao-cao.js (dùng crate rust_xlsxwriter).
//
// Nguyên tắc: bảng trên màn hình và file Excel dùng CHUNG một hàm gom
// nhóm gom_theo_cong_trinh() — cùng nhóm, cùng thứ tự, cùng tổng, cùng
// bộ lọc Tìm nhanh, cùng bỏ phiếu đã hủy.
// =====================================================================

use std::collections::hash_map::DefaultHasher;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};

use rust_xlsxwriter::{Color, Format, FormatAlign, FormatBorder, Workbook};
use serde::Deserialize;

use crate::format::{gio_phut_vn, gio_vn, ngay_vn};

#[derive(Deserialize, Clone, Debug, Default)]
pub struct PhieuNgay {
    pub id: String,
    #[serde(default)]
    pub so_phieu: String,
    #[serde(default)]
    pub khach_hang_id: Option<String>,
    #[serde(default)]
    pub khach_hang_ten: String,
    #[serde(default)]
    pub cong_trinh_id: Option<String>,
    #[serde(default)]
    pub cong_trinh_ten: String,
    #[serde(default)]
    pub dia_diem: String,
    #[serde(default)]
    pub ma_mac: String,
    #[serde(default)]
    pub mac_be_tong_ten: String,
    #[serde(default)]
    pub do_sut: String,
    #[serde(default)]
    pub hang_muc: String,
    #[serde(default)]
    pub luong_xuat: Option<f64>,
    #[serde(default)]
    pub don_vi: String,
    #[serde(default)]
    pub loai_bom: Option<String>,
    #[serde(default)]
    pub gio_khoi_hanh: Option<String>,
    #[serde(default)]
    pub gio_den: Option<String>,
    #[serde(default)]
    pub gio_xa_bom: Option<String>,
    #[serde(default)]
    pub gio_cham_dut: Option<String>,
    #[serde(default)]
    pub nv_giao_nhan: String,
    #[serde(default)]
    pub tai_xe_ten: String,
    #[serde(default)]
    pub so_xe: String,
    #[serde(default)]
    pub trang_thai: Option<String>,
    #[serde(default)]
    pub created_at: Option<String>,
    #[serde(default)]
    pub updated_at: Option<String>,
}

/// Một dòng của view tổng hợp theo ngày (v_tong_hop_theo_ngay).
#[derive(Deserialize, Clone, Debug, Default)]
pub struct DongNgay {
    #[serde(default)]
    pub ngay_giao: String,
    #[serde(default)]
    pub tong_khoi_luong: Option<f64>,
    #[serde(default)]
    pub so_chuyen: Option<f64>,
}

#[derive(Clone, Debug)]
pub struct NhomBaoCao {
    pub khach_hang_ten: String,
    pub cong_trinh_ten: String,
    pub dia_diem: String,
    pub tong: f64,
    pub don_vi: String,
    pub ma_mac: String,
    pub do_sut: String,
    pub hang_muc: String,
    pub loai_bom: String,
    pub nv_giao_nhan: String,
    pub thoi_gian: String,
    pub thoi_gian_ngay: String,
}

fn binh_thuong(s: &str) -> String {
    s.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn khoa_phan(id: &Option<String>, ten: &str) -> String {
    let chon = match id.as_deref() {
        Some(v) if !v.trim().is_empty() => v,
        _ => ten,
    };
    binh_thuong(chon)
}

pub fn nhan_loai_bom(v: Option<&str>) -> &'static str {
    match v {
        Some("can") => "Cần",
        Some("ngang") => "Ngang",
        _ => "—",
    }
}

/// Mốc thời gian cấp: KH / Đến / Xả / Dứt. Màn hình chỉ hiện giờ (HH:MM),
/// file Excel hiện kèm ngày (dd/MM/yyyy HH:MM).
pub fn moc_thoi_gian(p: &PhieuNgay, co_ngay: bool) -> String {
    let moc: [(&str, Option<&str>); 4] = [
        ("KH", p.gio_khoi_hanh.as_deref()),
        ("Đến", p.gio_den.as_deref()),
        ("Xả", p.gio_xa_bom.as_deref()),
        ("Dứt", p.gio_cham_dut.as_deref()),
    ];
    let mut phan: Vec<String> = Vec::new();
    for (nhan, t) in moc {
        let Some(t) = t else { continue };
        if t.trim().is_empty() {
            continue;
        }
        let g = if co_ngay {
            gio_phut_vn(t)
        } else {
            gio_vn(t)
        };
        if !g.is_empty() {
            phan.push(format!("{nhan} {g}"));
        }
    }
    phan.join(" · ")
}

fn lien_ke(ds: &[String]) -> String {
    let mut chon: Vec<&str> = Vec::new();
    for s in ds {
        let t = s.trim();
        if !t.is_empty() && !chon.contains(&t) {
            chon.push(t);
        }
    }
    if chon.is_empty() {
        return "—".to_string();
    }
    if chon.len() <= 3 {
        chon.join(", ")
    } else {
        format!("{}… ({})", chon[..3].join(", "), chon.len())
    }
}

fn danh_sach_gia_tri<F: Fn(&PhieuNgay) -> String>(ds: &[&PhieuNgay], lay: F) -> Vec<String> {
    ds.iter().map(|p| lay(p)).collect()
}

/// Gom phiếu thành từng nhóm công ty + công trình — nguồn DUY NHẤT cho
/// bảng trên màn hình và file Excel.
///
/// - Bỏ phiếu đã hủy (không hiện, không tính vào tổng).
/// - Lọc theo ô tìm nhanh nếu có.
/// - Sắp nhóm theo tổng khối lượng giảm dần (nhiều sang ít).
/// - Mã mác / độ sụt / hạng mục / loại bơm / NV giao nhận: tối đa 3 giá
///   trị khác nhau, hơn nữa ghi "… (N)".
/// - Thời gian cấp: của phiếu tạo sớm nhất trong nhóm.
///
/// Trả (cac_nhom, tong).
pub fn gom_theo_cong_trinh(ds: &[PhieuNgay], tim_kiem: &str) -> (Vec<NhomBaoCao>, f64) {
    let chu = tim_kiem.trim().to_lowercase();
    let loc: Vec<&PhieuNgay> = ds
        .iter()
        .filter(|p| {
            if chu.is_empty() {
                return true;
            }
            [
                p.khach_hang_ten.as_str(),
                p.cong_trinh_ten.as_str(),
                p.dia_diem.as_str(),
                p.ma_mac.as_str(),
                p.mac_be_tong_ten.as_str(),
                p.do_sut.as_str(),
                p.hang_muc.as_str(),
                p.nv_giao_nhan.as_str(),
                p.tai_xe_ten.as_str(),
                p.so_xe.as_str(),
                p.so_phieu.as_str(),
            ]
            .iter()
            .any(|x| !x.is_empty() && x.to_lowercase().contains(&chu))
        })
        .collect();

    let mut thu_tu: Vec<String> = Vec::new();
    let mut nhom: HashMap<String, Vec<&PhieuNgay>> = HashMap::new();

    for p in loc {
        if p.trang_thai.as_deref() == Some("huy") {
            continue;
        }
        let k = format!(
            "{}|{}",
            khoa_phan(&p.khach_hang_id, &p.khach_hang_ten),
            khoa_phan(&p.cong_trinh_id, &p.cong_trinh_ten)
        );
        if !nhom.contains_key(&k) {
            thu_tu.push(k.clone());
        }
        nhom.entry(k).or_default().push(p);
    }

    let mut tam: Vec<(f64, NhomBaoCao)> = Vec::new();
    for k in &thu_tu {
        let Some(ds_n) = nhom.get(k) else { continue };
        if ds_n.is_empty() {
            continue;
        }
        let p = ds_n[0];
        let tong: f64 = ds_n.iter().map(|x| x.luong_xuat.unwrap_or(0.0)).sum();
        let don_vi = if p.don_vi.trim().is_empty() {
            "m3".to_string()
        } else {
            p.don_vi.clone()
        };

        let dau_tien = ds_n
            .iter()
            .min_by(|a, b| {
                a.created_at
                    .clone()
                    .unwrap_or_default()
                    .cmp(&b.created_at.clone().unwrap_or_default())
            })
            .copied()
            .unwrap_or(p);

        let ma_mac = lien_ke(&danh_sach_gia_tri(ds_n, |x| x.ma_mac.clone()));
        let do_sut = lien_ke(&danh_sach_gia_tri(ds_n, |x| x.do_sut.clone()));
        let hang_muc = lien_ke(&danh_sach_gia_tri(ds_n, |x| x.hang_muc.clone()));
        let nv_giao_nhan = lien_ke(&danh_sach_gia_tri(ds_n, |x| x.nv_giao_nhan.clone()));
        let loai_bom = lien_ke(&danh_sach_gia_tri(ds_n, |x| {
            nhan_loai_bom(x.loai_bom.as_deref()).to_string()
        }));

        let tg = moc_thoi_gian(dau_tien, false);
        let tg_ngay = moc_thoi_gian(dau_tien, true);

        tam.push((
            tong,
            NhomBaoCao {
                khach_hang_ten: p.khach_hang_ten.clone(),
                cong_trinh_ten: p.cong_trinh_ten.clone(),
                dia_diem: p.dia_diem.clone(),
                tong,
                don_vi,
                ma_mac,
                do_sut,
                hang_muc,
                loai_bom,
                nv_giao_nhan,
                thoi_gian: if tg.is_empty() { "—".to_string() } else { tg },
                thoi_gian_ngay: if tg_ngay.is_empty() {
                    "—".to_string()
                } else {
                    tg_ngay
                },
            },
        ));
    }

    // Sắp theo tổng khối lượng giảm dần; bằng nhau thì giữ thứ tự xuất hiện.
    tam.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    let tong: f64 = tam.iter().map(|x| x.0).sum();
    (tam.into_iter().map(|x| x.1).collect(), tong)
}

/// Lũy kế tháng / năm: tổng ngày đang xem + tổng các ngày KHÁC trong
/// bảng tổng hợp theo ngày. Không có bảng (chưa tải được) thì trả đúng
/// tổng ngày — giống thẻ số liệu trên màn hình.
pub fn tinh_luy_ke(ngay: &str, tong_ngay: f64, hang_muc: Option<&[DongNgay]>) -> f64 {
    let Some(ds) = hang_muc else {
        return tong_ngay;
    };
    let mut s = tong_ngay;
    for d in ds {
        if d.ngay_giao == ngay {
            continue;
        }
        s += d.tong_khoi_luong.unwrap_or(0.0);
    }
    s
}

/// "TỔNG CỘNG NGÀY" / thẻ số: số kiểu Excel, làm tròn 2 chữ số.
pub fn so_bang(n: f64) -> f64 {
    (n * 100.0).round() / 100.0
}

/// 'YYYY-MM-DD' -> 'NGÀY dd THÁNG mm NĂM yyyy'.
pub fn ngay_dong(ngay: &str) -> String {
    let phan: Vec<&str> = ngay.split('-').collect();
    if phan.len() != 3 {
        return ngay.to_string();
    }
    format!(
        "NGÀY {} THÁNG {} NĂM {}",
        phan[2].chars().take(2).collect::<String>(),
        phan[1],
        phan[0]
    )
}

/// Dấu vân tay của dữ liệu ngày — dùng cho tự làm mới: có phiếu mới /
/// phiếu sửa / phiếu xóa là dấu vân tay đổi, trang tự tải lại.
pub fn bam_phien_ban(ds: &[PhieuNgay]) -> String {
    let mut h = DefaultHasher::new();
    ds.len().hash(&mut h);
    for p in ds {
        p.id.hash(&mut h);
        p.updated_at.hash(&mut h);
        p.trang_thai.hash(&mut h);
        p.so_phieu.hash(&mut h);
        p.luong_xuat.unwrap_or(0.0).to_bits().hash(&mut h);
    }
    format!("{:x}", h.finish())
}

// =====================================================================
// FILE EXCEL (.xlsx) — mẫu "BÁO CÁO SẢN XUẤT NHÀ MÁY"
//
//   dòng 1-3 : tên công ty, tên báo cáo, NGÀY … (kèm LỌC nếu đang tìm)
//   dòng 4   : 10 cột tiêu đề
//   dòng 5.. : mỗi nhóm công ty / công trình một dòng
//   TỔNG CỘNG NGÀY, LŨY KẾ THÁNG, LŨY KẾ NĂM
//   chữ ký: Người lập báo cáo / Giám đốc
// =====================================================================

const TIEU_DE_MAU: [&str; 10] = [
    "STT",
    "TÊN CÔNG TY",
    "CÔNG TRÌNH / ĐỊA CHỈ NHẬN BÊ TÔNG",
    "MÃ MÁC",
    "ĐỘ SỤT",
    "HẠNG MỤC",
    "KHỐI LƯỢNG (m3)",
    "LOẠI BƠM",
    "THỜI GIAN CẤP",
    "NV GIAO NHẬN",
];

const DO_RONG_COT: [f64; 10] = [6.0, 30.0, 36.0, 10.0, 9.0, 18.0, 13.0, 11.0, 26.0, 20.0];

fn chu_xuat(v: &str) -> &str {
    let t = v.trim();
    if t == "—" {
        ""
    } else {
        t
    }
}

pub struct DuLieuExcel<'a> {
    pub ngay: &'a str,
    pub ten_cong_ty: &'a str,
    pub ten_nguoi_lap: &'a str,
    pub cac_nhom: &'a [NhomBaoCao],
    pub tong_ngay: f64,
    pub luy_ke_thang: f64,
    pub luy_ke_nam: f64,
    pub tu_khoa: &'a str,
}

/// Dựng file .xlsx từ đúng dữ liệu bảng đang xem. Trả về byte của file.
pub fn tao_excel_bao_cao(dl: &DuLieuExcel) -> Result<Vec<u8>, rust_xlsxwriter::XlsxError> {
    let mut workbook = Workbook::new();
    let ws = workbook.add_worksheet();

    for (i, w) in DO_RONG_COT.iter().enumerate() {
        ws.set_column_width(i as u16, *w)?;
    }

    let f_tieu_de = Format::new()
        .set_bold()
        .set_font_size(14)
        .set_align(FormatAlign::Center)
        .set_text_wrap();
    let f_dam = Format::new().set_bold();
    let f_dam_nen = Format::new()
        .set_bold()
        .set_background_color(Color::RGB(0xEEEEEE))
        .set_text_wrap();
    let f_chu = Format::new().set_text_wrap();
    let f_th = Format::new()
        .set_bold()
        .set_border(FormatBorder::Thin)
        .set_align(FormatAlign::Center)
        .set_text_wrap();
    let f_giua = Format::new()
        .set_border(FormatBorder::Thin)
        .set_align(FormatAlign::Center)
        .set_text_wrap();
    let f_phai = Format::new()
        .set_border(FormatBorder::Thin)
        .set_align(FormatAlign::Right)
        .set_text_wrap();
    let f_tong = Format::new()
        .set_bold()
        .set_border_top(FormatBorder::Thin)
        .set_align(FormatAlign::Center);
    let f_tong_so = Format::new()
        .set_bold()
        .set_border_top(FormatBorder::Thin)
        .set_align(FormatAlign::Right);
    let f_chu_thich = Format::new()
        .set_italic()
        .set_font_size(10)
        .set_align(FormatAlign::Center);
    let f_ky_ten = Format::new().set_bold().set_align(FormatAlign::Center);

    let mut row: u32 = 0;

    ws.merge_range(row, 0, row, 9, dl.ten_cong_ty, &f_tieu_de)?;
    row += 1;
    ws.merge_range(row, 0, row, 9, "BÁO CÁO SẢN XUẤT VÀ CẤP BÊ TÔNG", &f_tieu_de)?;
    row += 1;
    let dong_ngay = if dl.tu_khoa.is_empty() {
        ngay_dong(dl.ngay)
    } else {
        format!("{}  —  LỌC: \"{}\"", ngay_dong(dl.ngay), dl.tu_khoa)
    };
    ws.merge_range(row, 0, row, 9, &dong_ngay, &f_dam)?;
    row += 1;

    for (i, t) in TIEU_DE_MAU.iter().enumerate() {
        ws.write_string_with_format(row, i as u16, *t, &f_th)?;
    }
    row += 1;

    for (i, g) in dl.cac_nhom.iter().enumerate() {
        let cong_trinh = [g.cong_trinh_ten.trim(), g.dia_diem.trim()]
            .into_iter()
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join("\n");

        ws.write_number_with_format(row, 0, (i + 1) as f64, &f_giua)?;
        ws.write_string_with_format(row, 1, g.khach_hang_ten.as_str(), &f_chu)?;
        ws.write_string_with_format(row, 2, cong_trinh.as_str(), &f_chu)?;
        ws.write_string_with_format(row, 3, chu_xuat(&g.ma_mac), &f_giua)?;
        ws.write_string_with_format(row, 4, chu_xuat(&g.do_sut), &f_giua)?;
        ws.write_string_with_format(row, 5, chu_xuat(&g.hang_muc), &f_chu)?;
        ws.write_number_with_format(row, 6, so_bang(g.tong), &f_phai)?;
        ws.write_string_with_format(row, 7, chu_xuat(&g.loai_bom), &f_giua)?;
        ws.write_string_with_format(row, 8, chu_xuat(&g.thoi_gian_ngay), &f_chu)?;
        ws.write_string_with_format(row, 9, chu_xuat(&g.nv_giao_nhan), &f_chu)?;
        row += 1;
    }

    ws.merge_range(row, 0, row, 5, "TỔNG CỘNG NGÀY", &f_tong)?;
    ws.write_number_with_format(row, 6, so_bang(dl.tong_ngay), &f_tong_so)?;
    ws.merge_range(row, 7, row, 9, "", &f_tong)?;
    row += 1;

    let dau_thang = format!("{}-01", &dl.ngay[0..7]);
    let nam = &dl.ngay[0..4];
    ws.merge_range(row, 0, row, 5, "LŨY KẾ THÁNG", &f_tong)?;
    ws.write_number_with_format(row, 6, so_bang(dl.luy_ke_thang), &f_tong_so)?;
    ws.merge_range(
        row,
        7,
        row,
        9,
        format!("từ {} đến {}", ngay_vn(&dau_thang), ngay_vn(dl.ngay)).as_str(),
        &f_dam_nen,
    )?;
    row += 1;

    ws.merge_range(row, 0, row, 5, "LŨY KẾ NĂM", &f_tong)?;
    ws.write_number_with_format(row, 6, so_bang(dl.luy_ke_nam), &f_tong_so)?;
    ws.merge_range(
        row,
        7,
        row,
        9,
        format!("từ 01/01/{} đến {}", nam, ngay_vn(dl.ngay)).as_str(),
        &f_dam_nen,
    )?;
    row += 2; // chừa một dòng trống tách chữ ký

    // Hai khối chữ ký đặt giữa bảng: cột 4-5 (0-based 3-4) và 8-9 (7-8).
    let cot_trai: u16 = 3;
    let cot_phai: u16 = 7;

    ws.merge_range(row, cot_trai, row, cot_trai + 1, "Người lập báo cáo", &f_ky_ten)?;
    ws.merge_range(row, cot_phai, row, cot_phai + 1, "Giám đốc", &f_ky_ten)?;
    row += 2;
    ws.merge_range(row, cot_trai, row, cot_trai + 1, "(Ký, ghi rõ họ tên)", &f_chu_thich)?;
    ws.merge_range(row, cot_phai, row, cot_phai + 1, "(Ký, ghi rõ họ tên)", &f_chu_thich)?;
    row += 2;
    ws.merge_range(row, cot_trai, row, cot_trai + 1, dl.ten_nguoi_lap, &f_ky_ten)?;
    ws.merge_range(row, cot_phai, row, cot_phai + 1, "", &f_ky_ten)?;

    workbook.save_to_buffer()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn phieu(id: &str, cty: &str, ct: &str, luong: f64, mac: &str, trang_thai: &str) -> PhieuNgay {
        PhieuNgay {
            id: id.to_string(),
            so_phieu: format!("A00{}", id),
            khach_hang_ten: cty.to_string(),
            cong_trinh_ten: ct.to_string(),
            luong_xuat: Some(luong),
            ma_mac: mac.to_string(),
            nv_giao_nhan: "NV A".to_string(),
            loai_bom: Some("can".to_string()),
            trang_thai: Some(trang_thai.to_string()),
            created_at: Some(format!("2026-12-17T0{}:00:00+07:00", id)),
            gio_khoi_hanh: Some("2026-12-17T01:30:00Z".to_string()),
            ..Default::default()
        }
    }

    #[test]
    fn gom_theo_cong_trinh_bo_huy_va_sap_giam_dan() {
        let ds = vec![
            phieu("1", "CTY A", "CT 1", 3.0, "M250", "chot"),
            phieu("2", "CTY B", "CT 2", 10.0, "M300", "chot"),
            phieu("3", "CTY A", "CT 1", 2.5, "M250", "chot"),
            phieu("4", "CTY A", "CT 1", 100.0, "M250", "huy"),
        ];
        let (nhom, tong) = gom_theo_cong_trinh(&ds, "");
        assert_eq!(nhom.len(), 2);
        // Nhóm CTY B nhiều hơn đứng trước
        assert_eq!(nhom[0].khach_hang_ten, "CTY B");
        assert_eq!(nhom[0].tong, 10.0);
        assert_eq!(nhom[1].khach_hang_ten, "CTY A");
        assert_eq!(nhom[1].tong, 5.5);
        assert_eq!(tong, 15.5);
        // Thời gian cấp: giờ Việt Nam của phiếu tạo sớm nhất
        assert_eq!(nhom[1].thoi_gian, "KH 08:30");
    }

    #[test]
    fn nhieu_gia_tri_chi_liet_ke_toi_da_ba() {
        let ds = vec![
            phieu("1", "CTY A", "CT 1", 1.0, "M100", "chot"),
            phieu("2", "CTY A", "CT 1", 1.0, "M150", "chot"),
            phieu("3", "CTY A", "CT 1", 1.0, "M200", "chot"),
            phieu("4", "CTY A", "CT 1", 1.0, "M250", "chot"),
        ];
        let (nhom, _) = gom_theo_cong_trinh(&ds, "");
        assert_eq!(nhom.len(), 1);
        assert_eq!(nhom[0].ma_mac, "M100, M150, M200… (4)");
    }

    #[test]
    fn tim_nhanh_loc_truoc_khi_gom() {
        let ds = vec![
            phieu("1", "CTY A", "CT 1", 3.0, "M250", "chot"),
            phieu("2", "CTY B", "CT 2", 10.0, "M300", "chot"),
        ];
        let (nhom, tong) = gom_theo_cong_trinh(&ds, "cty a");
        assert_eq!(nhom.len(), 1);
        assert_eq!(nhom[0].khach_hang_ten, "CTY A");
        assert_eq!(tong, 3.0);
        let (rong, tong_rong) = gom_theo_cong_trinh(&ds, "khong co gi");
        assert!(rong.is_empty());
        assert_eq!(tong_rong, 0.0);
    }

    #[test]
    fn luy_ke_cong_don_cac_ngay_khac() {
        let bang = vec![
            DongNgay { ngay_giao: "2026-12-16".into(), tong_khoi_luong: Some(20.0), so_chuyen: None },
            DongNgay { ngay_giao: "2026-12-17".into(), tong_khoi_luong: Some(999.0), so_chuyen: None },
        ];
        // Bỏ dòng của chính ngày đang xem, chỉ cộng các ngày khác.
        assert_eq!(tinh_luy_ke("2026-12-17", 5.0, Some(&bang)), 25.0);
        assert_eq!(tinh_luy_ke("2026-12-17", 5.0, None), 5.0);
    }

    #[test]
    fn tao_file_excel_hop_le() {
        let ds = vec![phieu("1", "CTY A", "CT 1", 3.0, "M250", "chot")];
        let (nhom, tong) = gom_theo_cong_trinh(&ds, "");
        let bytes = tao_excel_bao_cao(&DuLieuExcel {
            ngay: "2026-12-17",
            ten_cong_ty: "CÔNG TY THỬ",
            ten_nguoi_lap: "Nguyễn Văn A",
            cac_nhom: &nhom,
            tong_ngay: tong,
            luy_ke_thang: 10.0,
            luy_ke_nam: 100.0,
            tu_khoa: "",
        })
        .expect("tạo được file xlsx");
        // File .xlsx là gói zip — hai byte đầu là "PK"
        assert!(bytes.len() > 1000);
        assert_eq!(&bytes[..2], &b"PK"[..]);
    }
}
