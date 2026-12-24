// =====================================================================
// src/repo.rs
// Các câu đọc/ghi Supabase (PostgREST) dùng cho trang Đơn hàng, Cấp hàng
// và In phiếu — bản Rust của những hàm tương ứng trong js/db.js.
// =====================================================================

use serde::Deserialize;
use serde_json::{json, Value};

use crate::supabase::{ApiError, Supabase};

fn tu_json<T: serde::de::DeserializeOwned>(v: Value) -> Result<T, ApiError> {
    serde_json::from_value(v).map_err(|e| ApiError::moi(format!("Dữ liệu không đúng dạng: {e}")))
}

fn tu_danh_sach<T: serde::de::DeserializeOwned>(ds: Vec<Value>) -> Result<Vec<T>, ApiError> {
    ds.into_iter().map(tu_json).collect()
}

// ---------------------------------------------------------------------
// Hồ sơ người dùng
// ---------------------------------------------------------------------

#[derive(Deserialize, Clone, Debug, Default)]
pub struct HoSo {
    pub id: String,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub ho_ten: String,
    #[serde(default)]
    pub vai_tro: String,
    #[serde(default = "mac_dinh_active")]
    pub active: bool,
}

fn mac_dinh_active() -> bool {
    true
}

pub async fn doc_ho_so(
    sb: &Supabase,
    token: &str,
    user_id: &str,
) -> Result<Option<HoSo>, ApiError> {
    let rows = sb
        .select(
            token,
            "profiles",
            &[
                ("select", "id,email,ho_ten,vai_tro,active".to_string()),
                ("id", format!("eq.{user_id}")),
                ("limit", "1".to_string()),
            ],
        )
        .await?;
    match rows.into_iter().next() {
        Some(v) => Ok(Some(tu_json(v)?)),
        None => Ok(None),
    }
}

// ---------------------------------------------------------------------
// Danh mục
// ---------------------------------------------------------------------

#[derive(Deserialize, Clone, Debug, Default)]
pub struct KhachHang {
    pub id: String,
    #[serde(default)]
    pub ma: String,
    #[serde(default)]
    pub ten: String,
    #[serde(default)]
    pub dia_chi: String,
    #[serde(default)]
    pub dien_thoai: String,
    #[serde(default)]
    pub active: Option<bool>,
}

#[derive(Deserialize, Clone, Debug, Default)]
pub struct CongTrinh {
    pub id: String,
    #[serde(default)]
    pub ma: String,
    #[serde(default)]
    pub ten: String,
    #[serde(default)]
    pub khach_hang_id: Option<String>,
    #[serde(default)]
    pub dia_diem: Option<String>,
    #[serde(default)]
    pub so_km: Option<f64>,
    #[serde(default)]
    pub active: Option<bool>,
}

#[derive(Deserialize, Clone, Debug, Default)]
pub struct MacBeTong {
    pub id: String,
    #[serde(default)]
    pub ma_mac: String,
    #[serde(default)]
    pub ten_mac: String,
    #[serde(default)]
    pub do_sut: String,
    #[serde(default)]
    pub don_vi: String,
    #[serde(default)]
    pub active: Option<bool>,
}

#[derive(Deserialize, Clone, Debug, Default)]
pub struct TaiDiXe {
    pub id: String,
    #[serde(default)]
    pub ma: String,
    #[serde(default)]
    pub ho_ten: String,
    #[serde(default)]
    pub dien_thoai: String,
    #[serde(default)]
    pub user_id: Option<String>,
    #[serde(default)]
    pub active: Option<bool>,
}

#[derive(Deserialize, Clone, Debug, Default)]
pub struct Xe {
    pub id: String,
    #[serde(default)]
    pub ma: String,
    #[serde(default)]
    pub bien_so: String,
    #[serde(default)]
    pub tai_xe_id: Option<String>,
    #[serde(default)]
    pub cong_suat_m3: Option<f64>,
    #[serde(default)]
    pub bi_xe_kg: Option<f64>,
    #[serde(default)]
    pub active: Option<bool>,
}

pub async fn ds_khach_hang(sb: &Supabase, token: &str) -> Result<Vec<KhachHang>, ApiError> {
    let rows = sb
        .select(
            token,
            "khach_hang",
            &[
                ("select", "id,ma,ten,dia_chi,dien_thoai,active".to_string()),
                ("order", "ten.asc".to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

pub async fn ds_cong_trinh(sb: &Supabase, token: &str) -> Result<Vec<CongTrinh>, ApiError> {
    let rows = sb
        .select(
            token,
            "cong_trinh",
            &[
                (
                    "select",
                    "id,ma,ten,khach_hang_id,dia_diem,so_km,active".to_string(),
                ),
                ("order", "ten.asc".to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

pub async fn ds_mac_be_tong(sb: &Supabase, token: &str) -> Result<Vec<MacBeTong>, ApiError> {
    let rows = sb
        .select(
            token,
            "mac_be_tong",
            &[
                ("select", "id,ma_mac,ten_mac,do_sut,don_vi,active".to_string()),
                ("order", "ma_mac.asc".to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

pub async fn ds_tai_di_xe(sb: &Supabase, token: &str) -> Result<Vec<TaiDiXe>, ApiError> {
    let rows = sb
        .select(
            token,
            "tai_di_xe",
            &[
                (
                    "select",
                    "id,ma,ho_ten,dien_thoai,user_id,active".to_string(),
                ),
                ("order", "ho_ten.asc".to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

pub async fn ds_xe(sb: &Supabase, token: &str) -> Result<Vec<Xe>, ApiError> {
    let rows = sb
        .select(
            token,
            "xe",
            &[
                (
                    "select",
                    "id,ma,bien_so,tai_xe_id,cong_suat_m3,bi_xe_kg,active".to_string(),
                ),
                ("order", "bien_so.asc".to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

// ---------------------------------------------------------------------
// Đơn hàng
// ---------------------------------------------------------------------

#[derive(Deserialize, Clone, Debug, Default)]
pub struct DonHang {
    pub id: String,
    #[serde(default)]
    pub loai: String,
    #[serde(default)]
    pub so_don: String,
    #[serde(default)]
    pub don_goc_id: Option<String>,
    #[serde(default)]
    pub don_goc_so: String,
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
    pub hang_muc: String,
    #[serde(default)]
    pub ngay_giao: String,
    #[serde(default)]
    pub mac_be_tong_id: Option<String>,
    #[serde(default)]
    pub ma_mac: String,
    #[serde(default)]
    pub mac_be_tong_ten: String,
    #[serde(default)]
    pub do_sut: String,
    #[serde(default)]
    pub cap_ben: String,
    #[serde(default)]
    pub phu_gia: String,
    #[serde(default)]
    pub don_vi: String,
    #[serde(default)]
    pub khoi_luong: Option<f64>,
    #[serde(default)]
    pub bttd: Option<f64>,
    #[serde(default)]
    pub loai_bom: Option<String>,
    #[serde(default)]
    pub nv_giao_nhan: String,
    #[serde(default)]
    pub ghi_chu: String,
    #[serde(default)]
    pub trang_thai: Option<String>,
    #[serde(default)]
    pub nguoi_tao_ten: String,
    #[serde(default)]
    pub created_at: Option<String>,
}

fn lam_sach_tim_kiem(q: &str) -> String {
    q.chars()
        .filter(|c| !matches!(c, ',' | '(' | ')' | '%' | '\\' | '"' | '*'))
        .take(80)
        .collect::<String>()
        .trim()
        .to_string()
}

pub async fn ds_don_hang(
    sb: &Supabase,
    token: &str,
    loai: &str,
    ngay: Option<&str>,
    q: Option<&str>,
) -> Result<Vec<DonHang>, ApiError> {
    let mut params: Vec<(&str, String)> = vec![
        ("select", "*".to_string()),
        ("loai", format!("eq.{loai}")),
        ("or", "(trang_thai.eq.moi,trang_thai.is.null)".to_string()),
    ];
    if let Some(n) = ngay {
        params.push(("ngay_giao", format!("eq.{n}")));
    }
    if let Some(tu_goc) = q {
        let tu = lam_sach_tim_kiem(tu_goc);
        if !tu.is_empty() {
            params.push((
                "or",
                format!(
                    "(so_don.ilike.*{tu}*,khach_hang_ten.ilike.*{tu}*,cong_trinh_ten.ilike.*{tu}*,ma_mac.ilike.*{tu}*)"
                ),
            ));
        }
    }
    params.push(("order", "ngay_giao.desc,created_at.desc".to_string()));
    params.push(("limit", "300".to_string()));
    let rows = sb.select(token, "don_hang", &params).await?;
    tu_danh_sach(rows)
}

pub async fn doc_don_hang(
    sb: &Supabase,
    token: &str,
    id: &str,
) -> Result<Option<DonHang>, ApiError> {
    let rows = sb
        .select(
            token,
            "don_hang",
            &[
                ("select", "*".to_string()),
                ("id", format!("eq.{id}")),
                ("limit", "1".to_string()),
            ],
        )
        .await?;
    match rows.into_iter().next() {
        Some(v) => Ok(Some(tu_json(v)?)),
        None => Ok(None),
    }
}

pub async fn tao_don_hang(
    sb: &Supabase,
    token: &str,
    du_lieu: &Value,
) -> Result<DonHang, ApiError> {
    let v = sb.insert(token, "don_hang", du_lieu).await?;
    if v.is_null() {
        return Err(ApiError::moi("Không lưu được đơn hàng."));
    }
    tu_json(v)
}

pub async fn sua_don_hang(
    sb: &Supabase,
    token: &str,
    id: &str,
    du_lieu: &Value,
) -> Result<Option<DonHang>, ApiError> {
    let rows = sb
        .update(
            token,
            "don_hang",
            &[("id", format!("eq.{id}"))],
            du_lieu,
        )
        .await?;
    match rows.into_iter().next() {
        Some(v) => Ok(Some(tu_json(v)?)),
        None => Ok(None),
    }
}

pub async fn huy_don_hang(
    sb: &Supabase,
    token: &str,
    id: &str,
    ly_do: &str,
) -> Result<Option<DonHang>, ApiError> {
    let rows = sb
        .update(
            token,
            "don_hang",
            &[("id", format!("eq.{id}"))],
            &json!({ "trang_thai": "huy", "ly_do_huy": ly_do }),
        )
        .await?;
    match rows.into_iter().next() {
        Some(v) => Ok(Some(tu_json(v)?)),
        None => Ok(None),
    }
}

pub async fn sao_chep_don_hang(
    sb: &Supabase,
    token: &str,
    id: &str,
) -> Result<Value, ApiError> {
    sb.rpc(token, "sao_chep_don_hang", &json!({ "p_id": id }))
        .await
}

pub async fn tao_cong_trinh(
    sb: &Supabase,
    token: &str,
    ten: &str,
    khach_hang_id: Option<&str>,
    dia_diem: &str,
) -> Result<CongTrinh, ApiError> {
    let v = sb
        .insert(
            token,
            "cong_trinh",
            &json!({
                "ten": ten,
                "khach_hang_id": khach_hang_id,
                "dia_diem": dia_diem,
            }),
        )
        .await?;
    if v.is_null() {
        return Err(ApiError::moi("Không thêm được công trình."));
    }
    tu_json(v)
}

// ---------------------------------------------------------------------
// Phiếu giao nhận
// ---------------------------------------------------------------------

#[derive(Deserialize, Clone, Debug, Default)]
pub struct Phieu {
    pub id: String,
    #[serde(default)]
    pub so_phieu: String,
    #[serde(default)]
    pub ky_hieu: String,
    #[serde(default)]
    pub ngay_lap: Option<String>,
    #[serde(default)]
    pub so_trang: String,
    #[serde(default)]
    pub don_hang_id: Option<String>,
    #[serde(default)]
    pub khach_hang_ten: String,
    #[serde(default)]
    pub cong_trinh_ten: String,
    #[serde(default)]
    pub dia_diem: String,
    #[serde(default)]
    pub hang_muc: String,
    #[serde(default)]
    pub ngay_giao: String,
    #[serde(default)]
    pub ma_mac: String,
    #[serde(default)]
    pub mac_be_tong_ten: String,
    #[serde(default)]
    pub don_vi: String,
    #[serde(default)]
    pub do_sut: String,
    #[serde(default)]
    pub cap_ben: String,
    #[serde(default)]
    pub phu_gia: String,
    #[serde(default)]
    pub luong_xuat: Option<f64>,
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
    pub gio_khoi_hanh: Option<String>,
    #[serde(default)]
    pub gio_den: Option<String>,
    #[serde(default)]
    pub gio_xa_bom: Option<String>,
    #[serde(default)]
    pub gio_cham_dut: Option<String>,
    #[serde(default)]
    pub chu_ky_nguoi_dieu_hanh: Option<String>,
    #[serde(default)]
    pub chu_ky_luc: Option<String>,
    #[serde(default)]
    pub thiet_bi: String,
    #[serde(default)]
    pub so_thu_tu: Option<i64>,
    #[serde(default)]
    pub trang_thai: Option<String>,
    #[serde(default)]
    pub ly_do_huy: Option<String>,
    #[serde(default)]
    pub version: Option<i64>,
    #[serde(default)]
    pub created_at: Option<String>,
}

const COT_PHIEU_CUA_DON: &str = "id, so_phieu, ngay_giao, luong_xuat, don_vi, tai_xe_id, tai_xe_ten, \
xe_id, so_xe, niem_chi, ghi_chu, so_km, bttd, loai_chuyen, loai_bom, nv_giao_nhan, \
gio_khoi_hanh, gio_den, gio_xa_bom, gio_cham_dut, chu_ky_luc, version, trang_thai, created_at, \
don_hang_id, khach_hang_ten, cong_trinh_ten, dia_diem, hang_muc, ma_mac, mac_be_tong_ten, do_sut, cap_ben, phu_gia";

pub async fn ds_phieu_cua_don(
    sb: &Supabase,
    token: &str,
    don_hang_id: &str,
) -> Result<Vec<Phieu>, ApiError> {
    let rows = sb
        .select(
            token,
            "phieu",
            &[
                ("select", COT_PHIEU_CUA_DON.to_string()),
                ("don_hang_id", format!("eq.{don_hang_id}")),
                ("order", "created_at.asc".to_string()),
                ("limit", "200".to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

pub async fn doc_phieu(
    sb: &Supabase,
    token: &str,
    id: &str,
) -> Result<Option<Phieu>, ApiError> {
    let rows = sb
        .select(
            token,
            "phieu",
            &[
                ("select", "*".to_string()),
                ("id", format!("eq.{id}")),
                ("limit", "1".to_string()),
            ],
        )
        .await?;
    match rows.into_iter().next() {
        Some(v) => Ok(Some(tu_json(v)?)),
        None => Ok(None),
    }
}

pub async fn doc_phieu_theo_so(
    sb: &Supabase,
    token: &str,
    so_phieu: &str,
) -> Result<Option<Phieu>, ApiError> {
    let rows = sb
        .select(
            token,
            "phieu",
            &[
                ("select", "*".to_string()),
                ("so_phieu", format!("eq.{so_phieu}")),
                ("limit", "1".to_string()),
            ],
        )
        .await?;
    match rows.into_iter().next() {
        Some(v) => Ok(Some(tu_json(v)?)),
        None => Ok(None),
    }
}

/// Cột cộng dồn `cong_don` của phiếu — đọc từ view v_phieu (Postgres tính).
pub async fn cong_don_cua_phieu(
    sb: &Supabase,
    token: &str,
    id: &str,
) -> Result<Option<f64>, ApiError> {
    let rows = sb
        .select(
            token,
            "v_phieu",
            &[
                ("select", "cong_don".to_string()),
                ("id", format!("eq.{id}")),
                ("limit", "1".to_string()),
            ],
        )
        .await?;
    Ok(rows
        .into_iter()
        .next()
        .and_then(|v| v.get("cong_don").and_then(|x| x.as_f64())))
}

pub async fn tao_phieu(sb: &Supabase, token: &str, du_lieu: &Value) -> Result<Phieu, ApiError> {
    let v = sb.insert(token, "phieu", du_lieu).await?;
    if v.is_null() {
        return Err(ApiError::moi("Không lưu được phiếu."));
    }
    tu_json(v)
}

pub async fn sua_phieu(
    sb: &Supabase,
    token: &str,
    id: &str,
    version: i64,
    du_lieu: &Value,
) -> Result<Option<Phieu>, ApiError> {
    let rows = sb
        .update(
            token,
            "phieu",
            &[
                ("id", format!("eq.{id}")),
                ("version", format!("eq.{version}")),
            ],
            du_lieu,
        )
        .await?;
    match rows.into_iter().next() {
        Some(v) => Ok(Some(tu_json(v)?)),
        None => Ok(None),
    }
}

pub async fn xoa_phieu(sb: &Supabase, token: &str, id: &str) -> Result<bool, ApiError> {
    let rows = sb
        .delete(token, "phieu", &[("id", format!("eq.{id}"))])
        .await?;
    Ok(!rows.is_empty())
}

pub async fn so_thu_tu_tiep_theo(
    sb: &Supabase,
    token: &str,
    thiet_bi: &str,
) -> Result<i64, ApiError> {
    let v = sb
        .rpc(token, "so_thu_tu_tiep_theo", &json!({ "p_thiet_bi": thiet_bi }))
        .await?;
    if let Some(n) = v.as_i64() {
        return Ok(n);
    }
    if let Some(f) = v.as_f64() {
        return Ok(f as i64);
    }
    if let Some(s) = v.as_str() {
        if let Ok(n) = s.parse::<i64>() {
            return Ok(n);
        }
    }
    Ok(1)
}


// ---------------------------------------------------------------------
// BÁO CÁO NGÀY
// ---------------------------------------------------------------------

use crate::bao_cao::{DongNgay, PhieuNgay};

/// Toàn bộ phiếu của một ngày (đọc view v_phieu, RLS vẫn lọc theo quyền).
pub async fn ds_phieu_bao_cao(
    sb: &Supabase,
    token: &str,
    ngay: &str,
) -> Result<Vec<PhieuNgay>, ApiError> {
    let rows = sb
        .select(
            token,
            "v_phieu",
            &[
                (
                    "select",
                    "id,so_phieu,khach_hang_id,khach_hang_ten,cong_trinh_id,cong_trinh_ten,\
dia_diem,ma_mac,mac_be_tong_ten,do_sut,hang_muc,luong_xuat,don_vi,loai_bom,\
gio_khoi_hanh,gio_den,gio_xa_bom,gio_cham_dut,nv_giao_nhan,tai_xe_ten,so_xe,\
trang_thai,created_at,updated_at"
                        .to_string(),
                ),
                ("ngay_giao", format!("eq.{ngay}")),
                ("order", "created_at.asc".to_string()),
                ("limit", "2000".to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

/// Tổng khối lượng (không tính hủy) theo từng ngày trong khoảng.
pub async fn ds_tong_hop_ngay(
    sb: &Supabase,
    token: &str,
    tu_ngay: &str,
    den_ngay: &str,
) -> Result<Vec<DongNgay>, ApiError> {
    let rows = sb
        .select(
            token,
            "v_tong_hop_theo_ngay",
            &[
                (
                    "select",
                    "ngay_giao,so_chuyen,tong_khoi_luong".to_string(),
                ),
                ("ngay_giao", format!("gte.{tu_ngay}")),
                ("ngay_giao", format!("lte.{den_ngay}")),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}


// ---------------------------------------------------------------------
// DỮ LIỆU CHUYẾN
// ---------------------------------------------------------------------

use crate::chuyen::{PhieuChuyen, TaiXeChuyen, XeChuyen};

/// Toàn bộ chuyến (mọi phiếu, mọi đơn hàng) — đọc thẳng bảng phieu,
/// cùng nguồn với trang in phiếu. Mới nhất trước, tối đa 2000 dòng.
pub async fn ds_chuyen(sb: &Supabase, token: &str) -> Result<Vec<PhieuChuyen>, ApiError> {
    let rows = sb
        .select(
            token,
            "phieu",
            &[
                (
                    "select",
                    "id, so_phieu, ngay_giao, khach_hang_ten, cong_trinh_ten, hang_muc, \
ma_mac, mac_be_tong_ten, do_sut, don_vi, cap_ben, phu_gia, luong_xuat, so_km, bttd, \
loai_chuyen, loai_bom, nv_giao_nhan, cong_trinh_id, dia_diem, ghi_chu, \
tai_xe_id, tai_xe_ten, xe_id, so_xe, niem_chi, \
gio_khoi_hanh, gio_den, gio_xa_bom, gio_cham_dut, \
trang_thai, don_hang_id, created_at"
                        .to_string(),
                ),
                ("order", "ngay_giao.desc,created_at.desc".to_string()),
                ("limit", "2000".to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

/// Danh mục tài xế (gồm cả ngừng dùng) cho bảng tổng hợp theo tài xế.
pub async fn ds_tai_xe_chuyen(sb: &Supabase, token: &str) -> Result<Vec<TaiXeChuyen>, ApiError> {
    let rows = sb
        .select(
            token,
            "tai_di_xe",
            &[
                ("select", "id,ma,ho_ten,active".to_string()),
                ("order", "ho_ten.asc".to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

/// Danh mục xe (gồm cả ngừng dùng) cho bộ lọc theo biển số và mã xe.
pub async fn ds_xe_chuyen(sb: &Supabase, token: &str) -> Result<Vec<XeChuyen>, ApiError> {
    let rows = sb
        .select(
            token,
            "xe",
            &[
                ("select", "id,ma,bien_so,active".to_string()),
                ("order", "bien_so.asc".to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}


// ---------------------------------------------------------------------
// GHI DANH MỤC (dùng chung: thêm / sửa / xóa một dòng)
// ---------------------------------------------------------------------

pub async fn them_bang(
    sb: &Supabase,
    token: &str,
    bang: &str,
    du_lieu: &Value,
) -> Result<(), ApiError> {
    let v = sb.insert(token, bang, du_lieu).await?;
    if v.is_null() {
        return Err(ApiError::moi("Không lưu được dữ liệu."));
    }
    Ok(())
}

pub async fn sua_bang(
    sb: &Supabase,
    token: &str,
    bang: &str,
    id: &str,
    du_lieu: &Value,
) -> Result<bool, ApiError> {
    let rows = sb
        .update(token, bang, &[("id", format!("eq.{id}"))], du_lieu)
        .await?;
    Ok(!rows.is_empty())
}

pub async fn xoa_bang(
    sb: &Supabase,
    token: &str,
    bang: &str,
    id: &str,
) -> Result<bool, ApiError> {
    let rows = sb.delete(token, bang, &[("id", format!("eq.{id}"))]).await?;
    Ok(!rows.is_empty())
}

// ---------------------------------------------------------------------
// TRANG QUẢN TRỊ: tài khoản, lịch sử thao tác, khôi phục đơn
// ---------------------------------------------------------------------

#[derive(Deserialize, Clone, Debug, Default)]
pub struct HoSoDayDu {
    pub id: String,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub ho_ten: String,
    #[serde(default)]
    pub vai_tro: String,
    #[serde(default = "mac_dinh_active")]
    pub active: bool,
    #[serde(default)]
    pub created_at: Option<String>,
}

pub async fn ds_tat_ca_ho_so(sb: &Supabase, token: &str) -> Result<Vec<HoSoDayDu>, ApiError> {
    let rows = sb
        .select(
            token,
            "profiles",
            &[
                (
                    "select",
                    "id,email,ho_ten,vai_tro,active,created_at".to_string(),
                ),
                ("order", "created_at.asc".to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

pub async fn tao_tai_khoan(
    sb: &Supabase,
    token: &str,
    email: &str,
    mat_khau: &str,
    ho_ten: &str,
    vai_tro: &str,
) -> Result<(), ApiError> {
    sb.rpc(
        token,
        "tao_tai_khoan",
        &json!({
            "p_email": email,
            "p_mat_khau": mat_khau,
            "p_ho_ten": ho_ten,
            "p_vai_tro": vai_tro,
        }),
    )
    .await
    .map(|_| ())
}

pub async fn dat_lai_mat_khau(
    sb: &Supabase,
    token: &str,
    user_id: &str,
    mat_khau: &str,
) -> Result<(), ApiError> {
    sb.rpc(
        token,
        "dat_lai_mat_khau",
        &json!({ "p_user_id": user_id, "p_mat_khau": mat_khau }),
    )
    .await
    .map(|_| ())
}

pub async fn xoa_tai_khoan(sb: &Supabase, token: &str, user_id: &str) -> Result<(), ApiError> {
    sb.rpc(token, "xoa_tai_khoan", &json!({ "p_user_id": user_id }))
        .await
        .map(|_| ())
}

#[derive(Deserialize, Clone, Debug, Default)]
pub struct TaiKhoanTaiXe {
    pub id: String,
    #[serde(default)]
    pub ho_ten: String,
}

pub async fn ds_tai_khoan_tai_xe(
    sb: &Supabase,
    token: &str,
) -> Result<Vec<TaiKhoanTaiXe>, ApiError> {
    let v = sb.rpc(token, "ds_tai_khoan_tai_xe", &json!({})).await?;
    let arr = v.as_array().cloned().unwrap_or_default();
    tu_danh_sach(arr)
}

#[derive(Deserialize, Clone, Debug, Default)]
pub struct NhatKy {
    #[serde(default)]
    pub id: i64,
    #[serde(default)]
    pub bang: String,
    #[serde(default)]
    pub ban_ghi_id: Option<String>,
    #[serde(default)]
    pub hanh_dong: String,
    #[serde(default)]
    pub nguoi_ten: String,
    #[serde(default)]
    pub luc: Option<String>,
    #[serde(default)]
    pub ly_do: Option<String>,
    #[serde(default)]
    pub gia_tri_truoc: Option<Value>,
    #[serde(default)]
    pub gia_tri_sau: Option<Value>,
}

pub async fn ds_nhat_ky(
    sb: &Supabase,
    token: &str,
    gioi_han: u32,
) -> Result<Vec<NhatKy>, ApiError> {
    let rows = sb
        .select(
            token,
            "nhat_ky",
            &[
                (
                    "select",
                    "id,bang,ban_ghi_id,hanh_dong,nguoi_ten,luc,ly_do,gia_tri_truoc,gia_tri_sau"
                        .to_string(),
                ),
                ("order", "luc.desc".to_string()),
                ("limit", gioi_han.to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

pub async fn xoa_dong_nhat_ky(sb: &Supabase, token: &str, id: i64) -> Result<(), ApiError> {
    sb.rpc(token, "xoa_dong_nhat_ky", &json!({ "p_id": id }))
        .await
        .map(|_| ())
}

/// Danh sách đơn hàng gồm cả đơn đã hủy / đã xóa (để biết đơn nào còn
/// hủy mà hiện nút Khôi phục trong Lịch sử thao tác).
pub async fn ds_don_hang_gom_huy(
    sb: &Supabase,
    token: &str,
    gioi_han: u32,
) -> Result<Vec<DonHang>, ApiError> {
    let rows = sb
        .select(
            token,
            "don_hang",
            &[
                ("select", "*".to_string()),
                ("order", "ngay_giao.desc,created_at.desc".to_string()),
                ("limit", gioi_han.to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

/// Khôi phục đơn đã hủy HOẶC đã xóa về trạng thái Mới.
pub async fn khoi_phuc_don_hang(
    sb: &Supabase,
    token: &str,
    id: &str,
) -> Result<Option<DonHang>, ApiError> {
    let rows = sb
        .update(
            token,
            "don_hang",
            &[
                ("id", format!("eq.{id}")),
                ("trang_thai", "in.(huy,xoa)".to_string()),
            ],
            &json!({ "trang_thai": "moi", "ly_do_huy": null }),
        )
        .await?;
    match rows.into_iter().next() {
        Some(v) => Ok(Some(tu_json(v)?)),
        None => Ok(None),
    }
}

/// Đánh dấu đơn đã xóa (trang_thai = 'xoa') — khôi phục được.
pub async fn xoa_mem_don_hang(
    sb: &Supabase,
    token: &str,
    id: &str,
) -> Result<Option<DonHang>, ApiError> {
    let rows = sb
        .update(
            token,
            "don_hang",
            &[("id", format!("eq.{id}"))],
            &json!({ "trang_thai": "xoa" }),
        )
        .await?;
    match rows.into_iter().next() {
        Some(v) => Ok(Some(tu_json(v)?)),
        None => Ok(None),
    }
}

// ---------------------------------------------------------------------
// CHẤM CÔNG THEO THÁNG
// ---------------------------------------------------------------------

#[derive(Deserialize, Clone, Debug, Default)]
pub struct ChamCongThang {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub tai_xe_id: String,
    #[serde(default)]
    pub thang: String,
    #[serde(default)]
    pub days: Option<Value>,
    #[serde(default)]
    pub ghi_chu: Option<String>,
    #[serde(default)]
    pub sua_luc: Option<String>,
}

pub async fn ds_cham_cong_thang(
    sb: &Supabase,
    token: &str,
    thang: &str,
) -> Result<Vec<ChamCongThang>, ApiError> {
    let rows = sb
        .select(
            token,
            "cham_cong_tai_xe",
            &[
                ("select", "*".to_string()),
                ("thang", format!("eq.{thang}")),
                ("order", "id.asc".to_string()),
            ],
        )
        .await?;
    tu_danh_sach(rows)
}

/// Lưu một dòng chấm công của tài xế trong tháng (upsert theo
/// unique(tai_xe_id, thang) — bấm lưu nhiều lần vẫn một dòng).
pub async fn luu_cham_cong(
    sb: &Supabase,
    token: &str,
    du_lieu: &Value,
) -> Result<(), ApiError> {
    sb.upsert(
        token,
        "cham_cong_tai_xe",
        &[("on_conflict", "tai_xe_id,thang".to_string())],
        du_lieu,
    )
    .await
    .map(|_| ())
}

// ---------------------------------------------------------------------
// PHIẾU CÂN XE (bảng can_xe)
// ---------------------------------------------------------------------

#[derive(Deserialize, Clone, Debug, Default)]
pub struct CanXe {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub don_hang_id: Option<String>,
    #[serde(default)]
    pub phieu_id: Option<String>,
    #[serde(default)]
    pub so_can: String,
    #[serde(default)]
    pub loai_can: String,
    #[serde(default)]
    pub ngay_can_vao: Option<String>,
    #[serde(default)]
    pub ngay_can_ra: Option<String>,
    #[serde(default)]
    pub khoi_luong_tong: Option<f64>,
    #[serde(default)]
    pub khoi_luong_xe: Option<f64>,
    #[serde(default)]
    pub ten_kho: String,
    #[serde(default)]
    pub ghi_chu: String,
}

/// Phiếu cân đã lưu của một phiếu giao (nếu có).
pub async fn doc_can_xe_cua_phieu(
    sb: &Supabase,
    token: &str,
    phieu_id: &str,
) -> Result<Option<CanXe>, ApiError> {
    let rows = sb
        .select(
            token,
            "can_xe",
            &[
                (
                    "select",
                    "id,don_hang_id,phieu_id,so_can,loai_can,ngay_can_vao,ngay_can_ra,\
khoi_luong_tong,khoi_luong_xe,ten_kho,ghi_chu"
                        .to_string(),
                ),
                ("phieu_id", format!("eq.{phieu_id}")),
                ("limit", "1".to_string()),
            ],
        )
        .await?;
    match rows.into_iter().next() {
        Some(v) => Ok(Some(tu_json(v)?)),
        None => Ok(None),
    }
}
