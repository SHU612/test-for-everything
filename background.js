// ポモドーロタイマー バックグラウンドサービスワーカー

const WORK_DURATION = 25 * 60; // 25分 (秒)
const BREAK_DURATION = 5 * 60;  // 5分 (秒)

// 初期状態をストレージに保存
async function initState() {
  const state = await chrome.storage.local.get(['timerState']);
  if (!state.timerState) {
    await chrome.storage.local.set({
      timerState: {
        isRunning: false,
        mode: 'work', // 'work' または 'break'
        remaining: WORK_DURATION,
        startTime: null,
        pausedRemaining: WORK_DURATION,
        pomodoroCount: 0
      }
    });
  }
}

// タイマー開始
async function startTimer() {
  const { timerState } = await chrome.storage.local.get(['timerState']);
  const now = Date.now();

  await chrome.storage.local.set({
    timerState: {
      ...timerState,
      isRunning: true,
      startTime: now,
      remaining: timerState.pausedRemaining
    }
  });

  // 1秒ごとにアラームを設定
  chrome.alarms.create('timerTick', { periodInMinutes: 1 / 60 });

  // タイマー終了アラームを設定
  chrome.alarms.create('timerEnd', {
    delayInMinutes: timerState.pausedRemaining / 60
  });
}

// タイマー停止
async function pauseTimer() {
  const { timerState } = await chrome.storage.local.get(['timerState']);

  if (!timerState.isRunning) return;

  const elapsed = Math.floor((Date.now() - timerState.startTime) / 1000);
  const remaining = Math.max(0, timerState.remaining - elapsed);

  await chrome.storage.local.set({
    timerState: {
      ...timerState,
      isRunning: false,
      remaining: remaining,
      pausedRemaining: remaining,
      startTime: null
    }
  });

  chrome.alarms.clear('timerTick');
  chrome.alarms.clear('timerEnd');
}

// タイマーリセット
async function resetTimer() {
  const { timerState } = await chrome.storage.local.get(['timerState']);

  chrome.alarms.clear('timerTick');
  chrome.alarms.clear('timerEnd');

  await chrome.storage.local.set({
    timerState: {
      ...timerState,
      isRunning: false,
      mode: 'work',
      remaining: WORK_DURATION,
      pausedRemaining: WORK_DURATION,
      startTime: null,
      pomodoroCount: 0
    }
  });
}

// タイマー切り替え (作業 <-> 休憩)
async function switchMode(newMode) {
  chrome.alarms.clear('timerTick');
  chrome.alarms.clear('timerEnd');

  const { timerState } = await chrome.storage.local.get(['timerState']);
  const duration = newMode === 'work' ? WORK_DURATION : BREAK_DURATION;

  await chrome.storage.local.set({
    timerState: {
      ...timerState,
      isRunning: false,
      mode: newMode,
      remaining: duration,
      pausedRemaining: duration,
      startTime: null
    }
  });
}

// タイマー終了処理
async function handleTimerEnd() {
  const { timerState } = await chrome.storage.local.get(['timerState']);

  chrome.alarms.clear('timerTick');
  chrome.alarms.clear('timerEnd');

  let newCount = timerState.pomodoroCount;
  let nextMode;

  if (timerState.mode === 'work') {
    newCount += 1;
    nextMode = 'break';
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: 'ポモドーロ完了！',
      message: `お疲れ様でした！${newCount}個目のポモドーロが完了しました。5分間休憩しましょう。`,
      priority: 2
    });
  } else {
    nextMode = 'work';
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: '休憩終了！',
      message: '休憩が終わりました。次のポモドーロを始めましょう！',
      priority: 2
    });
  }

  const nextDuration = nextMode === 'work' ? WORK_DURATION : BREAK_DURATION;

  await chrome.storage.local.set({
    timerState: {
      ...timerState,
      isRunning: false,
      mode: nextMode,
      remaining: nextDuration,
      pausedRemaining: nextDuration,
      startTime: null,
      pomodoroCount: newCount
    }
  });
}

// 現在の残り時間を計算
async function getCurrentRemaining() {
  const { timerState } = await chrome.storage.local.get(['timerState']);

  if (!timerState.isRunning) {
    return timerState.remaining;
  }

  const elapsed = Math.floor((Date.now() - timerState.startTime) / 1000);
  return Math.max(0, timerState.remaining - elapsed);
}

// アラームリスナー
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'timerEnd') {
    await handleTimerEnd();
  } else if (alarm.name === 'timerTick') {
    const remaining = await getCurrentRemaining();
    await chrome.storage.local.set({ currentRemaining: remaining });
  }
});

// メッセージリスナー (popup.js からのメッセージ)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message.action) {
      case 'start':
        await startTimer();
        break;
      case 'pause':
        await pauseTimer();
        break;
      case 'reset':
        await resetTimer();
        break;
      case 'switchMode':
        await switchMode(message.mode);
        break;
      case 'getState': {
        const { timerState } = await chrome.storage.local.get(['timerState']);
        const remaining = await getCurrentRemaining();
        sendResponse({ ...timerState, remaining });
        return;
      }
    }
    const { timerState } = await chrome.storage.local.get(['timerState']);
    const remaining = await getCurrentRemaining();
    sendResponse({ ...timerState, remaining });
  })();
  return true; // 非同期レスポンスのため
});

// 初期化
initState();
