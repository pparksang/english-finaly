const Practice = (() => {
  // One short usage note after the answer, adapted from English Coach.
  // https://github.com/tianmind-studio/codex-skills-public/tree/main/skills/english-coach
  const workNotes = [
    'the rest of the order · 주문한 것 중 남은 물량',
    'by this afternoon · 오늘 오후까지. 기한을 말할 때 by를 써요.',
    'an updated quote · 단가나 조건을 수정한 견적',
    'cover an order · 주문 물량을 충당하다',
    'split A into B · A를 B개나 B부분으로 나누다',
    'behind schedule · 예정보다 늦은 상태',
    'move the delivery to Friday · 납품을 금요일로 옮기다',
    'minimum order quantity · 최소 주문 수량(MOQ)',
    'include delivery · 가격에 배송이 포함되다',
    'follow up on + 명사 · 이전에 연락한 건을 다시 확인하다',
    'two fewer boxes · 박스처럼 셀 수 있는 명사에는 fewer를 써요.',
    'with the next delivery · 다음 납품에 함께'
  ];
  const WORK = [
    ['delivery', '납기 확인', 'When can you deliver the rest of the order?', '나머지 주문 물량은 언제 납품할 수 있나요?'],
    ['confirm', '납기 확인', 'Could you confirm the delivery date by this afternoon?', '오늘 오후까지 납품 날짜를 확인해 주실 수 있나요?'],
    ['quote', '견적 문의', 'Could you send me an updated quote for 200 boxes?', '200박스 기준으로 수정된 견적을 보내 주실 수 있나요?'],
    ['stock', '재고 확인', 'Do you have enough stock to cover our next order?', '다음 주문을 소화할 만큼 재고가 있나요?'],
    ['split', '분할 납품', 'Can we split the delivery into two shipments?', '납품을 두 번으로 나눌 수 있을까요?'],
    ['delay', '지연 안내', 'The shipment is running a day behind schedule.', '출고가 예정보다 하루 늦어지고 있어요.'],
    ['reschedule', '일정 변경', 'Would it be possible to move the delivery to Friday?', '납품 일정을 금요일로 옮길 수 있을까요?'],
    ['minimum', '최소 주문', 'What is the minimum order quantity for this item?', '이 품목의 최소 주문 수량은 얼마인가요?'],
    ['price', '단가 협의', 'Does the price include delivery?', '이 가격에 배송비가 포함되어 있나요?'],
    ['followup', '거래처 연락', "I'm following up on the quote I sent yesterday.", '어제 보내 드린 견적 건으로 다시 연락드려요.'],
    ['shortage', '수량 차이', 'We received two fewer boxes than we ordered.', '주문한 것보다 두 박스 적게 받았어요.'],
    ['replace', '교환 요청', 'Could you send replacements with the next delivery?', '다음 납품 때 교환품을 함께 보내 주실 수 있나요?']
  ].map(([id, topic, en, kr], index) => ({ id: 'work-' + id, topic, en, kr, tip: workNotes[index] }));

  const collections = new Map();
  function entries(chapters, tab, prefix, completion) {
    return chapters.flatMap((chapter, ci) => {
      const title = chapter.title || chapter.pattern;
      const items = (chapter.sentences || chapter.cards).map((sentence, si) => ({
        id: prefix + '-' + ci + '-' + si,
        topic: title,
        en: sentence.en,
        kr: sentence.kr,
        tip: sentence.en.match(/<span class="key">([^<]+)<\/span>/)?.[1],
        completion,
        key: ci + '-' + si
      }));
      collections.set(tab + '-' + ci, { tab, title, items });
      return items;
    });
  }
  const original = [
    ...entries(GYEOLLON_CHAPTERS, 'gyeollon', 'g', state.completedG),
    ...entries(MOUSE_CHAPTERS, 'mouse', 'm', state.completedM)
  ];
  const patterns = entries(PATTERNS, 'pattern', 'p');
  const bank = new Map([...original, ...patterns, ...WORK].map((item) => [item.id, item]));
  const modes = { daily: '오늘의 자동 연습', review: '복습 연습', work: '업무 영어', retry: '어려운 문장 다시 연습' };
  const storageKey = 'uni_mobile_practice';
  const byId = (id) => document.getElementById(id);
  let saved;
  try { saved = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch { saved = {}; }
  let selectedLength = saved.length === 12 ? 12 : 6;
  let session = null;
  let running = false;
  let phase = 'ready';
  let showAnswer = false;
  let runId = 0;
  let cancelWait = null;
  let wakeLock = null;

  function saveSession() {
    if (session && session.mode !== 'retry') saved[session.mode] = {
      date: session.date,
      ids: session.items.map((item) => item.id),
      index: session.index,
      completed: [...session.completed],
      finished: session.finished,
      length: session.length
    };
    saved.length = selectedLength;
    localStorage.setItem(storageKey, JSON.stringify(saved));
  }

  function dueItems() {
    return [...WORK, ...original, ...patterns].filter((item) => {
      const rating = state.srs[item.id];
      if (rating) return rating.due <= Date.now();
      return item.id.startsWith('g-') ? state.bookmarksG[item.key]
        : item.id.startsWith('m-') && state.bookmarksM[item.key];
    });
  }

  function makeQueue(mode) {
    if (collections.has(mode)) return collections.get(mode).items;
    const due = dueItems();
    if (mode === 'work') return WORK;
    if (mode === 'review' && due.length) return due.slice(0, selectedLength);
    const fresh = original.filter((item) => !item.completion[item.key]);
    const unseen = fresh.length ? fresh : original;
    const intro = buildSmartReviewChapter().chapter.sentences.map((item) => bank.get(item._srsKey)).filter(Boolean);
    return [...new Set([...due, ...intro.filter((item) => !item.completion[item.key]), ...unseen])].slice(0, selectedLength);
  }

  function resumable(mode) {
    const entry = saved[mode];
    return entry && (mode !== 'daily' || entry.date === todayStr()) && !entry.finished
      && (mode === 'work' || collections.has(mode) || entry.length === selectedLength) && Array.isArray(entry.ids) && entry.ids.length
      && entry.ids.every((id) => bank.has(id)) && Array.isArray(entry.completed)
      && Number.isInteger(entry.index) && entry.index >= 0 && entry.index < entry.ids.length;
  }

  function renderHome() {
    const select = byId('practice-length');
    select.value = String(selectedLength);
    select.onchange = () => {
      selectedLength = Number(select.value);
      saved.length = selectedLength;
      localStorage.setItem(storageKey, JSON.stringify(saved));
      renderHome();
    };
    byId('practice-home-action').textContent = resumable('daily') ? '연습 이어하기' : selectedLength + '문장 시작';
    const due = dueItems().length;
    byId('practice-review-info').textContent = due ? '복습할 문장 ' + due + '개' : '추천 문장으로 연습';
    byId('library-gyeollon-count').textContent = GYEOLLON_CHAPTERS.length + '챕터';
    byId('library-mouse-count').textContent = MOUSE_CHAPTERS.length + '챕터';
    byId('library-pattern-count').textContent = PATTERNS.length + '일';
  }

  function open(mode) {
    if (mode === 'retry' || (!Object.hasOwn(modes, mode) && !collections.has(mode))) return;
    if (resumable(mode)) {
      const entry = saved[mode];
      session = { ...entry, mode, items: entry.ids.map((id) => bank.get(id)), completed: new Set(entry.completed) };
    } else {
      session = { mode, date: todayStr(), length: selectedLength, items: makeQueue(mode), index: 0, completed: new Set(), finished: false };
    }
    switchTab('practice');
    saveSession();
    start();
    byId('practice-toggle').focus({ preventScroll: true });
  }

  function render() {
    const { index, items, finished, completed, mode } = session;
    const item = items[index];
    const showEnglish = !finished && (showAnswer || phase === 'shadow' || phase === 'check');
    const showKorean = !finished && phase !== 'listen';
    const messages = {
      ready: item.topic,
      listen: '영어 소리에 집중하세요',
      shadow: '소리 내어 따라 말하세요',
      recall: '한국어를 보고 영어로 말하세요',
      check: '영어 문장을 확인하세요',
      paused: '일시정지',
      error: '음성을 재생하지 못했어요. 다시 시작해 주세요.',
      done: '연습 완료'
    };
    byId('practice-title').textContent = collections.get(mode)?.title || modes[mode];
    byId('practice-count').textContent = finished ? '' : (index + 1) + ' / ' + items.length;
    const progress = byId('practice-progress');
    progress.max = items.length;
    progress.value = completed.size;
    byId('practice-phase').textContent = messages[phase];
    byId('practice-en').textContent = AudioEngine.toSpokenEnglish(item.en);
    const korean = document.createElement('template');
    korean.innerHTML = item.kr;
    byId('practice-ko').textContent = finished ? completed.size + '문장을 끝냈어요.' : korean.content.textContent;
    byId('practice-en').hidden = !showEnglish;
    byId('practice-ko').hidden = !finished && !showKorean;
    const tip = byId('practice-tip');
    tip.textContent = item.tip ? '핵심 표현 · ' + item.tip : '';
    tip.hidden = phase !== 'check' || !item.tip;
    byId('practice-card').dataset.phase = phase;
    byId('practice-clock').hidden = true;
    byId('practice-rating').hidden = finished;
    const retry = byId('practice-retry');
    const hardCount = finished ? difficultItems().length : 0;
    retry.hidden = !hardCount;
    retry.textContent = hardCount ? '어려웠던 ' + hardCount + '문장 다시 연습' : '';
    byId('practice-rate').value = String(AudioEngine.getRate());
    renderHardButton(item.id);
    const answer = byId('practice-answer');
    answer.disabled = phase === 'shadow' || phase === 'check';
    answer.setAttribute('aria-pressed', String(showAnswer));
    answer.textContent = showAnswer ? '영어 숨기기' : '영어 보기';
    byId('practice-prev').disabled = finished || index === 0;
    byId('practice-next').disabled = finished || index === items.length - 1;
    byId('practice-toggle').textContent = finished ? '연습 마치기' : running ? 'Ⅱ  일시정지' : '▶  계속 연습';
    for (const step of document.querySelectorAll('.practice-steps span')) {
      if (step.dataset.phase === (phase === 'check' ? 'recall' : phase)) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
    }
  }

  async function keepScreenOn(id) {
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (!lock) return;
      if (id !== runId || !running) await lock.release();
      else wakeLock = lock;
    } catch (_) {}
  }

  function pause(nextPhase = 'paused') {
    if (!session || session.finished) return;
    runId++;
    running = false;
    cancelWait?.();
    AudioEngine.stop();
    wakeLock?.release().catch(() => {});
    wakeLock = null;
    phase = nextPhase;
    showAnswer = false;
    saveSession();
    render();
  }

  function wait(ms) {
    const finishAt = performance.now() + ms;
    const clock = byId('practice-clock');
    const timer = byId('practice-timer');
    timer.max = ms;
    clock.hidden = false;
    return new Promise((resolve) => {
      let interval;
      function finish() {
        clearInterval(interval);
        cancelWait = null;
        clock.hidden = true;
        resolve();
      }
      function tick() {
        const remaining = Math.max(0, finishAt - performance.now());
        timer.value = remaining;
        byId('practice-seconds').textContent = Math.ceil(remaining / 1000) + '초';
        if (!remaining) finish();
      }
      cancelWait = finish;
      interval = setInterval(tick, 100);
      tick();
    });
  }

  async function play(item, currentPhase) {
    phase = currentPhase;
    showAnswer = false;
    render();
    let timeout;
    try {
      return await Promise.race([
        AudioEngine.speak(item.en),
        new Promise((resolve) => { timeout = setTimeout(() => resolve({ error: true }), 15000); })
      ]);
    } finally {
      clearTimeout(timeout);
    }
  }

  function markComplete(item) {
    if (session.completed.has(item.id)) return;
    session.completed.add(item.id);
    if (item.completion) item.completion[item.key] = true;
    if (state.srs[item.id]?.level === 'hard') recordStudyActivity();
    else rateSRS(item.id, 'good');
  }

  async function start() {
    if (!session || running || session.finished) return;
    running = true;
    const id = ++runId;
    const active = () => id === runId && running;
    keepScreenOn(id);
    try {
      while (active()) {
        const item = session.items[session.index];
        const heard = await play(item, 'listen');
        if (!active()) return;
        if (heard.error || heard.cancelled || !heard.duration || heard.engine === 'none') return pause('error');

        const model = await play(item, 'shadow');
        if (!active()) return;
        if (model.error || model.cancelled || !model.duration || model.engine === 'none') return pause('error');
        const speakingTime = Math.max(2800, Math.min(8500, model.duration * 1350));
        await wait(speakingTime);
        if (!active()) return;

        phase = 'recall';
        showAnswer = false;
        render();
        await wait(speakingTime + 1200);
        if (!active()) return;

        const check = await play(item, 'check');
        if (!active()) return;
        if (check.error || check.cancelled || !check.duration || check.engine === 'none') return pause('error');
        markComplete(item);
        if (session.index === session.items.length - 1) {
          if (session.mode.startsWith('pattern-') && session.completed.size === session.items.length) {
            const day = Number(session.mode.slice('pattern-'.length)) + 1;
            if (!state.completedP.includes(day)) state.completedP.push(day);
            save();
          }
          pause('done');
          session.finished = true;
          saveSession();
          render();
          return;
        }
        session.index++;
        saveSession();
      }
    } catch (error) {
      console.error(error);
      if (active()) pause('error');
    }
  }

  function toggle() {
    if (session.finished) exit();
    else if (running) pause();
    else start();
  }

  function exit() {
    switchTab(collections.get(session?.sourceMode || session?.mode)?.tab || 'home');
  }

  function difficultItems() {
    return session.items.filter((item) => state.srs[item.id]?.level === 'hard');
  }

  function retryHard() {
    if (!session?.finished) return;
    const items = difficultItems();
    if (!items.length) return;
    const sourceMode = session.sourceMode || session.mode;
    session = { mode: 'retry', sourceMode, items, index: 0, completed: new Set(), finished: false };
    start();
    byId('practice-toggle').focus({ preventScroll: true });
  }

  function move(direction) {
    const next = session.index + direction;
    if (next < 0 || next >= session.items.length) return;
    const wasRunning = running;
    pause('ready');
    session.index = next;
    saveSession();
    if (wasRunning) start();
    else render();
  }

  function renderHardButton(id) {
    const marked = state.srs[id]?.level === 'hard';
    const button = byId('practice-hard');
    button.setAttribute('aria-pressed', String(marked));
    button.textContent = marked ? '✓ 복습 저장됨' : '어려움';
  }

  function toggleHard() {
    const id = session.items[session.index].id;
    const wasHard = state.srs[id]?.level === 'hard';
    if (wasHard) delete state.srs[id];
    else state.srs[id] = { level: 'hard', due: Date.now(), updatedAt: Date.now() };
    save();
    renderHardButton(id);
    showReviewFeedback(wasHard ? '어려움 표시를 해제했어요' : '복습에 저장했어요');
  }

  function toggleAnswer() {
    const control = byId('practice-answer');
    if (control.disabled) return;
    showAnswer = !showAnswer;
    byId('practice-en').hidden = !showAnswer;
    control.setAttribute('aria-pressed', String(showAnswer));
    control.textContent = showAnswer ? '영어 숨기기' : '영어 보기';
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running) pause();
  });
  return { open, renderHome, pause, toggle, move, toggleHard, toggleAnswer, exit, retryHard };
})();
