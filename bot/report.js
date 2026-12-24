// =====================================================================
// bot/report.js
// Phần logic thuần của bot Zalo (không gọi mạng, không cần Zalo/Gemini):
//   - Ngày giờ theo múi giờ Việt Nam (UTC+7)
//   - Nhận dạng lệnh trong nhóm (/baocao, /help, /vaonhom)
//   - Gom kết quả đọc ảnh thành báo cáo sản xuất theo công ty – công trình
//   - Chia văn bản dài thành nhiều tin nhắn Zalo
// File này được bot/selftest.js kiểm tra để bảo đảm không hỏng logic.
// =====================================================================

export const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

// Câu trả lời khi lọc báo cáo theo từ khoá mà không có công ty/công trình nào khớp.
export const LOI_HE_THONG_BAN =
  'Hệ thống đang bận chưa xử lý được anh thử lại sau giúp em nhé. Em cảm ơn! 🥰';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function cat(s, n) {
  const t = String(s ?? '').trim();
  if (!t) return '';
  return t.length <= n ? t : t.slice(0, Math.max(1, n - 1)).trimEnd() + '…';
}

function chuoiSach(v) {
  if (typeof v === 'string') return v.replace(/\s+/g, ' ').trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

// Chuẩn hoá để so khớp: chữ thường, bỏ dấu tiếng Việt, đ -> d.
export function chuanHoa(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

// Lỗi phiên Zalo hết hiệu lực. Zalo trả mã 600 kèm câu
// "zpw_sek bị thiếu hoặc không đúng" khi cookie phiên đã bị thay/ thu hồi
// (thường do mở Zalo Web cùng tài khoản bot).
export function laLoiPhienZalo(e) {
  const code = Number(e?.code ?? e?.error_code ?? NaN);
  const msg = chuanHoa(e?.message || e || '');
  return (
    code === 600 ||
    msg.includes('zpw_sek') ||
    msg.includes('phien dang nhap') ||
    msg.includes('session expired') ||
    msg.includes('session')
  );
}

// Đọc một số từ JSON của AI: chấp nhận số hoặc chuỗi kiểu "12,5" / "1.234,5".
export function docSo(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const m = v.replace(/\s+/g, '').match(/-?\d[\d.,]*/);
  if (!m) return null;
  let t = m[0];
  const coPhay = t.includes(',');
  const coCham = t.includes('.');
  if (coPhay && coCham) {
    if (t.lastIndexOf(',') > t.lastIndexOf('.')) {
      t = t.replace(/\./g, '').replace(',', '.');
    } else {
      t = t.replace(/,/g, '');
    }
  } else if (coPhay) {
    const phan = t.split(',');
    if (phan.length === 2 && phan[1].length <= 2) t = phan[0] + '.' + phan[1];
    else t = t.replace(/,/g, '');
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// Định dạng số kiểu Việt Nam: 1.234.567,5
export function dinhDangSo(n) {
  if (!Number.isFinite(n)) return '';
  const am = n < 0;
  const r = Math.round(Math.abs(n) * 1000) / 1000;
  const [ng, leGoc] = r.toFixed(3).split('.');
  const ngFmt = ng.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const le = leGoc.replace(/0+$/, '');
  return (am ? '-' : '') + ngFmt + (le ? ',' + le : '');
}

// Zalo trả ts dạng chuỗi mili-giây; một số nguồn trả giây, micro-giây
// hoặc nano-giây. Chuẩn hoá tất cả về mili-giây.
export function chuanTs(v) {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return NaN;
  if (n < 1e11) return n * 1000; // giây
  if (n > 1e17) return Math.round(n / 1e6); // nano-giây
  if (n > 1e14) return Math.round(n / 1000); // micro-giây
  return n;
}

export function ngayHomNay(nowMs = Date.now()) {
  return new Date(Number(nowMs) + VN_OFFSET_MS).toISOString().slice(0, 10);
}

function ngayTruoc(dateKey, soNgay) {
  const k = khungNgayVn(dateKey);
  if (!k) return dateKey;
  return new Date(k.tu - soNgay * 86400000 + VN_OFFSET_MS).toISOString().slice(0, 10);
}

// 'YYYY-MM-DD' -> [bắt đầu, kết thúc) theo mili-giây UTC, ngày Việt Nam (UTC+7).
export function khungNgayVn(dateKey) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey ?? ''));
  if (!m) return null;
  const y = Number(m[1]);
  const th = Number(m[2]);
  const ng = Number(m[3]);
  const utc = Date.UTC(y, th - 1, ng);
  const kt = new Date(utc);
  if (kt.getUTCFullYear() !== y || kt.getUTCMonth() !== th - 1 || kt.getUTCDate() !== ng) return null;
  const tu = utc - VN_OFFSET_MS;
  return { tu, den: tu + 86400000 };
}

export function dinhDangNgayVn(dateKey) {
  const k = khungNgayVn(dateKey);
  if (!k) return String(dateKey ?? '');
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

// Đọc ngày ở đầu chuỗi lệnh. Trả về { dateKey, coNgay, rest, loi }.
export function docNgayDauChuoi(chuoi, nowMs = Date.now()) {
  const goc = String(chuoi ?? '').trim();
  const homNay = ngayHomNay(nowMs);
  if (!goc) return { dateKey: homNay, coNgay: false, rest: '', loi: null };

  const toks = goc.split(/\s+/);
  let i = 0;
  if (chuanHoa(toks[i]) === 'ngay') i++;
  if (i >= toks.length) return { dateKey: homNay, coNgay: false, rest: '', loi: null };

  const t = chuanHoa(toks[i]);
  let dateKey = null;
  let coNgay = false;

  if (t === 'hom') {
    const t2 = chuanHoa(toks[i + 1] || '');
    if (t2 === 'nay') {
      dateKey = homNay;
      coNgay = true;
      i += 2;
    } else if (t2 === 'qua') {
      dateKey = ngayTruoc(homNay, 1);
      coNgay = true;
      i += 2;
    }
  } else if (t === 'nay') {
    dateKey = homNay;
    coNgay = true;
    i += 1;
  } else if (t === 'qua') {
    dateKey = ngayTruoc(homNay, 1);
    coNgay = true;
    i += 1;
  } else {
    const tok = toks[i].replace(/[,;]+$/, '');
    let y;
    let mo;
    let ng;
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(tok);
    if (m) {
      y = Number(m[1]);
      mo = Number(m[2]);
      ng = Number(m[3]);
    } else {
      m = /^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?$/.exec(tok);
      if (m) {
        ng = Number(m[1]);
        mo = Number(m[2]);
        if (m[3]) {
          y = Number(m[3]);
          if (y < 100) y += 2000;
        } else {
          y = Number(homNay.slice(0, 4));
        }
      }
    }
    if (m) {
      const key = `${y}-${pad2(mo)}-${pad2(ng)}`;
      if (y < 2000) {
        return { dateKey: null, coNgay: true, rest: '', loi: `Năm trong ngày "${tok}" không hợp lệ.` };
      }
      if (!khungNgayVn(key)) {
        return {
          dateKey: null,
          coNgay: true,
          rest: '',
          loi: `Ngày "${tok}" không hợp lệ. Dùng dạng 24/12/2026, 24/12 hoặc 2026-12-24.`,
        };
      }
      dateKey = key;
      coNgay = true;
      i += 1;
    }
  }

  if (!coNgay) {
    return { dateKey: homNay, coNgay: false, rest: toks.slice(i).join(' ').trim(), loi: null };
  }
  return { dateKey, coNgay: true, rest: toks.slice(i).join(' ').trim(), loi: null };
}

// Nhận dạng lệnh. Chỉ nhận lệnh bắt đầu bằng "/" hoặc "!" để tránh
// vô tình kích hoạt khi mọi người đang nói "báo cáo sản xuất ...".
export function phanTichLenh(noiDung, nowMs = Date.now()) {
  const raw = String(noiDung ?? '').trim();
  if (!raw || !/^[\/!]/.test(raw)) return { loai: null };

  let m = /^[\/!]\s*(baocao|bao\s*cao|báo\s*cáo|bc|report)(?=$|\s)([\s\S]*)$/i.exec(raw);
  if (m) {
    const args = (m[2] || '').trim();
    const doc = docNgayDauChuoi(args, nowMs);
    if (doc.loi) return { loai: 'loi', thongBao: doc.loi };
    return {
      loai: 'bao_cao',
      dateKey: doc.dateKey,
      boLoc: doc.rest.trim(),
      coNgay: doc.coNgay,
    };
  }

  m = /^[\/!]\s*(help|trogiup|tro\s*giup|trợ\s*giúp|huongdan|hướng\s*dẫn|hd)(?=$|\s)/i.exec(raw);
  if (m) return { loai: 'tro_giup' };

  m = /^[\/!]\s*(kiemtra|kiểm\s*tra|debug|check)(?=$|\s)([\s\S]*)$/i.exec(raw);
  if (m) {
    const args = (m[2] || '').trim();
    const doc = docNgayDauChuoi(args, nowMs);
    if (doc.loi) return { loai: 'loi', thongBao: doc.loi };
    return { loai: 'kiem_tra', dateKey: doc.dateKey, coNgay: doc.coNgay };
  }

  m = /^[\/!]\s*(vaonhom|vao\s*nhom|vào\s*nhóm|join|tham\s*gia)(?=$|\s)([\s\S]*)$/i.exec(raw);
  if (m) {
    const args = (m[2] || '').trim();
    const lm = /(https?:\/\/\S+)/i.exec(args);
    if (!lm) {
      return {
        loai: 'loi',
        thongBao: 'Thiếu link mời nhóm. Ví dụ: /vaonhom https://zalo.me/g/abcxyz',
      };
    }
    return { loai: 'vao_nhom', link: lm[1] };
  }

  return { loai: null };
}

function chuanNgay(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) {
    const key = `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
    return khungNgayVn(key) ? key : '';
  }
  m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/.exec(s);
  if (m) {
    const key = `${m[3]}-${pad2(m[2])}-${pad2(m[1])}`;
    return khungNgayVn(key) ? key : '';
  }
  return '';
}

// Các biến thể của từ khoá lọc: bỏ tiền tố "Cty", "Công ty", "Công trình"... để
// gõ "Cty ABC" vẫn khớp công ty "Công ty ABC".
function bienTheTuKhoa(boK) {
  const ds = new Set();
  let t = String(boK || '').trim();
  if (!t) return [];
  ds.add(t);
  for (let i = 0; i < 3; i++) {
    const t2 = t.replace(
      /^(cong ty co phan|cong ty tnhh|cong ty cp|cong ty|cty co phan|cty tnhh|cty cp|cty|cong trinh|du an)\s+/,
      '',
    );
    if (!t2 || t2 === t) break;
    ds.add(t2);
    t = t2;
  }
  return [...ds];
}

function khoaNhomTen(s, loai) {
  let k = chuanHoa(s).replace(/[^a-z0-9]+/g, ' ').trim();
  if (loai === 'cong_ty') {
    k = k.replace(
      /^(cong ty co phan|cong ty tnhh|cong ty cp|cong ty|cty co phan|cty tnhh|cty cp|cty|doanh nghiep|nha thau)\s+/,
      '',
    );
  } else {
    k = k.replace(/^(cong trinh|du an)\s+/, '');
  }
  return k || 'khong ro';
}

// Gom các kết quả đọc ảnh (mỗi ảnh một object JSON từ AI) thành nhóm công ty – công trình.
export function gomBaoCao(ketQua, { boLoc = '' } = {}) {
  const thongKe = {
    soAnhPhanTich: 0,
    soAnhDocDuoc: 0,
    soAnhKhongPhai: 0,
    soAnhLoi: 0,
    soNhom: 0,
    soNhomKhop: 0,
    soAnhKhop: 0,
    daLoc: false,
  };
  const dsNhom = new Map();
  const dsKetQua = Array.isArray(ketQua) ? ketQua : [];
  thongKe.soAnhPhanTich = dsKetQua.length;

  for (let viTriAnh = 0; viTriAnh < dsKetQua.length; viTriAnh++) {
    const kq = dsKetQua[viTriAnh];
    if (!kq || kq.ok === false || !kq.data || typeof kq.data !== 'object') {
      thongKe.soAnhLoi++;
      continue;
    }
    const d = kq.data;
    if (d.la_bao_cao_san_xuat === false) {
      thongKe.soAnhKhongPhai++;
      continue;
    }

    // Một ảnh có thể chứa nhiều công ty / công trình (bảng tổng hợp):
    // ưu tiên mảng "nhom"; không có thì coi cả ảnh là một nhóm.
    const khoaAnh = String(kq.msgId || `#${viTriAnh}`);
    const dsPhan =
      Array.isArray(d.nhom) && d.nhom.length > 0
        ? d.nhom.filter((p) => p && typeof p === 'object')
        : [d];

    let coNoiDung = false;
    for (const phan of dsPhan) {
      const ct = cat(chuoiSach(phan.cong_ty ?? d.cong_ty), 120);
      const ctr = cat(chuoiSach(phan.cong_trinh ?? d.cong_trinh), 160);
      const diaDiem = cat(chuoiSach(phan.dia_diem ?? d.dia_diem), 220);
      const dsChiTieu = Array.isArray(phan.chi_tieu) ? phan.chi_tieu : [];
      const tomKet = cat(chuoiSach(phan.tom_ket ?? d.tom_ket), 400);
      if (dsChiTieu.length === 0 && !tomKet) continue;
      coNoiDung = true;

      const khoa = khoaNhomTen(ct, 'cong_ty') + '||' + khoaNhomTen(ctr, 'cong_trinh');
      let nhom = dsNhom.get(khoa);
      if (!nhom) {
        nhom = {
          congTy: ct,
          congTrinh: ctr,
          diaDiem: '',
          soAnh: 0,
          anhDa: new Set(),
          chiTieu: new Map(),
          tomTat: [],
          ngayKhac: new Set(),
        };
        dsNhom.set(khoa, nhom);
      }
      nhom.anhDa.add(khoaAnh);
      if (!nhom.congTy && ct) nhom.congTy = ct;
      if (!nhom.congTrinh && ctr) nhom.congTrinh = ctr;
      if (!nhom.diaDiem && diaDiem) nhom.diaDiem = diaDiem;
      const ngayAnh = chuanNgay(phan.ngay ?? d.ngay);
      if (ngayAnh) nhom.ngayKhac.add(ngayAnh);
      if (tomKet && !nhom.tomTat.includes(tomKet)) nhom.tomTat.push(tomKet);

      for (const item of dsChiTieu) {
        if (!item || typeof item !== 'object') continue;
        const ten = cat(chuoiSach(item.ten || item.hang_muc || item.noi_dung), 160);
        if (!ten) continue;
        const donVi = cat(chuoiSach(item.don_vi), 24);
        const hangMuc = cat(chuoiSach(item.hang_muc ?? phan.hang_muc), 120);
        const giaTri = docSo(item.gia_tri);
        const ghiChu = cat(chuoiSach(item.ghi_chu), 120);
        const k = chuanHoa(hangMuc) + '|' + chuanHoa(ten) + '|' + chuanHoa(donVi);
        let ct2 = nhom.chiTieu.get(k);
        if (!ct2) {
          ct2 = { ten, donVi, hangMuc, tong: 0, coSo: false, soPhieu: 0, ghiChu: [] };
          nhom.chiTieu.set(k, ct2);
        }
        if (giaTri !== null) {
          ct2.tong += giaTri;
          ct2.coSo = true;
          ct2.soPhieu++;
        }
        if (ghiChu && !ct2.ghiChu.includes(ghiChu) && ct2.ghiChu.length < 2) {
          ct2.ghiChu.push(ghiChu);
        }
      }
    }

    if (coNoiDung) thongKe.soAnhDocDuoc++;
    else thongKe.soAnhKhongPhai++;
  }

  const boK = chuanHoa(boLoc);
  const dsBoK = bienTheTuKhoa(boK);
  thongKe.daLoc = !!boK;
  const tatCa = [...dsNhom.values()];
  thongKe.soNhom = tatCa.length;
  const khop = !boK
    ? tatCa
    : tatCa.filter((n) => {
        const goc = chuanHoa(n.congTy + ' ' + n.congTrinh + ' ' + (n.diaDiem || ''));
        for (const v of dsBoK) {
          if (goc.includes(v)) return true;
          for (const ct2 of n.chiTieu.values()) {
            if (chuanHoa(ct2.ten).includes(v)) return true;
            if (ct2.hangMuc && chuanHoa(ct2.hangMuc).includes(v)) return true;
          }
        }
        return false;
      });
  khop.sort(
    (a, b) =>
      (a.congTy || '').localeCompare(b.congTy || '', 'vi') ||
      (a.congTrinh || '').localeCompare(b.congTrinh || '', 'vi'),
  );
  thongKe.soNhomKhop = khop.length;

  const tongTheoDonVi = new Map();
  const anhKhop = new Set();
  for (const n of khop) {
    n.soAnh = n.anhDa ? n.anhDa.size : n.soAnh || 0;
    for (const a of n.anhDa || []) anhKhop.add(a);
    n.dsChiTieu = [...n.chiTieu.values()].sort(
      (a, b) =>
        (a.hangMuc || '\uffff').localeCompare(b.hangMuc || '\uffff', 'vi') ||
        b.tong - a.tong ||
        a.ten.localeCompare(b.ten, 'vi'),
    );
    for (const ct2 of n.dsChiTieu) {
      if (!ct2.coSo) continue;
      const kdv = chuanHoa(ct2.donVi) || '__khong_don_vi';
      const o = tongTheoDonVi.get(kdv) || { donVi: ct2.donVi, tong: 0 };
      o.tong += ct2.tong;
      tongTheoDonVi.set(kdv, o);
    }
  }
  thongKe.soAnhKhop = anhKhop.size;

  return {
    thongKe,
    nhom: khop,
    tatCaNhom: tatCa,
    tongTheoDonVi: [...tongTheoDonVi.values()].sort((a, b) => Math.abs(b.tong) - Math.abs(a.tong)),
  };
}

// Dựng văn bản báo cáo gửi vào nhóm Zalo (thuần chữ, chia được nhiều tin).
export function taoVanBanBaoCao(ketQua, thongTin = {}) {
  const {
    dateKey,
    tenNhom = '',
    boLoc = '',
    soAnhTimThay = null,
    soAnhDaChon = null,
    gioiHanAnh = null,
    chanDoan = null,
  } = thongTin;
  const gom = gomBaoCao(ketQua, { boLoc });
  const tk = gom.thongKe;
  const lines = [];

  // Lọc theo từ khoá nhưng không công ty/công trình nào khớp: trả lời thân thiện, gọn.
  if (tk.daLoc && tk.soNhom > 0 && gom.nhom.length === 0) {
    return {
      text: LOI_HE_THONG_BAN,
      stats: { ...tk, tongTheoDonVi: gom.tongTheoDonVi },
    };
  }

  lines.push(`📋 BÁO CÁO SẢN XUẤT — NGÀY ${dinhDangNgayVn(dateKey)}`);
  if (tenNhom) lines.push(`Nhóm: ${cat(chuoiSach(tenNhom), 120)}`);
  if (boLoc) lines.push(`Lọc theo: "${cat(chuoiSach(boLoc), 80)}"`);

  let nguon = `Đã đọc ${tk.soAnhDocDuoc} ảnh báo cáo`;
  const boQua = [];
  if (tk.soAnhKhongPhai) boQua.push(`${tk.soAnhKhongPhai} ảnh không phải báo cáo sản xuất`);
  if (tk.soAnhLoi) boQua.push(`${tk.soAnhLoi} ảnh không đọc được`);
  if (boQua.length) nguon += ` (bỏ qua ${boQua.join(', ')})`;
  if (Number.isFinite(soAnhTimThay)) nguon += ` / ${soAnhTimThay} ảnh tìm thấy trong ngày`;
  lines.push(`Nguồn: ${nguon}.`);

  if (Number.isFinite(soAnhTimThay) && Number.isFinite(soAnhDaChon) && soAnhTimThay > soAnhDaChon) {
    lines.push(
      `⚠️ Có ${soAnhTimThay} ảnh nhưng chỉ đọc ${soAnhDaChon} ảnh đầu tiên (giới hạn ${gioiHanAnh ?? soAnhDaChon}); tăng BOT_MAX_IMAGES nếu cần đọc hết.`,
    );
  }

  // Lý do ảnh không đọc được (tải ảnh lỗi, Gemini lỗi, thiếu khoá...) để dễ xử lý.
  const loiAnh = new Map();
  for (const kq of Array.isArray(ketQua) ? ketQua : []) {
    if (!kq || kq.ok !== false) continue;
    const s = cat(chuoiSach(kq.error || 'Lỗi không rõ'), 150);
    if (s) loiAnh.set(s, (loiAnh.get(s) || 0) + 1);
  }
  if (loiAnh.size > 0) {
    const ds = [...loiAnh.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([s, n]) => `${s}${n > 1 ? ` (×${n})` : ''}`)
      .join(' · ');
    lines.push(`Lỗi đọc ảnh: ${ds}.`);
  }

  if (gom.tongTheoDonVi.length) {
    const ds = gom.tongTheoDonVi
      .map((x) => `${dinhDangSo(x.tong)}${x.donVi ? ' ' + x.donVi : ''}`)
      .join(' · ');
    lines.push(`Tổng theo đơn vị: ${ds}`);
  }
  lines.push('');

  if (tk.soAnhPhanTich === 0) {
    lines.push(`Không tìm thấy ảnh nào trong nhóm gửi ngày ${dinhDangNgayVn(dateKey)}.`);
    if (chanDoan) {
      const dsLoai = Object.entries(chanDoan.loaiTin || {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([k, v]) => `${k}: ${v}`)
        .join(' · ');
      lines.push(
        `Chẩn đoán: ${chanDoan.soTinNhan ?? 0} tin nhắn trong ngày` +
          (dsLoai ? ` (${dsLoai})` : '') +
          ` · ảnh trong lịch sử Zalo: ${chanDoan.anhLichSu ?? 0}` +
          ` · ảnh bot nhận trực tiếp: ${chanDoan.anhBoNho ?? 0}.`,
      );
      if ((chanDoan.soTinNhan ?? 0) === 0) {
        if (chanDoan.loiLichSu) {
          lines.push(
            `Không đọc được lịch sử Zalo: ${cat(chuoiSach(chanDoan.loiLichSu), 160)}. Chỉ dùng ảnh bot nhận trực tiếp.`,
          );
        } else {
          lines.push(
            'Zalo chỉ trả lịch sử tin nhắn của phiên đăng nhập hiện tại — ảnh gửi trước khi bot đăng nhập hoặc trước khi bot vào nhóm sẽ không đọc được. Hãy gửi lại ảnh sau khi bot đăng nhập; bot tự lưu ảnh nhận được trong lúc đang chạy.',
          );
        }
      } else {
        lines.push(
          `Có tin nhắn trong ngày nhưng không lấy được ảnh nào — gõ /kiemtra ${dinhDangNgayVn(dateKey)} để xem loại tin nhắn Zalo trả về.`,
        );
      }
    } else {
      lines.push('Kiểm tra lại ngày, hoặc ảnh có thể đã bị Zalo ẩn/xoá khỏi lịch sử nhóm.');
    }
  } else if (gom.nhom.length === 0) {
    if (tk.soAnhDocDuoc === 0) {
      lines.push('Có ảnh trong ngày nhưng không có ảnh nào là báo cáo sản xuất đọc được.');
    } else {
      lines.push('Không có số liệu sản xuất nào được đọc từ ảnh trong ngày.');
    }
  } else {
    gom.nhom.forEach((n, i) => {
      const tieuDe = [n.congTy || 'Chưa rõ công ty', n.congTrinh || 'Chưa rõ công trình'].join(' — ');
      lines.push(`${i + 1}. ${tieuDe}  (${n.soAnh} ảnh)`);
      if (n.diaDiem) lines.push(`   Địa điểm: ${n.diaDiem}`);
      const dsChiTieu = n.dsChiTieu || [];
      for (const ct of dsChiTieu) {
        const nhanTen = ct.hangMuc ? `${ct.hangMuc} — ${ct.ten}` : ct.ten;
        let dong = `   • ${nhanTen}`;
        if (ct.coSo) dong += `: ${dinhDangSo(ct.tong)}${ct.donVi ? ' ' + ct.donVi : ''}`;
        else if (ct.donVi) dong += ` (${ct.donVi})`;
        if (ct.soPhieu > 1) dong += ` (${ct.soPhieu} phiếu)`;
        if (ct.ghiChu.length) dong += ` — ${ct.ghiChu.join('; ')}`;
        lines.push(dong);
      }
      if (dsChiTieu.length === 0) {
        lines.push('   • Không có số liệu dạng bảng; nội dung:');
        for (const t of (n.tomTat || []).slice(0, 3)) lines.push(`     – ${t}`);
      }
      const ngayKhac = [...(n.ngayKhac || [])].filter((x) => x && x !== dateKey).sort();
      if (ngayKhac.length) {
        const dsNgay = ngayKhac.slice(0, 3).map(dinhDangNgayVn).join(', ');
        lines.push(`   Ghi chú: ảnh có ghi ngày ${dsNgay}${ngayKhac.length > 3 ? '…' : ''}.`);
      }
      lines.push('');
    });
    lines.push(`Tổng: ${gom.nhom.length} công ty/công trình, ${tk.soAnhKhop} ảnh trong báo cáo.`);
  }

  lines.push('— Bot Zalo TSGTNT, tự động đọc ảnh trong nhóm.');

  return {
    text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    stats: { ...tk, tongTheoDonVi: gom.tongTheoDonVi },
  };
}

// Chia văn bản dài thành các tin nhắn không vượt giới hạn Zalo.
export function chiaTinNhan(van, gioiHan = 1800) {
  const text = String(van ?? '').trim();
  if (!text) return [];
  const anToan = Math.max(200, gioiHan - 12);
  const ds = [];
  let hien = '';

  for (const d0 of text.split('\n')) {
    let d = d0;
    if (d.length > anToan) {
      if (hien) {
        ds.push(hien);
        hien = '';
      }
      while (d.length > anToan) {
        ds.push(d.slice(0, anToan));
        d = d.slice(anToan);
      }
      hien = d;
      continue;
    }
    if (!hien) {
      hien = d;
    } else if (hien.length + 1 + d.length <= anToan) {
      hien += '\n' + d;
    } else {
      ds.push(hien);
      hien = d;
    }
  }
  if (hien) ds.push(hien);

  return ds.filter(Boolean).map((p, i) => (i === 0 ? p : '↪️ ' + p));
}
