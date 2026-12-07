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
      const time = new Date(file.uploadedAt).toLocaleTimeString(window.WBLang === 'zh' ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit' });
      meta.textContent = window.WBFormatSize(file.size) + ' · ' + time;
      info.append(name, meta);
      if (file.message) {
        const note = document.createElement('span');
        note.className = 'file-note';
        note.textContent = file.message;
        note.title = file.message;
        info.appendChild(note);
      }

      const down = document.createElement('a');
      down.className = 'icon-btn';
      down.href = downloadUrl(file);
      down.title = window.WBText('download') + ' ' + file.name;
      down.appendChild(makeSvg(DOWNLOAD_ICON));

      const remove = document.createElement('button');
      remove.className = 'icon-btn danger';
      remove.type = 'button';
      remove.title = window.WBText('delete') + ' ' + file.name;
      remove.appendChild(makeSvg(TRASH_ICON));
      remove.addEventListener('click', async () => {
        const res = await fetch(api(`/api/rooms/${roomId}/files/${encodeURIComponent(file.id)}`), { method: 'DELETE' });
        if (res.ok) {
          window.WBToast(window.WBText('toast_removed', { name: file.name }));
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
    $('liveText').textContent = window.WBText('live_dead');
    $('livePill').classList.add('dead');
    $('qrCard').style.opacity = '.42';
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
    try {
      const res = await fetch(api('/api/rooms'), { method: 'POST', cache: 'no-store' });
      if (!res.ok) throw new Error('create failed');
      const data = await res.json();
      roomId = data.id;
      $('qrImg').src = api(`/api/rooms/${roomId}/qr.svg?t=${Date.now()}`);
      const code = roomId.toUpperCase().replace(/(.{4})/g, '$1 ').trim();
      $('roomCode').textContent = code;
      $('liveText').textContent = window.WBText('live_online');
      $('livePill').classList.remove('dead');
      $('qrCard').style.opacity = '1';
      $('emptyState').querySelector('p').textContent = window.WBText('empty_title');
      render([]);
      poll();
      pollTimer = setInterval(poll, 1500);
      pingTimer = setInterval(ping, 20_000);
    } catch (_) {
      $('liveText').textContent = window.WBText('live_failed');
      $('livePill').classList.add('dead');
      window.WBToast(window.WBText('toast_create_fail'));
    }
  }

  async function copyLink() {
    if (!roomId) return;
    const link = location.origin + '/u/' + roomId + (sharecode ? '?sharecode=' + encodeURIComponent(sharecode) : '');
    try {
      await navigator.clipboard.writeText(link);
    } catch (_) {
      window.prompt(window.WBText('prompt_copy'), link);
      return;
    }
    const button = $('copyBtn');
    const label = $('copyLabel');
    const original = label.textContent;
    label.textContent = window.WBText('copied');
    button.classList.add('copied');
    setTimeout(() => {
      label.textContent = original;
      button.classList.remove('copied');
    }, 1500);
    window.WBToast(window.WBText('toast_copied'));
  }

  $('copyBtn').addEventListener('click', copyLink);
  $('roomCode').addEventListener('click', copyLink);

  if (window.matchMedia('(hover: hover)').matches) {
    const card = $('qrCard');
    card.addEventListener('pointermove', (event) => {
      const rect = card.getBoundingClientRect();
      const dx = (event.clientX - rect.left) / rect.width - .5;
      const dy = (event.clientY - rect.top) / rect.height - .5;
      card.style.transform = `perspective(900px) rotateX(${(-dy * 5).toFixed(2)}deg) rotateY(${(dx * 5).toFixed(2)}deg)`;
    });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  }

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
