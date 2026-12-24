// =====================================================================
// bot/chuyen.js
// Tra cứu nhanh số liệu chuyến của một xe theo biển số — cùng nguồn số
// liệu với trang Dữ liệu chuyến (Supabase, hàm public.thong_ke_xe_zalo).
//   - Nhận diện biển số trong tin nhắn Zalo (có hoặc không dấu gạch)
//   - Gọi Supabase RPC để lấy Tổng chuyến, lớn, nhỏ, km, BTTD
//   - Dựng văn bản trả lời gửi vào nhóm
// Phần nhận diện và dựng văn bản là hàm thuần, không gọi mạng.
// =====================================================================

import { dinhDangSo } from './report.js';

// Biển số xe Việt Nam: 2 số + 1–2 chữ + 4–5 số, có thể có dấu cách/gạch/chấm.
const RE_BIEN_SO =
  /(?<![0-9A-Za-z])(\d{2})\s*[.\-_\s–—]?\s*([A-Za-z]{1,2})\s*[.\-_\s–—]?\s*(\d{3}[.\s]?\d{2}|\d{4,5})(?![0-9A-Za-z])/g;

/** Chuẩn hoá biển số về dạng chữ in hoa, không dấu, chỉ còn chữ và số. */
export function chuanHoaBienSo(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '');
}

/**
 * Tìm các biển số xe trong một tin nhắn.
 * Trả về [{ khoa, hien }] đã bỏ trùng: khoa là dạng chuẩn để tra cứu,
 * hien là phần chữ như người dùng gửi.
 */
export function layBienSoTuTinNhan(noiDung) {
  const text = String(noiDung ?? '');
  const ds = [];
  const da = new Set();
  RE_BIEN_SO.lastIndex = 0;
  let m;
  while ((m = RE_BIEN_SO.exec(text))) {
    const hien = m[0].replace(/\s+/g, ' ').trim();
    const khoa = chuanHoaBienSo(hien);
    if (!/^\d{2}[A-Z]{1,2}\d{4,5}$/.test(khoa)) continue;
    if (da.has(khoa)) continue;
    da.add(khoa);
    ds.push({ khoa, hien });
  }
  return ds;
}

/**
 * Gọi Supabase RPC thong_ke_xe_zalo bằng publishable key (role anon).
 * Trả về object số liệu hoặc null nếu không có chuyến nào của biển số này.
 */
export async function traCuuXeTheoBienSo({
  bienSo,
  supabaseUrl,
  supabaseAnonKey,
  timeoutMs = 12000,
  fetchImpl = fetch,
} = {}) {
  const goc = String(supabaseUrl || '')
    .trim()
    .replace(/\/+$/, '');
  const key = String(supabaseAnonKey || '').trim();
  const khoa = chuanHoaBienSo(bienSo);
  if (!goc || !key) {
    throw new Error('Chưa cấu hình SUPABASE_URL / SUPABASE_ANON_KEY cho bot.');
  }
  if (!khoa) return null;

  const url = goc + '/rest/v1/rpc/thong_ke_xe_zalo';
  const dieuKhien = new AbortController();
  const hen = setTimeout(
    () => dieuKhien.abort(),
    Math.max(1000, Number(timeoutMs) || 12000),
  );
  try {
    const than = JSON.stringify({ p_bien_so: khoa });
    const dsHeader = [
      {
        apikey: key,
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      {
        apikey: key,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    ];
    let dap = null;
    let chu = '';
    for (let i = 0; i < dsHeader.length; i++) {
      dap = await fetchImpl(url, {
        method: 'POST',
        headers: dsHeader[i],
        body: than,
        signal: dieuKhien.signal,
      });
      chu = await dap.text();
      if (dap.ok) break;
      const thuLai = i < dsHeader.length - 1 && [400, 401, 403].includes(dap.status);
      if (!thuLai) break;
    }

    let duLieu = null;
    try {
      duLieu = chu ? JSON.parse(chu) : null;
    } catch {
      duLieu = null;
    }
    if (!dap || !dap.ok) {
      const thongDiep =
        duLieu?.message ||
        duLieu?.error_description ||
        duLieu?.hint ||
        chu ||
        'HTTP ' + (dap?.status ?? '?');
      throw new Error(
        'Supabase RPC lỗi ' + (dap?.status ?? '?') + ': ' + String(thongDiep).slice(0, 200),
      );
    }

    const row = Array.isArray(duLieu) ? duLieu[0] : duLieu;
    if (!row || typeof row !== 'object') return null;
    return {
      bien_so: String(row.bien_so || ''),
      ma_xe: String(row.ma_xe || ''),
      tong_chuyen: Number(row.tong_chuyen) || 0,
      chuyen_lon: Number(row.chuyen_lon) || 0,
      chuyen_nho: Number(row.chuyen_nho) || 0,
      km: Number(row.tong_km) || 0,
      so_chuyen_chua_km: Number(row.so_chuyen_chua_km) || 0,
      bttd: Number(row.tong_bttd) || 0,
    };
  } catch (e) {
    if (e?.name === 'AbortError') {
      throw new Error('Supabase trả lời chậm quá thời gian cho phép.');
    }
    throw e;
  } finally {
    clearTimeout(hen);
  }
}

/** Dựng văn bản trả lời cho danh sách kết quả tra cứu. */
export function taoVanBanTraCuuXe(dsKetQua) {
  const ds = Array.isArray(dsKetQua) ? dsKetQua : [];
  const khoi = [];
  for (const muc of ds) {
    const hien = String(muc?.bien?.hien || muc?.bien?.khoa || '').trim();
    if (muc?.loi) {
      khoi.push(`⚠️ Chưa tra được dữ liệu cho xe ${hien}.`);
      continue;
    }
    const kq = muc?.kq;
    if (!kq) {
      khoi.push(`❌ Không tìm thấy dữ liệu chuyến cho xe biển số ${hien}.`);
      continue;
    }
    const bien = String(kq.bien_so || hien || muc?.bien?.khoa || '').trim();
    const dong = [`📊 DỮ LIỆU CHUYẾN — XE ${bien}`];
    dong.push(`• Tổng chuyến: ${dinhDangSo(kq.tong_chuyen)}`);
    dong.push(`• Chuyến lớn: ${dinhDangSo(kq.chuyen_lon)}`);
    dong.push(`• Chuyến nhỏ: ${dinhDangSo(kq.chuyen_nho)}`);
    dong.push(`• Km: ${dinhDangSo(kq.km)}`);
    dong.push(`• BTTD: ${dinhDangSo(kq.bttd)} m3`);
    if (Number(kq.so_chuyen_chua_km) > 0) {
      dong.push(`• Chuyến chưa nhập km: ${dinhDangSo(Number(kq.so_chuyen_chua_km))}`);
    }
    khoi.push(dong.join('\n'));
  }
  return khoi.join('\n\n');
}
