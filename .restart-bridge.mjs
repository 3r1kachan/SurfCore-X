import fs from 'node:fs';
import net from 'node:net';

const token = fs.readFileSync('E:/项目（DeepSeek Harness）/001/surfcore/state/console-token', 'utf8').trim();

const res = await fetch('http://127.0.0.1:3100/api/restart', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-console-token': token },
  body: JSON.stringify({}),
});
console.log('POST /api/restart ->', res.status, await res.text());

function portOpen(port) {
  return new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port }, () => { s.destroy(); resolve(true); });
    s.setTimeout(1000);
    s.on('error', () => resolve(false));
    s.on('timeout', () => { s.destroy(); resolve(false); });
  });
}

for (let i = 1; i <= 50; i++) {
  await new Promise((r) => setTimeout(r, 3000));
  const open = await portOpen(3100);
  if (i % 5 === 0 || open) console.log(`+${i * 3}s  3100 ${open ? 'OPEN' : 'closed'}`);
  if (open && i > 1) { console.log('桥接已回来'); break; }
}
