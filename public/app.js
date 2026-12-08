(function () {
  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const rawCode = new URLSearchParams(location.search).get('sharecode') || '';
  const sharecode = /^[A-Za-z0-9_-]{1,64}$/.test(rawCode) ? rawCode : 'B62JPKXKBW';
  const api = (url) => url + (url.includes('?') ? '&' : '?') + 'sharecode=' + encodeURIComponent(sharecode);

  let roomId = null;        // 本页的 6 位收件码
  let known = new Set();
  let currentFiles = [];
  const rowMap = new Map(); // fileId -> { row, name, meta, note, down, file }
  let pollTimer = null;
  let pingTimer = null;
  let dead = false;

  // 待发文件夹状态：每项 { key, kind:'local'|'forward', file?, name, size, mime, room?, fileId?, message }
  let drafts = [];
  let draftSeq = 0;
  let folderOpen = false;
  let folderCreated = false;   // 对方存在验证通过后，待发文件夹才生成
  let folderCode = '';         // 文件夹绑定的对方码
  let peerReady = false;       // 对方当前是否在线
  let peerTimer = null;
  let sending = false;
  let folderGlass = null;   // WebGL 液态玻璃文件夹
  let panelGlass = null;    // WebGL 弹窗磨砂玻璃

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
    row.setAttribute('draggable', 'true');
    row.title = window.WBText('drag_forward_hint') || '拖动可转发到待发文件夹';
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

    // 拖动收到文件 → 转发进待发文件夹
    row.addEventListener('dragstart', (event) => {
      event.dataTransfer.setData('application/x-feed-forward', JSON.stringify({
        room: roomId, fileId: file.id, name: file.name, size: file.size, mime: file.mime,
      }));
      event.dataTransfer.effectAllowed = 'copy';
      row.classList.add('dragging');
    });
    row.addEventListener('dragend', () => row.classList.remove('dragging'));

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

  // 房间被回收后，用「原 6 位码」原地恢复：二维码与收件码保持不变，
  // 已扫码或已发出去的链接不会断连。只有用户主动关闭后重新打开才会换新码。
  let reviving = false;
  async function reviveRoom() {
    if (reviving || dead || !roomId) return;
    reviving = true;
    try {
      const res = await fetch(api(`/api/rooms/${roomId}/reopen`), { method: 'POST', cache: 'no-store' });
      if (!res.ok) throw new Error('revive failed');
      await res.json();
      known.clear();
      // 二维码、收件码、快捷指令链接全部保持原样，不重新赋值
      window.WBToast(window.WBText('toast_revived'));
    } catch (_) {
      fatal(window.WBText('toast_dead'));
    } finally {
      reviving = false;
    }
  }

  async function poll() {
    if (!roomId || dead) return;
    try {
      const res = await fetch(api(`/api/rooms/${roomId}/files`), { cache: 'no-store' });
      if (res.status === 410) return reviveRoom();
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

  /* ---------------- 6 位收件码 ---------------- */
  function normCode(value) {
    return String(value || '').trim().toUpperCase();
  }

  // 六个方格子：逐格输入 / 自动跳格 / 退格回退 / 粘贴整段码
  function codeCells() { return Array.from(document.querySelectorAll('.code-cell')); }

  function readPeerCode() {
    return codeCells().map((c) => (c.value || '').toUpperCase()).join('');
  }

  function writePeerCode(code) {
    const chars = normCode(code).replace(/[^A-Z0-9]/g, '').slice(0, 6).split('');
    codeCells().forEach((c, i) => {
      c.value = chars[i] || '';
      c.classList.toggle('filled', !!chars[i]);
    });
    const peer = $('peerCode');
    if (peer) peer.value = chars.join('');
    return chars.join('');
  }

  function paintGrid(state) {
    const grid = $('codeGrid');
    if (!grid) return;
    grid.classList.toggle('valid', state === 'valid');
    grid.classList.toggle('invalid', state === 'invalid');
  }

  function bindCodeCells() {
    const cells = codeCells();
    if (!cells.length) return;
    const commit = (focusIndex) => {
      const code = readPeerCode();
      const peer = $('peerCode');
      if (peer) peer.value = code;
      cells.forEach((c) => c.classList.toggle('filled', !!c.value));
      if (typeof focusIndex === 'number' && cells[focusIndex]) cells[focusIndex].focus();
      clearTimeout(peerTimer);
      peerTimer = setTimeout(checkPeer, 320);
      refreshSendBtn();
    };
    cells.forEach((cell, i) => {
      cell.addEventListener('input', () => {
        const clean = normCode(cell.value).replace(/[^A-Z0-9]/g, '');
        if (clean.length > 1) {
          // 粘贴进单格：把整段分发到六格
          writePeerCode(clean);
          commit(Math.min(i + clean.length, 5));
          return;
        }
        cell.value = clean;
        if (clean) {
          cell.classList.remove('tap');
          void cell.offsetWidth;
          cell.classList.add('tap');
        }
        if (clean && i < cells.length - 1) commit(i + 1);
        else commit();
      });
      cell.addEventListener('keydown', (event) => {
        if (event.key === 'Backspace' && !cell.value && i > 0) {
          event.preventDefault();
          cells[i - 1].value = '';
          commit(i - 1);
        } else if (event.key === 'ArrowLeft' && i > 0) {
          event.preventDefault(); cells[i - 1].focus();
        } else if (event.key === 'ArrowRight' && i < cells.length - 1) {
          event.preventDefault(); cells[i + 1].focus();
        }
      });
      cell.addEventListener('focus', () => cell.select());
    });
    // 整段粘贴到任意一格
    cells.forEach((cell) => {
      cell.addEventListener('paste', (event) => {
        const text = (event.clipboardData || window.clipboardData).getData('text') || '';
        const clean = normCode(text).replace(/[^A-Z0-9]/g, '');
        if (clean.length >= 2) {
          event.preventDefault();
          writePeerCode(clean);
          commit(Math.min(5, clean.length));
        }
      });
    });
  }

  async function copyMyCode(event) {
    if (!roomId) return;
    try {
      await navigator.clipboard.writeText(roomId);
    } catch (_) {
      window.prompt(window.WBText('prompt_copy'), roomId);
      return;
    }
    const btn = event && event.currentTarget;
    if (btn) {
      btn.classList.add('copied');
      setTimeout(() => btn.classList.remove('copied'), 1400);
    }
    window.WBToast(window.WBText('toast_code_copied'));
  }

  /* ---------------- 待发文件夹 ---------------- */
  function folderPanel() { return $('folderPanel'); }

  function setFolderOpen(open) {
    folderOpen = open;
    const modal = $('folderModal');
    const panel = folderPanel();
    const toggle = $('folderToggle');
    if (!modal || !panel) return;
    // 弹窗打开时提升所在区块层级，避免下方「收到的文件」卡片盖住发送按钮
    document.body.classList.toggle('folder-modal-open', open);
    if (toggle) toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      modal.hidden = false;
      panel.hidden = false;
      // 重新触发弹窗入场动画
      panel.style.animation = 'none';
      void panel.offsetWidth;
      panel.style.animation = '';
      if (panelGlass) { panelGlass.setActive(true); panelGlass.refresh(); }
    } else {
      modal.hidden = true;
      if (panelGlass) panelGlass.setActive(false);
    }
    panel.classList.toggle('open', open);
    panel.classList.toggle('closed', !open);
    document.body.classList.toggle('folder-open', open);
  }

  function addDraft(item) {
    item.key = 'd' + (++draftSeq);
    item.message = item.message || '';
    drafts.push(item);
    renderDrafts();
    window.WBToast(window.WBText('toast_added_draft', { name: item.name }));
    if (window.WBMotion) window.WBMotion.impact($('folderToggle'));
  }

  // 文件卡片从右下角吸附进文件夹，带旋转 Loading
  function playSnap(name, size) {
    const stage = $('snapStage');
    if (!stage) return;
    const card = document.createElement('div');
    card.className = 'snap-card';
    const ico = document.createElement('span');
    ico.className = 'snap-ico';
    const kind = window.WBKind ? window.WBKind(name) : null;
    ico.textContent = (kind && kind.label ? String(kind.label) : 'FILE').slice(0, 3).toUpperCase();
    const txt = document.createElement('span');
    txt.className = 'snap-txt';
    const nm = document.createElement('strong');
    nm.className = 'snap-name';
    nm.textContent = name;
    const sub = document.createElement('span');
    sub.className = 'snap-sub';
    sub.textContent = (window.WBFormatSize ? window.WBFormatSize(size) : '') + ' · uploading';
    txt.append(nm, sub);
    const load = document.createElement('span');
    load.className = 'snap-load';
    card.append(ico, txt, load);
    stage.appendChild(card);
    requestAnimationFrame(() => card.classList.add('fly'));
    card.addEventListener('animationend', () => card.remove(), { once: true });
  }

  // 对方存在 → 生成文件夹；删除 → 完全重置回到只有输入框的状态
  function revealFolder(code) {
    folderCreated = true;
    folderCode = code;
    const zone = $('folderZone');
    if (zone) zone.hidden = false;
    window.WBToast(window.WBText('toast_folder_created'));
  }

  // 清空草稿与文件夹，但不动输入框（换码时用）
  function clearFolder() {
    folderCreated = false;
    folderCode = '';
    peerReady = false;
    drafts = [];
    draftSeq = 0;
    folderOpen = false;
    const zone = $('folderZone');
    if (zone) zone.hidden = true;
    const modal = $('folderModal');
    if (modal) modal.hidden = true;
    const panel = $('folderPanel');
    if (panel) { panel.hidden = true; panel.classList.remove('open'); panel.classList.add('closed'); }
    const toggle = $('folderToggle');
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('folder-open');
    renderDrafts();
  }

  // 删除文件夹：连对方码一起清空，回到只有六个空格子的初始状态
  function resetFolder() {
    clearTimeout(peerTimer);
    clearFolder();
    const peer = $('peerCode');
    if (peer) { peer.value = ''; peer.classList.remove('valid', 'invalid'); }
    writePeerCode('');
    paintGrid('');
    const status = $('peerStatus');
    if (status) { status.className = 'peer-status'; status.textContent = ''; }
  }

  function renderDrafts() {
    const list = $('draftList');
    const empty = $('draftEmpty');
    if (!list) return;
    list.innerHTML = '';
    drafts.forEach((d, index) => {
      const li = document.createElement('li');
      li.className = 'draft-item';
      li.style.setProperty('--delay', (index * 55) + 'ms');
      li.style.setProperty('--rot', (index % 2 === 0 ? -2.5 : 2.5) + 'deg');

      const kind = window.WBKind(d.name);
      const ico = document.createElement('span');
      ico.className = 'd-ico';
      ico.textContent = kind.label;

      const mid = document.createElement('div');
      mid.className = 'draft-mid';
      const strong = document.createElement('strong');
      strong.textContent = d.name;
      strong.title = d.name;
      const meta = document.createElement('span');
      meta.className = 'd-meta';
      const srcLabel = d.kind === 'forward' ? window.WBText('draft_forward') : window.WBText('draft_local');
      meta.textContent = srcLabel + ' · ' + window.WBFormatSize(d.size);
      const note = document.createElement('input');
      note.className = 'd-note';
      note.type = 'text';
      note.maxLength = 200;
      note.placeholder = window.WBText('note_placeholder');
      note.value = d.message || '';
      note.addEventListener('input', () => { d.message = note.value; });
      mid.append(strong, meta, note);

      const remove = document.createElement('button');
      remove.className = 'd-remove';
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = window.WBText('delete');
      remove.addEventListener('click', () => {
        drafts = drafts.filter((x) => x.key !== d.key);
        renderDrafts();
      });

      li.append(ico, mid, remove);
      list.appendChild(li);
    });

    if (empty) empty.hidden = drafts.length > 0;
    const badge = $('draftBadge');
    badge.textContent = String(drafts.length);
    badge.classList.toggle('zero', drafts.length === 0);
    const fsub = $('fgSub');
    if (fsub) fsub.textContent = drafts.length > 0
      ? (drafts.length + (drafts.length === 1 ? ' item' : ' items'))
      : 'No files';
    if (folderGlass) {
      const stage = $('snapStage');
      const snapping = stage && stage.querySelector('.snap-card.fly');
      // 吸附动画期间先保持空文件夹，落位后再让卡片从袋口探出
      if (snapping) setTimeout(() => folderGlass && folderGlass.setFilled(drafts.length > 0), 850);
      else folderGlass.setFilled(drafts.length > 0);
    }
    refreshSendBtn();
  }

  function refreshSendBtn() {
    const btn = $('pcSendBtn');
    if (!btn) return;
    const code = normCode($('peerCode').value);
    const ok = /^[A-Z0-9]{6}$/.test(code) && folderCreated && peerReady && drafts.length > 0 && !sending && !dead;
    btn.disabled = !ok;
    btn.textContent = sending ? window.WBText('send_busy') : window.WBText('send');
  }

  // 探测对方收件码是否存在：存在才生成文件夹，不存在则提示且不生成
  async function checkPeer() {
    const code = normCode($('peerCode').value);
    const status = $('peerStatus');
    status.className = 'peer-status';
    peerReady = false;
    const peer = $('peerCode');
    // 已生成文件夹但对方码被改掉：清掉旧草稿，避免误发给新对象
    if (folderCreated && code !== folderCode) clearFolder();
    if (!code) {
      status.textContent = window.WBText('peer_hint');
      if (peer) peer.classList.remove('valid', 'invalid');
      paintGrid('');
      refreshSendBtn();
      return;
    }
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      status.textContent = window.WBText('peer_invalid');
      if (peer) { peer.classList.remove('valid'); peer.classList.add('invalid'); }
      paintGrid('invalid');
      refreshSendBtn();
      return;
    }
    // 填了自己的收件码：直接拦下并给出准确提示，不生成待发文件夹
    if (roomId && code === roomId) {
      status.className = 'peer-status off';
      status.textContent = window.WBText('peer_self');
      if (peer) { peer.classList.remove('valid'); peer.classList.add('invalid'); }
      paintGrid('invalid');
      refreshSendBtn();
      return;
    }
    status.textContent = window.WBText('peer_checking');
    try {
      const res = await fetch(api(`/api/drop/${code}`), { cache: 'no-store' });
      const data = await res.json();
      const on = !!data.ready;
      peerReady = on;
      status.className = 'peer-status ' + (on ? 'on' : 'off');
      status.textContent = window.WBText(on ? 'peer_online' : 'peer_not_found');
      if (peer) { peer.classList.toggle('valid', on); peer.classList.toggle('invalid', !on); }
      paintGrid(on ? 'valid' : 'invalid');
      if (on && !folderCreated) revealFolder(code); // 对方存在，生成待发文件夹
    } catch (_) {
      status.className = 'peer-status off';
      status.textContent = window.WBText('peer_not_found');
      if (peer) { peer.classList.remove('valid'); peer.classList.add('invalid'); }
      paintGrid('invalid');
    }
    refreshSendBtn();
  }

  async function sendDrafts() {
    const code = normCode($('peerCode').value);
    if (!/^[A-Z0-9]{6}$/.test(code) || !folderCreated || !peerReady || code !== folderCode || !drafts.length || sending) return;
    if (code === roomId) {
      window.WBToast(window.WBText('peer_self'));
      return;
    }
    sending = true;
    refreshSendBtn();
    try {
      const form = new FormData();
      const meta = drafts.map((d) => ({
        kind: d.kind,
        name: d.name,
        message: d.message || '',
        ...(d.kind === 'forward' ? { room: d.room, fileId: d.fileId } : {}),
      }));
      form.append('meta', JSON.stringify(meta));
      drafts.filter((d) => d.kind === 'local' && d.file).forEach((d) => {
        form.append('files', d.file, d.name);
      });
      const res = await fetch(api(`/api/send/${code}`), { method: 'POST', body: form });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        window.WBToast(data.error === 'no_receiver' ? window.WBText('toast_peer_gone') : window.WBText('toast_send_fail'));
        return;
      }
      const n = drafts.length;
      drafts = [];
      renderDrafts();
      window.WBConfetti();
      window.WBToast(window.WBText('toast_sent', { n, code }));
      checkPeer();
    } catch (_) {
      window.WBToast(window.WBText('toast_send_fail'));
    } finally {
      sending = false;
      refreshSendBtn();
    }
  }

  function bindSendUI() {
    bindCodeCells();
    const codeBtn = $('roomCodeBtn');
    if (codeBtn) codeBtn.addEventListener('click', copyMyCode);

    const del = $('folderDelete');
    if (del) del.addEventListener('click', (event) => {
      event.stopPropagation();
      if (drafts.length && !window.confirm(window.WBText('confirm_delete_folder'))) return;
      resetFolder();
      window.WBToast(window.WBText('toast_folder_deleted'));
    });

    const toggle = $('folderToggle');
    if (toggle) {
      toggle.addEventListener('click', (event) => {
        event.stopPropagation();
        setFolderOpen(!folderOpen);
      });
      // 文件夹本身可直接拖入文件：拖到图标上也能加入待发文件夹
      const canDrop = (event) => Array.from((event.dataTransfer && event.dataTransfer.types) || [])
        .some((t) => t === 'Files' || t === 'application/x-feed-forward');
      toggle.addEventListener('dragover', (event) => {
        if (!canDrop(event)) return;
        event.preventDefault();
        event.stopPropagation();
        toggle.classList.add('drag-over');
      });
      toggle.addEventListener('dragleave', (event) => {
        if (!toggle.contains(event.relatedTarget)) toggle.classList.remove('drag-over');
      });
      toggle.addEventListener('drop', (event) => {
        if (!canDrop(event)) return;
        event.preventDefault();
        event.stopPropagation();
        toggle.classList.remove('drag-over');
        handleDrop(event);
      });
    }

    // 弹窗内的「添加文件」按钮 → 唤起系统文件选择器
    const folderAdd = $('folderAdd');
    if (folderAdd) folderAdd.addEventListener('click', (event) => {
      event.stopPropagation();
      if (!folderCreated || !peerReady) {
        window.WBToast(window.WBText('peer_invalid'));
        return;
      }
      const fileInput = $('draftFileInput');
      if (fileInput) fileInput.click();
    });

    const closeBtn = $('folderClose');
    if (closeBtn) closeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      setFolderOpen(false);
    });

    const backdrop = $('folderBackdrop');
    if (backdrop) backdrop.addEventListener('click', (event) => {
      event.stopPropagation();
      setFolderOpen(false);
    });

    const peer = $('peerCode');
    if (peer) {
      peer.addEventListener('input', () => {
        peer.value = normCode(peer.value).slice(0, 6);
        clearTimeout(peerTimer);
        peerTimer = setTimeout(checkPeer, 450);
        refreshSendBtn();
      });
    }

    const sendBtn = $('pcSendBtn');
    if (sendBtn) sendBtn.addEventListener('click', sendDrafts);

    const panel = folderPanel();
    if (panel) {
      panel.addEventListener('click', (event) => event.stopPropagation());
      panel.addEventListener('dragover', (event) => {
        event.preventDefault();
        panel.classList.add('drag-over');
      });
      panel.addEventListener('dragleave', () => panel.classList.remove('drag-over'));
      panel.addEventListener('drop', (event) => {
        event.preventDefault();
        panel.classList.remove('drag-over');
        handleDrop(event);
      });
    }

    // 浅色拖拽卡片区：高亮反馈；drop 由 window 全局处理器统一接管
    const dropzone = $('draftDropzone');
    if (dropzone) {
      const isDrag = (event) => {
        const types = Array.from((event.dataTransfer && event.dataTransfer.types) || []);
        return types.includes('Files') || types.includes('application/x-feed-forward');
      };
      dropzone.addEventListener('dragover', (event) => {
        if (!isDrag(event)) return;
        event.preventDefault();
        dropzone.classList.add('drag-over');
      });
      dropzone.addEventListener('dragleave', (event) => {
        if (!dropzone.contains(event.relatedTarget)) dropzone.classList.remove('drag-over');
      });
      dropzone.addEventListener('drop', () => dropzone.classList.remove('drag-over'));
      // 点击卡片空白处 → 打开文件选择器；点文件夹图标仍走打开弹窗
      const fileInput = $('draftFileInput');
      dropzone.addEventListener('click', (event) => {
        if (event.target.closest('.folder-toggle')) return;
        if (!folderCreated || !peerReady) {
          window.WBToast(window.WBText('peer_invalid'));
          return;
        }
        if (fileInput) fileInput.click();
      });
      if (fileInput) {
        fileInput.addEventListener('change', () => {
          addLocalFiles(Array.from(fileInput.files || []));
          fileInput.value = '';
        });
      }
    }

    // ESC 关闭弹窗，草稿状态保留
    document.addEventListener('keydown', (event) => {
      if (folderOpen && event.key === 'Escape') setFolderOpen(false);
    });
  }

  function handleDrop(event) {
    if (!roomId || dead) {
      // 房间刚被回收：后台自愈重建，提示用户稍后重拖（本次拖入的文件随旧房间已失效）
      reviveRoom();
      window.WBToast(window.WBText('toast_reviving'));
      return;
    }
    // 必须先输入对方存在的 6 位码、生成文件夹后，才允许放入待发文件
    if (!folderCreated || !peerReady) {
      window.WBToast(window.WBText('peer_invalid'));
      return;
    }
    if (!event.dataTransfer) return;
    // 转发：从「收到的文件」拖来的条目
    const forward = event.dataTransfer.getData('application/x-feed-forward');
    if (forward) {
      try {
        const f = JSON.parse(forward);
        playSnap(f.name, f.size);
        addDraft({ kind: 'forward', name: f.name, size: f.size, mime: f.mime, room: f.room, fileId: f.fileId });
      } catch (_) {}
      return;
    }
    // 本地文件：进待发文件夹（不再直接上传进自己房间）
    addLocalFiles(Array.from(event.dataTransfer.files || []));
  }

  // 本地文件入队：拖拽与点击选择共用
  function addLocalFiles(files) {
    files.forEach((file, index) => {
      setTimeout(() => playSnap(file.name, file.size), index * 130);
      addDraft({ kind: 'local', file, name: file.name, size: file.size, mime: file.type || 'application/octet-stream' });
    });
  }

  /* ---------------- 初始化 ---------------- */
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
      $('roomCode').textContent = roomId;
      const navShortcut = $('navShortcut');
      if (navShortcut) navShortcut.href = api('/shortcut.html') + '&room=' + encodeURIComponent(roomId);
      $('liveText').textContent = window.WBText('live_online');
      $('streamPanel').classList.remove('dead');
      $('emptyState').querySelector('p').textContent = window.WBText('empty_title');
      render([]);
      if (!folderGlass && window.WBFolderGlass) {
        folderGlass = window.WBFolderGlass.mount($('folderToggle'));
        if (!panelGlass) panelGlass = window.WBFolderGlass.mountPanel($('fmGlass'));
        if (panelGlass) panelGlass.setActive(false);
      }
      clearFolder();
      writePeerCode('');
      paintGrid('');
      const status = $('peerStatus');
      if (status) { status.className = 'peer-status'; status.textContent = ''; }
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
    const link = location.origin + '/u/' + roomId + '?sharecode=' + encodeURIComponent(sharecode);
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
  let dragWatchdog = 0;
  const hasFiles = (event) => Array.from((event.dataTransfer && event.dataTransfer.types) || []).includes('Files');
  // event.target 可能是 window/document，contains 只接受 Node，必须先判断类型
  const inZone = (target) => !!(target && target.nodeType && $('draftDropzone') && $('draftDropzone').contains(target));
  // 兜底：无论 drop / dragend 是否触发，一段时间没有拖拽动作就强制收起遮罩
  const hideOverlay = () => {
    clearTimeout(dragWatchdog);
    dragDepth = 0;
    overlay.classList.remove('show');
    const zone = $('draftDropzone');
    if (zone) zone.classList.remove('drag-over');
  };
  const armWatchdog = () => {
    clearTimeout(dragWatchdog);
    dragWatchdog = setTimeout(hideOverlay, 1200);
  };

  window.addEventListener('dragenter', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    armWatchdog();
    // 拖到浅色卡片区时只高亮卡片，不用全屏遮罩盖住它
    if (inZone(event.target)) {
      hideOverlay();
      return;
    }
    dragDepth += 1;
    overlay.classList.add('show');
  });
  window.addEventListener('dragover', (event) => {
    if (hasFiles(event)) event.preventDefault();
    armWatchdog();
    if (inZone(event.target)) hideOverlay();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) hideOverlay();
  });
  // dragend 在拖拽被取消（拖出窗口松手）时也会触发，必须兜底清理
  window.addEventListener('dragend', hideOverlay);
  window.addEventListener('drop', async (event) => {
    // 无条件先收起遮罩，任何提前 return 都不能让遮罩卡住
    hideOverlay();
    const panel = folderPanel();
    if (panel && event.target && event.target.nodeType && panel.contains(event.target)) return;
    if (!hasFiles(event) && !event.dataTransfer.getData('application/x-feed-forward')) return;
    event.preventDefault();
    handleDrop(event);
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

  bindSendUI();
  init();
})();
