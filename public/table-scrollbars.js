(() => {
  const dashboard = document.getElementById('dashboard');
  if (!dashboard) return;

  const selector = '.pc04-table, .pc04-release-table, .fin01-scroll:not(.fin01-queue), .fin05-scroll, #pc01Users, .b24a-table, .b3-table, #b25List';
  const viewports = new Map();
  let nextId = 0;
  let pendingFrame = 0;

  function positionNestedBars() {
    pendingFrame = 0;
    for (const {bar, outer} of viewports.values()) {
      if (!outer || bar.hidden) continue;
      const {viewport, bar: outerBar} = outer;
      const scrollportBottom = viewport.getBoundingClientRect().top + viewport.clientTop + viewport.clientHeight;
      const availableBottom = outerBar.hidden ? window.innerHeight : Math.min(window.innerHeight, outerBar.getBoundingClientRect().top);
      bar.style.bottom = Math.max(0, scrollportBottom - availableBottom) + 'px';
    }
  }

  function scheduleNestedBars() {
    if (!pendingFrame) pendingFrame = requestAnimationFrame(positionNestedBars);
  }

  function mount(viewport, table) {
    const frame = document.createElement('div');
    const bar = document.createElement('div');
    const slider = document.createElement('input');
    const outer = viewports.get(viewport.parentElement.closest(selector));
    frame.className = 'sticky-table-frame';
    bar.className = 'sticky-table-bar';
    bar.hidden = true;
    slider.type = 'range';
    slider.min = '0';
    slider.max = '0';
    slider.step = 'any';
    slider.setAttribute('aria-label', 'Rolagem horizontal · ' + (viewport.getAttribute('aria-label') || 'Tabela'));
    if (!viewport.id) viewport.id = 'stickyTableViewport' + ++nextId;
    slider.setAttribute('aria-controls', viewport.id);

    viewport.classList.add('sticky-table-viewport');
    viewport.before(frame);
    frame.append(viewport, bar);
    bar.append(slider);

    const sync = () => { slider.value = String(viewport.scrollLeft); };
    viewport.addEventListener('scroll', sync, {passive: true});
    slider.addEventListener('input', () => { viewport.scrollLeft = slider.valueAsNumber; });

    const state = {table, viewport, frame, bar, outer, sync};
    state.observer = new ResizeObserver(() => {
      const width = viewport.clientWidth;
      const overflow = viewport.scrollWidth - width;
      bar.hidden = !state.table || width === 0 || overflow <= 0;
      if (!bar.hidden) {
        const borderBottom = parseFloat(getComputedStyle(viewport).borderBottomWidth);
        const nativeHeight = Math.max(0, viewport.offsetHeight - viewport.clientHeight - viewport.clientTop - borderBottom);
        frame.style.setProperty('--native-horizontal-scrollbar-height', nativeHeight + 'px');
        slider.style.setProperty('--sticky-table-thumb-width', 100 * width / viewport.scrollWidth + '%');
        slider.max = String(overflow);
        sync();
      }
      scheduleNestedBars();
    });
    state.observer.observe(viewport);
    state.observer.observe(table);
    viewports.set(viewport, state);
  }

  function updateTables() {
    for (const [viewport, state] of viewports) {
      if (dashboard.contains(viewport)) continue;
      state.observer.disconnect();
      viewport.removeEventListener('scroll', state.sync);
      if (viewport.parentElement === state.frame) state.frame.replaceWith(viewport);
      viewport.classList.remove('sticky-table-viewport');
      viewports.delete(viewport);
    }
    for (const viewport of dashboard.querySelectorAll(selector)) {
      const table = viewport.querySelector(':scope > table');
      const state = viewports.get(viewport);
      if (!state) {
        if (table) mount(viewport, table);
      } else if (state.table !== table) {
        if (state.table) state.observer.unobserve(state.table);
        state.table = table;
        if (table) state.observer.observe(table);
        else state.bar.hidden = true;
      }
    }
    scheduleNestedBars();
  }

  window.addEventListener('scroll', scheduleNestedBars, {capture: true, passive: true});
  window.addEventListener('resize', scheduleNestedBars);
  new MutationObserver(updateTables).observe(dashboard, {childList: true, subtree: true});
  updateTables();
})();
