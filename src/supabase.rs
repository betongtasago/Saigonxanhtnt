// =====================================================================
// src/supabase.rs
// Gọi Supabase qua REST: Auth (đăng nhập / làm mới token) và PostgREST
// (đọc ghi bảng, gọi hàm RPC) bằng publishable key — quyền thật vẫn do
// RLS trong database quyết định theo token của người đang đăng nhập.
// =====================================================================

use std::sync::Arc;
use std::time::Duration;

use serde_json::{json, Value};

use crate::config::Config;

#[derive(Debug, Clone)]
pub struct ApiError {
    pub code: String,
    pub message: String,
}

impl ApiError {
    pub fn moi(message: impl Into<String>) -> Self {
        Self {
            code: String::new(),
            message: message.into(),
        }
    }

    /// Câu tiếng Việt để hiện cho người dùng.
    pub fn hien_thi(&self) -> String {
        if self.code == "MANG" {
            return self.message.clone();
        }
        if self.code == "23505" {
            return "Dữ liệu bị trùng với bản đã có.".to_string();
        }
        let m = self.message.to_lowercase();
        if m.contains("invalid login credentials") {
            return "Sai email hoặc mật khẩu. Kiểm tra lại rồi thử lần nữa.".to_string();
        }
        if m.contains("email not confirmed") {
            return "Tài khoản chưa được xác nhận. Liên hệ quản trị viên để xác nhận hộ."
                .to_string();
        }
        if m.contains("too many requests") || m.contains("rate limit") {
            return "Thử sai quá nhiều lần. Chờ khoảng 1 phút rồi thử lại.".to_string();
        }
        if m.contains("user not found") {
            return "Email này chưa có tài khoản. Liên hệ quản trị viên để được cấp.".to_string();
        }
        // Thông báo từ trigger / hàm trong database đã là tiếng Việt.
        if self.message.chars().any(|c| (c as u32) > 127) {
            return self.message.clone();
        }
        if self.code == "42501"
            || m.contains("row-level security")
            || m.contains("permission denied")
        {
            return "Bạn không có quyền thực hiện thao tác này.".to_string();
        }
        if m.contains("jwt") && (m.contains("expired") || m.contains("invalid")) {
            return "Phiên đăng nhập đã hết hạn. Tải lại trang để đăng nhập lại.".to_string();
        }
        format!("Máy chủ báo lỗi: {}", self.message)
    }
}

fn loi_mang(e: reqwest::Error) -> ApiError {
    ApiError {
        code: "MANG".to_string(),
        message: format!("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại. ({e})"),
    }
}

pub struct KetQuaDangNhap {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_at: i64,
    pub user_id: String,
    pub email: String,
}

pub struct Supabase {
    pub cfg: Arc<Config>,
    http: reqwest::Client,
}

impl Supabase {
    pub fn new(cfg: Arc<Config>) -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(25))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self { cfg, http }
    }

    async fn doc_loi(resp: reqwest::Response) -> ApiError {
        let trang_thai = resp.status();
        let text = resp.text().await.unwrap_or_default();
        let mut code = String::new();
        let mut message = text.trim().to_string();
        if let Ok(v) = serde_json::from_str::<Value>(&text) {
            if let Some(c) = v.get("code") {
                code = match c {
                    Value::String(s) => s.clone(),
                    Value::Number(n) => n.to_string(),
                    _ => code,
                };
            }
            if let Some(ec) = v.get("error_code").and_then(|x| x.as_str()) {
                if code.is_empty() {
                    code = ec.to_string();
                }
            }
            if let Some(m) = v.get("msg").and_then(|x| x.as_str()) {
                message = m.to_string();
            } else if let Some(m) = v.get("error_description").and_then(|x| x.as_str()) {
                message = m.to_string();
            } else if let Some(m) = v.get("message").and_then(|x| x.as_str()) {
                message = m.to_string();
            } else if let Some(m) = v.get("error").and_then(|x| x.as_str()) {
                message = m.to_string();
            }
        }
        if message.trim().is_empty() {
            message = format!("Máy chủ trả lỗi {}", trang_thai.as_u16());
        }
        ApiError { code, message }
    }

    fn doc_phien(v: Value) -> Result<KetQuaDangNhap, ApiError> {
        let access_token = v
            .get("access_token")
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string();
        let refresh_token = v
            .get("refresh_token")
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string();
        if access_token.is_empty() {
            return Err(ApiError::moi("Máy chủ đăng nhập không trả về token."));
        }
        let expires_at = v
            .get("expires_at")
            .and_then(|x| x.as_i64())
            .unwrap_or_else(|| {
                let con_lai = v.get("expires_in").and_then(|x| x.as_i64()).unwrap_or(3600);
                crate::session::bay_gio() + con_lai
            });
        let user = v.get("user").cloned().unwrap_or(Value::Null);
        let user_id = user
            .get("id")
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string();
        let email = user
            .get("email")
            .and_then(|x| x.as_str())
            .unwrap_or("")
            .to_string();
        Ok(KetQuaDangNhap {
            access_token,
            refresh_token,
            expires_at,
            user_id,
            email,
        })
    }

    /// Đăng nhập email + mật khẩu qua Supabase Auth.
    pub async fn dang_nhap(&self, email: &str, mat_khau: &str) -> Result<KetQuaDangNhap, ApiError> {
        let url = format!(
            "{}/auth/v1/token?grant_type=password",
            self.cfg.supabase_url
        );
        let resp = self
            .http
            .post(&url)
            .header("apikey", &self.cfg.supabase_anon_key)
            .header("Content-Type", "application/json")
            .json(&json!({ "email": email, "password": mat_khau }))
            .send()
            .await
            .map_err(loi_mang)?;
        if !resp.status().is_success() {
            return Err(Self::doc_loi(resp).await);
        }
        let v: Value = resp.json().await.map_err(loi_mang)?;
        Self::doc_phien(v)
    }

    /// Làm mới token bằng refresh token.
    pub async fn lam_moi(&self, refresh_token: &str) -> Result<KetQuaDangNhap, ApiError> {
        let url = format!(
            "{}/auth/v1/token?grant_type=refresh_token",
            self.cfg.supabase_url
        );
        let resp = self
            .http
            .post(&url)
            .header("apikey", &self.cfg.supabase_anon_key)
            .header("Content-Type", "application/json")
            .json(&json!({ "refresh_token": refresh_token }))
            .send()
            .await
            .map_err(loi_mang)?;
        if !resp.status().is_success() {
            return Err(Self::doc_loi(resp).await);
        }
        let v: Value = resp.json().await.map_err(loi_mang)?;
        Self::doc_phien(v)
    }

    fn yeu_cau_rest(
        &self,
        method: reqwest::Method,
        token: &str,
        duong: &str,
    ) -> reqwest::RequestBuilder {
        let url = format!("{}{}", self.cfg.supabase_url, duong);
        self.http
            .request(method, &url)
            .header("apikey", &self.cfg.supabase_anon_key)
            .header("Authorization", format!("Bearer {token}"))
            .header("Accept", "application/json")
    }

    pub async fn select(
        &self,
        token: &str,
        bang: &str,
        truy_van: &[(&str, String)],
    ) -> Result<Vec<Value>, ApiError> {
        let duong = format!("/rest/v1/{bang}");
        let resp = self
            .yeu_cau_rest(reqwest::Method::GET, token, &duong)
            .query(truy_van)
            .send()
            .await
            .map_err(loi_mang)?;
        if !resp.status().is_success() {
            return Err(Self::doc_loi(resp).await);
        }
        let v: Value = resp.json().await.map_err(loi_mang)?;
        Ok(v.as_array().cloned().unwrap_or_default())
    }

    pub async fn insert(
        &self,
        token: &str,
        bang: &str,
        du_lieu: &Value,
    ) -> Result<Value, ApiError> {
        let duong = format!("/rest/v1/{bang}");
        let resp = self
            .yeu_cau_rest(reqwest::Method::POST, token, &duong)
            .header("Content-Type", "application/json")
            .header("Prefer", "return=representation")
            .json(du_lieu)
            .send()
            .await
            .map_err(loi_mang)?;
        if !resp.status().is_success() {
            return Err(Self::doc_loi(resp).await);
        }
        let v: Value = resp.json().await.map_err(loi_mang)?;
        Ok(v.as_array()
            .and_then(|a| a.first().cloned())
            .unwrap_or(Value::Null))
    }

    /// Chèn hoặc gộp dòng theo khóa unique (PostgREST upsert):
    /// POST kèm `on_conflict` và Prefer resolution=merge-duplicates.
    pub async fn upsert(
        &self,
        token: &str,
        bang: &str,
        truy_van: &[(&str, String)],
        du_lieu: &Value,
    ) -> Result<Value, ApiError> {
        let duong = format!("/rest/v1/{bang}");
        let resp = self
            .yeu_cau_rest(reqwest::Method::POST, token, &duong)
            .query(truy_van)
            .header("Content-Type", "application/json")
            .header("Prefer", "resolution=merge-duplicates,return=representation")
            .json(du_lieu)
            .send()
            .await
            .map_err(loi_mang)?;
        if !resp.status().is_success() {
            return Err(Self::doc_loi(resp).await);
        }
        let v: Value = resp.json().await.map_err(loi_mang)?;
        Ok(v.as_array()
            .and_then(|a| a.first().cloned())
            .unwrap_or(Value::Null))
    }

    pub async fn update(
        &self,
        token: &str,
        bang: &str,
        truy_van: &[(&str, String)],
        du_lieu: &Value,
    ) -> Result<Vec<Value>, ApiError> {
        let duong = format!("/rest/v1/{bang}");
        let resp = self
            .yeu_cau_rest(reqwest::Method::PATCH, token, &duong)
            .query(truy_van)
            .header("Content-Type", "application/json")
            .header("Prefer", "return=representation")
            .json(du_lieu)
            .send()
            .await
            .map_err(loi_mang)?;
        if !resp.status().is_success() {
            return Err(Self::doc_loi(resp).await);
        }
        let v: Value = resp.json().await.map_err(loi_mang)?;
        Ok(v.as_array().cloned().unwrap_or_default())
    }

    pub async fn delete(
        &self,
        token: &str,
        bang: &str,
        truy_van: &[(&str, String)],
    ) -> Result<Vec<Value>, ApiError> {
        let duong = format!("/rest/v1/{bang}");
        let resp = self
            .yeu_cau_rest(reqwest::Method::DELETE, token, &duong)
            .query(truy_van)
            .header("Prefer", "return=representation")
            .send()
            .await
            .map_err(loi_mang)?;
        if !resp.status().is_success() {
            return Err(Self::doc_loi(resp).await);
        }
        let v: Value = resp.json().await.map_err(loi_mang)?;
        Ok(v.as_array().cloned().unwrap_or_default())
    }

    pub async fn rpc(&self, token: &str, ham: &str, du_lieu: &Value) -> Result<Value, ApiError> {
        let duong = format!("/rest/v1/rpc/{ham}");
        let resp = self
            .yeu_cau_rest(reqwest::Method::POST, token, &duong)
            .header("Content-Type", "application/json")
            .json(du_lieu)
            .send()
            .await
            .map_err(loi_mang)?;
        if !resp.status().is_success() {
            return Err(Self::doc_loi(resp).await);
        }
        // Hàm SQL trả về void: PostgREST trả 204 và thân rỗng.
        let text = resp.text().await.map_err(loi_mang)?;
        if text.trim().is_empty() {
            return Ok(Value::Null);
        }
        serde_json::from_str(&text)
            .map_err(|e| ApiError::moi(format!("Máy chủ trả dữ liệu không đọc được: {e}")))
    }
}
