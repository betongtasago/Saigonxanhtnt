// =====================================================================
// src/in_can_xe.rs
// NGHIỆP VỤ PHIẾU CÂN XE — bản Rust của js/trang-in-can-xe.js.
//
// Quy ước in phiếu cân:
//   - Số phiếu cân: niêm chì của chuyến, thiếu thì số phiếu.
//   - Số xe: biển số (tra danh mục xe nếu có).
//   - Khối lượng hàng = lượng xuất (m3) × mật độ mác (kg/m3).
//   - Khối lượng xe = bì xe (bi_xe_kg) khai trong Quản trị → Xe.
//   - Khối lượng tổng = hàng + xe.
//   - Giờ cân cố định theo id phiếu: in lại bao nhiêu lần cũng ra cùng
//     một giờ (cân ra = giờ cấp + 1-2 phút; cân vào = cân ra - 40 phút).
//   - Có phiếu cân đã lưu trong database thì dùng số liệu đã lưu.
// =====================================================================

use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone, Utc};

use crate::format::mui_gio_vn;

// ---------------------------------------------------------------------
// MẬT ĐỘ MÁC BÊ TÔNG (kg/m3) — giống tinh_khoi_luong_hang trong sql/26
// ---------------------------------------------------------------------

fn mat_do_theo_ma(ma: &str) -> Option<f64> {
    match ma {
        "M50" => Some(2250.0),
        "M75" => Some(2280.0),
        "M100" => Some(2300.0),
        "M150" => Some(2350.0),
        "M200" => Some(2400.0),
        "M250" => Some(2400.0),
        "M300" => Some(2450.0),
        "M350" => Some(2475.0),
        "M400" => Some(2500.0),
        "M450" => Some(2525.0),
        "M500" => Some(2550.0),
        "M550" => Some(2550.0),
        "M600" => Some(2550.0),
        _ => None,
    }
}

/// Tìm mã mác dạng M<so> trong chuỗi (ví dụ "M250S10R28B6" -> M250).
fn tim_ma_mac(chuoi: &str) -> Option<f64> {
    let up = chuoi.trim().to_ascii_uppercase();
    let bytes = up.as_bytes();
    let mut i = 0;
    while i + 1 < bytes.len() {
        if bytes[i] == b'M' && bytes[i + 1].is_ascii_digit() {
            let mut j = i + 1;
            while j < bytes.len() && bytes[j].is_ascii_digit() {
                j += 1;
            }
            return mat_do_theo_ma(&up[i..j]);
        }
        i += 1;
    }
    None
}

/// Mật độ (kg/m3) của mác: tra mã mác trước, rồi tên mác, mặc định 2400.
pub fn mat_do_tu_ma(ma_mac: &str, ten_mac: &str) -> f64 {
    tim_ma_mac(ma_mac)
        .or_else(|| tim_ma_mac(ten_mac))
        .unwrap_or(2400.0)
}

pub fn lam_tron3(n: f64) -> f64 {
    if !n.is_finite() {
        return 0.0;
    }
    (n * 1000.0).round() / 1000.0
}

pub fn tinh_khoi_luong_hang(luong_xuat: f64, mat_do: f64) -> f64 {
    lam_tron3(luong_xuat * mat_do)
}

/// 33909 -> "33,909 kg" · 7200.567 -> "7,201 kg" (đúng kiểu phiếu cân).
pub fn dinh_dang_kg(v: f64) -> String {
    if !v.is_finite() {
        return String::new();
    }
    let n = v.round() as i64;
    let am = n < 0;
    let chuoi = n.abs().to_string();
    let mut out = String::new();
    for (i, c) in chuoi.chars().enumerate() {
        if i > 0 && (chuoi.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    if am {
        out.insert(0, '-');
    }
    format!("{out} kg")
}

// ---------------------------------------------------------------------
// GIỜ CÂN CỐ ĐỊNH THEO PHIẾU
// ---------------------------------------------------------------------

/// FNV-1a 32-bit trên UTF-16 (giống charCodeAt của JS).
pub fn seed_tu_chuoi(s: &str) -> u32 {
    let mut h: u32 = 2166136261;
    for u in s.encode_utf16() {
        h ^= u as u32;
        h = h.wrapping_mul(16777619);
    }
    h
}

/// Giờ cân theo quy ước: ra = giờ cấp + 1-2 phút; vào = ra - 40 phút.
/// Cùng id + số phiếu luôn cho cùng một giờ.
pub fn moc_can(
    anchor: DateTime<chrono::FixedOffset>,
    id_phieu: &str,
    so_phieu: &str,
) -> (DateTime<chrono::FixedOffset>, DateTime<chrono::FixedOffset>) {
    let mut s = seed_tu_chuoi(&format!("{id_phieu}|{so_phieu}"));
    if s == 0 {
        s = 1;
    }
    s ^= s << 13;
    s ^= s >> 17;
    s ^= s << 5;
    let r = (s as f64) / 4294967296.0;
    let phut = 1 + ((r * 2.0).floor() as i64);
    let neo = anchor.with_timezone(&mui_gio_vn());
    let ra = neo + Duration::minutes(phut);
    let vao = ra - Duration::minutes(40);
    (vao, ra)
}

pub fn gio_giay_vn(dt: &DateTime<chrono::FixedOffset>) -> String {
    dt.with_timezone(&mui_gio_vn())
        .format("%H:%M:%S")
        .to_string()
}

/// "2026-12-18T06:40:00Z" -> "18/12/2026  13:40:00" (giờ Việt Nam).
pub fn ngay_gio_tu_iso(iso: &str) -> Option<String> {
    let dt = DateTime::parse_from_rfc3339(iso.trim())
        .ok()?
        .with_timezone(&mui_gio_vn());
    Some(format!(
        "{}  {}",
        dt.format("%d/%m/%Y"),
        dt.format("%H:%M:%S")
    ))
}

fn tach_gio(chuoi: &str) -> Option<(u32, u32, u32)> {
    let s = chuoi.trim();
    let mut phan = s.split(':');
    let h: u32 = phan.next()?.trim().parse().ok()?;
    let m: u32 = phan.next()?.trim().parse().ok()?;
    let giay = phan
        .next()
        .and_then(|x| x.trim().parse::<u32>().ok())
        .unwrap_or(0);
    if h > 23 || m > 59 || giay > 59 {
        return None;
    }
    Some((h, m, giay))
}

fn ngay_tu_chuoi(chuoi: &str) -> Option<NaiveDate> {
    let ngay: String = chuoi.trim().chars().take(10).collect();
    NaiveDate::parse_from_str(&ngay, "%Y-%m-%d").ok()
}

/// Giờ neo để tính giờ cân: giờ khởi hành của chuyến; không có thì
/// thời điểm lập phiếu; cuối cùng là 00:00 ngày giao — luôn cố định để
/// in lại bao nhiêu lần cũng ra một giờ.
pub fn neo_thoi_gian(
    gio_khoi_hanh: Option<&str>,
    ngay_giao: &str,
    created_at: Option<&str>,
) -> DateTime<chrono::FixedOffset> {
    if let Some(s) = gio_khoi_hanh {
        if let Ok(dt) = DateTime::parse_from_rfc3339(s.trim()) {
            return dt.with_timezone(&mui_gio_vn());
        }
        if let (Some((h, m, giay)), Some(ngay)) = (tach_gio(s), ngay_tu_chuoi(ngay_giao)) {
            if let Some(ndt) = ngay.and_hms_opt(h, m, giay) {
                if let Some(dt) = mui_gio_vn().from_local_datetime(&ndt).single() {
                    return dt;
                }
            }
        }
    }
    if let Some(s) = created_at {
        if let Ok(dt) = DateTime::parse_from_rfc3339(s.trim()) {
            return dt.with_timezone(&mui_gio_vn());
        }
    }
    if let Some(ngay) = ngay_tu_chuoi(ngay_giao) {
        if let Some(ndt) = ngay.and_hms_opt(0, 0, 0) {
            if let Some(dt) = mui_gio_vn().from_local_datetime(&ndt).single() {
                return dt;
            }
        }
    }
    Utc::now().with_timezone(&mui_gio_vn())
}

/// Ngày dạng dd/MM/yyyy từ ngày giao (YYYY-MM-DD).
pub fn ngay_giao_vn(ngay_giao: &str) -> String {
    match ngay_tu_chuoi(ngay_giao) {
        Some(ngay) => format!("{:02}/{:02}/{:04}", ngay.day(), ngay.month(), ngay.year()),
        None => crate::format::ngay_vn(ngay_giao),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mat_do_theo_ma_mac() {
        assert_eq!(mat_do_tu_ma("M250", ""), 2400.0);
        assert_eq!(mat_do_tu_ma("M250S10R28B6", ""), 2400.0);
        assert_eq!(mat_do_tu_ma("M300", ""), 2450.0);
        assert_eq!(mat_do_tu_ma("", "M100R28"), 2300.0);
        assert_eq!(mat_do_tu_ma("", ""), 2400.0);
        assert_eq!(mat_do_tu_ma("M999", "Không rõ"), 2400.0);
    }

    #[test]
    fn khoi_luong_va_dinh_dang_kg() {
        assert_eq!(tinh_khoi_luong_hang(7.5, 2400.0), 18000.0);
        assert_eq!(tinh_khoi_luong_hang(6.0, 2450.0), 14700.0);
        assert_eq!(dinh_dang_kg(33909.0), "33,909 kg");
        assert_eq!(dinh_dang_kg(14370.4), "14,370 kg");
        assert_eq!(dinh_dang_kg(7200.567), "7,201 kg");
        assert_eq!(dinh_dang_kg(999.0), "999 kg");
    }

    #[test]
    fn moc_can_co_dinh_theo_phieu() {
        let anchor = DateTime::parse_from_rfc3339("2026-12-18T13:40:00+07:00").unwrap();
        let (vao1, ra1) = moc_can(anchor, "id-1", "A0012");
        let (vao2, ra2) = moc_can(anchor, "id-1", "A0012");
        assert_eq!(vao1, vao2);
        assert_eq!(ra1, ra2);
        assert_eq!(ra1 - vao1, Duration::minutes(40));
        let lech = (ra1 - anchor).num_minutes();
        assert!(lech == 1 || lech == 2);
        assert_eq!(gio_giay_vn(&ra1).len(), 8);

        let (_, ra_khac) = moc_can(anchor, "id-2", "A0012");
        assert!(ra_khac >= anchor);
    }

    #[test]
    fn gio_tu_iso_va_neo_thoi_gian() {
        assert_eq!(
            ngay_gio_tu_iso("2026-12-18T06:40:00Z").as_deref(),
            Some("18/12/2026  13:40:00")
        );
        assert!(ngay_gio_tu_iso("không phải giờ").is_none());
        assert_eq!(ngay_giao_vn("2026-12-09"), "09/12/2026");

        let neo = neo_thoi_gian(Some("2026-12-18T13:40:00+07:00"), "2026-12-18", None);
        assert_eq!(neo.format("%H:%M:%S").to_string(), "13:40:00");
        let neo2 = neo_thoi_gian(None, "2026-12-18", Some("2026-12-18T06:40:00Z"));
        assert_eq!(neo2.format("%H:%M:%S").to_string(), "13:40:00");
        let neo3 = neo_thoi_gian(Some("14:15"), "2026-12-18", None);
        assert_eq!(neo3.format("%H:%M:%S").to_string(), "14:15:00");
        let neo4 = neo_thoi_gian(None, "2026-12-18", None);
        assert_eq!(neo4.format("%H:%M:%S").to_string(), "00:00:00");
    }
}
