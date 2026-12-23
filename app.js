// DEPLOY_ID, API_URL và CONFIG_API_KEY nằm trong config.js
const $ = id => document.getElementById(id);
const state = { accounts: [], rows: [], current: localStorage.getItem('pl_account') || '' };
let apiKey = CONFIG_API_KEY || localStorage.getItem('pl_key') || '';
let queue = Promise.resolve(); // gửi request lần lượt, đúng thứ tự bấm
let toastTimer;
let status = 'all';
const PAGE = 60;
let limit = PAGE;

function toast(msg) {
  $('toast').textContent = msg;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').hidden = true, 3000);
}

function api(action, data = {}) {
  const run = async () => {
    // Content-Type text/plain để trình duyệt không gửi preflight (Apps Script không hỗ trợ)
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, key: apiKey, ...data })
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error);
    return out;
  };
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}

async function load() {
  if (!apiKey) {
    apiKey = (prompt('Nhập API key (giống trong Code.gs):') || '').trim();
    localStorage.setItem('pl_key', apiKey);
  }
  $('accountName').textContent = 'Đang tải...';
  try {
    const data = await api('list');
    state.accounts = data.accounts;
    state.rows = data.rows;
    if (!state.accounts.includes(state.current)) state.current = state.accounts[0] || '';
    renderPokemonFilter();
    renderStampFilter();
    render();
  } catch (err) {
    if (err.message === 'Sai API key') {
      apiKey = '';
      localStorage.removeItem('pl_key');
    }
    $('accountName').textContent = 'Không tải được';
    toast('Lỗi: ' + err.message);
  }
}

const accountIndex = () => state.accounts.indexOf(state.current);
const isCopied = row => accountIndex() >= 0 && row.copied[accountIndex()];

function visibleRows() {
  const q = $('search').value.trim().toLowerCase();
  const stamp = $('stampFilter').value;
  const pokemon = $('pokemonFilter').value;
  return state.rows.filter(r =>
    (!q || [r.id, r.name, r.prefecture, r.pokemon, r.stampName, r.coordinates].join(' ').toLowerCase().includes(q)) &&
    (!stamp || r.stampName === stamp) &&
    (!pokemon || pokemonOf(r).includes(pokemon)) &&
    (status === 'all' || (status === 'done') === isCopied(r))
  );
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Mỗi account một màu để dễ nhận ra đang đứng ở account nào
function colorOf(name) {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return name ? `hsl(${hue} 65% 42%)` : '#3461f5';
}

function renderAccountList() {
  const q = $('accountSearch').value.trim().toLowerCase();
  const items = state.accounts
    .map((name, i) => ({ name, done: state.rows.filter(r => r.copied[i]).length }))
    .filter(a => a.name.toLowerCase().includes(q))
    .map(a => {
      const b = el('button', a.name === state.current ? 'active' : '');
      b.type = 'button';
      b.append(el('span', '', a.name), el('span', '', `${a.done}/${state.rows.length}`));
      b.onclick = () => selectAccount(a.name);
      const li = el('li');
      li.append(b);
      return li;
    });
  $('accountList').replaceChildren(...(items.length ? items : [el('li', 'empty', 'Không có account phù hợp')]));
}

function openPanel(open) {
  $('panel').hidden = !open;
  $('accountBtn').setAttribute('aria-expanded', open);
  if (open) {
    $('accountSearch').value = '';
    renderAccountList();
    $('accountSearch').focus();
  }
}

function selectAccount(name) {
  state.current = name;
  localStorage.setItem('pl_account', name);
  limit = PAGE;
  openPanel(false);
  render();
}

// Một ô có thể chứa nhiều pokemon, ví dụ "Wingull, Squirtle"
const pokemonOf = row => row.pokemon.split(',').map(p => p.trim()).filter(Boolean);

function renderPokemonFilter() {
  const selected = $('pokemonFilter').value;
  const names = [...new Set(state.rows.flatMap(pokemonOf))].sort();
  $('pokemonFilter').replaceChildren(
    new Option('Mọi pokemon', ''),
    ...names.map(n => new Option(n, n))
  );
  $('pokemonFilter').value = names.includes(selected) ? selected : '';
}

function renderStampFilter() {
  const selected = $('stampFilter').value;
  const stamps = [...new Set(state.rows.map(r => r.stampName))];
  $('stampFilter').replaceChildren(
    new Option('Mọi stampName', ''),
    ...stamps.map(s => new Option(s, s))
  );
  $('stampFilter').value = stamps.includes(selected) ? selected : '';
}

function card(r) {
  const done = isCopied(r);
  const node = el('article', 'card' + (done ? ' done' : ''));
  const head = el('div', 'head');
  head.append(el('span', '', `#${r.id} · ${r.prefecture}`), el('span', 'status', done ? '✓ Đã copy' : ''));
  const tags = el('div', 'tags');
  r.pokemon.split(',').forEach(p => tags.append(el('span', 'tag pokemon', p.trim())));
  tags.append(el('span', 'tag', r.stampName));
  const btn = el('button', done ? 'danger' : 'primary', done ? 'Reset' : 'Copy toạ độ');
  btn.disabled = accountIndex() < 0;
  btn.onclick = () => done ? setStatus([r], false) : copy([r]);
  node.append(head, el('div', 'title', r.name), el('div', 'coords', r.coordinates), tags, btn);
  return node;
}

function render() {
  const rows = visibleRows();
  const hasAccount = accountIndex() >= 0;

  document.documentElement.style.setProperty('--accent', colorOf(state.current));
  $('accountName').textContent = state.current || 'Chưa có account';
  $('avatar').textContent = state.current ? [...state.current][0].toUpperCase() : '+';

  const total = state.rows.length;
  const copied = state.rows.filter(isCopied).length;
  const percent = total ? Math.floor(copied / total * 100) : 0;
  $('doneCount').textContent = copied;
  $('todoCount').textContent = total - copied;
  $('percent').textContent = percent + '%';
  $('barFill').style.width = percent + '%';

  $('list').replaceChildren(...(rows.length
    ? rows.slice(0, limit).map(card)
    : [el('div', 'empty-state', 'Không có dòng nào phù hợp')]));
  $('moreBtn').hidden = rows.length <= limit;
  $('moreBtn').textContent = `Xem thêm (còn ${rows.length - limit})`;

  // Copy all / Reset all áp dụng cho mọi dòng khớp bộ lọc, kể cả dòng chưa hiện
  const todo = hasAccount ? rows.filter(r => !isCopied(r)).length : 0;
  const done = rows.filter(isCopied).length;
  $('copyAllBtn').textContent = `Copy all (${todo})`;
  $('resetAllBtn').textContent = `Reset all (${done})`;
  $('copyAllBtn').disabled = !todo;
  $('resetAllBtn').disabled = !done;
}

async function copy(rows) {
  try {
    // Chỉ copy coordinates, mỗi dòng 1 toạ độ
    await navigator.clipboard.writeText(rows.map(r => r.coordinates).join('\n'));
  } catch {
    return toast('Trình duyệt không cho copy. Hãy mở trang qua https hoặc localhost.');
  }
  toast(`Đã copy ${rows.length} toạ độ cho ${state.current}`);
  await setStatus(rows, true);
}

async function setStatus(rows, value) {
  const account = state.current;
  const i = accountIndex();
  const before = rows.map(r => r.copied[i]);
  rows.forEach(r => r.copied[i] = value);
  render(); // cập nhật giao diện ngay, lưu vào sheet phía sau
  try {
    await api('setStatus', { account, ids: rows.map(r => r.id), value });
  } catch (err) {
    rows.forEach((r, k) => r.copied[i] = before[k]);
    render();
    toast('Chưa lưu được: ' + err.message);
  }
}

$('addForm').onsubmit = async e => {
  e.preventDefault();
  const account = $('newAccount').value.trim();
  if (!account) return toast('Nhập Account Name trước');
  $('saveBtn').disabled = true;
  try {
    const out = await api('addAccount', { account });
    state.current = out.account;
    localStorage.setItem('pl_account', out.account);
    $('newAccount').value = '';
    openPanel(false);
    await load();
    toast('Đã tạo account ' + out.account);
  } catch (err) {
    toast('Lỗi: ' + err.message);
  } finally {
    $('saveBtn').disabled = false;
  }
};

$('accountBtn').onclick = () => openPanel($('panel').hidden);
$('accountSearch').oninput = renderAccountList;
$('accountSearch').onkeydown = e => {
  if (e.key === 'Enter') $('accountList').querySelector('button')?.click();
};
document.addEventListener('click', e => {
  if (!e.target.closest('.picker') && e.target.isConnected) openPanel(false);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') openPanel(false); });

$('copyAllBtn').onclick = () => copy(visibleRows().filter(r => !isCopied(r)));
$('resetAllBtn').onclick = () => {
  const rows = visibleRows().filter(isCopied);
  if (confirm(`Reset ${rows.length} dòng của ${state.current}?`)) setStatus(rows, false);
};
$('reloadBtn').onclick = load;
const refilter = () => { limit = PAGE; render(); };
$('search').oninput = refilter;
$('stampFilter').onchange = refilter;
$('pokemonFilter').onchange = refilter;
$('statusFilter').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  status = b.dataset.value;
  [...$('statusFilter').children].forEach(x => x.classList.toggle('active', x === b));
  refilter();
};
$('moreBtn').onclick = () => { limit += PAGE; render(); };

load();
