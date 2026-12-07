/**
 * 液态玻璃球：WebGL 逐像素光线弯折（折射 + 色散 + 薄膜彩虹边）。
 *
 * 算法参考 aaaa-zhen/glsl-playground 的 liquid-glass.html（MIT）：
 *  - 圆映射 falloff = 1 - sqrt(1 - x²) 做物理正确的球面边缘弯折
 *  - R/G/B 三通道沿折射梯度反向偏移（G 不偏 → 不整体偏色）
 *  - 边缘薄膜干涉彩虹 + 菲涅尔高光 + 内圈暗边
 *
 * 与矩形窗不同：这里是「球」，且背景（文字/光晕）由 2D canvas 实时绘制，
 * 每帧作为纹理上传，因此上划时文字会被球面真实折射、收拢时被染上彩边。
 *
 * CSS/SVG feDisplacementMap 只能对整层做统一位移，无法按球面法线逐像素弯折，
 * 也无法让 R/G/B 走出不同的光线路径 —— 这才是必须上 shader 的原因。
 */
(function () {
  'use strict';

  const VS = [
    'attribute vec2 aPos;',
    'void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }',
  ].join('\n');

  const FS = [
    'precision highp float;',
    'uniform vec2 iRes;',
    'uniform sampler2D iBg;',
    'uniform vec2 uCenter;',      // 球心（gl_FragCoord 坐标，y 向上）
    'uniform float uRadius;',     // 球半径（像素）
    'uniform float uProgress;',   // 0 起始 → 1 收拢
    'uniform float uRefract;',    // 折射深度系数
    'uniform float uAberr;',      // 色散强度（折射率分离）
    'uniform float uTime;',
    'uniform float uPlain;',      // 1=上传页静态球：球外强制纯白
    'const float PI = 3.14159265359;',

    // 薄膜干涉色：随角度与半径产生连续彩环（保留少量作装饰性色散）
    'vec3 film(float ang, float r){',
    '  float h = ang / (2.0*PI) + r * 1.6;',
    '  vec3 c = 0.5 + 0.5 * cos(2.0*PI * (h + vec3(0.0, 0.33, 0.67)));',
    '  return c;',
    '}',

    // 物理折射：相机射线在球面入射、穿过玻璃球、再从背面出射。
    // 两次都按 Snell 定律求折射方向（背面含全反射兜底），最后按出射角采样背景。
    // R/G/B 用不同折射率，因此走出三条不同光路 —— 这才是真实的色散。
    'vec3 throughSphere(vec2 dir, float rz, float ior){',
    '  vec3 P = vec3(dir, rz);',                 // 单位球上的入射点，法线即 P
    '  vec3 I = vec3(0.0, 0.0, -1.0);',          // 相机射线
    '  vec3 Tin = refract(I, P, 1.0 / ior);',    // 空气 → 玻璃
    '  float t = -2.0 * dot(P, Tin);',           // 与球背面第二个交点
    '  vec3 Q = P + t * Tin;',
    '  vec3 Nout = -normalize(Q);',              // 出射面朝向玻璃内部的法线
    '  vec3 Tout = refract(Tin, Nout, ior);',    // 玻璃 → 空气
    '  if(dot(Tout, Tout) < 1e-4) Tout = reflect(Tin, Nout);', // 全反射
    '  return Tout;',
    '}',

    'vec2 refractUV(vec2 dir, float rz, float r, float ior){',
    '  vec3 T = throughSphere(dir, rz, ior);',
    '  float depth = uRadius * 0.35 * uRefract / 0.40;',
    '  vec2 uv = gl_FragCoord.xy / iRes + T.xy / max(-T.z, 0.25) * depth / iRes;',
    '  return uv;',
    '}',

    'void main(){',
    '  vec2 fc = gl_FragCoord.xy;',
    '  vec2 uv = fc / iRes;',
    '  vec2 c = fc - uCenter;',
    '  float r = length(c) / max(uRadius, 1.0);',
    '  vec3 bg = texture2D(iBg, uv).rgb;',
    '  vec3 outside = mix(bg, vec3(1.0), uPlain);',

    // 球外：开场显示原场景；上传页保持纯白，光只从玻璃里透出来
    '  if(r > 1.0){ gl_FragColor = vec4(outside, 1.0); return; }',

    '  float rz = sqrt(max(1.0 - r*r, 0.0));',
    '  vec2 dir = c / max(length(c), 1e-4);',
    '  float iorG = 1.452;',
    '  float spread = uAberr * 0.9;',
    '  vec2 suvR = refractUV(dir, rz, r, iorG - spread);',
    '  vec2 suvG = refractUV(dir, rz, r, iorG);',
    '  vec2 suvB = refractUV(dir, rz, r, iorG + spread);',
    '  vec3 col;',
    '  col.r = texture2D(iBg, suvR).r;',
    '  col.g = texture2D(iBg, suvG).g;',
    '  col.b = texture2D(iBg, suvB).b;',

    // 极轻的玻璃体积吸收：中心完全通透，只在边缘微微偏冷
    '  col = mix(col, col * vec3(0.992, 0.996, 1.002), 0.18 + 0.14 * (1.0 - rz));',

    // 菲涅尔：只保留极薄的自然亮边，不画厚圈
    '  float F = 0.04 + 0.96 * pow(1.0 - rz, 5.0);',
    '  vec3 N = vec3(dir, rz);',
    '  col = mix(col, vec3(1.0), F * 0.10);',

    // 主光从上方打下：顶端是宽而柔的白光，不是一枚硬高光点
    '  vec3 L = normalize(vec3(0.06 * sin(uTime * 0.30), 0.92, 0.42));',
    '  float hl = max(dot(reflect(-L, N), vec3(0.0, 0.0, 1.0)), 0.0);',
    '  col += vec3(1.0) * pow(hl, 56.0) * 0.16;',
    '  float topSoft = smoothstep(0.05, 0.75, dir.y) * (1.0 - smoothstep(0.35, 0.98, r));',
    '  col += vec3(1.0) * topSoft * 0.035;',

    // 底部一抹柔和的接触灰，光从下方透进玻璃；没有任何彩虹环
    '  float ao = smoothstep(0.30, 0.98, r) * smoothstep(-0.35, 0.85, -dir.y + dir.x * 0.25);',
    '  col *= 1.0 - ao * 0.085;',
    '  float bottomLight = smoothstep(0.20, 0.95, -dir.y) * (1.0 - smoothstep(0.35, 0.98, r));',
    '  col += vec3(1.0) * bottomLight * 0.025;',

    // 边缘抗锯齿
    '  float aa = smoothstep(1.0, 0.982, r);',
    '  col = mix(outside, col, aa);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}',
  ].join('\n');

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('[liquid-glass] shader error:', gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function create(canvas, opts) {
    if (!canvas) return null;
    const plain = !!(opts && opts.plain);   // 静态球：球外强制纯白
    let textVisible = !(opts && opts.noText);
    const gl = canvas.getContext('webgl', {
      alpha: false, antialias: false, premultipliedAlpha: false,
      preserveDrawingBuffer: !!(opts && opts.preserve),
    })
      || canvas.getContext('experimental-webgl');
    if (!gl) return null;
    const vs = compile(gl, gl.VERTEX_SHADER, VS);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('[liquid-glass] link error:', gl.getProgramInfoLog(prog));
      return null;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const U = {};
    ['iRes', 'iBg', 'uCenter', 'uRadius', 'uProgress', 'uRefract', 'uAberr', 'uTime', 'uPlain'].forEach((k) => {
      U[k] = gl.getUniformLocation(prog, k);
    });

    // 背景场景画布：文字 + 光晕，作为折射纹理
    const scene = document.createElement('canvas');
    const ctx = scene.getContext('2d');
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

    let W = 0, H = 0, DPR = 1;
    function resize() {
      const rect = canvas.getBoundingClientRect();
      DPR = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, Math.round(rect.width * DPR));
      H = Math.max(1, Math.round(rect.height * DPR));
      canvas.width = W; canvas.height = H;
      scene.width = W; scene.height = H;
      gl.viewport(0, 0, W, H);
    }

    // 绘制将被折射的背景：纯白 + 蓝粉光晕 + 文案
    function drawScene(p) {
      const w = scene.width, h = scene.height, s = DPR;
      const t = performance.now() / 1000;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);

      // 蓝粉散射光晕：收拢期增强，极淡雾状（参考是轻微渗透而非大色块）
      const glow = plain ? 0 : Math.max(0, Math.min(1, (p - 0.45) * 2.0));
      if (plain) {
        // 静态球：只用极淡的中性渐变作为可折射纹理，不引入彩色装饰。
        // shader 会把球外强制还原成纯白，所有光影都只从玻璃内部透出来。
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(1, 'rgba(240,244,250,0.10)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      } else if (glow > 0) {
        const blobs = [
          [0.14, 0.42, 0.44, 'rgba(120,205,255,0.07)'],
          [0.87, 0.56, 0.42, 'rgba(255,168,205,0.065)'],
          [0.50, 0.78, 0.48, 'rgba(150,205,255,0.055)'],
          [0.78, 0.24, 0.34, 'rgba(190,170,255,0.05)'],
        ];
        blobs.forEach(([bx, by, br, col], i) => {
          // 极慢的环境光漂移，避免光影像贴图一样死板
          const dx = Math.sin(t * 0.23 + i * 1.7) * 0.025;
          const dy = Math.cos(t * 0.19 + i * 1.3) * 0.02;
          const x = (bx + dx) * w, y = (by + dy) * h;
          const r = br * w * (1 + 0.03 * Math.sin(t * 0.27 + i));
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, col.replace(/[\d.]+\)$/, (glow * (0.85 + 0.15 * Math.sin(t * 0.4 + i))) + ')'));
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        });
      }

      if (!plain && textVisible) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const font = (opts && opts.fontFamily) || '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif';

      // 开场标语：上划早段显示，被球面折射放大
      const copyA = Math.max(0, 1 - p * 2.4);
      if (copyA > 0.01) {
        const g = Math.min(1, p / 0.55);
        const cc = Math.round(31 + 150 * g);
        ctx.globalAlpha = copyA;
        ctx.fillStyle = 'rgb(' + cc + ',' + cc + ',' + Math.min(255, 68 + 150 * g) + ')';
        const fs = 21 * s;
        ctx.font = '700 ' + fs + 'px ' + font;
        const lines = (opts && opts.copyLines) || ['一个全新的', '文件传输方式。'];
        const cy = h * 0.42;
        lines.forEach((line, i) => {
          ctx.fillText(line, w / 2, cy + (i - (lines.length - 1) / 2) * fs * 1.35);
        });
        ctx.globalAlpha = 1;
      }

      // 收拢标语：中段出现并被球面折射染彩边
      const meetA = Math.max(0, Math.min(1, (p - 0.5) / 0.22));
      if (meetA > 0.01) {
        ctx.globalAlpha = meetA;
        ctx.fillStyle = '#1a1a1a';
        ctx.font = '700 ' + (20 * s) + 'px ' + font;
        ctx.fillText((opts && opts.meet) || '认识 Feed。', w / 2, h * 0.57);
        const subA = Math.max(0, Math.min(1, (p - 0.84) / 0.12));
        if (subA > 0.01) {
          ctx.globalAlpha = meetA * subA;
          ctx.fillStyle = '#2d2d2d';
          ctx.font = '600 ' + (14 * s) + 'px ' + font;
          ctx.fillText((opts && opts.meetSub) || '第一个个人文件平台。', w / 2, h * 0.57 + 26 * s);
        }
        ctx.globalAlpha = 1;
      }
      }
    }

    let lastKey = '';
    function render(p, state) {
      if (!W || !H) resize();
      drawScene(p);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene);

      const cx = state.cx * DPR;
      const cy = (H - state.cy * DPR); // 翻转到 gl_FragCoord 坐标（y 向上）
      const radius = state.radius * DPR;
      gl.useProgram(prog);
      gl.uniform2f(U.iRes, W, H);
      gl.uniform1i(U.iBg, 0);
      gl.uniform2f(U.uCenter, cx, cy);
      gl.uniform1f(U.uRadius, radius);
      gl.uniform1f(U.uProgress, p);
      gl.uniform1f(U.uRefract, plain ? 0.40 : 0.38);
      gl.uniform1f(U.uAberr, plain ? 0.010 : 0.028);
      gl.uniform1f(U.uTime, (performance.now() / 1000));
      gl.uniform1f(U.uPlain, plain ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    resize();
    window.addEventListener('resize', resize);
    return {
      render: render,
      resize: resize,
      setTextVisible: function (v) { textVisible = v !== false; },
      state: function () { return { w: W, h: H, dpr: DPR }; },
      destroy: function () {
        window.removeEventListener('resize', resize);
        gl.deleteTexture(tex);
        gl.deleteBuffer(buf);
        gl.deleteProgram(prog);
      },
    };
  }

  window.WBLiquidGlass = { create: create };
})();
