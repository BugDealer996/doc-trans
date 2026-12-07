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
    'uniform float uRefract;',    // 球面折射强度（0~1）
    'uniform float uAberr;',      // 色散强度
    'uniform float uTime;',
    'const float PI = 3.14159265359;',

    // 球面法线方向的薄膜干涉色：随角度与半径产生连续彩环
    'vec3 film(float ang, float r){',
    '  float h = ang / (2.0*PI) + r * 1.6;',
    '  vec3 c = 0.5 + 0.5 * cos(2.0*PI * (h + vec3(0.0, 0.33, 0.67)));',
    '  return c;',
    '}',

    'void main(){',
    '  vec2 fc = gl_FragCoord.xy;',
    '  vec2 uv = fc / iRes;',                // y 向上；纹理已 FLIP_Y，故直接对应
    '  vec2 c = fc - uCenter;',
    '  float r = length(c) / max(uRadius, 1.0);',
    '  vec3 bg = texture2D(iBg, uv).rgb;',

    // 球外：清晰原图
    '  if(r > 1.0){ gl_FragColor = vec4(bg, 1.0); return; }',

    // 球面法线 z 与圆映射 falloff（越靠边弯折越强）
    '  float rz = sqrt(max(1.0 - r*r, 0.0));',
    '  float falloff = 1.0 - rz;',
    '  vec2 dir = c / max(length(c), 1e-4);',
    '  vec2 grad = vec2(dir.x, dir.y);',     // uv 与 fc 同向（已 FLIP）

    // 球面折射位移：向球心方向压缩采样（厚透镜放大）
    '  float bend = falloff * uRefract * uRadius;',
    '  vec2 suv = uv - grad * bend / iRes;',
    // 厚透镜整体放大：以球心为锚向内收缩
    '  vec2 cuv = uCenter / iRes;',
    '  float zoom = 1.0 + 0.22 * uProgress;',
    '  suv = cuv + (suv - cuv) / zoom;',

    // 色散：R/B 沿折射方向反向偏移，G 不偏（避免整体偏色/发黄）
    '  float dis = falloff * uAberr * uRadius;',
    '  vec3 col;',
    '  col.r = texture2D(iBg, suv + grad * dis / iRes).r;',
    '  col.g = texture2D(iBg, suv).g;',
    '  col.b = texture2D(iBg, suv - grad * dis / iRes).b;',

    // 冷调玻璃体积色（极淡）
    '  col = mix(col, col*vec3(0.96,0.98,1.02) + vec3(0.01), 0.16);',

    // 顶部青蓝高光弧：上划早中期明显，收拢后减弱
    '  float topArc = smoothstep(0.15, 0.95, -dir.y) * pow(1.0 - rz, 0.55);',
    '  float arcWin = smoothstep(0.05, 0.3, uProgress) * (1.0 - smoothstep(0.55, 0.85, uProgress));',
    '  col += vec3(0.36, 0.82, 1.0) * topArc * arcWin * 0.55;',

    // 下半圈薄膜彩虹色散：收拢期增强，像 Wabi 收拢时爆出的彩环
    '  float bottom = smoothstep(-0.1, 0.9, dir.y);',
    '  float rimBand = smoothstep(0.62, 0.98, r) * (1.0 - smoothstep(0.985, 1.0, r));',
    '  float dispWin = smoothstep(0.45, 0.8, uProgress);',
    '  vec3 rainbow = film(atan(c.y, c.x), r);',
    '  col += rainbow * rimBand * bottom * dispWin * 0.50;',
    // 球内下方倒影彩带
    '  float innerBand = smoothstep(0.35, 0.85, r) * (1.0 - smoothstep(0.85, 0.98, r)) * bottom;',
    '  col += rainbow * innerBand * dispWin * 0.15;',

    // 菲涅尔边缘高光
    '  float fres = pow(1.0 - rz, 3.0);',
    '  col += vec3(0.88, 0.93, 1.0) * fres * 0.22;',

    // 内圈暗边（玻璃厚度）—— 收拢的小球要极淡，避免塑料描边感
    '  float edgeDark = mix(1.0, 0.82, 1.0 - smoothstep(0.0, 0.35, uProgress));',
    '  col *= mix(edgeDark, 1.0, smoothstep(1.0, 0.80, r));',

    // 边缘抗锯齿
    '  float aa = smoothstep(1.0, 0.982, r);',
    '  col = mix(bg, col, aa);',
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
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false })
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
    ['iRes', 'iBg', 'uCenter', 'uRadius', 'uProgress', 'uRefract', 'uAberr', 'uTime'].forEach((k) => {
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
      const plain = !!(opts && opts.plain);   // 上传阶段静态球：不绘制开场文案
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);

      // 蓝粉散射光晕：收拢期增强，极淡雾状（参考是轻微渗透而非大色块）
      const glow = plain ? 0 : Math.max(0, Math.min(1, (p - 0.45) * 2.0));
      if (plain) {
        // 只给一层极淡的中性渐变，让球面折射有可采样的层次，不加彩色装饰
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(1, 'rgba(235,243,255,0.18)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      } else if (glow > 0) {
        const blobs = [
          [0.14, 0.42, 0.44, 'rgba(120,205,255,0.07)'],
          [0.87, 0.56, 0.42, 'rgba(255,168,205,0.065)'],
          [0.50, 0.78, 0.48, 'rgba(150,205,255,0.055)'],
          [0.78, 0.24, 0.34, 'rgba(190,170,255,0.05)'],
        ];
        blobs.forEach(([bx, by, br, col]) => {
          const x = bx * w, y = by * h, r = br * w;
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, col.replace(/[\d.]+\)$/, (glow * 0.9) + ')'));
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        });
      }

      if (!plain) {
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
      gl.uniform1f(U.uRefract, 0.38);
      gl.uniform1f(U.uAberr, 0.028);
      gl.uniform1f(U.uTime, (performance.now() / 1000));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    resize();
    window.addEventListener('resize', resize);
    return {
      render: render,
      resize: resize,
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
