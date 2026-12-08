/**
 * 液态玻璃背板：WebGL 逐像素圆角矩形折射 + RGB 色散。
 * 刻意不放任何光斑、点阵、彩虹边等装饰——背景是纯色，玻璃只靠透明度和
 * 极轻的边缘弯折体现，避免脏点和斜杠影响视觉。
 */
(function () {
  'use strict';

  const MAX_PANELS = 16;

  const VS = [
    'attribute vec2 aPos;',
    'void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }',
  ].join('\n');

  const FS = [
    'precision highp float;',
    'uniform vec2 iRes;',
    'uniform sampler2D iBg;',
    'uniform vec4 uPanels[16];',
    'uniform float uRadii[16];',
    'uniform int uPanelCount;',
    'uniform float uRefract;',
    'uniform float uAberr;',

    'float smax(float a, float b, float k){',
    '  float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0);',
    '  return mix(b, a, h) + k * h * (1.0 - h);',
    '}',

    'float sdRoundRect(vec2 p, vec2 b, float r){',
    '  vec2 q = abs(p) - b + r;',
    '  float m = smax(q.x, q.y, r * 1.3);',
    '  return min(m, 0.0) + length(max(q, 0.0)) - r;',
    '}',

    'vec3 glassLayer(vec3 base, vec2 fc, vec2 uv, vec4 panel, float rad){',
    '  vec2 p = fc - panel.xy;',
    '  float d = sdRoundRect(p, panel.zw, rad);',
    '  if(d > 0.0){',
    '    float sh = (1.0 - smoothstep(0.0, 22.0, d)) * 0.05;',
    '    return base * (1.0 - sh);',
    '  }',

    '  float e = 1.5;',
    '  vec2 n = normalize(vec2(',
    '    sdRoundRect(p + vec2(e, 0.0), panel.zw, rad) - d,',
    '    sdRoundRect(p + vec2(0.0, e), panel.zw, rad) - d',
    '  ));',
    '  float depth = clamp(-d / 180.0, 0.0, 1.0);',
    '  float bend = (1.0 - depth) * (1.0 - depth);',
    '  vec2 suv = uv - n * bend * uRefract * 82.0 / iRes;',
    '  float dis = bend * uAberr * 17.0;',
    '  vec3 col;',
    '  col.r = texture2D(iBg, suv + n * dis / iRes).r;',
    '  col.g = texture2D(iBg, suv).g;',
    '  col.b = texture2D(iBg, suv - n * dis / iRes).b;',
    '  col = mix(col, vec3(1.0), 0.24);',
    // 极细的白色边缘高光，让玻璃卡在浅色背景上自然显形（无描边、无脏点）
    '  float rim = smoothstep(-3.0, 0.0, d) * (1.0 - smoothstep(0.0, 2.0, d));',
    '  col = mix(col, vec3(1.0), rim * 0.72);',
    '  float aa = 1.0 - smoothstep(-1.0, 1.0, d);',
    '  return mix(base, col, aa);',
    '}',

    'void main(){',
    '  vec2 fc = gl_FragCoord.xy;',
    '  vec2 uv = fc / iRes;',
    '  vec3 col = texture2D(iBg, uv).rgb;',
    '  for(int i = 0; i < 16; i++){',
    '    if(i >= uPanelCount) break;',
    '    col = glassLayer(col, fc, uv, uPanels[i], uRadii[i]);',
    '  }',
    '  gl_FragColor = vec4(col, 1.0);',
    '}',
  ].join('\n');

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('[desktop-glass] shader error:', gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function mount(canvas, opts) {
    if (!canvas) return null;
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false })
      || canvas.getContext('experimental-webgl');
    if (!gl) { canvas.style.display = 'none'; return null; }

    const vs = compile(gl, gl.VERTEX_SHADER, VS);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) { canvas.style.display = 'none'; return null; }
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('[desktop-glass] link error:', gl.getProgramInfoLog(prog));
      canvas.style.display = 'none';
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
    ['iRes', 'iBg', 'uPanels[0]', 'uRadii[0]', 'uPanelCount', 'uRefract', 'uAberr'].forEach((k) => {
      U[k] = gl.getUniformLocation(prog, k);
    });

    const scene = document.createElement('canvas');
    const ctx = scene.getContext('2d');
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

    let W = 0, H = 0, DPR = 1, raf = 0;
    const follow = !!(opts && opts.follow);
    const panelSource = opts && typeof opts.panels === 'function' ? opts.panels : null;
    const staticRaw = panelSource ? null : ((opts && opts.panels) || (opts && opts.panel ? [opts.panel] : []));
    function currentPanels() {
      const raw = panelSource ? panelSource() : staticRaw;
      return (Array.isArray(raw) ? raw : []).slice(0, MAX_PANELS);
    }
    const packed = new Float32Array(MAX_PANELS * 4);
    const packedR = new Float32Array(MAX_PANELS);

    function resize() {
      const rect = canvas.getBoundingClientRect();
      DPR = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, Math.round(rect.width * DPR));
      H = Math.max(1, Math.round(rect.height * DPR));
      canvas.width = W;
      canvas.height = H;
      scene.width = W;
      scene.height = H;
      gl.viewport(0, 0, W, H);
    }

    // 纯色背景：不给玻璃塞光斑/点阵，避免折射后变成脏点
    function drawScene() {
      const src = opts && opts.sourceCanvas;
      if (src) {
        // 直接取底层 WebGL 场景的对应区域，保证玻璃卡外沿与背景无缝衔接
        const sr = src.getBoundingClientRect();
        const cr = canvas.getBoundingClientRect();
        const sx = (cr.left - sr.left) * DPR, sy = (cr.top - sr.top) * DPR;
        const sw = Math.max(1, cr.width * DPR), sh = Math.max(1, cr.height * DPR);
        ctx.clearRect(0, 0, scene.width, scene.height);
        try { ctx.drawImage(src, sx, sy, sw, sh, 0, 0, scene.width, scene.height); }
        catch (e) {
          ctx.fillStyle = (opts && opts.bgColor) || '#ffffff';
          ctx.fillRect(0, 0, scene.width, scene.height);
        }
      } else {
        const w = scene.width, h = scene.height;
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, (opts && opts.bgColor) || '#f7f9ff');
        g.addColorStop(1, '#eef3ff');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }

    function packPanels() {
      const vh = canvas.clientHeight || window.innerHeight || H / DPR;
      const cr = canvas.getBoundingClientRect();
      let count = 0;
      currentPanels().forEach((el) => {
        if (!el || count >= MAX_PANELS) return;
        const b = el.getBoundingClientRect();
        if (b.width < 2 || b.height < 2 || b.bottom < -40 || b.top > vh + 40) return;
        const o = count * 4;
        packed[o] = (b.left - (follow ? cr.left : 0) + b.width / 2) * DPR;
        packed[o + 1] = ((follow ? cr.bottom : vh) - b.top - b.height / 2) * DPR;
        packed[o + 2] = Math.max(1, b.width / 2) * DPR;
        packed[o + 3] = Math.max(1, b.height / 2) * DPR;
        const custom = parseFloat(el.dataset && el.dataset.glassRadius);
        packedR[count] = (isFinite(custom) ? custom : ((opts && opts.radius) || 22)) * DPR;
        count += 1;
      });
      return count;
    }

    let lastFW = 0, lastFH = 0;
    function render() {
      raf = requestAnimationFrame(render);
      if (follow) {
        const primary = currentPanels()[0];
        const b = primary ? primary.getBoundingClientRect() : null;
        if (b && b.width > 2 && b.height > 2) {
          canvas.style.left = b.left + 'px';
          canvas.style.top = b.top + 'px';
          canvas.style.width = b.width + 'px';
          canvas.style.height = b.height + 'px';
          if (Math.abs(b.width - lastFW) > 1 || Math.abs(b.height - lastFH) > 1) {
            lastFW = b.width; lastFH = b.height; resize();
          }
        } else {
          canvas.style.width = '0px'; canvas.style.height = '0px';
        }
      }
      if (!W || !H) resize();
      drawScene();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene);

      const count = packPanels();
      gl.useProgram(prog);
      gl.uniform2f(U.iRes, W, H);
      gl.uniform1i(U.iBg, 0);
      gl.uniform4fv(U['uPanels[0]'], packed);
      gl.uniform1fv(U['uRadii[0]'], packedR);
      gl.uniform1i(U.uPanelCount, count);
      gl.uniform1f(U.uRefract, (opts && opts.refract) != null ? opts.refract : 0.30);
      gl.uniform1f(U.uAberr, (opts && opts.aberr) != null ? opts.aberr : 0.02);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    resize();
    window.addEventListener('resize', resize, { passive: true });
    raf = requestAnimationFrame(render);
    return {
      resize: resize,
      destroy: function () {
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
        gl.deleteTexture(tex);
        gl.deleteBuffer(buf);
        gl.deleteProgram(prog);
      },
    };
  }

  window.WBDesktopGlass = { mount: mount };
})();
