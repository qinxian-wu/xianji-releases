// Optional local test helper. First stdin line is a key; all later lines are commands.
// The key is held in RAM, never in command arguments or local files.
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
if (process.stdin.isTTY) process.stdin.setRawMode(true);
const input = readline.createInterface({ input: process.stdin, terminal: false });
let key = '';
const provider = process.argv[2] === 'deepseek' ? 'deepseek' : 'zhipu';
const endpoint = provider === 'deepseek' ? 'https://api.deepseek.com/chat/completions' : 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
const model = provider === 'deepseek' ? 'deepseek-flash' : 'glm-4.7-flash';
function report(value) { process.stdout.write(JSON.stringify(value).replaceAll(key || '\0', '[redacted]') + '\n'); }
async function check() {
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: '这是连接测试，请只回复：连接成功。' }], thinking: { type: 'disabled' }, max_tokens: 60 }),
    signal: AbortSignal.timeout(60000),
  });
  const data = await response.json();
  report({ event: 'connectivity', provider, status: response.status, model: data.model, reply: data.choices?.[0]?.message?.content, errorCode: data.error?.code, errorMessage: data.error?.message });
}
async function provision(serial) {
  if (!/^[\w.:-]+$/.test(serial)) throw Error('Invalid device serial');
  const adb = resolve('.tools/android-sdk/platform-tools/adb.exe');
  const process = spawn(adb, ['-s', serial, 'shell', "run-as app.daylist.personal.uitest sh -c 'mkdir -p files && chmod 700 files && umask 077 && cat > files/live-api-key'"], { windowsHide: true, stdio: ['pipe','ignore','ignore'] });
  process.stdin.end(key);
  await new Promise((done, reject) => { process.on('error', reject); process.on('exit', code => code === 0 ? done() : reject(Error('Provision failed'))); });
  report({ event: 'test-key-provisioned', destination: 'isolated Android test sandbox; test consumes and deletes file' });
}
report({ event: 'waiting-for-key-on-stdin' });
for await (const line of input) {
  try {
    if (!key) { key = line.trim(); await check(); continue; }
    const command = JSON.parse(line);
    if (command.action === 'check') await check();
    else if (command.action === 'provision') await provision(command.serial);
    else if (command.action === 'close') { key = ''; input.close(); break; }
  } catch (error) { report({ event: 'error', message: error.message }); }
}
