(function () {
  const dict = {
    zh: {
      brand: 'Feed',
      'nav.why': '功能', 'nav.live': '演示', 'nav.use': '使用', 'nav.faq': '问答', 'nav.github': 'GitHub',
      'hero.badge': '无需安装 · 用完即走',
      'hero.title1': '扫码传文件，', 'hero.title2': '关掉就消失。',
      'hero.desc': '打开网页，立刻生成一次性二维码。手机扫码传文件，电脑端实时看到并下载；关掉页面，二维码和文件一起消失。',
      'cta.use': '立即使用', 'cta.source': '查看源码',
      'hero.note': '无需注册 · 不留云端 · 手机直接扫',
      'mock.title': 'Feed · 工作台', 'mock.tag': '房间已就绪',
      'mock.qrTitle': '用手机扫这个码', 'mock.qrDesc': '扫码后选择文件，可附一句留言',
      'mock.file1': '旅行照片.zip', 'mock.file2': '项目说明.pdf',
      'mock.foot': '实时同步 · 关闭页面即销毁',
      'why.title': '设计到位，传得清清楚楚',
      'why.desc': '不登录、不上传云端、不留下痕迹；只在浏览器和临时服务之间完成一次中转。',
      'why.f1t': '扫码即进', 'why.f1d': '打开页面生成一次性二维码，不用注册，也不用抄房间号。',
      'why.f2t': '手机直传', 'why.f2d': '选择任意格式的文件，可附一句留言；单个文件最大 1 GB。',
      'why.f3t': '实时接收', 'why.f3d': '电脑端实时列出文件，可单个下载，也可一键打包。',
      'why.f4t': '电脑互传', 'why.f4d': '输入对方 6 位收件码，把文件拖进文件夹即可发送；房间约 10 分钟无活动自动回收。',
      'live.title': '上手试试看', 'live.desc': '下面展示真实使用时的样子。点击「立即使用」后才会生成属于你的二维码。',
      'live.c1t': '电脑端 · 打开就有码', 'live.c1d': '页面一打开就生成独立房间和二维码，无需任何设置。',
      'live.c2t': '手机端 · 选中即发送', 'live.c2d': '扫码后选择文件或拍照上传，文件会立即出现在电脑端。',
      'live.qrlabel': '一次性二维码示意', 'live.upload': '选择文件上传', 'live.download': '下载全部',
      'live.note': '静态页面仅作展示；真实二维码在在线实例中生成。',
      'start.title': '三步传完，之后啥也不留', 'start.desc': '不需要安装，不需要配置。打开、扫码、下载，然后关掉。',
      'start.s1t': '打开页面', 'start.s1d': '点击「立即使用」，进入在线实例，二维码自动生成。', 'start.s1tag': '立即使用',
      'start.s2t': '手机扫码', 'start.s2d': '用相机扫码，选择文件，还能写一句留言一起发过来。', 'start.s2tag': '手机相机',
      'start.s3t': '下载并关掉', 'start.s3d': '电脑端实时看到文件，下载后关闭页面，一切自动清除。', 'start.s3tag': '用完即关',
      'faq.title': '常见问题',
      'faq.q1': '文件会保存到云端吗？', 'faq.a1': '不会，退出后就会消失。',
      'faq.q2': '手机扫码需要登录吗？', 'faq.a2': '不需要。扫码后直接选择文件即可上传。',
      'faq.q3': '最大能传多大的文件？', 'faq.a3': '单个文件最大 1 GB，格式不限。',
      'faq.q4': '可以让多个人一起传吗？', 'faq.a4': '可以。把同一个二维码发给身边的人，他们会传到同一个房间。',
      'cta.title': '免费、开源、即刻可用', 'cta.desc': '不需要安装，不需要配置。点一下就开始。',
      'cta.note': '无需注册 · 无需安装 · MIT 开源',
      footer: 'Feed · MIT License · BugDealer996'
    },
    en: {
      brand: 'Feed',
      'nav.why': 'Features', 'nav.live': 'Demo', 'nav.use': 'Use', 'nav.faq': 'FAQ', 'nav.github': 'GitHub',
      'hero.badge': 'No install · Gone when done',
      'hero.title1': 'Send files by scan,', 'hero.title2': 'gone when you close.',
      'hero.desc': 'Open the page to get a one-time QR code. Scan it on your phone, watch files appear on your computer, and close the tab to erase everything.',
      'cta.use': 'Start using', 'cta.source': 'View source',
      'hero.note': 'No sign-up · No cloud copies · Just scan',
      'mock.title': 'Feed · Workspace', 'mock.tag': 'Room ready',
      'mock.qrTitle': 'Scan this with your phone', 'mock.qrDesc': 'Pick files after scanning, add an optional note',
      'mock.file1': 'trip-photos.zip', 'mock.file2': 'project-brief.pdf',
      'mock.foot': 'Live sync · Erased when you close',
      'why.title': 'Four steps, nothing unclear',
      'why.desc': 'No sign-in, no cloud upload, no trace. Just a short relay between your browser and a temporary service.',
      'why.f1t': 'Scan to enter', 'why.f1d': 'A one-time QR appears instantly. No sign-up, no room number to copy.',
      'why.f2t': 'Send from phone', 'why.f2d': 'Pick any file type and add a note. Up to 1 GB per file.',
      'why.f3t': 'Receive live', 'why.f3d': 'Files show up live on your computer. Download one or all.',
      'why.f4t': 'PC to PC', 'why.f4d': 'Enter a 6-digit code, drop files into the outbox to send. Rooms recycle after ~10 minutes idle.',
      'live.title': 'See it in action', 'live.desc': 'Here is how it looks. Your own QR appears after you click "Start using".',
      'live.c1t': 'Computer · Open and get a code', 'live.c1d': 'Each visit creates its own room and QR code, with zero setup.',
      'live.c2t': 'Phone · Pick and send', 'live.c2d': 'Scan, pick or capture a file, and it appears on your computer right away.',
      'live.qrlabel': 'One-time QR preview', 'live.upload': 'Choose files', 'live.download': 'Download all',
      'live.note': 'This static page is for preview only; the real QR is generated in the live instance.',
      'start.title': 'Three steps, then nothing left', 'start.desc': 'No install, no config. Open, scan, download, close.',
      'start.s1t': 'Open the page', 'start.s1d': 'Click "Start using" to open the live instance; your QR appears automatically.', 'start.s1tag': 'Start using',
      'start.s2t': 'Scan on phone', 'start.s2d': 'Scan with your camera, pick files, and add a short note.', 'start.s2tag': 'Phone camera',
      'start.s3t': 'Download and close', 'start.s3d': 'Watch files arrive, download them, then close the tab to erase everything.', 'start.s3tag': 'Close when done',
      'faq.title': 'Common questions',
      'faq.q1': 'Are files saved in the cloud?', 'faq.a1': 'No. They disappear once you exit.',
      'faq.q2': 'Do I need to sign in to scan?', 'faq.a2': 'No. Just scan and pick a file to upload.',
      'faq.q3': 'What is the file size limit?', 'faq.a3': '1 GB per file, any file type.',
      'faq.q4': 'Can several people send at once?', 'faq.a4': 'Yes. Share the same QR and everyone lands in the same room.',
      'cta.title': 'Free, open source, ready to use', 'cta.desc': 'No install, no config. One click and you are in.',
      'cta.note': 'No sign-up · No install · MIT licensed',
      footer: 'Feed · MIT License · BugDealer996'
    }
  };

  const lang = (navigator.language || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en';
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  const pack = dict[lang];
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const value = pack[el.dataset.i18n];
    if (value !== undefined) el.textContent = value;
  });

  // FAQ 一次只展开一项，默认全部收起
  document.querySelectorAll('.faq-item').forEach((item) => {
    item.addEventListener('toggle', () => {
      if (!item.open) return;
      document.querySelectorAll('.faq-item[open]').forEach((other) => {
        if (other !== item) other.open = false;
      });
    });
  });
})();
