/**
 * Wabi-style refractive glass lens for the web.
 *
 * Approach (from sforsethi/Wabi-Intro + rizzytoday/liquid-glass MIT):
 *  - ONE circular lens element with `backdrop-filter: url(#filter)`.
 *  - A canvas-generated radial displacement map bends the REAL content
 *    behind the lens (text + floating photos) in a single pass.
 *  - Three displacement passes (one per RGB channel) create the blue/red
 *    chromatic fringe at the rim, exactly like the Metal shader.
 *
 * Critical: the map is square and the lens element is square, so circles
 * stay circles. Applying a square map to a non-square scene is what made
 * the spheres look flattened before.
 */
(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const XLINK = 'http://www.w3.org/1999/xlink';
  const MAP = 240;
  const cache = new Map();
  let instance = 0;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /**
   * Radial displacement map for a circular lens.
   * Center = clear, rim = pulled inward. Matches `falloff = 1 - nd²`.
   */
  function buildMap(radius, strength) {
    const maxD = Math.max(1, radius * strength);
    const key = Math.round(radius) + ':' + Math.round(maxD);
    if (cache.has(key)) return cache.get(key);

    const canvas = document.createElement('canvas');
    canvas.width = MAP;
    canvas.height = MAP;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(MAP, MAP);
    const data = img.data;
    const scaleXY = (radius * 2) / MAP;

    for (let y = 0; y < MAP; y += 1) {
      for (let x = 0; x < MAP; x += 1) {
        const i = (y * MAP + x) * 4;
        const dx = (x + 0.5 - MAP / 2) * scaleXY;
        const dy = (y + 0.5 - MAP / 2) * scaleXY;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= radius || radius < 1) {
          data[i] = 128; data[i + 1] = 128; data[i + 2] = 0; data[i + 3] = 255;
          continue;
        }
        const nd = d / radius;
        const falloff = 1 - nd * nd;
        // inward pull, strongest between center and rim
        const ox = -dx * falloff * strength;
        const oy = -dy * falloff * strength;
        data[i] = clamp(Math.round(128 + (ox / maxD) * 127), 0, 255);
        data[i + 1] = clamp(Math.round(128 + (oy / maxD) * 127), 0, 255);
        data[i + 2] = 0;
        data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const uri = canvas.toDataURL('image/png');
    if (cache.size > 90) cache.clear();
    cache.set(key, uri);
    return uri;
  }

  function createFilter(id) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('xmlns', NS);
    svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none;';
    svg.innerHTML =
      '<defs><filter id="' + id + '" color-interpolation-filters="sRGB" ' +
      'x="-12%" y="-12%" width="124%" height="124%">' +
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
      feImage: svg.querySelector('feImage'),
      r: svg.querySelector('[data-ch="r"]'),
      g: svg.querySelector('[data-ch="g"]'),
      b: svg.querySelector('[data-ch="b"]'),
    };
  }

  function create(lensEl, opts) {
    if (!lensEl) return null;
    const options = opts || {};
    const refraction = options.refraction || 1.25;
    const id = 'feed-lens-' + (++instance);
    const refs = createFilter(id);
    document.body.appendChild(refs.svg);

    let W = 0;
    let H = 0;
    let lastKey = '';
    let enabled = true;

    function measure() {
      const r = lensEl.parentNode && lensEl.parentNode.getBoundingClientRect
        ? lensEl.parentNode.getBoundingClientRect()
        : { width: window.innerWidth, height: window.innerHeight };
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
      const ey = H + expanded * 0.58;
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
      const s = state(progress);
      const key = Math.round(s.radius) + ':' + Math.round(refraction * 100);
      if (key !== lastKey) {
        lastKey = key;
        const uri = buildMap(s.radius, refraction);
        refs.feImage.setAttributeNS(XLINK, 'href', uri);
        refs.feImage.setAttribute('href', uri);
        // feDisplacementMap uses scale * (channel - .5); double it so the
        // encoded pixel offsets map 1:1. Slight per-channel diff = chromatic split.
        // 色散只在极边缘可见：通道差异必须很小，否则整段文字都被染成红蓝边
        const S = Math.round(s.radius * refraction * 2);
        refs.r.setAttribute('scale', String(S));
        refs.g.setAttribute('scale', String(Math.round(S * 1.006)));
        refs.b.setAttribute('scale', String(Math.round(S * 0.994)));
      }
      if (enabled) {
        const value = 'url(#' + id + ')';
        lensEl.style.backdropFilter = value;
        lensEl.style.setProperty('-webkit-backdrop-filter', value);
      }
      return s;
    }

    function setEnabled(value) {
      enabled = !!value;
      if (!enabled) {
        lensEl.style.backdropFilter = '';
        lensEl.style.setProperty('-webkit-backdrop-filter', '');
      }
    }

    function destroy() {
      refs.svg.remove();
      setEnabled(false);
    }

    return { apply: apply, state: state, setEnabled: setEnabled, destroy: destroy };
  }

  window.WBLens = { create: create, buildMap: buildMap };
})();
