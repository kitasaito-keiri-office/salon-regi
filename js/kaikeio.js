/* 会計王（ソリマチ）仕訳データの出力。
   形式は会計王の仕訳データ受入（SFD SIWAKE・35列）。
   画面を持たない部品なので、Node でも読み込んで試験できる。 */
(function (root) {
  'use strict';

  var COLUMNS = [
    '伝票番号', '行番号', '伝票日付',
    '借方科目コード', '借方科目名称', '借方補助コード', '借方補助科目名称', '借方部門コード', '借方部門名称',
    '借方課税区分コード', '借方事業分類コード', '借方税処理コード', '借方経過措置コード', '借方税率', '借方金額', '借方消費税',
    '貸方科目コード', '貸方科目名称', '貸方補助コード', '貸方補助科目名称', '貸方部門コード', '貸方部門名称',
    '貸方課税区分コード', '貸方事業分類コード', '貸方税処理コード', '貸方経過措置コード', '貸方税率', '貸方金額', '貸方消費税',
    '取引摘要', '補助摘要', 'メモ', '付箋１', '付箋２', '伝票種別'
  ];

  var SUMMARY_MAX_BYTES = 30; // 全角15文字

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* 2026-11-29 → R.08/11/29 */
  function wareki(dateStr) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!m) throw new Error('日付の形が不正です: ' + dateStr);
    var y = Number(m[1]);
    if (dateStr < '2019-05-01') throw new Error('令和より前の日付は出力できません: ' + dateStr);
    return 'R.' + pad2(y - 2018) + '/' + m[2] + '/' + m[3];
  }

  /* 先頭行。会計王26の［仕訳データ出力］（データ形式「会計王２６」）の実物の1行目と同じ値。
     会計王25のときは APPNAME="会計王２５" APPVER="25.02.00"。FMTVER と35列の見出しは25と同じ。 */
  function sfdHeader(now) {
    var d = now || new Date();
    var date = '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
    var time = pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
    return '//SFD FMTNAME="SIWAKE" FMTVER="3.04.00" APPNAME="会計王２６" APPVER="26.00.00" RTNDATE="' +
      date + '" RTNTIME="' + time + '"';
  }

  /* ---- Shift-JIS（Windows-31J）への変換。表は TextDecoder から逆引きで作る ---- */
  var sjisMap = null;
  function buildSjisMap() {
    if (sjisMap) return sjisMap;
    var map = new Map();
    var dec = new TextDecoder('shift_jis', { fatal: true });
    var i, lead, trail, s;
    for (i = 0xA1; i <= 0xDF; i++) { // 半角カナ
      map.set(dec.decode(new Uint8Array([i])), [i]);
    }
    for (lead = 0x81; lead <= 0xFC; lead++) {
      if (lead >= 0xA0 && lead <= 0xDF) continue;
      for (trail = 0x40; trail <= 0xFC; trail++) {
        if (trail === 0x7F) continue;
        try { s = dec.decode(new Uint8Array([lead, trail])); } catch (e) { continue; }
        if (s.length === 1 && !map.has(s)) map.set(s, [lead, trail]);
      }
    }
    sjisMap = map;
    return map;
  }

  /* 1文字を Shift-JIS のバイト列に。変換できない字は null */
  function sjisChar(ch) {
    var code = ch.codePointAt(0);
    if (code < 0x80) return [code];
    return buildSjisMap().get(ch) || null;
  }

  var SAME_MEANING = { '¥': '￥', '〜': '～', '−': '－', '–': '－', '—': '―', '\u00A0': ' ' };

  /* 摘要を会計王の上限（全角15文字＝30バイト）に切る。入らない字は同じ意味の字に直し、無ければ落とす */
  function fitSummary(text) {
    var out = '', size = 0;
    var chars = Array.from(String(text == null ? '' : text));
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      if (ch === '\r' || ch === '\n' || ch === '\t') continue;
      if (SAME_MEANING[ch]) ch = SAME_MEANING[ch];
      var bytes = sjisChar(ch);
      if (!bytes) {
        var n = ch.normalize('NFKC');
        if (n.length === 1 && sjisChar(n)) { ch = n; bytes = sjisChar(n); } else continue;
      }
      if (size + bytes.length > SUMMARY_MAX_BYTES) break;
      out += ch; size += bytes.length;
    }
    return out.trim();
  }

  function encodeSjis(text) {
    var bytes = [];
    var chars = Array.from(text);
    for (var i = 0; i < chars.length; i++) {
      var b = sjisChar(chars[i]);
      if (!b) throw new Error('会計王で使えない文字があります: ' + chars[i]);
      for (var j = 0; j < b.length; j++) bytes.push(b[j]);
    }
    return new Uint8Array(bytes);
  }

  /* ---- 仕訳の行を作る ----
     entries: [{date:'YYYY-MM-DD', kind:'cash'|'card'|'fee', amount:整数（税込）}]
       cash = 現金 ／ 売上高　　card = 売掛金(Square) ／ 売上高　　fee = 支払手数料 ／ 売掛金(Square)
     acct: 設定の会計王の科目 */
  var KIND_ORDER = { cash: 0, card: 1, fee: 2 };

  function buildRows(entries, acct, storeName) {
    function int(v) { return parseInt(v, 10) || 0; }
    function side(code, name, subCode, subName, taxCode, taxRate) {
      code = int(code); subCode = int(subCode);
      if (!code) throw new Error('会計王の科目コードが未設定です（' + (name || '科目名なし') + '）');
      return [code, String(name || ''), subCode, subCode ? String(subName || '') : '', dept, deptName,
        int(taxCode), 0, 3, '', String(taxRate || '0%')];
    }
    var dept = int(acct.deptCode);
    var deptName = dept ? String(acct.deptName || '') : '';
    var rows = [];
    var slip = Math.max(1, int(acct.startSlipNo) || 1);
    var sorted = entries.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
    });
    sorted.forEach(function (e) {
      if (!(e.kind in KIND_ORDER)) throw new Error('仕訳の種類が不正です: ' + e.kind);
      if (!Number.isInteger(e.amount)) throw new Error(e.date + ': 金額が整数ではありません');
      if (e.amount < 0) throw new Error(e.date + ': 金額がマイナスです（返金が売上より多い日）。会計王で手入力してください');
      if (e.amount === 0) return;
      var cash = function () { return side(acct.cashCode, acct.cashName, acct.cashSubCode, acct.cashSubName, 0, '0%'); };
      var ar = function () { return side(acct.arCode, acct.arName, acct.arSubCode, acct.arSubName, 0, '0%'); };
      var sales = function () { return side(acct.salesCode, acct.salesName, acct.salesSubCode, acct.salesSubName, acct.taxCode, acct.taxRate || '10%'); };
      var fee = function () { return side(acct.feeCode, acct.feeName, 0, '', acct.feeTaxCode, acct.feeTaxRate || '0%'); };
      var debit, credit, summary;
      if (e.kind === 'cash') { debit = cash(); credit = sales(); summary = acct.summary || '現金売上'; }
      else if (e.kind === 'card') { debit = ar(); credit = sales(); summary = acct.cardSummary || 'カード売上'; }
      else { debit = fee(); credit = ar(); summary = acct.feeSummary || 'Square決済手数料'; }
      rows.push([slip, 1, wareki(e.date)]
        .concat(debit, [e.amount, 0], credit, [e.amount, 0],
          [fitSummary(summary), fitSummary(e.kind === 'cash' ? (storeName || '') : 'Square'), '', 0, 0, 0]));
      slip += 1;
    });
    return rows;
  }

  /* ---- CSV（Shift-JIS・CRLF・全項目をダブルクォーテーションで囲む） ---- */
  function csvBytes(rows, now) {
    function q(v) { return '"' + String(v).replace(/"/g, '""') + '"'; }
    var lines = [sfdHeader(now), COLUMNS.map(q).join(',')];
    rows.forEach(function (r) { lines.push(r.map(q).join(',')); });
    return encodeSjis(lines.join('\r\n') + '\r\n');
  }

  /* ---- Excel（.xlsx）。既存の取込ファイルと同じく、文字は inlineStr で書く ---- */
  function colName(i) {
    var s = '';
    i += 1;
    while (i > 0) { var r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }
  function xmlEsc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function cellXml(ref, v) {
    if (typeof v === 'number') return '<c r="' + ref + '"><v>' + v + '</v></c>';
    if (v === '' || v == null) return '<c r="' + ref + '" t="inlineStr" />';
    return '<c r="' + ref + '" t="inlineStr"><is><t>' + xmlEsc(v) + '</t></is></c>';
  }
  function sheetXml(rows, now) {
    var all = [[sfdHeader(now)].concat(new Array(COLUMNS.length - 1).fill('')), COLUMNS].concat(rows);
    var body = all.map(function (r, ri) {
      return '<row r="' + (ri + 1) + '">' + r.map(function (v, ci) { return cellXml(colName(ci) + (ri + 1), v); }).join('') + '</row>';
    }).join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<dimension ref="A1:' + colName(COLUMNS.length - 1) + all.length + '" />' +
      '<sheetData>' + body + '</sheetData></worksheet>';
  }

  var crcTable = null;
  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (var n = 0; n < 256; n++) {
        var c = n;
        for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        crcTable[n] = c >>> 0;
      }
    }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  /* 圧縮なしの ZIP を作る（xlsx の入れ物） */
  function zipStore(files, now) {
    var enc = new TextEncoder();
    var d = now || new Date();
    var dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    var dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
      var local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
      local.setUint16(8, 0, true); local.setUint16(10, dosTime, true); local.setUint16(12, dosDate, true);
      local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
      parts.push(new Uint8Array(local.buffer), name, data);
      var cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
      cen.setUint16(10, 0, true); cen.setUint16(12, dosTime, true); cen.setUint16(14, dosDate, true);
      cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
      cen.setUint16(28, name.length, true); cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), name);
      offset += 30 + name.length + data.length;
    });
    var centralSize = central.reduce(function (s, p) { return s + p.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
    var all = parts.concat(central, [new Uint8Array(end.buffer)]);
    var out = new Uint8Array(all.reduce(function (s, p) { return s + p.length; }, 0));
    var pos = 0;
    all.forEach(function (p) { out.set(p, pos); pos += p.length; });
    return out;
  }

  function xlsxBytes(rows, now) {
    var head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    return zipStore([
      { name: '[Content_Types].xml', text: head +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />' +
        '<Default Extension="xml" ContentType="application/xml" />' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml" />' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml" />' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml" />' +
        '</Types>' },
      { name: '_rels/.rels', text: head +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml" />' +
        '</Relationships>' },
      { name: 'xl/workbook.xml', text: head +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1" /></sheets></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', text: head +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml" />' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml" />' +
        '</Relationships>' },
      { name: 'xl/styles.xml', text: head +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="1"><font><sz val="11" /><name val="Calibri" /></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none" /></fill><fill><patternFill patternType="gray125" /></fill></fills>' +
        '<borders count="1"><border><left /><right /><top /><bottom /><diagonal /></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" /></cellStyleXfs>' +
        '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" /></cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0" /></cellStyles>' +
        '</styleSheet>' },
      { name: 'xl/worksheets/sheet1.xml', text: sheetXml(rows, now) }
    ], now);
  }

  var api = {
    COLUMNS: COLUMNS, wareki: wareki, sfdHeader: sfdHeader, fitSummary: fitSummary,
    buildRows: buildRows, csvBytes: csvBytes, xlsxBytes: xlsxBytes, encodeSjis: encodeSjis
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Kaikeio = api;
})(typeof self !== 'undefined' ? self : globalThis);
