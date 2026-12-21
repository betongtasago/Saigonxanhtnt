// =====================================================================
// js/trang-cong-trinh.js
// TRANG CÔNG TRÌNH — danh sách công trình theo từng ĐỊA ĐIỂM, kèm số km.
//
// VÌ SAO CÓ TRANG RIÊNG:
//   Số km áp theo địa chỉ công trình, không theo công ty: một công ty có
//   thể đổ bê tông ở nhiều địa điểm, mỗi địa điểm một số km khác nhau.
//   Trang này là chỗ duy nhất để quản lý xem và sửa số km của từng
//   công trình - địa điểm. Sửa ở đây một lần, trang Cấp hàng và trang
//   Đơn hàng tự điền theo.
//
// QUYỀN: hiển thị cho mọi người đã đăng nhập (chỉ xem), nhưng chỉ người
// có quyền quản lý danh mục (quản trị viên, điều độ) mới thêm / sửa /
// ngừng dùng / xóa được. RLS trong database chốt lại lần nữa.
// =====================================================================

import { batBuocDangNhap, coQuyen } from './auth.js';
import { dungThanhTren } from './thanh-tren.js';
import { batNutLenDauTrang } from './nut-len-dau.js';
import {
  docDanhMuc, themDanhMuc, suaDanhMuc, doiTrangThaiDanhMuc, xoaDanhMuc,
} from './db.js';
import {
  el, xoaCon, baoLoi, baoThanhCong, xacNhan, dangLuu, soVN, docSo,
  dongTrong, dongDangTai, hienLoiTruong, xoaLoiTruong, nutIcon,
  themLichSu,
} from './ui.js';

const SO_COT = 7;

const trangThai = {
  duLieu: [],        // toàn bộ công trình, kể cả đã ngừng dùng
  congTy: [],        // danh mục công ty, cho ô chọn trong form
  dangSuaId: null,
  dangLuu: false,
};

// ---------------------------------------------------------------------
// KHỞI ĐỘNG
// ---------------------------------------------------------------------
async function khoiDong() {
  const phien = await batBuocDangNhap();
  if (!phien) return;

  dungThanhTren();

  if (!coQuyen('quanLyDanhMuc')) {
    // Không có quyền sửa: vẫn xem được danh sách và số km (hữu ích cho
    // kế toán), chỉ ẩn các nút thêm / sửa.
    document.getElementById('nut-them-cong-trinh').hidden = true;
  }

  ganSuKien();
  await taiDanhSach();
}

async function taiDanhSach() {
  const bang = document.getElementById('bang-cong-trinh');
  dongDangTai(bang, SO_COT, 'Đang tải công trình...');

  const [kqCt, kqKh] = await Promise.all([
    docDanhMuc('cong_trinh', { gomNgungDung: true }),
    docDanhMuc('khach_hang', { gomNgungDung: true }),
  ]);

  if (!kqCt.ok) {
    baoLoi('Không tải được danh sách công trình: ' + kqCt.loi);
    dongTrong(bang, SO_COT, 'Không tải được danh sách công trình.');
    return;
  }

  trangThai.duLieu = kqCt.data || [];
  trangThai.congTy = kqKh.data || [];
  dienCongTyVaoForm();
  veBang();
}

// ---------------------------------------------------------------------
// BẢNG
// ---------------------------------------------------------------------
const tenCongTy = (id) =>
  (trangThai.congTy.find((x) => x.id === id) || {}).ten || '';

function veBang() {
  const bang = document.getElementById('bang-cong-trinh');
  const tbody = bang.querySelector('tbody');
  const tim = document.getElementById('cong-trinh-tim').value.trim().toLocaleLowerCase('vi');
  const hienNgung = document.getElementById('hien-ngung-dung').checked;

  xoaCon(tbody);

  const coSua = coQuyen('quanLyDanhMuc');

  const ds = trangThai.duLieu.filter((ct) => {
    if (!hienNgung && ct.active === false) return false;
    if (!tim) return true;
    return [ct.ten, ct.ma, ct.dia_diem, tenCongTy(ct.khach_hang_id),
            ct.so_km === null || ct.so_km === undefined ? '' : soVN(ct.so_km)]
      .some((v) => String(v || '').toLocaleLowerCase('vi').includes(tim));
  });

  // Tên công ty rồi tới địa điểm: cùng công ty gom lại một chỗ nhìn.
  ds.sort((a, b) =>
    tenCongTy(a.khach_hang_id).localeCompare(tenCongTy(b.khach_hang_id), 'vi') ||
    String(a.ten || '').localeCompare(String(b.ten || ''), 'vi') ||
    String(a.dia_diem || '').localeCompare(String(b.dia_diem || ''), 'vi')
  );

  if (!ds.length) {
    dongTrong(
      bang,
      SO_COT,
      trangThai.duLieu.length
        ? 'Không có công trình nào khớp ô tìm.'
        : 'Chưa có công trình nào. Bấm nút + để thêm công trình đầu tiên.'
    );
    return;
  }

  for (const ct of ds) {
    const tr = el('tr');
    if (ct.active === false) tr.style.opacity = '0.6';

    tr.appendChild(o('Mã', ct.ma || ''));
    tr.appendChild(o('Công ty', tenCongTy(ct.khach_hang_id) || '—'));
    tr.appendChild(o('Tên công trình', ct.ten || ''));
    tr.appendChild(o('Địa điểm', ct.dia_diem || ''));

    // Số km: ô nhập sửa nhanh ngay trong bảng — bấm vào số là sửa được,
    // bấm xong (hoặc Enter) là lưu. Không cần mở form.
    tr.appendChild(oSoKm(ct, coSua));

    tr.appendChild(
      o('Trạng thái',
        el('span', {
          class: 'nhan-trang-thai ' + (ct.active === false ? 'nhan-trang-thai--ngung' : 'nhan-trang-thai--chot'),
        }, ct.active === false ? 'Ngừng dùng' : 'Đang dùng')
      )
    );

    const tdThaoTac = o('Thao tác', null, { class: 'phai' });

    if (coSua) {
      const nhom = el('div', { class: 'hang-nut', style: 'justify-content:flex-end;' });

      const nutSua = nutIcon('ico-sua', 'Sửa', { them: 'nut--nho' });
      nutSua.addEventListener('click', () => moForm(ct));
      nhom.appendChild(nutSua);

      const nutNgung = nutIcon(
        ct.active === false ? 'ico-dung-lai' : 'ico-ngung',
        ct.active === false ? 'Dùng lại' : 'Ngừng dùng',
        { them: 'nut--nho' }
      );
      nutNgung.addEventListener('click', () => doiTrangThai(ct));
      nhom.appendChild(nutNgung);

      if (coQuyen('xoaTatCa')) {
        const nutXoa = nutIcon('ico-xoa', 'Xóa công trình', { them: 'nut--nho' });
        nutXoa.addEventListener('click', () => xoaCongTrinh(ct));
        nhom.appendChild(nutXoa);
      }

      tdThaoTac.appendChild(nhom);
    }

    tr.appendChild(tdThaoTac);
    tbody.appendChild(tr);
  }
}

/** Ô bảng có nhãn cho màn hình hẹp. */
function o(nhan, noiDung, thuocTinh = {}) {
  const td = el('td', { ...thuocTinh, 'data-label': nhan });
  if (noiDung instanceof Node) td.appendChild(noiDung);
  else td.textContent = noiDung === null || noiDung === undefined ? '' : String(noiDung);
  return td;
}

/**
 * Ô số km: chữ thường hiện "12,5 km", bấm vào thành ô nhập để sửa nhanh,
 * bấm xong / Enter lưu, Escape bỏ. Không có quyền thì chỉ hiện chữ.
 */
function oSoKm(ct, coSua) {
  const nhan = ct.so_km === null || ct.so_km === undefined || ct.so_km === ''
    ? '—'
    : soVN(ct.so_km) + ' km';

  if (!coSua) return o('Số km', nhan, { class: 'giua' });

  const td = o('Số km', null, { class: 'giua' });
  const hien = el('button', {
    class: 'lien-ket-ten',
    type: 'button',
    title: 'Bấm để sửa số km',
  }, nhan);

  const oNhap = el('input', {
    class: 'o-nhap o-nhap--so',
    type: 'text',
    inputmode: 'decimal',
    style: 'width:90px; text-align:center; display:none;',
    'aria-label': 'Số km',
  });

  const batDauSua = () => {
    hien.hidden = true;
    oNhap.value = ct.so_km === null || ct.so_km === undefined ? '' : String(ct.so_km).replace('.', ',');
    oNhap.style.display = '';
    oNhap.focus();
    oNhap.select();
  };

  const ketThuc = (huy) => {
    oNhap.style.display = 'none';
    hien.hidden = false;
    if (!huy) luuSoKm(ct, oNhap.value);
  };

  hien.addEventListener('click', batDauSua);
  oNhap.addEventListener('blur', () => ketThuc(false));
  oNhap.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); ketThuc(false); }
    if (e.key === 'Escape') { e.preventDefault(); ketThuc(true); }
  });

  td.appendChild(hien);
  td.appendChild(oNhap);
  return td;
}

/** Lưu số km sửa nhanh. Rỗng -> xóa km; "12,5" -> 12.5; sai -> báo lỗi. */
async function luuSoKm(ct, chuoi) {
  const v = String(chuoi || '').trim();
  const giaTriMoi = v === '' ? null : docSo(v);

  // Không đổi thì khỏi lưu.
  const cu = ct.so_km === null || ct.so_km === undefined ? null : Number(ct.so_km);
  if (giaTriMoi === cu) return;
  if (giaTriMoi !== null && (!Number.isFinite(giaTriMoi) || giaTriMoi < 0)) {
    baoLoi('Số km phải là số lớn hơn hoặc bằng 0. Giữ giá trị cũ.');
    return;
  }

  const kq = await suaDanhMuc('cong_trinh', ct.id, { so_km: giaTriMoi === null ? '' : String(giaTriMoi).replace('.', ',') });
  if (!kq.ok) {
    baoLoi('Không lưu được số km: ' + kq.loi);
    return;
  }

  ct.so_km = giaTriMoi;
  themLichSu(
    'Đã sửa số km "' + (ct.ten || '') + ' — ' + (ct.dia_diem || '') + '": ' +
    (giaTriMoi === null ? 'xóa km' : soVN(giaTriMoi) + ' km') + '.',
    'danh-muc'
  );
  baoThanhCong('Đã lưu số km.');
  veBang();
}

// ---------------------------------------------------------------------
// NGỪNG DÙNG / DÙNG LẠI
// ---------------------------------------------------------------------
async function doiTrangThai(ct) {
  const seNgung = ct.active !== false;

  if (seNgung) {
    const dongY = await xacNhan({
      tieuDe: 'Ngừng dùng công trình này?',
      noiDung:
        '"' + (ct.ten || '') + ' — ' + (ct.dia_diem || '') + '" sẽ không hiện khi tạo đơn mới. ' +
        'Đơn và phiếu cũ vẫn giữ nguyên.',
      chuNutDong: 'Ngừng dùng',
    });
    if (!dongY) return;
  }

  const kq = await doiTrangThaiDanhMuc('cong_trinh', ct.id, !seNgung);
  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }

  await taiDanhSach();
  themLichSu(seNgung ? 'Đã ngừng dùng công trình.' : 'Đã dùng lại công trình.', 'danh-muc');
  baoThanhCong(seNgung ? 'Đã ngừng dùng công trình.' : 'Đã dùng lại công trình.');
}

// ---------------------------------------------------------------------
// XÓA CÔNG TRÌNH (chỉ quản trị viên)
// ---------------------------------------------------------------------
async function xoaCongTrinh(ct) {
  const dongY = await xacNhan({
    tieuDe: 'Xóa công trình "' + (ct.ten || '') + '"?',
    noiDung:
      'Địa điểm: ' + (ct.dia_diem || '(trống)') + '. ' +
      'Công trình sẽ bị xóa hẳn khỏi danh mục. Đơn và phiếu cũ vẫn giữ tên đã lưu. ' +
      'Không thể hoàn tác.',
    chuNutDong: 'Xóa công trình',
    nguyHiem: true,
  });
  if (!dongY) return;

  const kq = await xoaDanhMuc('cong_trinh', ct.id);
  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }

  if (trangThai.dangSuaId === ct.id) dongForm();
  await taiDanhSach();
  themLichSu('Đã xóa công trình "' + (ct.ten || '') + '".', 'danh-muc');
  baoThanhCong('Đã xóa công trình "' + (ct.ten || '') + '".');
}

// ---------------------------------------------------------------------
// FORM
// ---------------------------------------------------------------------
function dienCongTyVaoForm() {
  const chon = document.getElementById('ct-cong-ty');
  const dangChon = chon.value;
  xoaCon(chon);
  chon.appendChild(el('option', { value: '' }, '— Chọn công ty —'));
  for (const kh of trangThai.congTy.filter((x) => x.active !== false)) {
    chon.appendChild(el('option', { value: kh.id }, kh.ten || ''));
  }
  if (dangChon) chon.value = dangChon;
}

function moForm(ct = null) {
  trangThai.dangSuaId = ct ? ct.id : null;

  document.getElementById('tieu-de-form-cong-trinh').textContent =
    ct ? 'Sửa công trình: ' + (ct.ten || '') : 'Thêm công trình mới';

  document.getElementById('ct-ma').value = ct ? ct.ma || '' : '';
  document.getElementById('ct-cong-ty').value = ct ? ct.khach_hang_id || '' : '';
  document.getElementById('ct-ten').value = ct ? ct.ten || '' : '';
  document.getElementById('ct-dia-diem').value = ct ? ct.dia_diem || '' : '';
  document.getElementById('ct-so-km').value =
    ct && ct.so_km !== null && ct.so_km !== undefined
      ? String(ct.so_km).replace('.', ',')
      : '';

  xoaLoiTruong('loi-ct-ma', 'loi-ct-cong-ty', 'loi-ct-ten', 'loi-ct-dia-diem', 'loi-ct-so-km');
  document.getElementById('loi-cong-trinh').hidden = true;

  const khu = document.getElementById('khu-form-cong-trinh');
  khu.hidden = false;
  khu.scrollIntoView({ behavior: 'smooth', block: 'start' });
  document.getElementById('ct-ten').focus();
}

function dongForm() {
  trangThai.dangSuaId = null;
  document.getElementById('khu-form-cong-trinh').hidden = true;
}

async function luuCongTrinh(suKien) {
  suKien.preventDefault();
  if (trangThai.dangLuu) return;

  const ten = document.getElementById('ct-ten').value.trim();
  const diaDiem = document.getElementById('ct-dia-diem').value.trim();
  const khId = document.getElementById('ct-cong-ty').value;
  const km = document.getElementById('ct-so-km').value.trim();

  xoaLoiTruong('loi-ct-ma', 'loi-ct-cong-ty', 'loi-ct-ten', 'loi-ct-dia-diem', 'loi-ct-so-km');
  document.getElementById('loi-cong-trinh').hidden = true;

  let coLoi = false;
  if (!khId) { hienLoiTruong('loi-ct-cong-ty', 'Chọn công ty. Ô này bắt buộc.'); coLoi = true; }
  if (!ten) { hienLoiTruong('loi-ct-ten', 'Nhập tên công trình. Ô này bắt buộc.'); coLoi = true; }
  if (!diaDiem) { hienLoiTruong('loi-ct-dia-diem', 'Nhập địa điểm — số km gắn với địa điểm này.'); coLoi = true; }
  if (km !== '' && !Number.isFinite(docSo(km))) {
    hienLoiTruong('loi-ct-so-km', 'Số km phải là số. Ví dụ: 12,5');
    coLoi = true;
  }
  if (coLoi) return;

  const duLieu = {
    ma: document.getElementById('ct-ma').value.trim(),
    khach_hang_id: khId,
    ten,
    dia_diem: diaDiem,
    so_km: km,
  };

  trangThai.dangLuu = true;
  const khoiPhuc = dangLuu(document.getElementById('nut-luu-cong-trinh'), 'Đang lưu...');

  try {
    const kq = trangThai.dangSuaId
      ? await suaDanhMuc('cong_trinh', trangThai.dangSuaId, duLieu)
      : await themDanhMuc('cong_trinh', duLieu);

    if (!kq.ok) {
      const hopLoi = document.getElementById('loi-cong-trinh');
      hopLoi.textContent = kq.loi;
      hopLoi.hidden = false;
      return;
    }

    themLichSu(trangThai.dangSuaId ? 'Đã lưu thay đổi công trình.' : 'Đã thêm công trình mới.', 'danh-muc');
    baoThanhCong(trangThai.dangSuaId ? 'Đã lưu thay đổi công trình.' : 'Đã thêm công trình mới.');
    dongForm();
    await taiDanhSach();
  } finally {
    trangThai.dangLuu = false;
    khoiPhuc();
  }
}

// ---------------------------------------------------------------------
// SỰ KIỆN
// ---------------------------------------------------------------------
function ganSuKien() {
  document.getElementById('nut-them-cong-trinh').addEventListener('click', () => moForm(null));
  document.getElementById('nut-dong-form-cong-trinh').addEventListener('click', dongForm);
  document.getElementById('nut-huy-cong-trinh').addEventListener('click', dongForm);
  document.getElementById('form-cong-trinh').addEventListener('submit', luuCongTrinh);

  document.getElementById('cong-trinh-tim').addEventListener('input', veBang);
  document.getElementById('hien-ngung-dung').addEventListener('change', veBang);
}

// ---------------------------------------------------------------------
khoiDong();
batNutLenDauTrang();

