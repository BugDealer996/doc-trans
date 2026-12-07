/**
 * Wabi-style 开场：WebGL 液态玻璃球，上划收拢。
 * 球面折射 / 色散 / 彩虹边由 liquid-glass.js 的 fragment shader 逐像素完成；
 * 这里只负责：球心半径插值、交互弹簧、跟手磁吸手势、加号入口定位。
 * Algorithm reference: sforsethi/Wabi-Intro (SwiftUI + Metal),
 *                     aaaa-zhen/glsl-playground (MIT) liquid-glass.
 */
(function () {
  const intro = document.getElementById('intro');
  if (!intro) return;
  const options = window.WBIntroOptions || {};
  const manual = options.manual === true;
  const plus = document.getElementById('lensPlus');

  // 交互弹簧：稍快响应 + 高阻尼，吸附顺滑不回弹抖动
  const RESPONSE = 1.15;
  const DAMPING = 1.0;
  const OMEGA = (2 * Math.PI) / RESPONSE;
  const K = OMEGA * OMEGA;
  const C = 2 * OMEGA * DAMPING;

  // 文案：优先用 i18n，兜底中文（liquid-glass 画布里绘制）
  const T = (k, fallback) => {
    try { return window.WBText ? window.WBText(k) : fallback; } catch (e) { return fallback; }
  };
  const glass = window.WBLiquidGlass && window.WBLiquidGlass.create
    ? window.WBLiquidGlass.create(document.getElementById('lgCanvas'), {
        copyLines: [T('intro_line1', '一个全新的'), T('intro_line2', '文件传输方式。')],
        meet: T('intro_meet', '认识 Feed。'),
        meetSub: T('intro_meet_sub', '第一个个人文件平台。'),
      })
    : null;

  let progress = 0;
  let velocity = 0;
  let target = 0;
  let leaving = false;
  let settledAt = 0;
  let completed = false;
  let lastFrame = performance.now();
  let raf = 0;

  function setTarget(value) {
    target = Math.max(0, Math.min(1, value));
  }

  // 球心从屏幕底下方升到中央，半径从覆盖全屏缩到小球
  function state(p, W, H) {
    const expanded = Math.max(W * 1.08, 220);
    const collapsed = 68;
    const radius = expanded + (collapsed - expanded) * p;
    const ex = W / 2;
    const ey = H + expanded * 0.58;
    const ccx = W / 2;
    const ccy = H / 2 - 92;
    return {
      cx: ex + (ccx - ex) * p,
      cy: ey + (ccy - ey) * p,
      radius: radius,
    };
  }

  function paint() {
    // 文字随上划做大小/颜色/透明度变化，由 shader 画布渲染
    intro.style.setProperty('--p', progress.toFixed(4));
    if (glass) {
      const g = glass.state();
      const s = state(progress, g.w / g.dpr, g.h / g.dpr);
      glass.render(progress, s);
      // 加号浮在收拢后的球心；收拢后期才显现
      if (plus) {
        const showA = Math.max(0, Math.min(1, (progress - 0.82) / 0.16));
        plus.style.left = s.cx.toFixed(1) + 'px';
        plus.style.top = s.cy.toFixed(1) + 'px';
        plus.style.opacity = showA.toFixed(3);
        plus.style.pointerEvents = showA > 0.6 ? 'auto' : 'none';
      }
    }
  }

  function leave() {
    if (leaving) return;
    leaving = true;
    setTarget(1);
    intro.classList.add('leaving');
    setTimeout(() => {
      intro.classList.add('gone');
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

    paint();

    if (progress > 0.985 && !settledAt) settledAt = now;
    if (manual && settledAt && !completed && !leaving && now - settledAt > 260) {
      // 手机端：收拢到中央后停住，玻璃球 + 加号即为上传入口
      completed = true;
      document.body.classList.add('intro-settled');
    } else if (!manual && settledAt && !completed && !leaving && now - settledAt > 4600) {
      completed = true;
      leave();
    }
  }

  // 拖拽：直接跟手 + 松手磁吸。没过半回弹到底部，过半/快速上滑吸附到中间。
  let dragStart = null;
  let startProgress = 0;
  let startY = 0;
  let lastDragY = 0;
  let lastDragAt = 0;
  let dragVel = 0;
  const TRAVEL = () => Math.max(1, window.innerHeight * 0.5);

  function down(y) {
    if (leaving || completed) return;
    dragStart = y;
    startY = y;
    startProgress = progress;
    lastDragY = y;
    lastDragAt = performance.now();
    dragVel = 0;
  }
  function move(y) {
    if (leaving || completed || dragStart === null) return;
    const now = performance.now();
    const dt = Math.max(12, now - lastDragAt) / 1000;
    const inst = Math.max(-3, Math.min(3, (lastDragY - y) / TRAVEL() / dt));
    dragVel = dragVel * 0.6 + inst * 0.4;
    lastDragY = y;
    lastDragAt = now;
    const raw = startProgress - (y - startY) / TRAVEL();
    progress = raw > 1 ? 1 + (raw - 1) * 0.32 : raw < 0 ? raw * 0.32 : raw;
    target = progress;
    velocity = dragVel;
  }
  function up(y) {
    if (leaving || completed || dragStart === null) return;
    const projected = progress + Math.max(0, dragVel) * 0.09;
    setTarget(projected > 0.52 ? 1 : 0);
    dragStart = null;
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
  let wheelAccum = 0;
  window.addEventListener('wheel', (e) => {
    if (leaving || completed) return;
    wheelAccum += e.deltaY;
    if (wheelAccum < -14) { setTarget(1); wheelAccum = 0; }
    else if (wheelAccum > 14) { setTarget(0); wheelAccum = 0; }
  }, { passive: true });

  window.WBIntro = {
    leave: leave,
    setTarget: setTarget,
    isManual: manual,
    hasGlass: !!glass,
  };

  raf = requestAnimationFrame(frame);
})();
