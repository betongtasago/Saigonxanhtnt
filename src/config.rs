// =====================================================================
// src/config.rs
// Cấu hình đọc từ biến môi trường — cùng bộ giá trị mặc định như
// js/config.js để bản Rust nối vào đúng cơ sở dữ liệu Supabase hiện có.
// Chỉ dùng key CÔNG KHAI (publishable / anon), không bao giờ dùng secret.
// =====================================================================

#[derive(Clone, Debug)]
pub struct Config {
    pub supabase_url: String,
    pub supabase_anon_key: String,
    pub ten_cong_ty: String,
    pub ky_hieu_phieu: String,
    pub logo_phieu: String,
    pub ma_may_mac_dinh: String,
    pub port: u16,
}

fn bien(ten: &str) -> Option<String> {
    std::env::var(ten)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

impl Config {
    pub fn tu_moi_truong() -> Self {
        let supabase_url = bien("SUPABASE_URL")
            .unwrap_or_else(|| "https://ojwnyfokvdfhgfoafhgs.supabase.co".to_string());
        let supabase_url = supabase_url.trim_end_matches('/').to_string();

        let supabase_anon_key = bien("SUPABASE_ANON_KEY")
            .unwrap_or_else(|| "sb_publishable_zssUJB6Ca-MWG9FMOlEzTQ_WkSORMFa".to_string());

        let ten_cong_ty = bien("TEN_CONG_TY")
            .unwrap_or_else(|| "CÔNG TY CỔ PHẦN SX KD DV BÊ TÔNG TSG TNT".to_string());

        let ky_hieu_phieu = bien("KY_HIEU_PHIEU").unwrap_or_else(|| "TSG".to_string());

        let logo_phieu = bien("LOGO_PHIEU")
            .unwrap_or_else(|| "assets/logo-tsg-tnt.webp?v=0.3.2".to_string());

        let ma = bien("MA_MAY_MAC_DINH")
            .unwrap_or_else(|| "A".to_string())
            .to_uppercase();
        let ma_may_mac_dinh = ma
            .chars()
            .next()
            .filter(|c| c.is_ascii_uppercase())
            .map(|c| c.to_string())
            .unwrap_or_else(|| "A".to_string());

        let port = bien("PORT")
            .and_then(|p| p.parse::<u16>().ok())
            .unwrap_or(8080);

        Self {
            supabase_url,
            supabase_anon_key,
            ten_cong_ty,
            ky_hieu_phieu,
            logo_phieu,
            ma_may_mac_dinh,
            port,
        }
    }
}
