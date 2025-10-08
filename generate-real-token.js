// generate-real-token.js
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

// ---------- field asli dari APK ----------
const CID = 'DRA1000042';
const PACKAGE_NAME = 'com.storymatrix.drama';
const VERSION_CODE = 430;
const PRIVATE_KEY = '66D59334171EC3D8AFECD4E36CC4656F'; // 32 byte hex

// ---------- fungsi signature ----------
function sign(cid, ts, nonce) {
  // APK: MD5( cid + ts + nonce + privateKey )
  const raw = cid + ts + nonce + PRIVATE_KEY;
  return crypto.createHash('md5').update(raw).digest('hex');
}

// ---------- fungsi utama ----------
function generateRealToken() {
  const deviceId = uuidv4();                       // APK juga pakai UUID
  const ts = Date.now().toString();                // epoch ms string
  const nonce = crypto.randomBytes(8).toString('hex'); // 16 char hex

  // buat signature
  const signature = sign(CID, ts, nonce);

  // buat token panjang (base64 dari gabungan)
  const payload = `${deviceId}:${ts}:${nonce}:${signature}:${VERSION_CODE}`;
  const token = crypto.createHash('sha256').update(payload).digest('base64');

  return { token, deviceId, ts };
}

// ---------- contoh pakai ----------
if (require.main === module) {
  const { token, deviceId, ts } = generateRealToken();
  console.log(JSON.stringify({ token, deviceId, timestamp: ts }, null, 2));
}

module.exports = { generateRealToken };