const http = require('http');
const fs = require('fs');
try {
  const html = fs.readFileSync('../tmp/hr-payroll-staff.html', 'utf8');
  const s = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  s.listen(5180, '127.0.0.1', () => process.stdout.write('ok :5180\n'));
} catch (e) {
  process.stderr.write('serve-html error: ' + e.message + '\n');
  process.exit(1);
}
