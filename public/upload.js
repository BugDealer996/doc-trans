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

  // 用户要求：不要任何气泡场，画面只保留中间一个玻璃球（加号上传入口）
  const canvas = $('refractCanvas');
  if (canvas) canvas.hidden = true;
  const field = $('bubbleField');
  if (field) field.hidden = true;

  let entered = false;
  const main = $('uploadMain');
  const cue = $('swipeCue');
  const introEl = $('intro');
  const introApi = window.WBIntro;
  function applySwipeText(progress) {
    const g = Math.max(0, Math.min(1, progress));
    const title = document.querySelector('.drop-zone h1');
    const hint = document.querySelector('.swipe-hint');
    if (title) {
      title.style.transform = 'translateY(' + (-10 * g).toFixed(1) + 'px) scale(' + (1 + 0.07 * g).toFixed(3) + ')';
      title.style.color = 'rgb(' + Math.round(31 + 7 * g) + ',' + Math.round(42 + 52 * g) + ',' + Math.round(68 + 156 * g) + ')';
    }
    if (hint) hint.style.opacity = String(1 - 0.55 * g);
  }
  // 点加号选完文件后，淡出开场、露出上传界面；全程无气泡
  function enterStage() {
    if (entered) return;
    entered = true;
    // 保留 shader 球与其纹理文案（字在玻璃下方被折射），只关掉手势
    if (introApi) {
      if (introApi.setEnabled) introApi.setEnabled(false);
    }
    document.body.classList.add('intro-as-bg');
    main.classList.remove('stage-intro');
    main.classList.add('stage-ready');
    setTimeout(() => applySwipeText(0), 420);
  }
  window.addEventListener('wabi:enter', enterStage);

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
    const remaining = $('queue').querySelectorAll('li:not(.removing)').length;
    $('folder').hidden = count === 0 && remaining === 0;
  }

  // 一批文件同时落入时合并成一次冲击，避免连续弹跳看起来像抖动
  let impactTimer = null;
  function scheduleImpact() {
    if (impactTimer) return;
    impactTimer = setTimeout(() => {
      impactTimer = null;
      if (window.WBMotion) {
        window.WBMotion.impact($('folder'));
        window.WBMotion.pop($('folderCount'));
      }
    }, 90);
  }

  // 文件被投入文件夹：用真实重力抛物线 + 阻尼落点，不再用生硬的关键帧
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
    const to = {
      x: target.left + target.width / 2 - (from.left + from.width / 2),
      y: target.top + target.height / 2 - (from.top + from.height / 2),
    };
    const land = () => {
      scheduleImpact();
      done();
    };
    if (window.WBMotion) window.WBMotion.fly(chip, { x: 0, y: 0 }, to, land);
    else {
      chip.style.transform = `translate(${to.x}px,${to.y}px)`;
      setTimeout(() => { chip.remove(); land(); }, 660);
    }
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

    // 滑动删除的底层：红色删除区，左滑卡片后露出
    const actions = document.createElement('div');
    actions.className = 'q-actions';
    const delBtn = document.createElement('button');
    delBtn.className = 'q-del';
    delBtn.type = 'button';
    delBtn.setAttribute('aria-label', window.WBText('delete'));
    delBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M9 7V5h6v2m-8 0 1 12h8l1-12"/><path d="M10 11v5m4-5v5"/></svg>';
    actions.appendChild(delBtn);

    // 前景：可横向滑动的玻璃卡片
    const fg = document.createElement('div');
    fg.className = 'q-fg';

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

    fg.append(top, note, track);
    li.append(actions, fg);
    $('queue').prepend(li);
    if (window.WBMotion) window.WBMotion.enterQueue(li);
    enableSwipeDelete(li, fg, delBtn, file);
    return { li, fg, state, bar, note };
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
    const list = Array.from(files || []);
    if (!list.length) return;
    // 先让收件夹出现，第一个文件也能准确飞进文件夹
    $('folder').hidden = false;
    list.forEach((file, index) => {
      flyIntoFolder(file, () => {
        const item = makeItem(file);
        pending.push({ file, item });
        updateSendBar();
      });
    });
  }

  // 滑动删除：左滑露出红色删除区，松手超过阈值即移除该文件（并同步待发队列）
  const SWIPE_OPEN = 76;   // 完全露出删除按钮的位移
  const SWIPE_COMMIT = 46; // 松手后触发删除的位移阈值
  function enableSwipeDelete(li, fg, delBtn, file) {
    let startX = 0, startY = 0, dx = 0, dy = 0;
    let dragging = false, horizontal = false, decided = false;
    let opened = false;

    function translate(x) {
      fg.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
    }
    function setOpen(open) {
      opened = open;
      fg.style.transition = 'transform .24s cubic-bezier(.22,.9,.24,1)';
      translate(open ? -SWIPE_OPEN : 0);
    }

    li.addEventListener('pointerdown', (e) => {
      if (e.target.closest('input, button, a')) return;
      if (li.classList.contains('sending')) return; // 发送中的文件不允许滑删
      dragging = true; decided = false; horizontal = false;
      startX = e.clientX; startY = e.clientY; dx = 0; dy = 0;
      fg.style.transition = 'none';
      try { li.setPointerCapture(e.pointerId); } catch (_) {}
    });

    li.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dx = e.clientX - startX; dy = e.clientY - startY;
      if (!decided) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        decided = true;
        horizontal = Math.abs(dx) > Math.abs(dy);
      }
      if (!horizontal) return; // 纵向手势交还给页面滚动
      e.preventDefault();
      const base = opened ? -SWIPE_OPEN : 0;
      let x = base + dx;
      if (x > 0) x = x * 0.25;                              // 右滑有阻尼
      if (x < -SWIPE_OPEN - 40) x = -SWIPE_OPEN - 40;        // 左滑上限
      translate(x);
    });

    function end() {
      if (!dragging) return;
      dragging = false;
      const base = opened ? -SWIPE_OPEN : 0;
      const finalX = base + dx;
      if (horizontal && finalX <= -SWIPE_COMMIT) {
        removeFile(file);
      } else {
        setOpen(finalX <= -SWIPE_COMMIT * 0.5);
      }
    }
    li.addEventListener('pointerup', end);
    li.addEventListener('pointercancel', end);

    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeFile(file);
    });
  }

  // 从待发队列移除文件：同步 pending 数组、计数与界面
  function removeFile(file) {
    const idx = pending.findIndex((p) => p.file === file);
    if (idx < 0) return;
    const [entry] = pending.splice(idx, 1);
    const li = entry.item.li;
    li.classList.add('removing');
    setTimeout(() => li.remove(), 240);
    updateSendBar();
    window.WBToast(window.WBText('toast_removed', { name: file.name }));
    if (navigator.vibrate) navigator.vibrate(12);
  }

  const fileInput = $('fileInput');
  const drop = $('dropZone');

  // 中间玻璃球里的加号就是上传入口：点它直接选文件
  const lensPlus = $('lensPlus');
  if (lensPlus) lensPlus.addEventListener('click', (event) => {
    event.stopPropagation();
    fileInput.click();
  });

  // 微信/企业微信内置浏览器里 file input 经常被拦截，给出可操作的提示
  // i18n 会在 DOMContentLoaded 统一写入 data-i18n 文案，所以提示要排在它之后
  if (/MicroMessenger|WeChat/i.test(navigator.userAgent)) {
    document.addEventListener('DOMContentLoaded', () => {
      $('sourceHint').textContent = window.WBText('wechat_hint');
    });
  }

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
    if (fileInput.files && fileInput.files.length) enterStage();
    enqueue(fileInput.files);
    fileInput.value = '';
  });

  $('sendBtn').addEventListener('click', sendPending);

  let folderAnimating = false;
  $('folderHead').addEventListener('click', () => {
    if (folderAnimating) return;
    const folder = $('folder');
    const open = !folder.classList.contains('open');
    folderAnimating = true;
    folder.classList.toggle('open', open);
    $('folderHead').setAttribute('aria-expanded', String(open));
    const finish = () => { folderAnimating = false; };
    if (window.WBMotion) window.WBMotion.reveal($('folderBody'), open, finish);
    else { $('folderBody').hidden = !open; finish(); }
  });
})();
