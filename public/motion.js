(function () {
  'use strict';

  const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const running = new WeakMap();

  // 二阶阻尼弹簧的阶跃响应：0 → 1，带自然的过冲与回稳
  function step(stiffness, damping, mass, duration, steps) {
    const w0 = Math.sqrt(stiffness / mass);
    const zeta = damping / (2 * Math.sqrt(stiffness * mass));
    const wd = w0 * Math.sqrt(Math.max(1e-6, 1 - zeta * zeta));
    const values = [];
    for (let i = 0; i <= steps; i += 1) {
      const t = (duration * i) / (steps * 1000);
      let v;
      if (zeta < 1) {
        v = 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + (zeta * w0 / wd) * Math.sin(wd * t));
      } else if (zeta === 1) {
        v = 1 - Math.exp(-w0 * t) * (1 + w0 * t);
      } else {
        const a = w0 * Math.sqrt(zeta * zeta - 1);
        v = 1 - Math.exp(-zeta * w0 * t) * (Math.cosh(a * t) + (zeta * w0 / a) * Math.sinh(a * t));
      }
      values.push(v);
    }
    const end = values[values.length - 1] || 1;
    return values.map((v) => v / end);
  }

  // 受冲击后的衰减振荡：1 → 0，像真实物体被压一下再回弹
  function pulse(freq, decay, duration, steps) {
    const values = [];
    for (let i = 0; i <= steps; i += 1) {
      const t = (duration * i) / (steps * 1000);
      values.push(Math.exp(-decay * t) * Math.cos(freq * t));
    }
    return values;
  }

  function tween(el, values, transform, extra, duration) {
    if (!el || reduce || !el.animate) return null;
    const frames = values.map((p, i) => {
      const frame = { offset: i / (values.length - 1), transform: transform(p) };
      if (extra) Object.assign(frame, extra(p));
      return frame;
    });
    const old = running.get(el);
    if (old) old.cancel();
    const anim = el.animate(frames, { duration, easing: 'linear', fill: 'none' });
    running.set(el, anim);
    anim.finished.then(() => {
      if (running.get(el) === anim) running.delete(el);
    }).catch(() => {});
    return anim;
  }

  const WBMotion = {
    reduce,

    // 新文件行：从右侧滑入，轻微过冲后稳定（不再每 1.5 秒重播）
    enterRow(el) {
      const values = step(190, 19, 1, 620, 40);
      return tween(el, values,
        (p) => `translate3d(${((1 - p) * 20).toFixed(2)}px,0,0) scale(${(0.985 + 0.015 * p).toFixed(3)})`,
        (p) => ({ opacity: Math.min(1, Math.max(0, p * 1.7)) }), 620);
    },

    // 待发卡片：像轻轻落进桌面
    enterQueue(el) {
      const values = step(165, 17, 1, 680, 42);
      return tween(el, values,
        (p) => `translate3d(0,${((1 - p) * -26).toFixed(2)}px,0) scale(${(0.97 + 0.03 * p).toFixed(3)})`,
        (p) => ({ opacity: Math.min(1, Math.max(0, p * 1.8)) }), 680);
    },

    // 文件夹接到文件：挤压 → 回弹，保持体积感
    impact(el) {
      return tween(el, pulse(38, 10, 780, 52),
        (p) => `scale(${(1 + 0.055 * p).toFixed(3)},${(1 - 0.075 * p).toFixed(3)})`,
        null, 780);
    },

    // 计数徽章：被顶一下再弹回
    pop(el) {
      return tween(el, pulse(27, 9.5, 640, 44),
        (p) => `scale(${(1 + 0.28 * p).toFixed(3)})`, null, 640);
    },

    // 文件被"投"进文件夹：水平阻尼 + 垂直重力抛物线 + 旋转 + 缩小
    fly(el, from, to, done) {
      if (!el || reduce) {
        if (el) el.remove();
        if (done) done();
        return;
      }
      const T = 0.68;                 // 飞行时间（秒）
      const g = 1500;                 // 重力 px/s²
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const vy = (dy - 0.5 * g * T * T) / T;  // 反推初速度，保证正好落到目标
      const drag = 4.2;               // 水平空气阻尼
      const spin = (Math.random() < 0.5 ? -1 : 1) * (8 + Math.random() * 7);
      const started = performance.now();

      function frame(now) {
        const t = Math.min(T, (now - started) / 1000);
        const p = t / T;
        const x = dx * (1 - Math.exp(-drag * t)) / (1 - Math.exp(-drag * T));
        const y = vy * t + 0.5 * g * t * t;
        const scale = 1 - 0.74 * p * p;
        const rot = spin * Math.sin(Math.PI * p);
        el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${rot.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
        el.style.opacity = p > 0.82 ? String(Math.max(0, (1 - p) / 0.18)) : '1';
        if (t < T) {
          requestAnimationFrame(frame);
        } else {
          el.remove();
          if (done) done();
        }
      }
      requestAnimationFrame(frame);
    },

    // 收件夹展开 / 收起：高度弹性过渡，而不是瞬间显隐
    reveal(el, open, done) {
      if (!el || reduce || !el.animate) {
        if (el) el.hidden = !open;
        if (done) done();
        return;
      }
      if (open) el.hidden = false;
      const h = Math.max(1, el.scrollHeight);
      const values = step(280, 24, 1, 480, 34);
      const frames = values.map((p, i) => ({
        offset: i / (values.length - 1),
        height: `${Math.max(0, open ? h * p : h * (1 - p)).toFixed(1)}px`,
        opacity: Math.min(1, Math.max(0, open ? p * 1.5 : 1 - p * 1.5)),
      }));
      const old = running.get(el);
      if (old) old.cancel();
      const anim = el.animate(frames, { duration: 480, easing: 'linear', fill: 'none' });
      running.set(el, anim);
      anim.finished.then(() => {
        el.style.height = '';
        el.style.opacity = '';
        if (!open) el.hidden = true;
        if (running.get(el) === anim) running.delete(el);
        if (done) done();
      }).catch(() => {});
    },
  };

  window.WBMotion = WBMotion;
})();
