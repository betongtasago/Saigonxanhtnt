// js/xlsx.js
// ĐÓNG GÓI FILE .XLSX TAY, KHÔNG CẦN THƯ VIỆN.
//
// VÌ SAO TỰ VIẾT:
//   File .xlsx thực chất là một file ZIP chứa vài file XML. Viết tay thì
//   không phải cài SheetJS, không phụ thuộc CDN, chạy offline được. App
//   chạy trên máy tính công ty và trên điện thoại, mạng có lúc chập chờn.
//
// DÙNG CHUNG CHO:
//   - Báo cáo sản xuất nhà máy (js/trang-bao-cao.js)
//   - Bảng chấm công tài xế (js/cham-cong.js)
//
// CÁCH DÙNG:
//   const blob = await xlsx({ rows, cotRong, tenSheet });
//   taiXuong(blob, 'ten-file.xlsx');
//
// rows là mảng dòng, mỗi dòng { col, cells } với cell = {
//   value, kien, colspan, rowspan, can } — xem chú giải ở dưới.
// =====================================================================

import { nenTang } from './nen-tang.js';

// =====================================================================
// TÊN O VÀ KIỂU Ô
// =====================================================================

// ---------------------------------------------------------------------
// NẾU THÊM STYLE MỚI, LÀM ĐỦ BA BƯỚC NÀY — thiếu một bước là file hỏng:
//   1. thêm số vào TEN_KIEN và STYLE_ID ở dưới;
//   2. thêm một <xf> vào cellXfs trong stylesXlsx()
//      VÀ tăng số trong count="..." của cellXfs đúng bằng thêm;
//   3. fontId / fillId / borderId dùng phải nhỏ hơn count của
//      <fonts> / <fills> / <borders> tương ứng.
//
// Excel không báo lỗi rõ: nó mở được file nhưng bỏ qua style sai, nên
// ô mất khung hoặc mất chữ đậm mà không ai biết. Hãy chạy kiểm tra ở
// cuối file này (kiemTraStyleXlsx) trước khi tin một file xuất ra.
// ---------------------------------------------------------------------

/** ten o kieu A1. */
export function oA1(row, col) {
  let c = col;
  let s = '';
  while (c > 0) {
    const du = (c - 1) % 26;
    s = String.fromCharCode(65 + du) + s;
    c = Math.floor((c - 1) / 26);
  }
  return s + row;
}

/** ten ten style theo KIEN. */
const TEN_KIEN = {
  1: '',            // thuong
  2: 'dam',         // in dam
  3: 'dam_khung',   // in dam + co khung (tieu de cot)
  4: 'dam_tren',    // in dam + duong ke tren (dong tong)
  5: 'dam_nen',     // in dam + nen xam
  6: 'tieu_de',     // chu to, in dam (ten cong ty, ten bao cao)
  7: 'khung_giua',  // co khung + canh giua (o du lieu)
  8: 'khung_phai',  // co khung + canh phai (o so lieu)
  9: 'nghieng',     // in nghieng, chu nho (chu trong duoi chu ky)
  10: 'nho_giua',   // chu 9, co khung, canh giua (o ngay trong bang cham cong)
  11: 'dam_khung_nho', // chu 9, dam, co khung, canh giua (tieu de cot ngay)
  12: 'o_trong',    // co khung, rong (o chua du lieu de van ke vo)
  13: 'tong_cong',  // (ten goi; style that trong cellXfs là xf thứ 12)
  // Ban Pro VIP: de xuat Excel bao cao ngay / du lieu chuyen dung chung
  14: 'dam_giua',       // in dam + canh giua (chu ky, ten nguoi lap)
  15: 'dam_tren_giua',  // in dam + duong ke tren + canh giua (nhan dong tong)
  16: 'dam_tren_phai',  // in dam + duong ke tren + canh phai (so dong tong)
};

/** ten style -> vi tri trong cellXfs (styles.xml, xem stylesXlsx). */
const STYLE_KIEN = {
  thuong: 0, dam: 1, dam_khung: 2, dam_tren: 3, dam_nen: 4,
  tieu_de: 5, khung_giua: 6, khung_phai: 7, ngheng: 8,
  nho_giua: 9, dam_khung_nho: 10, o_trong: 11, tong_cong: 12,
  dam_giua: 13, dam_tren_giua: 14, dam_tren_phai: 15,
};

/** ten o kieu so -> style id. */
const STYLE_ID = {
  1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 7, 9: 8,
  10: 9, 11: 10, 12: 11, 13: 12, 14: 13, 15: 14, 16: 15,
};

/** XML an toàn. */
export function xmlS(chuoi) {
  return String(chuoi ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Tao mot phan tu dong don gian. */
export function r(cells, extra = {}) {
  return { col: 1, cells, ...extra };
}

// =====================================================================
// DUNG rows THANH XML
// =====================================================================

/**
 * Bien mang rows thanh XML sheet. Moi dong la { col, cells, col? }.
 * cell = { col, value, kien, colspan, rowspan }.
 */
function sheetXml(rows) {
  const phan = [];
  // Cac vung o gop, dang 'A1:AH1'. Khong co danh sach nay thi Excel
  // khong biet cell nao gop cell na.
  const gop = [];
  let rowSo = 0;

  for (const dong of rows) {
    rowSo += 1;
    const cells = [];
    let cot = dong.col || 1;

    for (const c of dong.cells) {
      // Có thể đặt c.col để nhảy tới cột đó (ô chữ ký nằm giữa bảng, ô
      // tổng nằm cột 7 giữa các ô trống). Không có c.col thì đi tiếp.
      if (Number.isInteger(c.col) && c.col > 0) cot = c.col;

      const spanC = c.colspan || 1;
      const spanR = c.rowspan || 1;
      const colspan = c.colspan ? ' colspan="' + c.colspan + '"' : '';
      const rowspan = c.rowspan ? ' rowspan="' + c.rowspan + '"' : '';

      const giaTri = String(c.value ?? '');
      const xuongDong = giaTri.includes('\n');

      // Mot cell chi co MOT style trong xlsx. Uu tien:
      //   1) can: 'giua' | 'phai'  -> style co khung + canh do
      //   2) kien                  -> style theo loai o (tieu de, tong, ...)
      // O trong van can style de sheet ke vo, neu khong mat khung.
      let styleId;
      if (c.can === 'giua') styleId = STYLE_KIEN.khung_giua;
      else if (c.can === 'phai') styleId = STYLE_KIEN.khung_phai;
      else if (c.inNgheng) styleId = STYLE_KIEN.nghieng;
      else styleId = STYLE_ID[c.kien] ?? 0;

      if (giaTri === '') {
        cells.push(`<c r="${oA1(rowSo, cot)}" s="${styleId}"${colspan}/>`);
      } else if (!xuongDong && !c.chu && /^-?\d+(\.\d+)?$/.test(giaTri) && giaTri.length < 15) {
        // Chi viet dang SO khi cell khong dat chu: 'chu: true' buoc
        // gia tri thanh chu. Can cho bang cham cong: o ngay '1' la
        // KY HIEU 'di lam', khong phai con so 1 de cong.
        cells.push(`<c r="${oA1(rowSo, cot)}" s="${styleId}"${colspan}><v>${xmlS(giaTri)}</v></c>`);
      } else {
        // WrapText dat trong style; o day tach thanh nhieu <t> cho Excel.
        const t = xuongDong
          ? giaTri.split('\n').map((doan) => `<t xml:space="preserve">${xmlS(doan)}</t>`).join('')
          : `<t xml:space="preserve">${xmlS(giaTri)}</t>`;
        cells.push(`<c r="${oA1(rowSo, cot)}" s="${styleId}"${colspan} t="inlineStr"><is>${t}</is></c>`);
      }
      if (spanC > 1 || spanR > 1) {
        gop.push(oA1(rowSo, cot) + ':' + oA1(rowSo + spanR - 1, cot + spanC - 1));
      }
      cot += spanC;
    }

    phan.push(`<row r="${rowSo}">${cells.join('')}</row>`);
  }

  return { sheetData: phan.join(''), gop };
}

// =====================================================================
// NEN ZIP
// =====================================================================

/** ten file zip: [name, Uint8Array]. */
async function zipXlsx(phanTu) {
  // Dung CompressionStream deflate-raw (co san tren moi trinh duyet moi).
  const nen = async (data) => {
    const cs = new CompressionStream('deflate-raw');
    const stream = new Blob([data]).stream().pipeThrough(cs);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };

  const CRC = (() => {
    const bang = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      bang[n] = c >>> 0;
    }
    return (buf) => {
      let c = 0xffffffff;
      for (let i = 0; i < buf.length; i++) c = bang[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
  })();

  const encoder = new TextEncoder();
  // Gom TẤT CẢ byte vào một mảng trước rồi mới concat — tránh lan truyền
  // toán tử ... qua hàng nghìn phần tử có thể chạm giới hạn stack.
  const doan = [];
  const trungTam = [];
  let offset = 0;

  const ghiU16 = (arr, v) => { arr.push(v & 0xff, (v >>> 8) & 0xff); };
  const ghiU32 = (arr, v) => { arr.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff); };

  for (const [ten, duLieuGoc] of phanTu) {
    const tenByte = encoder.encode(ten);
    const crc = CRC(duLieuGoc);
    const daNen = await nen(duLieuGoc);
    // Neu deflate khong nen duoc (file be hon) thi gui that (phuong thuc 0).
    const dung = daNen.length < duLieuGoc.length ? daNen : duLieuGoc;
    const phuongThuc = daNen.length < duLieuGoc.length ? 8 : 0;

    const localHead = [];
    ghiU32(localHead, 0x04034b50);
    ghiU16(localHead, 20);
    ghiU16(localHead, 0x0800);      // co ten UTF-8
    ghiU16(localHead, phuongThuc);
    ghiU16(localHead, 0); ghiU16(localHead, 0);   // thoi gian
    ghiU32(localHead, crc);
    ghiU32(localHead, dung.length);
    ghiU32(localHead, duLieuGoc.length);
    ghiU16(localHead, tenByte.length);
    ghiU16(localHead, 0);

    doan.push(new Uint8Array(localHead), tenByte, dung);

    const central = [];
    ghiU32(central, 0x02014b50);
    ghiU16(central, 20); ghiU16(central, 20);
    ghiU16(central, 0x0800);
    ghiU16(central, phuongThuc);
    ghiU16(central, 0); ghiU16(central, 0);
    ghiU32(central, crc);
    ghiU32(central, dung.length);
    ghiU32(central, duLieuGoc.length);
    ghiU16(central, tenByte.length);
    ghiU16(central, 0);             // extra len
    ghiU16(central, 0);             // comment len
    ghiU16(central, 0);             // disk number
    ghiU16(central, 0);             // internal attrs
    ghiU32(central, 0);             // external attrs
    ghiU32(central, offset);        // local header offset
    central.push(...tenByte);
    trungTam.push(new Uint8Array(central));

    offset += localHead.length + tenByte.length + dung.length;
  }

  const localArr = Uint8ArrayConcat(doan);
  const trungArr = Uint8ArrayConcat(trungTam);

  const cuoi = [];
  ghiU32(cuoi, 0x06054b50);
  ghiU16(cuoi, 0); ghiU16(cuoi, 0);
  ghiU16(cuoi, phanTu.length); ghiU16(cuoi, phanTu.length);
  ghiU32(cuoi, trungArr.length);
  ghiU32(cuoi, localArr.length);
  ghiU16(cuoi, 0);

  return new Blob([localArr, trungArr, new Uint8Array(cuoi)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/** Gop danh sach Uint8Array thanh mot Uint8Array (an toan voi du lieu lon). */
function Uint8ArrayConcat(danhSach) {
  let tong = 0;
  for (const a of danhSach) tong += a.length;
  const ket = new Uint8Array(tong);
  let o = 0;
  for (const a of danhSach) {
    ket.set(a, o);
    o += a.length;
  }
  return ket;
}

// =====================================================================
// STYLE va DONG GOI
// =====================================================================

/**
 * Style xlsx. So luong style PHAI khop voi cellXfs count o duoi day:
 * them style moi la phai them ca o cellXfs lan fontId/fillId/borderId
 * lien quan, neu lech la Excel mo file bao hong.
 */
function stylesXlsx() {
  const xmlDau = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  const khung = '<border><left style="thin"><color indexed="64"/></left>' +
    '<right style="thin"><color indexed="64"/></right>' +
    '<top style="thin"><color indexed="64"/></top>' +
    '<bottom style="thin"><color indexed="64"/></bottom><diagonal/></border>';
  const khongKhung = '<border><left/><right/><top/><bottom/><diagonal/></border>';
  const chiTren = '<border><left/><right/><top style="thin"><color indexed="64"/></top><bottom/><diagonal/></border>';

  return xmlDau +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="5">' +
    '<font><sz val="11"/><name val="Calibri"/></font>' +                          // 0 thuong
    '<font><b/><sz val="11"/><name val="Calibri"/></font>' +                      // 1 dam
    '<font><b/><sz val="14"/><name val="Calibri"/></font>' +                      // 2 tieu de
    '<font><i/><sz val="10"/><name val="Calibri"/></font>' +                      // 3 nghieng
    '<font><sz val="9"/><name val="Calibri"/></font>' +                           // 4 chu nho (o ngay)
    '</fonts>' +
    '<fills count="4">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFEEEEEE"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFBDD7EE"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="3">' + khongKhung + khung + chiTren + '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="16">' +
    // 0 thuong
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    // 1 dam
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    // 2 dam + khung (tieu de cot)
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    // 3 dam + duong ke tren (dong tong)
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1"/>' +
    // 4 dam + nen xam
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    // 5 tieu de
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    // 6 co khung + canh giua
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    // 7 co khung + canh phai
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">' +
    '<alignment horizontal="right" vertical="center" wrapText="1"/></xf>' +
    // 8 in nghieng
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center"/></xf>' +
    // 9 chu 9, co khung, canh giua (o ngay trong bang cham cong)
    '<xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center"/></xf>' +
    // 10 chu 9 dam, co khung, canh giua (tieu de cot ngay: "01" / "T3")
    '<xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center"/></xf>' +
    // 11 co khung, rong (o chua du lieu de van ke vo bang)
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>' +
    // 12 dam, co khung, nen xanh nhat, canh giua (dong Tong cong)
    // (o kieu 13 trong STYLE_ID tro vao day)
    '<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center"/></xf>' +
    // 13 dam + canh giua (o kieu 14: chu ky, ten nguoi lap)
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center"/></xf>' +
    // 14 dam + duong ke tren + canh giua (o kieu 15: nhan dong tong)
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">' +
    '<alignment horizontal="center" vertical="center"/></xf>' +
    // 15 dam + duong ke tren + canh phai (o kieu 16: so dong tong)
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">' +
    '<alignment horizontal="right" vertical="center"/></xf>' +
    '</cellXfs>' +
    '</styleSheet>';
}

/**
 * Dong goi toan bo file xlsx.
 *   xlsx({ rows, cotRong, tenSheet }) -> Blob
 *
 * cotRong: chieu rong tung cot theo do rong ky tu cua Excel.
 * tenSheet: ten tab (ngan, Excel khong nhan ky tu : \ / ? * [ ]).
 */
export async function xlsx({ rows, cotRong, tenSheet = 'Sheet1', inAp = null }) {
  const xmlDau = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

  const cotXml = (cotRong || []).map((w, i) =>
    `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');

  const { sheetData: thanBai, gop } = sheetXml(rows);
  const ia = inAp || {};

  // ---- SheetView: ghim cot va dong dau ----
  // Khong ghim thi keu ngang mat het cot Stt + HO TEN, khong biet ong
  // do la ai. day la ly do bang 35 cot rat kho doc.
  const freezeCot = Number(ia.freezeCot || 0);
  const freezeDong = Number(ia.freezeDong || 0);
  const oDau = oA1(freezeDong + 1, freezeCot + 1);
  const pane = freezeCot > 0 || freezeDong > 0
    ? '<pane xSplit="' + freezeCot + '" ySplit="' + freezeDong + '"' +
      ' topLeftCell="' + oDau + '" activePane="bottomRight" state="frozen"/>' +
      '<selection pane="bottomRight" activeCell="' + oDau + '" sqref="' + oDau + '"/>'
    : '<selection activeCell="A1" sqref="A1"/>';

  // Thu tu OOXML: sheetViews -> sheetFormatPr -> cols -> sheetData
  //            -> mergeCells -> pageMargins -> pageSetup
  const sheet = xmlDau +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0" tabSelected="1">' + pane + '</sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    (cotXml ? '<cols>' + cotXml + '</cols>' : '') +
    '<sheetData>' + thanBai + '</sheetData>' +
    (gop.length
      ? '<mergeCells count="' + gop.length + '">' +
        gop.map((v) => '<mergeCell ref="' + v + '"/>').join('') + '</mergeCells>'
      : '') +
    (ia.khongIn
      ? ''
      : // printOptions: in giua trang. Day la MOT phan tu rieng cua
        // OOXML, KHONG phai thuoc tinh cua <pageSetup>. Dat vao pageSetup
        // thi bo doc chuan (openpyxl) bao loi va Excel lech file.
        '<printOptions horizontalCentered="1"/>' +
        '<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>' +
        // paperSize 9 = A4. huong ngang: bang 35 cot chi vo khi in ngang.
        // fitToWidth=1, fitToHeight=0: thu nho vo chieu ngang, chieu doc
        // tu tra theo so dong. Khong co dong nay Excel in kho doc A4.
        '<pageSetup paperSize="9" orientation="' + (ia.huong || 'landscape') + '"' +
        ' fitToWidth="' + (ia.vuaNgang || 1) + '" fitToHeight="' + (ia.vuaDoc || 0) + '"/>' +
        '</worksheet>');

  const tenSach = String(tenSheet).replace(/[:\\/?*[\]]/g, ' ').slice(0, 31);

  // Print_Titles: bang in qua nhieu trang thi trang sau con tieu de,
  // khong bi tro thanh day so khong biet cot nao la gi.
  //
  // CHU Y: OOXML yeu cau <definedNames> dat SAU <sheets> trong
  // workbook.xml (thu tu: fileVersion, fileSharing, workbookPr,
  // sheets, functionGroups, externalReferences, definedNames, calcPr).
  // Dat truoc <sheets> thi Excel bao "file bi hong" khi mo — openpyxl
  // van doc du nhung Excel thi khong.
  const definedNames = (inAp && inAp.tieuDeDen)
    ? '<definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">' +
      "'" + xmlS(tenSach) + "'!$1:$" + Number(inAp.tieuDeDen) +
      '</definedName></definedNames>'
    : '';

  const encoder = new TextEncoder();
  const phanTu = [
    ['[Content_Types].xml', encoder.encode(xmlDau +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '</Types>')],
    ['_rels/.rels', encoder.encode(xmlDau +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>')],
    ['xl/workbook.xml', encoder.encode(xmlDau +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="' + xmlS(tenSach) + '" sheetId="1" r:id="rId1"/></sheets>' +
      definedNames +
      '</workbook>')],
    ['xl/_rels/workbook.xml.rels', encoder.encode(xmlDau +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>')],
    ['xl/styles.xml', encoder.encode(stylesXlsx())],
    ['xl/worksheets/sheet1.xml', encoder.encode(sheet)],
  ];

  return zipXlsx(phanTu);
}

/**
 * Tải file blob xuống máy (xem js/nen-tang.js).
 * Web: thẻ <a download> như trước. Trong app: bảng chia sẻ của hệ điều hành
 * — người dùng chọn Zalo, Lưu vào Tệp, OneDrive... (nếu vỏ app hỗ trợ).
 */
export function taiXuong(blob, tenFile) {
  void nenTang.taiFile(blob, tenFile);
}

// =====================================================================
// TỰ KIỂM TRA — gọi khi phát triển, không gọi trong lúc chạy thường
// =====================================================================

/**
 * Kiểm tra styles.xml tự sinh có nhất quán không. Trả về mảng lỗi,
 * rỗng nghĩa là ổn. Excel im lặng bỏ qua style sai nên tự kiểm tra ở đây
 * rẻ hơn nhiều so với đi tìm lý do "sao ô này mất khung".
 */
export function kiemTraStyleXlsx() {
  const xml = stylesXlsx();
  const loi = [];

  const dem = (ten, noiDung) => {
    const m = noiDung.match(new RegExp('<' + ten + ' count="(\\d+)"'));
    return m ? Number(m[1]) : -1;
  };

  // so khai bao vs so that
  const cap = [
    ["fonts", dem("fonts", xml), (xml.match(/<font>/g) || []).length],
    ["fills", dem("fills", xml), (xml.match(/<fill>/g) || []).length],
    ["borders", dem("borders", xml), (xml.match(/<border>/g) || []).length],
    ["cellXfs", dem("cellXfs", xml), (xml.match(/<xf /g) || []).length - 1],
  ];
  for (const [ten, khaiBao, that] of cap) {
    if (khaiBao !== that) loi.push(ten + ": count=\"khaiBao\" nhưng có " + that + " phần tử thật");
  }

  // moi cellXfs co style id nao duoc STYLE_ID tro toi khong
  const soStyle = dem("cellXfs", xml);
  const daKhai = [...new Set(Object.values(STYLE_ID))];
  for (const id of daKhai) {
    if (id < 0 || id >= soStyle) loi.push("STYLE_ID có id " + id + " nhưng cellXfs chỉ có " + soStyle + " style");
  }

  // fontId/fillId/borderId trong moi <xf> phai nam trong giới hạn
  const cacXf = [...xml.matchAll(/<xf ([^>]*)>/g)].map((m) => m[1]);
  const gioiHan = { font: dem("fonts", xml), fill: dem("fills", xml), border: dem("borders", xml) };
  cacXf.forEach((thuocTinh, i) => {
    const m = thuocTinh.match(/fontId="(\d+)"/);
    if (m && Number(m[1]) >= gioiHan.font) loi.push("xf thứ " + (i + 1) + ": fontId=" + m[1] + " vượt fonts count");
    const mf = thuocTinh.match(/fillId="(\d+)"/);
    if (mf && Number(mf[1]) >= gioiHan.fill) loi.push("xf thứ " + (i + 1) + ": fillId=" + mf[1] + " vượt fills count");
    const mb = thuocTinh.match(/borderId="(\d+)"/);
    if (mb && Number(mb[1]) >= gioiHan.border) loi.push("xf thứ " + (i + 1) + ": borderId=" + mb[1] + " vượt borders count");
  });

  return loi;
}
