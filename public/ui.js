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

  window.WBConfetti = function () {
    const layer = document.getElementById('confettiLayer');
    if (!layer) return;
    const colors = ['#2563eb', '#60a5fa', '#8b5cf6', '#38bdf8', '#fbbf24'];
    for (let i = 0; i < 18; i += 1) {
      const piece = document.createElement('i');
      piece.className = 'confetti';
      piece.style.left = (34 + Math.random() * 32) + '%';
      piece.style.top = (26 + Math.random() * 20) + '%';
      piece.style.background = colors[i % colors.length];
      piece.style.setProperty('--dx', Math.round(Math.random() * 260 - 130) + 'px');
      piece.style.setProperty('--dur', (0.9 + Math.random() * 0.6).toFixed(2) + 's');
      piece.style.animationDelay = (Math.random() * 0.12).toFixed(2) + 's';
      layer.appendChild(piece);
      setTimeout(() => piece.remove(), 1900);
    }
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
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'svg', 'bmp'].includes(ext)) return { label: 'IMG', cls: 'pink' };
    if (['mp4', 'mov', 'webm', 'avi', 'mkv'].includes(ext)) return { label: 'VID', cls: 'violet' };
    if (['mp3', 'wav', 'm4a', 'flac', 'aac'].includes(ext)) return { label: 'AUD', cls: 'amber' };
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return { label: 'ZIP', cls: 'green' };
    if (ext === 'pdf') return { label: 'PDF', cls: 'pink' };
    if (['doc', 'docx', 'txt', 'md', 'rtf', 'pages'].includes(ext)) return { label: 'DOC', cls: '' };
    if (['xls', 'xlsx', 'csv', 'numbers'].includes(ext)) return { label: 'XLS', cls: 'green' };
    if (['ppt', 'pptx', 'key'].includes(ext)) return { label: 'PPT', cls: 'amber' };
    return { label: (ext || 'FILE').slice(0, 4).toUpperCase(), cls: '' };
  };
})();
