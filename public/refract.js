(function () {
  'use strict';

  // 真正的实时折射：两遍渲染。
  // Pass 1 把所有玻璃球（基础贴图）画进一张场景纹理；
  // Pass 2 每个球用 Snell 定律反算光线，采样场景纹理 —— 因此球会折射到旁边的球。
  // 白底上单独一颗球看不出折射，密集堆叠时互相折射才显现，和参考视频一致。

  const MAX = 96;
  const CELL = 128;
  const COLS = 8;
  const ROWS = 4;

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

  // Pass 1：把球的基础折射贴图写进场景纹理
  const FS_SCENE = [
    'precision mediump float;',
    'varying vec2 vLocal;',
    'uniform sampler2D uAtlas;',
    'uniform vec2 uCell;',
    'uniform vec2 uAtlasPos;',
    'uniform float uOpacity;',
    'void main(){',
    '  float r2 = dot(vLocal,vLocal);',
    '  if(r2 > 1.0) discard;',
    '  vec2 uv = uAtlasPos + (vLocal * 0.5 + 0.5) * uCell;',
    '  vec4 c = texture2D(uAtlas, uv);',
    '  gl_FragColor = vec4(c.rgb, c.a * uOpacity);',
    '}',
  ].join('\n');

  // Pass 2：球面 Snell 折射采样场景纹理，含边缘色散、菲涅尔与高光
  const FS_REFRACT = [
    'precision mediump float;',
    'varying vec2 vLocal;',
    'uniform sampler2D uScene;',
    'uniform vec2 uCenterPx;',
    'uniform float uRadiusPx;',
    'uniform vec2 uRes;',
    'uniform float uOpacity;',
    'uniform float uSeed;',
    'void main(){',
    '  vec2 p = vec2(vLocal.x, -vLocal.y);',
    '  float r2 = dot(p,p);',
    '  if(r2 > 1.0) discard;',
    '  float nz = sqrt(max(0.0, 1.0 - r2));',
    // 真实玻璃球成像：中心近似直通，越靠边缘越把背后的景象倒转、压缩折进来。
    // 用「镜像采样」让每颗球都能看到邻居的倒像，白底上也能明显看出折射。
    '  float k = (1.0 - nz);',
    '  float inv = mix(1.0, -0.72, smoothstep(0.18, 0.92, r2));',
    '  vec2 pR = p * inv * (1.0 - k * 0.20) * 1.06;',
    '  vec2 pG = p * inv;',
    '  vec2 pB = p * inv * (1.0 + k * 0.20) * 0.94;',
    '  vec2 uvR = (uCenterPx + pR * uRadiusPx) / uRes;',
    '  vec2 uvG = (uCenterPx + pG * uRadiusPx) / uRes;',
    '  vec2 uvB = (uCenterPx + pB * uRadiusPx) / uRes;',
    '  uvR.y = 1.0 - uvR.y; uvG.y = 1.0 - uvG.y; uvB.y = 1.0 - uvB.y;',
    '  vec3 col = vec3(',
    '    texture2D(uScene, clamp(uvR,0.001,0.999)).r,',
    '    texture2D(uScene, clamp(uvG,0.001,0.999)).g,',
    '    texture2D(uScene, clamp(uvB,0.001,0.999)).b',
    '  );',
    // 场景外（球背后的空白）用极淡的冷色，避免黑边
    '  float inside = texture2D(uScene, clamp(uvG,0.001,0.999)).a;',
    '  col = mix(vec3(0.955,0.968,0.988), col, inside);',
    // 菲涅尔边缘：越靠边越偏冷白，形成玻璃厚度感
    '  float fres = pow(1.0 - nz, 3.2);',
    '  col = mix(col, vec3(0.86,0.92,1.0), fres * 0.30);',
    // 定向高光（左上光源），随球体轻微视差
    '  vec3 n = vec3(p, nz);',
    '  vec3 L = normalize(vec3(-0.42 + sin(uSeed)*0.05, 0.56, 0.72));',
    '  float spec = pow(max(0.0, dot(n,L)), 34.0);',
    '  col += vec3(spec * 0.62);',
    '  float spec2 = pow(max(0.0, dot(n, normalize(vec3(0.55,-0.42,0.6)))), 60.0);',
    '  col += vec3(spec2 * 0.20);',
    // 底部内阴影，增加球体积
    '  float shade = smoothstep(0.35, 1.0, -p.x*0.35 - p.y*0.45) * 0.10;',
    '  col *= (1.0 - shade);',
    '  gl_FragColor = vec4(col, uOpacity);',
    '}',
  ].join('\n');

  const FS_COPY = [
    'precision mediump float;',
    'varying vec2 vLocal;',
    'uniform sampler2D uTex;',
    'void main(){',
    '  vec2 uv = vLocal * 0.5 + 0.5;',
    '  gl_FragColor = texture2D(uTex, vec2(uv.x, 1.0 - uv.y));',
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

  function program(gl, vs, fs, attrs, uniforms) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const out = { p: p, a: {}, u: {} };
    attrs.forEach((n) => { out.a[n] = gl.getAttribLocation(p, n); });
    uniforms.forEach((n) => { out.u[n] = gl.getUniformLocation(p, n); });
    return out;
  }

  function create(canvas, textures) {
    if (!canvas) return null;
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: true })
      || canvas.getContext('experimental-webgl', { alpha: true, premultipliedAlpha: false });
    if (!gl) return null;

    let W = 1, H = 1;
    let atlasOk = false;
    let dpr = Math.min(2, window.devicePixelRatio || 1);

    const pScene = program(gl, VS, FS_SCENE, ['aPos'], ['uCenterPx', 'uRadiusPx', 'uRes', 'uAtlas', 'uCell', 'uAtlasPos', 'uOpacity']);
    const pRefract = program(gl, VS, FS_REFRACT, ['aPos'], ['uCenterPx', 'uRadiusPx', 'uRes', 'uScene', 'uOpacity', 'uSeed']);
    const pCopy = program(gl, VS, FS_COPY, ['aPos'], ['uTex']);

    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, -1, 1,
      -1, 1, 1, -1, 1, 1,
    ]), gl.STATIC_DRAW);

    // 图集：把 31 张烘焙球面贴图打进一张 1024×512 纹理
    const atlasCanvas = document.createElement('canvas');
    atlasCanvas.width = COLS * CELL;
    atlasCanvas.height = ROWS * CELL;
    const actx = atlasCanvas.getContext('2d');
    actx.fillStyle = '#f4f6fa';
    actx.fillRect(0, 0, atlasCanvas.width, atlasCanvas.height);
    const atlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([244, 246, 250, 255]));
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

    // 场景 FBO
    let sceneTex = gl.createTexture();
    let fbo = gl.createFramebuffer();
    function resizeScene() {
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    function resize() {
      const r = canvas.getBoundingClientRect();
      const nw = Math.max(1, Math.round(r.width * dpr));
      const nh = Math.max(1, Math.round(r.height * dpr));
      if (nw === W && nh === H) return;
      W = nw; H = nh;
      canvas.width = W; canvas.height = H;
      resizeScene();
    }

    function bindQuad(pr) {
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(pr.a.aPos);
      gl.vertexAttribPointer(pr.a.aPos, 2, gl.FLOAT, false, 0, 0);
    }

    function setBall(pr, b) {
      gl.uniform2f(pr.u.uCenterPx, b.x * dpr, b.y * dpr);
      gl.uniform1f(pr.u.uRadiusPx, Math.max(0.5, b.size * 0.5 * dpr));
      gl.uniform2f(pr.u.uRes, W, H);
      gl.uniform1f(pr.u.uOpacity, b.opacity);
    }

    function render(bubbles) {
      if (!bubbles || !bubbles.length) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, W, H);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return;
      }
      resize();
      const list = bubbles.slice(0, MAX);

      // Pass 1：场景纹理
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(pScene.p);
      bindQuad(pScene);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(pScene.u.uAtlas, 0);
      gl.uniform2f(pScene.u.uCell, 1 / COLS, 1 / ROWS);
      for (let i = 0; i < list.length; i += 1) {
        const b = list[i];
        const idx = Math.max(0, Math.min(textures.length - 1, b.texIndex || 0));
        gl.uniform2f(pScene.u.uAtlasPos, (idx % COLS) / COLS, Math.floor(idx / COLS) / ROWS);
        setBall(pScene, b);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      // Pass 2：屏幕，先铺场景，再逐球折射（球的绘制顺序 = 视觉叠放顺序）
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.useProgram(pCopy.p);
      bindQuad(pCopy);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.uniform1i(pCopy.u.uTex, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      gl.useProgram(pRefract.p);
      bindQuad(pRefract);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.uniform1i(pRefract.u.uScene, 0);
      for (let i = 0; i < list.length; i += 1) {
        const b = list[i];
        setBall(pRefract, b);
        gl.uniform1f(pRefract.u.uSeed, b.seed || 0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    }

    return { render: render, resize: resize, get ready() { return atlasOk; } };
  }

  window.WBRefract = { create: create };
})();
