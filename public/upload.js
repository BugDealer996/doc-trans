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
    document.querySelector('.upload-top .live-pill').classList.add('dead');
    document.querySelector('.upload-top .live-pill span')?.remove();
  }

  if (!roomId) return showExpired();

  fetch(api(`/api/rooms/${roomId}`), { cache: 'no-store' })
    .then((res) => { if (!res.ok) throw new Error('gone'); return res.json(); })
    .then((data) => {
      $('roomTag').textContent = roomId.toUpperCase().replace(/(.{4})/g, '$1 ').trim();
      if (data.count > 0) window.WBToast('这个房间已经有文件了');
    })
    .catch(showExpired);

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
    state.textContent = '0%';

    top.append(icon, name, state);

    const track = document.createElement('div');
    track.className = 'track';
    const bar = document.createElement('i');
    track.appendChild(bar);

    li.append(top, track);
    $('queue').prepend(li);
    return { li, state, bar };
  }

  function send(file, item) {
    const form = new FormData();
    form.append('files', file, file.name);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', api(`/api/rooms/${roomId}/upload`));

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
      item.bar.style.width = pct + '%';
      item.state.textContent = pct + '%';
    };

    xhr.onload = () => {
      if (xhr.status === 200) {
        item.li.className = 'done';
        item.bar.style.width = '100%';
        item.state.textContent = '已送达';
        window.WBConfetti();
        window.WBToast('文件已送达');
      } else {
        fail('上传失败 · 点击重试');
      }
    };

    xhr.onerror = () => fail('网络中断 · 点击重试');
    xhr.ontimeout = () => fail('超时 · 点击重试');
    xhr.timeout = 15 * 60 * 1000;
    xhr.send(form);

    function fail(message) {
      item.li.className = 'fail';
      item.state.textContent = message;
      item.state.onclick = () => {
        item.li.className = '';
        item.bar.style.width = '0%';
        item.state.textContent = '0%';
        item.state.onclick = null;
        send(file, item);
      };
    }
  }

  function enqueue(files) {
    Array.from(files || []).forEach((file) => {
      const item = makeItem(file);
      send(file, item);
    });
  }

  const fileInput = $('fileInput');
  const drop = $('dropZone');

  drop.addEventListener('click', (event) => {
    if (event.target === fileInput) return;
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
})();
