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

  // 交互弹簧：向上"咬合"更快，向下回落更稳；越接近目标磁力越强
  const RESPONSE_UP = 0.64;
  const DAMPING_UP = 0.86;
  const RESPONSE_DOWN = 0.78;
  const DAMPING_DOWN = 0.95;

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
  let enabled = true;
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
    if (!leaving && enabled && dragStart === null) {
      // 拖拽中进度完全等于手指位置；只有松手后才交给弹簧磁吸
      const up = target > 0.5;
      const response = up ? RESPONSE_UP : RESPONSE_DOWN;
      const damping = up ? DAMPING_UP : DAMPING_DOWN;
      const omega = (2 * Math.PI) / response;
      const dist = Math.min(1, Math.abs(target - progress) / 0.5);
      const magnet = 1 + 0.45 * (1 - dist);
      const k = omega * omega * magnet;
      const c = 2 * omega * damping * Math.sqrt(magnet);
      const acc = k * (target - progress) - c * velocity;
      velocity += acc * dt;
      progress += velocity * dt;
      if (progress < 0) { progress = 0; velocity = 0; }
      if (progress > 1) { progress = 1; velocity = 0; }
    } else if (leaving) {
      progress += (1 - progress) * Math.min(1, dt * 7);
    }

    paint();

    if (progress > 0.985 && !settledAt) settledAt = now;
    if (manual && progress > 0.985 && settledAt && !completed && !leaving && now - settledAt > 260) {
      // 手机端：收拢到中央后停住，玻璃球 + 加号即为上传入口
      completed = true;
      document.body.classList.add('intro-settled');
    } else if (manual && completed && progress < 0.88) {
      // 被拖回底部：重新露出上划提示，允许再次上划
      completed = false;
      settledAt = 0;
      document.body.classList.remove('intro-settled');
    } else if (!manual && settledAt && !completed && !leaving && now - settledAt > 4600) {
      completed = true;
      leave();
    }
  }

  // 拖拽：跟手不漂移；松手按"位置 + 惯性"双向磁吸，收拢后还能拖回底部。
  let dragStart = null;
  let startProgress = 0;
  let startY = 0;
  let lastDragY = 0;
  let lastDragAt = 0;
  let dragVel = 0;
  let dragMoved = false;
  let suppressPlusUntil = 0;
  const TRAVEL = () => Math.max(1, window.innerHeight * 0.5);

  function buzz(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
  }

  function down(y) {
    if (leaving || !enabled) return;
    dragStart = y;
    startY = y;
    startProgress = progress;
    lastDragY = y;
    lastDragAt = performance.now();
    dragVel = 0;
    dragMoved = false;
    velocity = 0;              // 抓住即停，不让弹簧继续偷偷走
  }
  function move(y) {
    if (leaving || !enabled || dragStart === null) return;
    const now = performance.now();
    const dt = Math.max(12, now - lastDragAt) / 1000;
    const inst = Math.max(-3.2, Math.min(3.2, (lastDragY - y) / TRAVEL() / dt));
    dragVel = dragVel * 0.55 + inst * 0.45;
    lastDragY = y;
    lastDragAt = now;
    if (Math.abs(y - startY) > 7) dragMoved = true;
    const raw = startProgress - (y - startY) / TRAVEL();
    progress = raw > 1 ? 1 + (raw - 1) * 0.28 : raw < 0 ? raw * 0.28 : raw;
    // 拖拽期间进度完全等于手指位置，不跑弹簧、不产生漂移
  }
  function up(y) {
    if (leaving || !enabled || dragStart === null) return;
    const now = performance.now();
    const idle = Math.max(0, (now - lastDragAt) / 1000);
    const v = dragVel * Math.exp(-idle / 0.09);  // 停住再松手不算甩动
    dragStart = null;

    if (!dragMoved) {
      setTarget(startProgress > 0.5 ? 1 : 0);
      velocity = 0;
      return;
    }
    suppressPlusUntil = now + 320;

    const projected = progress + v * 0.11;
    const snapUp = projected >= 0.5;
    setTarget(snapUp ? 1 : 0);
    // 磁吸初速度：越靠近目标吸得越干脆，保留指尖甩动的方向感
    velocity = snapUp
      ? Math.max(0, Math.max(v * 0.6, 0.42 + 0.26 * progress))
      : Math.min(0, Math.min(v * 0.6, -0.36 - 0.24 * (1 - progress)));
    buzz(9);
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
  window.addEventListener('touchcancel', () => up(lastDragY), { passive: true });
  window.addEventListener('mousedown', (e) => down(e.clientY));
  window.addEventListener('mousemove', (e) => { if (dragStart !== null) move(e.clientY); });
  window.addEventListener('mouseup', (e) => up(e.clientY));

  // 拖拽后不要把误触当成"点加号选文件"
  if (plus) {
    plus.addEventListener('click', (event) => {
      if (performance.now() < suppressPlusUntil) {
        event.preventDefault();
        event.stopImmediatePropagation();
        suppressPlusUntil = 0;
      }
    }, true);
  }
  let wheelAccum = 0;
  window.addEventListener('wheel', (e) => {
    if (leaving || !enabled) return;
    wheelAccum += e.deltaY;
    if (wheelAccum < -14) { setTarget(1); wheelAccum = 0; }
    else if (wheelAccum > 14) { setTarget(0); wheelAccum = 0; }
  }, { passive: true });

  function setEnabled(value) {
    enabled = value !== false;
    if (!enabled && dragStart !== null) {
      dragStart = null;
      dragMoved = false;
    }
  }

  window.WBIntro = {
    leave: leave,
    setTarget: setTarget,
    setEnabled: setEnabled,
    isManual: manual,
    hasGlass: !!glass,
    setTextVisible: function (v) { if (glass && glass.setTextVisible) glass.setTextVisible(v); },
  };

  raf = requestAnimationFrame(frame);
})();
