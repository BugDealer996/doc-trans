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
    const colors = ['#1d4ed8', '#3b82f6', '#60a5fa', '#93c5fd'];
    for (let i = 0; i < 12; i += 1) {
      const piece = document.createElement('i');
      piece.className = 'confetti';
      piece.style.left = (40 + Math.random() * 20) + '%';
      piece.style.top = (32 + Math.random() * 14) + '%';
      piece.style.background = colors[i % colors.length];
      piece.style.setProperty('--dx', Math.round(Math.random() * 180 - 90) + 'px');
      piece.style.setProperty('--dur', (0.7 + Math.random() * 0.4).toFixed(2) + 's');
      piece.style.animationDelay = (Math.random() * 0.1).toFixed(2) + 's';
      layer.appendChild(piece);
      setTimeout(() => piece.remove(), 1300);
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
