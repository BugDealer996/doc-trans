/**
 * 文件夹卡片：CSS glassmorphism（淡雾玻璃 + 顶部标签 + 暖光晕 + 探出的文件卡片）。
 * JS 只负责鼠标跟随倾斜与 filled 状态，视觉全部交给 CSS。
 * 弹窗面板仍用 WebGL 渲染无色磨砂玻璃（见 PANEL_FS）。
 */
(function () {
  'use strict';

  const VS = [
    'attribute vec2 aPos;',
    'void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }',
  ].join('\n');

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('[folder-glass] shader error:', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  }

  /* ---------- 文件夹卡片：鼠标跟随倾斜 + filled 状态 ---------- */
  function mount(toggle) {
    if (!toggle) return null;
    const wrap = toggle.querySelector('.fg-wrap') || toggle;
    const fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    let raf = 0, tx = 0, ty = 0, cx = 0, cy = 0;

    function onMove(e) {
      if (!fine) return;
      const r = wrap.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      ty = nx * 12;   // 绕 Y 轴
      tx = -ny * 10;  // 绕 X 轴
    }
    function onLeave() { tx = 0; ty = 0; }
    function tick() {
      cx += (tx - cx) * 0.14;
      cy += (ty - cy) * 0.14;
      wrap.style.transform = 'rotateX(' + cx.toFixed(2) + 'deg) rotateY(' + cy.toFixed(2) + 'deg)';
      raf = requestAnimationFrame(tick);
    }
    if (fine) {
      toggle.addEventListener('mousemove', onMove);
      toggle.addEventListener('mouseleave', onLeave);
      raf = requestAnimationFrame(tick);
    }
    return {
      setFilled: function (v) {
        toggle.classList.toggle('filled', !!v);
        const sub = toggle.querySelector('.fg-sub');
        if (sub) {
          const n = Number(toggle.querySelector('.folder-badge') && toggle.querySelector('.folder-badge').textContent) || 0;
          sub.textContent = n > 0 ? (n + (n === 1 ? ' item' : ' items')) : 'No files';
        }
      },
      resize: function () {},
      destroy: function () {
        cancelAnimationFrame(raf);
        toggle.removeEventListener('mousemove', onMove);
        toggle.removeEventListener('mouseleave', onLeave);
      },
    };
  }

  /* ---------- 弹窗磨砂玻璃面板 ---------- */
  const PANEL_FS = [
    'precision highp float;',
    'uniform vec2 iRes;',
    'uniform float uTime;',
    'uniform float uRadius;',
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }',
    'float vnoise(vec2 p){',
    '  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);',
    '  return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x),',
    '             mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y);',
    '}',
    'float sdRR(vec2 p, vec2 b, float r){',
    '  vec2 q = abs(p) - b + r;',
    '  return min(max(q.x,q.y),0.0) + length(max(q,0.0)) - r;',
    '}',
    'void main(){',
    '  vec2 fc = gl_FragCoord.xy;',
    '  vec2 uv = fc / iRes;',
    '  vec2 ctr = iRes * 0.5;',
    '  float d = sdRR(fc - ctr, ctr - vec2(1.0), uRadius);',
    '  if(d > 1.0){',
    '    float sh = exp(-d/10.0) * 0.16;',
    '    gl_FragColor = vec4(0.55,0.63,0.78, sh); return;',
    '  }',
    // 无色磨砂底 + 缓慢流动噪点
    '  float t = uTime*0.08;',
    '  float g1 = vnoise(fc*0.06 + vec2(t,-t)) - 0.5;',
    '  float g2 = vnoise(fc*0.02 - t) - 0.5;',
    '  vec3 col = mix(vec3(0.94,0.96,1.0), vec3(0.99,0.99,1.0), uv.y);',
    '  col += vec3(g1*0.025 + g2*0.02);',
    // 镜下柔光
    '  float sheen = smoothstep(0.1,0.95, uv.x*0.55 + (1.0-uv.y)*0.45) * 0.06;',
    '  col += vec3(sheen);',
    // 边框亮线
    '  float rim = smoothstep(-3.0,-0.5,d) * (1.0 - smoothstep(-0.5,1.5,d));',
    '  col = mix(col, vec3(1.0), rim*0.9);',
    '  float aa = 1.0 - smoothstep(-1.0,1.0,d);',
    '  gl_FragColor = vec4(col, aa*0.96);',
    '}',
  ].join('\n');

  function mountPanel(canvas) {
    // 弹窗改用纯 CSS 毛玻璃（.folder-panel），不再用 WebGL，避免噪声斑块
    if (!canvas) return null;
    return { refresh: function () {}, setActive: function () {}, destroy: function () {} };
    /* eslint-disable no-unreachable */
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: false })
      || canvas.getContext('experimental-webgl');
    if (!gl) return null;
    const vs = compile(gl, gl.VERTEX_SHADER, VS);
    const fs = compile(gl, gl.FRAGMENT_SHADER, PANEL_FS);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    const U = {};
    ['iRes','uTime','uRadius'].forEach((k) => { U[k] = gl.getUniformLocation(prog, k); });

    let W = 1, H = 1, DPR = 1, raf = 0, active = true;
    function resize() {
      const rect = canvas.getBoundingClientRect();
      DPR = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, Math.round((rect.width||380)*DPR));
      H = Math.max(1, Math.round((rect.height||300)*DPR));
      canvas.width = W; canvas.height = H;
      gl.viewport(0, 0, W, H);
    }
    function frame() {
      raf = requestAnimationFrame(frame);
      if (!active || !W || !H) return;
      gl.useProgram(prog);
      gl.uniform2f(U.iRes, W, H);
      gl.uniform1f(U.uTime, performance.now()/1000);
      gl.uniform1f(U.uRadius, 20*DPR);
      gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    resize();
    window.addEventListener('resize', resize);
    frame();
    return {
      refresh: function () { resize(); },
      setActive: function (v) { active = v; },
      destroy: function () { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); gl.deleteBuffer(buf); gl.deleteProgram(prog); },
    };
  }

  window.WBFolderGlass = { mount: mount, mountPanel: mountPanel };
})();
