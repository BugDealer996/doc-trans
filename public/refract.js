(function () {
  'use strict';

  // 单遍球面折射：每颗球的贴图先烘焙进图集；片元着色器根据当前球的邻居列表，
  // 把真正位于它后方/旁边的球按球面光线路径采样进自己内部 —— 重叠处会看到邻居的倒像。

  const COLS = 8;
  const ROWS = 6;
  const CELL = 128;
  const MAX_NEIGHBORS = 4;

  const VS = [
    'attribute vec2 aPos;',
    'uniform vec2 uCenterPx;',
    'uniform float uRadiusPx;',
    'uniform vec2 uRes;',
    'varying vec2 vLocal;',
    'void main(){',
    '  vLocal = aPos;',
    '  vec2 px = uCenterPx + aPos * uRadiusPx;',
    '  vec2 clip = px / uRes * 2.0 - 1.0;',
    '  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);',
    '}',
  ].join('\n');

  const FS = [
    'precision mediump float;',
    'varying vec2 vLocal;',
    'uniform sampler2D uAtlas;',
    'uniform vec2 uCell;',
    'uniform vec2 uAtlasPos;',
    'uniform float uOpacity;',
    'uniform float uSeed;',
    'uniform vec4 uNeighbors[4];',
    'uniform float uStrength[4];',
    'uniform int uCount;',
    'void main(){',
    '  vec2 p = vec2(vLocal.x, -vLocal.y);',
    '  float r2 = dot(p,p);',
    '  if(r2 > 1.0) discard;',
    '  float nz = sqrt(max(0.0, 1.0 - r2));',
    // 自身的球面烘焙贴图（已含该照片的折射与色散）
    '  vec3 col = texture2D(uAtlas, uAtlasPos + vLocal * 0.5 * uCell + uCell * 0.5).rgb;',
    // 球面把外界倒像压缩进来：中心近似直通，越靠边倒转越强
    '  float inv = mix(1.0, -0.62, smoothstep(0.10, 0.96, r2));',
    '  vec2 warped = p * inv;',
    '  for(int i=0;i<4;i++){',
    '    if(i >= uCount) break;',
    '    vec4 n = uNeighbors[i];',
    '    vec2 q = (warped - n.xy) / max(0.001, n.z);',
    '    float qr = length(q);',
    '    if(qr < 1.0){',
    '      float colf = mod(n.w, 8.0);',
    '      float rowf = floor(n.w / 8.0);',
    '      vec2 npos = vec2(colf / 8.0, rowf / 6.0);',
    '      vec2 nuv = npos + (vec2(q.x, -q.y) * 0.5 + 0.5) * uCell;',
    '      vec4 nc = texture2D(uAtlas, nuv);',
    '      float edge = smoothstep(1.0, 0.62, qr);',
    '      float w = uStrength[i] * edge * nc.a;',
    '      col = mix(col, nc.rgb, clamp(w, 0.0, 0.94));',
    '    }',
    '  }',
    // 轻菲涅尔 + 定向高光，保留玻璃厚度但不过度发白
    '  float fres = pow(1.0 - nz, 3.0);',
    '  col = mix(col, vec3(0.94, 0.97, 1.0), fres * 0.07);',
    '  vec3 N = vec3(p, nz);',
    '  vec3 L = normalize(vec3(-0.42 + sin(uSeed) * 0.04, 0.56, 0.72));',
    '  float spec = pow(max(0.0, dot(N, L)), 38.0);',
    '  col += vec3(spec * 0.45);',
    // 提亮 + 提饱和，避免叠在白底上发灰：把灰度往亮端推，并放大与灰度的差
    '  float lum = dot(col, vec3(0.299, 0.587, 0.114));',
    '  col = mix(vec3(lum), col, 1.18);',
    '  col = clamp(col * 1.06 + 0.02, 0.0, 1.0);',
    '  float aa = smoothstep(1.0, 0.982, r2);',
    '  gl_FragColor = vec4(col, uOpacity * aa);',
    '}',
  ].join('\n');

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error('shader: ' + log);
    }
    return s;
  }

  function create(canvas, textures) {
    if (!canvas) return null;
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: true })
      || canvas.getContext('experimental-webgl', { alpha: true, premultipliedAlpha: false });
    if (!gl) return null;

    const pr = gl.createProgram();
    gl.attachShader(pr, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(pr, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(pr));
    const aPos = gl.getAttribLocation(pr, 'aPos');
    const u = {};
    ['uCenterPx', 'uRadiusPx', 'uRes', 'uAtlas', 'uCell', 'uAtlasPos', 'uOpacity', 'uSeed',
      'uNeighbors[0]', 'uStrength[0]', 'uCount'].forEach((n) => {
      u[n] = gl.getUniformLocation(pr, n);
    });

    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, -1, 1,
      -1, 1, 1, -1, 1, 1,
    ]), gl.STATIC_DRAW);

    let W = 1, H = 1;
    let dpr = Math.min(2, window.devicePixelRatio || 1);
    let atlasOk = false;

    const atlasCanvas = document.createElement('canvas');
    atlasCanvas.width = COLS * CELL;
    atlasCanvas.height = ROWS * CELL;
    const actx = atlasCanvas.getContext('2d');
    actx.fillStyle = '#f4f6fa';
    actx.fillRect(0, 0, atlasCanvas.width, atlasCanvas.height);
    const atlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    let loaded = 0;
    (textures || []).forEach((url, i) => {
      if (i >= COLS * ROWS) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const x = (i % COLS) * CELL;
        const y = Math.floor(i / COLS) * CELL;
        actx.drawImage(img, x, y, CELL, CELL);
        loaded += 1;
        gl.bindTexture(gl.TEXTURE_2D, atlasTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
        if (loaded >= Math.min(textures.length, COLS * ROWS)) atlasOk = true;
      };
      img.src = url;
    });

    function resize() {
      const r = canvas.getBoundingClientRect();
      const nw = Math.max(1, Math.round(r.width * dpr));
      const nh = Math.max(1, Math.round(r.height * dpr));
      if (nw === W && nh === H) return;
      W = nw; H = nh;
      canvas.width = W; canvas.height = H;
    }

    const neighborData = new Float32Array(MAX_NEIGHBORS * 4);
    const strengthData = new Float32Array(MAX_NEIGHBORS);

    function render(bubbles) {
      resize();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!bubbles || !bubbles.length) return;

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(u.uAtlas, 0);
      gl.uniform2f(u.uCell, 1 / COLS, 1 / ROWS);
      gl.uniform2f(u.uRes, W, H);

      for (let i = 0; i < bubbles.length; i += 1) {
        const b = bubbles[i];
        const radius = Math.max(0.5, b.size * 0.5 * dpr);
        const idx = Math.max(0, Math.min((textures || []).length - 1, b.texIndex || 0));
        gl.uniform2f(u.uCenterPx, b.x * dpr, b.y * dpr);
        gl.uniform1f(u.uRadiusPx, radius);
        gl.uniform2f(u.uAtlasPos, (idx % COLS) / COLS, Math.floor(idx / COLS) / ROWS);
        gl.uniform1f(u.uOpacity, b.opacity);
        gl.uniform1f(u.uSeed, b.seed || 0);

        const list = (b.neighbors || []).slice(0, MAX_NEIGHBORS);
        neighborData.fill(0);
        strengthData.fill(0);
        for (let k = 0; k < list.length; k += 1) {
          const n = list[k];
          neighborData[k * 4] = (n.x - b.x) / radius;
          neighborData[k * 4 + 1] = -(n.y - b.y) / radius;
          neighborData[k * 4 + 2] = Math.max(0.05, (n.size * 0.5 * dpr) / radius);
          neighborData[k * 4 + 3] = n.texIndex || 0;
          strengthData[k] = n.strength || 0;
        }
        gl.uniform4fv(u['uNeighbors[0]'], neighborData);
        gl.uniform1fv(u['uStrength[0]'], strengthData);
        gl.uniform1i(u.uCount, list.length);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    }

    return { render: render, resize: resize, get ready() { return atlasOk; } };
  }

  window.WBRefract = { create: create };
})();
