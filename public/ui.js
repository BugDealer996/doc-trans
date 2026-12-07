(function () {
  const toastEl = document.getElementById('toast');
  let toastTimer;

  window.WBToast = function (message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  };

  // 礼花用真实重力 + 水平阻尼 + 旋转，而不是匀速关键帧
  window.WBConfetti = function () {
    const layer = document.getElementById('confettiLayer');
    if (!layer || (window.WBMotion && window.WBMotion.reduce)) return;
    const colors = ['#1d4ed8', '#3b82f6', '#60a5fa', '#93c5fd'];
    const pieces = [];
    for (let i = 0; i < 12; i += 1) {
      const piece = document.createElement('i');
      piece.className = 'confetti';
      const x = window.innerWidth * (0.4 + Math.random() * 0.2);
      const y = window.innerHeight * (0.3 + Math.random() * 0.1);
      piece.style.left = x + 'px';
      piece.style.top = y + 'px';
      piece.style.background = colors[i % colors.length];
      layer.appendChild(piece);
      pieces.push({
        el: piece,
        x, y,
        vx: (Math.random() - 0.5) * 460,
        vy: -180 - Math.random() * 220,
        spin: (Math.random() - 0.5) * 720,
        age: 0,
        life: 1.1 + Math.random() * 0.5,
      });
    }
    let last = performance.now();
    function frame(now) {
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      let alive = false;
      pieces.forEach((p) => {
        p.age += dt;
        if (p.age >= p.life) { p.el.remove(); return; }
        alive = true;
        p.vy += 980 * dt;          // 重力
        p.vx *= Math.pow(0.12, dt); // 空气阻尼
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const fade = Math.max(0, 1 - p.age / p.life);
        p.el.style.transform = `translate3d(${(p.x - parseFloat(p.el.style.left)).toFixed(1)}px,${(p.y - parseFloat(p.el.style.top)).toFixed(1)}px,0) rotate(${(p.spin * p.age).toFixed(0)}deg)`;
        p.el.style.opacity = fade.toFixed(2);
      });
      if (alive) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  };

  window.WBFormatSize = function (bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  };

  window.WBKind = function (name) {
    const ext = String(name || '').split('.').pop().toLowerCase();
    // 统一蓝色系：所有类型图标共用同一套配色，仅用文字标签区分类型
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'svg', 'bmp'].includes(ext)) return { label: 'IMG', cls: '' };
    if (['mp4', 'mov', 'webm', 'avi', 'mkv'].includes(ext)) return { label: 'VID', cls: '' };
    if (['mp3', 'wav', 'm4a', 'flac', 'aac'].includes(ext)) return { label: 'AUD', cls: '' };
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return { label: 'ZIP', cls: '' };
    if (ext === 'pdf') return { label: 'PDF', cls: '' };
    if (['doc', 'docx', 'txt', 'md', 'rtf', 'pages'].includes(ext)) return { label: 'DOC', cls: '' };
    if (['xls', 'xlsx', 'csv', 'numbers'].includes(ext)) return { label: 'XLS', cls: '' };
    if (['ppt', 'pptx', 'key'].includes(ext)) return { label: 'PPT', cls: '' };
    return { label: (ext || 'FILE').slice(0, 4).toUpperCase(), cls: '' };
  };
})();
