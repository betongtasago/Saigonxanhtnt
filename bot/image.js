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

export function laTinAnh(msgType) {
  return (
    typeof msgType === 'string' &&
    (msgType === 'chat.photo' || msgType === 'chat.image' || msgType === 'photo')
  );
}

export function layUrlAnh(content) {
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
  if (!c || typeof c !== 'object') return null;

  const thay = new Map();
  const duyet = (o, sau) => {
    if (!o || typeof o !== 'object' || sau > 3) return;
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string' && /^https?:\/\//i.test(v) && /(url|thumb|href|src)$/i.test(k)) {
        if (!thay.has(k)) thay.set(k, v);
      } else if (v && typeof v === 'object') {
        duyet(v, sau + 1);
      }
    }
  };
  duyet(c, 0);

  for (const k of UU_TIEN) {
    if (thay.has(k)) return thay.get(k);
  }
  const dau = [...thay.values()][0];
  return dau || null;
}
