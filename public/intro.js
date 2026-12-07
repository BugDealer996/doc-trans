/**
 * Wabi-style splash: one full-screen glass lens refracts the real scene.
 * Swiping collapses the lens toward the centre; text scales/fades with it;
 * after it settles, refracted photos float up from the lens mouth.
 *
 * Algorithm reference: sforsethi/Wabi-Intro (SwiftUI + Metal).
 */
(function () {
  const intro = document.getElementById('intro');
  if (!intro) return;
  const scene = document.getElementById('introScene');
  const rim = document.getElementById('introRim');
  const body = document.getElementById('introLensBody');
  const lensText = document.getElementById('introLensContent');
  const spectrum = document.getElementById('introSpectrum');
  const copy = document.getElementById('introCopy');
  const meet = document.getElementById('introMeet');
  const enter = document.getElementById('introEnter');
  const floaters = document.getElementById('introFloaters');

  // 与 Metal shader 同一套参数：1.45s response / 0.94 damping 的交互弹簧
  const RESPONSE = 1.45;
  const DAMPING = 0.94;
  const OMEGA = (2 * Math.PI) / RESPONSE;
  const K = OMEGA * OMEGA;
  const C = 2 * OMEGA * DAMPING;

  const lens = window.WBLens && window.WBLens.create
    ? window.WBLens.create(scene, { refraction: 1.25, collapsedRadius: 68 })
    : null;

  let progress = 0;
  let velocity = 0;
  let target = 0;
  let leaving = false;
  let settledAt = 0;
  let completed = false;
  let floatersStarted = false;
  let floaterAt = 0;
  let lastFrame = performance.now();
  let raf = 0;

  function setTarget(value) {
    target = Math.max(0, Math.min(1, value));
  }

  function paint(s) {
    if (!s) return;
    const d = s.radius * 2;
    // 玻璃球本体
    if (body) {
      body.style.width = d.toFixed(1) + 'px';
      body.style.height = d.toFixed(1) + 'px';
      body.style.left = s.cx.toFixed(1) + 'px';
      body.style.top = s.cy.toFixed(1) + 'px';
      body.style.transform = 'translate(-50%,-50%)';
      // 收拢后才显出球体，展开时只留自然弧线
      body.style.opacity = Math.min(1, Math.max(0, (progress - 0.28) / 0.5)).toFixed(3);
    }
    // 透镜边缘：左侧蓝、右侧红的多色散环
    if (rim) {
      rim.style.width = d.toFixed(1) + 'px';
      rim.style.height = d.toFixed(1) + 'px';
      rim.style.left = s.cx.toFixed(1) + 'px';
      rim.style.top = s.cy.toFixed(1) + 'px';
      rim.style.transform = 'translate(-50%,-50%)';
    }
    // 球内文字：只在球面覆盖屏幕的中段出现（参考视频 3.5-4.5s），收拢成小球后消失
    if (lensText) {
      const magnify = 1 + Math.min(1, 1 - progress) * 0.16;
      lensText.style.transform = 'translate(-50%,-50%) scale(' + magnify.toFixed(3) + ')';
      const win = Math.min(Math.max(0, (progress - 0.2) / 0.22), Math.max(0, (0.88 - progress) / 0.2));
      lensText.style.opacity = Math.min(1, win).toFixed(3);
    }
    // 底部彩虹带在浮起图片出现后浮现（参考视频 8s 后）
    if (spectrum) {
      const t = floatersStarted ? Math.min(1, (performance.now() - floaterAt) / 900) : 0;
      spectrum.style.opacity = (t * 0.72).toFixed(3);
    }
    // 文案随上划同步改变大小与颜色（参考视频 2-4s 的变化）
    if (copy) {
      const g = Math.min(1, progress / 0.55);
      const scale = 1 - 0.13 * g;
      copy.style.transform = 'scale(' + scale.toFixed(3) + ')';
      copy.style.opacity = Math.max(0, 1 - progress * 2.4).toFixed(3);
      const c = Math.round(31 + 150 * g);
      copy.style.color = 'rgb(' + c + ',' + c + ',' + Math.min(255, 68 + 150 * g) + ')';
    }
    if (meet) {
      const show = Math.max(0, Math.min(1, (progress - 0.82) / 0.18));
      meet.style.opacity = show.toFixed(3);
      meet.style.transform = 'translateY(' + ((1 - show) * 12).toFixed(1) + 'px)';
    }
    if (enter) enter.style.opacity = Math.max(0, 1 - progress * 5).toFixed(3);
  }

  function spawnFloaters() {
    if (floatersStarted || !floaters || !window.WBBubbles) return;
    floatersStarted = true;
    floaterAt = performance.now();
    const picks = [0, 1, 2, 4, 5, 6, 7, 9, 15, 17, 19, 23, 27, 28, 29, 30];
    const imgs = picks.map((i) => window.WBBubbles.textures[i]).filter(Boolean);
    const rect = scene.getBoundingClientRect();
    imgs.forEach((src, i) => {
      const el = document.createElement('div');
      el.className = 'intro-floater';
      el.style.backgroundImage = 'url("' + src + '")';
      const size = 40 + Math.random() * 46;
      el.style.width = size + 'px';
      el.style.height = size + 'px';
      floaters.appendChild(el);
      // 参考：从中心小球口涌出，向上收拢成顶部一簇，而不是水平铺开
      const spread = (i / imgs.length - 0.5) * 2;
      const drift = spread * rect.width * (0.16 + Math.random() * 0.22);
      const rise = rect.height * (0.42 + Math.random() * 0.2);
      el.animate([
        { transform: 'translate(-50%,-50%) translate(0,0) scale(.32)', opacity: 0 },
        { opacity: 1, offset: 0.08 },
        { transform: 'translate(-50%,-50%) translate(' + drift.toFixed(1) + 'px,' + (-rise).toFixed(1) + 'px) scale(1)', opacity: 0.98, offset: 0.62 },
        { transform: 'translate(-50%,-50%) translate(' + (drift * 1.1).toFixed(1) + 'px,' + (-rise * 1.02).toFixed(1) + 'px) scale(.92)', opacity: 0.9, offset: 0.86 },
        { transform: 'translate(-50%,-50%) translate(' + (drift * 1.16).toFixed(1) + 'px,' + (-rise * 1.1).toFixed(1) + 'px) scale(.6)', opacity: 0 },
      ], {
        duration: 6800 + i * 190,
        delay: i * 150,
        iterations: Infinity,
        easing: 'cubic-bezier(.22,.9,.24,1)',
      });
    });
  }

  function leave() {
    if (leaving) return;
    leaving = true;
    setTarget(1);
    intro.classList.add('leaving');
    setTimeout(() => {
      intro.classList.add('gone');
      if (lens) lens.setEnabled(false);
      cancelAnimationFrame(raf);
    }, 850);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.034, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    if (!leaving) {
      const acc = K * (target - progress) - C * velocity;
      velocity += acc * dt;
      progress += velocity * dt;
      if (progress < 0) { progress = 0; velocity = 0; }
      if (progress > 1) { progress = 1; velocity = 0; }
    } else {
      progress += (1 - progress) * Math.min(1, dt * 7);
    }

    const s = lens ? lens.apply(progress) : null;
    if (s) paint(s);

    if (progress > 0.985 && !settledAt) settledAt = now;
    if (settledAt && now - settledAt > 1500) spawnFloaters();
    // 参考视频：透镜收拢并停留后自动完成进入
    if (settledAt && !completed && !leaving && now - settledAt > 4600) {
      completed = true;
      leave();
    }
  }

  // 拖拽：以屏幕高度的 48% 作为完整行程，上划为收拢
  let dragStart = null;
  let startProgress = 0;
  let startY = 0;
  function down(y) {
    if (leaving) return;
    dragStart = y;
    startY = y;
    startProgress = progress;
  }
  function move(y) {
    if (leaving || dragStart === null) return;
    const travel = Math.max(1, window.innerHeight * 0.48);
    setTarget(startProgress - (y - startY) / travel);
    // 已经进入完成态后继续上划 = 进入应用
    if (settledAt && y < startY - 8) leave();
  }
  function up(y) {
    if (leaving || dragStart === null) return;
    const dy = startY - (y || startY);
    // 超过 14% 屏高或已过半自动吸附到终点，否则回弹
    setTarget(dy > window.innerHeight * 0.14 || progress > 0.5 ? 1 : 0);
    dragStart = null;
  }
  function spawnFloatersReset() {
    if (floaters) { floaters.innerHTML = ''; }
    floatersStarted = false;
  }

  window.addEventListener('touchstart', (e) => {
    const y = e.touches[0] && e.touches[0].clientY;
    if (y !== undefined) down(y);
  }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    const y = e.touches[0] && e.touches[0].clientY;
    if (y !== undefined) move(y);
  }, { passive: true });
  window.addEventListener('touchend', (e) => {
    const y = e.changedTouches && e.changedTouches[0] && e.changedTouches[0].clientY;
    up(y);
  }, { passive: true });
  window.addEventListener('mousedown', (e) => down(e.clientY));
  window.addEventListener('mousemove', (e) => { if (dragStart !== null) move(e.clientY); });
  window.addEventListener('mouseup', (e) => up(e.clientY));
  window.addEventListener('wheel', (e) => {
    if (leaving) return;
    if (e.deltaY < -4) setTarget(1);
    else if (e.deltaY > 4) setTarget(0);
  }, { passive: true });

  if (enter) enter.addEventListener('click', (e) => { e.stopPropagation(); leave(); });

  raf = requestAnimationFrame(frame);
})();
