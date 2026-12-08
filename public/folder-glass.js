/**
 * 液态玻璃文件夹：WebGL 逐像素渲染，不用 CSS 堆叠。
 * 视觉：蓝色磨砂文件夹 + 从 folder 口探出的白色文件卡片（绿色图标 + 灰色文字线）。
 * 有文件时卡片随 uFill 平滑升起，空文件夹时只剩蓝色本体。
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
    'uniform float uTime;',
    'uniform float uFill;',

    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }',
    'float vnoise(vec2 p){',
    '  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);',
    '  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),',
    '             mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x), f.y);',
    '}',
    'float sdRR(vec2 p, vec2 b, float r){',
    '  vec2 q=abs(p)-b+r; return min(max(q.x,q.y),0.0)+length(max(q,0.0))-r;',
    '}',
    'vec2 rot2(vec2 p, float a){ float c=cos(a), s=sin(a); return vec2(c*p.x-s*p.y, s*p.x+c*p.y); }',
    'float sdCard(vec2 p, vec2 c, vec2 b, float r, float a){ return sdRR(rot2(p-c,-a), b, r); }',
    'float edge(float d, float px){ return 1.0 - smoothstep(-px, px, d); }',
    // straight-alpha over
    'void over(inout vec3 cd, inout float ad, vec3 cs, float as){',
    '  float ao = as + ad*(1.0-as);',
    '  if(ao > 0.0001) cd = (cs*as + cd*ad*(1.0-as))/ao;',
    '  ad = ao;',
    '}',

    'void main(){',
    '  vec2 fc = gl_FragCoord.xy;',
    '  float H = iRes.y, A = iRes.x/iRes.y;',
    '  vec2 p = fc / H;',       // p.y in [0,1], p.x in [0,A]
    '  float px = 1.0/H;',
    '  float cx = A*0.5;',
    '  vec3 col = vec3(0.0);',
    '  float alpha = 0.0;',

    // 底部柔和投影
    '  float shD = sdRR(p - vec2(cx, 0.30), vec2(A*0.40, 0.26), 0.06);',
    '  float sh = exp(-max(shD,0.0)*H/7.0) * 0.30;',
    '  over(col, alpha, vec3(0.13,0.26,0.50), sh);',

    // 文件夹后壁（卡片从它与前袋之间探出）
    '  float backD = sdRR(p - vec2(cx, 0.49), vec2(A*0.34, 0.26), 0.05);',
    '  float backA = edge(backD, px);',
    '  vec3 backCol = mix(vec3(0.15,0.45,0.82), vec3(0.30,0.62,0.94), clamp(p.y,0.0,1.0));',
    '  backCol += (vnoise(p*H*0.05)-0.5)*0.03;',
    '  over(col, alpha, backCol, backA);',

    // 有文件时，卡片从袋口向上探出
    '  float lift = smoothstep(0.0, 1.0, uFill);',
    '  float rise = mix(-0.30, 0.0, lift);',
    '  float amt = smoothstep(0.03, 0.45, uFill);',
    '  float a1 = -0.16, a2 = 0.10;',
    '  vec2 c1 = vec2(cx - A*0.10, 0.54 + rise);',
    '  vec2 c2 = vec2(cx + A*0.085, 0.57 + rise);',
    '  vec2 b1 = vec2(A*0.235, 0.30), b2 = vec2(A*0.235, 0.30);',

    // 后面那张卡片（纯白）
    '  float d1s = sdCard(p, c1+vec2(0.0,-0.018), b1+vec2(0.004,0.004), 0.026, a1);',
    '  float d1  = sdCard(p, c1, b1, 0.024, a1);',
    '  over(col, alpha, vec3(0.55,0.62,0.72), edge(d1s,px)*amt*0.55);',
    '  over(col, alpha, vec3(0.93,0.95,0.98), edge(d1,px)*amt);',

    // 前面那张卡片（带绿色图标 + 文字线）
    '  float d2s = sdCard(p, c2+vec2(0.0,-0.018), b2+vec2(0.004,0.004), 0.026, a2);',
    '  float d2  = sdCard(p, c2, b2, 0.024, a2);',
    '  over(col, alpha, vec3(0.52,0.60,0.72), edge(d2s,px)*amt*0.60);',
    '  vec3 cc = vec3(0.98,0.99,1.0) * (0.97+0.03*clamp(p.y,0.0,1.0));',
    '  over(col, alpha, cc, edge(d2,px)*amt);',

    '  vec2 lf = rot2(p - c2, -a2);',
    '  float clip = edge(d2, px) * amt;',
    // 绿色表格图标
    '  float ic = sdRR(lf - vec2(-A*0.115, 0.18), vec2(0.050,0.050), 0.012);',
    '  over(col, alpha, vec3(0.11,0.70,0.42), edge(ic,px)*clip);',
    '  for(int i=0;i<2;i++){ for(int j=0;j<2;j++){',
    '    vec2 o = vec2(-A*0.115 + (float(i)-0.5)*0.042, 0.18 + (float(j)-0.5)*0.042);',
    '    float dt = sdRR(lf - o, vec2(0.009), 0.003);',
    '    over(col, alpha, vec3(1.0), edge(dt,px)*clip);',
    '  }}',
    // 文字线
    '  float l1 = sdRR(lf - vec2(A*0.11, 0.195), vec2(A*0.155, 0.011), 0.005);',
    '  over(col, alpha, vec3(0.55,0.61,0.70), edge(l1,px)*clip);',
    '  float l2 = sdRR(lf - vec2(A*0.07, 0.115), vec2(A*0.105, 0.009), 0.004);',
    '  over(col, alpha, vec3(0.66,0.71,0.78), edge(l2,px)*clip);',
    '  float gb = sdRR(lf - vec2(-A*0.01, 0.045), vec2(A*0.205, 0.020), 0.008);',
    '  over(col, alpha, vec3(0.76,0.90,0.82), edge(gb,px)*clip);',

    // 文件夹前袋（磨砂蓝，盖住卡片底部）
    '  float frontD = sdRR(p - vec2(cx, 0.28), vec2(A*0.375, 0.235), 0.055);',
    '  float frontA = edge(frontD, px);',
    '  vec3 fcol = mix(vec3(0.58,0.80,0.98), vec3(0.18,0.50,0.90), clamp(p.y/0.54,0.0,1.0));',
    '  float g = vnoise(p*H*0.09 + vec2(uTime*0.03,-uTime*0.02))-0.5;',
    '  fcol += g*0.035;',
    '  fcol += vec3(0.10,0.14,0.20)*smoothstep(0.15,0.95, p.x/A*0.55 + p.y*0.45);',
    '  fcol = mix(fcol, fcol+vec3(0.10,0.12,0.14), lift*0.5);',
    '  over(col, alpha, fcol, frontA);',

    // 袋口高光 + 边缘亮线
    '  float lip = smoothstep(0.48,0.515,p.y) * (1.0-smoothstep(0.515,0.53,p.y)) * frontA;',
    '  col = mix(col, vec3(0.88,0.95,1.0), lip*0.35);',
    '  float rim = smoothstep(-2.5*px,0.0,frontD)*(1.0-smoothstep(0.0,1.5*px,frontD));',
    '  col = mix(col, vec3(0.80,0.90,1.0), rim*0.55);',
    '  float rim2 = smoothstep(-2.5*px,0.0,backD)*(1.0-smoothstep(0.0,1.5*px,backD));',
    '  col = mix(col, vec3(0.45,0.70,0.98), rim2*0.35*(1.0-frontA));',

    '  gl_FragColor = vec4(col, alpha);',
    '}',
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

  function mount(canvas) {
    if (!canvas) return null;
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: false })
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
      console.warn('[folder-glass] link error:', gl.getProgramInfoLog(prog));
      return null;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const U = {};
    ['iRes','uTime','uFill'].forEach((k) => { U[k] = gl.getUniformLocation(prog, k); });

    let W = 1, H = 1, DPR = 1;
    function resize() {
      const rect = canvas.getBoundingClientRect();
      DPR = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(1, Math.round((rect.width || 104) * DPR));
      H = Math.max(1, Math.round((rect.height || 104) * DPR));
      canvas.width = W; canvas.height = H;
      gl.viewport(0, 0, W, H);
    }

    let fill = 0, targetFill = 0, raf = 0;
    function frame() {
      fill += (targetFill - fill) * 0.12;
      gl.useProgram(prog);
      gl.uniform2f(U.iRes, W, H);
      gl.uniform1f(U.uTime, performance.now()/1000);
      gl.uniform1f(U.uFill, fill);
      gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener('resize', resize);
    frame();
    return {
      setFilled: function (v) { targetFill = v ? 1 : 0; },
      resize: resize,
      destroy: function () {
        cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize);
        gl.deleteBuffer(buf); gl.deleteProgram(prog);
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
    '    float sh = exp(-d/10.0) * 0.18;',
    '    gl_FragColor = vec4(0.12,0.24,0.46, sh); return;',
    '  }',
    // 深蓝磨砂底 + 缓慢流动噪点
    '  float t = uTime*0.08;',
    '  float g1 = vnoise(fc*0.06 + vec2(t,-t)) - 0.5;',
    '  float g2 = vnoise(fc*0.02 - t) - 0.5;',
    '  vec3 col = mix(vec3(0.16,0.29,0.47), vec3(0.24,0.39,0.60), uv.y);',
    '  col += vec3(0.05,0.09,0.15) * (uv.x*0.5 + uv.y*0.5);',
    '  col += vec3(g1*0.05 + g2*0.04);',
    // 镜下柔光
    '  float sheen = smoothstep(0.1,0.95, uv.x*0.55 + (1.0-uv.y)*0.45) * 0.10;',
    '  col += vec3(0.6,0.75,0.95)*sheen;',
    // 边框亮线
    '  float rim = smoothstep(-3.0,-0.5,d) * (1.0 - smoothstep(-0.5,1.5,d));',
    '  col = mix(col, vec3(0.85,0.92,1.0), rim*0.75);',
    '  float aa = 1.0 - smoothstep(-1.0,1.0,d);',
    '  gl_FragColor = vec4(col, aa);',
    '}',
  ].join('\n');

  function mountPanel(canvas) {
    if (!canvas) return null;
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
