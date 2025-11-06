const token = localStorage.getItem('token');
if (!token) window.location.href = 'index.html';

const headers = {
  'Content-Type': 'application/json',
  'Authorization': `Bearer ${token}`
};
const API_BASE = '/api';

const tabAll = document.getElementById('tabAll');
const tabMine = document.getElementById('tabMine');
const tabHistory = document.getElementById('tabHistory');
const tbody = document.querySelector("#doctorTable tbody");

// Фильтры: раздельные наборы
const filtersAll  = document.getElementById('filtersAll');
const fltAllStatus = document.getElementById('fltAllStatus');
const fltAllType   = document.getElementById('fltAllType');
const applyAll     = document.getElementById('applyAll');

const filtersMine  = document.getElementById('filtersMine');
const fltMineStatus = document.getElementById('fltMineStatus');
const fltMineType   = document.getElementById('fltMineType');
const applyMine     = document.getElementById('applyMine');

let currentTab = 'all';

// == Хелперы формирования запросов ==
function buildQuery(base, params) {
  const url = new URL(base, window.location.origin);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  });
  return url.pathname + url.search;
}

// === Загрузка списков ===
async function loadAllNew() {
  // для очереди берём значения из своих фильтров
  const status = fltAllStatus?.value || 'new';
  const type   = fltAllType?.value || '';
  const url = buildQuery(`${API_BASE}/appeals`, { status, type });
  const res = await fetch(url, { headers });
  const data = await res.json();
  renderTable(data, { mode: 'all' });
}

async function loadMyInProgress() {
  // для моих — используем их набор фильтров
  const status = fltMineStatus?.value || 'in-progress';
  const type   = fltMineType?.value || '';
  const url = buildQuery(`${API_BASE}/appeals`, { my: '1', status, type });
  const res = await fetch(url, { headers });
  const data = await res.json();
  renderTable(data, { mode: 'mine' });
}

async function loadMyDone() {
  // История всегда done, но можем фильтровать по типу из "mine"-фильтров
  const type = fltMineType?.value || '';
  const url = buildQuery(`${API_BASE}/appeals`, { my: '1', status: 'done', type });
  const res = await fetch(url, { headers });
  const data = await res.json();
  renderTable(data, { mode: 'history' });
}

// === Рендер таблицы ===
function renderTable(appeals, { mode }) {
  tbody.innerHTML = "";
  if (!appeals || appeals.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7">Нет обращений</td></tr>`;
    return;
  }

  appeals.forEach(a => {
    const tr = document.createElement("tr");
    tr.dataset.id = a.id;
    tr.classList.add('clickable-row');
    tr.innerHTML = `
      <td><span class="appeal-link" data-id="${a.id}">${a.id}</span></td>
      <td>${a.fio}</td>
      <td>${a.symptoms}</td>
      <td><span class="status ${a.status}">${getStatusText(a.status)}</span></td>
      <td><span class="priority ${a.priority}">${getPriorityText(a.priority)}</span></td>
      <td>${a.type || '-'}</td>
      <td>
        ${mode === 'all' && a.status === "new"
          ? `<button class="btn take-btn" data-action="take" data-id="${a.id}">Взять</button>`
          : mode === 'mine' && a.status === "in-progress"
            ? `<button class="btn complete-btn" data-action="done" data-id="${a.id}">Завершить</button>`
            : "-"}
      </td>`;
    tbody.appendChild(tr);
  });
}

// === Делегирование кликов ===
tbody.addEventListener('click', async (e) => {
  const btn = e.target.closest('button');
  if (btn) {
    const id = btn.dataset.id;
    const action = btn.dataset.action;
    if (action === 'take') {
      await takeInWork(id);
      // после "Взять" — переходим в мои и показываем "В работе"
      fltMineStatus.value = 'in-progress';
      activateTab('mine');
    } else if (action === 'done') {
      await completeAppeal(id);
      loadMyInProgress();
    }
    return;
  }

  const link = e.target.closest('.appeal-link');
  const row = e.target.closest('tr[data-id]');
  const id = (link?.dataset.id) || (row?.dataset.id);
  if (id) openAppealCard(id);
});

// === API действия ===
async function takeInWork(id) {
  await fetch(`${API_BASE}/appeals/${id}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ status: 'in-progress' })
  });
}

async function completeAppeal(id) {
  await fetch(`${API_BASE}/appeals/${id}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ status: 'done' })
  });
}

// === Модалка карточки ===
const modal = document.getElementById('appealModal');
const modalClose = document.getElementById('modalClose');
const details = document.getElementById('appealDetails');

modalClose?.addEventListener('click', () => modal.style.display = 'none');
modal?.addEventListener('click', (e) => {
  if (e.target === modal) modal.style.display = 'none';
});

async function openAppealCard(id) {
  try {
    const res = await fetch(`${API_BASE}/appeals/${id}`, { headers });
    if (!res.ok) {
      const { error } = await res.json();
      return alert(error || 'Ошибка доступа');
    }
    const a = await res.json();
    details.innerHTML = `
      <p><b>ID:</b> ${a.id}</p>
      <p><b>Пациент:</b> ${a.fio}${a.age ? ` (${a.age} лет)` : ''}</p>
      <p><b>Телефон:</b> ${a.phone || '—'}</p>
      <p><b>Email:</b> ${a.email || '—'}</p>
      <p><b>Локация:</b> ${a.location || '—'}</p>
      <p><b>Хронические заболевания:</b> ${a.chronic || '—'}</p>
      <p><b>Симптомы (жалобы):</b> ${a.symptoms}</p>
      <p><b>Приоритет:</b> ${getPriorityText(a.priority)}</p>
      <p><b>Формат:</b> ${a.type || '—'}</p>
      <p><b>Статус:</b> ${getStatusText(a.status)}</p>
      <p><b>Дата обращения:</b> ${a.date || '—'}</p>
    `;
    modal.style.display = 'flex';
  } catch (e) {
    alert('Ошибка загрузки карточки');
  }
}

// === Вкладки ===
function toggleFilterBars() {
  if (currentTab === 'all') {
    filtersAll.style.display = 'flex';
    filtersMine.style.display = 'none';
  } else {
    filtersAll.style.display = 'none';
    filtersMine.style.display = 'flex';
  }
}

function activateTab(which) {
  currentTab = which;
  [tabAll, tabMine, tabHistory].forEach(t => t?.classList.remove('active'));

  if (which === 'all') {
    tabAll?.classList.add('active');
    // дефолты для очереди: Новое + любой тип
    if (!fltAllStatus.value) fltAllStatus.value = 'new';
    toggleFilterBars();
    loadAllNew();
  } else if (which === 'mine') {
    tabMine?.classList.add('active');
    // дефолт: В работе
    if (!fltMineStatus.value) fltMineStatus.value = 'in-progress';
    toggleFilterBars();
    loadMyInProgress();
  } else { // history
    tabHistory?.classList.add('active');
    // для истории статус принудительно done, тип берём из mine-фильтра
    toggleFilterBars();
    loadMyDone();
  }
}

tabAll?.addEventListener('click', () => activateTab('all'));
tabMine?.addEventListener('click', () => activateTab('mine'));
tabHistory?.addEventListener('click', () => activateTab('history'));

// Применение фильтров в своих зонах
applyAll?.addEventListener('click', () => {
  if (currentTab === 'all') loadAllNew();
});

applyMine?.addEventListener('click', () => {
  if (currentTab === 'mine') loadMyInProgress();
  else if (currentTab === 'history') loadMyDone();
});

// === Вспомогательные ===
function getStatusText(status) {
  return status === "new" ? "Новое"
       : status === "in-progress" ? "В работе"
       : "Завершено";
}
function getPriorityText(p) {
  return p === 'high' ? 'Высокий'
       : p === 'medium' ? 'Средний'
       : p === 'low' ? 'Низкий'
       : '—';
}

// === Тема / Выход ===
document.getElementById("themeToggle")?.addEventListener("click", () => {
  document.body.classList.toggle("dark");
  themeToggle.textContent = document.body.classList.contains("dark")
    ? "Светлая тема" : "Тёмная тема";
});
document.getElementById("logoutBtn")?.addEventListener("click", () => {
  if (confirm("Выйти из системы?")) {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    window.location.href = "index.html";
  }
});

// Старт
activateTab('all');
