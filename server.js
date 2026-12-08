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
const ROOM_TTL_MS = 10 * 60 * 1000;  // 心跳停止 10 分钟后销毁房间（容忍后台标签页被浏览器冻结）
const MAX_FILE_BYTES = 1024 * 1024 * 1024; // 单文件 1 GB
const MAX_FILES = 200;
const ID_RE = /^[A-Za-z0-9]{6}$/;    // 6 位收件码：26 字母 + 10 数字
const FILE_RE = /^[a-f0-9]{24}(\.[A-Za-z0-9]{1,12})?$/;
const GATEWAY_CODE = 'B62JPKXKBW';   // 部署网关固定的 sharecode，不可更改
const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

fs.mkdirSync(STORE_ROOT, { recursive: true });

/** @type {Map<string, {id:string, files:Array, createdAt:number, lastSeen:number}>} */
const rooms = new Map();

const roomDir = (id) => path.join(STORE_ROOT, id);
const normCode = (raw) => (typeof raw === 'string' ? raw.trim().toUpperCase() : '');

// 生成唯一 6 位收件码
function genCode() {
  let code;
  do {
    let s = '';
    for (let i = 0; i < 6; i++) s += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
    code = s;
  } while (rooms.has(code));
  return code;
}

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
  const id = normCode(req.params.id);
  if (!ID_RE.test(id)) return res.status(400).json({ error: 'bad_room' });
  const room = rooms.get(id);
  if (!room) return res.status(410).json({ error: 'room_gone' });
  room.lastSeen = Date.now();
  req.room = room;
  next();
}

/* ---------- API ---------- */

// 打开页面即创建一个 6 位码房间
app.post('/api/rooms', async (_req, res) => {
  const id = genCode();
  try {
    await fsp.mkdir(roomDir(id), { recursive: true });
  } catch (err) {
    console.error('create room failed', err);
    return res.status(500).json({ error: 'create_failed' });
  }
  rooms.set(id, { id, files: [], createdAt: Date.now(), lastSeen: Date.now() });
  res.json({ id, code: id, ttl: ROOM_TTL_MS });
});

app.get('/api/rooms/:id', requireRoom, (req, res) => {
  res.json({ ok: true, code: req.room.id, count: req.room.files.length });
});

app.post('/api/rooms/:id/ping', requireRoom, (_req, res) => res.json({ ok: true }));

// 用原 6 位码恢复房间：二维码/收件码保持不变，只有用户主动关闭后才换新码
// 房间过期被回收后，接收页用它把同一个码重新激活，已扫码/已发链接的人不会断连
app.post('/api/rooms/:id/reopen', async (req, res) => {
  const id = normCode(req.params.id);
  if (!ID_RE.test(id)) return res.status(400).json({ error: 'bad_room' });
  if (rooms.has(id)) return res.json({ id, code: id, ttl: ROOM_TTL_MS, reopened: false });
  try {
    await fsp.rm(roomDir(id), { recursive: true, force: true });
    await fsp.mkdir(roomDir(id), { recursive: true });
  } catch (err) {
    console.error('reopen room failed', err);
    return res.status(500).json({ error: 'reopen_failed' });
  }
  rooms.set(id, { id, files: [], createdAt: Date.now(), lastSeen: Date.now() });
  res.json({ id, code: id, ttl: ROOM_TTL_MS, reopened: true });
});

app.post('/api/rooms/:id/close', requireRoom, async (req, res) => {
  await destroyRoom(req.room.id);
  res.json({ ok: true });
});

app.get('/api/rooms/:id/qr.svg', requireRoom, async (req, res) => {
  try {
    // 网关 sharecode 固定；6 位码走路径，手机扫码后进入对应上传页
    const target = `${baseUrl(req)}/u/${req.room.id}?sharecode=${GATEWAY_CODE}`;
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

// iOS 快捷指令「获取 URL 内容」把文件作为请求体时发的是原始二进制，
// 这里按 content-type 分流：multipart 交给 multer，其余用 raw 接收。
const dropRaw = express.raw({ type: () => true, limit: MAX_FILE_BYTES });
function dropParser(req, res, next) {
  const code = normCode(req.params.code);
  const room = rooms.get(code);
  if (!room) return res.status(410).json({ error: 'no_receiver', message: '接收页未打开' });
  req.room = room; // multer 的 storage 从这里取目录
  const ct = String(req.headers['content-type'] || '');
  if (ct.indexOf('multipart/form-data') >= 0) return upload.any()(req, res, next);
  return dropRaw(req, res, next);
}

// 落一个文件到房间目录并生成条目（不 push，由调用方统一登记）
function makeDropItem(room, buf, originalName, mime) {
  const ext = path.extname(originalName || '').toLowerCase();
  const safeExt = /^\.[a-z0-9]{1,12}$/.test(ext) ? ext : '';
  const filename = crypto.randomBytes(12).toString('hex') + safeExt;
  fs.writeFileSync(path.join(roomDir(room.id), filename), buf);
  return {
    id: filename,
    name: safeName(originalName || 'shared-file'),
    size: buf.length,
    mime: mime || 'application/octet-stream',
    uploadedAt: Date.now(),
    message: '',
  };
}

function saveRawDrop(room, buf, originalName, mime) {
  const item = makeDropItem(room, buf, originalName, mime);
  room.files.push(item);
  return item;
}

// 快捷指令先问接收端是否在线，给出友好提示
app.get('/api/drop/:code', (req, res) => {
  const room = rooms.get(normCode(req.params.code));
  if (!room) return res.json({ ready: false, count: 0 });
  res.json({ ready: true, count: room.files.length });
});

// 口令投递：接收端在线时，把文件放进它对应的房间
app.post('/api/drop/:code', dropParser, (req, res) => {
  const room = rooms.get(normCode(req.params.code));
  if (!room) return res.status(410).json({ error: 'no_receiver', message: '接收页未打开' });
  room.lastSeen = Date.now();

  const items = [];
  if (Array.isArray(req.files) && req.files.length) {
    for (const file of req.files) {
      items.push(saveRawDrop(room, fs.readFileSync(file.path), file.originalname, file.mimetype));
      try { fs.unlinkSync(file.path); } catch (_) {}
    }
  } else {
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!buf.length) return res.status(400).json({ error: 'empty' });
    const fallback = req.query.name || req.get('x-file-name') || 'shared-file';
    let name = fallback;
    try { name = decodeURIComponent(String(fallback)); } catch (_) {}
    const mime = String(req.headers['content-type'] || 'application/octet-stream').split(';')[0];
    items.push(saveRawDrop(room, buf, name, mime));
  }
  res.json({ ok: true, count: room.files.length, files: items });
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

// 端到端投递：把本地文件 + 转发文件送进对方 6 位码房间。
// multipart 字段：files（本地文件）、meta（JSON 数组，按文件顺序逐条描述 name/message/转发来源）
const sendUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, os.tmpdir()),
    filename: (_req, _file, cb) => cb(null, 'send-' + crypto.randomBytes(16).toString('hex')),
  }),
  defParamCharset: 'utf8',
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES, fieldSize: 2 * 1024 * 1024 },
});

app.post('/api/send/:code', (req, res) => {
  const target = rooms.get(normCode(req.params.code));
  if (!target) return res.status(410).json({ error: 'no_receiver', message: '对方接收页未打开' });
  sendUpload.any()(req, res, async (err) => {
    if (err) {
      const tooLarge = err.code === 'LIMIT_FILE_SIZE';
      return res.status(tooLarge ? 413 : 400).json({
        error: tooLarge ? 'file_too_large' : 'upload_failed',
        message: err.message,
      });
    }
    try {
      let meta = [];
      if (req.body && typeof req.body.meta === 'string') {
        try {
          const parsed = JSON.parse(req.body.meta);
          if (Array.isArray(parsed)) meta = parsed;
        } catch (_) {}
      }
      const localFiles = Array.isArray(req.files) ? req.files : [];
      let li = 0;
      const items = [];
      for (const spec of meta) {
        if (spec && spec.kind === 'forward' && spec.room && spec.fileId) {
          // 转发：从源房间复制磁盘文件，保留原文件名与大小，原件不动
          const src = rooms.get(normCode(spec.room));
          if (!src) continue;
          const found = src.files.find((f) => f.id === spec.fileId);
          if (!found) continue;
          const ext = path.extname(found.id);
          const filename = crypto.randomBytes(12).toString('hex') + ext;
          await fsp.copyFile(path.join(roomDir(src.id), found.id), path.join(roomDir(target.id), filename));
          items.push({
            id: filename, name: found.name, size: found.size, mime: found.mime,
            uploadedAt: Date.now(), message: cleanMessage(spec.message),
          });
        } else {
          const file = localFiles[li++];
          if (!file) continue;
          const item = makeDropItem(target, fs.readFileSync(file.path), (spec && spec.name) || file.originalname, file.mimetype);
          if (spec && spec.message) item.message = cleanMessage(spec.message);
          try { fs.unlinkSync(file.path); } catch (_) {}
          items.push(item);
        }
      }
      // meta 未覆盖到的本地文件兜底
      while (li < localFiles.length) {
        const file = localFiles[li++];
        items.push(makeDropItem(target, fs.readFileSync(file.path), file.originalname, file.mimetype));
        try { fs.unlinkSync(file.path); } catch (_) {}
      }
      if (!items.length) return res.status(400).json({ error: 'empty' });
      target.lastSeen = Date.now();
      target.files.push(...items);
      res.json({ ok: true, count: target.files.length, files: items });
    } catch (e) {
      console.error('send failed', e);
      res.status(500).json({ error: 'send_failed' });
    }
  });
});

app.get('/api/rooms/:id/files', requireRoom, (req, res) => {
  res.json({ code: req.room.id, files: req.room.files });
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
