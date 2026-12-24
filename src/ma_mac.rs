// =====================================================================
// src/ma_mac.rs
// Sinh mã mác bê tông theo quy tắc gộp cấp bền + phụ gia — bản Rust của
// js/ma-mac.js.
//
//   M{mac}S{độ sụt}{cấp bền}{phụ gia}
//   Ví dụ: mac 200, độ sụt 10, R28, B6  ->  M200S10R28B6
// =====================================================================

/// "10 +/-2" -> "10" · "12,5 cm" -> "12.5" · không có số -> ""
pub fn so_do_sut(chuoi: &str) -> String {
    let s = chuoi.trim();
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i == 0 {
        return String::new();
    }
    let mut kq = s[..i].to_string();
    if i < bytes.len() && (bytes[i] == b'.' || bytes[i] == b',') {
        let mut j = i + 1;
        while j < bytes.len() && bytes[j].is_ascii_digit() {
            j += 1;
        }
        if j > i + 1 {
            kq.push('.');
            kq.push_str(&s[i + 1..j]);
        }
    }
    kq
}

/// Sinh mã mác gộp; thiếu gì thì thiếu nấy, không chèn ký tự rỗng.
pub fn sinh_ma_mac(mac: &str, do_sut: &str, cap_ben: &str, phu_gia: &str) -> String {
    let phan_mac = mac.trim();
    let ds = so_do_sut(do_sut);
    let cb = cap_ben.trim().to_uppercase();
    let pg = phu_gia.trim().to_uppercase();

    if phan_mac.is_empty() && ds.is_empty() && cb.is_empty() && pg.is_empty() {
        return String::new();
    }
    let mut kq = String::from(phan_mac);
    if !ds.is_empty() {
        kq.push('S');
        kq.push_str(&ds);
    }
    kq.push_str(&cb);
    kq.push_str(&pg);
    kq
}

/// Mã mác hiển thị trên đơn / phiếu: chưa chọn gì thêm thì giữ nguyên
/// giá trị đã lưu; có thêm độ sụt / cấp bền / phụ gia thì gộp lại.
pub fn ma_mac_hien_thi(ma_mac: &str, do_sut: &str, cap_ben: &str, phu_gia: &str) -> String {
    let m = ma_mac.trim();
    let ds = do_sut.trim();
    let cb = cap_ben.trim();
    let pg = phu_gia.trim();
    if ds.is_empty() && cb.is_empty() && pg.is_empty() {
        return m.to_string();
    }
    let kq = sinh_ma_mac(m, ds, cb, pg);
    if kq.is_empty() {
        m.to_string()
    } else {
        kq
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gop_ma_mac() {
        assert_eq!(sinh_ma_mac("M200", "10", "R28", "B6"), "M200S10R28B6");
        assert_eq!(sinh_ma_mac("M250", "12,5", "R14", ""), "M250S12.5R14");
        assert_eq!(sinh_ma_mac("M250", "", "", ""), "M250");
        assert_eq!(sinh_ma_mac("", "", "", ""), "");
    }

    #[test]
    fn hien_thi_ma_mac() {
        assert_eq!(ma_mac_hien_thi("M200S10R28B6", "", "", ""), "M200S10R28B6");
        assert_eq!(ma_mac_hien_thi("M200", "10", "", ""), "M200S10");
    }

    #[test]
    fn doc_do_sut() {
        assert_eq!(so_do_sut("10 +/-2"), "10");
        assert_eq!(so_do_sut("12,5 cm"), "12.5");
        assert_eq!(so_do_sut(""), "");
    }
}
