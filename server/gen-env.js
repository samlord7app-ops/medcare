// 產生要貼到 Render「Environment」的值（只要做一次）
// 用法：在 server 資料夾執行  node gen-env.js
const crypto = require('crypto');
let vapid = null;
try { vapid = require('web-push').generateVAPIDKeys(); } catch (e) {
  console.error('請先在 server 資料夾執行 npm install'); process.exit(1);
}
console.log('\n把下面三行分別貼到 Render → Environment（Key 在等號左邊、Value 在右邊）：\n');
console.log(`MEDCARE_ACCESS_KEY=${crypto.randomBytes(9).toString('base64url')}`);
console.log(`VAPID_PUBLIC_KEY=${vapid.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${vapid.privateKey}`);
console.log('\n這三個值不要放到 GitHub 或傳到群組。\n');
