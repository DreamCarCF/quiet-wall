const fx = window.QuietEffects.mount(document.getElementById('atmosphere'), {desktop: true});
const ambiance = window.QuietAmbiance.mount();

function apply(message) {
  const scene = message && message.scene ? message.scene : 'off';
  fx.setScene(scene, {
    wind: Number(message && message.wind) || 0,
    density: Number(message && message.density) || 1
  });
  fx.setRunning(scene !== 'off');
  ambiance.setScene(message && message.audible ? scene : 'off');
}

window.quietOverlay.onScene(apply);
window.quietOverlay.onSurfaces(value => fx.setSurfaces(value));
window.quietOverlay.onSummon(() => fx.summon());
