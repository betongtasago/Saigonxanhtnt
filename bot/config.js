// =====================================================================
// bot/config.js
// Cấu hình bot đọc từ biến môi trường (đều có mặc định dùng được ngay).
// =====================================================================

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODEL_MAC_DINH } from './gemini.js';

export const BOT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(BOT_DIR, '..');

function soNguyenDuong(v, macDinh) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : macDinh;
}

export const CAU_HINH = {
  // Cổng công khai (Cloud Run / FreeMilk truyền qua PORT) — Node đứng trước.
  port: soNguyenDuong(process.env.PORT, 8080),
  // Cổng nội bộ cho máy chủ Rust (webapp hiện có) phía sau Node.
  rustPort: soNguyenDuong(process.env.BOT_INTERNAL_PORT, 8081),
  dataDir: String(process.env.BOT_DATA_DIR || path.join(BOT_DIR, 'data')).trim(),
  geminiKey: String(process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: String(process.env.GEMINI_MODEL || MODEL_MAC_DINH).trim() || MODEL_MAC_DINH,
  // Tự đặt để bảo vệ trang /bot và các API điều khiển. Để trống = không bắt mật khẩu.
  // BOT_PASSWORD_2 (nếu đã nhập) được ưu tiên để đổi mật khẩu mà không cần sửa khoá cũ.
  botPassword: String(process.env.BOT_PASSWORD_2 || process.env.BOT_PASSWORD || '').trim(),
  // Số ảnh tối đa đọc trong một báo cáo (1–100, mặc định 30).
  maxImages: Math.min(100, Math.max(1, soNguyenDuong(process.env.BOT_MAX_IMAGES, 30))),
  // Giới hạn số lượt gọi Gemini mỗi phút (0 = không giới hạn). Gói miễn phí nên đặt 8–10.
  aiRpm: soNguyenDuong(process.env.BOT_AI_RPM, 0),
  // Supabase — dùng chung cấu hình với webapp Rust để bot tra cứu Dữ liệu chuyến.
  supabaseUrl: String(
    process.env.SUPABASE_URL || 'https://ojwnyfokvdfhgfoafhgs.supabase.co',
  )
    .trim()
    .replace(/\/+$/, ''),
  supabaseAnonKey: String(
    process.env.SUPABASE_ANON_KEY || 'sb_publishable_zssUJB6Ca-MWG9FMOlEzTQ_WkSORMFa',
  ).trim(),
};

export const SESSION_FILE = path.join(CAU_HINH.dataDir, 'zalo-session.json');
