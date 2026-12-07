/**
 * Full-screen refractive glass lens.
 * Based on the open-source Wabi-Intro algorithm (sforsethi/Wabi-Intro) and
 * rizzytoday/liquid-glass (MIT): a single lens samples the REAL DOM content
 * behind it, so text and images are refracted together in one pass.
 *
 * Uses canvas-generated radial displacement maps + SVG feDisplacementMap.
 * Applied via `filter:url()` (works in Safari) rather than backdrop-filter.
 */
(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const XLINK = 'http://www.w3.org/1999/xlink';
  const STEPS = 28;
  const MAP_W = 220;
  const MAP_H = 220;
  const cache = new Map();

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /**
   * Build the radial displacement map for one lens state.
   * Neutral gray (128,128) outside the circle; inside, R/G encode the
   * inward pull so feDisplacementMap bends the layer toward the center.
   */
  function buildMap(w, h, cx, cy, radius, refraction) {
    const key = [w, h, Math.round(cx), Math.round(cy), Math.round(radius), refraction].join(':');
    if (cache.has(key)) return cache.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = MAP_W;
    canvas.height = MAP_H;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(MAP_W, MAP_H);
    const data = img.data;
    const maxD = Math.max(1, radius * refraction);
    const sx = w / MAP_W;
    const sy = h / MAP_H;

    for (let y = 0; y < MAP_H; y += 1) {
      const py = (y + 0.5) * sy;
      for (let x = 0; x < MAP_W; x += 1) {
        const px = (x + 0.5) * sx;
        const i = (y * MAP_W + x) * 4;
        const dx = px - cx;
        const dy = py - cy;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= radius || radius < 1) {
          data[i] = 128; data[i + 1] = 128; data[i + 2] = 0; data[i + 3] = 255;
          continue;
        }
        const nd = d / radius;
        const falloff = 1 - nd * nd;
        const ox = -dx * falloff * refraction;
        const oy = -dy * falloff * refraction;
        data[i] = clamp(Math.round(128 + (ox / maxD) * 127), 0, 255);
        data[i + 1] = clamp(Math.round(128 + (oy / maxD) * 127), 0, 255);
        data[i + 2] = 0;
        data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const uri = canvas.toDataURL('image/png');
    // keep the cache bounded
    if (cache.size > 120) cache.clear();
    cache.set(key, uri);
    return uri;
  }

  function createFilter(id) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('xmlns', NS);
    svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none;';
    svg.innerHTML =
      '<defs><filter id="' + id + '" color-interpolation-filters="sRGB" ' +
      'x="-20%" y="-20%" width="140%" height="140%" filterUnits="objectBoundingBox">' +
      '<feImage result="map" preserveAspectRatio="none" />' +
      '<feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" scale="1" result="dR" data-ch="r" />' +
      '<feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" scale="1" result="dG" data-ch="g" />' +
      '<feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" scale="1" result="dB" data-ch="b" />' +
      '<feColorMatrix in="dR" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />' +
      '<feColorMatrix in="dG" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />' +
      '<feColorMatrix in="dB" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />' +
      '<feBlend in="r" in2="g" mode="screen" result="rg" />' +
      '<feBlend in="rg" in2="b" mode="screen" result="out" />' +
      '</filter></defs>';
    return {
      svg: svg,
      filter: svg.querySelector('filter'),
      feImage: svg.querySelector('feImage'),
      red: svg.querySelector('[data-ch="r"]'),
      green: svg.querySelector('[data-ch="g"]'),
      blue: svg.querySelector('[data-ch="b"]'),
    };
  }

  /**
   * @param {HTMLElement} scene element whose contents should be refracted
   * @param {Object} opts { refraction, expandedRadius, collapsedRadius }
   */
  function create(scene, opts) {
    if (!scene) return null;
    const options = opts || {};
    const refraction = options.refraction || 1.25;
    const id = 'feed-lens-' + Math.random().toString(36).slice(2, 9);
    const refs = createFilter(id);
    // feImage 会把 220x220 的位移图拉伸到非正方形的视口，
    // 非等比缩放会把圆形球体压扁。折射改由 intro.js 的图层渐变实现，
    // 这里只保留透镜的半径/圆心物理状态。
    void refs;

    let W = 0;
    let H = 0;
    let lastStep = -1;
    let lastRadius = 0;
    let enabled = true;

    function measure() {
      const r = scene.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width));
      H = Math.max(1, Math.round(r.height));
    }

    function state(progress) {
      measure();
      const p = clamp(progress, 0, 1);
      const expanded = Math.max(options.expandedRadius || W * 1.08, 220);
      const collapsed = options.collapsedRadius || 68;
      const radius = expanded + (collapsed - expanded) * p;
      const ex = W / 2;
      const ey = H + expanded - 210;
      const ccx = W / 2;
      const ccy = H / 2 - 92;
      return {
        cx: ex + (ccx - ex) * p,
        cy: ey + (ccy - ey) * p,
        radius: radius,
        expanded: expanded,
      };
    }

    function apply(progress) {
      if (!enabled) return;
      const s = state(progress);
      const step = Math.round(clamp(progress, 0, 1) * (STEPS - 1));
      // regenerate the map only when the lens has moved appreciably
      if (step !== lastStep || Math.abs(s.radius - lastRadius) > 2) {
        lastStep = step;
        lastRadius = s.radius;
        const uri = buildMap(W, H, s.cx, s.cy, s.radius, refraction);
        refs.feImage.setAttributeNS(XLINK, 'href', uri);
        refs.feImage.setAttribute('href', uri);
        const scale = Math.max(1, Math.round(s.radius * refraction));
        // three channels with slightly different scales => chromatic aberration
        refs.red.setAttribute('scale', String(scale));
        refs.green.setAttribute('scale', String(Math.round(scale * 1.045)));
        refs.blue.setAttribute('scale', String(Math.round(scale * 0.955)));
      }
      return s;
    }

    function setEnabled(value) {
      enabled = !!value;
    }

    function destroy() {
      enabled = false;
    }

    return { apply: apply, state: state, setEnabled: setEnabled, destroy: destroy };
  }

  window.WBLens = { create: create, buildMap: buildMap };
})();
