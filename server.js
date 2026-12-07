'use strict';

const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');
const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');

const PORT = Number(process.env.PORT) || 3000;
const STORE_ROOT = path.join(os.tmpdir(), 'doc-trans-rooms');
const ROOM_TTL_MS = 90_000;          // 心跳停止 90 秒后销毁房间
const MAX_FILE_BYTES = 1024 * 1024 * 1024; // 单文件 1 GB
const MAX_FILES = 200;
const ID_RE = /^[A-Za-z0-9_-]{8,24}$/;
const FILE_RE = /^[a-f0-9]{24}(\.[A-Za-z0-9]{1,12})?$/;

fs.mkdirSync(STORE_ROOT, { recursive: true });

/** @type {Map<string, {id:string, files:Array, createdAt:number, lastSeen:number}>} */
const rooms = new Map();

const roomDir = (id) => path.join(STORE_ROOT, id);

// multipart 的文件名字段常被按 latin1 解码，中文会变成 ã... 这类乱码；尽量还原
function decodeName(value) {
  let text = String(value || '');
  if (/[\u00c0-\u00ff]/.test(text)) {
    try {
      const fixed = Buffer.from(text, 'latin1').toString('utf8');
      if (!fixed.includes('\uFFFD') && /[^\x00-\x7F]/.test(fixed)) text = fixed;
    } catch (_) {
      // 转换失败时保留原字符串
    }
  }
  return text;
}

function safeName(original) {
  const base = decodeName(original).split(/[\\/]/).pop();
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return cleaned.slice(0, 180) || 'file';
}

function cleanMessage(value) {
  const raw = typeof value === 'string' ? value : '';
  return raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, 200);
}

const PUBLIC_ORIGIN = (process.env.PUBLIC_ORIGIN || 'https://scan-drop-gone.app.workbuddy.host').replace(/\/+$/, '');

function baseUrl(req) {
  // 网关转发后 req.get('host') 可能是 127.0.0.1，二维码必须指向公网域名，手机才能打开
  const forwarded = String(req.get('x-forwarded-host') || '').split(',')[0].trim();
  if (forwarded && !/^127\.0\.0\.1(:\d+)?$/.test(forwarded) && !/^localhost(:\d+)?$/i.test(forwarded)) {
    return `${(req.get('x-forwarded-proto') || 'https').split(',')[0].trim()}://${forwarded}`;
  }
  const host = req.get('host') || '';
  if (/^127\.0\.0\.1(:\d+)?$/.test(host) || /^localhost(:\d+)?$/i.test(host) || /^\[?::1\]?(:\d+)?$/.test(host)) {
    return PUBLIC_ORIGIN;
  }
  return `${req.protocol}://${host}`;
}

async function destroyRoom(id) {
  const room = rooms.get(id);
  if (!room) return false;
  rooms.delete(id);
  try {
    await fsp.rm(roomDir(id), { recursive: true, force: true });
  } catch (_) {
    // 临时目录可能已经被系统清理，忽略即可
  }
  return true;
}

async function sweep() {
  const now = Date.now();
  for (const [id, room] of rooms) {
    if (now - room.lastSeen > ROOM_TTL_MS) await destroyRoom(id);
  }
}
const sweepTimer = setInterval(sweep, 20_000);
sweepTimer.unref();

// 进程重启后清掉上次遗留的房间目录
(async () => {
  try {
    const entries = await fsp.readdir(STORE_ROOT, { withFileTypes: true });
    await Promise.all(entries.filter(e => e.isDirectory()).map(e => fsp.rm(path.join(STORE_ROOT, e.name), { recursive: true, force: true })));
  } catch (_) {}
})();

function requireRoom(req, res, next) {
  const id = req.params.id;
  if (!ID_RE.test(id)) return res.status(400).json({ error: 'bad_room' });
  const room = rooms.get(id);
  if (!room) return res.status(410).json({ error: 'room_gone' });
  room.lastSeen = Date.now();
  req.room = room;
  next();
}

/* ---------- API ---------- */

app.post('/api/rooms', async (req, res) => {
  let id;
  do {
    id = crypto.randomBytes(9).toString('base64url');
  } while (rooms.has(id));
  const rawCode = typeof req.query.sharecode === 'string' ? req.query.sharecode : '';
  const sharecode = /^[A-Za-z0-9_-]{1,64}$/.test(rawCode) ? rawCode : 'B62JPKXKBW';
  try {
    await fsp.mkdir(roomDir(id), { recursive: true });
  } catch (err) {
    console.error('create room failed', err);
    return res.status(500).json({ error: 'create_failed' });
  }
  rooms.set(id, { id, sharecode, files: [], createdAt: Date.now(), lastSeen: Date.now() });
  res.json({ id, ttl: ROOM_TTL_MS });
});

app.get('/api/rooms/:id', requireRoom, (req, res) => {
  res.json({ ok: true, count: req.room.files.length });
});

app.post('/api/rooms/:id/ping', requireRoom, (_req, res) => res.json({ ok: true }));

app.post('/api/rooms/:id/close', requireRoom, async (req, res) => {
  await destroyRoom(req.room.id);
  res.json({ ok: true });
});

app.get('/api/rooms/:id/qr.svg', requireRoom, async (req, res) => {
  try {
    const reqCode = typeof req.query.sharecode === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(req.query.sharecode) ? req.query.sharecode : '';
    const code = req.room.sharecode || reqCode || 'B62JPKXKBW';
    const suffix = '?sharecode=' + encodeURIComponent(code);
    const origin = baseUrl(req);
    const target = `${origin}/u/${req.room.id}${suffix}`;
    const svg = await QRCode.toString(target, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 320,
      color: { dark: '#000000', light: '#ffffff' },
    });
    res.type('image/svg+xml').set('Cache-Control', 'no-store').send(svg);
  } catch (err) {
    console.error('qr failed', err);
    res.status(500).send('');
  }
});

const storage = multer.diskStorage({
  destination(req, _file, cb) {
    cb(null, roomDir(req.room.id));
  },
  filename(_req, file, cb) {
    let ext = path.extname(file.originalname || '').toLowerCase();
    ext = /^\.[a-z0-9]{1,12}$/.test(ext) ? ext : '';
    cb(null, crypto.randomBytes(12).toString('hex') + ext);
  },
});

const upload = multer({
  storage,
  defParamCharset: 'utf8', // 让 busboy 直接按 UTF-8 解析文件名字段，避免 Ã... 乱码
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES, fieldSize: 64 * 1024 },
});

app.post('/api/rooms/:id/upload', requireRoom, (req, res) => {
  upload.array('files', MAX_FILES)(req, res, async (err) => {
    if (err) {
      const code = err.code === 'LIMIT_FILE_SIZE' ? 'file_too_large' : 'upload_failed';
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(status).json({ error: code, message: err.message });
    }
    const message = cleanMessage(req.body && req.body.message);
    const items = (req.files || []).map(file => ({
      id: path.basename(file.filename),
      name: safeName(file.originalname),
      size: file.size,
      mime: file.mimetype || 'application/octet-stream',
      uploadedAt: Date.now(),
      message,
    }));
    req.room.files.push(...items);
    res.json({ files: items });
  });
});

app.get('/api/rooms/:id/files', requireRoom, (req, res) => {
  res.json({ files: req.room.files });
});

app.delete('/api/rooms/:id/files/:fileId', requireRoom, async (req, res) => {
  const fileId = req.params.fileId;
  if (!FILE_RE.test(fileId)) return res.status(400).json({ error: 'bad_file' });
  const index = req.room.files.findIndex(f => f.id === fileId);
  if (index < 0) return res.status(404).json({ error: 'not_found' });
  const [item] = req.room.files.splice(index, 1);
  try {
    await fsp.unlink(path.join(roomDir(req.room.id), item.id));
  } catch (_) {}
  res.json({ ok: true });
});

app.get('/api/rooms/:id/files/:fileId/download', requireRoom, (req, res) => {
  const fileId = req.params.fileId;
  if (!FILE_RE.test(fileId)) return res.status(400).json({ error: 'bad_file' });
  const item = req.room.files.find(f => f.id === fileId);
  if (!item) return res.status(404).json({ error: 'not_found' });
  const filePath = path.join(roomDir(req.room.id), item.id);
  res.download(filePath, item.name, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'file_missing' });
  });
});

app.get('/healthz', (_req, res) => res.json({ ok: true }));

/* ---------- 页面 ---------- */

app.get('/u/:id', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'upload.html')));
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html' }));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'server_error' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`doc-trans listening on 0.0.0.0:${PORT}`);
});
