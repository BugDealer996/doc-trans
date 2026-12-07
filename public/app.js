(function () {
  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const rawCode = new URLSearchParams(location.search).get('sharecode') || '';
  const sharecode = /^[A-Za-z0-9_-]{1,64}$/.test(rawCode) ? rawCode : '';
  const api = (url) => url + (sharecode ? (url.includes('?') ? '&' : '?') + 'sharecode=' + encodeURIComponent(sharecode) : '');

  let roomId = null;
  let known = new Set();
  let currentFiles = [];
  const rowMap = new Map(); // fileId -> { row, name, meta, note, down, file }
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

  function fileTime(file) {
    return new Date(file.uploadedAt).toLocaleTimeString(window.WBLang === 'zh' ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit' });
  }

  function createRow(file) {
    const row = document.createElement('li');
    const kind = window.WBKind(file.name);
    const icon = document.createElement('div');
    icon.className = 'file-icon' + (kind.cls ? ' ' + kind.cls : '');
    icon.textContent = kind.label;

    const info = document.createElement('div');
    info.className = 'file-info';
    const name = document.createElement('strong');
    const meta = document.createElement('small');
    info.append(name, meta);
    const note = document.createElement('span');
    note.className = 'file-note';

    const down = document.createElement('a');
    down.className = 'icon-btn';
    down.href = downloadUrl(file);
    down.appendChild(makeSvg(DOWNLOAD_ICON));

    const remove = document.createElement('button');
    remove.className = 'icon-btn danger';
    remove.type = 'button';
    remove.appendChild(makeSvg(TRASH_ICON));
    remove.addEventListener('click', async () => {
      const res = await fetch(api(`/api/rooms/${roomId}/files/${encodeURIComponent(file.id)}`), { method: 'DELETE' });
      if (res.ok) {
        window.WBToast(window.WBText('toast_removed', { name: file.name }));
        poll();
      }
    });

    row.append(icon, info, down, remove);
    const entry = { row, name, meta, note, down, remove, icon, file: {} };
    rowMap.set(file.id, entry);
    updateRow(entry, file);
    return entry;
  }

  function updateRow(entry, file) {
    const { row, name, meta, note, down, remove, icon, file: old } = entry;
    entry.file = file;
    if (old.name !== file.name) {
      name.textContent = file.name;
      name.title = file.name;
      down.title = window.WBText('download') + ' ' + file.name;
      remove.title = window.WBText('delete') + ' ' + file.name;
      const kind = window.WBKind(file.name);
      icon.textContent = kind.label;
      icon.className = 'file-icon' + (kind.cls ? ' ' + kind.cls : '');
    }
    const metaText = window.WBFormatSize(file.size) + ' · ' + fileTime(file);
    if (meta.textContent !== metaText) meta.textContent = metaText;
    if (file.message) {
      note.hidden = false;
      if (note.textContent !== file.message) {
        note.textContent = file.message;
        note.title = file.message;
      }
      if (note.parentNode !== row.querySelector('.file-info')) row.querySelector('.file-info').appendChild(note);
    } else {
      note.hidden = true;
    }
    const href = downloadUrl(file);
    if (down.getAttribute('href') !== href) down.setAttribute('href', href);
  }

  // 增量渲染：已存在的行只更新文字，不重建 DOM，不再反复播放入场动画
  function render(files) {
    currentFiles = files;
    const list = $('fileList');
    const alive = new Set(files.map((file) => file.id));

    for (const [id, entry] of rowMap) {
      if (!alive.has(id)) {
        entry.row.remove();
        rowMap.delete(id);
      }
    }

    files.forEach((file, index) => {
      let entry = rowMap.get(file.id);
      const isNew = !entry;
      if (isNew) entry = createRow(file);
      else updateRow(entry, file);
      if (list.children[index] !== entry.row) {
        list.insertBefore(entry.row, list.children[index] || null);
      }
      if (isNew && window.WBMotion) window.WBMotion.enterRow(entry.row);
    });

    const countText = String(files.length);
    if ($('fileCount').textContent !== countText) $('fileCount').textContent = countText;
    const emptyHidden = files.length > 0;
    if ($('emptyState').hidden !== emptyHidden) $('emptyState').hidden = emptyHidden;
    const downloadHidden = files.length === 0;
    if ($('downloadAll').hidden !== downloadHidden) $('downloadAll').hidden = downloadHidden;
  }

  function fatal(message) {
    if (dead) return;
    dead = true;
    clearInterval(pollTimer);
    clearInterval(pingTimer);
    $('liveText').textContent = window.WBText('live_dead');
    $('streamPanel').classList.add('dead');
    $('emptyState').querySelector('p').textContent = window.WBText('expired_title');
    window.WBToast(message);
  }

  async function poll() {
    if (!roomId || dead) return;
    try {
      const res = await fetch(api(`/api/rooms/${roomId}/files`), { cache: 'no-store' });
      if (res.status === 410) return fatal(window.WBText('toast_dead'));
      if (!res.ok) return;
      const data = await res.json();
      const files = data.files || [];
      const fresh = files.filter((file) => !known.has(file.id));
      fresh.forEach((file) => known.add(file.id));
      if (fresh.length) {
        const panel = $('streamPanel');
        panel.classList.remove('ping');
        void panel.offsetWidth;
        panel.classList.add('ping');
        setTimeout(() => panel.classList.remove('ping'), 800);
        window.WBConfetti();
        window.WBToast(fresh.length === 1 ? window.WBText('toast_one') : window.WBText('toast_many', { n: fresh.length }));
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
    rowMap.clear();
    try {
      const res = await fetch(api('/api/rooms'), { method: 'POST', cache: 'no-store' });
      if (!res.ok) throw new Error('create failed');
      const data = await res.json();
      roomId = data.id;
      $('qrImg').src = api(`/api/rooms/${roomId}/qr.svg?t=${Date.now()}`);
      $('liveText').textContent = window.WBText('live_online');
      $('streamPanel').classList.remove('dead');
      $('emptyState').querySelector('p').textContent = window.WBText('empty_title');
      render([]);
      poll();
      pollTimer = setInterval(poll, 1500);
      pingTimer = setInterval(ping, 20_000);
    } catch (_) {
      $('liveText').textContent = window.WBText('live_failed');
      $('streamPanel').classList.add('dead');
      window.WBToast(window.WBText('toast_create_fail'));
    }
  }

  async function copyLink(event) {
    if (!roomId) return;
    const link = location.origin + '/u/' + roomId + (sharecode ? '?sharecode=' + encodeURIComponent(sharecode) : '');
    try {
      await navigator.clipboard.writeText(link);
    } catch (_) {
      window.prompt(window.WBText('prompt_copy'), link);
      return;
    }
    const button = event && event.currentTarget;
    if (button) {
      const original = button.textContent;
      button.textContent = window.WBText('copied');
      button.classList.add('copied');
      setTimeout(() => {
        button.textContent = original;
        button.classList.remove('copied');
      }, 1500);
    }
    window.WBToast(window.WBText('toast_copied'));
  }

  ['copyBtn', 'navCopyBtn', 'heroCopyBtn', 'ctaSecondary'].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener('click', copyLink);
  });

  const overlay = $('dropOverlay');
  let dragDepth = 0;
  const hasFiles = (event) => Array.from((event.dataTransfer && event.dataTransfer.types) || []).includes('Files');

  window.addEventListener('dragenter', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth += 1;
    overlay.classList.add('show');
  });
  window.addEventListener('dragover', (event) => {
    if (hasFiles(event)) event.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) overlay.classList.remove('show');
  });
  window.addEventListener('drop', async (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    overlay.classList.remove('show');
    if (!roomId || dead || !event.dataTransfer.files.length) return;
    const form = new FormData();
    Array.from(event.dataTransfer.files).forEach((file) => form.append('files', file));
    try {
      const res = await fetch(api(`/api/rooms/${roomId}/upload`), { method: 'POST', body: form });
      if (res.ok) {
        window.WBConfetti();
        window.WBToast(window.WBText('toast_delivered'));
        poll();
      }
    } catch (_) {
      // 网络异常时保持房间状态，用户可重新拖入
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
    window.WBToast(window.WBText('toast_downloading', { n: currentFiles.length }));
  });

  $('destroyBtn').addEventListener('click', async () => {
    if (!roomId || dead) return;
    if (!window.confirm(window.WBText('confirm_destroy'))) return;
    await fetch(api(`/api/rooms/${roomId}/close`), { method: 'POST' }).catch(() => {});
    fatal(window.WBText('live_dead'));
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
