(function () {
  'use strict';

  const VERSION = '20261208e';
  const SHARECODE = 'B62JPKXKBW';
  // 12 / 13 / 14 / 22 已按用户要求移除；27-31 为新提供的五张壁纸。
  const TEXTURES = Array.from({ length: 31 }, (_, i) => (
    '/media/lens/lens-' + String(i + 1).padStart(2, '0') +
    '.webp?v=' + VERSION + '&sharecode=' + SHARECODE
  ));

  // 参考动画里高饱和、细节丰富的球体更常出现；近乎纯白/纯黑的照片降低权重。
  const WEIGHTS = [
    3, 4, 4, 1, 4, 4, 4, 4, 4, 2, 4, 0, 0, 0, 2, 4,
    4, 4, 4, 4, 2, 0, 4, 2, 4, 4, 2, 5, 5, 4, 4,
  ];
  const WEIGHT_SUM = WEIGHTS.reduce((a, b) => a + b, 0);

  // 最近用过的纹理：连续冒出的球尽量不重复同一张图片
  const RECENT = [];
  const RECENT_MAX = 16;

  function randomIndex() {
    const candidates = [];
    let sum = 0;
    for (let i = 0; i < WEIGHTS.length; i += 1) {
      if (WEIGHTS[i] <= 0 || RECENT.indexOf(i) >= 0) continue;
      candidates.push(i);
      sum += WEIGHTS[i];
    }
    // 候选不足时回退到全部可用纹理，避免死循环
    if (!candidates.length) {
      for (let i = 0; i < WEIGHTS.length; i += 1) {
        if (WEIGHTS[i] > 0) { candidates.push(i); sum += WEIGHTS[i]; }
      }
    }
    let r = Math.random() * sum;
    let pick = candidates[candidates.length - 1];
    for (let k = 0; k < candidates.length; k += 1) {
      r -= WEIGHTS[candidates[k]];
      if (r <= 0) { pick = candidates[k]; break; }
    }
    RECENT.push(pick);
    while (RECENT.length > RECENT_MAX) RECENT.shift();
    return pick;
  }

  function randomTexture() {
    return TEXTURES[randomIndex()];
  }

  function rectOrigin(field, originEl) {
    const f = field.getBoundingClientRect();
    const el = originEl && originEl.getBoundingClientRect ? originEl.getBoundingClientRect() : null;
    if (!el || !el.width || !el.height) return { x: f.width / 2, y: f.height + 20 };
    return {
      x: el.left + el.width / 2 - f.left,
      y: el.top + el.height / 2 - f.top,
      radius: Math.min(el.width, el.height) * 0.42,
    };
  }

  /**
   * 用真实力场驱动玻璃气泡：浮力、粘滞阻尼、弹簧磁吸、碰撞冲量与涡流。
   * 与 CSS keyframes 不同，气泡的位置和速度都是连续积分出来的。
   */
  function create(field, options) {
    if (!field) return null;
    const opts = options || {};
    const bubbles = [];
    // WebGL 实时折射：球与球互相折射场景纹理；失败则回退到烘焙贴图
    const refractor = opts.refractCanvas && window.WBRefract
      ? window.WBRefract.create(opts.refractCanvas, TEXTURES)
      : null;
    if (refractor && field.classList) field.classList.add('has-refract');
    let W = field.clientWidth || 320;
    let H = field.clientHeight || 560;
    let active = opts.active !== false;
    let energy = 0;
    let nextSpawn = 0;
    let opticalAt = 0;
    let last = performance.now();
    let raf = 0;
    let seq = 0;

    const cfg = {
      minSize: opts.minSize || 34,
      maxSize: opts.maxSize || 72,
      max: opts.max || 46,
      top: opts.top === undefined ? 6 : opts.top,
      clusterTop: opts.clusterTop !== false,
    };

    function measure() {
      W = field.clientWidth || W;
      H = field.clientHeight || H;
    }

    function targetFor(size) {
      const origin = rectOrigin(field, opts.originEl);
      const shift = opts.yShift || 0;
      if (!cfg.clusterTop) {
        const magnet = opts.magnetY || H * 0.48;
        return {
          x: W / 2 + (Math.random() - 0.5) * W * 0.62,
          y: magnet + shift + (Math.random() - 0.5) * H * 0.18,
        };
      }
      // 参考动画不是水平带，而是从圆圈向上张开的漏斗云团：
      // 越靠上，横向铺得越开；越靠下，越收拢到圆圈正上方。
      // yShift 让整团气泡相对圆圈下移，达到视觉居中平衡。
      const topY = Math.max(-8, Math.min(cfg.top, H * 0.12)) + shift;
      // 与中心圆圈留出真实空隙：参考动画里气泡聚在圆圈上方，不糊住圆圈
      const bottomLimit = Math.min(origin.y - origin.radius - size * 0.62 - 36, H * 0.72) + shift;
      const bottomY = Math.max(topY + 18, bottomLimit);
      const bias = Math.pow(Math.random(), 1.55);
      const y = topY + (bottomY - topY) * bias;
      const t = (y - topY) / Math.max(1, bottomY - topY);
      // 漏斗云团：顶端铺开，越靠近圆圈越收拢
      const spread = W * (0.62 - 0.50 * t);
      return {
        x: W / 2 + (Math.random() - 0.5) * spread,
        y: y,
      };
    }

    function spawn(extraImpulse) {
      measure();
      if (bubbles.length >= cfg.max || document.hidden) return null;
      const fullSize = cfg.minSize + Math.pow(Math.random(), 1.85) * (cfg.maxSize - cfg.minSize);
      const size = fullSize * 0.34;
      const origin = rectOrigin(field, opts.originEl);
      const target = targetFor(fullSize);
      const el = document.createElement('div');
      el.className = 'glass-bubble';
      el.style.width = fullSize + 'px';
      el.style.height = fullSize + 'px';
      const core = document.createElement('div');
      core.className = 'bubble-core';
      const texIndex = randomIndex();
      const texture = TEXTURES[texIndex];
      core.style.backgroundImage = 'url("' + texture + '")';
      // 相邻玻璃球的倒影层：彼此靠近时会把对方折射进自己内部
      const echoes = [];
      for (let k = 0; k < 3; k += 1) {
        const echo = document.createElement('div');
        echo.className = 'bubble-echo';
        core.appendChild(echo);
        echoes.push(echo);
      }
      const sheen = document.createElement('div');
      sheen.className = 'bubble-sheen';
      core.appendChild(sheen);
      el.appendChild(core);
      field.appendChild(el);

      const b = {
        texture: texture,
        texIndex: texIndex,
        echoes: echoes,
        sheen: sheen,
        el: el,
        fullSize: fullSize,
        size: size,
        growth: 0.34,
        mass: fullSize * fullSize,
        x: origin.x + (Math.random() - 0.5) * origin.radius * 0.42,
        y: origin.y - origin.radius * 0.72,
        vx: (Math.random() - 0.5) * 5,
        vy: -14 - Math.random() * 26 - (extraImpulse || 0),
        tx: target.x,
        ty: target.y,
        age: 0,
        life: 18 + Math.random() * 10,
        seed: Math.random() * 1000 + seq++,
        captured: false,
        opacity: 0,
      };
      bubbles.push(b);
      paint(b);
      return b;
    }

    function burst(count, impulse) {
      for (let i = 0; i < count; i += 1) {
        setTimeout(() => spawn(impulse || 0), i * 95);
      }
      energy = Math.min(1.6, energy + 0.65);
    }

    function paint(b) {
      const fadeIn = Math.min(1, b.age / 0.38);
      const left = b.x - b.size / 2;
      const top = b.y - b.size / 2;
      b.el.style.transform = 'translate3d(' + left.toFixed(2) + 'px,' + top.toFixed(2) + 'px,0) scale(' + (b.growth * (0.94 + 0.06 * fadeIn)).toFixed(3) + ')';
      b.el.style.opacity = b.opacity.toFixed(3);
    }

    // 相邻球体的二次折射/倒影：越靠近，对方被折进自己内部的像越明显
    function updateOptical() {
      for (let i = 0; i < bubbles.length; i += 1) {
        const b = bubbles[i];
        const near = [];
        for (let j = 0; j < bubbles.length; j += 1) {
          if (i === j) continue;
          const o = bubbles[j];
          const dx = o.x - b.x;
          const dy = o.y - b.y;
          const d = Math.sqrt(dx * dx + dy * dy) || 0.001;
          const reach = (b.size + o.size) * 0.98;
          if (d < reach) near.push({ o: o, d: d, score: reach - d });
        }
        near.sort((a, c) => c.score - a.score);
        for (let k = 0; k < b.echoes.length; k += 1) {
          const echo = b.echoes[k];
          const hit = near[k];
          if (!hit) { echo.style.opacity = '0'; continue; }
          const o = hit.o;
          const overlap = Math.min(1, hit.score / Math.max(1, (b.size + o.size) * 0.55));
          // 把邻居在当前气泡的局部坐标系里还原，缩放后的倒像才会对准
          const localScale = b.fullSize / Math.max(1, b.size);
          const localSize = o.size * localScale;
          const left = (o.x - b.x) * localScale + b.fullSize / 2 - localSize / 2;
          const top = (o.y - b.y) * localScale + b.fullSize / 2 - localSize / 2;
          echo.style.left = left.toFixed(2) + 'px';
          echo.style.top = top.toFixed(2) + 'px';
          echo.style.width = localSize.toFixed(2) + 'px';
          echo.style.height = localSize.toFixed(2) + 'px';
          echo.style.backgroundImage = 'url("' + o.texture + '")';
          const strength = [0.82, 0.54, 0.36][k];
          echo.style.opacity = (overlap * strength).toFixed(3);
          const reflect = k === 2 ? -1 : 1;
          const sc = (0.62 - overlap * 0.16) * reflect;
          echo.style.transform = 'scale(' + sc.toFixed(3) + ') rotate(' + ((b.seed % 23) - 11).toFixed(1) + 'deg)';
        }
        // 高光随运动方向轻微视差移动，符合真实光源反射
        const tiltX = Math.max(-7, Math.min(7, b.vx * 0.22));
        const tiltY = Math.max(-5, Math.min(5, -b.vy * 0.06));
        b.sheen.style.transform = 'translate3d(' + tiltX.toFixed(2) + 'px,' + tiltY.toFixed(2) + 'px,0)';
      }
    }

    function integrate(now) {
      raf = requestAnimationFrame(integrate);
      const dt = Math.min(0.034, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (!active || document.hidden) return;

      measure();
      energy *= Math.exp(-0.55 * dt);
      const repeller = opts.originEl ? rectOrigin(field, opts.originEl) : null;

      for (let i = bubbles.length - 1; i >= 0; i -= 1) {
        const b = bubbles[i];
        b.age += dt;

        if (b.age > b.life - 1.1) {
          b.opacity = Math.max(0, (b.life - b.age) / 1.1);
          if (b.age >= b.life) {
            b.el.remove();
            bubbles.splice(i, 1);
            continue;
          }
        } else {
          b.opacity = Math.min(1, b.age / 0.38);
        }

        // 参考动画：气泡刚冒出很小，沿滑道上升时逐渐变大
        b.growth = 0.34 + 0.66 * (1 - Math.exp(-b.age / 1.35));
        b.size = b.fullSize * b.growth;
        const eddy = Math.sin(b.age * 1.1 + b.seed) * 1.8 + Math.sin(b.age * 0.43 + b.seed * 0.3) * 0.9;
        if (!b.captured) {
          // 沿一条平滑的上升通道，而不是随机乱飘
          const rise = repeller ? Math.max(0, Math.min(1, (repeller.y - b.y) / Math.max(1, repeller.y - b.ty))) : 0;
          const pathX = repeller ? repeller.x + (b.tx - repeller.x) * (rise * rise * (3 - 2 * rise)) : b.tx;
          const axp = (pathX - b.x) * 2.4 - b.vx * 2.3;
          const terminal = 0.019 * b.fullSize * b.fullSize;
          const drag = 3.15;
          b.vy += (-terminal * drag) * dt;
          b.vx += (axp + eddy * 0.25) * dt;
          b.vx *= Math.exp(-1.9 * dt);
          b.vy *= Math.exp(-drag * dt);
          if (b.y <= b.ty + 58) b.captured = true;
        } else {
          // 临界阻尼弹簧：进入中上部磁吸区后收束，带一点自然过冲
          const ax = (b.tx - b.x) * 3.4 - b.vx * 3.1 + eddy * 0.06;
          const ay = (b.ty - b.y) * 6.8 - b.vy * 4.7 + eddy * 0.03;
          b.vx += ax * dt;
          b.vy += ay * dt;
          b.vx *= Math.exp(-0.35 * dt);
          b.vy *= Math.exp(-0.35 * dt);
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // 中心圆圈是实体：气泡被它排开，不会糊在上传口上
        if (repeller) {
          const ox = b.x - repeller.x;
          const oy = b.y - repeller.y;
          const od = Math.sqrt(ox * ox + oy * oy) || 0.001;
          const safe = repeller.radius + b.size * 0.48 + 18;
          if (od < safe) {
            const nx = ox / od;
            const ny = oy / od;
            const push = (safe - od) * 0.42;
            b.x += nx * push;
            b.y += ny * push;
            b.vx += nx * Math.min(push, 8) * 2.4;
            b.vy += ny * Math.min(push, 8) * 2.4;
          }
        }

        const r = b.size / 2;
        if (b.x < r) { b.x = r; b.vx = Math.abs(b.vx) * 0.38; }
        if (b.x > W - r) { b.x = W - r; b.vx = -Math.abs(b.vx) * 0.38; }
        const minY = -r * 0.42;
        if (b.y < minY) { b.y = minY; b.vy = Math.abs(b.vy) * 0.3; }
      }

      // 弹性碰撞：重叠才分离，冲量按质量分配，避免互相穿透
      for (let i = 0; i < bubbles.length; i += 1) {
        const a = bubbles[i];
        for (let j = i + 1; j < bubbles.length; j += 1) {
          const b = bubbles[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          const minD = (a.size + b.size) * 0.34;
          const d2 = dx * dx + dy * dy;
          if (d2 >= minD * minD || d2 < 0.0001) continue;
          const d = Math.sqrt(d2);
          dx /= d; dy /= d;
          const overlap = minD - d;
          const invA = 1 / a.mass;
          const invB = 1 / b.mass;
          const shareA = invA / (invA + invB);
          const shareB = 1 - shareA;
          a.x -= dx * overlap * shareA;
          a.y -= dy * overlap * shareA;
          b.x += dx * overlap * shareB;
          b.y += dy * overlap * shareB;
          const vn = (b.vx - a.vx) * dx + (b.vy - a.vy) * dy;
          if (vn < 0) {
            const impulse = -(1.28 * vn) / (invA + invB);
            a.vx -= impulse * invA * dx;
            a.vy -= impulse * invA * dy;
            b.vx += impulse * invB * dx;
            b.vy += impulse * invB * dy;
          }
        }
      }

      if (now - opticalAt > 90) {
        opticalAt = now;
        updateOptical();
      }

      if (now >= nextSpawn) {
        spawn(0);
        nextSpawn = now + (520 + Math.random() * 380) / (1 + energy * 0.35);
      }

      if (refractor) refractor.render(bubbles);
      else for (let i = 0; i < bubbles.length; i += 1) paint(bubbles[i]);
    }

    function setActive(value) {
      active = !!value;
      if (active) last = performance.now();
    }

    function seed(count) {
      const n = count || 12;
      for (let i = 0; i < n; i += 1) {
        setTimeout(() => spawn(0), i * 110);
      }
    }

    function clear() {
      bubbles.forEach((b) => b.el.remove());
      bubbles.length = 0;
    }

    function destroy() {
      cancelAnimationFrame(raf);
      clear();
      if (refractor) refractor.resize();
    }

    raf = requestAnimationFrame(integrate);
    nextSpawn = performance.now() + 500;

    return { spawn, burst, seed, setActive, clear, destroy, get count() { return bubbles.length; } };
  }

  window.WBBubbles = {
    textures: TEXTURES,
    randomTexture: randomTexture,
    create: create,
  };
})();
