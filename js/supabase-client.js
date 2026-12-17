// =====================================================================
// js/supabase-client.js
// Khởi tạo MỘT client Supabase dùng chung cho toàn bộ ứng dụng.
//
// Vì sao chỉ một: mỗi lần createClient là một phiên đăng nhập riêng.
// Tạo nhiều client thì trang đăng nhập xong, trang khác lại tưởng
// chưa đăng nhập.
//
// Thư viện nhúng qua CDN dạng ES module, không cần npm, không cần build.
//
// XỬ LÝ KHI CHƯA CẤU HÌNH:
// createClient() ném lỗi ngay lập tức nếu URL không hợp lệ, và lỗi đó
// xảy ra lúc nạp module — trước khi bất kỳ đoạn code nào của trang kịp
// chạy. Kết quả: màn hình trắng, không ai hiểu vì sao.
// Nên ở đây ta chỉ tạo client khi đã cấu hình. Chưa cấu hình thì xuất
// một đối tượng giả, mọi lời gọi đều ném lỗi tiếng Việt rõ ràng.
// =====================================================================

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, kiemTraCauHinh } from './config.js';

// Kiểm tra cấu hình TRƯỚC khi tạo client. Nếu sai, ta cần biết lý do cụ
// thể để hiện cho người dùng, chứ không chỉ "chưa cấu hình".
const KET_QUA_CAU_HINH = kiemTraCauHinh();

const THONG_BAO_CHUA_CAU_HINH =
  KET_QUA_CAU_HINH.loi ||
  'Chưa cấu hình kết nối Supabase. Mở file js/config.js và dán Project URL cùng key.';

/**
 * Đối tượng giả: giữ đúng hình dạng mà code gọi tới, nhưng mọi thao tác
 * đều báo lỗi rõ ràng thay vì làm sập trang.
 */
function taoClientGia() {
  const baoLoi = () => {
    throw new Error(THONG_BAO_CHUA_CAU_HINH);
  };

  // Mọi chuỗi gọi .from().select().eq()... đều trả về chính nó,
  // và cuối cùng là một Promise bị reject với thông báo tiếng Việt.
  const dayChuyen = new Proxy(
    {},
    {
      get(_dich, ten) {
        if (ten === 'then') {
          // Khi bị await, trả về kết quả lỗi thay vì ném exception
          return (onFulfilled) =>
            Promise.resolve({
              data: null,
              error: { message: THONG_BAO_CHUA_CAU_HINH, code: 'CHUA_CAU_HINH' },
            }).then(onFulfilled);
        }
        return () => dayChuyen;
      },
    }
  );

  return {
    from: () => dayChuyen,
    rpc: () => dayChuyen,
    auth: {
      getSession: async () => ({
        data: { session: null },
        error: { message: THONG_BAO_CHUA_CAU_HINH },
      }),
      signInWithPassword: async () => ({
        data: null,
        error: { message: THONG_BAO_CHUA_CAU_HINH },
      }),
      signOut: async () => ({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: () => {},
  };
}

function taoClientThat() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      // Giữ phiên đăng nhập trong localStorage: đóng tab mở lại vẫn còn.
      persistSession: true,
      // Tự làm mới token trước khi hết hạn, người dùng không bị đá ra.
      autoRefreshToken: true,
      // Đọc token trên URL khi quay về từ link xác nhận email / đặt lại mật khẩu.
      detectSessionInUrl: true,
    },
    db: {
      schema: 'public',
    },
    global: {
      headers: {
        // Giúp truy vết request trong Dashboard -> Logs khi cần gỡ lỗi.
        'x-application-name': 'tsgtnt-cap-hang',
      },
    },
  });
}

/** true nếu cấu hình hợp lệ và client thật đã được tạo. */
export const daSanSang = KET_QUA_CAU_HINH.ok;

/** Lý do cấu hình hỏng, bằng tiếng Việt. Rỗng nếu mọi thứ ổn. */
export const loiCauHinh = KET_QUA_CAU_HINH.loi || '';

/** true nếu người dùng dán nhầm secret key — trường hợp nguy hiểm nhất. */
export const dungNhamKhoaBiMat = KET_QUA_CAU_HINH.biMat === true;

export const supabase = daSanSang ? taoClientThat() : taoClientGia();
export { THONG_BAO_CHUA_CAU_HINH };
