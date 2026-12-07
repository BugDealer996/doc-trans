/**
 * 上传阶段背景：整屏液态玻璃场景。
 * 复用 liquid-glass.js 的逐像素球面折射 / RGB 色散 shader 与环境光晕，
 * 但不绘制开场文案；玻璃球位置跟随 DOM 里的上传球，加号仍是原生按钮。
 */
(function () {
  'use strict';
  const canvas = document.getElementById('stageGlassCanvas');
  const core = document.getElementById('uploadCore');
  if (!canvas || !core || !window.WBLiquidGlass || !window.WBLiquidGlass.create) return;

  const glass = window.WBLiquidGlass.create(canvas, { noText: true, preserve: true });
  if (!glass) return;                       // WebGL 不可用时保留 CSS 兜底

  document.body.classList.add('stage-glass-on');

  let raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const rect = core.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    glass.render(1, {
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
      radius: rect.width / 2,
    });
  }
  frame();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelAnimationFrame(raf);
    else frame();
  });
  window.WBStageGlass = { refresh: () => glass.render(1, {
    cx: core.getBoundingClientRect().left + core.getBoundingClientRect().width / 2,
    cy: core.getBoundingClientRect().top + core.getBoundingClientRect().height / 2,
    radius: core.getBoundingClientRect().width / 2,
  }) };
})();
