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
  // 手机上传页用手动模式：上划收拢后由外部决定何时进入，不自动跳过。
  const options = window.WBIntroOptions || {};
  const manual = options.manual === true;
  const scene = document.getElementById('introScene');
  const rim = document.getElementById('introRim');
  const body = document.getElementById('introLensBody');
  const refract = document.getElementById('introLensRefract');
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
    ? window.WBLens.create(refract, { refraction: 1.25, collapsedRadius: 68 })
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
    // 折射层：与本体同圆，等比缩放不压扁
    if (refract) {
      refract.style.width = d.toFixed(1) + 'px';
      refract.style.height = d.toFixed(1) + 'px';
      refract.style.left = s.cx.toFixed(1) + 'px';
      refract.style.top = s.cy.toFixed(1) + 'px';
      refract.style.transform = 'translate(-50%,-50%)';
    }
    // 玻璃球本体
    if (body) {
      body.style.width = d.toFixed(1) + 'px';
      body.style.height = d.toFixed(1) + 'px';
      body.style.left = s.cx.toFixed(1) + 'px';
      body.style.top = s.cy.toFixed(1) + 'px';
      body.style.transform = 'translate(-50%,-50%)';
      // 展开态也要显出淡淡的大玻璃穹顶，收拢后逐渐变实
      body.style.opacity = (0.55 + 0.45 * Math.min(1, Math.max(0, (progress - 0.1) / 0.6))).toFixed(3);
    }
    // 透镜边缘：左侧蓝、右侧红的多色散环
    if (rim) {
      rim.style.width = d.toFixed(1) + 'px';
      rim.style.height = d.toFixed(1) + 'px';
      rim.style.left = s.cx.toFixed(1) + 'px';
      rim.style.top = s.cy.toFixed(1) + 'px';
      rim.style.transform = 'translate(-50%,-50%)';
    }
    // 文案交接：开场标语在大球面覆盖时淡出，收拢后由新标语接替，
    // 二者不会同时出现（参考视频 3.5s → 4.5s 的交换）。
    if (lensText) lensText.style.opacity = '0';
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
      // 大球面覆盖屏幕时标语已在球内（会被球面真实折射放大），
      // 透镜收拢后自然落到小球下方
      const show = Math.max(0, Math.min(1, (progress - 0.46) / 0.24));
      meet.style.opacity = show.toFixed(3);
      meet.style.transform = 'translateY(' + ((1 - show) * 10).toFixed(1) + 'px)';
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
      // 横向铺开更宽，形成参考里的顶部云团而不是一条竖线
      const drift = spread * rect.width * (0.3 + Math.random() * 0.16);
      const rise = rect.height * (0.24 + Math.random() * 0.12);
      // 真实浮力：初速快、逐渐减速；上浮中轻微摆动；到顶部后悬停再淡出
      const sway = (12 + Math.random() * 18) * (Math.random() < 0.5 ? -1 : 1);
      const swayBack = -sway * 0.45;
      el.animate([
        { transform: 'translate(-50%,-50%) translate(0,0) scale(.32)', opacity: 0, offset: 0 },
        { transform: 'translate(-50%,-50%) translate(' + (drift * 0.12).toFixed(1) + 'px,' + (-rise * 0.1).toFixed(1) + 'px) scale(.62)', opacity: .95, offset: 0.1 },
        { transform: 'translate(-50%,-50%) translate(' + (drift * 0.5 + sway).toFixed(1) + 'px,' + (-rise * 0.52).toFixed(1) + 'px) scale(.94)', opacity: 1, offset: 0.34 },
        { transform: 'translate(-50%,-50%) translate(' + (drift * 0.82 + swayBack).toFixed(1) + 'px,' + (-rise * 0.84).toFixed(1) + 'px) scale(1)', opacity: 1, offset: 0.6 },
        { transform: 'translate(-50%,-50%) translate(' + drift.toFixed(1) + 'px,' + (-rise).toFixed(1) + 'px) scale(1)', opacity: .96, offset: 0.82 },
        { transform: 'translate(-50%,-50%) translate(' + (drift * 1.02).toFixed(1) + 'px,' + (-rise * 1.03).toFixed(1) + 'px) scale(.94)', opacity: 0 },
      ], {
        duration: 7200 + i * 210,
        delay: i * 165,
        iterations: Infinity,
        // 先快后慢，模拟浮力克服重力后的终端速度
        easing: 'cubic-bezier(.16,.66,.32,1)',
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
      if (typeof options.onEnter === 'function') options.onEnter();
      window.dispatchEvent(new CustomEvent('wabi:enter'));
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
    if (manual && settledAt && !completed && !leaving && now - settledAt > 700) {
      // 手机端：透镜收拢到中央稍作停留即完成进入，随后由 wabi:enter 切到上传界面
      completed = true;
      leave();
    } else if (!manual && settledAt && !completed && !leaving && now - settledAt > 4600) {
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

  // 供上传页手动驱动：上划收拢由外部手势进度推进，进入由 leave() 完成
  window.WBIntro = {
    leave: leave,
    setTarget: setTarget,
    isManual: manual,
  };

  raf = requestAnimationFrame(frame);
})();
