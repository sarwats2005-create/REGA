// A short mechanical "gear" click (owner 2026-12-13, class wheel). Made with the phone's own Web Audio:
// no sound file, nothing downloaded, nothing sent anywhere. Plus a tiny vibration where the phone has one.

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let last = 0;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

/** Call from a touch / pointer / key handler: phones only allow sound after the person touches the page. */
export function unlockTick(): void {
  const a = audio();
  if (a && a.state === 'suspended') void a.resume();
}

/** One click. Calls closer than 28 ms apart are skipped, so a fast swipe sounds like a ratchet, not a buzz. */
export function playTick(): void {
  const now = performance.now();
  if (now - last < 28) return;
  last = now;
  if ('vibrate' in navigator) navigator.vibrate(6);
  const a = audio();
  if (!a || a.state !== 'running') return;

  if (!noise) {
    const length = Math.floor(a.sampleRate * 0.02);
    noise = a.createBuffer(1, length, a.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  const t = a.currentTime;

  // The "tooth": a short burst of noise through a narrow filter.
  const src = a.createBufferSource();
  src.buffer = noise;
  const band = a.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 3200;
  band.Q.value = 4;
  const g1 = a.createGain();
  g1.gain.value = 0.5;
  src.connect(band).connect(g1).connect(a.destination);
  src.start(t);

  // The "body": a very short low knock under it.
  const osc = a.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(900, t);
  osc.frequency.exponentialRampToValueAtTime(300, t + 0.025);
  const g2 = a.createGain();
  g2.gain.setValueAtTime(0.18, t);
  g2.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
  osc.connect(g2).connect(a.destination);
  osc.start(t);
  osc.stop(t + 0.035);
}
