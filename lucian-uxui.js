/* Chill English adaptation layer for Lucian UX/UI Prompt #003, #008, #009, #012,
   #036, #037, #039, #062, #274 and #355. Original component licenses are noted
   in lucian-uxui.css. Existing app and Supabase handlers remain the source of truth. */
(() => {
  'use strict';

  document.body.classList.add('ux');

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const holdTargets = '#confirmDeleteSet';
  let refreshQueued = false;

  function prepareNavIndicator() {
    const sidebar = document.getElementById('appSidebar');
    if (!sidebar) return;
    let indicator = sidebar.querySelector('.nav-indicator');
    if (!indicator) {
      indicator = document.createElement('span');
      indicator.className = 'nav-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      sidebar.prepend(indicator);
    }
    const active = sidebar.querySelector('.nav.active');
    if (!active) { indicator.style.opacity = '0'; return; }
    indicator.style.width = active.offsetWidth + 'px';
    indicator.style.height = active.offsetHeight + 'px';
    indicator.style.transform = 'translate3d(' + active.offsetLeft + 'px,' + active.offsetTop + 'px,0)';
    indicator.style.opacity = '1';
  }

  function prepareRollingLabel(button) {
    if (!button.matches('.btn, .nav, .circlebtn, .answer, .matchtile')) return;
    button.classList.add('u009-btn');
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue.trim() || node.parentElement.closest('.u009-word, svg, .u003-hint')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const label = node.nodeValue;
      const word = document.createElement('span');
      const face = document.createElement('span');
      word.className = 'u009-word';
      word.dataset.label = label;
      face.className = 'u009-face';
      face.textContent = label;
      word.append(face);
      node.replaceWith(word);
    }
  }

  function prepareAccountControl() {
    const control = document.getElementById('syncAccountControl');
    if (!control) return;
    const wrap = control.querySelector('.account-menu-wrap');
    const menu = document.getElementById('accountDropdown');
    const pill = document.getElementById('accountPill');
    if (wrap) wrap.classList.add('u037');
    if (menu) {
      menu.classList.add('u037-menu');
      menu.querySelectorAll('button[role="menuitem"]').forEach(item => item.classList.add('u037-it', 'u009-btn'));
      menu.querySelectorAll('button[role="menuitem"]').forEach(prepareRollingLabel);
      menu.querySelectorAll('button[onclick*="openAuthModal"]').forEach(button => button.classList.add('u274-btn'));
    }
    if (pill) {
      pill.classList.add('u037-switcher');
      const summary = document.getElementById('syncSettingsSummary');
      const guest = !!pill.querySelector('.account-copy small');
      if (guest) {
        pill.classList.remove('is-connected', 'is-pending', 'is-error');
        pill.classList.add('u274-btn');
        const title = pill.querySelector('.account-copy strong');
        if (title && title.textContent !== 'Đăng nhập') title.textContent = 'Đăng nhập';
        pill.setAttribute('aria-label', 'Đăng nhập hoặc tạo tài khoản');
        pill.setAttribute('aria-haspopup', 'dialog');
        pill.removeAttribute('aria-expanded');
        if (pill.dataset.uxLoginTrigger !== 'true') {
          pill.dataset.uxLoginTrigger = 'true';
          pill.addEventListener('click', event => {
            event.preventDefault();
            event.stopImmediatePropagation();
            window.openAuthModal?.('signin');
          }, true);
        }
        if (wrap && !wrap.querySelector('.u037-options')) {
          const options = document.createElement('button');
          options.type = 'button';
          options.className = 'circlebtn u037-options';
          options.setAttribute('aria-label', 'Tùy chọn tài khoản');
          options.setAttribute('aria-haspopup', 'menu');
          options.setAttribute('aria-expanded', 'false');
          options.setAttribute('title', 'Tùy chọn tài khoản');
          options.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>';
          options.addEventListener('click', event => {
            event.stopPropagation();
            window.toggleAccountMenu?.(event);
            options.setAttribute('aria-expanded', String(document.getElementById('accountDropdown')?.hidden === false));
          });
          wrap.append(options);
          const dropdown = wrap.querySelector('.account-dropdown');
          if (dropdown) new MutationObserver(() => options.setAttribute('aria-expanded', String(!dropdown.hidden))).observe(dropdown, { attributes: true, attributeFilter: ['hidden'] });
        }
      }
      else if (summary?.dataset.uxState === 'saved') pill.classList.add('is-connected');
      else if (summary?.dataset.uxState === 'sync') pill.classList.add('is-pending');
      else if (summary?.dataset.uxState === 'error') pill.classList.add('is-error');
    }
  }

  function prepareCloudStatus() {
    const summary = document.getElementById('syncSettingsSummary');
    if (!summary) return;
    summary.classList.add('u355');
    const status = (summary.textContent || '').toLocaleLowerCase('vi-VN');
    const dot = summary.querySelector('.sync-dot');
    let state = 'local';
    if (status.includes('đang đồng bộ') || status.includes('đang kết nối')) state = 'sync';
    else if (dot?.classList.contains('is-error') || status.includes('chưa đồng bộ') || status.includes('lỗi kết nối')) state = 'error';
    else if (status.includes('đã đồng bộ') || status.includes('đã kết nối đám mây')) state = 'saved';
    summary.dataset.uxState = state;

    const pill = document.getElementById('accountPill');
    if (pill && !pill.querySelector('.account-copy small')) {
      pill.classList.toggle('is-connected', state === 'saved');
      pill.classList.toggle('is-pending', state === 'sync');
      pill.classList.toggle('is-error', state === 'error');
    }
  }

  function updateStrength(field) {
    const input = field.querySelector('#authPassword');
    const meter = field.querySelector('.u036-meter');
    const rules = field.querySelector('.u036-rules');
    if (!input || !meter || !rules) return;
    const value = input.value;
    const checks = [value.length >= 8, /[A-Z]/.test(value), /\d/.test(value), /[^A-Za-z0-9]/.test(value)];
    const level = checks.filter(Boolean).length;
    meter.dataset.level = String(level);
    [...rules.children].forEach((rule, index) => rule.classList.toggle('is-met', checks[index]));
  }

  function prepareAuthModal() {
    const modal = document.getElementById('authModal');
    if (!modal || modal.dataset.uxPrepared === 'true') return;
    modal.dataset.uxPrepared = 'true';
    modal.classList.add('ux', 'u062');

    const tabs = document.getElementById('authTabs');
    if (tabs) {
      tabs.classList.add('u039-tabs');
      if (!tabs.querySelector('.u039-pill')) {
        const pill = document.createElement('span');
        pill.className = 'u039-pill';
        pill.setAttribute('aria-hidden', 'true');
        tabs.prepend(pill);
      }
      tabs.addEventListener('click', event => {
        if (event.target.closest('#authSigninTab, #authSignupTab')) {
          modal.classList.remove('bad', 'shake', 'ok');
        }
      });
    }

    const field = document.getElementById('authPassword')?.closest('.auth-field');
    if (field) {
      field.classList.add('u036');
      if (!field.querySelector('.u036-meter')) {
        const meter = document.createElement('div');
        meter.className = 'u036-meter';
        meter.dataset.level = '0';
        meter.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < 4; i++) meter.append(document.createElement('span'));
        const rules = document.createElement('div');
        rules.className = 'u036-rules';
        rules.setAttribute('aria-hidden', 'true');
        ['8+ ký tự', 'Chữ hoa', 'Số', 'Ký hiệu'].forEach(text => {
          const item = document.createElement('span');
          item.textContent = text;
          rules.append(item);
        });
        const hint = field.querySelector('#authPasswordHint');
        hint?.after(meter, rules);
      }
      field.querySelector('#authPassword')?.addEventListener('input', () => updateStrength(field));
      updateStrength(field);
    }

    const submit = document.getElementById('authSubmit');
    if (submit) submit.classList.add('u062-go');
    const form = document.getElementById('authForm');
    form?.addEventListener('input', () => modal.classList.remove('bad', 'shake', 'ok'));

    const notice = document.getElementById('authNotice');
    const syncFeedback = () => {
      const type = (notice?.className || '').match(/is-(error|loading|success)/)?.[1] || '';
      modal.classList.toggle('busy', type === 'loading' || submit?.getAttribute('aria-busy') === 'true');
      if (type === 'error') {
        modal.classList.remove('shake', 'ok');
        modal.classList.add('bad');
        if (!reducedMotion.matches) {
          void modal.offsetWidth;
          modal.classList.add('shake');
          window.setTimeout(() => modal.classList.remove('shake'), 420);
        }
      } else if (type === 'success') {
        modal.classList.remove('bad', 'shake');
        modal.classList.add('ok');
      } else if (type !== 'loading' && !form?.contains(document.activeElement)) {
        modal.classList.remove('bad', 'shake', 'ok');
      }
    };
    if (notice) new MutationObserver(syncFeedback).observe(notice, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    if (submit) new MutationObserver(syncFeedback).observe(submit, { attributes: true, attributeFilter: ['aria-busy', 'disabled'] });
    syncFeedback();
  }

  function prepareDangerButtons() {
    const hintId = 'ux003HoldHint';
    if (!document.getElementById(hintId)) {
      const hint = document.createElement('span');
      hint.id = hintId;
      hint.className = 'u003-hint';
      hint.textContent = 'Giữ nút trong 1,1 giây để xác nhận thao tác xóa.';
      document.body.append(hint);
    }
    document.querySelectorAll(holdTargets).forEach(button => {
      button.classList.add('u003-btn');
      const descriptions = new Set((button.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
      descriptions.add(hintId);
      button.setAttribute('aria-describedby', [...descriptions].join(' '));
    });
  }

  function prepareFavoriteButton() {
    const button = document.querySelector('button[onclick="starCard()"]');
    if (!button) return;
    button.classList.add('u012-btn');
    const saved = button.textContent.includes('Đã lưu');
    button.classList.toggle('is-on', saved);
    button.setAttribute('aria-pressed', String(saved));
  }

  function prepareExportButtons() {
    document.querySelectorAll('button[onclick*="exportData"], button[onclick*="exportSet"], button[onclick*="exportCsv"]').forEach(button => button.classList.add('u008-btn'));
  }

  function refresh() {
    refreshQueued = false;
    prepareNavIndicator();
    prepareAccountControl();
    prepareCloudStatus();
    prepareAuthModal();
    prepareDangerButtons();
    prepareFavoriteButton();
    prepareExportButtons();
    document.querySelectorAll('.btn, .nav, .circlebtn, .answer, .matchtile').forEach(prepareRollingLabel);
  }

  function scheduleRefresh() {
    if (refreshQueued) return;
    refreshQueued = true;
    window.requestAnimationFrame(refresh);
  }

  const appObserver = new MutationObserver(scheduleRefresh);
  appObserver.observe(document.body, { subtree: true, childList: true, characterData: true });

  document.addEventListener('click', event => {
    const trigger = event.target.closest('.u274-btn');
    if (!trigger) return;
    trigger.dataset.uxMorph = 'form';
    window.setTimeout(() => { if (trigger.isConnected) delete trigger.dataset.uxMorph; }, 520);
  }, true);

  const holdState = new WeakMap();
  const holdDuration = 1100;
  function clearHold(button, keepArmed = false) {
    const state = holdState.get(button);
    if (state?.frame) cancelAnimationFrame(state.frame);
    button.classList.remove('is-holding');
    button.style.removeProperty('--u003-progress');
    if (keepArmed && state?.ready) {
      button.dataset.uxHoldArmed = 'true';
      button.dataset.holdReady = 'true';
      return;
    }
    button.removeAttribute('data-hold-ready');
    button.removeAttribute('data-ux-hold-armed');
    holdState.delete(button);
  }
  function startHold(button, source) {
    if (!button || button.disabled || holdState.has(button)) return;
    const state = { started: performance.now(), ready: false, frame: 0, source };
    holdState.set(button, state);
    button.classList.add('is-holding');
    const tick = now => {
      if (holdState.get(button) !== state) return;
      const progress = Math.min(1, Math.max(0, (now - state.started) / holdDuration));
      button.style.setProperty('--u003-progress', String(progress));
      if (progress === 1) {
        state.ready = true;
        button.classList.remove('is-holding');
        button.dataset.holdReady = 'true';
      } else state.frame = requestAnimationFrame(tick);
    };
    state.frame = requestAnimationFrame(tick);
  }

  document.addEventListener('pointerdown', event => {
    const button = event.target.closest(holdTargets);
    if (button) startHold(button, 'pointer');
  });
  document.addEventListener('pointerup', event => {
    const button = event.target.closest(holdTargets);
    if (button) clearHold(button, true);
  });
  document.addEventListener('pointercancel', event => {
    const button = event.target.closest(holdTargets);
    if (button) clearHold(button);
  });
  document.addEventListener('pointerout', event => {
    const button = event.target.closest(holdTargets);
    if (button && !button.contains(event.relatedTarget)) clearHold(button);
  });
  document.addEventListener('keydown', event => {
    if (event.code !== 'Space' || event.repeat) return;
    const button = event.target.closest(holdTargets);
    if (button) startHold(button, 'keyboard');
  });
  document.addEventListener('keyup', event => {
    if (event.code !== 'Space') return;
    const button = event.target.closest(holdTargets);
    if (button) clearHold(button, true);
  });
  document.addEventListener('click', event => {
    const button = event.target.closest(holdTargets);
    if (!button) return;
    if (button.dataset.uxHoldArmed !== 'true') {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    button.removeAttribute('data-ux-hold-armed');
    button.removeAttribute('data-hold-ready');
    button.style.removeProperty('--u003-progress');
    holdState.delete(button);
  }, true);

  const exportTimers = new WeakMap();
  document.addEventListener('click', event => {
    const button = event.target.closest('.u008-btn');
    if (!button) return;
    button.classList.add('is-copied');
    window.clearTimeout(exportTimers.get(button));
    exportTimers.set(button, window.setTimeout(() => button.classList.remove('is-copied'), 1700));
  });

  document.addEventListener('click', event => {
    if (!event.target.closest('button[onclick="starCard()"]')) return;
    queueMicrotask(() => {
      const favorite = document.querySelector('button[onclick="starCard()"]');
      if (!favorite) return;
      favorite.classList.add('is-burst');
      window.setTimeout(() => favorite.classList.remove('is-burst'), 460);
    });
  });

  window.addEventListener('resize', scheduleRefresh, { passive: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh, { once: true });
  refresh();
})();

/* UI Peak + Lucian Labs components for the current Chill English Quiz controls. */
(() => {
  'use strict';
  if (window.__chillPeakLucianPlus) return;
  window.__chillPeakLucianPlus = true;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const timers = new WeakMap();
  let toastSequence = 0;
  let refreshQueued = false;
  const observedFlip = new WeakSet();

  function makeToast(message, undo) {
    const root = document.getElementById('toastroot');
    if (!root) return null;
    const toast = document.createElement('div');
    toast.className = 'toast u070-toast u435-toast';
    toast.setAttribute('role', 'status');
    const text = document.createElement('span');
    text.className = 'toast-message';
    text.textContent = String(message || '');
    toast.append(text);
    if (/^(Đã lưu|Đã đồng bộ|Đã cập nhật)/i.test(String(message || ''))) toast.classList.add('is-done');
    if (typeof undo === 'function') {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'toast-action';
      action.textContent = 'Hoàn tác';
      action.setAttribute('aria-label', 'Hoàn tác thao tác vừa thực hiện');
      action.addEventListener('click', () => {
        const callback = toast.__undo;
        toast.__undo = null;
        if (callback) callback();
        toast.remove();
      }, { once: true });
      toast.__undo = undo;
      toast.append(action);
    }
    toast.dataset.toastId = String(++toastSequence);
    root.append(toast);
    while (root.children.length > 4) root.firstElementChild?.remove();
    const timer = window.setTimeout(() => toast.remove(), typeof undo === 'function' ? 5200 : 3800);
    timers.set(toast, timer);
    return toast;
  }
  window.toast = message => makeToast(message);
  window.toastUndo = (message, undo) => makeToast(message, undo);

  function selectReviewMode(button) {
    const picker = button.closest('.review-mode-picker');
    if (!picker) return;
    picker.querySelectorAll('.review-mode-option').forEach(option => {
      const selected = option === button;
      option.setAttribute('aria-pressed', String(selected));
      option.classList.toggle('is-active', selected);
    });
    picker.dataset.active = button.dataset.mode || 'listen';
  }
  document.addEventListener('click', event => {
    const option = event.target.closest('.review-mode-option');
    if (option) selectReviewMode(option);
  });

  function wrapStreakIgnition() {
    const base = window.launchStreakIgnition;
    if (typeof base !== 'function' || base.__uStreakWrapped) return;
    const wrapped = function () {
      try { sessionStorage.setItem('chill-streak-ignition-day', typeof today === 'function' ? today() : ''); } catch (_) {}
      return base.apply(this,arguments);
    };
    wrapped.__uStreakWrapped = true;
    window.launchStreakIgnition = wrapped;
  }
  function prepareStreakIgnition() {
    const card = document.querySelector('.streak-card');
    if (!card) return;
    let ignitionDay = '';
    try { ignitionDay = sessionStorage.getItem('chill-streak-ignition-day') || ''; } catch (_) {}
    if (!ignitionDay || (typeof today === 'function' && ignitionDay !== today())) return;
    card.classList.add('is-igniting');
    try { sessionStorage.removeItem('chill-streak-ignition-day'); } catch (_) {}
    window.setTimeout(() => card.classList.remove('is-igniting'),1200);
  }

  function wrapBeginReview() {
    if (typeof window.beginSpacedReview !== 'function' || window.beginSpacedReview.__modeWrapped) return;
    const base = window.beginSpacedReview;
    const wrapped = function () {
      window.reviewRecallMode = document.querySelector('.review-mode-option[aria-pressed="true"]')?.dataset.mode === 'meaning' ? 'meaning' : 'listen';
      return base.apply(this, arguments);
    };
    wrapped.__modeWrapped = true;
    window.beginSpacedReview = wrapped;
  }
  function wrapReviewSpeech() {
    if (typeof window.speakVocabulary !== 'function' || window.speakVocabulary.__modeWrapped) return;
    const base = window.speakVocabulary;
    const wrapped = function (term) {
      const inReview = !!document.querySelector('#studyArea .active-recall-session, #studyArea .review-summary');
      if (inReview && window.reviewRecallMode === 'meaning') return;
      document.querySelectorAll('.u476-speaking').forEach(item => item.classList.remove('u476-speaking'));
      const wanted = String(term || '').trim().toLocaleLowerCase('en');
      document.querySelectorAll('.term,.preview-word').forEach(item => {
        if (item.textContent.trim().toLocaleLowerCase('en') === wanted) item.classList.add('u476-speaking');
      });
      document.querySelectorAll('button[onclick*="speakVocabulary"]').forEach(button => {
        if ((button.getAttribute('aria-label') || '').toLocaleLowerCase('en').includes(wanted) || button.closest('.preview-card')?.querySelector('.preview-word')?.textContent.trim().toLocaleLowerCase('en') === wanted) {
          button.classList.add('u476-read-button','is-speaking');
          window.setTimeout(() => button.classList.remove('is-speaking'), 1700);
        }
      });
      return base.apply(this, arguments);
    };
    wrapped.__modeWrapped = true;
    window.speakVocabulary = wrapped;
  }
  function wrapActiveRecallRender() {
    if (typeof window.drawSpacedKnowledgeQuestion === 'function' && !window.drawSpacedKnowledgeQuestion.__modeWrapped) {
      const base = window.drawSpacedKnowledgeQuestion;
      const wrapped = function () {
        const result = base.apply(this, arguments);
        if (window.reviewRecallMode !== 'meaning') return result;
        const question = typeof reviewTest !== 'undefined' && reviewTest?.questions?.[reviewTest.index];
        if (!question || question.level !== 3) return result;
        const heading = document.getElementById('recallQuestionTitle');
        if (heading) heading.textContent = 'Mức 3 · Dịch nghĩa';
        const prompt = document.querySelector('.recall-audio-prompt');
        if (prompt) {
          const meaning = document.createElement('div');
          meaning.className = 'recall-meaning recall-meaning-translation';
          meaning.textContent = question.item.card.meaning || 'Chưa có nghĩa tiếng Việt cho từ này.';
          const pos = document.createElement('div');
          pos.className = 'recall-pos';
          pos.textContent = question.item.card.pos || 'Từ vựng';
          prompt.replaceWith(meaning, pos);
        }
        return result;
      };
      wrapped.__modeWrapped = true;
      window.drawSpacedKnowledgeQuestion = wrapped;
    }
    if (typeof window.drawSpacedTestBriefing === 'function' && !window.drawSpacedTestBriefing.__modeWrapped) {
      const base = window.drawSpacedTestBriefing;
      const wrapped = function () {
        const result = base.apply(this, arguments);
        if (window.reviewRecallMode === 'meaning') {
          const fact = document.querySelector('.active-recall-briefing .review-test-facts li:nth-child(3)');
          if (fact) fact.innerHTML = '<b>Sắp thành thạo:</b> dịch nghĩa tiếng Việt sang tiếng Anh.';
        }
        return result;
      };
      wrapped.__modeWrapped = true;
      window.drawSpacedTestBriefing = wrapped;
    }
  }

  function wrapAsyncAction(name, selector) {
    const base = window[name];
    if (typeof base !== 'function' || base.__u438Wrapped) return;
    const wrapped = function () {
      const button = document.querySelector(selector);
      if (!button || button.disabled) return base.apply(this, arguments);
      const label = button.innerHTML;
      button.classList.add('u438-btn','is-saving');
      button.setAttribute('aria-busy','true');
      button.innerHTML = '<span class="u438-spinner" aria-hidden="true"></span><span>Đang lưu…</span>';
      let result;
      try { result = base.apply(this, arguments); }
      catch (error) {
        restoreButton(button,label,false);
        throw error;
      }
      return Promise.resolve(result).then(value => {
        restoreButton(button,label,true);
        return value;
      }, error => {
        restoreButton(button,label,false);
        throw error;
      });
    };
    wrapped.__u438Wrapped = true;
    window[name] = wrapped;
  }
  function restoreButton(button, label, success) {
    if (!button?.isConnected) return;
    button.classList.remove('is-saving');
    button.removeAttribute('aria-busy');
    if (success) {
      button.classList.add('is-done');
      button.innerHTML = '<span aria-hidden="true">✓</span><span>Đã lưu</span>';
      window.setTimeout(() => {
        if (!button.isConnected) return;
        button.classList.remove('is-done');
        button.innerHTML = label;
      }, 1300);
    } else button.innerHTML = label;
  }

  function prepareSearch() {
    const input = document.getElementById('globalSearch');
    const box = input?.closest('.searchbox');
    if (!input || !box) return;
    box.classList.add('u027-searchbox');
    if (!box.querySelector('.u471-command')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'u471-command';
      button.textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
      button.setAttribute('aria-label','Tìm kiếm, phím tắt Ctrl hoặc Command K');
      button.title = 'Tìm kiếm (Ctrl/⌘ K)';
      button.addEventListener('click', () => input.focus());
      box.append(button);
    }
  }
  document.addEventListener('keydown', event => {
    if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
    event.preventDefault();
    document.getElementById('globalSearch')?.focus();
  });

  function prepareAccount() {
    document.getElementById('accountPill')?.classList.add('u408-trigger');
    document.getElementById('accountDropdown')?.classList.add('u408-menu');
  }
  function prepareSteppers() {
    for (const id of ['target','testCount']) {
      const field = document.getElementById(id);
      if (!field || field.closest('.upeak-stepper')) continue;
      const wrapper = document.createElement('div');
      wrapper.className = 'upeak-stepper';
      field.before(wrapper);
      const decrement = document.createElement('button');
      decrement.type = 'button'; decrement.className = 'upeak-stepper-button'; decrement.textContent = '−';
      decrement.setAttribute('aria-label', id === 'target' ? 'Giảm số phút học' : 'Giảm số câu hỏi');
      const increment = document.createElement('button');
      increment.type = 'button'; increment.className = 'upeak-stepper-button'; increment.textContent = '+';
      increment.setAttribute('aria-label', id === 'target' ? 'Tăng số phút học' : 'Tăng số câu hỏi');
      wrapper.append(decrement,field,increment);
      const stepField = direction => {
        if (field instanceof HTMLSelectElement) {
          const next = Math.max(0,Math.min(field.options.length - 1,field.selectedIndex + direction));
          field.selectedIndex = next;
        } else {
          const step = id === 'target' ? 5 : Number(field.step) || 1;
          const min = Number(field.min) || 1;
          const max = Number(field.max) || 999;
          field.value = String(Math.max(min,Math.min(max,(Number(field.value) || min) + direction * step)));
        }
        field.dispatchEvent(new Event('input',{bubbles:true}));
        field.dispatchEvent(new Event('change',{bubbles:true}));
      };
      decrement.addEventListener('click',() => stepField(-1));
      increment.addEventListener('click',() => stepField(1));
      field.classList.add('u039-select');
    }
    document.getElementById('viewType')?.classList.add('u039-select');
    const picker = document.querySelector('.review-size-picker');
    if (picker) {
      picker.classList.add('u039-segmented');
      picker.querySelectorAll('.review-size-option').forEach(button => button.classList.add('u039-option'));
    }
  }

  function prepareSwitchesAndButtons() {
    document.querySelectorAll('input[type="checkbox"]').forEach(input => input.classList.add('upeak-switch'));
    const cloudSummary = document.getElementById('syncSettingsSummary');
    const cloudText = (document.getElementById('syncStatus')?.textContent || '').toLocaleLowerCase('vi');
    if (cloudSummary) cloudSummary.classList.toggle('u079-skeleton',/đang tải|đang đồng bộ|đang kết nối/.test(cloudText));
    document.querySelectorAll('button[onclick*="saveSet("],button[onclick*="syncCloudNow"],button[onclick*="saveSettings"],#authSubmit').forEach(button => button.classList.add('u438-btn'));
    document.querySelectorAll('.btn:not(.secondary):not(.ghost):not(.danger):not(.u003-btn)').forEach(button => button.classList.add('upeak-gravity'));
    document.querySelectorAll('button[onclick*="speakVocabulary"]').forEach(button => button.classList.add('u476-read-button'));
    document.querySelectorAll('button[onclick*="openQuickPronunciation"],button[onclick*="startPronunciation"]').forEach(button => button.classList.add('u458-orb'));
    document.querySelectorAll('.pron-wave').forEach(wave => wave.classList.add('u458-wave'));
    document.querySelectorAll('.review-reminder-toast').forEach(item => item.classList.add('u070-toast','u435-toast'));
  }

  function measureFlashcard(card) {
    const inner = card.querySelector('.flashcard-inner');
    if (!inner) return;
    card.classList.add('u469-pageflip');
    const faces = [...inner.querySelectorAll('.flashcard-face')];
    const height = Math.max(230,...faces.map(face => face.scrollHeight || face.offsetHeight));
    const value = Math.ceil(height + 10) + 'px';
    if (inner.style.getPropertyValue('--u469-height') !== value) inner.style.setProperty('--u469-height',value);
  }
  function prepareFlipCards() {
    document.querySelectorAll('.flashcard').forEach(card => {
      if (!observedFlip.has(card)) {
        observedFlip.add(card);
        if ('ResizeObserver' in window) {
          const observer = new ResizeObserver(() => requestAnimationFrame(() => measureFlashcard(card)));
          card.querySelectorAll('.flashcard-face').forEach(face => observer.observe(face));
          card.__u469Observer = observer;
        }
      }
      requestAnimationFrame(() => measureFlashcard(card));
    });
    document.querySelectorAll('.home-card-preview').forEach(preview => {
      if (preview.dataset.u469Prepared === 'true' || preview.querySelector('.home-card-empty')) return;
      const content = [...preview.children].find(node => !node.classList.contains('preview-top') && !node.classList.contains('preview-bottom'));
      if (!content) return;
      const word = content.querySelector('.preview-word');
      const ipa = content.querySelector('.preview-ipa');
      const meaning = content.querySelector('.preview-meaning');
      const definition = content.querySelector('.preview-definition');
      const example = content.querySelector('.preview-example');
      if (!word) return;
      const inner = document.createElement('div'); inner.className = 'home-preview-inner';
      const front = document.createElement('div'); front.className = 'home-preview-face home-preview-front';
      const back = document.createElement('div'); back.className = 'home-preview-face home-preview-back';
      front.append(word);
      if (ipa) front.append(ipa);
      const speak = document.createElement('button');
      speak.type = 'button'; speak.className = 'btn secondary small home-preview-speaker';
      speak.textContent = '🔊 Nghe'; speak.setAttribute('aria-label','Nghe từ ' + word.textContent.trim());
      speak.addEventListener('click',event => { event.stopPropagation(); window.speakVocabulary?.(word.textContent.trim()); });
      front.append(speak);
      if (meaning) back.append(meaning);
      if (definition) back.append(definition);
      if (example) back.append(example);
      inner.append(front,back);
      content.replaceWith(inner);
      preview.classList.add('u469-pageflip');
      preview.dataset.u469Prepared = 'true';
      preview.setAttribute('tabindex','0');
      preview.setAttribute('role','group');
      preview.setAttribute('aria-label','Thẻ xem trước. Chạm hoặc nhấn Enter để lật thẻ.');
      const flip = () => {
        const flipped = preview.classList.toggle('is-flipped');
        preview.setAttribute('aria-expanded',String(flipped));
        front.setAttribute('aria-hidden',String(flipped));
        back.setAttribute('aria-hidden',String(!flipped));
      };
      preview.addEventListener('click',event => { if (!event.target.closest('button,a,input')) flip(); });
      preview.addEventListener('keydown',event => { if ((event.key === 'Enter' || event.key === ' ') && event.target === preview) { event.preventDefault(); flip(); } });
      const measure = () => {
        const height = Math.max(112,front.scrollHeight || 0,back.scrollHeight || 0);
        const value = Math.ceil(height + 8) + 'px';
        if (inner.style.getPropertyValue('--u469-home-height') !== value) inner.style.setProperty('--u469-home-height',value);
      };
      if ('ResizeObserver' in window) {
        const observer = new ResizeObserver(() => requestAnimationFrame(measure));
        observer.observe(front); observer.observe(back); preview.__u469Observer = observer;
      }
      requestAnimationFrame(measure);
    });
    const reviewSummary = document.querySelector('#studyArea .review-summary');
    if (reviewSummary) {
      const micButtons = document.querySelectorAll('#studyArea button[onclick*="openQuickPronunciation"],#studyArea button[onclick*="startPronunciation"]');
      micButtons.forEach(button => button.remove());
      if (window.reviewRecallMode === 'meaning') document.querySelectorAll('#studyArea .review-summary .pron-inline-actions').forEach(actions => actions.remove());
    }
  }

  function prepareEntrance() {
    document.querySelectorAll('.setcard,.stat').forEach((element,index) => {
      element.classList.add('u216-entry');
      element.style.setProperty('--u216-index',String(Math.min(index,12)));
    });
  }
  function prepareDangerAndSlider() {
    document.querySelectorAll('#confirmDeleteSet').forEach(button => button.classList.add('u003-btn'));
    const field = document.getElementById('clearDataPhrase');
    const button = document.getElementById('confirmClearData');
    if (!field || !button) return;
    let slider = document.getElementById('clearDataSlide');
    if (!slider) {
      const box = document.createElement('div'); box.className = 'u462-slider';
      const label = document.createElement('label'); label.className = 'u462-slider-label'; label.htmlFor = 'clearDataSlide';
      label.innerHTML = '<span>Trượt sang phải để xác nhận xóa</span><span>Kéo hết cỡ</span>';
      slider = document.createElement('input');
      slider.id = 'clearDataSlide'; slider.className = 'u462-range'; slider.type = 'range'; slider.min = '0'; slider.max = '100'; slider.value = '0';
      slider.setAttribute('aria-label','Trượt sang phải để xác nhận xóa dữ liệu');
      box.append(label,slider);
      const actions = button.closest('.confirm-actions');
      (actions || button).before(box);
      const update = () => {
        const value = Number(slider.value) || 0;
        slider.style.setProperty('--u462-progress',value + '%');
        slider.setAttribute('aria-valuetext',value >= 100 ? 'Đã trượt hết cỡ' : value + ' phần trăm');
        button.disabled = field.value !== 'XOA DU LIEU' || value < 100;
      };
      slider.addEventListener('input',update);
      field.addEventListener('input',update);
      update();
    }
  }

  let dock = null;
  let rocket = null;
  function prepareFloatingNav() {
    if (!dock) {
      dock = document.createElement('div'); dock.className = 'u460-dock'; dock.hidden = true;
      const items = document.createElement('div'); items.className = 'u460-items'; items.hidden = true;
      for (const [label,destination] of [['Trang chủ','home'],['Thư viện','library'],['Tiến độ','progress']]) {
        const item = document.createElement('button'); item.type = 'button'; item.className = 'u460-item'; item.textContent = label;
        item.addEventListener('click',() => { window.nav?.(destination); items.hidden = true; trigger.setAttribute('aria-expanded','false'); });
        items.append(item);
      }
      const trigger = document.createElement('button'); trigger.type = 'button'; trigger.className = 'u460-trigger'; trigger.textContent = '⋯'; trigger.setAttribute('aria-label','Mở điều hướng nhanh'); trigger.setAttribute('aria-expanded','false');
      trigger.addEventListener('click',() => { items.hidden = !items.hidden; trigger.setAttribute('aria-expanded',String(!items.hidden)); });
      dock.append(items,trigger); document.body.append(dock);
    }
    if (!rocket) {
      rocket = document.createElement('button'); rocket.type = 'button'; rocket.className = 'u343-rocket'; rocket.textContent = '↑';
      rocket.setAttribute('aria-label','Về đầu trang');
      rocket.addEventListener('click',() => {
        document.querySelector('.content')?.scrollTo({top:0,behavior:reducedMotion.matches?'auto':'smooth'});
        window.scrollTo({top:0,behavior:reducedMotion.matches?'auto':'smooth'});
      });
      document.body.append(rocket);
    }
    const route = location.hash.replace(/^#/,'');
    const enabled = route === 'library' || route === 'progress';
    dock.hidden = !enabled;
    const scroller = document.querySelector('.content');
    const y = Math.max(window.scrollY || 0,scroller?.scrollTop || 0);
    rocket.hidden = !enabled || y < 320;
  }
  function refresh() {
    refreshQueued = false;
    wrapBeginReview(); wrapReviewSpeech(); wrapActiveRecallRender(); wrapStreakIgnition();
    wrapAsyncAction('saveSet','button[onclick*="saveSet("]');
    wrapAsyncAction('syncCloudNow','button[onclick*="syncCloudNow"]');
    wrapAsyncAction('saveSettings','button[onclick*="saveSettings"]');
    prepareSearch(); prepareAccount(); prepareSteppers(); prepareSwitchesAndButtons();
    prepareFlipCards(); prepareEntrance(); prepareDangerAndSlider(); prepareFloatingNav(); prepareStreakIgnition();
  }
  function scheduleRefresh() {
    if (refreshQueued) return;
    refreshQueued = true;
    requestAnimationFrame(refresh);
  }

  document.addEventListener('pointermove',event => {
    if (reducedMotion.matches || !matchMedia('(hover:hover) and (pointer:fine)').matches) return;
    const button = event.target.closest('.upeak-gravity');
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const x = (event.clientX - rect.left - rect.width / 2) / Math.max(1,rect.width / 2);
    const y = (event.clientY - rect.top - rect.height / 2) / Math.max(1,rect.height / 2);
    button.style.setProperty('--upeak-x',Math.max(-2,Math.min(2,x * 2)) + 'px');
    button.style.setProperty('--upeak-y',Math.max(-2,Math.min(2,y * 2)) + 'px');
  },{passive:true});
  document.addEventListener('pointerleave',event => {
    const button = event.target.closest?.('.upeak-gravity');
    if (button) { button.style.removeProperty('--upeak-x'); button.style.removeProperty('--upeak-y'); }
  },true);
  document.addEventListener('pointerdown',event => {
    const button = event.target.closest('.u458-orb');
    button?.classList.add('is-recording');
  });
  const releaseOrb = event => event.target.closest?.('.u458-orb')?.classList.remove('is-recording');
  document.addEventListener('pointerup',releaseOrb);
  document.addEventListener('pointercancel',releaseOrb);
  document.addEventListener('click',event => {
    const button = event.target.closest('.upeak-gravity');
    if (!button) return;
    button.classList.add('upeak-pressed');
    window.setTimeout(() => button.classList.remove('upeak-pressed'),160);
  },true);

  const baseMarkCard = window.markCard;
  if (typeof baseMarkCard === 'function' && !baseMarkCard.__undoWrapped) {
    const wrapped = function (known) {
      if (known !== false) return baseMarkCard.apply(this,arguments);
      let snapshot;
      try {
        snapshot = {
          state:JSON.parse(JSON.stringify(state)), page, activeSet, cardIndex, flipped,
          reviewQueue:JSON.parse(JSON.stringify(reviewQueue)), reviewCards:JSON.parse(JSON.stringify(reviewCards)),
          reviewRetryQueue:JSON.parse(JSON.stringify(reviewRetryQueue)), reviewTest:JSON.parse(JSON.stringify(reviewTest)),
          reviewTestCards:JSON.parse(JSON.stringify(reviewTestCards)), reviewCorrectKeys:[...reviewCorrectKeys],
          reviewCorrect, reviewTotal, reviewRoundTotal, reviewRequired
        };
      } catch (_) {}
      const result = baseMarkCard.apply(this,arguments);
      if (snapshot) window.toastUndo('Đã chuyển thẻ vào danh sách cần ôn lại.',() => {
        try {
          state = snapshot.state; page = snapshot.page; activeSet = snapshot.activeSet; cardIndex = snapshot.cardIndex; flipped = snapshot.flipped;
          reviewQueue = snapshot.reviewQueue; reviewCards = snapshot.reviewCards; reviewRetryQueue = snapshot.reviewRetryQueue;
          reviewTest = snapshot.reviewTest; reviewTestCards = snapshot.reviewTestCards; reviewCorrectKeys = snapshot.reviewCorrectKeys;
          reviewCorrect = snapshot.reviewCorrect; reviewTotal = snapshot.reviewTotal; reviewRoundTotal = snapshot.reviewRoundTotal; reviewRequired = snapshot.reviewRequired;
          save(); render();
        } catch (error) { window.toast('Không thể hoàn tác thao tác này.'); }
      });
      return result;
    };
    wrapped.__undoWrapped = true;
    window.markCard = wrapped;
  }

  document.addEventListener('click',event => {
    const removeButton = event.target.closest('.editcard > button.dots');
    if (!removeButton) return;
    const card = removeButton.closest('.editcard');
    const parent = card?.parentNode;
    if (!card || !parent) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const copy = card.cloneNode(true);
    const next = card.nextSibling;
    card.remove();
    window.toastUndo('Đã xóa thẻ khỏi bản nháp.',() => {
      if (!parent.isConnected) { window.toast('Bản chỉnh sửa đã đóng nên không thể hoàn tác.'); return; }
      parent.insertBefore(copy,next?.parentNode === parent ? next : null);
    });
  },true);

  const observer = new MutationObserver(scheduleRefresh);
  observer.observe(document.body,{subtree:true,childList:true});
  window.addEventListener('hashchange',scheduleRefresh);
  window.addEventListener('scroll',scheduleRefresh,{passive:true});
  document.querySelector('.content')?.addEventListener('scroll',scheduleRefresh,{passive:true});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',refresh,{once:true});
  refresh();
})();


/* UI Peak filled switch: save the animation preference and support thumb dragging. */
(() => {
  'use strict';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function preferenceEnabled() {
    try { return typeof state === 'undefined' || state.settings?.animationsEnabled !== false; }
    catch (_) { return true; }
  }

  function applyAnimationPreference() {
    document.body.classList.toggle('animations-off',!preferenceEnabled() || reducedMotion.matches);
  }

  window.setAnimationsEnabled = function (enabled) {
    const next = !!enabled;
    try {
      state.settings = state.settings || {};
      state.settings.animationsEnabled = next;
      save();
    } catch (_) {}
    const input = document.querySelector('.ui-switch__input[name="animations"]');
    if (input) input.checked = next;
    applyAnimationPreference();
    window.toast?.(next ? 'Hoạt ảnh đã bật.' : 'Hoạt ảnh đã tắt.');
  };

  function prepareAnimationSwitch() {
    applyAnimationPreference();
    const label = document.querySelector('.settings-animation-panel .ui-switch');
    const input = label?.querySelector('.ui-switch__input');
    const track = label?.querySelector('.ui-switch__track');
    const thumb = label?.querySelector('.ui-switch__thumb');
    if (!label || !input || !track || !thumb || label.dataset.dragReady === 'true') return;
    label.dataset.dragReady = 'true';

    track.addEventListener('pointerdown',event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      const rect = track.getBoundingClientRect();
      const max = Math.max(0,track.clientWidth - thumb.offsetWidth - 4);
      const setThumb = clientX => {
        const value = Math.max(0,Math.min(max,clientX - rect.left - thumb.offsetWidth / 2));
        label.style.setProperty('--ui-switch-thumb-x',value + 'px');
      };
      const finish = clientX => {
        if (typeof clientX === 'number') {
          setThumb(clientX);
          input.checked = (clientX - rect.left) >= rect.width / 2;
          input.dispatchEvent(new Event('change',{bubbles:true}));
        }
        label.classList.remove('is-dragging');
        label.style.removeProperty('--ui-switch-thumb-x');
        track.removeEventListener('pointermove',move);
        track.removeEventListener('pointerup',up);
        track.removeEventListener('pointercancel',cancel);
      };
      const move = moveEvent => {
        label.classList.add('is-dragging');
        setThumb(moveEvent.clientX);
      };
      const up = upEvent => finish(upEvent.clientX);
      const cancel = () => finish();
      label.classList.add('is-dragging');
      setThumb(event.clientX);
      try { track.setPointerCapture(event.pointerId); } catch (_) {}
      track.addEventListener('pointermove',move);
      track.addEventListener('pointerup',up);
      track.addEventListener('pointercancel',cancel);
    });
  }

  reducedMotion.addEventListener?.('change',applyAnimationPreference);
  const observer = new MutationObserver(prepareAnimationSwitch);
  observer.observe(document.body,{subtree:true,childList:true});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',prepareAnimationSwitch,{once:true});
  prepareAnimationSwitch();
})();
