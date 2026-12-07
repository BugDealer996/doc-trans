(function () {
  const zh = (navigator.language || '').toLowerCase().startsWith('zh');
  const lang = zh ? 'zh' : 'en';
  document.documentElement.lang = zh ? 'zh-CN' : 'en';
  window.WBLang = lang;

  const dict = {
    zh: {
      title_desktop: '投喂 · 扫码即传',
      title_upload: '丢文件进来 · 投喂',
      brand: '投喂',
      kicker: 'SCAN · DROP · GONE',
      send_kicker: 'SEND A FILE',
      hero_a: '扫一下，',
      hero_b: '文件就到了。',
      lede: '扫码传文件，关页即消失。没有任何多余步骤。',
      upload_title: '把文件丢进来',
      upload_title_a: '把文件',
      upload_title_b: '丢进来。',
      overlay_drop: '松手，文件就进来了',
      desktop_drop_hint: '也可以把文件直接拖到这个页面',
      mock_title: 'ROOM',
      feature1_title: '任意格式',
      feature1_text: '文档、图片、视频、压缩包，都能传。',
      feature2_title: '关页即销毁',
      feature2_text: '房间关闭后，文件立即清除。',
      feature3_title: '扫码即传',
      feature3_text: '无需登录，扫完就能传。',
      received_kicker: 'INBOX',
      received_title: '收到的文件。',
      received_sub: '挑一个下载，或者全部带走。',
      footer_left: '投喂 · 临时文件中转',
      footer_right: '免费 · 无需登录 · 不留存',
      live_creating: '生成房间中',
      live_online: '房间在线',
      live_dead: '房间已销毁',
      live_failed: '创建失败',
      live_connected: '已连接',
      prompt_copy: '复制这个链接：',
      destroy: '销毁房间',
      room_label: '房间号',
      copy: '复制链接',
      copied: '已复制',
      qr_hint: '仅此设备有效 · 关闭页面即销毁',
      inbox_title: '收到的文件',
      download_all: '全部下载',
      empty_title: '还没有文件',
      empty_hint: '扫码就能传，任何格式都可以',
      foot: '临时中转 · 不登录 · 不留存',
      toast_one: '收到一个新文件',
      toast_many: '收到 {n} 个新文件',
      toast_copied: '链接已复制',
      toast_create_fail: '房间创建失败，请刷新重试',
      toast_dead: '房间已销毁，请刷新重新开始',
      confirm_destroy: '销毁这个房间？里面的文件会立即删除。',
      toast_removed: '已移除 {name}',
      toast_downloading: '正在下载 {n} 个文件',
      download: '下载',
      delete: '删除',
      expired_title: '房间已经消失了',
      expired_text: '对方可能关上了网页。请重新打开并扫新的二维码。',
      send_lede: '传到房间 {room}',
      drop_title: '点击选择文件',
      drop_hint: '也可以拖到这里',
      drop_aria: '选择文件',
      camera: '拍照上传',
      ledger: '任意格式 · 最大 1 GB · 关页即消失',
      toast_existing: '这个房间已有文件',
      q_done: '已送达',
      q_fail: '上传失败 · 点击重试',
      q_network: '网络中断 · 点击重试',
      q_timeout: '超时 · 点击重试',
      toast_delivered: '文件已送达',
      pending: '待发送',
      note_placeholder: '留句话（可选）',
      send: '发送',
      send_count: '· {n} 个文件',
    },
    en: {
      title_desktop: 'Feed · Scan to send',
      title_upload: 'Drop a file · Feed',
      brand: 'Feed',
      kicker: 'SCAN · DROP · GONE',
      send_kicker: 'SEND A FILE',
      hero_a: 'Scan once.',
      hero_b: 'Files arrive.',
      lede: 'Scan to send. Close the page and it is all gone. Nothing else to it.',
      upload_title: 'Drop a file here',
      upload_title_a: 'Drop a',
      upload_title_b: 'file here.',
      overlay_drop: 'Let go to send',
      desktop_drop_hint: 'or drag files anywhere onto this page',
      mock_title: 'ROOM',
      feature1_title: 'Any file type',
      feature1_text: 'Documents, photos, videos, archives — all welcome.',
      feature2_title: 'Gone when you leave',
      feature2_text: 'Close the room and every file is erased.',
      feature3_title: 'Scan and drop',
      feature3_text: 'No sign-in. Just scan, then send.',
      received_kicker: 'INBOX',
      received_title: 'Files received.',
      received_sub: 'Pick one, or take them all.',
      footer_left: 'Feed · temporary file transfer',
      footer_right: 'Free · no sign-in · no history',
      live_creating: 'Creating room',
      live_online: 'Room live',
      live_dead: 'Room closed',
      live_failed: 'Failed',
      live_connected: 'Connected',
      prompt_copy: 'Copy this link:',
      destroy: 'Close room',
      room_label: 'Room',
      copy: 'Copy link',
      copied: 'Copied',
      qr_hint: 'This device only · gone when you leave',
      inbox_title: 'Files received',
      download_all: 'Download all',
      empty_title: 'Nothing here yet',
      empty_hint: 'Scan the code to send any file type',
      foot: 'Temporary · no sign-in · no history',
      toast_one: 'New file received',
      toast_many: '{n} new files received',
      toast_copied: 'Link copied',
      toast_create_fail: 'Could not create room. Please refresh.',
      toast_dead: 'Room closed. Refresh to start again.',
      confirm_destroy: 'Close this room? All files in it will be deleted.',
      toast_removed: 'Removed {name}',
      toast_downloading: 'Downloading {n} files',
      download: 'Download',
      delete: 'Delete',
      expired_title: 'This room has disappeared',
      expired_text: 'The other side may have closed the page. Reopen it and scan a new code.',
      send_lede: 'Sending to room {room}',
      drop_title: 'Choose files',
      drop_hint: 'or drag them here',
      drop_aria: 'Choose files',
      camera: 'Take photo',
      ledger: 'Any format · up to 1 GB · gone when you leave',
      toast_existing: 'This room already has files',
      q_done: 'Delivered',
      q_fail: 'Upload failed · tap to retry',
      q_network: 'Network error · tap to retry',
      q_timeout: 'Timeout · tap to retry',
      toast_delivered: 'File delivered',
      pending: 'Ready',
      note_placeholder: 'Add a note (optional)',
      send: 'Send',
      send_count: '· {n} files',
    },
  };

  window.WBText = function (key, vars) {
    let text = (dict[lang] && dict[lang][key]) || dict.en[key] || key;
    if (vars) {
      Object.keys(vars).forEach((name) => {
        text = text.replace(new RegExp('\\{' + name + '\\}', 'g'), String(vars[name]));
      });
    }
    return text;
  };

  function apply() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = window.WBText(el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
      el.setAttribute('aria-label', window.WBText(el.getAttribute('data-i18n-aria')));
    });
    const titleKey = document.body.getAttribute('data-title');
    if (titleKey) document.title = window.WBText(titleKey);
    document.documentElement.setAttribute('data-i18n-ready', '1');
  }

  window.WBApplyI18n = apply;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();
})();
