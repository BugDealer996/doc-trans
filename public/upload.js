(function () {
  const $ = (id) => document.getElementById(id);
  const match = location.pathname.match(/\/u\/([A-Za-z0-9_-]+)\/?$/);
  const roomId = match ? match[1] : null;
  const rawCode = new URLSearchParams(location.search).get('sharecode') || '';
  const sharecode = /^[A-Za-z0-9_-]{1,64}$/.test(rawCode) ? rawCode : '';
  const api = (url) => url + (sharecode ? (url.includes('?') ? '&' : '?') + 'sharecode=' + encodeURIComponent(sharecode) : '');

  function showExpired() {
    $('uploadMain').hidden = true;
    $('expired').hidden = false;
    document.querySelector('.topbar .status').classList.add('dead');
    document.querySelector('.topbar .status span').textContent = window.WBText('live_dead');
  }

  if (!roomId) return showExpired();

  fetch(api(`/api/rooms/${roomId}`), { cache: 'no-store' })
    .then((res) => { if (!res.ok) throw new Error('gone'); return res.json(); })
    .then((data) => {
      if (data.count > 0) window.WBToast(window.WBText('toast_existing'));
    })
    .catch(showExpired);

  const uploader = $('uploadCore');
  const ring = $('ringProgress');
  const progress = new Map();
  let active = 0;
  let failures = 0;
  const pending = [];

  function updateRing() {
    let sum = 0;
    progress.forEach((value) => { sum += value; });
    const avg = progress.size ? sum / progress.size : 0;
    ring.style.strokeDashoffset = (276.46 * (1 - avg / 100)).toFixed(2);
  }

  function updateSendBar() {
    const count = pending.length;
    $('sendBar').hidden = count === 0;
    $('sendCount').textContent = count ? window.WBText('send_count', { n: count }) : '';
    $('folderCount').textContent = count;
    $('folder').hidden = count === 0 && $('queue').children.length === 0;
  }

  // 文件被投入文件夹的动画
  function flyIntoFolder(file, done) {
    const folder = $('folder');
    const from = $('uploadCore').getBoundingClientRect();
    const chip = document.createElement('div');
    chip.className = 'fly-chip';
    chip.textContent = file.name;
    chip.style.left = from.left + from.width / 2 - 60 + 'px';
    chip.style.top = from.top + from.height / 2 + 'px';
    $('flyLayer').appendChild(chip);
    const target = folder.hidden ? $('dropZone').getBoundingClientRect() : folder.getBoundingClientRect();
    const fx = target.left + target.width / 2 - (from.left + from.width / 2);
    const fy = target.top + target.height / 2 - (from.top + from.height / 2);
    chip.style.setProperty('--fx', fx + 'px');
    chip.style.setProperty('--fy', fy + 'px');
    requestAnimationFrame(() => chip.classList.add('fly'));
    setTimeout(() => {
      chip.remove();
      folder.classList.remove('bump');
      $('folderCount').classList.remove('pop');
      void folder.offsetWidth;
      folder.classList.add('bump');
      $('folderCount').classList.add('pop');
      done();
    }, 660);
  }

  function settle(ok) {
    active -= 1;
    if (!ok) failures += 1;
    if (active > 0) return;
    if (failures === 0) {
      uploader.classList.add('done');
      if (navigator.vibrate) navigator.vibrate(20);
      setTimeout(() => {
        uploader.classList.remove('done');
        progress.clear();
        updateRing();
      }, 1400);
    } else {
      progress.clear();
      updateRing();
    }
    failures = 0;
  }

  function makeItem(file) {
    const li = document.createElement('li');

    const top = document.createElement('div');
    top.className = 'q-top';
    const kind = window.WBKind(file.name);
    const icon = document.createElement('div');
    icon.className = 'q-icon' + (kind.cls ? ' ' + kind.cls : '');
    icon.textContent = kind.label;
    const name = document.createElement('div');
    name.className = 'q-name';
    name.textContent = file.name;
    name.title = file.name + ' · ' + window.WBFormatSize(file.size);
    const state = document.createElement('div');
    state.className = 'q-state';
    state.textContent = window.WBText('pending');
    top.append(icon, name, state);

    const note = document.createElement('input');
    note.className = 'q-note';
    note.type = 'text';
    note.maxLength = 200;
    note.placeholder = window.WBText('note_placeholder');
    note.setAttribute('aria-label', window.WBText('note_placeholder'));
    note.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); sendPending(); }
    });

    const track = document.createElement('div');
    track.className = 'track';
    const bar = document.createElement('i');
    track.appendChild(bar);

    li.append(top, note, track);
    $('queue').prepend(li);
    enableCardDrag(li);
    return { li, state, bar, note };
  }

  function send(entry) {
    const { file, item } = entry;
    active += 1;
    uploader.classList.remove('done');
    item.li.className = 'sending';
    item.note.disabled = true;
    item.state.textContent = '0%';

    const form = new FormData();
    form.append('files', file, file.name);
    form.append('message', item.note.value.trim());

    const xhr = new XMLHttpRequest();
    xhr.open('POST', api(`/api/rooms/${roomId}/upload`));

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
      item.bar.style.width = pct + '%';
      item.state.textContent = pct + '%';
      progress.set(item, pct);
      updateRing();
    };

    xhr.onload = () => {
      if (xhr.status === 200) {
        item.li.className = 'done';
        item.bar.style.width = '100%';
        item.state.textContent = window.WBText('q_done');
        progress.set(item, 100);
        updateRing();
        window.WBConfetti();
        window.WBToast(window.WBText('toast_delivered'));
        settle(true);
      } else {
        fail(window.WBText('q_fail'));
      }
    };

    xhr.onerror = () => fail(window.WBText('q_network'));
    xhr.ontimeout = () => fail(window.WBText('q_timeout'));
    xhr.timeout = 15 * 60 * 1000;
    xhr.send(form);

    function fail(message) {
      item.li.className = 'fail';
      item.state.textContent = message;
      settle(false);
      item.state.onclick = () => {
        item.state.onclick = null;
        item.li.className = 'sending';
        item.note.disabled = true;
        send(entry);
      };
    }
  }

  function sendPending() {
    if (!pending.length) return;
    const batch = pending.splice(0);
    updateSendBar();
    batch.forEach(send);
  }

  function enqueue(files) {
    Array.from(files || []).forEach((file, index) => {
      flyIntoFolder(file, () => {
        const item = makeItem(file);
        pending.push({ file, item });
        updateSendBar();
      });
    });
  }

  // 触摸拖拽：卡片跟随手指，靠近投放区时吸附高亮
  function enableCardDrag(li) {
    let startY = 0, startX = 0, dx = 0, dy = 0, dragging = false;
    const threshold = 8;
    li.addEventListener('pointerdown', (e) => {
      if (e.target.closest('input, button, a')) return;
      if (li.classList.contains('sending')) return;
      dragging = true;
      startY = e.clientY; startX = e.clientX; dx = 0; dy = 0;
      li.setPointerCapture(e.pointerId);
    });
    li.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dx = e.clientX - startX; dy = e.clientY - startY;
      if (Math.abs(dy) < threshold && Math.abs(dx) < threshold) return;
      li.classList.add('dragging');
      li.style.transform = `translate(${dx}px, ${dy}px)`;
      const box = drop.getBoundingClientRect();
      const near = e.clientY < box.bottom + 60;
      drop.classList.toggle('snap', near);
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      li.classList.remove('dragging');
      li.style.transform = '';
      drop.classList.remove('snap');
    };
    li.addEventListener('pointerup', end);
    li.addEventListener('pointercancel', end);
  }

  const fileInput = $('fileInput');
  const drop = $('dropZone');

  drop.addEventListener('click', (event) => {
    if (event.target.closest('button, input')) return;
    fileInput.click();
  });
  drop.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fileInput.click();
    }
  });
  drop.addEventListener('dragover', (event) => {
    event.preventDefault();
    drop.classList.add('dragging');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragging'));
  drop.addEventListener('drop', (event) => {
    event.preventDefault();
    drop.classList.remove('dragging');
    if (event.dataTransfer && event.dataTransfer.files.length) enqueue(event.dataTransfer.files);
  });
  fileInput.addEventListener('change', () => {
    enqueue(fileInput.files);
    fileInput.value = '';
  });

  $('cameraBtn').addEventListener('click', () => $('cameraInput').click());
  $('cameraInput').addEventListener('change', () => {
    enqueue($('cameraInput').files);
    $('cameraInput').value = '';
  });
  $('sendBtn').addEventListener('click', sendPending);

  $('folderHead').addEventListener('click', () => {
    const folder = $('folder');
    const open = folder.classList.toggle('open');
    $('folderBody').hidden = !open;
    $('folderHead').setAttribute('aria-expanded', String(open));
  });
})();
