// Drive link parser used by the folder resources dialog (cx/m-tests.js driveParse). Pure function, no browser: node tests/e2e/drive_links.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', '..', 'cx', 'm-tests.js'), 'utf8');
const a = src.indexOf('function driveParse('), b = src.indexOf('AX.driveParse = driveParse');
if (a < 0 || b < 0) { console.log('FAIL driveParse not found'); process.exit(1); }
const driveParse = new Function(src.slice(a, b) + '; return driveParse;')();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const ID = 'AbC123_-xyz9876', F = 'https://drive.google.com/file/d/' + ID + '/view';
const good = [['https://drive.google.com/file/d/' + ID + '/view?usp=sharing', F], ['https://drive.google.com/file/d/' + ID + '/view', F], ['https://drive.google.com/open?id=' + ID, F],
  ['https://drive.google.com/uc?export=download&id=' + ID, F], ['  drive.google.com/file/d/' + ID + '/edit  ', F], ['http://drive.google.com/file/d/' + ID + '/view', F],
  ['https://drive.google.com/file/u/1/d/' + ID + '/view', F],
  ['https://docs.google.com/document/d/' + ID + '/edit?tab=t.0', 'https://docs.google.com/document/d/' + ID + '/edit'], ['https://docs.google.com/presentation/d/' + ID + '/present', 'https://docs.google.com/presentation/d/' + ID + '/edit']];
good.forEach(([i, o]) => { const p = driveParse(i); ok(p.ok && p.url === o, 'accepts ' + i.trim() + ' -> ' + o); });
ok(driveParse('https://drive.google.com/drive/folders/' + ID).err.includes('folder'), 'folder link is refused with a folder message');
ok(driveParse('https://drive.google.com/drive/u/0/folders/' + ID + '?usp=sharing').err.includes('folder'), 'folder link with /u/0 is refused');
['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,hi', 'http://evil.example/file/d/' + ID + '/view', 'https://evil.example/drive.google.com/file/d/' + ID + '/view',
  'https://drive.google.com.evil.example/file/d/' + ID + '/view', 'https://evil.example/?u=https://drive.google.com/file/d/' + ID + '/view', 'https://user@drive.google.com/file/d/' + ID + '/view',
  'https://drive.google.com:8443/file/d/' + ID + '/view', 'ftp://drive.google.com/file/d/' + ID + '/view', 'hello', '', 'https://drive.google.com/', 'https://drive.google.com/file/d/short/view', 'https://docs.google.com/forms/d/' + ID + '/edit',
  F + ' ' + F].forEach(i => { const p = driveParse(i); ok(!p.ok && !p.url, 'rejects ' + JSON.stringify(i)); });
console.log(fails ? fails + ' FAIL' : '0 FAIL'); process.exit(fails ? 1 : 0);
