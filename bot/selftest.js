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
  laLoiPhienZalo,
  ngayHomNay,
  phanTichLenh,
  taoVanBanBaoCao,
} from './report.js';
import { laTinAnh, layDanhSachUrlAnh, layUrlAnh } from './image.js';
import { MODEL_MAC_DINH, chonModelGemini } from './gemini.js';
import { layBienSoTuTinNhan, taoVanBanTraCuuXe } from './chuyen.js';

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
eq(chuanTs(1766550000000000), 1766550000000, 'chuanTs micro-giây');
eq(chuanTs('1766550000000000000'), 1766550000000, 'chuanTs nano-giây');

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
l = phanTichLenh('/kiemtra 24/12/2026', BAY_GIO);
eq(l.loai, 'kiem_tra', 'lệnh kiemtra');
eq(l.dateKey, '2026-12-24', 'lệnh kiemtra ngày');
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
eq(laTinAnh('', JSON.stringify({ photoUrl: 'https://x/photo.jpg' })), true, 'laTinAnh theo nội dung');
eq(laTinAnh('webchat'), false, 'laTinAnh text');
eq(
  layUrlAnh(JSON.stringify({ photoUrl: 'https://x/photo.jpg', hdUrl: 'https://x/hd.jpg' })),
  'https://x/hd.jpg',
  'layUrlAnh ưu tiên hdUrl',
);
eq(
  layDanhSachUrlAnh(JSON.stringify({ thumbUrl: 'https://x/thumb.jpg', hdUrl: 'https://x/hd.jpg' })).join(' '),
  'https://x/hd.jpg https://x/thumb.jpg',
  'layDanhSachUrlAnh theo thứ tự ưu tiên',
);
eq(
  layUrlAnh(JSON.stringify({ thumbUrl: 'https://x/thumb.jpg' })),
  'https://x/thumb.jpg',
  'layUrlAnh thumbUrl',
);
eq(layUrlAnh('không phải json'), null, 'layUrlAnh rác');

// Lỗi phiên Zalo (zpw_sek) phải nhận ra để xoá phiên và cho quét QR lại.
eq(laLoiPhienZalo({ code: 600, message: 'zpw_sek bị thiếu hoặc không đúng' }), true, 'nhận lỗi zpw_sek');
eq(laLoiPhienZalo(new Error('Phiên đăng nhập đã hết hạn')), true, 'nhận lỗi phiên đăng nhập');
eq(laLoiPhienZalo(new Error('Gemini đang bận (HTTP 429)')), false, 'không nhầm lỗi Gemini');

// --- Chọn model Gemini ---
// gemini-2.5-flash đã ngừng cấp cho tài khoản mới; mặc định phải là bản thay thế.
eq(MODEL_MAC_DINH, 'gemini-3.5-flash-lite', 'model Gemini mặc định');
eq(
  chonModelGemini(['gemini-2.5-pro', 'gemini-3.5-flash-lite', 'gemini-4-carbon', 'gemini-embedding-2']),
  'gemini-3.5-flash-lite',
  'ưu tiên 3.5 Flash-Lite',
);
eq(
  chonModelGemini(['gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-3-flash-preview']),
  'gemini-3.8-flash',
  'không có 3.5 Flash-Lite thì lấy flash phù hợp',
);
eq(
  chonModelGemini(['gemini-3.4-flash-lite', 'gemini-3.7-flash', 'gemini-3.7-flash-preview']),
  'gemini-3.7-flash',
  'chọn flash mới nhất, bản ổn định trước preview',
);
eq(
  chonModelGemini(['gemini-4-carbon', 'gemini-embedding-2']),
  'gemini-4-carbon',
  'không có flash thì lấy model khác',
);
eq(chonModelGemini([]), '', 'danh sách model rỗng');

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
match(bc.text, /Lỗi đọc ảnh: Gemini bận/, 'hiện lỗi đọc ảnh');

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

// Từ khoá có tiền tố "Cty"/"Công ty" vẫn khớp tên công ty đầy đủ.
const bcLocCty = taoVanBanBaoCao(ketQua, {
  dateKey: '2026-12-24',
  boLoc: 'Cty XYZ',
  soAnhTimThay: 5,
  soAnhDaChon: 5,
});
eq(bcLocCty.stats.soNhomKhop, 1, 'lọc bỏ tiền tố Cty');
match(bcLocCty.text, /Công ty XYZ/, 'lọc Cty XYZ vẫn ra XYZ');

// Lọc không khớp công ty/công trình nào: trả lời thân thiện thay cho báo cáo rỗng.
const bcLocKhongKhop = taoVanBanBaoCao(ketQua, {
  dateKey: '2026-12-24',
  tenNhom: 'Test',
  boLoc: 'Công ty Không Có',
  soAnhTimThay: 5,
  soAnhDaChon: 5,
});
eq(bcLocKhongKhop.stats.soNhomKhop, 0, 'lọc không khớp: 0 nhóm');
eq(
  bcLocKhongKhop.text,
  'Hệ thống đang bận chưa xử lý được anh thử lại sau giúp em nhé. Em cảm ơn! 🥰',
  'lọc không khớp trả lời thân thiện',
);
notMatch(bcLocKhongKhop.text, /BÁO CÁO SẢN XUẤT/, 'lọc không khớp không gửi tiêu đề báo cáo');

const bcRong = taoVanBanBaoCao([], { dateKey: '2026-12-24' });
match(bcRong.text, /Không tìm thấy ảnh nào/, 'không có ảnh');
eq(bcRong.stats.soAnhPhanTich, 0, 'thống kê rỗng');

const bcChanDoan = taoVanBanBaoCao([], {
  dateKey: '2026-12-24',
  chanDoan: { soTinNhan: 0, loaiTin: {}, anhLichSu: 0, anhBoNho: 0 },
});
match(bcChanDoan.text, /Chẩn đoán: 0 tin nhắn trong ngày/, 'chẩn đoán rỗng');
match(bcChanDoan.text, /trước khi bot đăng nhập/, 'chẩn đoán gợi ý gửi lại ảnh');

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

// --- Phiếu giao nhận bê tông TSGTNT (mẫu thực tế) ---
const phieuBeTong = [
  {
    ok: true,
    msgId: 'phieu-1',
    data: {
      la_bao_cao_san_xuat: true,
      loai_tai_lieu: 'phiếu giao nhận bê tông',
      nhom: [
        {
          cong_ty: 'CÔNG TY TNHH XÂY DỰNG VÀ PHÁT TRIỂN KHU CÔNG NGHIỆP KIM NGUYÊN LONG',
          cong_trinh: 'NHÀ MÁY HUAMIN',
          dia_diem: 'KCN TMTC THUỘC KKT CK MỘC BÀI - Ấp Thuận Đông, Xã Bến Cầu, Tỉnh Tây Ninh',
          ngay: '2026-12-24',
          chi_tieu: [
            {
              ten: 'Bê tông M250R28 (độ sụt 10±2)',
              don_vi: 'm3',
              gia_tri: 10,
              hang_muc: 'TẦNG 1,2 NHÀ XE',
              ghi_chu: 'xe 51M 93245, cộng dồn 170 m3',
            },
          ],
          tom_ket: '',
        },
      ],
    },
  },
  {
    ok: true,
    msgId: 'phieu-2',
    data: {
      la_bao_cao_san_xuat: true,
      loai_tai_lieu: 'phiếu giao nhận bê tông',
      nhom: [
        {
          cong_ty: 'CÔNG TY CỔ PHẦN XÂY DỰNG CÔNG NGHIỆP CHÍ THÀNH',
          cong_trinh: 'VECTO PIPING VIET NAM',
          dia_diem:
            'Lô 01-8-2, 01-10, 01-12A, 01-14, Đường N10, Khu Công Nghiệp Phước Đông, Xã Hưng thuận, Tỉnh Tây Ninh',
          ngay: '2026-12-24',
          chi_tieu: [
            {
              ten: 'Bê tông M250R28 (độ sụt 10±2)',
              don_vi: 'm3',
              gia_tri: 7,
              hang_muc: 'Vách hồ ga thoát nước thải WA2,3,9,10,11,12,13,14,15,16 (GS DÙNG)',
              ghi_chu: 'xe 51M 97691, cộng dồn 7 m3',
            },
          ],
          tom_ket: '',
        },
      ],
    },
  },
];
const bcBeTong = taoVanBanBaoCao(phieuBeTong, { dateKey: '2026-12-24', tenNhom: 'Test' });
eq(bcBeTong.stats.soAnhDocDuoc, 2, 'phiếu bê tông: đọc 2 ảnh');
eq(bcBeTong.stats.soNhom, 2, 'phiếu bê tông: 2 công ty/công trình');
match(bcBeTong.text, /Tổng theo đơn vị: 17 m3/, 'phiếu bê tông: 10 + 7 = 17 m3');
notMatch(bcBeTong.text, /177 m3/, 'phiếu bê tông: không cộng cột cộng dồn');
match(bcBeTong.text, /Địa điểm: KCN TMTC/, 'phiếu bê tông: có địa điểm');
match(
  bcBeTong.text,
  /TẦNG 1,2 NHÀ XE — Bê tông M250R28 \(độ sụt 10±2\): 10 m3/,
  'phiếu bê tông: hạng mục + mác + lượng xuất',
);
match(bcBeTong.text, /Vách hồ ga thoát nước thải WA2/, 'phiếu bê tông: hạng mục phiếu 2');
match(bcBeTong.text, /CÔNG TY CỔ PHẦN XÂY DỰNG CÔNG NGHIỆP CHÍ THÀNH/, 'phiếu bê tông: công ty bên nhận');

// Nhiều phiếu cùng công ty + công trình + hạng mục + mác thì cộng dồn và đếm số phiếu.
const bcGopPhieu = taoVanBanBaoCao(
  [
    {
      ok: true,
      msgId: 'gop-1',
      data: {
        la_bao_cao_san_xuat: true,
        nhom: [
          {
            cong_ty: 'Cty A',
            cong_trinh: 'Nhà B',
            chi_tieu: [
              { ten: 'Bê tông M250R28', don_vi: 'm3', gia_tri: 10, hang_muc: 'Sàn tầng 2' },
            ],
          },
        ],
      },
    },
    {
      ok: true,
      msgId: 'gop-2',
      data: {
        la_bao_cao_san_xuat: true,
        nhom: [
          {
            cong_ty: 'Cty A',
            cong_trinh: 'Nhà B',
            chi_tieu: [
              { ten: 'Bê tông M250R28', don_vi: 'm3', gia_tri: 7.5, hang_muc: 'Sàn tầng 2' },
            ],
          },
        ],
      },
    },
  ],
  { dateKey: '2026-12-24' },
);
eq(bcGopPhieu.stats.soNhom, 1, 'gộp phiếu cùng công ty công trình');
match(
  bcGopPhieu.text,
  /Sàn tầng 2 — Bê tông M250R28: 17,5 m3 \(2 phiếu\)/,
  'gộp phiếu cùng hạng mục, đếm số phiếu',
);

// --- Tra cứu biển số xe trong tin nhắn ---
eq(layBienSoTuTinNhan('51M-93245').length, 1, 'nhận biển số có gạch');
eq(layBienSoTuTinNhan('51M-93245')[0].khoa, '51M93245', 'chuẩn hoá biển số có gạch');
eq(layBienSoTuTinNhan('xe 51m 93245 nhé')[0].khoa, '51M93245', 'nhận biển số có dấu cách');
eq(layBienSoTuTinNhan('51m.932.45')[0].khoa, '51M93245', 'nhận biển số có dấu chấm');
eq(layBienSoTuTinNhan('51LD-12345')[0].khoa, '51LD12345', 'nhận biển số 2 chữ cái');
eq(layBienSoTuTinNhan('24/12/2026 báo cáo sản xuất').length, 0, 'ngày tháng không phải biển số');
eq(layBienSoTuTinNhan('0912345678').length, 0, 'số điện thoại không phải biển số');
eq(
  layBienSoTuTinNhan('51M 93245 và 51M-93245').length,
  1,
  'bỏ trùng cùng biển số trong một tin',
);

const vbXe = taoVanBanTraCuuXe([
  {
    bien: { khoa: '51M93245', hien: '51M-93245' },
    kq: {
      bien_so: '51M-93245',
      tong_chuyen: 12,
      chuyen_lon: 7,
      chuyen_nho: 5,
      km: 145.5,
      bttd: 12.3,
      so_chuyen_chua_km: 0,
    },
  },
]);
match(vbXe, /DỮ LIỆU CHUYẾN — XE 51M-93245/, 'tiêu đề tra cứu xe');
match(vbXe, /Tổng chuyến: 12/, 'tra cứu tổng chuyến');
match(vbXe, /Chuyến lớn: 7/, 'tra cứu chuyến lớn');
match(vbXe, /Chuyến nhỏ: 5/, 'tra cứu chuyến nhỏ');
match(vbXe, /Km: 145,5/, 'tra cứu km');
match(vbXe, /BTTD: 12,3 m3/, 'tra cứu BTTD');
notMatch(vbXe, /Chuyến chưa nhập km/, 'không hiện chưa nhập km khi đủ km');

const vbXeThieuKm = taoVanBanTraCuuXe([
  {
    bien: { khoa: '51M93245', hien: '51M-93245' },
    kq: {
      bien_so: '51M-93245',
      tong_chuyen: 2,
      chuyen_lon: 1,
      chuyen_nho: 1,
      km: 0,
      bttd: 0,
      so_chuyen_chua_km: 2,
    },
  },
]);
match(vbXeThieuKm, /Chuyến chưa nhập km: 2/, 'nhắc số chuyến chưa nhập km');

const vbXeKhongCo = taoVanBanTraCuuXe([
  { bien: { khoa: '51M99999', hien: '51M 99999' }, kq: null },
]);
match(vbXeKhongCo, /Không tìm thấy dữ liệu chuyến/, 'báo không tìm thấy xe');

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
