// =====================================================================
// src/cham_cong.rs
// NGHIỆP VỤ BẢNG CHẤM CÔNG THEO THÁNG — bản Rust của
// js/cham-cong.js + phần dựng bảng/Excel của js/cham-cong-bang.js.
//
// Mỗi tài xế một hàng, mỗi ngày trong tháng một cột (01..31). Mỗi ngày
// lưu một trạng thái trong mảng days của bảng cham_cong_tai_xe:
//   cong   -> 1   (đi làm)
//   nghi   -> P   (nghỉ phép)
//   k_phep -> KP  (nghỉ không phép)
//   tre    -> T   (đi trễ)
//   som    -> VS  (về sớm)
//   khong  -> K   (không chấm)
// Ô chưa tích là null (giữ đúng vị trí ngày trong mảng).
// =====================================================================

use chrono::{Datelike, NaiveDate, Utc};
use rust_xlsxwriter::{Color, Format, FormatAlign, FormatBorder, Workbook, XlsxError};
use serde_json::Value;

use crate::format::mui_gio_vn;

pub const TRANG_THAI: [&str; 6] = ["cong", "nghi", "k_phep", "tre", "som", "khong"];

pub fn la_trang_thai_hop_le(t: &str) -> bool {
    TRANG_THAI.contains(&t)
}

pub fn ky_hieu(t: &str) -> &'static str {
    match t {
        "cong" => "1",
        "nghi" => "P",
        "k_phep" => "KP",
        "tre" => "T",
        "som" => "VS",
        "khong" => "K",
        _ => "",
    }
}

pub fn nhan_trang_thai(t: &str) -> &'static str {
    match t {
        "cong" => "Công",
        "nghi" => "Nghỉ phép",
        "k_phep" => "Nghỉ không phép",
        "tre" => "Đi trễ",
        "som" => "Về sớm",
        "khong" => "Không chấm",
        _ => "chưa tích",
    }
}

/// Lớp CSS tô màu ô theo trạng thái (đúng tên lớp trong css/style.css).
pub fn lop_trang_thai(t: &str) -> &'static str {
    match t {
        "cong" => "cc-ngay--cong",
        "nghi" => "cc-ngay--nghi",
        "k_phep" => "cc-ngay--k-phep",
        "tre" => "cc-ngay--tre",
        "som" => "cc-ngay--som",
        "khong" => "cc-ngay--khong",
        _ => "",
    }
}

/// 'tre' và 'som' vẫn là ngày đi làm; 'nghi'/'k_phep'/'khong' thì không.
pub fn tinh_vao_tong_cong(t: &str) -> bool {
    matches!(t, "cong" | "tre" | "som")
}

pub fn dem_tc(days: &[Option<String>]) -> usize {
    days.iter()
        .filter_map(|x| x.as_deref())
        .filter(|t| tinh_vao_tong_cong(t))
        .count()
}

// ---------------------------------------------------------------------
// THÁNG
// ---------------------------------------------------------------------

/// 'YYYY-MM' của tháng hiện tại theo giờ Việt Nam.
pub fn thang_nay_vn() -> String {
    Utc::now()
        .with_timezone(&mui_gio_vn())
        .format("%Y-%m")
        .to_string()
}

pub fn tach_thang(thang: &str) -> Option<(i32, u32)> {
    let t = thang.trim();
    if t.len() != 7 {
        return None;
    }
    let mut phan = t.split('-');
    let nam_s = phan.next()?;
    let thang_s = phan.next()?;
    if phan.next().is_some() {
        return None;
    }
    if nam_s.len() != 4 || thang_s.len() != 2 {
        return None;
    }
    if !nam_s.chars().all(|c| c.is_ascii_digit())
        || !thang_s.chars().all(|c| c.is_ascii_digit())
    {
        return None;
    }
    let nam: i32 = nam_s.parse().ok()?;
    let m: u32 = thang_s.parse().ok()?;
    if !(1..=12).contains(&m) {
        return None;
    }
    Some((nam, m))
}

pub fn thang_hop_le(thang: &str) -> bool {
    tach_thang(thang).is_some()
}

pub fn so_ngay_trong_thang(thang: &str) -> usize {
    let Some((nam, m)) = tach_thang(thang) else {
        return 31;
    };
    let (nam_sau, m_sau) = if m == 12 { (nam + 1, 1) } else { (nam, m + 1) };
    match NaiveDate::from_ymd_opt(nam_sau, m_sau, 1) {
        Some(d) => (d - chrono::Duration::days(1)).day() as usize,
        None => 31,
    }
}

pub fn doi_thang(thang: &str, buoc: i32) -> String {
    let (nam, m) = match tach_thang(thang) {
        Some(v) => v,
        None => match tach_thang(&thang_nay_vn()) {
            Some(v) => v,
            None => (2026, 1),
        },
    };
    let tong = nam * 12 + (m as i32 - 1) + buoc;
    let nam_moi = tong.div_euclid(12);
    let thang_moi = tong.rem_euclid(12) + 1;
    format!("{nam_moi:04}-{thang_moi:02}")
}

/// 'Tháng 12/2026' từ '2026-12'.
pub fn thang_vn(thang: &str) -> String {
    match tach_thang(thang) {
        Some((nam, m)) => format!("Tháng {m}/{nam}"),
        None => thang.to_string(),
    }
}

/// 'THÁNG  12   NĂM      2026' — đúng dòng tiêu đề phiếu giấy.
pub fn tieu_de_thang(thang: &str) -> String {
    match tach_thang(thang) {
        Some((nam, m)) => format!("THÁNG  {m:02}   NĂM      {nam}"),
        None => String::new(),
    }
}

/// Thứ trong tuần kiểu Việt Nam: T2..T7, Chủ nhật là CN.
pub fn thu_trong_tuan(thang: &str, ngay: u32) -> String {
    let Some((nam, m)) = tach_thang(thang) else {
        return String::new();
    };
    let Some(d) = NaiveDate::from_ymd_opt(nam, m, ngay) else {
        return String::new();
    };
    let thu = d.weekday().number_from_monday();
    if thu == 7 {
        "CN".to_string()
    } else {
        format!("T{}", thu + 1)
    }
}

/// Số ngày không phải Chủ nhật trong tháng — ô "Ngày Hiệu Lực" của phiếu.
pub fn so_ngay_hieu_luc(thang: &str) -> usize {
    let so_ngay = so_ngay_trong_thang(thang);
    (1..=so_ngay as u32)
        .filter(|d| thu_trong_tuan(thang, *d) != "CN")
        .count()
}

// ---------------------------------------------------------------------
// MẢNG NGÀY (days)
// ---------------------------------------------------------------------

/// Đọc cột days (jsonb) thành mảng trạng thái; giá trị lạ coi như chưa tích.
pub fn days_tu_json(v: Option<&Value>) -> Vec<Option<String>> {
    let mut kq: Vec<Option<String>> = Vec::new();
    if let Some(Value::Array(arr)) = v {
        for x in arr {
            match x.as_str() {
                Some(s) if la_trang_thai_hop_le(s) => kq.push(Some(s.to_string())),
                _ => kq.push(None),
            }
        }
    }
    kq
}

/// Kiểm tra mảng ngày trước khi lưu và cắt bỏ các ô trống cuối tháng.
/// Vị trí trong mảng là ngày trong tháng nên KHÔNG bỏ ô trống ở giữa.
pub fn chuan_hoa_days_luu(days: &[Option<String>]) -> Result<Vec<Option<String>>, String> {
    let mut sach: Vec<Option<String>> = Vec::with_capacity(days.len());
    for (i, d) in days.iter().enumerate() {
        match d {
            None => sach.push(None),
            Some(s) => {
                let t = s.trim();
                if t.is_empty() {
                    sach.push(None);
                    continue;
                }
                if !la_trang_thai_hop_le(t) {
                    return Err(format!("Ngày {}: trạng thái không hợp lệ.", i + 1));
                }
                sach.push(Some(t.to_string()));
            }
        }
    }
    while matches!(sach.last(), Some(None)) {
        sach.pop();
    }
    Ok(sach)
}

/// Dòng chữ tóm tắt đầu tab: đã tích bao nhiêu người, còn bao nhiêu.
pub fn mo_ta_tom_tat(
    thang: &str,
    so_ngay: usize,
    da_cham: usize,
    so_tai_xe: usize,
    bien_doi: bool,
) -> String {
    let chua = so_tai_xe.saturating_sub(da_cham);
    let mut chuoi = format!(
        "{} · {} ngày · đã tích {}/{} tài xế",
        thang_vn(thang),
        so_ngay,
        da_cham,
        so_tai_xe
    );
    if chua > 0 {
        chuoi.push_str(&format!(" — còn {chua} người chưa tích"));
    }
    if bien_doi {
        chuoi.push_str(" · CHƯA LƯU (bấm \"Lưu tháng\")");
    }
    chuoi
}

// ---------------------------------------------------------------------
// EXCEL — đúng mẫu bảng công của phiếu giấy
// ---------------------------------------------------------------------

pub struct DongExcel {
    pub ho_ten: String,
    pub days: Vec<Option<String>>,
    pub ghi_chu: String,
}

struct DinhDang {
    tieu_de: Format,
    th: Format,
    o: Format,
    ten: Format,
    ghi: Format,
    tong: Format,
    tong_ten: Format,
    ky: Format,
    ky_nho: Format,
}

fn dinh_dang() -> DinhDang {
    let nen = Color::RGB(0xEEF1F4);
    DinhDang {
        tieu_de: Format::new()
            .set_bold()
            .set_border(FormatBorder::Thin)
            .set_align(FormatAlign::Center)
            .set_text_wrap(),
        th: Format::new()
            .set_bold()
            .set_border(FormatBorder::Thin)
            .set_background_color(nen)
            .set_align(FormatAlign::Center)
            .set_text_wrap(),
        o: Format::new()
            .set_border(FormatBorder::Thin)
            .set_align(FormatAlign::Center),
        ten: Format::new()
            .set_border(FormatBorder::Thin)
            .set_align(FormatAlign::Left)
            .set_text_wrap(),
        ghi: Format::new()
            .set_border(FormatBorder::Thin)
            .set_align(FormatAlign::Left)
            .set_text_wrap(),
        tong: Format::new()
            .set_bold()
            .set_border(FormatBorder::Thin)
            .set_background_color(Color::RGB(0xBDD7EE))
            .set_align(FormatAlign::Center),
        tong_ten: Format::new()
            .set_bold()
            .set_border(FormatBorder::Thin)
            .set_background_color(Color::RGB(0xBDD7EE))
            .set_align(FormatAlign::Left)
            .set_text_wrap(),
        ky: Format::new()
            .set_bold()
            .set_align(FormatAlign::Center)
            .set_text_wrap(),
        ky_nho: Format::new()
            .set_align(FormatAlign::Left)
            .set_text_wrap(),
    }
}

pub fn tao_excel_cham_cong(
    ten_cong_ty: &str,
    thang: &str,
    ds: &[DongExcel],
) -> Result<Vec<u8>, XlsxError> {
    let mut workbook = Workbook::new();
    {
        let ws = workbook.add_worksheet();
        ws.set_name("bang-cham-cong")?;
        let dd = dinh_dang();

        let so_ngay = so_ngay_trong_thang(thang);
        let sn = so_ngay as u16;
        let cot_tc = 2 + sn;
        let cot_ghi = cot_tc + 1;
        let cot_cuoi = cot_ghi;

        // Độ rộng cột: Stt, Họ tên, các ngày, TC, Ghi chú.
        ws.set_column_width(0, 4.5)?;
        ws.set_column_width(1, 20.0)?;
        for i in 0..sn {
            ws.set_column_width(2 + i, 3.5)?;
        }
        ws.set_column_width(cot_tc, 5.0)?;
        ws.set_column_width(cot_ghi, 14.0)?;

        let (nam, t) = match tach_thang(thang) {
            Some(v) => v,
            None => (2026, 1),
        };
        let tieu_de_thang = format!("THÁNG  {t:02}   NĂM      {nam}");

        // ---- Hàng 1: tên công ty | tiêu đề | Mã Hiệu ----
        ws.merge_range(0, 0, 0, 1, ten_cong_ty, &dd.tieu_de)?;
        ws.merge_range(0, 2, 0, 1 + sn, "", &dd.tieu_de)?;
        ws.merge_range(0, 2 + sn, 0, cot_cuoi, "Mã Hiệu", &dd.tieu_de)?;

        // ---- Hàng 2: tên phiếu + Ngày Hiệu Lực ----
        ws.merge_range(1, 0, 1, 1, "", &dd.tieu_de)?;
        ws.merge_range(
            1,
            2,
            1,
            1 + sn,
            "BẢNG CHẤM CÔNG TÀI XẾ NHÀ MÁY TASAGO TNT",
            &dd.tieu_de,
        )?;
        ws.write_string_with_format(1, cot_tc, "Ngày Hiệu Lực", &dd.th)?;
        ws.write_string_with_format(
            1,
            cot_ghi,
            so_ngay_hieu_luc(thang).to_string(),
            &dd.tieu_de,
        )?;

        // ---- Hàng 3: THÁNG ... NĂM ... ----
        ws.merge_range(2, 0, 2, 1, "", &dd.tieu_de)?;
        ws.merge_range(2, 2, 2, 1 + sn, tieu_de_thang.as_str(), &dd.tieu_de)?;
        ws.merge_range(2, cot_tc, 2, cot_cuoi, "", &dd.tieu_de)?;

        // ---- Hàng 4: tiêu đề cột ----
        ws.write_string_with_format(3, 0, "Stt", &dd.th)?;
        ws.write_string_with_format(3, 1, "HỌ TÊN", &dd.th)?;
        for i in 0..so_ngay {
            ws.write_string_with_format(3, 2 + i as u16, format!("{:02}", i + 1), &dd.th)?;
        }
        ws.write_string_with_format(3, cot_tc, "TC", &dd.th)?;
        ws.write_string_with_format(3, cot_ghi, "Ghi chú", &dd.th)?;

        // ---- Hàng 5: thứ trong tuần ----
        ws.merge_range(4, 0, 4, 1, "", &dd.th)?;
        for i in 0..so_ngay {
            let thu = thu_trong_tuan(thang, (i + 1) as u32);
            ws.write_string_with_format(4, 2 + i as u16, thu.as_str(), &dd.th)?;
        }
        ws.merge_range(4, cot_tc, 4, cot_cuoi, "", &dd.th)?;

        // ---- Các dòng tài xế ----
        let mut row: u32 = 5;
        for (i, d) in ds.iter().enumerate() {
            ws.write_number_with_format(row, 0, (i + 1) as f64, &dd.o)?;
            ws.write_string_with_format(row, 1, d.ho_ten.as_str(), &dd.ten)?;
            for ngay in 0..so_ngay {
                let ky = d
                    .days
                    .get(ngay)
                    .and_then(|x| x.as_deref())
                    .map(ky_hieu)
                    .unwrap_or("");
                ws.write_string_with_format(row, 2 + ngay as u16, ky, &dd.o)?;
            }
            ws.write_number_with_format(row, cot_tc, dem_tc(&d.days) as f64, &dd.o)?;
            ws.write_string_with_format(row, cot_ghi, d.ghi_chu.trim(), &dd.ghi)?;
            row += 1;
        }

        // ---- Dòng tổng cuối ----
        ws.merge_range(row, 0, row, 1, "Tổng cộng", &dd.tong_ten)?;
        for ngay in 0..so_ngay {
            let so = ds
                .iter()
                .filter(|d| {
                    d.days
                        .get(ngay)
                        .and_then(|x| x.as_deref())
                        .map(tinh_vao_tong_cong)
                        .unwrap_or(false)
                })
                .count();
            ws.write_number_with_format(row, 2 + ngay as u16, so as f64, &dd.tong)?;
        }
        let tong_tc: usize = ds.iter().map(|d| dem_tc(&d.days)).sum();
        ws.write_number_with_format(row, cot_tc, tong_tc as f64, &dd.tong)?;
        ws.write_string_with_format(row, cot_ghi, "", &dd.tong)?;
        row += 1;

        // ---- Chữ ký ----
        row += 1;
        ws.merge_range(row, 0, row, 5, "Người lập bảng công", &dd.ky)?;
        ws.merge_range(row, 6, row, 11, "Giám đốc", &dd.ky)?;
        row += 2;
        ws.merge_range(row, 0, row, 5, "(Ký, ghi rõ họ tên)", &dd.ky_nho)?;
        ws.merge_range(row, 6, row, 11, "(Ký, ghi rõ họ tên)", &dd.ky_nho)?;

        ws.set_landscape();
        let _ = ws.fit_to_pages(1, 0);
        let _ = ws.set_freeze_panes(5, 2);
    }

    workbook.save_to_buffer()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn thang_hop_le_va_so_ngay() {
        assert!(thang_hop_le("2026-12"));
        assert!(!thang_hop_le("2026-13"));
        assert!(!thang_hop_le("2026-1"));
        assert!(!thang_hop_le("abc"));
        assert_eq!(so_ngay_trong_thang("2026-12"), 31);
        assert_eq!(so_ngay_trong_thang("2026-02"), 28);
        assert_eq!(so_ngay_trong_thang("2024-02"), 29);
        assert_eq!(so_ngay_trong_thang("2026-04"), 30);
        assert_eq!(doi_thang("2026-12", 1), "2027-01");
        assert_eq!(doi_thang("2026-01", -1), "2025-12");
        assert_eq!(thang_vn("2026-12"), "Tháng 12/2026");
        assert_eq!(tieu_de_thang("2026-12"), "THÁNG  12   NĂM      2026");
    }

    #[test]
    fn thu_trong_tuan_kieu_viet_nam() {
        // 01/01/2026 là thứ Năm; 04/01/2026 là Chủ nhật; 05/01 là thứ Hai.
        assert_eq!(thu_trong_tuan("2026-01", 1), "T5");
        assert_eq!(thu_trong_tuan("2026-01", 4), "CN");
        assert_eq!(thu_trong_tuan("2026-01", 5), "T2");
        assert_eq!(thu_trong_tuan("2026-01", 10), "T7");
    }

    #[test]
    fn ky_hieu_nhan_va_dem_tc() {
        assert_eq!(ky_hieu("cong"), "1");
        assert_eq!(ky_hieu("k_phep"), "KP");
        assert_eq!(ky_hieu("som"), "VS");
        assert_eq!(ky_hieu("la"), "");
        assert_eq!(nhan_trang_thai("nghi"), "Nghỉ phép");
        assert_eq!(nhan_trang_thai(""), "chưa tích");
        assert_eq!(lop_trang_thai("k_phep"), "cc-ngay--k-phep");

        let days = vec![
            Some("cong".to_string()),
            None,
            Some("tre".to_string()),
            Some("som".to_string()),
            Some("nghi".to_string()),
            Some("k_phep".to_string()),
            Some("khong".to_string()),
        ];
        assert_eq!(dem_tc(&days), 3);
    }

    #[test]
    fn days_tu_json_va_chuan_hoa_khi_luu() {
        let v = json!(["cong", null, "tre", "la", "", "khong", null, null]);
        let days = days_tu_json(Some(&v));
        assert_eq!(
            days,
            vec![
                Some("cong".to_string()),
                None,
                Some("tre".to_string()),
                None,
                None,
                Some("khong".to_string()),
                None,
                None
            ]
        );
        let sach = chuan_hoa_days_luu(&days).unwrap();
        assert_eq!(sach.len(), 6);
        assert_eq!(sach[0].as_deref(), Some("cong"));
        assert_eq!(sach[1], None);
        assert_eq!(sach[5].as_deref(), Some("khong"));

        let sai = vec![Some("khac".to_string())];
        assert_eq!(
            chuan_hoa_days_luu(&sai),
            Err("Ngày 1: trạng thái không hợp lệ.".to_string())
        );
    }

    #[test]
    fn tom_tat_va_excel() {
        let s = mo_ta_tom_tat("2026-12", 31, 2, 24, false);
        assert_eq!(
            s,
            "Tháng 12/2026 · 31 ngày · đã tích 2/24 tài xế — còn 22 người chưa tích"
        );
        assert!(mo_ta_tom_tat("2026-12", 31, 24, 24, true).ends_with("CHƯA LƯU (bấm \"Lưu tháng\")"));

        let ds = vec![DongExcel {
            ho_ten: "Nguyễn Văn An".to_string(),
            days: vec![Some("cong".to_string()), None, Some("tre".to_string())],
            ghi_chu: "Ghi chú".to_string(),
        }];
        let bytes = tao_excel_cham_cong("CÔNG TY A", "2026-12", &ds).unwrap();
        assert!(bytes.starts_with(b"PK"));
        assert!(bytes.len() > 1000);
    }
}
