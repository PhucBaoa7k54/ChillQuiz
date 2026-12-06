(function () {
  'use strict';

  const NAME_SORTER = new Intl.Collator('vi', { sensitivity: 'accent', numeric: true, ignorePunctuation: false });
  const NAME_MATCHER = new Intl.Collator('vi', { sensitivity: 'base', usage: 'search' });
  const TERM_MATCHER = new Intl.Collator('en', { sensitivity: 'accent', usage: 'search' });
  const SPEECH_RATES = [0.75, 0.9, 1, 1.1, 1.25];
  const MAX_SET_TITLE_LENGTH = 80;
  const STREAK_TIERS = [
    { min: 0, name: 'Ngọn lửa tắt', title: 'Hãy bắt đầu hôm nay' },
    { min: 1, name: 'Ngọn lửa nhỏ', title: 'Ngọn lửa nhỏ' },
    { min: 3, name: 'Ngọn lửa ổn định', title: 'Ngọn lửa ổn định' },
    { min: 7, name: 'Ngọn lửa mạnh', title: 'Ngọn lửa mạnh' },
    { min: 14, name: 'Ngọn lửa rực sáng', title: 'Ngọn lửa rực sáng' },
    { min: 30, name: 'Ngọn lửa đặc biệt', title: 'Ngọn lửa đặc biệt' }
  ];
  const STREAK_MILESTONES = [1, 3, 7, 14, 30];
  const original = {
    addEditCard: window.addEditCard,
    calculateStudyStreak: window.calculateStudyStreak,
    cardEditor: window.cardEditor,
    closeModal: window.closeModal,
    drawFlash: window.drawFlash,
    drawSets: window.drawSets,
    finishActivity: window.finishActivity,
    finishMatch: window.finishMatch,
    launch: window.launch,
    library: window.library,
    load: window.load,
    nav: window.nav,
    openEditor: window.openEditor,
    saveSettings: window.saveSettings,
    settingsPage: window.settingsPage,
    showStreakMilestone: window.showStreakMilestone,
    stepCard: window.stepCard,
    streakFlameMarkup: window.streakFlameMarkup,
    streakWidget: window.streakWidget,
    syncRouteFromHash: window.syncRouteFromHash
  };
  if (!original.drawSets || !original.saveSettings || !original.openEditor) return;

  const style = document.createElement('style');
  style.textContent = '.field-error{display:block;min-height:0;margin:5px 0 0;color:var(--color-error);font-size:var(--text-xs)}.field-error:empty{display:none}input[aria-invalid="true"],textarea[aria-invalid="true"]{border-color:var(--color-error)!important;box-shadow:0 0 0 2px var(--color-error-soft)}.card-error{grid-column:1/-1}.import-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:14px 0}.import-summary div{padding:10px;border-radius:12px;background:var(--color-paper-2)}.import-summary strong{display:block;font-size:var(--text-lg)}.confirm-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:9px;margin-top:18px}.confirm-copy{margin:10px 0;color:var(--color-muted)}.speech-button.is-playing{background:var(--color-brand-soft);color:var(--color-brand)}.clear-phrase{max-width:260px}.flame-tier-0 .flame-outer,.flame-tier-0 .flame-mid,.flame-tier-0 .flame-inner{fill:var(--color-muted);opacity:.35}.flame-tier-4:before{position:absolute;inset:8% -8%;border:1px solid var(--color-accent-deep);border-radius:50%;content:"";box-shadow:0 0 18px color-mix(in oklab,var(--color-accent) 30%,transparent)}.flame-tier-4 .flame-spark{opacity:.65}.flame-tier-4 .spark-a{animation:flame-drift 1.8s ease-in-out infinite alternate}.flame-tier-4 .spark-b{animation:flame-drift 2.1s ease-in-out infinite alternate-reverse}@keyframes flame-drift{from{transform:translateY(2px);opacity:.45}to{transform:translateY(-3px);opacity:1}}@media(prefers-reduced-motion:reduce){.flame-tier-4 .flame-spark{animation:none!important;opacity:.75}}';
  document.head.appendChild(style);

  let pendingBackupImport = null;
  let selectedLibraryFolderKeys = new Set();
  let speechPlaybackToken = 0;
  let speechWatchdog = 0;
  let cachedSpeechVoices = [];
  let speechFallbackController = null;
  let activeDictionaryAudio = null;

  function normalizedSearch(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLocaleLowerCase('vi').trim();
  }

  function setDataCount(data) {
    const sets = Array.isArray(data.sets) ? data.sets : [];
    const progress = data.progress && typeof data.progress === 'object' ? Object.values(data.progress) : [];
    return {
      sets: sets.length,
      cards: sets.reduce((total, set) => total + (Array.isArray(set.cards) ? set.cards.length : 0), 0),
      progress: progress.length,
      srs: progress.filter(item => item && (item.nextReview || item.lastReviewed || item.repetitions || item.interval)).length,
      activity: Array.isArray(data.activity) ? data.activity.length : 0,
      matches: Array.isArray(data.matchRecords) ? data.matchRecords.length : 0
    };
  }

  function countMarkup(label, count) {
    return '<div><strong>' + esc(count) + '</strong><span>' + esc(label) + '</span></div>';
  }

  function createBackupDocument(data) {
    return {
      format: 'chill-english-backup',
      version: 3,
      backupId: id(),
      exportedAt: new Date().toISOString(),
      data: data || accountPayload()
    };
  }

  function downloadBackupDocument(documentData, filename) {
    const blob = new Blob([JSON.stringify(documentData, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function validDateKey(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parts = value.split('-').map(Number);
    const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return date.getUTCFullYear() === parts[0] && date.getUTCMonth() === parts[1] - 1 && date.getUTCDate() === parts[2];
  }

  function deriveStreakFields(activity, now) {
    const todayKey = localDateKey(now || new Date());
    const studyDates = new Set((Array.isArray(activity) ? activity : [])
      .map(item => String(item && item.date || '').slice(0, 10))
      .filter(date => validDateKey(date) && date <= todayKey));
    if (!studyDates.size) return { streakCount: 0, lastStudyDate: null, weekendFreezeUsed: false };
    const sorted = Array.from(studyDates).sort();
    const weekendMisses = new Set();
    let streakCount = 0;
    let alive = false;
    let lastStudyDate = null;
    const dayStates = {};
    for (let cursor = sorted[0]; cursor <= todayKey; cursor = shiftLocalDate(cursor, 1)) {
      if (studyDates.has(cursor)) {
        streakCount = alive ? streakCount + 1 : 1;
        alive = true;
        lastStudyDate = cursor;
        dayStates[cursor] = 'learned';
      } else if (cursor === todayKey) dayStates[cursor] = 'today';
      else if (alive) {
        const weekday = localDateFromKey(cursor).getDay();
        if (weekday === 0 || weekday === 6) {
          const saturday = weekday === 6 ? cursor : shiftLocalDate(cursor, -1);
          if (!weekendMisses.has(saturday)) {
            weekendMisses.add(saturday);
            dayStates[cursor] = 'frozen';
          } else {
            alive = false;
            streakCount = 0;
            dayStates[cursor] = 'missed';
          }
        } else {
          alive = false;
          streakCount = 0;
          dayStates[cursor] = 'missed';
        }
      } else dayStates[cursor] = 'missed';
    }
    const todayWeekday = localDateFromKey(todayKey).getDay();
    const weekendStart = todayWeekday === 6 ? todayKey : shiftLocalDate(todayKey, -1);
    const status = studyDates.has(todayKey) ? 'learned' : alive && (dayStates[shiftLocalDate(todayKey, -1)] === 'frozen' || ((todayWeekday === 0 || todayWeekday === 6) && !weekendMisses.has(weekendStart))) ? 'frozen' : alive ? 'ash' : 'new';
    return {
      streakCount: alive ? streakCount : 0,
      lastStudyDate,
      weekendFreezeUsed: status === 'frozen'
    };
  }

  function validateBackupData(raw) {
    if (raw && raw.format && raw.format !== 'chill-english-backup') throw new Error('Tệp không phải bản sao lưu Chill English Quiz.');
    if (raw && raw.format && (!Number.isInteger(Number(raw.version)) || Number(raw.version) < 1 || Number(raw.version) > 3)) {
      throw new Error('Phiên bản bản sao lưu không được hỗ trợ.');
    }
    const source = raw && raw.format === 'chill-english-backup' ? raw.data : (raw && (raw.payload || raw));
    if (!source || typeof source !== 'object' || Array.isArray(source) || !Array.isArray(source.sets)) {
      throw new Error('Bản sao lưu thiếu danh sách Study Sets.');
    }
    if (source.folders !== undefined && !Array.isArray(source.folders)) throw new Error('Danh sách thư mục không hợp lệ.');
    if (source.progress !== undefined && (!source.progress || typeof source.progress !== 'object' || Array.isArray(source.progress))) {
      throw new Error('Dữ liệu tiến độ không hợp lệ.');
    }
    if (source.activity !== undefined && !Array.isArray(source.activity)) throw new Error('Lịch sử học tập không hợp lệ.');
    if (source.matchRecords !== undefined && !Array.isArray(source.matchRecords)) throw new Error('Lịch sử ghép từ không hợp lệ.');
    if (source.settings !== undefined && (!source.settings || typeof source.settings !== 'object' || Array.isArray(source.settings))) {
      throw new Error('Cài đặt không hợp lệ.');
    }

    const setIds = new Set();
    const normalizedSets = [];
    for (const inputSet of source.sets) {
      if (!inputSet || typeof inputSet !== 'object' || Array.isArray(inputSet) || typeof inputSet.title !== 'string' || !Array.isArray(inputSet.cards)) {
        throw new Error('Một Study Set có cấu trúc không hợp lệ.');
      }
      const title = inputSet.title.trim();
      const folder = typeof inputSet.folder === 'string' ? inputSet.folder : '';
      if (!title || Array.from(title).length > MAX_SET_TITLE_LENGTH || /[\u0000-\u001f\u007f]/.test(title)) {
        throw new Error('Study Set có tên trống, quá dài hoặc chứa ký tự điều khiển.');
      }
      const setId = typeof inputSet.id === 'string' && inputSet.id.trim() ? inputSet.id.trim() : id();
      if (setIds.has(setId)) throw new Error('Bản sao lưu có Study Set trùng ID: ' + title + '.');
      setIds.add(setId);
      if (normalizedSets.some(set => set.folder === folder && NAME_MATCHER.compare(set.title, title) === 0)) {
        throw new Error('Bản sao lưu có tên Study Set trùng trong cùng thư mục: ' + title + '.');
      }
      if (!inputSet.cards.length) throw new Error('Study Set “' + title + '” chưa có Flashcard.');

      const cardIds = new Set();
      const terms = [];
      const cards = [];
      for (const inputCard of inputSet.cards) {
        if (!inputCard || typeof inputCard !== 'object' || Array.isArray(inputCard) || typeof inputCard.term !== 'string' || typeof inputCard.meaning !== 'string') {
          throw new Error('Một Flashcard trong “' + title + '” có cấu trúc không hợp lệ.');
        }
        const term = inputCard.term.trim();
        const meaning = inputCard.meaning.trim();
        if (!term || !meaning) throw new Error('Study Set “' + title + '” có Flashcard thiếu từ hoặc nghĩa.');
        if (terms.some(previous => TERM_MATCHER.compare(previous, term) === 0)) {
          throw new Error('Study Set “' + title + '” có Flashcard trùng từ: ' + term + '.');
        }
        terms.push(term);
        const cardId = typeof inputCard.id === 'string' && inputCard.id.trim() ? inputCard.id.trim() : id();
        if (cardIds.has(cardId)) throw new Error('Study Set “' + title + '” có Flashcard trùng ID.');
        cardIds.add(cardId);
        const card = Object.assign({}, inputCard, { id: cardId, term, meaning });
        for (const scoreKey of ['bestPronunciationScore', 'lastPronunciationScore']) {
          const score = inputCard[scoreKey];
          card[scoreKey] = typeof score === 'number' && Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : null;
        }
        for (const listKey of ['pronunciationHistory', 'pronunciationCharacterScores', 'pronunciationPhonemes']) {
          if (inputCard[listKey] !== undefined && !Array.isArray(inputCard[listKey])) throw new Error('Lịch sử phát âm của “' + term + '” không hợp lệ.');
          if (Array.isArray(inputCard[listKey])) card[listKey] = inputCard[listKey].slice();
        }
        card.pronunciationErrors = Math.max(0, Number(inputCard.pronunciationErrors) || 0);
        card.pronunciationAttempts = Math.max(0, Number(inputCard.pronunciationAttempts) || 0);
        cards.push(card);
      }
      normalizedSets.push(Object.assign({}, inputSet, { id: setId, title, folder, _shared: undefined, cards }));
    }

    const folders = [];
    for (const inputFolder of source.folders || []) {
      const folder = typeof inputFolder === 'string' ? inputFolder : (inputFolder && (inputFolder.name || inputFolder.title));
      if (typeof folder !== 'string' || !folder.trim()) throw new Error('Một thư mục trong bản sao lưu không hợp lệ.');
      if (!folders.includes(folder.trim())) folders.push(folder.trim());
    }
    const progress = {};
    for (const [key, value] of Object.entries(source.progress || {})) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Một bản ghi tiến độ không hợp lệ.');
      for (const field of ['correct', 'incorrect', 'repetitions', 'interval', 'easeFactor']) {
        if (value[field] !== undefined && (!Number.isFinite(Number(value[field])) || Number(value[field]) < 0)) {
          throw new Error('Một bản ghi tiến độ có số liệu không hợp lệ.');
        }
      }
      for (const field of ['lastReviewed', 'nextReview']) {
        if (value[field] && !validDateKey(String(value[field]))) throw new Error('Một lịch ôn SRS có ngày không hợp lệ.');
      }
      if (value.status !== undefined && typeof value.status !== 'string') throw new Error('Một trạng thái SRS không hợp lệ.');
      progress[key] = Object.assign({}, value);
    }
    const activity = (source.activity || []).map(item => {
      if (!item || typeof item !== 'object' || !validDateKey(String(item.date || '').slice(0, 10))) {
        throw new Error('Một bản ghi lịch sử học tập có ngày không hợp lệ.');
      }
      return Object.assign({}, item);
    });
    const derivedStreak = deriveStreakFields(activity);
    if (source.streakCount !== undefined && (!Number.isSafeInteger(Number(source.streakCount)) || Number(source.streakCount) < 0 || Number(source.streakCount) > 100000)) {
      throw new Error('Số ngày streak trong bản sao lưu không hợp lệ.');
    }
    if (source.lastStudyDate !== undefined && source.lastStudyDate !== null && (!validDateKey(source.lastStudyDate) || source.lastStudyDate > today())) {
      throw new Error('Ngày học gần nhất trong bản sao lưu không hợp lệ.');
    }
    if (source.weekendFreezeUsed !== undefined && typeof source.weekendFreezeUsed !== 'boolean') {
      throw new Error('Trạng thái đóng băng cuối tuần trong bản sao lưu không hợp lệ.');
    }
    const streakCount = source.streakCount === undefined ? derivedStreak.streakCount : Number(source.streakCount);
    const lastStudyDate = source.lastStudyDate || derivedStreak.lastStudyDate;
    const weekendFreezeUsed = source.weekendFreezeUsed === undefined ? derivedStreak.weekendFreezeUsed : source.weekendFreezeUsed;
    const settings = Object.assign({ target: 15, accent: 'American', speechRate: 1 }, source.settings || {});
    const speechRate = Number(settings.speechRate);
    settings.target = Math.max(1, Number(settings.target) || 15);
    settings.accent = settings.accent === 'British' ? 'British' : 'American';
    settings.speechRate = SPEECH_RATES.includes(speechRate) ? speechRate : 1;
    return Object.assign({}, source, {
      sets: normalizedSets.filter(set => !set._shared),
      folders,
      progress,
      activity,
      streakCount,
      lastStudyDate: lastStudyDate || null,
      weekendFreezeUsed,
      favorites: Array.isArray(source.favorites) ? source.favorites.filter(item => typeof item === 'string') : [],
      settings,
      matchRecords: source.matchRecords || [],
      importedBackupIds: Array.isArray(source.importedBackupIds) ? source.importedBackupIds.filter(item => typeof item === 'string') : []
    });
  }

  function mergeProgress(existing, incoming) {
    if (!existing) return Object.assign({}, incoming);
    const oldDate = String(existing.lastReviewed || '');
    const newDate = String(incoming.lastReviewed || '');
    const latest = newDate > oldDate ? incoming : existing;
    return Object.assign({}, existing, latest, {
      correct: Math.max(Number(existing.correct) || 0, Number(incoming.correct) || 0),
      incorrect: Math.max(Number(existing.incorrect) || 0, Number(incoming.incorrect) || 0)
    });
  }

  function mergeArrayByOccurrence(existing, incoming, keyOf) {
    const result = existing.slice();
    const remaining = new Map();
    for (const item of existing) {
      const key = keyOf(item);
      remaining.set(key, (remaining.get(key) || 0) + 1);
    }
    for (const item of incoming) {
      const key = keyOf(item);
      const count = remaining.get(key) || 0;
      if (count) remaining.set(key, count - 1);
      else result.push(item);
    }
    return result;
  }

  function mergeBackupData(current, incoming, backupId) {
    if (backupId && (current.importedBackupIds || []).includes(backupId)) throw new Error('Bản sao lưu này đã được gộp trước đó.');
    const merged = JSON.parse(JSON.stringify(current));
    const localSets = merged.sets || (merged.sets = []);
    const setMap = new Map();
    const cardMaps = new Map();
    let addedSets = 0;
    let mergedSets = 0;

    for (const incomingSet of incoming.sets) {
      let target = localSets.find(set => set.id === incomingSet.id && !set._shared);
      if (!target) target = localSets.find(set => !set._shared && (set.folder || '') === (incomingSet.folder || '') && NAME_MATCHER.compare(set.title || '', incomingSet.title || '') === 0);
      if (!target) {
        target = JSON.parse(JSON.stringify(incomingSet));
        localSets.push(target);
        addedSets++;
      } else mergedSets++;
      setMap.set(incomingSet.id, target.id);
      const cardMap = new Map();
      target.cards = Array.isArray(target.cards) ? target.cards : [];
      for (const incomingCard of incomingSet.cards) {
        let targetCard = target.cards.find(card => card.id === incomingCard.id);
        if (!targetCard) targetCard = target.cards.find(card => TERM_MATCHER.compare(card.term || '', incomingCard.term || '') === 0);
        if (!targetCard) {
          targetCard = JSON.parse(JSON.stringify(incomingCard));
          target.cards.push(targetCard);
        }
        cardMap.set(incomingCard.id, targetCard.id);
      }
      cardMaps.set(incomingSet.id, cardMap);
    }

    merged.folders = Array.isArray(merged.folders) ? merged.folders : [];
    for (const folder of incoming.folders || []) if (!merged.folders.includes(folder)) merged.folders.push(folder);
    merged.progress = merged.progress || {};
    for (const [key, value] of Object.entries(incoming.progress || {})) {
      const separator = key.indexOf(':');
      if (separator < 0) continue;
      const sourceSetId = key.slice(0, separator);
      const sourceCardId = key.slice(separator + 1);
      const targetSetId = setMap.get(sourceSetId);
      const targetCardId = cardMaps.get(sourceSetId) && cardMaps.get(sourceSetId).get(sourceCardId);
      if (!targetSetId || !targetCardId) continue;
      const targetKey = targetSetId + ':' + targetCardId;
      merged.progress[targetKey] = mergeProgress(merged.progress[targetKey], value);
    }
    const mapFavorite = value => {
      const separator = String(value).indexOf(':');
      if (separator < 0) return null;
      const sourceSetId = String(value).slice(0, separator);
      const sourceCardId = String(value).slice(separator + 1);
      const targetSetId = setMap.get(sourceSetId);
      const targetCardId = cardMaps.get(sourceSetId) && cardMaps.get(sourceSetId).get(sourceCardId);
      return targetSetId && targetCardId ? targetSetId + ':' + targetCardId : null;
    };
    const favorites = new Set(merged.favorites || []);
    for (const favorite of incoming.favorites || []) {
      const mapped = mapFavorite(favorite);
      if (mapped) favorites.add(mapped);
    }
    merged.favorites = Array.from(favorites);
    const mapSession = item => {
      if (!item || !item.sid || !setMap.has(item.sid)) return null;
      return Object.assign({}, item, { sid: setMap.get(item.sid) });
    };
    const mappedActivity = (incoming.activity || []).map(mapSession).filter(Boolean);
    const mappedMatches = (incoming.matchRecords || []).map(mapSession).filter(Boolean);
    merged.activity = mergeArrayByOccurrence(merged.activity || [], mappedActivity, item => item.sessionId ? 'id:' + item.sessionId : 'legacy:' + JSON.stringify(item));
    merged.matchRecords = mergeArrayByOccurrence(merged.matchRecords || [], mappedMatches, item => item.sessionId ? 'id:' + item.sessionId : 'legacy:' + JSON.stringify(item));
    const derivedStreak = deriveStreakFields(merged.activity);
    const streakSources = [current, incoming].filter(item => item && validDateKey(item.lastStudyDate));
    const latestSourceDate = streakSources.reduce((latest, item) => item.lastStudyDate > latest ? item.lastStudyDate : latest, '');
    const latestDate = [derivedStreak.lastStudyDate || '', latestSourceDate].reduce((latest, date) => date > latest ? date : latest, '');
    const sameDateSources = streakSources.filter(item => item.lastStudyDate === latestDate);
    merged.lastStudyDate = latestDate || null;
    merged.streakCount = sameDateSources.length ? Math.max(...sameDateSources.map(item => Number(item.streakCount) || 0)) : derivedStreak.streakCount;
    merged.weekendFreezeUsed = derivedStreak.lastStudyDate === latestDate && derivedStreak.weekendFreezeUsed || sameDateSources.some(item => item.weekendFreezeUsed === true);
    merged.importedBackupIds = Array.from(new Set([...(merged.importedBackupIds || []), ...(incoming.importedBackupIds || []), ...(backupId ? [backupId] : [])]));
    return { data: merged, addedSets, mergedSets };
  }

  function showImportPreview(data, backupId) {
    pendingBackupImport = { data, backupId };
    const current = setDataCount(accountPayload());
    const incoming = setDataCount(data);
    const cloudNote = syncReady && syncUser ? '<p class="confirm-copy">Sau khi lưu, thay đổi sẽ được đồng bộ lên tài khoản đang đăng nhập.</p>' : '';
    document.getElementById('modalroot').innerHTML = '<div class="overlay" onclick="if(event.target===this)closeModal()"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="backupPreviewTitle"><div class="modalhead"><h2 id="backupPreviewTitle">Xem trước bản sao lưu</h2><button type="button" class="close" aria-label="Đóng" onclick="closeModal()">×</button></div><p class="confirm-copy">Tệp có ' + incoming.sets + ' Study Sets, ' + incoming.cards + ' Flashcards, ' + incoming.progress + ' bản ghi tiến độ (trong đó ' + incoming.srs + ' có lịch SRS), ' + incoming.activity + ' phiên học và ' + incoming.matches + ' lượt ghép từ.</p><div class="import-summary">' + countMarkup('Study Sets hiện tại', current.sets) + countMarkup('Flashcards hiện tại', current.cards) + countMarkup('Phiên học hiện tại', current.activity) + countMarkup('Lượt ghép từ hiện tại', current.matches) + '</div><p class="confirm-copy"><b>Gộp:</b> thêm thẻ/bộ mới, giữ cài đặt và nội dung hiện có; tiến độ mới nhất được giữ lại.</p><p class="confirm-copy"><b>Thay thế:</b> dùng dữ liệu trong tệp cho thiết bị này. Một bản sao lưu hiện tại sẽ được tải xuống trước khi thay.</p>' + cloudNote + '<div class="confirm-actions"><button type="button" class="btn secondary" onclick="closeModal()">Hủy</button><button type="button" class="btn secondary" onclick="applyBackupImport(\'merge\')">Gộp dữ liệu</button><button type="button" class="btn danger" onclick="applyBackupImport(\'replace\')">Thay thế dữ liệu</button></div></div></div>';
  }

  function resetStudySessions() {
    reviewQueue = [];
    reviewCards = [];
    reviewTotal = 0;
    reviewCorrect = 0;
    reviewCorrectKeys = [];
    reviewRetryQueue = [];
    reviewTest = null;
    reviewTestCards = [];
    activeSet = null;
    session = null;
    matchState = null;
    flashSession = null;
    pronunciationSession = null;
    if (matchTimer) clearInterval(matchTimer);
    if (matchFeedbackTimer) clearTimeout(matchFeedbackTimer);
    matchTimer = null;
    matchFeedbackTimer = null;
    stopVocabularySpeech();
  }

  window.applyBackupImport = function (mode) {
    if (!pendingBackupImport || !['merge', 'replace'].includes(mode)) return;
    const pending = pendingBackupImport;
    const previousState = state;
    const previousStorage = localStorage.getItem(KEY);
    let nextState;
    let message;
    if (mode === 'replace') {
      if (!confirm('Thay thế sẽ ghi đè dữ liệu học tập trên thiết bị này' + (syncReady && syncUser ? ' và đồng bộ thay đổi lên tài khoản đang đăng nhập' : '') + '. Tiếp tục?')) return;
      if (prompt('Để xác nhận, nhập đúng cụm: THAY THẾ') !== 'THAY THẾ') {
        toast('Đã hủy thao tác thay thế.');
        return;
      }
      downloadBackupDocument(createBackupDocument(accountPayload()), 'chill-english-before-import-' + today() + '.json');
      nextState = pending.data;
      message = 'Đã khôi phục ' + nextState.sets.length + ' Study Sets và ' + setDataCount(nextState).cards + ' Flashcards.';
    } else {
      try {
        const merged = mergeBackupData(state, pending.data, pending.backupId);
        nextState = merged.data;
        message = 'Đã gộp ' + merged.addedSets + ' Study Sets mới; ' + merged.mergedSets + ' bộ trùng được gộp thẻ và tiến độ.';
      } catch (error) {
        toast(error.message || 'Không thể gộp bản sao lưu.');
        return;
      }
    }
    try {
      state = nextState;
      save();
    } catch (error) {
      state = previousState;
      try {
        if (previousStorage === null) localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, previousStorage);
      } catch (_) {}
      toast('Không lưu được bản sao lưu; dữ liệu trước đó đã được khôi phục.');
      return;
    }
    resetStudySessions();
    pendingBackupImport = null;
    original.closeModal();
    nav('home');
    toast(message);
  };

  window.exportData = function () {
    downloadBackupDocument(createBackupDocument(accountPayload()), 'chill-english-backup-' + today() + '.json');
    toast('Đã xuất Study Sets, Flashcards, tiến độ, lịch sử và lịch ôn SRS.');
  };

  window.validateBackupData = validateBackupData;
  window.importData = function (event) {
    const input = event && event.target;
    const file = input && input.files && input.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      input.value = '';
      toast('Tệp quá lớn. Giới hạn nhập là 10 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const data = validateBackupData(parsed);
        const backupId = parsed && typeof parsed.backupId === 'string' ? parsed.backupId : '';
        showImportPreview(data, backupId);
      } catch (error) {
        toast('Không thể nhập: ' + (error.message || 'tệp JSON không hợp lệ.'));
      } finally {
        input.value = '';
      }
    };
    reader.onerror = function () {
      input.value = '';
      toast('Không đọc được tệp sao lưu.');
    };
    reader.readAsText(file);
  };

  window.closeModal = function () {
    pendingBackupImport = null;
    return original.closeModal();
  };

  function libraryFolderChipMarkup() {
    const folders = Array.from(new Set(state.sets
      .filter(set => !set._shared && String(set.folder || '').trim())
      .map(set => String(set.folder).trim())))
      .sort((a, b) => NAME_SORTER.compare(a, b));
    const filters = [];
    if (state.sets.some(set => set._shared)) filters.push({ key: 'shared', label: 'Thư viện chung' });
    if (state.sets.some(set => !set._shared && !String(set.folder || '').trim())) filters.push({ key: 'unfiled', label: 'Chưa phân loại' });
    folders.forEach(folder => filters.push({ key: 'folder:' + folder, label: folder }));
    const allPressed = selectedLibraryFolderKeys.size === 0;
    const buttons = [{ key: 'all', label: 'Tất cả' }].concat(filters).map(filter => {
      const pressed = filter.key === 'all' ? allPressed : selectedLibraryFolderKeys.has(filter.key);
      return '<button type="button" class="library-merge-chip' + (pressed ? ' is-selected' : '') + '" data-library-folder="' + esc(filter.key) + '" aria-pressed="' + String(pressed) + '">' + esc(filter.label) + '</button>';
    }).join('');
    const status = allPressed ? 'Đang hiển thị tất cả bộ thẻ' : selectedLibraryFolderKeys.size + ' nhóm đang chọn';
    return '<section class="library-chip-filter" aria-label="Lọc thư viện theo nhóm"><div class="library-chip-heading"><strong>Nhóm bộ thẻ</strong><span id="libraryFilterStatus" class="library-filter-status" aria-live="polite">' + esc(status) + '</span></div><div class="library-merge-chips" role="group" aria-label="Chọn một hoặc nhiều nhóm">' + buttons + '</div></section>';
  }

  function libraryFolderMatches(set, key) {
    if (key === 'shared') return !!set._shared;
    if (key === 'unfiled') return !set._shared && !String(set.folder || '').trim();
    if (key.indexOf('folder:') === 0) return !set._shared && String(set.folder || '').trim() === key.slice(7);
    return false;
  }

  function updateLibraryFolderChipStates() {
    const chips = Array.from(document.querySelectorAll('.library-merge-chip'));
    const selected = chips.map(chip => chip.dataset.libraryFolder === 'all'
      ? selectedLibraryFolderKeys.size === 0
      : selectedLibraryFolderKeys.has(chip.dataset.libraryFolder));
    chips.forEach((chip, index) => {
      chip.classList.toggle('is-selected', selected[index]);
      chip.classList.toggle('is-joined-left', !!selected[index] && !!selected[index - 1]);
      chip.classList.toggle('is-joined-right', !!selected[index] && !!selected[index + 1]);
      chip.setAttribute('aria-pressed', String(!!selected[index]));
    });
    const status = document.getElementById('libraryFilterStatus');
    if (status) status.textContent = selectedLibraryFolderKeys.size
      ? selectedLibraryFolderKeys.size + ' nhóm đang chọn'
      : 'Đang hiển thị tất cả bộ thẻ';
  }

  window.library = function () {
    let markup = original.library()
      .replace('<option value="alpha">Tên A–Z</option>', '<option value="alpha">Tên A–Z</option><option value="alpha-desc">Tên Z–A</option>');
    const folderStart = markup.indexOf('<select id="folderFilter"');
    const closingTag = '</select>';
    if (folderStart >= 0) {
      const folderEnd = markup.indexOf(closingTag, folderStart);
      if (folderEnd >= 0) {
        const hiddenSelect = '<select id="folderFilter" hidden aria-hidden="true" tabindex="-1" style="display:none"><option value=""></option></select>';
        markup = markup.slice(0, folderStart) + hiddenSelect + markup.slice(folderEnd + closingTag.length);
      }
    }
    return markup.replace('<div id="sets" class="setgrid"></div>', libraryFolderChipMarkup() + '<div id="sets" class="setgrid"></div>');
  };

  window.drawSets = function () {
    const root = document.getElementById('sets');
    if (!root) return;
    const query = normalizedSearch(document.getElementById('setSearch') && document.getElementById('setSearch').value);
    const selectedFolders = Array.from(selectedLibraryFolderKeys);
    const sort = (document.getElementById('sortSets') && document.getElementById('sortSets').value) || 'recent';
    const sets = state.sets.filter(set => {
      const folderMatches = selectedFolders.length === 0 || selectedFolders.some(key => libraryFolderMatches(set, key));
      const textMatches = !query || normalizedSearch(set.title).includes(query) || (set.cards || []).some(card => normalizedSearch(card.term).includes(query) || normalizedSearch(card.meaning).includes(query));
      return folderMatches && textMatches;
    });
    if (sort === 'alpha' || sort === 'alpha-desc') {
      sets.sort((a, b) => {
        const order = NAME_SORTER.compare(String(a.title || ''), String(b.title || ''));
        return sort === 'alpha-desc' ? -order : order;
      });
    } else if (sort === 'created') {
      sets.sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
    } else {
      sets.sort((a, b) => String(b.lastStudied || b.created || '').localeCompare(String(a.lastStudied || a.created || '')));
    }
    root.className = document.getElementById('viewType') && document.getElementById('viewType').value === 'list' ? '' : 'setgrid';
    root.innerHTML = sets.length
      ? sets.map(setCard).join('')
      : query || selectedFolders.length
        ? empty('Không có bộ thẻ phù hợp', 'Thử bỏ bớt nhóm đang chọn hoặc đổi từ khóa tìm kiếm.')
        : empty('Chưa có bộ thẻ', 'Bộ thẻ đã chia sẻ sẽ xuất hiện ở đây sau khi bạn đăng nhập.');
    updateLibraryFolderChipStates();
  };

  document.addEventListener('click', function (event) {
    const chip = event.target && event.target.closest && event.target.closest('.library-merge-chip');
    if (!chip) return;
    const key = chip.dataset.libraryFolder;
    if (key === 'all') selectedLibraryFolderKeys.clear();
    else if (selectedLibraryFolderKeys.has(key)) selectedLibraryFolderKeys.delete(key);
    else selectedLibraryFolderKeys.add(key);

    const joining = key === 'all' ? selectedLibraryFolderKeys.size === 0 : selectedLibraryFolderKeys.has(key);
    chip.classList.remove('is-joining', 'is-splitting');
    requestAnimationFrame(function () {
      chip.classList.add(joining ? 'is-joining' : 'is-splitting');
      setTimeout(function () { chip.classList.remove('is-joining', 'is-splitting'); }, 420);
    });
    updateLibraryFolderChipStates();
    window.drawSets();
  });

  window.validateSetTitleInput = function (sid) {
    const field = document.getElementById('editTitle');
    const error = document.getElementById('editTitleError');
    if (!field || !error) return true;
    const title = field.value.trim();
    const folder = document.getElementById('editFolder') && document.getElementById('editFolder').value || '';
    let message = '';
    if (!title) message = 'Vui lòng nhập tên Study Set.';
    else if (Array.from(title).length > MAX_SET_TITLE_LENGTH) message = 'Tên Study Set tối đa ' + MAX_SET_TITLE_LENGTH + ' ký tự.';
    else if (/[\u0000-\u001f\u007f]/.test(title)) message = 'Tên Study Set không được chứa ký tự điều khiển.';
    else if (state.sets.some(set => !set._shared && set.id !== sid && (set.folder || '') === folder && NAME_MATCHER.compare(set.title || '', title) === 0)) {
      message = 'Đã có Study Set cùng tên trong thư mục này.';
    }
    field.setAttribute('aria-invalid', String(!!message));
    error.textContent = message;
    return !message;
  };

  window.cardEditor = function (card) {
    const value = card || {};
    return original.cardEditor(value)
      .replace('class="editcard"', 'class="editcard" data-card-id="' + esc(value.id || '') + '"')
      .replace('</div><button type="button" class="dots"', '</div><p class="field-error card-error" role="alert"></p><button type="button" class="dots" aria-label="Xóa thẻ"');
  };

  window.openEditor = function (sid) {
    original.openEditor(sid);
    const title = document.getElementById('editTitle');
    const folder = document.getElementById('editFolder');
    const cardList = document.getElementById('cardsEditor');
    if (title) {
      title.maxLength = MAX_SET_TITLE_LENGTH;
      title.setAttribute('aria-describedby', 'editTitleError');
      const error = document.createElement('p');
      error.id = 'editTitleError';
      error.className = 'field-error';
      error.setAttribute('role', 'alert');
      title.parentNode.appendChild(error);
      title.addEventListener('input', () => validateSetTitleInput(sid || ''));
    }
    if (folder) folder.addEventListener('change', () => validateSetTitleInput(sid || ''));
    if (cardList) {
      const error = document.createElement('p');
      error.id = 'cardsEditorError';
      error.className = 'field-error';
      error.setAttribute('role', 'alert');
      cardList.parentNode.insertBefore(error, cardList);
      if (sid) {
        const backupNote = document.createElement('p');
        backupNote.className = 'footnote';
        backupNote.textContent = 'Khi lưu thay đổi, một bản sao lưu sẽ được tải xuống để bảo vệ tiến độ và lịch sử hiện có.';
        cardList.parentNode.insertBefore(backupNote, cardList);
      }
    }
  };

  window.saveSet = async function (sid) {
    const titleField = document.getElementById('editTitle');
    if (!titleField || !validateSetTitleInput(sid || '')) {
      if (titleField) titleField.focus();
      return;
    }
    const existing = sid ? setObj(sid) : null;
    if (sid && (!existing || existing._shared)) return;
    const rows = Array.from(document.querySelectorAll('.editcard'));
    const cards = [];
    let invalidRow = null;
    let invalidField = null;
    const termSeen = [];
    for (const row of rows) {
      const termField = row.querySelector('.term-input');
      const meaningField = row.querySelector('.detail-input');
      const term = (termField && termField.value || '').trim();
      const meaning = (meaningField && meaningField.value || '').trim();
      const error = row.querySelector('.card-error');
      if (error) error.textContent = '';
      if (termField) termField.setAttribute('aria-invalid', 'false');
      if (meaningField) meaningField.setAttribute('aria-invalid', 'false');
      if (!term && !meaning) continue;
      let message = '';
      let rowField = null;
      if (!term || !meaning) {
        message = 'Mỗi Flashcard cần có cả từ tiếng Anh và nghĩa.';
        rowField = !term ? termField : meaningField;
      } else if (termSeen.some(value => TERM_MATCHER.compare(value, term) === 0)) {
        message = 'Từ này đã có trong Study Set.';
        rowField = termField;
      }
      if (message) {
        if (error) error.textContent = message;
        if (rowField) rowField.setAttribute('aria-invalid', 'true');
        invalidField = invalidField || rowField;
        invalidRow = invalidRow || row;
        continue;
      }
      termSeen.push(term);
      const prior = (existing && existing.cards || []).find(card => card.id && card.id === row.dataset.cardId)
        || (existing && existing.cards || []).find(card => TERM_MATCHER.compare(card.term || '', term) === 0);
      cards.push(Object.assign({}, prior || {}, {
        id: prior && prior.id || id(),
        term,
        pos: row.querySelector('.pos-input').value.trim(),
        meaning,
        ipa: row.querySelector('.ipa-input').value.trim(),
        definition: prior && prior.definition || '',
        example: row.querySelector('.example-input').value.trim(),
        image: row.querySelector('.image-input').value.trim()
      }));
    }
    const cardsError = document.getElementById('cardsEditorError');
    if (cardsError) cardsError.textContent = '';
    if (invalidRow) {
      if (cardsError) cardsError.textContent = 'Hãy hoàn thiện các Flashcard được đánh dấu trước khi lưu.';
      if (invalidField) invalidField.focus();
      return;
    }
    if (!cards.length) {
      if (cardsError) cardsError.textContent = 'Thêm ít nhất một Flashcard có đủ từ và nghĩa.';
      const firstTerm = document.querySelector('.term-input');
      if (firstTerm) firstTerm.focus();
      return;
    }
    const title = titleField.value.trim();
    const folder = document.getElementById('editFolder').value;
    const previousState = state;
    const previousStorage = localStorage.getItem(KEY);
    const nextState = JSON.parse(JSON.stringify(state));
    const object = existing ? nextState.sets.find(set => set.id === sid) : { id: id(), created: today() };
    if (existing) downloadBackupDocument(createBackupDocument(accountPayload()), 'chill-english-before-edit-' + String(sid).slice(0, 8) + '-' + today() + '.json');
    Object.assign(object, {
      title,
      description: document.getElementById('editDescription').value.trim(),
      folder,
      cards
    });
    if (!existing) nextState.sets.unshift(object);
    state = nextState;
    try {
      save();
    } catch (_) {
      state = previousState;
      try { if (previousStorage === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, previousStorage); } catch (_) {}
      toast('Không lưu được Study Set. Dữ liệu chưa được thay đổi.');
      return;
    }
    original.closeModal();
    let sharedUpdated = true;
    if (publishedDeckIds.has(object.id)) sharedUpdated = await upsertSharedDeck(object);
    render();
    toast(sharedUpdated ? 'Đã lưu Study Set.' : 'Đã lưu riêng, nhưng chưa cập nhật được bản chia sẻ.');
  };

  window.deleteSet = function (sid) {
    const set = setObj(sid);
    if (!set || set._shared) return;
    const published = publishedDeckIds.has(sid);
    document.getElementById('modalroot').innerHTML = '<div class="overlay" onclick="if(event.target===this)closeModal()"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="deleteSetTitle"><div class="modalhead"><h2 id="deleteSetTitle">Xóa Study Set?</h2><button type="button" class="close" aria-label="Đóng" onclick="closeModal()">×</button></div><p><b>' + esc(set.title) + '</b></p><p class="confirm-copy">Thao tác này xóa ' + set.cards.length + ' Flashcard, tiến độ SRS và lịch sử gắn với bộ này trên thiết bị.' + (published ? ' Bản chia sẻ của bộ cũng sẽ bị gỡ.' : '') + '</p><p class="confirm-copy">Một bản sao lưu JSON sẽ được tải xuống trước khi xóa.</p><div class="confirm-actions"><button id="cancelDeleteSet" type="button" class="btn secondary" onclick="closeModal()">Hủy</button><button id="confirmDeleteSet" type="button" class="btn danger" onclick="confirmDeleteSet(' + jsLiteral(sid) + ')">Xác nhận xóa</button></div></div></div>';
    setTimeout(() => document.getElementById('cancelDeleteSet') && document.getElementById('cancelDeleteSet').focus(), 0);
  };

  window.confirmDeleteSet = async function (sid) {
    const set = setObj(sid);
    if (!set || set._shared) return;
    const button = document.getElementById('confirmDeleteSet');
    if (button) { button.disabled = true; button.textContent = 'Đang xóa…'; }
    const previous = state;
    const previousStorage = localStorage.getItem(KEY);
    downloadBackupDocument(createBackupDocument(accountPayload()), 'chill-english-before-delete-' + String(sid).slice(0, 8) + '-' + today() + '.json');
    const next = JSON.parse(JSON.stringify(state));
    next.sets = next.sets.filter(item => item.id !== sid);
    for (const key of Object.keys(next.progress || {})) if (key.startsWith(sid + ':')) delete next.progress[key];
    next.favorites = (next.favorites || []).filter(key => !key.startsWith(sid + ':'));
    next.activity = (next.activity || []).filter(item => item.sid !== sid);
    next.matchRecords = (next.matchRecords || []).filter(item => item.sid !== sid);
    state = next;
    try {
      save();
    } catch (_) {
      state = previous;
      try { if (previousStorage === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, previousStorage); } catch (_) {}
      if (button) { button.disabled = false; button.textContent = 'Xác nhận xóa'; }
      toast('Không lưu được thay đổi; Study Set vẫn được giữ lại trên thiết bị.');
      return;
    }
    if (publishedDeckIds.has(sid)) {
      try {
        if (!syncUser || !syncClient) throw new Error('Chưa kết nối tài khoản.');
        const result = await syncClient.from('shared_decks').delete().eq('owner_id', syncUser.id).eq('deck_id', sid);
        if (result.error) throw result.error;
      } catch (error) {
        state = previous;
        try { if (previousStorage === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, previousStorage); } catch (_) {}
        if (syncReady && syncUser) scheduleCloudSync();
        if (button) { button.disabled = false; button.textContent = 'Xác nhận xóa'; }
        toast('Không xóa được bản chia sẻ; Study Set và dữ liệu đã được khôi phục. ' + (error.message || ''));
        return;
      }
    }
    publishedDeckIds.delete(sid);
    if (activeSet === sid) {
      activeSet = null;
      session = null;
      matchState = null;
      flashSession = null;
    }
    original.closeModal();
    render();
    toast('Đã xóa Study Set và cập nhật tiến độ liên quan.');
  };

  window.clearData = function () {
    const counts = setDataCount(accountPayload());
    document.getElementById('modalroot').innerHTML = '<div class="overlay" onclick="if(event.target===this)closeModal()"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="clearDataTitle"><div class="modalhead"><h2 id="clearDataTitle">Xóa dữ liệu trên thiết bị?</h2><button type="button" class="close" aria-label="Đóng" onclick="closeModal()">×</button></div><p class="confirm-copy">Thao tác xóa ' + counts.sets + ' Study Sets, ' + counts.cards + ' Flashcards, tiến độ SRS và lịch sử khỏi thiết bị này. Bản đồng bộ trên tài khoản vẫn được giữ nguyên.</p><p class="confirm-copy">Một bản sao lưu JSON sẽ được tải xuống trước khi xóa. Để tiếp tục, xác nhận thêm một bước và nhập cụm xác nhận.</p><div class="confirm-actions"><button type="button" class="btn secondary" onclick="closeModal()">Hủy</button><button type="button" class="btn danger" onclick="showClearDataStepTwo()">Tiếp tục</button></div></div></div>';
  };

  window.showClearDataStepTwo = function () {
    document.getElementById('modalroot').innerHTML = '<div class="overlay"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="clearDataFinalTitle"><div class="modalhead"><h2 id="clearDataFinalTitle">Xác nhận lần cuối</h2><button type="button" class="close" aria-label="Đóng" onclick="closeModal()">×</button></div><p class="confirm-copy">Nhập chính xác <b>XOA DU LIEU</b> để tải bản sao lưu và xóa dữ liệu cục bộ. Thao tác này không xóa dữ liệu trên tài khoản đồng bộ.</p><div class="formgroup"><label for="clearDataPhrase">Cụm xác nhận</label><input id="clearDataPhrase" class="field clear-phrase" autocomplete="off"></div><div class="confirm-actions"><button type="button" class="btn secondary" onclick="closeModal()">Hủy</button><button id="confirmClearData" type="button" class="btn danger" disabled onclick="confirmClearData()">Tải backup và xóa</button></div></div></div>';
    const field = document.getElementById('clearDataPhrase');
    const button = document.getElementById('confirmClearData');
    field.addEventListener('input', () => { button.disabled = field.value !== 'XOA DU LIEU'; });
    field.focus();
  };

  window.confirmClearData = function () {
    const field = document.getElementById('clearDataPhrase');
    if (!field || field.value !== 'XOA DU LIEU') return;
    const previousState = state;
    const previousStorage = localStorage.getItem(KEY);
    try {
      downloadBackupDocument(createBackupDocument(accountPayload()), 'chill-english-before-clear-' + today() + '.json');
      localStorage.removeItem(KEY);
      state = load();
      syncReady = false;
      resetStudySessions();
      original.closeModal();
      render();
      toast(syncUser ? 'Đã xóa dữ liệu trên thiết bị. Bản đồng bộ trên tài khoản vẫn còn.' : 'Đã xóa dữ liệu trên thiết bị. Bản sao lưu đã được tải xuống.');
    } catch (_) {
      state = previousState;
      try { if (previousStorage === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, previousStorage); } catch (_) {}
      toast('Không thể xóa dữ liệu trên thiết bị. Dữ liệu hiện tại vẫn được giữ lại.');
    }
  };

  window.stopVocabularySpeech = function () {
    speechPlaybackToken++;
    clearTimeout(speechWatchdog);
    speechWatchdog = 0;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    speechFallbackController?.abort();
    speechFallbackController = null;
    if (activeDictionaryAudio) {
      activeDictionaryAudio.onended = null;
      activeDictionaryAudio.onerror = null;
      activeDictionaryAudio.onplaying = null;
      activeDictionaryAudio.pause();
      activeDictionaryAudio.removeAttribute('src');
      activeDictionaryAudio.load();
      activeDictionaryAudio = null;
    }
    window.ChillPronunciation?.releaseAudioResources?.().catch(() => {});
    window.__activeUtterance = null;
    window.__activeAudio = null;
    document.querySelectorAll('.speech-button').forEach(button => {
      button.disabled = false;
      button.classList.remove('is-playing');
      button.setAttribute('aria-pressed', 'false');
      button.textContent = '🔊';
      const word = button.dataset.speechWord || '';
      button.setAttribute('aria-label', word ? 'Nghe ' + word : 'Nghe phát âm');
    });
  };

  function collectSpeechVoices() {
    if (!('speechSynthesis' in window)) return [];
    cachedSpeechVoices = window.speechSynthesis.getVoices().filter(voice => voice && /^en(?:-|$)/i.test(voice.lang || ''));
    return cachedSpeechVoices;
  }
  if ('speechSynthesis' in window) {
    collectSpeechVoices();
    if (typeof window.speechSynthesis.addEventListener === 'function') window.speechSynthesis.addEventListener('voiceschanged', collectSpeechVoices);
    else {
      const previousVoicesChanged = window.speechSynthesis.onvoiceschanged;
      window.speechSynthesis.onvoiceschanged = event => {
        collectSpeechVoices();
        if (typeof previousVoicesChanged === 'function') previousVoicesChanged.call(window.speechSynthesis, event);
      };
    }
  }
  function waitForSpeechVoices(timeout = 650) {
    const voices = collectSpeechVoices();
    if (voices.length || typeof window.speechSynthesis.addEventListener !== 'function') return Promise.resolve(voices);
    return new Promise(resolve => {
      let timer;
      const finish = () => {
        clearTimeout(timer);
        window.speechSynthesis.removeEventListener?.('voiceschanged', finish);
        resolve(collectSpeechVoices());
      };
      timer = setTimeout(finish, timeout);
      window.speechSynthesis.addEventListener('voiceschanged', finish, { once: true });
    });
  }
  function rankSpeechVoice(voices, language) {
    const preferred = language.toLowerCase();
    const quality = /natural|online|neural|google\s+(?:us|uk)\s+english|microsoft\s+(?:aria|guy|sonia)|samantha|daniel|alex|serena/i;
    const lowQuality = /espeak|robot|novelty|compact/i;
    return voices.filter(voice => {
      const name = String(voice.name || '');
      return /^en(?:-|$)/i.test(voice.lang || '') && !lowQuality.test(name) && quality.test(name);
    }).map(voice => {
      const lang = String(voice.lang || '').toLowerCase();
      const name = String(voice.name || '');
      const locale = lang === preferred ? 1000 : lang.startsWith(preferred + '-') ? 850 : 0;
      const known = preferred === 'en-us' && /google us english|microsoft\s+(?:aria|guy)|alex|samantha/i.test(name) || preferred === 'en-gb' && /google uk english|microsoft sonia|daniel|serena/i.test(name) ? 20 : 0;
      return { voice, score: locale + 100 + known };
    }).sort((a, b) => b.score - a.score)[0]?.voice || null;
  }

  async function playDictionaryAudioFallback(word, language, token, button, resetButton) {
    if (token !== speechPlaybackToken) return false;
    speechFallbackController?.abort();
    const controller = new AbortController();
    speechFallbackController = controller;
    try {
      const endpoint = 'https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word);
      const response = await fetch(endpoint, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('Dictionary audio unavailable');
      const entries = await response.json();
      if (token !== speechPlaybackToken) return false;
      const clips = (Array.isArray(entries) ? entries : []).flatMap(entry => Array.isArray(entry.phonetics) ? entry.phonetics : [])
        .map(item => String(item.audio || '').trim())
        .filter(url => /^https:\/\//i.test(url) && /\.(?:mp3|ogg|wav)(?:\?|$)/i.test(url));
      const localePattern = language === 'en-GB' ? /(?:^|[-_/])(?:uk|gb)(?:[-_.?/]|$)/i : /(?:^|[-_/])us(?:[-_.?/]|$)/i;
      const audioUrl = clips.find(url => localePattern.test(new URL(url).pathname)) || clips[0];
      if (!audioUrl) throw new Error('No pronunciation audio for this word');

      const audio = new Audio(audioUrl);
      audio.preload = 'auto';
      audio.playsInline = true;
      audio.volume = 1;
      activeDictionaryAudio = audio;
      window.__activeAudio = audio;
      window.__activeUtterance = null;
      let finished = false;
      const finish = (failed = false) => {
        if (finished || token !== speechPlaybackToken) return;
        finished = true;
        clearTimeout(speechWatchdog);
        speechWatchdog = 0;
        if (activeDictionaryAudio === audio) activeDictionaryAudio = null;
        if (window.__activeAudio === audio) window.__activeAudio = null;
        if (failed) audio.pause();
        resetButton();
        if (failed) toast('Không tải được âm thanh phát âm. Hãy thử lại khi có kết nối mạng.');
      };
      audio.onplaying = () => {
        if (token !== speechPlaybackToken || !button) return;
        button.disabled = false;
        button.setAttribute('aria-label', 'Đang phát âm ' + word + ' · nhấn để dừng');
        button.textContent = '⏹';
      };
      audio.onended = () => finish(false);
      audio.onerror = () => finish(true);
      speechWatchdog = setTimeout(() => finish(true), 18000);
      await audio.play();
      return token === speechPlaybackToken;
    } catch (_) {
      if (token !== speechPlaybackToken || controller.signal.aborted) return false;
      return false;
    } finally {
      if (speechFallbackController === controller) speechFallbackController = null;
    }
  }

  window.speakVocabulary = async function (term, speed, button) {
    if (button && button.getAttribute('aria-pressed') === 'true') {
      stopVocabularySpeech();
      return;
    }
    stopVocabularySpeech();
    const token = ++speechPlaybackToken;
    const word = String(term || '').trim();
    if (!word) { toast('Không có từ để phát âm.'); return; }
    const language = state.settings && state.settings.accent === 'British' ? 'en-GB' : 'en-US';
    const requestedRate = Number(speed) || Number(state.settings && state.settings.speechRate) || 1;
    if (button) {
      button.dataset.speechWord = word;
      button.disabled = true;
      button.classList.add('is-playing');
      button.setAttribute('aria-pressed', 'true');
      button.setAttribute('aria-label', 'Đang chuẩn bị phát âm ' + word);
      button.textContent = '…';
    }
    let utterance = null;
    const resetButton = () => {
      if (token !== speechPlaybackToken) return;
      clearTimeout(speechWatchdog);
      speechWatchdog = 0;
      if (window.__activeUtterance === utterance) window.__activeUtterance = null;
      if (button) {
        button.disabled = false;
        button.classList.remove('is-playing');
        button.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-label', 'Nghe ' + word);
        button.textContent = '🔊';
      }
    };
    try {
      await window.ChillPronunciation?.releaseAudioResources?.();
      if (token !== speechPlaybackToken) return;
      const speechAvailable = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
      if (speechAvailable) {
        window.speechSynthesis.cancel();
        await new Promise(resolve => setTimeout(resolve, 60));
      }
      if (token !== speechPlaybackToken) return;
      const voices = speechAvailable ? await waitForSpeechVoices() : [];
      if (token !== speechPlaybackToken) return;
      const voice = rankSpeechVoice(voices, language);
      if (!voice) {
        const played = await playDictionaryAudioFallback(word, language, token, button, resetButton);
        if (!played && token === speechPlaybackToken) {
          resetButton();
          toast('Chưa có giọng đọc phù hợp và không tìm được âm thanh cho từ này.');
        }
        return;
      }
      utterance = new SpeechSynthesisUtterance(word);
      utterance.lang = language;
      utterance.voice = voice;
      utterance.volume = 1;
      utterance.pitch = 1.0;
      utterance.rate = requestedRate === 1 ? 0.95 : 0.72;
      window.__activeUtterance = utterance;
      utterance.onstart = () => {
        if (token !== speechPlaybackToken) return;
        if (button) {
          button.disabled = false;
          button.setAttribute('aria-label', 'Đang phát âm ' + word + ' · nhấn để dừng');
          button.textContent = '⏹';
        }
      };
      utterance.onend = resetButton;
      utterance.onerror = async event => {
        if (token !== speechPlaybackToken) return;
        if (event?.error === 'canceled' || event?.error === 'interrupted') { resetButton(); return; }
        const played = await playDictionaryAudioFallback(word, language, token, button, resetButton);
        if (!played && token === speechPlaybackToken) {
          resetButton();
          toast('Không phát được âm thanh từ thiết bị hoặc từ điển.');
        }
      };
      speechWatchdog = setTimeout(async () => {
        if (token !== speechPlaybackToken || window.speechSynthesis.speaking || window.speechSynthesis.pending) return;
        const played = await playDictionaryAudioFallback(word, language, token, button, resetButton);
        if (!played && token === speechPlaybackToken) {
          resetButton();
          toast('Trình duyệt chưa có giọng đọc khả dụng.');
        }
      }, 10000);
      window.speechSynthesis.speak(utterance);
    } catch (_) {
      resetButton();
      toast('Không thể phát âm trên thiết bị này.');
    }
  };

  const originalDrawFlash = original.drawFlash;
  window.drawFlash = function () {
    originalDrawFlash();
    document.querySelectorAll('.pron-inline-actions button[aria-label^="Nghe "]').forEach(button => {
      const word = button.getAttribute('aria-label').slice(5);
      button.classList.add('speech-button');
      button.dataset.speechWord = word;
      button.setAttribute('aria-pressed', 'false');
      button.onclick = event => {
        event.stopPropagation();
        speakVocabulary(word, undefined, button);
      };
    });
  };

  window.stepCard = function (direction) {
    stopVocabularySpeech();
    original.stepCard(direction);
  };

  window.launch = function (sid, mode) {
    const set = setObj(sid);
    if (!set || !Array.isArray(set.cards) || !set.cards.length) {
      toast('Study Set này chưa có Flashcard để học.');
      return;
    }
    stopVocabularySpeech();
    original.launch(sid, mode);
  };

  window.makeOptions = function (card) {
    const set = setObj(activeSet);
    const options = [];
    const add = value => {
      const text = String(value || '').trim();
      if (text && !options.some(existing => TERM_MATCHER.compare(existing, text) === 0)) options.push(text);
    };
    add(card.term);
    (set && set.cards || []).filter(item => item.id !== card.id).forEach(item => add(item.term));
    ['reliable', 'thoughtful', 'eventually', 'evidence', 'ordinary', 'accurate', 'curious', 'comfortable', 'discover', 'careful', 'patient', 'resourceful'].forEach(add);
    return options.slice(0, 4).sort(() => Math.random() - 0.5);
  };

  window.finishActivity = function (sid, correct, minutes, details) {
    const sessionDetails = Object.assign({}, details || {});
    if (!sessionDetails.type) {
      if (activeSet === REVIEW_SESSION_ID) sessionDetails.type = 'srs-review';
      else if (page === 'flashcards' && flashSession) {
        sessionDetails.type = 'flashcards';
        sessionDetails.total = flashSession.seen;
      } else if (page === 'test' && session) sessionDetails.type = 'quiz';
      else if (page === 'learn' && session) sessionDetails.type = 'practice';
      else if (page === 'match' && matchState) sessionDetails.type = 'match';
      else sessionDetails.type = 'study';
    }
    if (!sessionDetails.total) {
      if (session && Array.isArray(session.questions)) sessionDetails.total = session.questions.length;
      else if (activeSet === REVIEW_SESSION_ID) sessionDetails.total = reviewTotal;
      else if (page === 'match' && matchState) sessionDetails.total = matchState.cards.length;
    }
    if (!sessionDetails.answers && session && Array.isArray(session.answers)) {
      sessionDetails.answers = session.answers.map(answer => {
        const card = answer.card || answer.question && answer.question.card || {};
        return { cardId: card.id || answer.cardId || '', term: card.term || answer.term || '', correct: !!answer.correct };
      });
    }
    const date = today();
    const alreadyStudied = (state.activity || []).some(item => item.date === date);
    const before = calculateStudyStreak();
    state.activity = state.activity || [];
    state.activity.push(Object.assign({ sessionId: id(), date, sid, correct: Number(correct) || 0, minutes: Number(minutes) || 0 }, sessionDetails));
    const set = setObj(sid);
    if (set) set.lastStudied = date;
    save();
    const current = calculateStudyStreak();
    if (!alreadyStudied) {
      launchStreakConfetti();
      toast('Tuyệt vời! Bạn đã duy trì chuỗi ' + current.count + ' ngày học liên tiếp!');
      if (STREAK_MILESTONES.includes(current.count) && current.count > before.count) setTimeout(() => showStreakMilestone(current.count), 320);
    } else toast('Buổi học đã được ghi nhận, chuỗi hiện tại ' + current.count + ' ngày.');
  };

  window.streakLevelFor = function (days) {
    let level = 0;
    for (let index = 1; index < STREAK_TIERS.length; index++) if (days >= STREAK_TIERS[index].min) level = index;
    return level;
  };

  window.streakFlameMarkup = function (level, frozen) {
    const safeLevel = Math.max(0, Math.min(STREAK_TIERS.length - 1, Number(level) || 0));
    const html = original.streakFlameMarkup(safeLevel, frozen);
    const label = frozen ? 'Ngọn lửa đang đóng băng' : STREAK_TIERS[safeLevel].name;
    return html.replace(/aria-label="[^"]*"/, 'aria-label="' + esc(label) + '"');
  };

  window.calculateStudyStreak = function (now) {
    const result = original.calculateStudyStreak(now);
    result.level = window.streakLevelFor(result.count);
    return result;
  };

  function streakWeekMarkup(celebrating) {
    const streak = currentStreakStatus();
    const todayKey = streak.todayKey;
    const todayDate = localDateFromKey(todayKey);
    const monday = shiftLocalDate(todayKey, -((todayDate.getDay() + 6) % 7));
    const studied = new Set((state.activity || []).map(item => String(item.date || '').slice(0, 10)));
    const labels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    const keys = Array.from({ length: 7 }, (_, index) => shiftLocalDate(monday, index));
    const days = keys.map((key, index) => {
      const learned = studied.has(key);
      const frozen = !learned && key <= todayKey && streak.dayStates && streak.dayStates[key] === 'frozen';
      const isToday = key === todayKey;
      const classes = ['streak-week-day', learned ? 'is-learned' : '', frozen ? 'is-frozen' : '', isToday ? 'is-today' : '', celebrating && isToday ? 'is-igniting' : ''].filter(Boolean).join(' ');
      const mark = learned ? (celebrating && isToday ? '<i class="week-day-flame" aria-hidden="true">🔥</i>' : '<span aria-hidden="true">✓</span>') : frozen ? '<span aria-hidden="true">❄</span>' : isToday ? '<span class="week-day-dot" aria-hidden="true"></span>' : '';
      return '<div class="' + classes + '" aria-label="' + labels[index] + ', ' + key + (learned ? ', đã học' : frozen ? ', đóng băng' : isToday ? ', hôm nay' : ', chưa học') + '"><span class="week-day-mark">' + mark + '</span><span class="week-day-label">' + labels[index] + '</span></div>';
    }).join('');
    const links = keys.slice(0, -1).map((key, index) => studied.has(key) && studied.has(keys[index + 1]) ? '<i class="is-linked" style="--link-index:' + index + '"></i>' : '<i style="--link-index:' + index + '"></i>').join('');
    return '<div class="streak-week-strip" role="group" aria-label="Tiến độ học trong tuần"><div class="streak-week-links" aria-hidden="true">' + links + '</div>' + days + '</div>';
  }

  window.streakWidget = function () {
    const streak = calculateStudyStreak();
    const tier = STREAK_TIERS[streak.level];
    const next = STREAK_TIERS.find((item, index) => index > streak.level);
    let message = 'Học một buổi hôm nay để thắp lên ngọn lửa đầu tiên.';
    if (streak.status === 'frozen') message = 'Nghỉ một ngày cuối tuần không làm bạn mất streak. Học hôm nay để rã đông nhé.';
    else if (streak.status === 'learned') message = 'Bạn đã hoàn thành mục tiêu hôm nay. Hẹn gặp lại ngọn lửa ngày mai!';
    else if (streak.count) message = 'Học một buổi hôm nay để giữ nhịp và thắp lửa tiếp.';
    const progress = next ? 'Còn ' + Math.max(0, next.min - streak.count) + ' ngày để mở khóa ' + next.name + '.' : 'Bạn đã mở khóa cấp lửa cao nhất.';
    const badge = streak.level === 0 ? 'Chưa thắp lửa · 0 ngày' : 'Cấp ' + streak.level + ' · ' + tier.name;
    return '<section class="streak-card ' + (streak.status === 'frozen' ? 'is-frozen' : '') + '"><div class="streak-glow"></div><div class="streak-main"><button type="button" class="streak-flame-button" aria-label="Mở lịch học tập" onclick="openStreakCalendar()">' + streakFlameMarkup(streak.level, streak.status === 'frozen') + '</button><div class="streak-copy"><div class="streak-kicker">Chuỗi học tập</div><div class="streak-count">' + streak.count + '<span>ngày</span></div><p class="streak-message">' + message + '</p><div class="streak-next">' + progress + '</div></div></div><div class="streak-side"><span class="streak-level-badge">' + esc(badge) + '</span><button type="button" class="streak-calendar-button" onclick="openStreakCalendar()">Lịch học</button></div></section>';
  };

  window.showStreakMilestone = function (days) {
    const level = window.streakLevelFor(days);
    const tier = STREAK_TIERS[level];
    const oldLevel = Math.max(0, level - 1);
    document.getElementById('modalroot').innerHTML = '<div class="overlay streak-overlay milestone-overlay" onclick="if(event.target===this)closeModal()"><div class="modal milestone-modal" role="dialog" aria-modal="true" aria-labelledby="streakMilestoneTitle"><button type="button" class="close milestone-close" aria-label="Đóng" onclick="closeModal()">×</button><p class="milestone-label">Bạn vừa đạt ' + days + ' ngày học liên tiếp</p><div class="flame-evolution"><div class="evolution-old">' + streakFlameMarkup(oldLevel) + '</div><span class="evolution-arrow">→</span><div class="evolution-new">' + streakFlameMarkup(level) + '</div></div><h2 id="streakMilestoneTitle">Ngọn lửa thăng cấp!</h2><h3>' + esc(tier.title) + '</h3><p>Bạn đã học ' + days + ' ngày. Sự bền bỉ của bạn vừa mở khóa một ngọn lửa mới.</p><button type="button" class="btn milestone-continue" onclick="closeModal()">Tiếp tục hành trình</button></div></div>';
    launchStreakConfetti();
  };

  window.finishMatch = function (won) {
    const match = matchState;
    if (!match || match.over) return;
    match.over = true;
    match.won = !!won;
    match.finalSeconds = Math.min(Number(match.timeLimit) || Infinity, Math.max(0, Math.ceil((Date.now() - match.start) / 1000)));
    if (matchTimer) clearInterval(matchTimer);
    if (matchFeedbackTimer) clearTimeout(matchFeedbackTimer);
    matchTimer = null;
    matchFeedbackTimer = null;
    state.matchRecords = state.matchRecords || [];
    state.matchRecords.push({ sessionId: id(), sid: activeSet, seconds: match.finalSeconds, date: today(), won: match.won, errors: Number(match.errors) || 0, matched: (match.matched || []).length, total: match.cards.length });
    save();
    if (match.won) finishActivity(activeSet, match.cards.length, Math.max(1, Math.ceil(match.finalSeconds / 60)), { type: 'match', total: match.cards.length, errors: Number(match.errors) || 0 });
    drawMatch();
  };

  window.nav = function (destination) {
    if (destination === 'view') destination = 'library';
    stopVocabularySpeech();
    if (destination !== 'match' && matchState) matchState = null;
    original.nav(destination);
  };

  window.syncRouteFromHash = function () {
    let route = location.hash.replace(/^#/, '');
    if (route === 'view') {
      window.nav('library');
      return;
    }
    if (route !== 'match' && matchState) matchState = null;
    if (page !== route) stopVocabularySpeech();
    original.syncRouteFromHash();
  };
  window.removeEventListener('hashchange', original.syncRouteFromHash);
  window.addEventListener('hashchange', window.syncRouteFromHash);

  window.settingsPage = (function (previousSettingsPage) {
    return function () {
      let html = previousSettingsPage();
      const options = SPEECH_RATES.map(rate => '<option value="' + rate + '" ' + (Number(state.settings.speechRate || 1) === rate ? 'selected' : '') + '>' + (rate === 1 ? '1× · bình thường' : String(rate).replace('.', ',') + '×') + '</option>').join('');
      html = html.replace(/(<div class="formgroup"><label>Phát âm mặc định<\/label><select id="accent" class="field">[\s\S]*?<\/select><\/div>)/, '$1<div class="formgroup"><label for="speechRate">Tốc độ đọc mẫu</label><select id="speechRate" class="field">' + options + '</select></div>');
      html = html.replace('Xóa toàn bộ dữ liệu</button>', 'Xóa dữ liệu trên thiết bị</button>');
      html = html.replace('<button type="button" class="btn small" style="background:var(--color-danger);margin-top:12px" onclick="clearData()">Xóa dữ liệu trên thiết bị</button>', '<p class="footnote">Xóa dữ liệu cục bộ; dữ liệu đã đồng bộ trên tài khoản vẫn được giữ.</p><button type="button" class="btn small" style="background:var(--color-danger);margin-top:12px" onclick="clearData()">Xóa dữ liệu trên thiết bị</button>');
      const passwordPanel = '<div class="panel settings-password-panel"><h2>Đổi mật khẩu</h2>' + (syncUser ? '<p class="footnote">Đặt mật khẩu mới cho tài khoản đang đăng nhập.</p><form class="settings-password-form" onsubmit="event.preventDefault();changePasswordFromSettings()"><div class="formgroup"><label for="settingsCurrentPassword">Mật khẩu hiện tại</label><input class="field" id="settingsCurrentPassword" type="password" autocomplete="current-password" placeholder="Nhập mật khẩu hiện tại" required oninput="validateSettingsPassword()"></div><div class="formgroup"><label for="settingsNewPassword">Mật khẩu mới</label><input class="field" id="settingsNewPassword" type="password" minlength="8" autocomplete="new-password" placeholder="Ít nhất 8 ký tự" required oninput="validateSettingsPassword()"></div><div class="formgroup"><label for="settingsConfirmPassword">Nhập lại mật khẩu mới</label><input class="field" id="settingsConfirmPassword" type="password" minlength="8" autocomplete="new-password" placeholder="Nhập lại mật khẩu mới" required oninput="validateSettingsPassword()"></div><p class="footnote" id="settingsPasswordStatus" role="status" aria-live="polite">Mật khẩu cần có ít nhất 8 ký tự.</p><button type="submit" class="btn small" id="settingsPasswordSubmit" disabled>Cập nhật mật khẩu</button></form>' : '<p class="footnote">Đăng nhập tài khoản để đổi mật khẩu.</p><button type="button" class="btn secondary small" onclick="openAuthModal(\'signin\')">Đăng nhập</button>') + '</div>';
      html = html.replace('<div class="panel"><h2>Chấm phát âm</h2>', passwordPanel + '<div class="panel"><h2>Chấm phát âm</h2>');
      return html;
    };
  })(original.settingsPage);

  window.saveSettings = function () {
    const field = document.getElementById('speechRate');
    const rate = Number(field && field.value);
    state.settings.speechRate = SPEECH_RATES.includes(rate) ? rate : 1;
    original.saveSettings();
  };

  const previousUpdateAuthPasswordHint = window.updateAuthPasswordHint;
  window.updateAuthPasswordHint = function () {
    const input = document.getElementById('authPassword');
    if (!input) return typeof previousUpdateAuthPasswordHint === 'function' ? previousUpdateAuthPasswordHint() : undefined;
    const mode = authMode;
    const confirm = document.getElementById('authPasswordConfirm');
    const confirmField = document.getElementById('authConfirmField');
    const needsPassword = mode !== 'reset';
    const needsConfirmation = mode === 'signup' || mode === 'update';
    const needsMinimumLength = mode === 'signup' || mode === 'update';
    const validLength = input.value.length >= 8;
    const matches = !!confirm && confirm.value === input.value;
    input.required = needsPassword;
    if (confirm) confirm.required = needsConfirmation;
    if (confirmField) confirmField.hidden = !needsConfirmation;
    const hint = document.getElementById('authPasswordHint');
    if (hint) {
      hint.classList.toggle('is-valid', validLength && needsConfirmation);
      hint.textContent = needsConfirmation ? (validLength ? '✓ Mật khẩu đã đủ độ dài.' : 'Ít nhất 8 ký tự để bảo vệ tài khoản.') : 'Mật khẩu tài khoản của bạn.';
    }
    const confirmHint = document.getElementById('authPasswordConfirmHint');
    if (confirmHint) {
      confirmHint.classList.toggle('is-valid', matches && needsConfirmation);
      confirmHint.classList.toggle('is-error', !!confirm?.value && !matches);
      confirmHint.textContent = !confirm?.value ? 'Nhập lại mật khẩu để xác nhận.' : matches ? '✓ Mật khẩu trùng khớp.' : 'Mật khẩu nhập lại chưa khớp.';
    }
    if (confirm) confirm.setAttribute('aria-invalid', String(needsConfirmation && !!confirm.value && !matches));
    const submit = document.getElementById('authSubmit');
    if (submit) submit.disabled = authBusy || needsMinimumLength && (!validLength || needsConfirmation && !matches);
  };

  function authSubmitLabel(mode) {
    return mode === 'signup' ? 'Tạo tài khoản mới' : mode === 'reset' ? 'Gửi liên kết khôi phục' : mode === 'update' ? 'Cập nhật mật khẩu' : 'Đăng nhập';
  }

  function syncAuthDialogMode(mode) {
    authMode = mode;
    const reset = mode === 'reset';
    const update = mode === 'update';
    const email = document.getElementById('authEmail');
    const emailField = email?.closest('.auth-field');
    const password = document.getElementById('authPassword');
    const passwordField = password?.closest('.auth-field');
    const confirm = document.getElementById('authPasswordConfirm');
    const confirmLabel = confirm?.closest('.auth-field')?.querySelector('label');
    const tabs = document.getElementById('authTabs');
    const title = document.getElementById('authFormTitle');
    const intro = document.getElementById('authFormIntro');
    const submitText = document.getElementById('authSubmitText');
    const forgot = document.getElementById('authForgotPassword');
    const back = document.getElementById('authBackToSignin');
    if (tabs) tabs.hidden = reset || update;
    if (emailField) emailField.hidden = update;
    if (email) email.required = !update;
    if (passwordField) passwordField.hidden = reset;
    if (password) {
      password.required = !reset;
      password.autocomplete = mode === 'signin' ? 'current-password' : 'new-password';
      const label = passwordField?.querySelector('label');
      if (label) label.textContent = update ? 'Mật khẩu mới' : 'Mật khẩu';
    }
    if (confirmLabel) confirmLabel.textContent = update ? 'Nhập lại mật khẩu mới' : 'Nhập lại mật khẩu';
    if (confirm) confirm.placeholder = update ? 'Nhập lại mật khẩu mới' : 'Nhập lại mật khẩu';
    if (forgot) {
      forgot.hidden = mode !== 'signin';
      forgot.disabled = authBusy;
    }
    if (back) {
      back.hidden = !reset && !update;
      back.disabled = authBusy;
    }
    if (title) title.textContent = reset ? 'Đặt lại mật khẩu' : update ? 'Tạo mật khẩu mới' : mode === 'signup' ? 'Tạo tài khoản miễn phí' : 'Chào mừng bạn quay lại';
    if (intro) intro.textContent = reset ? 'Nhập email đăng ký. Chúng tôi sẽ gửi liên kết an toàn để đặt lại mật khẩu.' : update ? 'Nhập mật khẩu mới cho tài khoản của bạn.' : mode === 'signup' ? 'Bắt đầu lưu tiến độ và chuỗi học của bạn trên đám mây.' : 'Đăng nhập để tiếp tục học từ thiết bị nào cũng được.';
    if (submitText) submitText.textContent = authSubmitLabel(mode);
    window.updateAuthPasswordHint();
  }

  const previousOpenAuthModal = window.openAuthModal;
  if (typeof previousOpenAuthModal === 'function') {
    window.openAuthModal = function (...args) {
      const result = previousOpenAuthModal.apply(this, args);
      const form = document.getElementById('authForm');
      if (form && !document.getElementById('authForgotPassword')) {
        const actions = document.createElement('div');
        actions.className = 'auth-extra-actions';
        actions.innerHTML = '<button type="button" class="auth-link-button" id="authForgotPassword" onclick="beginPasswordReset()">Quên mật khẩu?</button><button type="button" class="auth-link-button" id="authBackToSignin" onclick="returnToAuthSignin()" hidden>← Quay lại đăng nhập</button>';
        form.querySelector('#authSubmit')?.before(actions);
      }
      syncAuthDialogMode(authMode);
      return result;
    };
  }

  const previousSwitchAuthTab = window.switchAuthTab;
  if (typeof previousSwitchAuthTab === 'function') {
    window.switchAuthTab = function (...args) {
      const result = previousSwitchAuthTab.apply(this, args);
      syncAuthDialogMode(authMode);
      return result;
    };
  }

  const previousSetAuthBusy = window.setAuthBusy;
  if (typeof previousSetAuthBusy === 'function') {
    window.setAuthBusy = function (...args) {
      const result = previousSetAuthBusy.apply(this, args);
      const submitText = document.getElementById('authSubmitText');
      if (submitText && !authBusy) submitText.textContent = authSubmitLabel(authMode);
      document.querySelectorAll('.auth-extra-actions button').forEach(button => { button.disabled = authBusy; });
      return result;
    };
  }

  window.beginPasswordReset = function () {
    if (authBusy) return;
    const password = document.getElementById('authPassword');
    const confirm = document.getElementById('authPasswordConfirm');
    if (password) password.value = '';
    if (confirm) confirm.value = '';
    authNotice('');
    syncAuthDialogMode('reset');
    document.getElementById('authEmail')?.focus();
  };

  window.returnToAuthSignin = function () {
    if (authBusy) return;
    if (authMode === 'signup' || authMode === 'signin') window.switchAuthTab('signin');
    else {
      const password = document.getElementById('authPassword');
      const confirm = document.getElementById('authPasswordConfirm');
      if (password) password.value = '';
      if (confirm) confirm.value = '';
      authNotice('');
      syncAuthDialogMode('signin');
    }
  };

  window.sendPasswordReset = async function () {
    const email = document.getElementById('authEmail')?.value.trim();
    if (!email) {
      authNotice('Nhập email tài khoản trước nhé.', 'error');
      document.getElementById('authEmail')?.focus();
      return;
    }
    try {
      const client = syncFormConfig();
      setAuthBusy(true, 'Đang gửi email…');
      authNotice('Đang gửi liên kết khôi phục mật khẩu…', 'loading');
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/' });
      if (error) throw error;
      authNotice('Nếu email này thuộc tài khoản, liên kết đặt lại mật khẩu đã được gửi. Hãy kiểm tra hộp thư và thư rác.', 'success');
    } catch (error) {
      authNotice(error?.message || 'Chưa gửi được email. Vui lòng thử lại.', 'error');
    } finally {
      setAuthBusy(false);
    }
  };

  window.openPasswordRecoveryModal = function () {
    window.openAuthModal('signin');
    syncAuthDialogMode('update');
    authNotice('Liên kết đã được xác nhận. Hãy đặt mật khẩu mới cho tài khoản.', 'success');
    requestAnimationFrame(() => document.getElementById('authPassword')?.focus());
  };

  window.updatePasswordFromRecovery = async function () {
    const password = document.getElementById('authPassword')?.value || '';
    const confirm = document.getElementById('authPasswordConfirm')?.value || '';
    if (password.length < 8) return authNotice('Mật khẩu mới cần có ít nhất 8 ký tự.', 'error');
    if (password !== confirm) return authNotice('Mật khẩu nhập lại chưa khớp.', 'error');
    let changed = false;
    try {
      const client = syncFormConfig();
      setAuthBusy(true, 'Đang cập nhật mật khẩu…');
      authNotice('Đang cập nhật mật khẩu an toàn…', 'loading');
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
      document.getElementById('authPassword').value = '';
      document.getElementById('authPasswordConfirm').value = '';
      authNotice('Mật khẩu đã được cập nhật. Bạn có thể tiếp tục học.', 'success');
      toast('Đã đổi mật khẩu thành công.');
      changed = true;
    } catch (error) {
      authNotice(error?.message || 'Chưa cập nhật được mật khẩu. Hãy mở lại liên kết khôi phục rồi thử lại.', 'error');
    } finally {
      setAuthBusy(false);
      if (changed) setTimeout(() => closeModal(), 900);
    }
  };

  window.submitAuthSync = function () {
    if (authMode === 'signup') return signUpSync();
    if (authMode === 'reset') return sendPasswordReset();
    if (authMode === 'update') return updatePasswordFromRecovery();
    return signInSync();
  };

  const recoveryAuthClients = new WeakSet();
  function attachPasswordRecoveryListener(client) {
    if (!client?.auth?.onAuthStateChange || recoveryAuthClients.has(client)) return;
    client.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') setTimeout(() => window.openPasswordRecoveryModal(), 0);
    });
    recoveryAuthClients.add(client);
  }
  const previousInitSyncClient = window.initSyncClient;
  if (typeof previousInitSyncClient === 'function') {
    window.initSyncClient = function (...args) {
      const client = previousInitSyncClient.apply(this, args);
      attachPasswordRecoveryListener(client);
      return client;
    };
  }
  if (typeof syncClient !== 'undefined' && syncClient) attachPasswordRecoveryListener(syncClient);

  window.validateSettingsPassword = function () {
    const current = document.getElementById('settingsCurrentPassword')?.value || '';
    const password = document.getElementById('settingsNewPassword')?.value || '';
    const confirm = document.getElementById('settingsConfirmPassword')?.value || '';
    const submit = document.getElementById('settingsPasswordSubmit');
    const status = document.getElementById('settingsPasswordStatus');
    const valid = !!current && password.length >= 8 && password === confirm;
    if (submit) submit.disabled = !valid;
    if (status) {
      status.classList.toggle('is-error', !!confirm && password !== confirm);
      status.classList.toggle('is-success', valid);
      status.textContent = !current ? 'Nhập mật khẩu hiện tại để xác nhận tài khoản.' : !password ? 'Mật khẩu mới cần có ít nhất 8 ký tự.' : password.length < 8 ? 'Mật khẩu mới cần có ít nhất 8 ký tự.' : !confirm ? 'Nhập lại mật khẩu mới để xác nhận.' : valid ? '✓ Hai mật khẩu khớp nhau.' : 'Mật khẩu nhập lại chưa khớp.';
    }
  };

  window.changePasswordFromSettings = async function () {
    const current = document.getElementById('settingsCurrentPassword')?.value || '';
    const password = document.getElementById('settingsNewPassword')?.value || '';
    const confirm = document.getElementById('settingsConfirmPassword')?.value || '';
    const status = document.getElementById('settingsPasswordStatus');
    const submit = document.getElementById('settingsPasswordSubmit');
    if (!syncUser) {
      openAuthModal('signin');
      return;
    }
    if (!current || password.length < 8 || password !== confirm) {
      validateSettingsPassword();
      return;
    }
    let changed = false;
    try {
      if (submit) { submit.disabled = true; submit.textContent = 'Đang cập nhật…'; }
      if (status) { status.classList.remove('is-error', 'is-success'); status.textContent = 'Đang cập nhật mật khẩu…'; }
      const client = syncFormConfig();
      const { error: verifyError } = await client.auth.signInWithPassword({ email: syncUser.email, password: current });
      if (verifyError) throw new Error('Mật khẩu hiện tại không chính xác.');
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
      document.getElementById('settingsCurrentPassword').value = '';
      document.getElementById('settingsNewPassword').value = '';
      document.getElementById('settingsConfirmPassword').value = '';
      if (status) { status.classList.remove('is-error'); status.classList.add('is-success'); status.textContent = 'Đã đổi mật khẩu thành công.'; }
      toast('Đã đổi mật khẩu thành công.');
      changed = true;
    } catch (error) {
      if (status) { status.classList.remove('is-success'); status.classList.add('is-error'); status.textContent = error?.message || 'Chưa cập nhật được mật khẩu. Vui lòng thử lại.'; }
    } finally {
      if (submit) { submit.textContent = 'Cập nhật mật khẩu'; submit.disabled = changed || !current || password.length < 8 || password !== confirm; }
    }
  };

  function localDayGap(from, to) {
    const a = from.split('-').map(Number);
    const b = to.split('-').map(Number);
    return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
  }

  function currentStreakStatus(now) {
    const todayKey = localDateKey(now || new Date());
    const activityDates = (state.activity || []).map(item => String(item && item.date || '').slice(0, 10))
      .filter(date => validDateKey(date) && date <= todayKey).sort();
    const latestActivity = activityDates[activityDates.length - 1] || null;
    if (latestActivity && (!validDateKey(state.lastStudyDate) || latestActivity > state.lastStudyDate)) {
      const inferred = deriveStreakFields(state.activity, now || new Date());
      state.lastStudyDate = inferred.lastStudyDate;
      state.streakCount = inferred.streakCount;
      state.weekendFreezeUsed = inferred.weekendFreezeUsed;
    }

    let lastStudyDate = validDateKey(state.lastStudyDate) ? state.lastStudyDate : null;
    let streakCount = Number.isSafeInteger(Number(state.streakCount)) ? Math.max(0, Number(state.streakCount)) : 0;
    let status = 'new';
    if (lastStudyDate && lastStudyDate > todayKey) {
      lastStudyDate = null;
      streakCount = 0;
      state.lastStudyDate = null;
      state.streakCount = 0;
      state.weekendFreezeUsed = false;
    } else if (lastStudyDate === todayKey) {
      streakCount = Math.max(1, streakCount);
      state.streakCount = streakCount;
      state.weekendFreezeUsed = false;
      status = 'learned';
    } else if (!lastStudyDate || streakCount === 0) {
      status = lastStudyDate ? 'broken' : 'new';
      state.lastStudyDate = lastStudyDate;
      state.streakCount = 0;
      state.weekendFreezeUsed = false;
    } else {
      const gap = localDayGap(lastStudyDate, todayKey);
      const missedWeekends = new Set();
      let broken = gap > 2;
      for (let offset = 1; !broken && offset < gap; offset++) {
        const missedDate = shiftLocalDate(lastStudyDate, offset);
        const weekday = localDateFromKey(missedDate).getDay();
        if (weekday !== 0 && weekday !== 6) {
          broken = true;
          break;
        }
        const saturday = weekday === 6 ? missedDate : shiftLocalDate(missedDate, -1);
        if (missedWeekends.has(saturday)) broken = true;
        else missedWeekends.add(saturday);
      }
      if (broken) {
        streakCount = 0;
        state.streakCount = 0;
        state.weekendFreezeUsed = false;
        status = 'broken';
      } else {
        const todayWeekday = localDateFromKey(todayKey).getDay();
        const todayIsWeekend = todayWeekday === 0 || todayWeekday === 6;
        state.weekendFreezeUsed = todayIsWeekend || missedWeekends.size > 0;
        status = state.weekendFreezeUsed ? 'frozen' : 'ash';
      }
    }
    const calendar = original.calculateStudyStreak(now);
    return Object.assign({}, calendar, {
      count: streakCount,
      status,
      todayKey,
      level: window.streakLevelFor(streakCount),
      lastStudy: lastStudyDate,
      lastStudyDate,
      weekendFreezeUsed: !!state.weekendFreezeUsed
    });
  }

  function syncStreakMetadata(now, persist) {
    const before = JSON.stringify([
      Object.prototype.hasOwnProperty.call(state, 'streakCount') ? state.streakCount : '__missing__',
      Object.prototype.hasOwnProperty.call(state, 'lastStudyDate') ? state.lastStudyDate : '__missing__',
      Object.prototype.hasOwnProperty.call(state, 'weekendFreezeUsed') ? state.weekendFreezeUsed : '__missing__'
    ]);
    const result = currentStreakStatus(now);
    const after = JSON.stringify([state.streakCount, state.lastStudyDate, state.weekendFreezeUsed]);
    if (persist && before !== after) {
      try { save(); } catch (_) {}
    }
    return result;
  }

  function migrateStreakMetadata() {
    const before = JSON.stringify([
      Object.prototype.hasOwnProperty.call(state, 'streakCount') ? state.streakCount : '__missing__',
      Object.prototype.hasOwnProperty.call(state, 'lastStudyDate') ? state.lastStudyDate : '__missing__',
      Object.prototype.hasOwnProperty.call(state, 'weekendFreezeUsed') ? state.weekendFreezeUsed : '__missing__'
    ]);
    const inferred = deriveStreakFields(state.activity || []);
    if (!Number.isSafeInteger(state.streakCount) || state.streakCount < 0) state.streakCount = inferred.streakCount;
    if (state.lastStudyDate === undefined || state.lastStudyDate !== null && !validDateKey(state.lastStudyDate)) state.lastStudyDate = inferred.lastStudyDate;
    if (typeof state.weekendFreezeUsed !== 'boolean') state.weekendFreezeUsed = inferred.weekendFreezeUsed;
    if (inferred.lastStudyDate && (!validDateKey(state.lastStudyDate) || inferred.lastStudyDate > state.lastStudyDate)) {
      state.lastStudyDate = inferred.lastStudyDate;
      state.streakCount = inferred.streakCount;
      state.weekendFreezeUsed = inferred.weekendFreezeUsed;
    }
    syncStreakMetadata();
    const after = JSON.stringify([state.streakCount, state.lastStudyDate, state.weekendFreezeUsed]);
    if (before !== after) {
      try { save(); } catch (_) {}
    }
  }

  const existingAccountPayload = window.accountPayload;
  if (typeof existingAccountPayload === 'function') {
    window.accountPayload = function () {
      syncStreakMetadata();
      return existingAccountPayload();
    };
  }

  const existingRender = window.render;
  if (typeof existingRender === 'function') {
    window.render = function (...args) {
      if (!Number.isSafeInteger(state.streakCount) || state.lastStudyDate === undefined || state.lastStudyDate !== null && !validDateKey(state.lastStudyDate) || typeof state.weekendFreezeUsed !== 'boolean') {
        syncStreakMetadata(undefined, true);
      }
      return existingRender.apply(this, args);
    };
  }

  const previousLoadCloudForUser = window.loadCloudForUser;
  if (typeof previousLoadCloudForUser === 'function') {
    window.loadCloudForUser = async function (...args) {
      const loaded = await previousLoadCloudForUser(...args);
      if (loaded) syncStreakMetadata(undefined, true);
      return loaded;
    };
  }

  window.calculateStudyStreak = currentStreakStatus;

  const previousFlameMarkup = window.streakFlameMarkup;
  window.streakFlameMarkup = function (level, status) {
    const stateName = status === true ? 'frozen' : typeof status === 'string' ? status : status === false ? currentStreakStatus().status : 'learned';
    let html = previousFlameMarkup(level, stateName === 'frozen');
    if (stateName === 'learned') {
      html = html.replace('class="flame-emblem ', 'class="flame-emblem is-lit ');
      html = html.replace('</svg>', '</svg><i class="flame-ember ember-a"></i><i class="flame-ember ember-b"></i><i class="flame-ember ember-c"></i>');
    } else if (stateName === 'ash' || stateName === 'new' || stateName === 'broken') {
      const className = stateName === 'ash' ? 'is-ash' : 'is-new';
      html = html.replace('class="flame-emblem ', 'class="flame-emblem ' + className + ' ');
      const label = stateName === 'ash' ? 'Ngọn lửa đang chờ thắp sáng' : 'Ngọn lửa đã tắt';
      html = html.replace(/aria-label="[^"]*"/, 'aria-label="' + esc(label) + '"');
    }
    return html;
  };

  window.streakWidget = function () {
    const streak = syncStreakMetadata(undefined, true);
    const tier = STREAK_TIERS[streak.level];
    const next = STREAK_TIERS.find((item, index) => index > streak.level);
    let message = 'Học một buổi hôm nay để thắp lên ngọn lửa đầu tiên.';
    if (streak.status === 'frozen') message = 'Một ngày nghỉ cuối tuần được bảo vệ. Học tiếp để rã đông ngọn lửa nhé.';
    else if (streak.status === 'learned') message = 'Bạn đã hoàn thành mục tiêu hôm nay. Hẹn gặp lại ngọn lửa ngày mai!';
    else if (streak.status === 'ash') message = streak.weekendFreezeUsed ? 'Chuỗi đang được giữ qua cuối tuần. Học hôm nay để thắp lửa trở lại.' : 'Ngọn lửa đang nghỉ. Học hôm nay để giữ chuỗi ' + streak.count + ' ngày.';
    else if (streak.status === 'broken') message = 'Chuỗi cũ đã khép lại. Một buổi học hôm nay sẽ mở đầu chuỗi mới.';
    const progress = next ? 'Còn ' + Math.max(0, next.min - streak.count) + ' ngày để mở khóa ' + next.name + '.' : 'Bạn đã mở khóa cấp lửa cao nhất.';
    const badge = streak.status === 'frozen' ? 'Đóng băng · ' + streak.count + ' ngày' : streak.level === 0 ? 'Chưa thắp lửa · 0 ngày' : 'Cấp ' + streak.level + ' · ' + tier.name;
    const cardClass = streak.status === 'learned' ? 'is-lit' : 'is-' + streak.status;
    return '<section class="streak-card ' + cardClass + '"><div class="streak-glow"></div><div class="streak-main"><button type="button" class="streak-flame-button" aria-label="Mở lịch học tập" onclick="openStreakCalendar()">' + streakFlameMarkup(streak.level, streak.status) + '</button><div class="streak-copy"><div class="streak-kicker">Chuỗi học tập</div><div class="streak-count">' + streak.count + '<span>ngày</span></div><p class="streak-message">' + esc(message) + '</p><div class="streak-next">' + esc(progress) + '</div></div></div><div class="streak-side"><span class="streak-level-badge">' + esc(badge) + '</span><button type="button" class="streak-calendar-button" onclick="openStreakCalendar()">Lịch học</button></div><div class="streak-week"><div class="streak-week-heading">Tuần này</div>' + streakWeekMarkup(false) + '</div></section>';
  };

  let ignitionToastTimer = 0;
  window.dismissStreakCelebration = function () {
    const overlay = document.getElementById('streakCelebrationOverlay');
    if (!overlay) return;
    clearTimeout(ignitionToastTimer);
    overlay.classList.add('is-closing');
    setTimeout(() => overlay.remove(), 260);
  };
  window.launchStreakIgnition = function (days, previousDays) {
    document.getElementById('streakCelebrationOverlay')?.remove();
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const particles = reduceMotion ? '' : '<i class="celebration-particle particle-a"></i><i class="celebration-particle particle-b"></i><i class="celebration-particle particle-c"></i><i class="celebration-particle particle-d"></i>';
    const overlay = document.createElement('div');
    overlay.id = 'streakCelebrationOverlay';
    overlay.className = 'streak-celebration-overlay' + (reduceMotion ? ' motion-reduced' : '');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'streakCelebrationTitle');
    overlay.addEventListener('click', event => { if (event.target === overlay) dismissStreakCelebration(); });
    overlay.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); dismissStreakCelebration(); } });
    overlay.innerHTML = '<div class="streak-celebration-backdrop"></div><section class="streak-celebration-card"><button type="button" class="streak-celebration-close" aria-label="Đóng chúc mừng" onclick="dismissStreakCelebration()">×</button><div class="streak-celebration-mascot"><img src="./icon-192.png" alt="Capybara chúc mừng bạn"></div><div class="streak-celebration-flame" aria-hidden="true"><span class="celebration-unlit">' + streakFlameMarkup(window.streakLevelFor(days), 'ash') + '</span><span class="celebration-lit">' + streakFlameMarkup(window.streakLevelFor(days), 'learned') + '</span><i class="flame-shockwave"></i>' + particles + '</div><div class="streak-celebration-count" aria-label="Chuỗi học tăng từ ' + esc(previousDays || 0) + ' lên ' + esc(days) + ' ngày"><span class="count-previous">' + esc(previousDays || 0) + '</span><span class="count-arrow" aria-hidden="true">→</span><strong class="count-current">' + esc(days) + '</strong><span class="count-unit">ngày</span></div><div class="streak-celebration-copy"><span class="streak-celebration-eyebrow">Chuỗi học hôm nay</span><h2 id="streakCelebrationTitle">Ngọn lửa đã bùng lên!</h2><p>Capybara chúc mừng bạn. Học thêm một chút mỗi ngày nhé!</p></div><div class="streak-celebration-week"><span class="streak-celebration-week-title">Hành trình tuần này</span>' + streakWeekMarkup(true) + '</div><button type="button" class="btn streak-celebration-continue" onclick="dismissStreakCelebration()">Tiếp tục học</button></section></div>';
    document.body.appendChild(overlay);
    if (ignitionToastTimer) clearTimeout(ignitionToastTimer);
    ignitionToastTimer = setTimeout(() => dismissStreakCelebration(), 6800);
    requestAnimationFrame(() => overlay.querySelector('.streak-celebration-close')?.focus({ preventScroll: true }));
  };

  window.finishActivity = function (sid, correct, minutes, details) {
    const sessionDetails = Object.assign({}, details || {});
    if (!sessionDetails.type) {
      if (activeSet === REVIEW_SESSION_ID) sessionDetails.type = 'srs-active-recall';
      else if (page === 'flashcards' && flashSession) {
        sessionDetails.type = 'flashcards';
        sessionDetails.total = flashSession.seen;
      } else if (page === 'test' && session) sessionDetails.type = 'quiz';
      else if (page === 'learn' && session) sessionDetails.type = 'practice';
      else if (page === 'match' && matchState) sessionDetails.type = 'match';
      else sessionDetails.type = 'study';
    }
    if (!sessionDetails.total) {
      if (session && Array.isArray(session.questions)) sessionDetails.total = session.questions.length;
      else if (activeSet === REVIEW_SESSION_ID) sessionDetails.total = reviewTotal;
      else if (page === 'match' && matchState) sessionDetails.total = matchState.cards.length;
    }
    if (!sessionDetails.answers && session && Array.isArray(session.answers)) {
      sessionDetails.answers = session.answers.map(answer => {
        const card = answer.card || answer.question && answer.question.card || {};
        return { cardId: card.id || answer.cardId || '', term: card.term || answer.term || '', correct: !!answer.correct };
      });
    }
    const date = today();
    const before = window.calculateStudyStreak();
    const alreadyStudied = state.lastStudyDate === date || (state.activity || []).some(item => item.date === date);
    state.activity = state.activity || [];
    if (!alreadyStudied) {
      const canCarry = before.count > 0 && (before.status === 'ash' || before.status === 'frozen');
      state.streakCount = canCarry ? before.count + 1 : 1;
      state.lastStudyDate = date;
      state.weekendFreezeUsed = false;
    } else if (state.lastStudyDate !== date) {
      state.lastStudyDate = date;
    }
    state.activity.push(Object.assign({ sessionId: id(), date, sid, correct: Number(correct) || 0, minutes: Number(minutes) || 0 }, sessionDetails));
    const set = setObj(sid);
    if (set) set.lastStudied = date;
    save();
    const current = window.calculateStudyStreak();
    if (!alreadyStudied) {
      window.launchStreakIgnition(current.count, before.count);
      if (STREAK_MILESTONES.includes(current.count) && current.count > before.count) setTimeout(() => showStreakMilestone(current.count), 7000);
    } else toast('Buổi học đã được ghi nhận. Chuỗi hiện tại: ' + current.count + ' ngày.');
  };

  window.drawSpacedTestBriefing = function () {
    const root = document.getElementById('studyArea');
    if (!root) return;
    window.reviewRecallPoints = Object.create(null);
    root.innerHTML = '<div class="studywrap"><div class="studybar"><button type="button" class="btn ghost" onclick="stopSpacedReview()">← Dừng ôn</button><span class="muted">Ôn tập chủ động</span><span>' + reviewTotal + ' từ</span></div><section class="quizbox review-test-briefing active-recall-briefing"><div class="smalltext">Active Recall · ôn theo lịch sử học</div><h2>Tự nhớ lại, rồi mới xem đáp án</h2><p class="muted">Mỗi từ sẽ được hỏi theo mức độ bạn đã quen. Nếu kẹt, bạn có thể xin gợi ý hoặc xem đáp án; từ chỉ được tính là nhớ khi bạn tự gõ đúng.</p><ul class="review-test-facts"><li><b>Mới hoặc hay quên:</b> nghĩa, câu ví dụ khuyết từ và chữ cái đầu.</li><li><b>Đã quen:</b> nghĩa và từ loại; có thể xin gợi ý một chữ cái.</li><li><b>Sắp thành thạo:</b> nghe phát âm rồi tự viết chính tả.</li><li>Enter dùng để kiểm tra câu trả lời hoặc chuyển sang từ tiếp theo.</li></ul><div class="setactions"><button type="button" class="btn" onclick="beginSpacedKnowledgeTest(false)">Bắt đầu tự nhớ</button><button type="button" class="btn secondary" onclick="stopSpacedReview()">Dừng buổi ôn</button></div></section></div>';
  };

  window.beginSpacedReview = function () {
    const due = dueCards();
    const selected = Number(document.querySelector('.review-size-option[aria-pressed=true]')?.dataset.limit) || DAILY_REVIEW_LIMIT;
    reviewCards = due.slice(0, Math.min(DAILY_REVIEW_LIMIT, selected)).map(item => ({ sid: item.sid, card: Object.assign({}, item.card) }));
    reviewQueue = [];
    if (!reviewCards.length) {
      closeModal();
      toast('Chưa có từ nào đến hạn ôn.');
      return;
    }
    reviewStartedAt = Date.now();
    reviewCorrect = 0;
    reviewCorrectKeys = [];
    reviewTotal = reviewCards.length;
    reviewRoundTotal = reviewTotal;
    reviewRequired = Math.ceil(reviewTotal * 0.9);
    reviewRetryQueue = [];
    reviewTest = null;
    reviewTestCards = [];
    activeSet = REVIEW_SESSION_ID;
    session = null;
    matchState = null;
    flashSession = null;
    cardIndex = 0;
    flipped = false;
    page = 'flashcards';
    closeModal();
    if (location.hash !== '#flashcards') location.hash = 'flashcards';
    render();
    window.drawSpacedTestBriefing();
  };

  function recallLevel(item) {
    const value = progress(item.sid, item.card.id) || {};
    const correctCount = Number(value.correct) || 0;
    const incorrectCount = Number(value.incorrect) || 0;
    if (!value.status || value.status === 'New' || value.status === 'Learning' || value.status === 'Needs review' || correctCount < 2 || (incorrectCount >= 2 && incorrectCount > correctCount)) return 1;
    if (correctCount >= 3 && correctCount > incorrectCount && value.status !== 'Needs review') return 3;
    return 2;
  }

  function recallNormalize(value) {
    return String(value || '').trim().toLocaleLowerCase('en').replace(/\s+/g, ' ');
  }

  function recallDistance(left, right) {
    const a = Array.from(recallNormalize(left));
    const b = Array.from(recallNormalize(right));
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i++) {
      const current = [i];
      for (let j = 1; j <= b.length; j++) {
        current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      previous = current;
    }
    return previous[b.length];
  }

  function recallSimilarity(left, right) {
    const a = recallNormalize(left);
    const b = recallNormalize(right);
    const length = Math.max(Array.from(a).length, Array.from(b).length);
    return length ? 1 - recallDistance(a, b) / length : 1;
  }

  function recallHintPattern(term) {
    let first = true;
    return Array.from(String(term || '')).map(character => {
      if (/\s/.test(character)) return '&nbsp;&nbsp;';
      if (!/[\p{L}\p{N}]/u.test(character)) return esc(character);
      if (first) {
        first = false;
        return esc(character.toLocaleLowerCase('en'));
      }
      return '_';
    }).join(' ');
  }

  function recallCloze(card) {
    const example = String(card.example || card.definition || '').trim();
    if (!example) return 'Câu ví dụ chưa được thêm cho từ này.';
    const term = String(card.term || '').trim();
    if (!term) return esc(example);
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(escaped, 'i').test(example)) return esc(example.replace(new RegExp(escaped, 'ig'), '________'));
    const candidates = term.split(/\s+/).filter(word => word.length >= 4).sort((a, b) => b.length - a.length);
    for (const candidate of candidates) {
      const stem = candidate.length > 5 ? candidate.slice(0, -1) : candidate;
      const partial = new RegExp('\\b' + stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\w-]*\\b', 'i');
      if (partial.test(example)) return esc(example.replace(partial, '________'));
    }
    return esc(example) + ' <span class="recall-cloze-blank">________</span>';
  }

  function recallPartOfSpeech(card) {
    const raw = String(card.pos || '').trim();
    const value = raw.toLocaleLowerCase('en');
    if (!value) return '';
    if (value === 'n' || value.includes('noun')) return 'n';
    if (value === 'v' || value.includes('verb')) return 'v';
    if (value === 'adj' || value.includes('adjective')) return 'adj';
    if (value === 'adv' || value.includes('adverb')) return 'adv';
    return raw;
  }

  window.drawSpacedKnowledgeQuestion = function () {
    const root = document.getElementById('studyArea');
    const test = reviewTest;
    if (!root || !test) return;
    const question = test.questions[test.index];
    if (!question) return;
    const item = question.item;
    const card = item.card;
    const level = question.level;
    const key = item.sid + ':' + card.id;
    const levelLabel = level === 1 ? 'Mức 1 · Từ mới / hay quên' : level === 2 ? 'Mức 2 · Từ đã quen' : 'Mức 3 · Nghe và viết';
    let prompt = '';
    if (level === 1) {
      prompt = '<div class="recall-meaning">' + esc(card.meaning) + '</div><div class="recall-cloze-wrap"><span class="smalltext">Điền từ còn thiếu trong câu ví dụ</span><p class="recall-cloze">' + recallCloze(card) + '</p></div><div class="recall-pattern" aria-label="Gợi ý chữ cái đầu và số ký tự">' + recallHintPattern(card.term) + '</div>';
    } else if (level === 2) {
      prompt = '<div class="recall-meaning">' + esc(card.meaning) + '</div><div class="recall-pos">' + esc(recallPartOfSpeech(card) || 'Từ vựng') + '</div><div id="recallHintResult" class="recall-hint-result" aria-live="polite"></div>';
    } else {
      prompt = '<div class="recall-audio-prompt"><span aria-hidden="true">🎧</span><strong>Nghe từ tiếng Anh rồi viết lại</strong><span>Không hiển thị chữ cái gợi ý</span><button type="button" class="btn secondary" onclick="speakVocabulary(' + jsLiteral(card.term) + ')">🔊 Nghe lại</button></div>';
    }
    const hintButton = level === 2 ? '<button type="button" class="btn secondary recall-hint-button" onclick="showSpacedRecallHint()">Gợi ý 1 chữ cái</button>' : '';
    root.innerHTML = '<div class="studywrap active-recall-session"><div class="studybar"><button type="button" class="btn ghost" onclick="stopSpacedReview()">← Dừng ôn</button><span class="muted">Tự nhớ · ' + levelLabel + '</span><span>' + (test.index + 1) + ' / ' + test.questions.length + '</span></div><div class="progressline"><span style="width:' + (test.index / Math.max(1, test.questions.length) * 100) + '%"></span></div><section class="quizbox recall-question" aria-labelledby="recallQuestionTitle"><div class="smalltext">' + (test.isRetry ? 'Thử lại từ còn vướng' : 'Ôn tập theo lịch sử từng từ') + '</div><h2 id="recallQuestionTitle">' + levelLabel + '</h2>' + prompt + '<form class="recall-answer-form" onsubmit="event.preventDefault();advanceSpacedRecallOnEnter()"><label class="visually-hidden" for="spacedRecallAnswer">Nhập từ tiếng Anh</label><input id="spacedRecallAnswer" type="text" inputmode="text" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" placeholder="Gõ từ tiếng Anh…"><button type="submit" class="btn">Kiểm tra</button></form><div id="spacedRecallFeedback" class="recall-feedback" aria-live="polite"></div><div class="recall-secondary-actions">' + hintButton + '<button type="button" class="btn ghost" onclick="revealSpacedRecallAnswer()">Chốt sai · xem đáp án</button></div><div id="spacedRecallNext" class="hidden recall-next"><button type="button" class="btn" onclick="nextSpacedKnowledgeQuestion()">' + (test.index + 1 === test.questions.length ? 'Xem kết quả' : 'Từ tiếp theo') + '</button></div></section></div>';
    const input = root.querySelector('#spacedRecallAnswer');
    if (input) {
      try { input.focus({ preventScroll: true }); } catch (_) { input.focus(); }
    }
    if (level === 3 && !question.didSpeak) {
      question.didSpeak = true;
      if (typeof window.speakVocabulary === 'function') window.speakVocabulary(card.term);
    }
  };

  window.beginSpacedKnowledgeTest = function (isRetry) {
    const items = isRetry ? reviewRetryQueue : reviewCards;
    if (!items.length) {
      window.completeSpacedKnowledgeTest();
      return;
    }
    if (!isRetry) {
      reviewCorrect = 0;
      reviewCorrectKeys = [];
      window.reviewRecallPoints = Object.create(null);
    }
    reviewTestCards = items.map(item => ({ sid: item.sid, card: Object.assign({}, item.card) }));
    reviewRetryQueue = [];
    const questions = reviewTestCards.slice().sort(() => Math.random() - 0.5).map(item => ({ item, level: recallLevel(item) }));
    reviewTest = { questions, index: 0, answers: [], started: Date.now(), locked: false, isRetry: !!isRetry };
    window.drawSpacedKnowledgeQuestion();
  };

  window.showSpacedRecallHint = function () {
    const test = reviewTest;
    const question = test && test.questions[test.index];
    if (!question || question.level !== 2 || test.hintUsed) return;
    test.hintUsed = true;
    const hint = Array.from(String(question.item.card.term || ''))[0] || '';
    const result = document.getElementById('recallHintResult');
    if (result) result.textContent = 'Chữ cái đầu: ' + hint.toLocaleLowerCase('en') + ' · câu này được tính 0,8 điểm nếu trả lời đúng.';
    const button = document.querySelector('.recall-hint-button');
    if (button) {
      button.disabled = true;
      button.textContent = 'Đã dùng gợi ý';
    }
  };

  window.advanceSpacedRecallOnEnter = function () {
    if (!reviewTest) return;
    if (reviewTest.locked) window.nextSpacedKnowledgeQuestion();
    else window.submitSpacedKnowledgeAnswer();
  };

  window.submitSpacedKnowledgeAnswer = function () {
    const test = reviewTest;
    if (!test || test.locked) return;
    const input = document.getElementById('spacedRecallAnswer');
    const answer = String(input && input.value || '').trim();
    const feedback = document.getElementById('spacedRecallFeedback');
    if (!answer) {
      if (feedback) {
        feedback.className = 'recall-feedback is-near';
        feedback.textContent = 'Nhập từ tiếng Anh trước nhé.';
      }
      if (input) input.focus();
      return;
    }
    const question = test.questions[test.index];
    const item = question.item;
    const card = item.card;
    const key = item.sid + ':' + card.id;
    const correct = recallNormalize(answer) === recallNormalize(card.term);
    if (!correct) {
      const near = recallSimilarity(answer, card.term) >= 0.8;
      test.attempts = (test.attempts || 0) + 1;
      if (feedback) {
        feedback.className = 'recall-feedback ' + (near ? 'is-near' : 'is-wrong');
        feedback.textContent = near ? 'Gần đúng rồi, thử lại nhé!' : 'Chưa đúng, bạn có thể thử lại hoặc chốt sai để xem đáp án.';
      }
      if (input) {
        input.focus();
        input.select();
      }
      return;
    }
    test.locked = true;
    record(item.sid, card, true);
    if (!reviewCorrectKeys.includes(key)) reviewCorrectKeys.push(key);
    reviewCorrect = reviewCorrectKeys.length;
    window.reviewRecallPoints[key] = test.hintUsed ? 0.8 : 1;
    test.answers.push({ item, correct: true, hintUsed: !!test.hintUsed });
    if (input) input.disabled = true;
    if (feedback) {
      feedback.className = 'recall-feedback is-correct';
      feedback.innerHTML = '<strong>✓ Chính xác!</strong> ' + (test.hintUsed ? 'Câu này được tính 0,8 điểm vì đã dùng gợi ý.' : 'Bạn đã tự gõ đúng.') + '<div class="recall-answer-reveal">' + esc(card.term) + ' — ' + esc(card.meaning) + '</div>';
    }
    document.querySelector('.recall-secondary-actions')?.classList.add('hidden');
    document.getElementById('spacedRecallNext')?.classList.remove('hidden');
  };

  window.revealSpacedRecallAnswer = function () {
    const test = reviewTest;
    if (!test || test.locked) return;
    stopVocabularySpeech();
    const question = test.questions[test.index];
    const item = question.item;
    const card = item.card;
    const key = item.sid + ':' + card.id;
    test.locked = true;
    record(item.sid, card, false);
    window.reviewRecallPoints[key] = 0;
    test.answers.push({ item, correct: false, revealed: true, hintUsed: !!test.hintUsed });
    const input = document.getElementById('spacedRecallAnswer');
    if (input) input.disabled = true;
    const feedback = document.getElementById('spacedRecallFeedback');
    if (feedback) {
      feedback.className = 'recall-feedback is-wrong';
      feedback.innerHTML = 'Đáp án: <strong>' + esc(card.term) + '</strong> — ' + esc(card.meaning) + '<div>' + esc(card.example || card.definition || '') + '</div><small>Từ này chưa được tính là hoàn thành; bạn sẽ gặp lại trong lượt thử lại.</small>';
    }
    document.querySelector('.recall-secondary-actions')?.classList.add('hidden');
    document.getElementById('spacedRecallNext')?.classList.remove('hidden');
  };

  window.nextSpacedKnowledgeQuestion = function () {
    if (!reviewTest || !reviewTest.locked) return;
    stopVocabularySpeech();
    reviewTest.index++;
    reviewTest.locked = false;
    reviewTest.hintUsed = false;
    if (reviewTest.index >= reviewTest.questions.length) {
      window.completeSpacedKnowledgeTest();
      return;
    }
    window.drawSpacedKnowledgeQuestion();
  };

  window.completeSpacedKnowledgeTest = function () {
    const total = reviewTotal;
    const correct = reviewCorrectKeys.length;
    const points = reviewCards.reduce((sum, item) => sum + (Number(window.reviewRecallPoints[item.sid + ':' + item.card.id]) || 0), 0);
    const percent = total ? Math.round(points / total * 100) : 0;
    const missed = reviewCards.filter(item => (Number(window.reviewRecallPoints[item.sid + ':' + item.card.id]) || 0) < 1);
    if (total && points / total >= 0.9) {
      window.finishSpacedReview(reviewTestCards[reviewTestCards.length - 1]?.sid);
      return;
    }
    reviewRetryQueue = missed;
    reviewTest = null;
    reviewTestCards = [];
    const root = document.getElementById('studyArea');
    const items = missed.map(item => '<li><b>' + esc(item.card.term) + '</b> — ' + esc(item.card.meaning) + '</li>').join('');
    if (root) root.innerHTML = '<div class="studywrap"><section class="panel result review-score"><div class="smalltext">Chưa đạt 90%</div><div class="score">' + percent + '%</div><h2>Bạn tự gõ đúng ' + correct + '/' + total + ' từ</h2><p class="muted">Các từ đã gõ đúng được giữ lại; từ sai hoặc đã dùng gợi ý sẽ xuất hiện lại để nâng điểm.</p><div class="review-missed-list"><strong>Các từ cần thử lại</strong><ul>' + items + '</ul></div><div class="setactions" style="justify-content:center"><button type="button" class="btn" onclick="beginSpacedKnowledgeTest(true)">Thử lại ' + missed.length + ' từ</button><button type="button" class="btn secondary" onclick="stopSpacedReview()">Dừng buổi ôn</button></div></section></div>';
  };

  window.finishSpacedReview = function (lastSid) {
    stopVocabularySpeech();
    const total = reviewTotal;
    const correct = reviewCorrectKeys.length;
    const points = reviewCards.reduce((sum, item) => sum + (Number(window.reviewRecallPoints[item.sid + ':' + item.card.id]) || 0), 0);
    const score = total ? Math.round(points / total * 100) : 0;
    const minutes = Math.max(1, Math.round((Date.now() - reviewStartedAt) / 60000));
    const sid = lastSid || reviewCards[0]?.sid;
    const answers = reviewCards.map(item => ({ cardId: item.card.id, term: item.card.term, correct: reviewCorrectKeys.includes(item.sid + ':' + item.card.id), score: Number(window.reviewRecallPoints[item.sid + ':' + item.card.id]) || 0 }));
    reviewQueue = [];
    reviewCards = [];
    reviewCorrectKeys = [];
    reviewRetryQueue = [];
    reviewRoundTotal = 0;
    reviewRequired = 0;
    reviewTest = null;
    reviewTestCards = [];
    activeSet = null;
    reviewTotal = 0;
    reviewCorrect = 0;
    reviewStartedAt = 0;
    flashSession = null;
    window.reviewRecallPoints = Object.create(null);
    page = 'home';
    if (location.hash !== '#home') location.hash = 'home';
    if (sid) finishActivity(sid, correct, minutes, { type: 'srs-active-recall', total, score, answers });
    render();
    toast('Hoàn thành ôn tập: ' + correct + '/' + total + ' từ tự nhớ đúng · điểm ' + score + '/100.');
  };

  const previousStopSpacedReview = window.stopSpacedReview;
  window.stopSpacedReview = function () {
    stopVocabularySpeech();
    window.reviewRecallPoints = Object.create(null);
    if (typeof previousStopSpacedReview === 'function') previousStopSpacedReview();
  };

  const previousExportData = window.exportData;
  if (typeof previousExportData === 'function') {
    window.exportData = function () {
      syncStreakMetadata(undefined, true);
      return previousExportData();
    };
  }


  const folderShareOperations = new Set();
  function refreshFolderShareControls() {
    document.querySelectorAll('.setcard[data-folder]').forEach(card => {
      const folderName = card.getAttribute('data-folder') || '';
      const folderSets = (state.sets || []).filter(set => !set._shared && String(set.folder || '') === folderName);
      const sharedCount = folderSets.filter(set => typeof publishedDeckIds !== 'undefined' && publishedDeckIds.has(set.id)).length;
      const body = card.children[0] || card;
      let button = body.querySelector('.folder-share-button');
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn secondary small folder-share-button';
        button.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          window.shareFolder(folderName);
        });
        body.appendChild(button);
      }
      button.disabled = folderSets.length === 0 || folderShareOperations.has(folderName);
      button.textContent = folderSets.length === 0
        ? 'Chưa có bộ thẻ'
        : sharedCount === folderSets.length
          ? 'Ngừng chia sẻ thư mục'
          : sharedCount
            ? 'Chia sẻ tiếp thư mục (' + sharedCount + '/' + folderSets.length + ')'
            : 'Chia sẻ thư mục';
      button.setAttribute('aria-label', button.textContent + ': ' + folderName);
      button.title = folderSets.length
        ? 'Chia sẻ tất cả ' + folderSets.length + ' bộ thẻ trong thư mục này với tài khoản khác'
        : 'Thư mục chưa có bộ thẻ để chia sẻ';
    });
  }

  window.shareFolder = async function (folderName) {
    const name = String(folderName || '');
    const folderSets = (state.sets || []).filter(set => !set._shared && String(set.folder || '') === name);
    if (!folderSets.length) {
      toast('Thư mục này chưa có bộ thẻ.');
      return;
    }
    if (!syncUser || !syncReady || !syncClient) {
      toast('Đăng nhập để chia sẻ thư mục thẻ.');
      if (typeof window.openAuthModal === 'function') window.openAuthModal('signin');
      return;
    }
    if (folderShareOperations.has(name)) return;
    folderShareOperations.add(name);
    refreshFolderShareControls();
    const sharedCount = folderSets.filter(set => typeof publishedDeckIds !== 'undefined' && publishedDeckIds.has(set.id)).length;
    const shouldShare = sharedCount < folderSets.length;
    let changed = 0;
    let failed = null;
    try {
      for (const set of folderSets) {
        const isShared = publishedDeckIds.has(set.id);
        if (shouldShare && isShared) continue;
        if (shouldShare) {
          const saved = await upsertSharedDeck(set, true);
          if (!saved) {
            failed = new Error('Không thể chia sẻ bộ thẻ “' + set.title + '”.');
            break;
          }
          publishedDeckIds.add(set.id);
        } else {
          const result = await syncClient.from('shared_decks')
            .delete()
            .eq('owner_id', syncUser.id)
            .eq('deck_id', set.id);
          if (result.error) {
            failed = result.error;
            syncStatus('Không ngừng chia sẻ được: ' + result.error.message);
            break;
          }
          publishedDeckIds.delete(set.id);
        }
        changed++;
      }
      await refreshSharedDecks();
      render();
      if (failed) {
        toast(changed
          ? 'Đã cập nhật ' + changed + ' bộ thẻ; một số bộ chưa được cập nhật.'
          : 'Không thể cập nhật việc chia sẻ thư mục. Hãy thử lại.');
        return;
      }
      toast(shouldShare
        ? 'Đã chia sẻ toàn bộ thư mục “' + name + '” (' + folderSets.length + ' bộ thẻ).'
        : 'Đã ngừng chia sẻ thư mục “' + name + '”.');
    } catch (error) {
      syncStatus('Không cập nhật được chia sẻ thư mục: ' + (error && error.message || 'lỗi không xác định'));
      toast('Không cập nhật được chia sẻ thư mục. Hãy thử lại.');
    } finally {
      folderShareOperations.delete(name);
      refreshFolderShareControls();
    }
  };

  const previousFolderShareRender = window.render;
  if (typeof previousFolderShareRender === 'function') {
    window.render = function (...args) {
      const result = previousFolderShareRender.apply(this, args);
      refreshFolderShareControls();
      return result;
    };
  }

  migrateStreakMetadata();

  if (location.hash === '#view') window.nav('library');
  else if (typeof render === 'function') render();
})();
