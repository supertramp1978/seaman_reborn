import { chatStore } from '../chat/store.js';
import { ttsQueue } from '../audio/tts.js';

let _targetOpenness = 0;
let _biteActive = false;
let _biteTimer  = 0;

export function initLipSync() {
  ttsQueue.on('boundary', ({ charIndex, charLength } = {}) => {
    if (_biteActive) return;
    _targetOpenness = 0.3 + Math.random() * 0.5;
    console.debug(`[lip-sync] boundary charIndex=${charIndex} charLength=${charLength} → openness=${_targetOpenness.toFixed(2)}`);
  });

  ttsQueue.on('end', () => {
    if (_biteActive) return;
    _targetOpenness = 0;
    console.debug('[lip-sync] tts end → close mouth');
  });

  chatStore.on('voiceState', (state) => {
    if (_biteActive) return;
    if (state !== 'speaking') _targetOpenness = 0;
    console.debug(`[lip-sync] voiceState=${state} → targetOpenness=${_targetOpenness.toFixed(2)}`);
  });
}

export function triggerBiteOpenness() {
  _biteActive     = true;
  _biteTimer      = 0;
  _targetOpenness = 0.9;
}

export function updateLipSync(mouthMorph, dt) {
  if (!mouthMorph) return;
  const { influences, idx } = mouthMorph;

  if (_biteActive) {
    _biteTimer += dt;
    if (_biteTimer < 0.12) {
      _targetOpenness = 0.9;
    } else if (_biteTimer < 0.25) {
      _targetOpenness = 0;
    } else {
      _biteActive = false;
    }
  }

  influences[idx] += (_targetOpenness - influences[idx]) * Math.min(dt * 15, 1);
}
