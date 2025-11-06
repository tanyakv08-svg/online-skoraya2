// patient.js
const API_BASE = '/api';

const token = localStorage.getItem('token');
if (!token) {
  alert("Необходимо войти в систему");
  window.location.href = 'index.html';
}

const headers = {
  'Content-Type': 'application/json',
  'Authorization': `Bearer ${token}`
};

/* ====== Хронические: справочник + мультиселект ====== */
const CHRONIC_DB = [
  'Артериальная гипертензия','Ишемическая болезнь сердца','Сердечная недостаточность',
  'Фибрилляция предсердий','Сахарный диабет 1 типа','Сахарный диабет 2 типа',
  'Ожирение','ХОБЛ','Бронхиальная астма','Туберкулёз (в анамнезе)',
  'Хронический бронхит','Цирроз печени','Хронический гепатит','Желчнокаменная болезнь',
  'Хронический панкреатит','Язвенная болезнь желудка','Хронический гастрит',
  'Хронический пиелонефрит','Хронический гломерулонефрит','Хроническая болезнь почек',
  'Подагра','Остеоартрит','Остеопороз','Гипотиреоз','Гипертиреоз',
  'Онкологическое заболевание','Эпилепсия','Болезнь Паркинсона','Депрессия',
  'Шизофрения','Системная красная волчанка','Ревматоидный артрит','Псориаз',
  'Алкогольная зависимость (ремиссия)','Наркозависимость (ремиссия)'
];

const chronicSearch = document.getElementById('chronicSearch');
const chronicDropdown = document.getElementById('chronicDropdown');
const chronicChips = document.getElementById('chronicChips');
let chronicSelected = new Set();

function renderChronicDropdown(filter = '') {
  const q = filter.trim().toLowerCase();
  const items = CHRONIC_DB.filter(n => !q || n.toLowerCase().includes(q));
  chronicDropdown.innerHTML = items.map(n => {
    const checked = chronicSelected.has(n) ? '✓ ' : '';
    return `<div class="dropdown-item${checked ? ' highlight' : ''}" data-name="${n}">${checked}${n}</div>`;
  }).join('');
  chronicDropdown.style.display = items.length ? 'block' : 'none';
}

function renderChronicChips() {
  chronicChips.innerHTML = '';
  Array.from(chronicSelected).forEach(n => {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.innerHTML = `${n} <span class="remove" title="Убрать">×</span>`;
    chip.querySelector('.remove').addEventListener('click', () => {
      chronicSelected.delete(n);
      renderChronicChips();
      renderChronicDropdown(chronicSearch.value);
    });
    chronicChips.appendChild(chip);
  });
}

chronicSearch?.addEventListener('input', (e) => {
  renderChronicDropdown(e.target.value);
});

chronicSearch?.addEventListener('focus', () => {
  renderChronicDropdown(chronicSearch.value);
});

document.addEventListener('click', (e) => {
  const inside = e.target.closest('#chronicContainer');
  if (!inside) chronicDropdown.style.display = 'none';
});

chronicDropdown?.addEventListener('click', (e) => {
  const item = e.target.closest('.dropdown-item');
  if (!item) return;
  const name = item.dataset.name;
  if (chronicSelected.has(name)) chronicSelected.delete(name);
  else chronicSelected.add(name);
  renderChronicChips();
  renderChronicDropdown(chronicSearch.value);
});

/* ====== Отправка обращения ====== */
document.getElementById("appealForm").addEventListener("submit", async e => {
  e.preventDefault();

  const formData = {
    fio: document.getElementById("fio").value.trim(),
    age: parseInt(document.getElementById("age").value),
    location: document.getElementById("location").value.trim(),
    chronic: Array.from(chronicSelected).join(', '),
    symptoms: document.getElementById("symptoms").value.trim(),
    phone: (document.getElementById("phone")?.value || '').trim(),
    email: (document.getElementById("email")?.value || '').trim()
  };

  if (!formData.fio || !formData.age || !formData.symptoms) {
    alert("Заполните ФИО, возраст и симптомы");
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/appeals`, {
      method: 'POST',
      headers,
      body: JSON.stringify(formData)
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || "Ошибка сервера");
    }

    alert("Обращение отправлено!");
    e.target.reset();
    chronicSelected = new Set();
    renderChronicChips();
    chronicDropdown.style.display = 'none';
    renderMyAppeals();
  } catch (err) {
    alert("Ошибка: " + err.message);
  }
});

/* ====== Мои обращения ====== */
async function renderMyAppeals() {
  try {
    const meRes = await fetch(`${API_BASE}/me`, { headers });
    const user = await meRes.json();
    const myId = user.id;

    const appealsRes = await fetch(`${API_BASE}/appeals`, { headers });
    const allAppeals = await appealsRes.json();

    const myAppeals = allAppeals.filter(a => a.patient_id === myId);

    const tbody = document.querySelector("#appealsTable tbody");
    tbody.innerHTML = "";

    if (myAppeals.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6">У вас нет обращений</td></tr>`;
      return;
    }

    myAppeals.forEach(a => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${a.id}</td>
        <td>${a.date}</td>
        <td>${a.symptoms}</td>
        <td><span class="status ${a.status}">${getStatusText(a.status)}</span></td>
        <td><span class="priority ${a.priority}">${getPriorityText(a.priority)}</span></td>
        <td>${a.type || '-'}</td>
      `;
      tbody.appendChild(tr);
    });
  } catch (err) {
    console.error(err);
    document.querySelector("#appealsTable tbody").innerHTML =
      `<tr><td colspan="6">Ошибка загрузки</td></tr>`;
  }
}

function getStatusText(s) {
  return s === "new" ? "Новое" :
         s === "in-progress" ? "В работе" :
         "Завершено";
}

function getPriorityText(p) {
  return p === 'high' ? 'Высокий' :
         p === 'medium' ? 'Средний' :
         p === 'low' ? 'Низкий' : '-';
}

/* ====== Тема / Выход ====== */
document.getElementById("themeToggle").addEventListener("click", () => {
  document.body.classList.toggle("dark");
  const btn = document.getElementById("themeToggle");
  btn.textContent = document.body.classList.contains("dark") ? "Светлая тема" : "Тёмная тема";
});

document.getElementById("logoutBtn").addEventListener("click", () => {
  if (confirm("Выйти?")) {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    window.location.href = "index.html";
  }
});

renderChronicDropdown('');
renderChronicChips();
renderMyAppeals();
