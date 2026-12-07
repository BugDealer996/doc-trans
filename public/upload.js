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

  // 玻璃气泡场：真实照片球面折射纹理 + 浮力/阻尼/磁吸/碰撞物理引擎
  const field = $('bubbleField');
  let bubbles = null;
  try {
    if (window.WBBubbles) {
      bubbles = window.WBBubbles.create(field, {
        originEl: $('uploadCore'),
        refractCanvas: $('refractCanvas'),
        minSize: 18,
        maxSize: 62,
        max: 70,
        top: 8,
        yShift: 96,
        clusterTop: true,
      });
    }
  } catch (err) {
    console.warn('bubble field disabled:', err);
    bubbles = null;
    const canvas = $('refractCanvas');
    if (canvas) canvas.hidden = true;
  }
  if (bubbles) bubbles.seed(12);

  let swipeAt = 0;
  let touchY = null;
  let swipeStart = null;
  let entered = false;
  const main = $('uploadMain');
  const cue = $('swipeCue');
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
  function enterStage() {
    if (entered) return;
    entered = true;
    main.classList.remove('stage-intro');
    main.classList.add('stage-ready');
    // 转场后气泡从圆圈成批涌出，越过中上部磁吸区后在顶端聚成漏斗云团
    if (bubbles) bubbles.burst(9, 58);
    setTimeout(() => applySwipeText(0), 420);
  }
  cue.addEventListener('click', enterStage);
  main.addEventListener('touchstart', (event) => {
    touchY = event.touches[0] && event.touches[0].clientY;
    swipeStart = touchY;
  }, { passive: true });
  main.addEventListener('touchmove', (event) => {
    const y = event.touches[0] && event.touches[0].clientY;
    if (!entered && swipeStart !== null) applySwipeText((swipeStart - y) / 150);
    if (touchY !== null && y < touchY - 24) enterStage();
    if (entered && Date.now() - swipeAt > 180) {
      swipeAt = Date.now();
      if (bubbles) bubbles.burst(3, 44);
    }
    touchY = y;
  }, { passive: true });
  main.addEventListener('touchend', () => {
    touchY = null;
    if (!entered) { swipeStart = null; applySwipeText(0); }
  }, { passive: true });
  main.addEventListener('wheel', (event) => {
    if (event.deltaY < -10) enterStage();
    if (entered && Date.now() - swipeAt > 180) {
      swipeAt = Date.now();
      if (bubbles) bubbles.burst(3, 44);
    }
  }, { passive: true });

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
    if (window.WBMotion) window.WBMotion.enterQueue(li);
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
        if (bubbles) bubbles.burst(4, 32);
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
