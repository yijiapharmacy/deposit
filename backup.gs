/**
 * 押金系統 雲端備份接收程式（Google Apps Script）
 * 1. 執行 setup()，在執行紀錄看到「備份密碼」
 * 2. 部署成「網頁應用程式」：執行身分＝我，存取權＝所有人
 * 備份檔會放在你的雲端硬碟「押金系統備份」資料夾，只有你自己看得到。
 */
var FOLDER_NAME = '押金系統備份';

function setup() {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty('FOLDER'), folder = null;
  if (id) { try { folder = DriveApp.getFolderById(id); if (folder.isTrashed()) folder = null; } catch (e) { folder = null; } }
  if (!folder) { folder = DriveApp.createFolder(FOLDER_NAME); p.setProperty('FOLDER', folder.getId()); }
  if (!p.getProperty('KEY')) p.setProperty('KEY', newKey_());
  Logger.log('備份密碼：' + p.getProperty('KEY'));
  Logger.log('備份資料夾：' + folder.getUrl());
}

/** 密碼外流時執行這個，舊密碼會立刻失效，iPad 要重新設定 */
function resetPassword() {
  PropertiesService.getScriptProperties().setProperty('KEY', newKey_());
  setup();
}

function newKey_() { return Utilities.getUuid().replace(/-/g, '').substr(0, 20); }

function doGet() { return ContentService.createTextOutput('押金備份接收程式運作中'); }

/** 請求內容：第一行是 JSON 指令，第二行起是備份資料 */
function doPost(e) {
  var out;
  try { out = handle_(e.postData.contents); }
  catch (err) { out = { ok: false, error: '雲端處理失敗：' + err.message }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(body) {
  var cut = body.indexOf('\n'), q = JSON.parse(cut < 0 ? body : body.substr(0, cut)), data = cut < 0 ? '' : body.substr(cut + 1);
  var p = PropertiesService.getScriptProperties(), key = p.getProperty('KEY');
  if (!key) return { ok: false, error: '雲端程式還沒執行 setup' };
  if (q.k !== key) return { ok: false, error: '備份密碼不正確，請重新掃描設定 QR 碼' };
  var folder = DriveApp.getFolderById(p.getProperty('FOLDER'));
  if (folder.isTrashed()) return { ok: false, error: '備份資料夾在垃圾桶裡，請重新執行 setup' };
  if (q.a === 'ping') return { ok: true };
  if (q.a === 'save') {
    if (!data || data.length !== q.len || sum_(data) !== q.sum) return { ok: false, error: '資料傳送不完整，請再試一次' };
    var name = '押金備份_' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd_HHmmss') + '_押金' + Number(q.items) + '筆_簽收' + Number(q.rx) + '筆.json';
    var f = folder.createFile(name, data, 'application/json');
    var back = f.getBlob().getDataAsString('UTF-8'); // 存完再讀一次，確認檔案完整
    if (back !== data) { f.setTrashed(true); return { ok: false, error: '雲端存檔不完整，請再試一次' }; }
    return { ok: true, name: name, len: back.length, sum: sum_(back) };
  }
  var it = folder.getFiles(), list = [], x;
  while (it.hasNext()) {
    x = it.next();
    if (x.getName().indexOf('押金備份_') !== 0) continue;
    if (q.a === 'get' && x.getId() === q.id) {
      var s = x.getBlob().getDataAsString('UTF-8');
      return { ok: true, data: s, len: s.length, sum: sum_(s) };
    }
    list.push({ id: x.getId(), name: x.getName() });
  }
  if (q.a === 'list') {
    list.sort(function (a, b) { return a.name < b.name ? 1 : -1; });
    return { ok: true, files: list.slice(0, 20) };
  }
  return { ok: false, error: '找不到這份備份' };
}

/** 檢查碼，要跟 index.html 的 ckSum 相同 */
function sum_(s) {
  var a = 1, b = 0, i;
  for (i = 0; i < s.length; i++) { a = (a + s.charCodeAt(i)) % 65521; b = (b + a) % 65521; }
  return b * 65536 + a;
}
