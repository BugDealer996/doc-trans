/**
 * 上传阶段玻璃球：复用 liquid-glass.js 的逐像素球面折射 / RGB 色散 shader，
 * 尺寸与开场收拢后的玻璃球一致（直径 136px）。静态球只需在尺寸变化时重绘。
 */
(function () {
  'use strict';
  const canvas = document.getElementById('uploaderGlass');
  if (!canvas || !window.WBLiquidGlass || !window.WBLiquidGlass.create) return;

  const glass = window.WBLiquidGlass.create(canvas, { plain: true });
  if (!glass) return;                       // WebGL 不可用时保留 CSS 玻璃兜底

  document.body.classList.add('stage-glass-on');

  function refresh() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    glass.render(1, {
      cx: rect.width / 2,
      cy: rect.height / 2,
      radius: Math.min(rect.width, rect.height) / 2,
    });
  }

  refresh();
  window.addEventListener('resize', refresh, { passive: true });
  window.addEventListener('wabi:enter', () => requestAnimationFrame(refresh));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) requestAnimationFrame(refresh);
  });
  if (window.ResizeObserver) {
    try { new ResizeObserver(refresh).observe(canvas); } catch (e) {}
  }
  window.WBStageGlass = { refresh: refresh };
})();
