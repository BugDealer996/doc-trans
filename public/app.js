(function () {
  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const rawCode = new URLSearchParams(location.search).get('sharecode') || '';
  const sharecode = /^[A-Za-z0-9_-]{1,64}$/.test(rawCode) ? rawCode : '';
  const api = (url) => url + (sharecode ? (url.includes('?') ? '&' : '?') + 'sharecode=' + encodeURIComponent(sharecode) : '');

  let roomId = null;
  let known = new Set();
  let currentFiles = [];
  let pollTimer = null;
  let pingTimer = null;
  let dead = false;

  const DOWNLOAD_ICON = '<path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
  const TRASH_ICON = '<path d="M5 7h14M9 7V5h6v2m-8 0 1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

  function makeSvg(markup) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.innerHTML = markup;
    return svg;
  }

  function downloadUrl(file) {
    return api(`/api/rooms/${roomId}/files/${encodeURIComponent(file.id)}/download`);
  }

  function render(files) {
    currentFiles = files;
    const list = $('fileList');
    list.textContent = '';
    $('fileCount').textContent = String(files.length);
    $('emptyState').hidden = files.length > 0;
    $('downloadAll').hidden = files.length === 0;

    files.forEach((file) => {
      const row = document.createElement('li');
      const kind = window.WBKind(file.name);

      const icon = document.createElement('div');
      icon.className = 'file-icon' + (kind.cls ? ' ' + kind.cls : '');
      icon.textContent = kind.label;

      const info = document.createElement('div');
      info.className = 'file-info';
      const name = document.createElement('strong');
      name.textContent = file.name;
      name.title = file.name;
      const meta = document.createElement('small');
      const time = new Date(file.uploadedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
      meta.textContent = window.WBFormatSize(file.size) + ' · ' + time;
      info.append(name, meta);

      const down = document.createElement('a');
      down.className = 'icon-btn';
      down.href = downloadUrl(file);
      down.title = '下载 ' + file.name;
      down.appendChild(makeSvg(DOWNLOAD_ICON));

      const remove = document.createElement('button');
      remove.className = 'icon-btn danger';
      remove.type = 'button';
      remove.title = '删除 ' + file.name;
      remove.appendChild(makeSvg(TRASH_ICON));
      remove.addEventListener('click', async () => {
        const res = await fetch(api(`/api/rooms/${roomId}/files/${encodeURIComponent(file.id)}`), { method: 'DELETE' });
        if (res.ok) {
          window.WBToast('已移除 ' + file.name);
          poll();
        }
      });

      row.append(icon, info, down, remove);
      list.appendChild(row);
    });
  }

  function fatal(message) {
    if (dead) return;
    dead = true;
    clearInterval(pollTimer);
    clearInterval(pingTimer);
    $('liveText').textContent = '房间已销毁';
    $('livePill').classList.add('dead');
    $('qrCard').style.opacity = '.42';
    $('emptyState').querySelector('p').textContent = '房间已经消失了';
    window.WBToast(message);
  }

  async function poll() {
    if (!roomId || dead) return;
    try {
      const res = await fetch(api(`/api/rooms/${roomId}/files`), { cache: 'no-store' });
      if (res.status === 410) return fatal('房间已销毁，请刷新页面重新开始');
      if (!res.ok) return;
      const data = await res.json();
      const files = data.files || [];
      const fresh = files.filter((file) => !known.has(file.id));
      fresh.forEach((file) => known.add(file.id));
      if (fresh.length) {
        window.WBConfetti();
        window.WBToast(fresh.length === 1 ? '收到一个新文件' : `收到 ${fresh.length} 个新文件`);
      }
      render(files);
    } catch (_) {
      // 网络抖动时下一次轮询会重试
    }
  }

  function ping() {
    if (!roomId || dead) return;
    fetch(api(`/api/rooms/${roomId}/ping`), { method: 'POST', cache: 'no-store' }).catch(() => {});
  }

  async function init() {
    clearInterval(pollTimer);
    clearInterval(pingTimer);
    dead = false;
    known = new Set();
    currentFiles = [];
    try {
      const res = await fetch(api('/api/rooms'), { method: 'POST', cache: 'no-store' });
      if (!res.ok) throw new Error('create failed');
      const data = await res.json();
      roomId = data.id;
      $('qrImg').src = api(`/api/rooms/${roomId}/qr.svg?t=${Date.now()}`);
      $('roomCode').textContent = roomId.toUpperCase().replace(/(.{4})/g, '$1 ').trim();
      $('liveText').textContent = '房间在线';
      $('livePill').classList.remove('dead');
      $('qrCard').style.opacity = '1';
      $('emptyState').querySelector('p').textContent = '还没有文件飞过来';
      render([]);
      poll();
      pollTimer = setInterval(poll, 1500);
      pingTimer = setInterval(ping, 20_000);
    } catch (_) {
      $('liveText').textContent = '创建失败';
      $('livePill').classList.add('dead');
      window.WBToast('房间创建失败，请刷新页面重试');
    }
  }

  $('copyBtn').addEventListener('click', async () => {
    if (!roomId) return;
    const link = location.origin + '/u/' + roomId + (sharecode ? '?sharecode=' + encodeURIComponent(sharecode) : '');
    try {
      await navigator.clipboard.writeText(link);
      window.WBToast('链接已复制');
    } catch (_) {
      window.prompt('复制这个链接：', link);
    }
  });

  $('downloadAll').addEventListener('click', () => {
    currentFiles.forEach((file, index) => {
      setTimeout(() => {
        const link = document.createElement('a');
        link.href = downloadUrl(file);
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }, index * 260);
    });
    window.WBToast(`正在下载 ${currentFiles.length} 个文件`);
  });

  $('destroyBtn').addEventListener('click', async () => {
    if (!roomId || dead) return;
    if (!window.confirm('确定销毁这个房间吗？里面的文件会被立即删除。')) return;
    await fetch(api(`/api/rooms/${roomId}/close`), { method: 'POST' }).catch(() => {});
    fatal('房间已销毁');
  });

  window.addEventListener('pagehide', () => {
    if (roomId && !dead) {
      navigator.sendBeacon(api(`/api/rooms/${roomId}/close`), new Blob([''], { type: 'text/plain' }));
    }
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) init();
  });

  init();
})();
