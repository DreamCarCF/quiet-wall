const ambiance = window.QuietAmbiance.mount();
const fx = window.QuietEffects.mount(document.getElementById('atmosphere'), {
  desktop: true,
  onArrive: () => ambiance.arrive(),
  onGreet: () => ambiance.greet()
});
let hot = false;

function apply(message) {
  const scene = message && message.scene ? message.scene : 'off';
  fx.setScene(scene, {
    wind: Number(message && message.wind) || 0,
    density: Number(message && message.density) || 1
  });
  fx.setRunning(scene !== 'off');
  ambiance.allow(Boolean(message && message.sound));
  ambiance.setScene(message && message.audible ? scene : 'off');
}

window.quietOverlay.onScene(apply);
window.quietOverlay.onSurfaces(value => fx.setSurfaces(value));
window.quietOverlay.onSummon(() => fx.summon());
window.addEventListener('mousemove', event => {
  const next = fx.hot(event.clientX, event.clientY);
  if (next === hot) return;
  hot = next;
  window.quietOverlay.setHot(hot);
});
window.addEventListener('mousedown', event => {
  if (fx.hot(event.clientX, event.clientY)) fx.greet();
});
