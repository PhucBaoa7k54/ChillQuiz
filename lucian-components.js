/* Lucian UX/UI Prompts #003, #040, #408, #429, #449, #470 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/ */
(() => {
  'use strict';
  if (window.__chillLibraryComponents) return;
  window.__chillLibraryComponents = true;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clone = value => JSON.parse(JSON.stringify(value));
  const delay = ms => new Promise(resolve => window.setTimeout(resolve, ms));
  const normalize = value => String(value || '').toLocaleLowerCase('vi-VN')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim();
  let pageSize = 12;
  let currentPage = 1;
  let filterSignature = '';
  let searchRows = [];
  let searchActive = -1;
  let undoState = null;
  let undoFrame = 0;
  let undoLast = 0;
  let undoPaused = false;
  const undoLife = 5000;
  const ringLength = 2 * Math.PI * 10;
  const originalConfirmDeleteSet = window.confirmDeleteSet;

  function appToast(message) {
    if (typeof window.toast === 'function') window.toast(message);
  }

  function ensureDeletePreview() {
    const button = document.getElementById('confirmDeleteSet');
    if (!button) return;
    const modal = button.closest('.modal');
    if (!modal) return;
    modal.classList.add('u003-modal');
    if (!modal.querySelector('.u003-file')) {
      const sid = button.getAttribute('onclick')?.match(/confirmDeleteSet\((.*)\)/)?.[1];
      let set;
      try { set = sid ? setObj(JSON.parse(sid)) : null; } catch (_) {}
      const card = modal.querySelector('.confirm-copy');
      const preview = document.createElement('div');
      preview.className = 'u003-file';
      const icon = document.createElement('span');
      icon.className = 'u003-ic';
      icon.setAttribute('aria-hidden', 'true');
      const copy = document.createElement('span');
      const title = document.createElement('b');
      title.textContent = set?.title || 'Bộ thẻ';
      const detail = document.createElement('small');
      detail.textContent = (set?.cards?.length || 0) + ' thẻ · ' + (set?.folder || 'Chưa phân loại');
      copy.append(title, detail);
      preview.append(icon, copy);
      if (card) card.before(preview);
      else modal.querySelector('.modalhead')?.after(preview);
    }
    button.setAttribute('aria-label', 'Nhấn giữ 1,2 giây để xóa bộ thẻ');
    button.title = 'Nhấn giữ 1,2 giây để xác nhận xóa';
    if (button.textContent.trim() === 'Xác nhận xóa') button.textContent = 'Giữ để xóa';
    const hint = document.getElementById('ux003HoldHint');
    if (hint) hint.textContent = 'Giữ nút trong 1,2 giây để xác nhận xóa bộ thẻ.';
  }
  const deleteObserver = new MutationObserver(ensureDeletePreview);
  deleteObserver.observe(document.getElementById('modalroot') || document.body, { subtree: true, childList: true });
  ensureDeletePreview();

  function ensureUndoPill() {
    let root = document.querySelector('.u470-root');
    if (root) return root;
    root = document.createElement('div');
    root.className = 'u470 u470-root';
    root.innerHTML = '<button type="button" class="u470-undo" tabindex="-1" aria-hidden="true"><span class="u470-rg" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="bg" cx="12" cy="12" r="10"></circle><circle class="fg" cx="12" cy="12" r="10"></circle></svg><b>5</b></span><span>Hoàn tác</span><svg class="u470-ar" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 3.5 2 6l2.5 2.5"></path><path d="M2.5 6h7a4 4 0 0 1 0 8H7"></path></svg></button><p class="u470-live" role="status"></p>';
    document.body.append(root);
    const button = root.querySelector('.u470-undo');
    button.addEventListener('click', restoreDeletedSet);
    button.addEventListener('pointerenter', () => { undoPaused = true; });
    button.addEventListener('pointerleave', () => { undoPaused = false; undoLast = performance.now(); });
    button.addEventListener('focus', () => { undoPaused = true; });
    button.addEventListener('blur', () => { undoPaused = false; undoLast = performance.now(); });
    return root;
  }

  function hideUndoPill() {
    const root = document.querySelector('.u470-root');
    const button = root?.querySelector('.u470-undo');
    if (undoFrame) cancelAnimationFrame(undoFrame);
    undoFrame = 0;
    undoState = null;
    if (button) {
      button.classList.remove('is-on');
      button.tabIndex = -1;
      button.setAttribute('aria-hidden', 'true');
    }
    undoPaused = false;
  }

  function finishUndoWindow() {
    hideUndoPill();
  }

  function tickUndo(now) {
    undoFrame = 0;
    if (!undoState) return;
    if (!undoPaused) undoState.left -= Math.min(100, Math.max(0, now - undoLast));
    undoLast = now;
    const fraction = Math.max(0, undoState.left / undoLife);
    const root = ensureUndoPill();
    const button = root.querySelector('.u470-undo');
    const circle = root.querySelector('.u470-rg .fg');
    const number = root.querySelector('.u470-rg b');
    const seconds = Math.max(1, Math.ceil(undoState.left / 1000));
    circle.style.strokeDasharray = (ringLength * fraction).toFixed(2) + ' ' + ringLength.toFixed(2);
    number.textContent = String(seconds);
    button.setAttribute('aria-label', 'Hoàn tác xóa “' + undoState.set.title + '”, còn ' + seconds + ' giây');
    if (undoState.left <= 0) { finishUndoWindow(); return; }
    undoFrame = requestAnimationFrame(tickUndo);
  }

  function showUndo(snapshot, focus) {
    hideUndoPill();
    undoState = { ...snapshot, left: undoLife };
    undoPaused = false;
    undoLast = performance.now();
    const root = ensureUndoPill();
    const button = root.querySelector('.u470-undo');
    const circle = root.querySelector('.u470-rg .fg');
    circle.style.strokeDasharray = ringLength.toFixed(2) + ' ' + ringLength.toFixed(2);
    root.classList.add('is-on');
    button.classList.add('is-on');
    button.tabIndex = 0;
    button.removeAttribute('aria-hidden');
    root.querySelector('.u470-live').textContent = 'Đã xóa ' + snapshot.set.title + '. Có thể hoàn tác trong 5 giây.';
    if (focus) button.focus({ preventScroll: true });
    undoFrame = requestAnimationFrame(tickUndo);
  }

  function removeSetData(sid) {
    const progress = {};
    for (const [key, value] of Object.entries(state.progress || {})) if (key.startsWith(sid + ':')) progress[key] = clone(value);
    return {
      set: clone(state.sets.find(item => item.id === sid)),
      index: state.sets.findIndex(item => item.id === sid),
      progress,
      favorites: (state.favorites || []).filter(key => key.startsWith(sid + ':')).slice(),
      activity: (state.activity || []).filter(item => item.sid === sid).map(clone),
      matchRecords: (state.matchRecords || []).filter(item => item.sid === sid).map(clone),
      published: !!(typeof publishedDeckIds !== 'undefined' && publishedDeckIds.has(sid))
    };
  }

  async function restoreDeletedSet() {
    const snapshot = undoState;
    if (!snapshot) return;
    hideUndoPill();
    const previous = clone(state);
    const previousStorage = localStorage.getItem('mpqz-v1');
    const sid = snapshot.set.id;
    try {
      const next = clone(state);
      next.sets = next.sets || [];
      if (!next.sets.some(item => item.id === sid)) {
        const index = Math.max(0, Math.min(snapshot.index, next.sets.length));
        next.sets.splice(index, 0, clone(snapshot.set));
      }
      next.progress = next.progress || {};
      for (const key of Object.keys(next.progress)) if (key.startsWith(sid + ':')) delete next.progress[key];
      Object.assign(next.progress, clone(snapshot.progress));
      next.favorites = (next.favorites || []).filter(key => !key.startsWith(sid + ':')).concat(snapshot.favorites);
      next.activity = (next.activity || []).filter(item => item.sid !== sid).concat(clone(snapshot.activity));
      next.matchRecords = (next.matchRecords || []).filter(item => item.sid !== sid).concat(clone(snapshot.matchRecords));
      state = next;
      save();
    } catch (error) {
      state = previous;
      try { if (previousStorage === null) localStorage.removeItem('mpqz-v1'); else localStorage.setItem('mpqz-v1', previousStorage); } catch (_) {}
      appToast('Không thể khôi phục bộ thẻ trên thiết bị này.');
      return;
    }
    render();
    if (snapshot.published) {
      try {
        const restored = await upsertSharedDeck(snapshot.set, true);
        if (restored && window.publishedDeckIds) publishedDeckIds.add(sid);
        if (!restored) appToast('Đã khôi phục bộ thẻ trên thiết bị; chưa khôi phục được bản chia sẻ.');
        else appToast('Đã khôi phục bộ thẻ và bản chia sẻ.');
      } catch (_) {
        appToast('Đã khôi phục bộ thẻ trên thiết bị; bản chia sẻ chưa đồng bộ.');
      }
    } else appToast('Đã khôi phục bộ thẻ “' + snapshot.set.title + '”.');
  }

  if (typeof originalConfirmDeleteSet === 'function') {
    window.confirmDeleteSet = async function (sid) {
      const set = state.sets.find(item => item.id === sid && !item._shared);
      if (!set) return;
      const focusUndo = document.activeElement?.id === 'confirmDeleteSet';
      if (undoState) finishUndoWindow();
      const snapshot = removeSetData(sid);
      window.closeModal?.();
      const row = Array.from(document.querySelectorAll('#sets .setcard')).find(card => card.dataset.setId === String(sid));
      if (row && !reducedMotion.matches && !document.body.classList.contains('animations-off')) {
        row.classList.add('u470-removing');
        await delay(420);
      }
      await originalConfirmDeleteSet(sid);
      if (state.sets.some(item => item.id === sid)) {
        row?.classList.remove('u470-removing');
        return;
      }
      showUndo(snapshot, focusUndo);
    };
  }

  function setupSearch() {
    const input = document.getElementById('globalSearch');
    const box = input?.closest('.searchbox');
    if (!input || !box || box.dataset.u429Ready === 'true') return;
    box.dataset.u429Ready = 'true';
    box.classList.add('u429', 'u429-f');
    input.classList.add('u429-in');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', 'chillSearchList');
    input.setAttribute('placeholder', 'Tìm bộ thẻ hoặc từ vựng…');
    if (!box.querySelector('.u429-search-icon')) {
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.classList.add('u429-search-icon');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = '<circle cx="11" cy="11" r="6.5"></circle><path d="m20 20-4.2-4.2"></path>';
      box.insertBefore(icon, input);
    }
    const command = box.querySelector('.u471-command');
    if (command) command.classList.add('u429-kb');
    let dropdown = box.querySelector('.u429-dd');
    if (!dropdown) {
      dropdown = document.createElement('div');
      dropdown.className = 'u429-dd';
      dropdown.innerHTML = '<i class="u429-pill" aria-hidden="true"></i><div class="u429-lb" id="chillSearchList" role="listbox"></div>';
      box.append(dropdown);
      const live = document.createElement('span');
      live.className = 'u429-live';
      live.setAttribute('role', 'status');
      box.append(live);
    }
    const listbox = dropdown.querySelector('.u429-lb');
    const pill = dropdown.querySelector('.u429-pill');
    const live = box.querySelector('.u429-live');

    function close(open) {
      box.classList.toggle('is-open', !!open);
      input.setAttribute('aria-expanded', String(!!open));
      if (!open) input.removeAttribute('aria-activedescendant');
    }
    function highlight(container, label, query) {
      const text = String(label || '');
      const start = normalize(text).indexOf(normalize(query));
      if (start < 0 || !query) { container.textContent = text; return; }
      container.append(document.createTextNode(text.slice(0, start)));
      const mark = document.createElement('mark');
      mark.textContent = text.slice(start, start + query.length);
      container.append(mark, document.createTextNode(text.slice(start + query.length)));
    }
    function suggestions(query) {
      const q = normalize(query);
      if (!q) return [];
      const results = [];
      const sets = (state.sets || []).slice();
      for (const set of sets) {
        const titleMatch = normalize(set.title).includes(q) || normalize(set.description).includes(q) || normalize(set.folder).includes(q);
        if (titleMatch) results.push({ kind:'set', title:set.title, value:set.title, meta:(set.cards?.length || 0) + ' thẻ · ' + (set.folder || 'Bộ thẻ'), setId:set.id, score:normalize(set.title).startsWith(q) ? 0 : 1 });
        for (const card of (set.cards || [])) {
          if (normalize(card.term).includes(q) || normalize(card.meaning).includes(q) || normalize(card.definition).includes(q)) {
            results.push({ kind:'word', title:card.term, value:card.term, meta:set.title + ' · ' + (card.meaning || 'Từ vựng'), setId:set.id, score:normalize(card.term).startsWith(q) ? 0 : 2 });
          }
        }
      }
      const unique = new Set();
      return results.sort((a,b)=>a.score-b.score).filter(item => {
        const key = item.kind + '|' + normalize(item.title) + '|' + item.setId;
        if (unique.has(key)) return false;
        unique.add(key);
        return true;
      }).slice(0,4);
    }
    function paint(jump) {
      Array.from(listbox.querySelectorAll('.u429-o')).forEach((option,index) => option.setAttribute('aria-selected', String(index === searchActive)));
      if (jump) { pill.style.transition = 'none'; void pill.offsetWidth; }
      pill.style.setProperty('--py', (Math.max(0, searchActive) * 40) + 'px');
      pill.style.setProperty('--po', searchActive >= 0 ? '1' : '0');
      if (jump) { void pill.offsetWidth; pill.style.transition = ''; }
      if (searchActive >= 0 && searchRows[searchActive]) input.setAttribute('aria-activedescendant', searchRows[searchActive].id);
      else input.removeAttribute('aria-activedescendant');
    }
    function renderSuggestions() {
      const query = input.value.trim();
      if (!query) { searchRows = []; searchActive = -1; listbox.replaceChildren(); close(false); live.textContent = ''; return; }
      searchRows = suggestions(query);
      listbox.replaceChildren();
      listbox.setAttribute('aria-label', 'Gợi ý bộ thẻ và từ vựng');
      if (!searchRows.length) {
        const none = document.createElement('div');
        none.className = 'u429-no';
        none.textContent = 'Không tìm thấy bộ thẻ hoặc từ phù hợp.';
        listbox.append(none);
        searchActive = -1;
        close(true);
        live.textContent = 'Không có kết quả.';
        return;
      }
      searchRows.forEach((item,index) => {
        const option = document.createElement('div');
        option.className = 'u429-o';
        option.id = 'chill-search-option-' + index;
        option.setAttribute('role','option');
        option.setAttribute('aria-selected','false');
        option.style.setProperty('--i', String(index));
        const icon = document.createElement('span');
        icon.className = 'u429-ic';
        icon.setAttribute('aria-hidden','true');
        icon.textContent = item.kind === 'set' ? '▤' : 'Aa';
        const title = document.createElement('span');
        title.className = 'u429-t';
        highlight(title, item.title, query);
        const meta = document.createElement('span');
        meta.className = 'u429-m';
        meta.textContent = item.meta;
        const enter = document.createElement('span');
        enter.className = 'u429-en';
        enter.setAttribute('aria-hidden','true');
        enter.textContent = '↵';
        option.append(icon,title,meta,enter);
        listbox.append(option);
      });
      searchActive = 0;
      close(true);
      paint(true);
      live.textContent = searchRows.length + ' gợi ý.';
    }
    function choose(index) {
      const item = searchRows[index];
      if (!item) return;
      input.value = item.value;
      close(false);
      live.textContent = item.title;
      window.nav?.('library');
      const filter = document.getElementById('setSearch');
      if (filter) {
        filter.value = item.value;
        window.drawSets?.();
      }
    }

    input.addEventListener('input', renderSuggestions);
    input.addEventListener('focus', () => { if (input.value.trim()) renderSuggestions(); });
    input.addEventListener('click', () => { if (input.value.trim() && !box.classList.contains('is-open')) renderSuggestions(); });
    document.addEventListener('keydown', event => {
      if (event.target !== input || !box.classList.contains('is-open')) return;
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && searchRows.length) {
        event.preventDefault(); event.stopImmediatePropagation();
        searchActive = (searchActive + (event.key === 'ArrowDown' ? 1 : -1) + searchRows.length) % searchRows.length;
        paint(false);
      } else if (event.key === 'Enter' && searchActive >= 0) {
        event.preventDefault(); event.stopImmediatePropagation();
        choose(searchActive);
      } else if (event.key === 'Escape') {
        event.preventDefault(); event.stopImmediatePropagation();
        close(false);
      }
    }, true);
    document.addEventListener('keydown', event => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      input.focus({ preventScroll:true });
      input.select();
    }, true);
    dropdown.addEventListener('mousedown', event => event.preventDefault());
    listbox.addEventListener('pointermove', event => {
      const option = event.target.closest('.u429-o');
      if (!option) return;
      const index = Array.from(listbox.querySelectorAll('.u429-o')).indexOf(option);
      if (index !== searchActive) { searchActive = index; paint(false); }
    });
    listbox.addEventListener('click', event => {
      const option = event.target.closest('.u429-o');
      if (option) choose(Array.from(listbox.querySelectorAll('.u429-o')).indexOf(option));
    });
    document.addEventListener('pointerdown', event => {
      if (!box.contains(event.target)) close(false);
    }, true);
    box.addEventListener('focusout', event => {
      if (event.relatedTarget && !box.contains(event.relatedTarget)) close(false);
    });
  }

  function paginationWindow(current,total) {
    if (total <= 7) return Array.from({length:total},(_,index)=>index+1);
    let values;
    if (total <= 7) values=Array.from({length:total},(_,index)=>index+1);
    else if (current <= 4) values=[1,2,3,4,5,'',total];
    else if (current >= total - 3) values=[1,'',total-4,total-3,total-2,total-1,total];
    else values=[1,'',current-1,current,current+1,'',total];
    while(values.length<7) values.push('');
    return values;
  }
  function renderPagination(root,total) {
    document.querySelector('.u449-pagination')?.remove();
    if (total <= 1) return;
    const host = document.createElement('div');
    host.className = 'u449 u449-pagination';
    host.innerHTML = '<nav class="u449-nav" aria-label="Trang thư viện"><button type="button" class="u449-ar u449-pv" aria-label="Trang trước"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5"></path></svg></button><div class="u449-sl"><span class="u449-pill" aria-hidden="true"></span></div><button type="button" class="u449-ar u449-nx" aria-label="Trang sau"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"></path></svg></button></nav><p class="u449-live" role="status"></p>';
    const slots = [];
    const strip = host.querySelector('.u449-sl');
    for (let i=0;i<7;i++) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'u449-n';
      button.innerHTML = '<span></span>';
      strip.append(button);
      slots.push(button);
    }
    const pill = host.querySelector('.u449-pill');
    const previous = host.querySelector('.u449-pv');
    const next = host.querySelector('.u449-nx');
    function paint(back) {
      const values = paginationWindow(currentPage,total);
      values.forEach((value,index) => {
        const button = slots[index];
        const old = button.getAttribute('data-v');
        button.classList.toggle('is-dots', value === '');
        button.disabled = value === '';
        if (value === '') {
          button.setAttribute('aria-hidden','true');
          button.tabIndex = -1;
          button.removeAttribute('aria-label');
        } else {
          button.removeAttribute('aria-hidden');
          button.tabIndex = 0;
          button.setAttribute('aria-label','Trang ' + value);
        }
        if (value === currentPage) button.setAttribute('aria-current','page');
        else button.removeAttribute('aria-current');
        if (old === String(value)) return;
        button.setAttribute('data-v',value);
        const text = value === '' ? '…' : String(value);
        if (old === null) { button.firstElementChild.textContent=text; return; }
        button.querySelectorAll('.is-out').forEach(node=>node.remove());
        const current = button.querySelector('span');
        const incoming = document.createElement('span');
        incoming.textContent=text;
        incoming.className='is-in';
        button.classList.toggle('is-back',!!back);
        current.className='is-out';
        button.append(incoming);
        window.setTimeout(()=>{if(current.isConnected)current.remove()},320);
      });
      const activeSlot=values.indexOf(currentPage);
      pill.style.setProperty('--x',(activeSlot*34)+'px');
      previous.disabled=currentPage===1;
      next.disabled=currentPage===total;
    }
    function go(value) {
      const target=Math.max(1,Math.min(total,value));
      if(target===currentPage)return;
      const back=target<currentPage;
      currentPage=target;
      pill.classList.remove('is-sq');
      void pill.offsetWidth;
      pill.classList.add('is-sq');
      paint(back);
      host.querySelector('.u449-live').textContent='Trang '+currentPage+' trên '+total;
      drawPagedSets();
    }
    slots.forEach(button=>button.addEventListener('click',()=>{const value=button.getAttribute('data-v');if(value)go(Number(value))}));
    previous.addEventListener('click',()=>go(currentPage-1));
    next.addEventListener('click',()=>go(currentPage+1));
    paint(false);
    root.after(host);
  }

  function drawPagedSets() {
    const root = document.getElementById('sets');
    if (!root || typeof state === 'undefined') return;
    const query = normalize(document.getElementById('setSearch')?.value || '');
    const folder = document.getElementById('folderFilter')?.value || '';
    const sort = document.getElementById('sortSets')?.value || 'recent';
    const view = document.getElementById('viewType')?.value || 'grid';
    const signature = [query,folder,sort,view].join('|');
    if (signature !== filterSignature) { filterSignature=signature; currentPage=1; }
    let records=(state.sets||[]).filter(set=>{
      const folderMatch=folder==='__shared__'?!!set._shared:folder?(!set._shared&&set.folder===folder):true;
      return folderMatch&&(!query||normalize(set.title).includes(query)||normalize(set.description).includes(query)||
        (set.cards||[]).some(card=>normalize(card.term).includes(query)||normalize(card.meaning).includes(query)||normalize(card.definition).includes(query)));
    });
    records.sort((a,b)=>sort==='alpha'?a.title.localeCompare(b.title):sort==='created'?(b.created||'').localeCompare(a.created||''):(b.lastStudied||b.created||'').localeCompare(a.lastStudied||a.created||''));
    root.className=view==='list'?'':'setgrid';
    const pages=Math.max(1,Math.ceil(records.length/pageSize));
    currentPage=Math.min(currentPage,pages);
    const visible=records.slice((currentPage-1)*pageSize,currentPage*pageSize);
    root.innerHTML=visible.map(setCard).join('')||empty('Chưa có bộ thẻ','Bộ thẻ đã chia sẻ sẽ xuất hiện ở đây sau khi bạn đăng nhập.');
    renderPagination(root,pages);
  }

  function createHelpPanel() {
    const modal=document.getElementById('modalroot');
    if(!modal)return;
    modal.innerHTML='<div class="overlay" onclick="if(event.target===this)closeModal()"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="quickHelpTitle"><div class="modalhead"><h2 id="quickHelpTitle">Trợ giúp Chill English</h2><button type="button" class="close" aria-label="Đóng" onclick="closeModal()">×</button></div><p class="confirm-copy">Tìm bộ thẻ bằng thanh tìm kiếm hoặc nhấn Ctrl K. Trong thư viện, mở bộ thẻ để học, ôn tập hoặc kiểm tra.</p><p class="confirm-copy">Bạn có thể sao lưu dữ liệu trong Cài đặt. Nếu cần hỗ trợ tài khoản, hãy mở mục Đồng bộ và dữ liệu.</p><div class="confirm-actions"><button type="button" class="btn" onclick="closeModal()">Đã hiểu</button></div></section></div>';
    window.setTimeout(()=>document.getElementById('quickHelpTitle')?.closest('.modal')?.querySelector('.btn')?.focus(),0);
  }

  function prepareAccountMenu() {
    const menu=document.getElementById('accountDropdown');
    if(!menu || !menu.querySelector('button[role="menuitem"]'))return;
    const connected=!!menu.querySelector('button[onclick*="signOutSync"]');
    if(!connected)return;
    if(!menu.querySelector('[data-u408-action="profile"]')){
      const profile=document.createElement('button');
      profile.type='button'; profile.className='u408-it'; profile.setAttribute('role','menuitem');
      profile.dataset.u408Action='profile'; profile.style.setProperty('--u408-index','1');
      profile.textContent='👤 Hồ sơ';
      profile.addEventListener('click',()=>{
        window.setAccountMenu?.(false);
        window.nav?.('settings');
        window.setTimeout(()=>document.getElementById('syncSettingsSummary')?.scrollIntoView({behavior:reducedMotion.matches?'auto':'smooth',block:'center'}),80);
      });
      const settings=Array.from(menu.querySelectorAll('button')).find(button=>button.textContent.includes('Cài đặt'));
      if(settings) settings.before(profile); else menu.append(profile);
    }
    if(!menu.querySelector('[data-u408-action="help"]')){
      const help=document.createElement('button');
      help.type='button'; help.className='u408-it u408-help'; help.setAttribute('role','menuitem');
      help.dataset.u408Action='help'; help.style.setProperty('--u408-index','3'); help.textContent='? Trợ giúp';
      help.addEventListener('click',()=>{window.setAccountMenu?.(false);createHelpPanel()});
      const logout=Array.from(menu.querySelectorAll('button')).find(button=>button.getAttribute('onclick')?.includes('signOutSync'));
      if(logout){logout.before(help);logout.classList.add('u408-logout');logout.style.setProperty('--u408-index','5')}
      else menu.append(help);
    }
    Array.from(menu.querySelectorAll('button[role="menuitem"]')).forEach((button,index)=>{
      if(!button.style.getPropertyValue('--u408-index'))button.style.setProperty('--u408-index',String(index+1));
    });
  }
  const accountObserver=new MutationObserver(prepareAccountMenu);
  accountObserver.observe(document.getElementById('syncAccountControl')||document.body,{subtree:true,childList:true});
  prepareAccountMenu();

  function setupRail() {
    const sidebar=document.getElementById('appSidebar');
    const main=document.getElementById('view');
    if(!sidebar||!main||sidebar.dataset.u040Ready==='true')return;
    sidebar.dataset.u040Ready='true';
    sidebar.classList.add('u040','u040-rail');
    main.classList.add('u040-main');
    const navItems=Array.from(sidebar.querySelectorAll('.nav[data-page]'));
    navItems.forEach(button=>{
      if(button.querySelector('.u040-label'))return;
      const label=button.textContent.trim();
      const icon=button.querySelector('svg.ico');
      Array.from(button.childNodes).forEach(node=>{if(node!==icon)node.remove()});
      const text=document.createElement('span');
      text.className='u040-label'; text.textContent=label;
      button.append(text);
      button.dataset.u040Label=label;
      button.setAttribute('aria-label',label);
      button.title=label;
    });
    if(!sidebar.querySelector('.u040-pill')){
      const pill=document.createElement('i');pill.className='u040-pill';pill.setAttribute('aria-hidden','true');sidebar.prepend(pill);
    }
    let toggle=sidebar.querySelector('.u040-toggle');
    if(!toggle){
      toggle=document.createElement('button');
      toggle.type='button';toggle.className='u040-toggle';toggle.setAttribute('aria-label','Mở rộng thanh điều hướng');toggle.setAttribute('aria-expanded','false');
      toggle.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"></path></svg><span>Mở rộng</span>';
      sidebar.append(toggle);
    }
    let pinned=localStorage.getItem('chill-u040-expanded')==='1';
    let hovered=false;
    function sync() {
      const desktop=window.matchMedia('(min-width:60.001rem)').matches;
      if(!desktop){main.classList.remove('is-expanded');sidebar.classList.remove('is-open');toggle.setAttribute('aria-expanded','false');return}
      const open=pinned||hovered;
      sidebar.classList.toggle('is-open',open);
      main.classList.toggle('is-expanded',open);
      toggle.setAttribute('aria-expanded',String(open));
      toggle.setAttribute('aria-label',open?'Thu gọn thanh điều hướng':'Mở rộng thanh điều hướng');
      const label=toggle.querySelector('span');if(label)label.textContent=open?'Thu gọn':'Mở rộng';
      const active=sidebar.querySelector('.nav.active')||sidebar.querySelector('.nav[data-page="'+(location.hash.slice(1)||'home')+'"]');
      const pill=sidebar.querySelector('.u040-pill');
      if(active&&pill){
        const box=active.getBoundingClientRect(),side=sidebar.getBoundingClientRect();
        pill.style.setProperty('--u040-y',(box.top-side.top+sidebar.scrollTop)+'px');
      }
    }
    toggle.addEventListener('click',()=>{
      pinned=!pinned;
      localStorage.setItem('chill-u040-expanded',pinned?'1':'0');
      sync();
    });
    sidebar.addEventListener('pointerenter',()=>{hovered=true;sync()});
    sidebar.addEventListener('pointerleave',()=>{hovered=false;sync()});
    sidebar.addEventListener('focusin',()=>{hovered=true;sync()});
    sidebar.addEventListener('focusout',event=>{if(!sidebar.contains(event.relatedTarget)){hovered=false;sync()}});
    sidebar.addEventListener('scroll',sync,{passive:true});
    const navObserver=new MutationObserver(sync);
    navObserver.observe(sidebar,{subtree:true,attributes:true,attributeFilter:['class']});
    window.addEventListener('resize',sync,{passive:true});
    sync();
  }

  function setupPaginationAndSearch() {
    if (typeof window.drawSets === 'function') window.drawSets=drawPagedSets;
    setupSearch();
    if (typeof page !== 'undefined' && page === 'library') drawPagedSets();
  }

  setupRail();
  setupPaginationAndSearch();
  if (typeof page === 'undefined' || page !== 'library') document.querySelector('.u449-pagination')?.remove();
  window.addEventListener('hashchange',()=>{if(location.hash==='#library')window.setTimeout(()=>drawPagedSets(),0)});
})();