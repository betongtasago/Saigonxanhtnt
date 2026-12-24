// =====================================================================
// bot/image.js
// Lấy đường dẫn ảnh từ nội dung tin nhắn Zalo (msgType "chat.photo").
// Nội dung ảnh của Zalo là một chuỗi JSON có thể chứa photoUrl, hdUrl,
// thumbUrl, rawUrl, oriUrl... tuỳ phiên bản. Hàm dưới đây dò tất cả các
// khoá dạng URL rồi chọn ảnh rõ nhất có thể.
// =====================================================================

const UU_TIEN = [
  'hdUrl',
  'oriUrl',
  'rawUrl',
  'photoUrl',
  'normalUrl',
  'thumbUrl',
  'thumbnailUrl',
  'thumb',
  'url',
  'href',
];

function docNoiDung(content) {
  let c = content;
  for (let i = 0; i < 3 && typeof c === 'string'; i++) {
    const s = c.trim();
    if (!s.startsWith('{') && !s.startsWith('[') && !s.startsWith('"')) break;
    try {
      c = JSON.parse(s);
    } catch {
      return null;
    }
  }
  return c && typeof c === 'object' ? c : null;
}

export function laTinAnh(msgType, content) {
  if (typeof msgType === 'string') {
    const mt = msgType.trim().toLowerCase();
    if (mt === 'chat.photo' || mt === 'chat.image' || mt === 'photo' || mt.includes('photo')) {
      return true;
    }
  }
  const c = docNoiDung(content);
  if (!c) return false;
  return ['photoUrl', 'photoId', 'hdUrl', 'rawUrl', 'oriUrl', 'thumbUrl', 'photo_url'].some(
    (k) => c[k] !== undefined && c[k] !== null,
  );
}

// Trả về danh sách đường dẫn ảnh theo thứ tự ưu tiên (rõ nhất trước).
// Bot sẽ thử lần lượt từng đường dẫn nếu đường dẫn đầu tải lỗi.
export function layDanhSachUrlAnh(content) {
  const c = docNoiDung(content);
  if (!c) return [];

  const thay = new Map();
  const duyet = (o, sau) => {
    if (!o || typeof o !== 'object' || sau > 3) return;
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string' && /^https?:\/\//i.test(v) && /(url|thumb|href|src|photo|image)$/i.test(k)) {
        if (!thay.has(k)) thay.set(k, v);
      } else if (v && typeof v === 'object') {
        duyet(v, sau + 1);
      }
    }
  };
  duyet(c, 0);

  const ds = [];
  for (const k of UU_TIEN) {
    const v = thay.get(k);
    if (v && !ds.includes(v)) ds.push(v);
  }
  for (const v of thay.values()) {
    if (v && !ds.includes(v)) ds.push(v);
  }
  return ds;
}

export function layUrlAnh(content) {
  return layDanhSachUrlAnh(content)[0] || null;
}
