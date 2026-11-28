/* Square のマイページから出した CSV（取引履歴）を読み、日ごとのカード売上と手数料にまとめる。
   画面を持たない部品なので、Node でも読み込んで試験できる。 */
(function (root) {
  'use strict';

  var HEADERS = {
    date: ['日付', 'Date'],
    card: ['カード', 'Card'],
    total: ['合計売上額', '合計売上', 'Total Collected'],
    cash: ['現金', 'Cash'],
    fee: ['手数料', '決済手数料', 'Fees']
  };

  /* 文字コードを見分けて文字にする（UTF-8 を先に試し、だめなら Shift-JIS） */
  function decode(bytes) {
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) bytes = bytes.subarray(3);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (e) { return new TextDecoder('shift_jis').decode(bytes); }
  }

  function parseCsv(text) {
    var rows = [], row = [], field = '', quoted = false, i = 0, c;
    while (i < text.length) {
      c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          quoted = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"') { quoted = true; i++; continue; }
      if (c === ',') { row.push(field); field = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += c; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  /* 「¥1,234」「-￥33」「(33)」「1234.00」→ 整数。読めないときは null */
  function amount(v) {
    var s = String(v == null ? '' : v).trim();
    if (s === '') return 0;
    var negative = /^\(.*\)$/.test(s) || /[-−－]/.test(s);
    s = s.replace(/[¥￥$,，\s()\-−－+]/g, '');
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    var n = Math.round(Number(s));
    return negative ? -n : n;
  }

  function normDate(v) {
    var s = String(v == null ? '' : v).trim();
    var m = /^(\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})/.exec(s);
    if (!m) return null;
    return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  }

  function findCol(header, names) {
    for (var n = 0; n < names.length; n++) {
      for (var i = 0; i < header.length; i++) {
        if (String(header[i]).trim() === names[n]) return i;
      }
    }
    return -1;
  }

  /* 戻り値: { days:{'YYYY-MM-DD':{card,fee,count}}, used:{列の役割:見出し名}, mode, warnings:[], rowCount } */
  function summarize(text) {
    var rows = parseCsv(text);
    var headIndex = -1, col = {};
    for (var r = 0; r < Math.min(rows.length, 10); r++) {
      if (findCol(rows[r], HEADERS.date) >= 0) { headIndex = r; break; }
    }
    if (headIndex < 0) {
      throw new Error('「日付」の列が見つかりません。Square の「取引履歴」の CSV か確かめてください。1行目: ' +
        (rows[0] || []).slice(0, 8).join(' / '));
    }
    var header = rows[headIndex];
    Object.keys(HEADERS).forEach(function (k) { col[k] = findCol(header, HEADERS[k]); });
    var mode;
    if (col.card >= 0) mode = 'card';
    else if (col.total >= 0) mode = 'total-cash';
    else throw new Error('カード売上の列（「カード」または「合計売上額」）が見つかりません。見出し: ' + header.join(' / '));

    var days = {}, warnings = [], rowCount = 0;
    for (var i = headIndex + 1; i < rows.length; i++) {
      var row = rows[i];
      if (row.length === 1 && row[0].trim() === '') continue;
      var date = normDate(row[col.date]);
      if (!date) { warnings.push((i + 1) + '行目: 日付が読めないので飛ばしました（' + row[col.date] + '）'); continue; }
      var card;
      if (mode === 'card') card = amount(row[col.card]);
      else {
        var total = amount(row[col.total]);
        var cash = col.cash >= 0 ? amount(row[col.cash]) : 0;
        card = (total === null || cash === null) ? null : total - cash;
      }
      var fee = col.fee >= 0 ? amount(row[col.fee]) : 0;
      if (card === null || fee === null) { warnings.push((i + 1) + '行目: 金額が読めないので飛ばしました'); continue; }
      var d = days[date] || (days[date] = { card: 0, fee: 0, count: 0 });
      d.card += card;
      d.fee += -fee; // CSV の手数料はマイナスで入っている。返金で戻る分はプラスなので、そのまま相殺される
      if (card !== 0) d.count += 1;
      rowCount += 1;
    }
    var used = {};
    Object.keys(col).forEach(function (k) { if (col[k] >= 0) used[k] = String(header[col[k]]).trim(); });
    return { days: days, used: used, mode: mode, warnings: warnings, rowCount: rowCount };
  }

  var api = { decode: decode, parseCsv: parseCsv, amount: amount, normDate: normDate, summarize: summarize };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SquareCsv = api;
})(typeof self !== 'undefined' ? self : globalThis);
