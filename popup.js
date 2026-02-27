// ポモドーロタイマー ポップアップスクリプト

const WORK_DURATION = 25 * 60;
const BREAK_DURATION = 5 * 60;
const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * 88; // r=88

let updateInterval = null;

// DOM要素の取得
const timerMinutes = document.getElementById('timerMinutes');
const timerSeconds = document.getElementById('timerSeconds');
const startPauseBtn = document.getElementById('startPauseBtn');
const resetBtn = document.getElementById('resetBtn');
const skipBtn = document.getElementById('skipBtn');
const workTab = document.getElementById('workTab');
const breakTab = document.getElementById('breakTab');
const modeLabel = document.getElementById('modeLabel');
const pomodoroCount = document.getElementById('pomodoroCount');
const pomodoroIndicators = document.getElementById('pomodoroIndicators');
const progressCircle = document.getElementById('progressCircle');
const container = document.getElementById('container');

// プログレスリングの初期化
progressCircle.style.strokeDasharray = `${CIRCLE_CIRCUMFERENCE} ${CIRCLE_CIRCUMFERENCE}`;
progressCircle.style.strokeDashoffset = '0';

// 時間のフォーマット
function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return {
    minutes: String(mins).padStart(2, '0'),
    seconds: String(secs).padStart(2, '0')
  };
}

// プログレスリングの更新
function updateProgressRing(remaining, mode) {
  const total = mode === 'work' ? WORK_DURATION : BREAK_DURATION;
  const progress = remaining / total;
  const offset = CIRCLE_CIRCUMFERENCE * (1 - progress);
  progressCircle.style.strokeDashoffset = offset;
}

// ポモドーロインジケーターの更新
function updateIndicators(count) {
  pomodoroIndicators.innerHTML = '';
  const displayCount = Math.min(count, 8);
  for (let i = 0; i < displayCount; i++) {
    const dot = document.createElement('div');
    dot.className = 'indicator-dot completed';
    pomodoroIndicators.appendChild(dot);
  }
  if (count > 8) {
    const more = document.createElement('span');
    more.className = 'indicator-more';
    more.textContent = `+${count - 8}`;
    pomodoroIndicators.appendChild(more);
  }
}

// UIの更新
function updateUI(state) {
  if (!state) return;

  const remaining = Math.max(0, state.remaining);
  const { minutes, seconds } = formatTime(remaining);

  timerMinutes.textContent = minutes;
  timerSeconds.textContent = seconds;

  updateProgressRing(remaining, state.mode);

  // モード表示
  if (state.mode === 'work') {
    modeLabel.textContent = '作業時間';
    workTab.classList.add('active');
    breakTab.classList.remove('active');
    container.classList.remove('break-mode');
    container.classList.add('work-mode');
  } else {
    modeLabel.textContent = '休憩時間';
    breakTab.classList.add('active');
    workTab.classList.remove('active');
    container.classList.add('break-mode');
    container.classList.remove('work-mode');
  }

  // 開始/一時停止ボタン
  const iconPlay = startPauseBtn.querySelector('.icon-play');
  const iconPause = startPauseBtn.querySelector('.icon-pause');

  if (state.isRunning) {
    iconPlay.classList.add('hidden');
    iconPause.classList.remove('hidden');
    startPauseBtn.classList.add('running');
  } else {
    iconPlay.classList.remove('hidden');
    iconPause.classList.add('hidden');
    startPauseBtn.classList.remove('running');
  }

  // ポモドーロカウント
  pomodoroCount.textContent = state.pomodoroCount || 0;
  updateIndicators(state.pomodoroCount || 0);
}

// バックグラウンドから状態を取得
async function getState() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ action: 'getState' }, (response) => {
      resolve(response);
    });
  });
}

// 定期更新の開始
function startPolling() {
  if (updateInterval) return;
  updateInterval = setInterval(async () => {
    const state = await getState();
    updateUI(state);

    // タイマーが停止したら更新を遅くする
    if (!state.isRunning) {
      stopPolling();
    }
  }, 500);
}

// 定期更新の停止
function stopPolling() {
  if (updateInterval) {
    clearInterval(updateInterval);
    updateInterval = null;
  }
}

// 開始/一時停止ボタン
startPauseBtn.addEventListener('click', async () => {
  const state = await getState();

  if (state.isRunning) {
    await chrome.runtime.sendMessage({ action: 'pause' });
    stopPolling();
  } else {
    await chrome.runtime.sendMessage({ action: 'start' });
    startPolling();
  }

  const newState = await getState();
  updateUI(newState);
});

// リセットボタン
resetBtn.addEventListener('click', async () => {
  stopPolling();
  await chrome.runtime.sendMessage({ action: 'reset' });
  const state = await getState();
  updateUI(state);
});

// スキップボタン
skipBtn.addEventListener('click', async () => {
  stopPolling();
  const state = await getState();
  const nextMode = state.mode === 'work' ? 'break' : 'work';
  await chrome.runtime.sendMessage({ action: 'switchMode', mode: nextMode });
  const newState = await getState();
  updateUI(newState);
});

// モード切り替えタブ
workTab.addEventListener('click', async () => {
  stopPolling();
  await chrome.runtime.sendMessage({ action: 'switchMode', mode: 'work' });
  const state = await getState();
  updateUI(state);
});

breakTab.addEventListener('click', async () => {
  stopPolling();
  await chrome.runtime.sendMessage({ action: 'switchMode', mode: 'break' });
  const state = await getState();
  updateUI(state);
});

// ストレージの変更を監視
chrome.storage.onChanged.addListener((changes) => {
  if (changes.timerState) {
    const newState = changes.timerState.newValue;
    // 実際の残り時間を計算
    if (newState.isRunning) {
      const elapsed = Math.floor((Date.now() - newState.startTime) / 1000);
      newState.remaining = Math.max(0, newState.remaining - elapsed);
    }
    updateUI(newState);
  }
});

// 初期化
(async () => {
  const state = await getState();
  updateUI(state);

  // タイマーが実行中なら定期更新を開始
  if (state.isRunning) {
    startPolling();
  }
})();
