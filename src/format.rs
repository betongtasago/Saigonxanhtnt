// =====================================================================
// src/format.rs
// Định dạng số / ngày giờ kiểu Việt Nam và đọc số người dùng gõ —
// bản Rust của js/ui.js (soVN, ngayVN, gioVN) và js/doc-so.js.
// =====================================================================

use chrono::{DateTime, FixedOffset, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc};

/// Múi giờ Việt Nam (UTC+7) — giờ máy cấp hàng luôn hiểu theo giờ này,
/// không phụ thuộc máy chủ đặt ở đâu.
pub fn mui_gio_vn() -> FixedOffset {
    FixedOffset::east_opt(7 * 3600).expect("UTC+7 hợp lệ")
}

/// Hôm nay dạng YYYY-MM-DD theo giờ Việt Nam.
pub fn hom_nay_iso() -> String {
    Utc::now()
        .with_timezone(&mui_gio_vn())
        .format("%Y-%m-%d")
        .to_string()
}

/// Chuỗi có đúng dạng ngày YYYY-MM-DD không.
pub fn chuoi_ngay_hop_le(s: &str) -> bool {
    NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").is_ok()
}

/// 12.5 -> "12,5"  ·  1200 -> "1.200"  (tối đa so_le chữ số thập phân)
pub fn dinh_dang_so(v: f64, so_le: usize) -> String {
    if !v.is_finite() {
        return String::new();
    }
    let am = v < 0.0;
    let p = 10_f64.powi(so_le as i32);
    let x = (v.abs() * p).round() / p;

    let chuoi = format!("{:.*}", so_le, x);
    let mut phan = chuoi.split('.');
    let nguyen = phan.next().unwrap_or("0");
    let thap = phan.next().unwrap_or("").trim_end_matches('0');

    // Nhóm hàng nghìn bằng dấu chấm.
    let mut nhom: Vec<char> = Vec::new();
    let mut dem = 0;
    for c in nguyen.chars().rev() {
        if dem == 3 {
            nhom.push('.');
            dem = 0;
        }
        nhom.push(c);
        dem += 1;
    }
    let nguyen_vn: String = nhom.into_iter().rev().collect();

    let mut kq = String::new();
    if am && x != 0.0 {
        kq.push('-');
    }
    kq.push_str(&nguyen_vn);
    if !thap.is_empty() {
        kq.push(',');
        kq.push_str(thap);
    }
    kq
}

pub fn so_vn(v: f64) -> String {
    dinh_dang_so(v, 2)
}

pub fn so_vn_opt(v: Option<f64>) -> String {
    v.map(so_vn).unwrap_or_default()
}

/// "2026-12-09" -> "09/12/2026"
pub fn ngay_vn(chuoi: &str) -> String {
    let t = chuoi.trim();
    if t.is_empty() {
        return String::new();
    }
    let ngay: String = t.chars().take(10).collect();
    let phan: Vec<&str> = ngay.split('-').collect();
    if phan.len() == 3 {
        format!("{}/{}/{}", phan[2], phan[1], phan[0])
    } else {
        ngay
    }
}

/// ISO timestamp -> "14:30" theo giờ Việt Nam.
pub fn gio_vn(iso: &str) -> String {
    let t = iso.trim();
    if t.is_empty() {
        return String::new();
    }
    match DateTime::parse_from_rfc3339(t) {
        Ok(dt) => dt.with_timezone(&mui_gio_vn()).format("%H:%M").to_string(),
        Err(_) => String::new(),
    }
}

/// ISO timestamp -> "09/12/2026 14:30" theo giờ Việt Nam.
pub fn gio_phut_vn(iso: &str) -> String {
    let t = iso.trim();
    if t.is_empty() {
        return String::new();
    }
    match DateTime::parse_from_rfc3339(t) {
        Ok(dt) => dt
            .with_timezone(&mui_gio_vn())
            .format("%d/%m/%Y %H:%M")
            .to_string(),
        Err(_) => String::new(),
    }
}

pub fn gio_vn_opt(iso: Option<&str>) -> String {
    iso.map(gio_vn).unwrap_or_default()
}

/// Giờ hiện tại "HH:MM:SS" theo giờ Việt Nam (dòng "Cập nhật lúc ...").
pub fn gio_hien_tai_vn() -> String {
    Utc::now()
        .with_timezone(&mui_gio_vn())
        .format("%H:%M:%S")
        .to_string()
}

/// Mốc thời gian đặt tên file: "YYYYMMDD-HHMM" theo giờ Việt Nam.
pub fn ma_thoi_gian_vn() -> String {
    Utc::now()
        .with_timezone(&mui_gio_vn())
        .format("%Y%m%d-%H%M")
        .to_string()
}

/// 'HH:MM' + ngày YYYY-MM-DD -> ISO timestamp (giờ Việt Nam, +07:00).
pub fn gio_iso_tu_gio(gio: &str, ngay: &str) -> Option<String> {
    let gio = gio.trim();
    if gio.is_empty() {
        return None;
    }
    let ngay_sach = if chuoi_ngay_hop_le(ngay) {
        ngay.trim().to_string()
    } else {
        hom_nay_iso()
    };
    let date = NaiveDate::parse_from_str(&ngay_sach, "%Y-%m-%d").ok()?;
    let time = NaiveTime::parse_from_str(gio, "%H:%M")
        .or_else(|_| NaiveTime::parse_from_str(gio, "%H:%M:%S"))
        .ok()?;
    let ndt = NaiveDateTime::new(date, time);
    let dt = mui_gio_vn().from_local_datetime(&ndt).single()?;
    Some(dt.to_rfc3339())
}

/// Đọc một số do người dùng gõ — chấp nhận cả "9.5" và "9,5" như
/// js/doc-so.js. Trả về None nếu không phải số.
pub fn doc_so(chuoi: &str) -> Option<f64> {
    let mut s: String = chuoi.trim().chars().filter(|c| !c.is_whitespace()).collect();
    if s.is_empty() {
        return None;
    }
    let mut am = false;
    if let Some(rest) = s.strip_prefix('-') {
        am = true;
        s = rest.to_string();
    } else if let Some(rest) = s.strip_prefix('+') {
        s = rest.to_string();
    }

    let co_cham = s.contains('.');
    let co_phay = s.contains(',');
    let s2 = if co_cham && co_phay {
        let cuoi_cham = s.rfind('.') > s.rfind(',');
        let thap = if cuoi_cham { '.' } else { ',' };
        let ngan = if cuoi_cham { ',' } else { '.' };
        let bo_ngan: String = s.chars().filter(|c| *c != ngan).collect();
        bo_ngan.replacen(thap, ".", 1)
    } else if co_cham {
        let sau = s.split('.').nth(1).unwrap_or("");
        if sau.is_empty() {
            return None;
        }
        if sau.len() <= 2 && sau.chars().all(|c| c.is_ascii_digit()) {
            s.clone()
        } else {
            s.chars().filter(|c| *c != '.').collect()
        }
    } else if co_phay {
        let sau = s.split(',').nth(1).unwrap_or("");
        if !sau.is_empty() && sau.len() <= 2 && sau.chars().all(|c| c.is_ascii_digit()) {
            s.replacen(',', ".", 1)
        } else {
            s.chars().filter(|c| *c != ',').collect()
        }
    } else {
        s.clone()
    };

    if s2.is_empty()
        || !s2.chars().all(|c| c.is_ascii_digit() || c == '.')
        || s2.matches('.').count() > 1
    {
        return None;
    }
    let n: f64 = s2.parse().ok()?;
    Some(if am { -n } else { n })
}

/// Bỏ khoảng trắng thừa, không phân biệt hoa thường — để tra trùng tên.
pub fn chuan_hoa_ten(s: &str) -> String {
    s.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

/// Mã hoá một giá trị để đặt trong query string.
pub fn ma_hoa_url(s: &str) -> String {
    let mut kq = String::new();
    for b in s.as_bytes() {
        let c = *b;
        let giu = c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_' | b'.' | b'~');
        if giu {
            kq.push(c as char);
        } else {
            kq.push_str(&format!("%{:02X}", c));
        }
    }
    kq
}

fn gia_tri_hex(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

/// Giải mã %XX trong đường dẫn tĩnh.
pub fn giai_ma_url(s: &str) -> Option<String> {
    let bytes = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let h = gia_tri_hex(bytes[i + 1])?;
            let l = gia_tri_hex(bytes[i + 2])?;
            out.push((h << 4) | l);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn so_vn_dinh_dang() {
        assert_eq!(so_vn(12.5), "12,5");
        assert_eq!(so_vn(1200.0), "1.200");
        assert_eq!(so_vn(7.0), "7");
        assert_eq!(so_vn(1234.567), "1.234,57");
        assert_eq!(so_vn(0.0), "0");
        assert_eq!(so_vn(-3.25), "-3,25");
    }

    #[test]
    fn doc_so_dung_kieu_viet_nam() {
        assert_eq!(doc_so("9.5"), Some(9.5));
        assert_eq!(doc_so("9,5"), Some(9.5));
        assert_eq!(doc_so("1.234,5"), Some(1234.5));
        assert_eq!(doc_so("1,234.5"), Some(1234.5));
        assert_eq!(doc_so("1.234"), Some(1234.0));
        assert_eq!(doc_so("12"), Some(12.0));
        assert_eq!(doc_so(""), None);
        assert_eq!(doc_so("abc"), None);
        assert_eq!(doc_so("9."), None);
    }

    #[test]
    fn ngay_gio_viet_nam() {
        assert_eq!(ngay_vn("2026-12-09"), "09/12/2026");
        assert_eq!(ngay_vn(""), "");
        assert_eq!(gio_vn("2026-12-17T01:30:00Z"), "08:30");
        assert_eq!(
            gio_iso_tu_gio("08:30", "2026-12-17").as_deref(),
            Some("2026-12-17T08:30:00+07:00")
        );
        assert!(gio_iso_tu_gio("", "2026-12-17").is_none());
    }

    #[test]
    fn ma_hoa_va_giai_ma_url() {
        let ma = ma_hoa_url("Đã lưu phiếu A0012.");
        assert!(ma.starts_with("%C4%90"));
        assert_eq!(giai_ma_url("a%20b").as_deref(), Some("a b"));
    }
}
