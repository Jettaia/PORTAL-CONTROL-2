(() => {
  const $ = id => document.getElementById(id);
  if (!document.body.hasAttribute('data-clientes-local')) return;

  const page = $('clientesPage');
  const search = $('clientesSearch');
  const form = $('clientesForm');
  const name = $('clientesName');
  const newClient = $('clientesNew');
  const dialog = $('clientesDepotDialog');
  const linkForm = $('clientesLinkForm');
  const linkSearch = $('clientesLinkSearch');
  const select = $('clientesLinkSelect');

  let accountRevision = 0;
  let catalogRevision = 0;
  let catalog = null;
  let editing = null;
  let catalogSaving = false;
  let depot = null;

  function element(tag, text, className) {
    const item = document.createElement(tag);
    item.textContent = text;
    if (className) item.className = className;
    return item;
  }

  function action(text, label, handler) {
    const button = element('button', text);
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.addEventListener('click', handler);
    return button;
  }

  function showEmpty(id, text) {
    const empty = $(id);
    empty.textContent = text;
    empty.hidden = !text;
  }

  function searchable(value) {
    return value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
  }

  async function api(url, method, body) {
    const fetchPage = window.jettaProtectedFetch || fetch;
    const options = { credentials: 'same-origin', cache: 'no-store' };
    if (method) {
      options.method = method;
      options.headers = { 'Content-Type': 'application/json', 'x-jetta-request': 'web' };
      options.body = JSON.stringify(body);
    }
    const response = await fetchPage(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.erro || 'Não foi possível concluir a solicitação.');
    return data;
  }

  function badge(deposit) {
    return element('li', deposit.ativo ? deposit.nome : `${deposit.nome} · Encerrado`, `clientes-badge${deposit.ativo ? '' : ' encerrado'}`);
  }

  function catalogRow(client) {
    const row = document.createElement('tr');
    const clientName = element('th', client.nome);
    clientName.scope = 'row';
    const linked = document.createElement('td');
    if (client.depositos.length) {
      const list = element('ul', '', 'clientes-badges');
      list.append(...client.depositos.map(badge));
      linked.append(list);
    } else {
      linked.append(element('span', 'Sem vínculos', 'clientes-muted'));
    }
    row.append(clientName, linked);
    if (catalog.podeEditar) {
      const cell = element('td', '', 'clientes-row-actions');
      const button = action('Editar', `Editar ${client.nome}`, () => openEditor(client, button));
      button.classList.add('secondary');
      button.disabled = catalogSaving;
      cell.append(button);
      row.append(cell);
    }
    return row;
  }

  function renderCatalog() {
    const writable = catalog?.podeEditar === true;
    newClient.hidden = !writable;
    newClient.disabled = catalogSaving;
    $('clientesActionsColumn').hidden = !writable;
    const query = searchable(search.value);
    const clients = catalog?.registros.filter(row => searchable(row.nome).includes(query)) || [];
    $('clientesRows').replaceChildren(...clients.map(catalogRow));
    showEmpty('clientesEmpty', catalog && !clients.length ? (query ? 'Nenhum cliente encontrado.' : 'Nenhum cliente cadastrado.') : '');
  }

  async function loadCatalog(message = '') {
    const revision = ++catalogRevision;
    const status = $('clientesStatus');
    status.textContent = 'Consultando clientes…';
    try {
      const data = await api('/api/clientes');
      if (revision !== catalogRevision || page.hidden) return false;
      catalog = data;
      status.textContent = message;
      return true;
    } catch (error) {
      if (revision !== catalogRevision || page.hidden) return false;
      catalog = null;
      status.textContent = error.message;
      return false;
    } finally {
      if (revision === catalogRevision && !page.hidden) renderCatalog();
    }
  }

  let editorTrigger = null;
  function openEditor(client, trigger) {
    if (!catalog?.podeEditar || catalogSaving) return;
    editing = client?.id || null;
    editorTrigger = trigger;
    $('clientesFormTitle').textContent = client ? 'Editar cliente' : 'Novo cliente';
    $('clientesFormError').textContent = '';
    name.removeAttribute('aria-invalid');
    name.value = client?.nome || '';
    form.hidden = false;
    name.focus();
  }

  function closeEditor(restoreFocus = false) {
    if (restoreFocus) (editorTrigger?.isConnected ? editorTrigger : newClient).focus();
    form.hidden = true;
    form.reset();
    $('clientesFormError').textContent = '';
    name.removeAttribute('aria-invalid');
    editing = null;
    editorTrigger = null;
  }

  function setCatalogSaving(saving) {
    catalogSaving = saving;
    newClient.disabled = saving;
    for (const control of page.querySelectorAll('#clientesForm input, #clientesForm button, .clientes-row-actions button')) {
      control.disabled = saving;
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (form.hidden || !catalog?.podeEditar || catalogSaving) return;
    const value = name.value.trim();
    if (!value) {
      $('clientesFormError').textContent = 'Informe o nome do cliente.';
      name.setAttribute('aria-invalid', 'true');
      name.focus();
      return;
    }
    const revision = accountRevision;
    const target = editing;
    $('clientesFormError').textContent = '';
    name.removeAttribute('aria-invalid');
    setCatalogSaving(true);
    try {
      await api(target ? `/api/clientes/${encodeURIComponent(target)}` : '/api/clientes', target ? 'PUT' : 'POST', { nome: value });
      if (revision !== accountRevision || page.hidden) return;
      closeEditor();
      if (!searchable(value).includes(searchable(search.value))) search.value = '';
      await loadCatalog(target ? 'Cliente atualizado.' : 'Cliente cadastrado.');
      if (revision === accountRevision && !page.hidden) search.focus();
    } catch (error) {
      if (revision !== accountRevision || page.hidden || form.hidden) return;
      $('clientesFormError').textContent = error.message;
      name.setAttribute('aria-invalid', 'true');
      setCatalogSaving(false);
      name.focus();
    } finally {
      if (revision === accountRevision) setCatalogSaving(false);
    }
  });

  newClient.addEventListener('click', () => openEditor(null, newClient));
  $('clientesCancel').addEventListener('click', () => closeEditor(true));
  search.addEventListener('input', renderCatalog);
  name.addEventListener('input', () => {
    $('clientesFormError').textContent = '';
    name.removeAttribute('aria-invalid');
  });

  function renderOptions() {
    const previous = select.value;
    const query = searchable(linkSearch.value);
    const clients = depot?.data?.disponiveis.filter(client => searchable(client.nome).includes(query)) || [];
    select.replaceChildren(new Option(clients.length ? 'Selecione um cliente' : 'Nenhum cliente encontrado', ''), ...clients.map(client => new Option(client.nome, client.id)));
    if (clients.some(client => client.id === previous)) select.value = previous;
    select.disabled = !clients.length || depot?.saving === true;
    linkForm.querySelector('button').disabled = select.disabled || !select.value;
  }

  function depotRow(target, client) {
    const row = element('li', '', 'clientes-depot-row');
    row.append(element('strong', client.nome), element('span', client.ativo ? 'Ativo' : 'Encerrado', `clientes-badge${client.ativo ? '' : ' encerrado'}`));
    if (target.data.podeEditar && (client.ativo || target.data.depositoAtivo !== false)) {
      const verb = client.ativo ? 'Encerrar' : 'Reativar';
      const button = action(verb, `${verb} vínculo com ${client.nome}`, () => changeLink(target, client.id, !client.ativo));
      button.classList.add('secondary');
      button.dataset.cliente = client.id;
      button.disabled = target.saving;
      row.append(button);
    }
    return row;
  }

  function renderDepot() {
    const data = depot?.data;
    const canLink = data?.podeEditar && data.depositoAtivo !== false;
    linkForm.hidden = !canLink || !data.disponiveis.length;
    linkSearch.disabled = depot?.saving === true;
    renderOptions();
    const clients = data?.registros || [];
    $('clientesDepotRows').replaceChildren(...clients.map(client => depotRow(depot, client)));
    showEmpty('clientesDepotEmpty', data && !clients.length ? 'Nenhum cliente vinculado a este depósito.' : '');
  }

  function depotUrl(target) {
    return `/api/clientes/depositos/${encodeURIComponent(target.id)}`;
  }

  async function loadDepot(target, message = '') {
    $('clientesDepotStatus').textContent = 'Consultando vínculos…';
    $('clientesDepotError').textContent = '';
    try {
      const data = await api(depotUrl(target));
      if (target !== depot) return;
      target.data = data;
      $('clientesDepotStatus').textContent = message;
    } catch (error) {
      if (target !== depot) return;
      $('clientesDepotStatus').textContent = '';
      $('clientesDepotError').textContent = error.message;
    } finally {
      if (target === depot) renderDepot();
    }
  }

  async function changeLink(target, id, active) {
    if (target !== depot || target.saving || !target.data?.podeEditar) return;
    if (active && target.data.depositoAtivo === false) return;
    const revision = accountRevision;
    const previous = target.data.registros.find(client => client.id === id);
    target.saving = true;
    renderDepot();
    $('clientesDepotError').textContent = '';
    $('clientesDepotStatus').textContent = 'Salvando vínculo…';
    try {
      const client = await api(`${depotUrl(target)}/${encodeURIComponent(id)}`, 'PUT', { ativo: active });
      if (revision === accountRevision) window.dispatchEvent(new Event('jetta:clientes-vinculo-alterado'));
      if (target !== depot) return;
      target.data.registros = [...target.data.registros.filter(row => row.id !== id), client]
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      if (!previous) {
        target.data.disponiveis = target.data.disponiveis.filter(row => row.id !== id);
        linkForm.reset();
      }
      $('clientesDepotStatus').textContent = active ? (previous ? 'Vínculo reativado.' : 'Cliente vinculado.') : 'Vínculo encerrado.';
    } catch (error) {
      if (target !== depot) return;
      $('clientesDepotError').textContent = error.message;
      $('clientesDepotStatus').textContent = '';
    } finally {
      if (target === depot) {
        target.saving = false;
        renderDepot();
        const rowAction = [...dialog.querySelectorAll('button[data-cliente]')].find(button => button.dataset.cliente === id);
        (rowAction || $('clientesDepotClose')).focus();
      }
    }
  }

  window.addEventListener('jetta:clientes-deposito', ({ detail }) => {
    if ($('depositsPage').hidden || !window.jettaAccount || dialog.open) return;
    depot = { ...detail, data: null, saving: false };
    $('clientesDepotName').textContent = depot.nome;
    linkForm.reset();
    renderDepot();
    dialog.showModal();
    loadDepot(depot);
  });

  function closeDepot() {
    if (!dialog.open) return;
    const trigger = depot?.trigger;
    depot = null;
    dialog.close();
    if (trigger?.isConnected && !$('depositsPage').hidden) trigger.focus();
  }

  $('clientesDepotClose').addEventListener('click', closeDepot);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    closeDepot();
  });
  linkSearch.addEventListener('input', renderOptions);
  select.addEventListener('change', renderOptions);
  linkForm.addEventListener('submit', event => {
    event.preventDefault();
    if (select.value && depot) changeLink(depot, select.value, true);
  });

  window.addEventListener('jetta:page', ({ detail }) => {
    if (detail === 'clientes') loadCatalog();
    else {
      catalogRevision++;
      closeEditor();
    }
    if (detail !== 'depositos') closeDepot();
  });
  window.addEventListener('jetta:auth', () => {
    accountRevision++;
    catalogRevision++;
    catalog = null;
    search.value = '';
    $('clientesStatus').textContent = '';
    closeEditor();
    closeDepot();
    $('clientesDepotRows').replaceChildren();
    $('clientesDepotName').textContent = '';
    renderDepot();
    setCatalogSaving(false);
    renderCatalog();
  });
})();
