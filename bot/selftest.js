// =====================================================================
// bot/selftest.js
// Kiểm tra logic thuần của bot (ngày, lệnh, gom số liệu, chia tin nhắn).
// Được chạy tự động khi build Docker: node bot/selftest.js
// Không gọi mạng, không cần tài khoản Zalo hay khoá Gemini.
// =====================================================================

import assert from 'node:assert/strict';

import {
  chiaTinNhan,
  chuanTs,
  dinhDangNgayVn,
  dinhDangSo,
  docNgayDauChuoi,
  docSo,
  khungNgayVn,
  ngayHomNay,
  phanTichLenh,
  taoVanBanBaoCao,
} from './report.js';
import { laTinAnh, layUrlAnh } from './image.js';

let soKiem = 0;
function eq(a, b, ten) {
  soKiem++;
  try {
    assert.equal(a, b);
  } catch {
    throw new Error(`SAI [${ten}]: nhận ${JSON.stringify(a)}, mong đợi ${JSON.stringify(b)}`);
  }
}
function ok(v, ten) {
  soKiem++;
  if (!v) throw new Error(`SAI [${ten}]: điều kiện không đúng`);
}
function match(s, re, ten) {
  soKiem++;
  if (!re.test(s)) throw new Error(`SAI [${ten}]: văn bản không khớp ${re}`);
}
function notMatch(s, re, ten) {
  soKiem++;
  if (re.test(s)) throw new Error(`SAI [${ten}]: văn bản lại khớp ${re}`);
}

// 13:47 ngày 24/12/2026 theo giờ Việt Nam (06:47 UTC).
const BAY_GIO = Date.UTC(2026, 11, 24, 6, 47, 0);

eq(ngayHomNay(BAY_GIO), '2026-12-24', 'ngayHomNay');
eq(dinhDangNgayVn('2026-12-24'), '24/12/2026', 'dinhDangNgayVn');
eq(khungNgayVn('2026-12-24').tu, Date.UTC(2026, 11, 23, 17, 0), 'khungNgayVn.tu');
eq(khungNgayVn('2026-02-30'), null, 'khungNgayVn ngày sai');
eq(chuanTs('1766550000000'), 1766550000000, 'chuanTs chuỗi ms');
eq(chuanTs(1766550000), 1766550000000, 'chuanTs giây');

// --- Đọc ngày ---
let d = docNgayDauChuoi('24/12/2026 Cty ABC', BAY_GIO);
eq(d.dateKey, '2026-12-24', 'docNgay dd/mm/yyyy');
eq(d.coNgay, true, 'docNgay coNgay');
eq(d.rest, 'Cty ABC', 'docNgay rest');
eq(d.loi, null, 'docNgay loi');

d = docNgayDauChuoi('24/12', BAY_GIO);
eq(d.dateKey, '2026-12-24', 'docNgay dd/mm');
eq(d.coNgay, true, 'docNgay dd/mm coNgay');
eq(d.rest, '', 'docNgay dd/mm rest');

d = docNgayDauChuoi('2026-12-20', BAY_GIO);
eq(d.dateKey, '2026-12-20', 'docNgay yyyy-mm-dd');

d = docNgayDauChuoi('hôm qua', BAY_GIO);
eq(d.dateKey, '2026-12-23', 'docNgay hôm qua');
eq(d.coNgay, true, 'docNgay hôm qua coNgay');

d = docNgayDauChuoi('ngày 24/12 Cty ABC', BAY_GIO);
eq(d.dateKey, '2026-12-24', 'docNgay có chữ ngày');
eq(d.rest, 'Cty ABC', 'docNgay có chữ ngày rest');

d = docNgayDauChuoi('31/02/2026', BAY_GIO);
ok(d.loi, 'docNgay 31/02 phải báo lỗi');

d = docNgayDauChuoi('Cty ABC', BAY_GIO);
eq(d.coNgay, false, 'docNgay không có ngày');
eq(d.dateKey, '2026-12-24', 'docNgay mặc định hôm nay');
eq(d.rest, 'Cty ABC', 'docNgay không ngày rest');

// --- Lệnh ---
let l = phanTichLenh('/baocao 24/12 Cty ABC', BAY_GIO);
eq(l.loai, 'bao_cao', 'lệnh baocao');
eq(l.dateKey, '2026-12-24', 'lệnh baocao ngày');
eq(l.boLoc, 'Cty ABC', 'lệnh baocao lọc');
eq(l.coNgay, true, 'lệnh baocao coNgay');

l = phanTichLenh('!báo cáo hôm qua', BAY_GIO);
eq(l.loai, 'bao_cao', 'lệnh báo cáo có dấu');
eq(l.dateKey, '2026-12-23', 'lệnh báo cáo hôm qua');

l = phanTichLenh('/baocao', BAY_GIO);
eq(l.loai, 'bao_cao', 'lệnh baocao trống');
eq(l.dateKey, '2026-12-24', 'lệnh baocao trống ngày');
eq(l.boLoc, '', 'lệnh baocao trống lọc');

l = phanTichLenh('/baocao Cty ABC', BAY_GIO);
eq(l.loai, 'bao_cao', 'lệnh baocao chỉ lọc');
eq(l.boLoc, 'Cty ABC', 'lệnh baocao chỉ lọc từ khoá');

// Câu nói bình thường không được kích hoạt bot.
eq(phanTichLenh('báo cáo sản xuất 24/12', BAY_GIO).loai, null, 'câu thường không lệnh');
eq(phanTichLenh('mọi người báo cáo 24/12 nhé', BAY_GIO).loai, null, 'câu giữa dòng không lệnh');

eq(phanTichLenh('/help', BAY_GIO).loai, 'tro_giup', 'lệnh help');
eq(phanTichLenh('/trợ giúp', BAY_GIO).loai, 'tro_giup', 'lệnh trợ giúp');
eq(phanTichLenh('/vaonhom https://zalo.me/g/abcxyz', BAY_GIO).loai, 'vao_nhom', 'lệnh vaonhom');
eq(phanTichLenh('/vaonhom', BAY_GIO).loai, 'loi', 'vaonhom thiếu link');

// --- Số và ảnh ---
eq(docSo('12,5'), 12.5, 'docSo phẩy');
eq(docSo('1.234,5'), 1234.5, 'docSo nghìn phẩy');
eq(docSo(7), 7, 'docSo số');
eq(docSo('không có'), null, 'docSo không phải số');
eq(dinhDangSo(1234567.5), '1.234.567,5', 'dinhDangSo lẻ');
eq(dinhDangSo(12), '12', 'dinhDangSo nguyên');

eq(laTinAnh('chat.photo'), true, 'laTinAnh photo');
eq(laTinAnh('webchat'), false, 'laTinAnh text');
eq(
  layUrlAnh(JSON.stringify({ photoUrl: 'https://x/photo.jpg', hdUrl: 'https://x/hd.jpg' })),
  'https://x/hd.jpg',
  'layUrlAnh ưu tiên hdUrl',
);
eq(
  layUrlAnh(JSON.stringify({ thumbUrl: 'https://x/thumb.jpg' })),
  'https://x/thumb.jpg',
  'layUrlAnh thumbUrl',
);
eq(layUrlAnh('không phải json'), null, 'layUrlAnh rác');

// --- Gom báo cáo ---
const ketQua = [
  {
    ok: true,
    data: {
      la_bao_cao_san_xuat: true,
      cong_ty: 'Công ty ABC',
      cong_trinh: 'Công trình Nhà A',
      ngay: '2026-12-24',
      chi_tieu: [
        { ten: 'Bê tông M300', don_vi: 'm3', gia_tri: 12.5 },
        { ten: 'Cốt thép', don_vi: 'kg', gia_tri: 500 },
      ],
      tom_ket: 'Báo cáo ngày của công ty ABC.',
    },
  },
  {
    ok: true,
    data: {
      la_bao_cao_san_xuat: true,
      cong_ty: 'Cty ABC',
      cong_trinh: 'Nhà A',
      chi_tieu: [
        { ten: 'Bê tông M300', don_vi: 'm3', gia_tri: 7.5 },
        { ten: 'Ván khuôn', don_vi: 'm2', gia_tri: '40' },
      ],
      tom_ket: '',
    },
  },
  {
    ok: true,
    data: {
      la_bao_cao_san_xuat: false,
      cong_ty: null,
      cong_trinh: null,
      chi_tieu: [],
      tom_ket: '',
    },
  },
  { ok: false, error: 'Gemini bận' },
  {
    ok: true,
    data: {
      la_bao_cao_san_xuat: true,
      cong_ty: 'Công ty XYZ',
      cong_trinh: 'Cầu B',
      chi_tieu: [{ ten: 'Bê tông M250', don_vi: 'm3', gia_tri: 100 }],
      tom_ket: '',
    },
  },
];

const bc = taoVanBanBaoCao(ketQua, {
  dateKey: '2026-12-24',
  tenNhom: 'Nhóm thử',
  soAnhTimThay: 5,
  soAnhDaChon: 5,
  gioiHanAnh: 30,
});
eq(bc.stats.soAnhPhanTich, 5, 'thống kê phân tích');
eq(bc.stats.soAnhDocDuoc, 3, 'thống kê đọc được');
eq(bc.stats.soAnhKhongPhai, 1, 'thống kê không phải báo cáo');
eq(bc.stats.soAnhLoi, 1, 'thống kê lỗi');
eq(bc.stats.soNhom, 2, 'thống kê số nhóm');
eq(bc.stats.soAnhKhop, 3, 'thống kê ảnh khớp');
match(bc.text, /BÁO CÁO SẢN XUẤT — NGÀY 24\/12\/2026/, 'tiêu đề báo cáo');
match(bc.text, /Công ty ABC — Công trình Nhà A/, 'gom công ty công trình');
match(bc.text, /Bê tông M300: 20 m3/, 'cộng Bê tông M300');
match(bc.text, /Cốt thép: 500 kg/, 'Cốt thép');
match(bc.text, /Ván khuôn: 40 m2/, 'Ván khuôn');
match(bc.text, /Tổng theo đơn vị: 500 kg · 120 m3 · 40 m2/, 'tổng theo đơn vị');
match(bc.text, /Tổng: 2 công ty\/công trình, 3 ảnh trong báo cáo/, 'dòng tổng');

const bcLoc = taoVanBanBaoCao(ketQua, {
  dateKey: '2026-12-24',
  boLoc: 'XYZ',
  soAnhTimThay: 5,
  soAnhDaChon: 5,
});
eq(bcLoc.stats.soNhomKhop, 1, 'lọc số nhóm');
eq(bcLoc.stats.soAnhKhop, 1, 'lọc số ảnh');
match(bcLoc.text, /Công ty XYZ/, 'lọc còn XYZ');
notMatch(bcLoc.text, /Công ty ABC/, 'lọc bỏ ABC');

const bcRong = taoVanBanBaoCao([], { dateKey: '2026-12-24' });
match(bcRong.text, /Không tìm thấy ảnh nào/, 'không có ảnh');
eq(bcRong.stats.soAnhPhanTich, 0, 'thống kê rỗng');

// Một ảnh chứa nhiều công ty/công trình (bảng tổng hợp) vẫn tách đúng nhóm.
const bcNhieu = taoVanBanBaoCao(
  [
    {
      ok: true,
      msgId: 'anh-1',
      data: {
        la_bao_cao_san_xuat: true,
        nhom: [
          {
            cong_ty: 'Công ty DEF',
            cong_trinh: 'Khu C',
            chi_tieu: [{ ten: 'Bê tông M350', don_vi: 'm3', gia_tri: 10 }],
          },
          {
            cong_ty: 'Công ty GHI',
            cong_trinh: 'Khu D',
            chi_tieu: [{ ten: 'Bê tông M300', don_vi: 'm3', gia_tri: 5 }],
          },
        ],
      },
    },
  ],
  { dateKey: '2026-12-24' },
);
eq(bcNhieu.stats.soAnhDocDuoc, 1, 'ảnh nhiều nhóm: đọc được 1 ảnh');
eq(bcNhieu.stats.soNhom, 2, 'ảnh nhiều nhóm: tách 2 nhóm');
eq(bcNhieu.stats.soAnhKhop, 1, 'ảnh nhiều nhóm: đếm ảnh một lần');
match(bcNhieu.text, /Công ty DEF/, 'ảnh nhiều nhóm: có DEF');
match(bcNhieu.text, /Công ty GHI/, 'ảnh nhiều nhóm: có GHI');
match(bcNhieu.text, /Tổng theo đơn vị: 15 m3/, 'ảnh nhiều nhóm: cộng 15 m3');

// --- Chia tin nhắn ---
const dai = ['📋 BÁO CÁO THỬ']
  .concat(Array.from({ length: 120 }, (_, i) => `   • Dòng số ${i + 1}: ${'nội dung '.repeat(6)}`))
  .join('\n');
const phan = chiaTinNhan(dai, 1800);
ok(phan.length > 1, 'phải chia nhiều tin');
ok(
  phan.every((p) => p.length <= 1800),
  'có tin nhắn vượt 1800 ký tự',
);
ok(phan[0].startsWith('📋'), 'tin đầu giữ tiêu đề');
ok(
  phan.slice(1).every((p) => p.startsWith('↪️ ')),
  'tin tiếp có dấu nối',
);
eq(phan.join('\n').replace(/↪️ /g, ''), dai.trim(), 'nội dung sau khi chia phải khôi phục nguyên vẹn');

console.log(`OK — ${soKiem} kiểm tra logic báo cáo, ngày giờ, lệnh và chia tin nhắn đều đạt.`);
