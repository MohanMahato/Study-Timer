/* =========================================
   FocusFlow — Pomodoro Timer JavaScript
   ========================================= */

// ── Constants ──────────────────────────────────────────────────────
const CIRCUMFERENCE = 2 * Math.PI * 104; // r=104 → 653.5

const MODES = {
  focus: {
    label:  'FOCUS SESSION',
    grad:   'focusGrad',
    defaultMin: 25,
    endEmoji: '☕',
    endTitle: 'Focus Done!',
    endSub:   'Great work! Time for a well-earned break.',
  },
  short: {
    label:  'SHORT BREAK',
    grad:   'shortGrad',
    defaultMin: 5,
    endEmoji: '🎯',
    endTitle: 'Break Over!',
    endSub:   'Ready to lock in again? Let\'s go!',
  },
  long: {
    label:  'LONG BREAK',
    grad:   'longGrad',
    defaultMin: 15,
    endEmoji: '⚡',
    endTitle: 'Refreshed!',
    endSub:   'You\'re recharged. Time to crush it!',
  },
};

// ── State ───────────────────────────────────────────────────────────
let mode       = 'focus';
let durations  = { focus: 25, short: 5, long: 15 };
let totalSecs  = 25 * 60;
let remainSecs = 25 * 60;
let running    = false;
let ticker     = null;
let sessions   = 0;
let soundOn    = true;
let toastTimer = null;
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

// ── Load from localStorage ──────────────────────────────────────────
(function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem('focusflow_v2') || '{}');
    if (s.durations) durations = { ...durations, ...s.durations };
    if (typeof s.sessions === 'number') sessions = s.sessions;
    if (typeof s.soundOn  === 'boolean') soundOn = s.soundOn;
  } catch (_) {}
})();

function save() {
  localStorage.setItem('focusflow_v2', JSON.stringify({ durations, sessions, soundOn }));
}

// ── Boot ────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  buildTickMarks();
  buildModeTabListeners();
  applyMode(false);
  updateSessionDots();
  updateSoundUI();
  document.getElementById('durInput').value = durations[mode];
});

// ── Tick marks on ring ──────────────────────────────────────────────
function buildTickMarks() {
  const g = document.getElementById('tickMarks');
  const cx = 120, cy = 120, r_outer = 112, r_inner = 106;
  for (let i = 0; i < 60; i++) {
    const angle = (i / 60) * 2 * Math.PI - Math.PI / 2;
    const isMajor = i % 5 === 0;
    const ro = isMajor ? r_outer      : r_outer - 2;
    const ri = isMajor ? r_inner - 2  : r_inner + 2;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', cx + ro * Math.cos(angle));
    line.setAttribute('y1', cy + ro * Math.sin(angle));
    line.setAttribute('x2', cx + ri * Math.cos(angle));
    line.setAttribute('y2', cy + ri * Math.sin(angle));
    line.setAttribute('stroke-width', isMajor ? '2' : '1');
    g.appendChild(line);
  }
}

// ── Mode tab listeners ──────────────────────────────────────────────
function buildModeTabListeners() {
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      if (running) return;
      switchMode(tab.dataset.mode);
    });
  });
}

// ── Switch mode ─────────────────────────────────────────────────────
function switchMode(m) {
  mode = m;
  document.querySelectorAll('.tab').forEach(t =>
    t.classList.toggle('active', t.dataset.mode === m)
  );
  document.body.className = `mode-${m}`;
  applyMode(false);
  playClick();
}

// ── Apply current mode to UI ────────────────────────────────────────
function applyMode(preserveTime = false) {
  const cfg = MODES[mode];
  totalSecs = durations[mode] * 60;
  if (!preserveTime) remainSecs = totalSecs;

  // Gradient on ring
  document.getElementById('ringProg').setAttribute('stroke', `url(#${cfg.grad})`);

  // Labels
  document.getElementById('modeTag').textContent = cfg.label;
  document.getElementById('durInput').value       = durations[mode];
  document.getElementById('timeSub').textContent  = 'Ready to start';

  // Reset button state
  running = false;
  clearInterval(ticker);
  const btn = document.getElementById('mainBtn');
  btn.querySelector('#btnIcon').textContent = '▶';
  btn.querySelector('#btnText').textContent = 'Start';
  btn.classList.remove('paused');
  document.getElementById('mainCard').classList.remove('running');

  document.body.classList.add(`mode-${mode}`);

  updateDisplay();
}

// ── Toggle start/pause ───────────────────────────────────────────────
function toggleTimer() {
  // Resume AudioContext if suspended (browser autoplay policy)
  if (audioCtx.state === 'suspended') audioCtx.resume();

  if (running) {
    pauseTimer();
  } else {
    startTimer();
  }
}

function startTimer() {
  running = true;
  const btn = document.getElementById('mainBtn');
  btn.querySelector('#btnIcon').textContent = '⏸';
  btn.querySelector('#btnText').textContent = 'Pause';
  btn.classList.add('paused');
  document.getElementById('mainCard').classList.add('running');
  document.getElementById('timeSub').textContent = 'Stay focused…';

  ticker = setInterval(() => {
    remainSecs--;
    if (remainSecs <= 0) {
      remainSecs = 0;
      clearInterval(ticker);
      running = false;
      onEnd();
    }
    updateDisplay();
  }, 1000);
}

function pauseTimer() {
  running = false;
  clearInterval(ticker);
  const btn = document.getElementById('mainBtn');
  btn.querySelector('#btnIcon').textContent = '▶';
  btn.querySelector('#btnText').textContent = 'Resume';
  btn.classList.remove('paused');
  document.getElementById('mainCard').classList.remove('running');
  document.getElementById('timeSub').textContent = 'Paused — you got this!';
}

function resetTimer() {
  running = false;
  clearInterval(ticker);
  remainSecs = totalSecs;
  const btn = document.getElementById('mainBtn');
  btn.querySelector('#btnIcon').textContent = '▶';
  btn.querySelector('#btnText').textContent = 'Start';
  btn.classList.remove('paused');
  document.getElementById('mainCard').classList.remove('running');
  document.getElementById('timeSub').textContent = 'Ready to start';
  updateDisplay();
  playClick();
}

function skipTimer() {
  if (running) pauseTimer();
  remainSecs = 0;
  updateDisplay();
  onEnd();
}

// ── Timer ended ──────────────────────────────────────────────────────
function onEnd() {
  const cfg = MODES[mode];
  const btn = document.getElementById('mainBtn');
  btn.querySelector('#btnIcon').textContent = '▶';
  btn.querySelector('#btnText').textContent = 'Start';
  btn.classList.remove('paused');
  document.getElementById('mainCard').classList.remove('running');
  document.getElementById('timeSub').textContent = 'Session complete! 🎉';

  if (mode === 'focus') {
    sessions = Math.min(sessions + 1, 99);
    save();
    updateSessionDots();
    document.getElementById('streakCount').textContent = sessions;
    playEndChime();
  } else {
    playGentleChime();
  }

  showToast(cfg.endEmoji, cfg.endTitle, cfg.endSub);
  updateDisplay();
}

// ── Update display ───────────────────────────────────────────────────
function updateDisplay() {
  const m = Math.floor(remainSecs / 60).toString().padStart(2, '0');
  const s = (remainSecs % 60).toString().padStart(2, '0');
  document.getElementById('timeDisplay').textContent = `${m}:${s}`;
  document.title = `${m}:${s} — FocusFlow`;

  const pct    = totalSecs > 0 ? remainSecs / totalSecs : 1;
  const offset = CIRCUMFERENCE * (1 - pct);
  document.getElementById('ringProg').style.strokeDashoffset = offset;
  document.getElementById('pbarFill').style.width = `${pct * 100}%`;
}

// ── Session dots ──────────────────────────────────────────────────────
function updateSessionDots() {
  const cyclePos = sessions % 4;
  for (let i = 0; i < 4; i++) {
    const dot = document.getElementById(`d${i}`);
    dot.classList.toggle('done', i < cyclePos);
  }
  document.getElementById('dotsCount').textContent = `${cyclePos} / 4`;
  document.getElementById('streakCount').textContent = sessions;
}

function resetSessions() {
  sessions = 0;
  save();
  updateSessionDots();
  playClick();
}

// ── Duration controls ─────────────────────────────────────────────────
function nudge(delta) {
  if (running) return;
  const val = Math.min(99, Math.max(1, durations[mode] + delta));
  durations[mode] = val;
  document.getElementById('durInput').value = val;
  totalSecs  = val * 60;
  remainSecs = totalSecs;
  updateDisplay();
  save();
  playClick();
}

function onDurChange() {
  if (running) return;
  let val = parseInt(document.getElementById('durInput').value) || 1;
  val = Math.min(99, Math.max(1, val));
  durations[mode] = val;
  totalSecs  = val * 60;
  remainSecs = totalSecs;
  document.getElementById('durInput').value = val;
  updateDisplay();
  save();
}

// ── Sound toggle ───────────────────────────────────────────────────────
function toggleSound() {
  soundOn = !soundOn;
  save();
  updateSoundUI();
  if (soundOn) playClick();
}

function updateSoundUI() {
  const btn   = document.getElementById('soundToggle');
  const icon  = document.getElementById('soundIcon');
  const label = document.getElementById('soundLabel');
  icon.textContent  = soundOn ? '🔔' : '🔕';
  label.textContent = soundOn ? 'Sound On' : 'Sound Off';
  btn.classList.toggle('muted', !soundOn);
}

// ── Toast ──────────────────────────────────────────────────────────────
function showToast(emoji, title, sub) {
  document.getElementById('toastEmoji').textContent = emoji;
  document.getElementById('toastTitle').textContent = title;
  document.getElementById('toastSub').textContent   = sub;
  const t = document.getElementById('toast');
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(closeToast, 7000);
}

function closeToast() {
  document.getElementById('toast').classList.remove('show');
}

// ── SOUNDS ─────────────────────────────────────────────────────────────
// Simple click sound
function playClick() {
  if (!soundOn) return;
  try {
    const osc  = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.08);
    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + 0.08);
  } catch (_) {}
}

// Triumphant end chime — focus done
function playEndChime() {
  if (!soundOn) return;
  try {
    // C major arpeggio ascending + bell top
    const notes = [
      { f: 523.25, t: 0.00 },  // C5
      { f: 659.25, t: 0.18 },  // E5
      { f: 783.99, t: 0.36 },  // G5
      { f: 1046.5, t: 0.54 },  // C6
      { f: 1318.5, t: 0.76 },  // E6 (bell)
    ];

    notes.forEach(({ f, t }) => {
      const osc  = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      // Add reverb-like tail
      const convolver = audioCtx.createConvolver();
      const impulseLen = audioCtx.sampleRate * 0.8;
      const impulse    = audioCtx.createBuffer(2, impulseLen, audioCtx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        for (let i = 0; i < impulseLen; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / impulseLen, 3);
        }
      }
      convolver.buffer = impulse;

      const dry = audioCtx.createGain();
      const wet = audioCtx.createGain();
      dry.gain.value = 0.7;
      wet.gain.value = 0.3;

      osc.connect(dry); osc.connect(convolver);
      convolver.connect(wet);
      dry.connect(audioCtx.destination);
      wet.connect(audioCtx.destination);
      osc.connect(gain); gain.connect(audioCtx.destination);

      osc.type = t < 0.5 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, audioCtx.currentTime + t);

      gain.gain.setValueAtTime(0, audioCtx.currentTime + t);
      gain.gain.linearRampToValueAtTime(0.28, audioCtx.currentTime + t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + t + 0.9);

      osc.start(audioCtx.currentTime + t);
      osc.stop(audioCtx.currentTime + t + 1.1);
    });
  } catch (_) {}
}

// Gentle break-over chime — descending soft
function playGentleChime() {
  if (!soundOn) return;
  try {
    const notes = [
      { f: 880,  t: 0.00 },
      { f: 698,  t: 0.22 },
      { f: 587,  t: 0.44 },
    ];

    notes.forEach(({ f, t }) => {
      const osc  = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, audioCtx.currentTime + t);
      gain.gain.setValueAtTime(0, audioCtx.currentTime + t);
      gain.gain.linearRampToValueAtTime(0.2, audioCtx.currentTime + t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + t + 0.7);
      osc.start(audioCtx.currentTime + t);
      osc.stop(audioCtx.currentTime + t + 0.8);
    });
  } catch (_) {}
}

// ── Keyboard shortcuts ─────────────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  switch (e.code) {
    case 'Space': e.preventDefault(); toggleTimer(); break;
    case 'KeyR':  resetTimer(); break;
    case 'Digit1': switchMode('focus'); break;
    case 'Digit2': switchMode('short'); break;
    case 'Digit3': switchMode('long');  break;
  }
});
