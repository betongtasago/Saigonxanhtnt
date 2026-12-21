// =====================================================================
// NÚT "LÊN ĐẦU TRANG" — tự hiện khi cuộn trang đơn hàng xuống quá nhiều.
//
// Nút nổi góc phải dưới, chỉ hiện khi đã cuộn xuống dưới 500px VÀ trang
// dài hơn màn hình. Bấm là cuộn mượt lên đầu.
// Dùng cho mọi trang có thanh cuộn: thêm vào bất cứ đâu, không cần sửa
// HTML — chính nó tạo nút và gắn vào cuối <body>.
// =====================================================================

/** Số đơn hàng tối thiểu để nút hiện ra. Dưới mức này trang không đủ dài. */
const SO_DON_TOI_THIEU = 10;

/** Chỉ số px cuộn xuống trước khi nút hiện (bổ sung, không thay thế điều kiện số đơn). */
const NGUONG_HIEN = 500;

/**
 * Bật nút lên đầu trang cho trang hiện tại.
 * Điều kiện hiện: số đơn hàng hiển thị > 10 VÀ đã cuộn xuống quá 500px.
 * Gọi một lần khi trang chạy xong; an toàn nếu gọi lại (không tạo đôi).
 */
export function batNutLenDauTrang() {
  // Đã gắn rồi thì không tạo lần hai.
  if (document.getElementById('nut-len-dau')) return;

  // Nút: tròn, nổi, cùng bộ màu với nút chính của app.
  const nut = document.createElement('button');
  nut.id = 'nut-len-dau';
  nut.type = 'button';
  nut.className = 'nut-len-dau';
  nut.title = 'Lên đầu trang';
  nut.setAttribute('aria-label', 'Lên đầu trang');

  // Mũi tên lên: dựng bằng DOM (createElementNS), không dùng innerHTML —
  // giữ đúng nguyên tắc của dự án: không bao giờ đưa chuỗi vào innerHTML.
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '22');
  svg.setAttribute('height', '22');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const than = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  than.setAttribute('d', 'M12 19V5');
  const dauMui = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  dauMui.setAttribute('d', 'M5 12l7-7 7 7');
  svg.appendChild(than);
  svg.appendChild(dauMui);
  nut.appendChild(svg);

  nut.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Đếm số dòng trong bảng đơn (bảng id="bang-don").
  const demSoDon = () => {
    const bang = document.getElementById('bang-don');
    if (!bang) return 0;
    return bang.querySelectorAll('tbody tr').length;
  };

  // Ẩn/hiện theo số đơn và vị trí cuộn.
  const capNhat = () => {
    const duDon = demSoDon() > SO_DON_TOI_THIEU;
    const daCuonDu =
      window.scrollY > NGUONG_HIEN &&
      document.documentElement.scrollHeight > window.innerHeight + 200;
    nut.classList.toggle('nut-len-dau--hien', duDon && daCuonDu);
  };
  window.addEventListener('scroll', capNhat, { passive: true });
  window.addEventListener('resize', capNhat, { passive: true });

  // Bảng đơn được vẽ lại (tìm kiếm, đổi tab) sau khi trang chạy: theo dõi
  // các thay đổi trong tbody để đếm lại số đơn, không cần sửa trang.
  const bang = document.getElementById('bang-don');
  if (bang) {
    const observer = new MutationObserver(capNhat);
    observer.observe(bang, { childList: true, subtree: true });
  }

  document.body.appendChild(nut);
  capNhat();
}