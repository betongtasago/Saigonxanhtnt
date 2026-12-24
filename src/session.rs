// =====================================================================
// src/session.rs
// Phiên đăng nhập giữ phía máy chủ; trình duyệt chỉ giữ một cookie
// HttpOnly chứa mã phiên ngẫu nhiên. Token của Supabase không bao giờ
// rời máy chủ.
// =====================================================================

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

pub const TEN_COOKIE: &str = "tsgtnt_phien";
pub const TEN_COOKIE_MA_MAY: &str = "tsgtnt_ma_may";

#[derive(Clone, Debug)]
pub struct Phien {
    pub ma: String,
    pub user_id: String,
    pub email: String,
    pub ho_ten: String,
    pub vai_tro: String,
    pub access_token: String,
    pub refresh_token: String,
    /// Unix seconds — lúc access token hết hạn.
    pub het_han: i64,
}

pub fn bay_gio() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

pub struct KhoPhien {
    inner: Mutex<HashMap<String, Phien>>,
}

impl KhoPhien {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(HashMap::new()),
        }
    }

    pub fn luu(&self, phien: Phien) {
        if let Ok(mut map) = self.inner.lock() {
            map.insert(phien.ma.clone(), phien);
        }
    }

    pub fn lay(&self, ma: &str) -> Option<Phien> {
        self.inner.lock().ok()?.get(ma).cloned()
    }

    pub fn xoa(&self, ma: &str) {
        if let Ok(mut map) = self.inner.lock() {
            map.remove(ma);
        }
    }
}

/// Cookie đặt phiên — HttpOnly, SameSite=Lax, sống 7 ngày.
pub fn cookie_phien(ma: &str) -> String {
    format!(
        "{}={}; Path=/; HttpOnly; SameSite=Lax; Max-Age={}",
        TEN_COOKIE,
        ma,
        7 * 24 * 3600
    )
}

/// Cookie xoá phiên khi đăng xuất.
pub fn cookie_xoa_phien() -> String {
    format!("{}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0", TEN_COOKIE)
}

/// Cookie nhớ mã máy cấp hàng của máy này (một chữ cái A–Z, 10 năm).
pub fn cookie_ma_may(ma: &str) -> String {
    format!(
        "{}={}; Path=/; SameSite=Lax; Max-Age={}",
        TEN_COOKIE_MA_MAY,
        ma,
        10 * 365 * 24 * 3600
    )
}
