// =====================================================================
// js/trang-cong-ty.js
// TRANG CÔNG TY — tạo và sửa tên công ty khách hàng.
//
// VÌ SAO CÓ TRANG RIÊNG:
//   Tên công ty là dữ liệu gốc, dùng lại ở mọi đơn hàng. Tạo ở một chỗ thì
//   tên không bị gõ sai mỗi đơn một kiểu, và đổi tên một lần là mọi nơi
//   thấy tên mới.
//
// QUYỀN: chỉ quản trị viên và điều độ (RLS trong sql/05-rls.sql). Kiểm tra
// ở đây chỉ để ẩn/hiện.
// =====================================================================

import { batBuocDangNhap, coQuyen } from './auth.js';
import { dungThanhTren } from './thanh-tren.js';
import { batNutLenDauTrang } from './nut-len-dau.js';
import {
  docDanhMuc, themDanhMuc, suaDanhMuc, doiTrangThaiDanhMuc, xoaDanhMuc,
} from './db.js';
import {
  el, xoaCon, baoLoi, baoThanhCong, xacNhan, dangLuu,
  dongTrong, dongDangTai, hienLoiTruong, xoaLoiTruong, nutIcon,
  themLichSu,
} from './ui.js';

const SO_COT = 6;

const trangThai = {
  duLieu: [],        // toàn bộ công ty, kể cả đã ngừng dùng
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
    document.getElementById('khong-du-quyen').hidden = false;
    document.getElementById('khu-danh-sach').hidden = true;
    document.getElementById('nut-them-cong-ty').hidden = true;
    return;
  }

  ganSuKien();
  await taiDanhSach();
}

async function taiDanhSach() {
  const bang = document.getElementById('bang-cong-ty');
  dongDangTai(bang, SO_COT, 'Đang tải công ty...');

  const kq = await docDanhMuc('khach_hang', { gomNgungDung: true });
  if (!kq.ok) {
    baoLoi('Không tải được danh sách công ty: ' + kq.loi);
    dongTrong(bang, SO_COT, 'Không tải được danh sách công ty.');
    return;
  }

  trangThai.duLieu = kq.data || [];
  veBang();
}

// ---------------------------------------------------------------------
// BẢNG
// ---------------------------------------------------------------------
function veBang() {
  const bang = document.getElementById('bang-cong-ty');
  const tbody = bang.querySelector('tbody');
  const tim = document.getElementById('cong-ty-tim').value.trim().toLocaleLowerCase('vi');
  const hienNgung = document.getElementById('hien-ngung-dung').checked;

  xoaCon(tbody);

  const ds = trangThai.duLieu.filter((ct) => {
    if (!hienNgung && ct.active === false) return false;
    if (!tim) return true;
    return [ct.ten, ct.ma, ct.dien_thoai, ct.dia_chi]
      .some((v) => String(v || '').toLocaleLowerCase('vi').includes(tim));
  });

  if (!ds.length) {
    dongTrong(
      bang,
      SO_COT,
      trangThai.duLieu.length
        ? 'Không có công ty nào khớp ô tìm.'
        : 'Chưa có công ty nào.'
    );
    return;
  }

  for (const ct of ds) {
    const tr = el('tr');
    if (ct.active === false) tr.style.opacity = '0.6';

    tr.appendChild(o('Mã', ct.ma || ''));
    tr.appendChild(o('Tên công ty', ct.ten || ''));
    tr.appendChild(o('Địa chỉ', ct.dia_chi || ''));
    tr.appendChild(o('Điện thoại', ct.dien_thoai || ''));

    tr.appendChild(
      o('Trạng thái',
        el('span', {
          class: 'nhan-trang-thai ' + (ct.active === false ? 'nhan-trang-thai--ngung' : 'nhan-trang-thai--chot'),
        }, ct.active === false ? 'Ngừng dùng' : 'Đang dùng')
      )
    );

    const tdThaoTac = o('Thao tác', null, { class: 'phai' });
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
      const nutXoa = nutIcon('ico-xoa', 'Xóa công ty', { them: 'nut--nho' });
      nutXoa.addEventListener('click', () => xoaCongTy(ct));
      nhom.appendChild(nutXoa);
    }

    tdThaoTac.appendChild(nhom);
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

// ---------------------------------------------------------------------
// NGỪNG DÙNG / DÙNG LẠI
// ---------------------------------------------------------------------
async function doiTrangThai(ct) {
  const seNgung = ct.active !== false;

  if (seNgung) {
    const dongY = await xacNhan({
      tieuDe: 'Ngừng dùng công ty này?',
      noiDung:
        '"' + (ct.ten || '') + '" sẽ không hiện khi tạo đơn mới. ' +
        'Đơn và phiếu cũ vẫn giữ nguyên tên đã dùng.',
      chuNutDong: 'Ngừng dùng',
    });
    if (!dongY) return;
  }

  const kq = await doiTrangThaiDanhMuc('khach_hang', ct.id, !seNgung);
  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }

  await taiDanhSach();
  themLichSu(seNgung ? 'Đã ngừng dùng công ty.' : 'Đã dùng lại công ty.', 'danh-muc');
  baoThanhCong(seNgung ? 'Đã ngừng dùng công ty.' : 'Đã dùng lại công ty.');
}

// ---------------------------------------------------------------------
// XÓA CÔNG TY (chỉ quản trị viên)
// ---------------------------------------------------------------------
async function xoaCongTy(ct) {
  const dongY = await xacNhan({
    tieuDe: 'Xóa công ty "' + (ct.ten || '') + '"?',
    noiDung:
      'Công ty sẽ bị xóa hẳn khỏi danh mục. Đơn và phiếu cũ vẫn giữ tên đã lưu. ' +
      'Không thể hoàn tác.',
    chuNutDong: 'Xóa công ty',
    nguyHiem: true,
  });
  if (!dongY) return;

  const kq = await xoaDanhMuc('khach_hang', ct.id);
  if (!kq.ok) {
    baoLoi(kq.loi);
    return;
  }

  if (trangThai.dangSuaId === ct.id) dongForm();
  await taiDanhSach();
  themLichSu('Đã xóa công ty "' + (ct.ten || '') + '".', 'danh-muc');
  baoThanhCong('Đã xóa công ty "' + (ct.ten || '') + '".');
}

// ---------------------------------------------------------------------
// FORM
// ---------------------------------------------------------------------
function moForm(ct = null) {
  trangThai.dangSuaId = ct ? ct.id : null;

  document.getElementById('tieu-de-form-cong-ty').textContent =
    ct ? 'Sửa công ty: ' + (ct.ten || '') : 'Thêm công ty mới';

  document.getElementById('ct-ma').value = ct ? ct.ma || '' : '';
  document.getElementById('ct-ten').value = ct ? ct.ten || '' : '';
  document.getElementById('ct-dia-chi').value = ct ? ct.dia_chi || '' : '';
  document.getElementById('ct-dien-thoai').value = ct ? ct.dien_thoai || '' : '';

  xoaLoiTruong('loi-ct-ma', 'loi-ct-ten', 'loi-ct-dia-chi', 'loi-ct-dien-thoai');
  document.getElementById('loi-cong-ty').hidden = true;

  const khu = document.getElementById('khu-form-cong-ty');
  khu.hidden = false;
  khu.scrollIntoView({ behavior: 'smooth', block: 'start' });
  document.getElementById('ct-ten').focus();
}

function dongForm() {
  trangThai.dangSuaId = null;
  document.getElementById('khu-form-cong-ty').hidden = true;
}

async function luuCongTy(suKien) {
  suKien.preventDefault();
  if (trangThai.dangLuu) return;

  const ten = document.getElementById('ct-ten').value.trim();
  xoaLoiTruong('loi-ct-ma', 'loi-ct-ten', 'loi-ct-dia-chi', 'loi-ct-dien-thoai');
  document.getElementById('loi-cong-ty').hidden = true;

  if (!ten) {
    hienLoiTruong('loi-ct-ten', 'Nhập tên công ty. Ô này bắt buộc.');
    document.getElementById('ct-ten').focus();
    return;
  }

  const duLieu = {
    ma: document.getElementById('ct-ma').value.trim(),
    ten,
    dia_chi: document.getElementById('ct-dia-chi').value.trim(),
    dien_thoai: document.getElementById('ct-dien-thoai').value.trim(),
  };

  trangThai.dangLuu = true;
  const khoiPhuc = dangLuu(document.getElementById('nut-luu-cong-ty'), 'Đang lưu...');

  try {
    const kq = trangThai.dangSuaId
      ? await suaDanhMuc('khach_hang', trangThai.dangSuaId, duLieu)
      : await themDanhMuc('khach_hang', duLieu);

    if (!kq.ok) {
      const hopLoi = document.getElementById('loi-cong-ty');
      hopLoi.textContent = kq.loi;
      hopLoi.hidden = false;
      return;
    }

    themLichSu(trangThai.dangSuaId ? 'Đã lưu thay đổi.' : 'Đã thêm công ty mới.', 'danh-muc');
    baoThanhCong(trangThai.dangSuaId ? 'Đã lưu thay đổi.' : 'Đã thêm công ty mới.');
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
  document.getElementById('nut-them-cong-ty').addEventListener('click', () => moForm(null));
  document.getElementById('nut-dong-form-cong-ty').addEventListener('click', dongForm);
  document.getElementById('nut-huy-cong-ty').addEventListener('click', dongForm);
  document.getElementById('form-cong-ty').addEventListener('submit', luuCongTy);

  document.getElementById('cong-ty-tim').addEventListener('input', veBang);
  document.getElementById('hien-ngung-dung').addEventListener('change', veBang);
}

// ---------------------------------------------------------------------
khoiDong();
batNutLenDauTrang();

