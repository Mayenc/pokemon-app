// DEPLOY_ID, API_URL và CONFIG_API_KEY nằm trong config.js
const $ = id => document.getElementById(id);
const state = { accounts: [], rows: [], current: localStorage.getItem('pl_account') || '' };
let apiKey = CONFIG_API_KEY || localStorage.getItem('pl_key') || '';
let queue = Promise.resolve(); // gửi request lần lượt, đúng thứ tự bấm
let toastTimer;
const readJson = key => {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
};
const savedFilters = readJson('pl_filters') || {};
let status = ['todo', 'done'].includes(savedFilters.status) ? savedFilters.status : 'all';
let writeSeq = 0; // tăng mỗi lần ghi, để bỏ qua dữ liệu đọc trước lúc ghi
let lastSync = 0;
const PAGE = 60;
let limit = PAGE;

function toast(msg, actionLabel, action) {
  const box = $('toast');
  box.replaceChildren(el('span', '', msg));
  if (action) {
    const b = el('button', 'toast-action', actionLabel);
    b.onclick = () => { box.hidden = true; action(); };
    box.append(b);
  }
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.hidden = true, action ? 7000 : 3000);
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

// Lưu dữ liệu lần gần nhất để lần sau mở trang là thấy ngay
function saveCache() {
  try {
    localStorage.setItem('pl_cache', JSON.stringify({ url: API_URL, accounts: state.accounts, rows: state.rows }));
  } catch { /* hết dung lượng thì bỏ qua */ }
}

function applyData(data) {
  state.accounts = data.accounts;
  state.rows = data.rows;
  const saved = localStorage.getItem('pl_account') || '';
  state.current = state.accounts.includes(saved) ? saved : '';
  renderPokemonFilter();
  renderStampFilter();
  renderPrefectureFilter();
  dropdowns.forEach(d => d.sync());
  render();
  if (!$('panel').hidden) renderAccountList();
}

function setSync(text, isError) {
  $('syncState').textContent = text;
  $('syncState').classList.toggle('error', !!isError);
}

async function load({ silent = false } = {}) {
  if (!apiKey) {
    apiKey = (prompt('Nhập API key (giống trong Code.gs):') || '').trim();
    localStorage.setItem('pl_key', apiKey);
  }
  lastSync = Date.now();
  setSync('Đang đồng bộ...');
  if (!state.rows.length) $('accountName').textContent = 'Đang tải...';
  try {
    let data, seq;
    do {
      seq = writeSeq;
      data = await api('list');
    } while (seq !== writeSeq);
    const before = state.current;
    applyData(data);
    saveCache();
    setSync('Cập nhật ' + new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }));
    if (!state.current && (!silent || before)) {
      openPanel(true);
      $('newAccount').focus();
    }
  } catch (err) {
    setSync('Chưa đồng bộ được', true);
    if (err.message === 'Sai API key') {
      apiKey = '';
      localStorage.removeItem('pl_key');
      localStorage.removeItem('pl_cache');
    }
    if (!state.rows.length) $('accountName').textContent = 'Không tải được';
    toast('Lỗi: ' + err.message);
  }
}

const accountIndex = () => state.accounts.indexOf(state.current);
const isCopied = row => accountIndex() >= 0 && row.copied[accountIndex()];

function visibleRows() {
  const q = $('search').value.trim().toLowerCase();
  const stamp = $('stampFilter').value;
  const pokemon = $('pokemonFilter').value;
  const prefecture = $('prefectureFilter').value;
  const rows = state.rows.filter(r =>
    (!q || [r.id, r.name, r.prefecture, r.pokemon, r.stampName, r.coordinates].join(' ').toLowerCase().includes(q)) &&
    (!stamp || r.stampName === stamp) &&
    (!prefecture || r.prefecture === prefecture) &&
    (!pokemon || pokemonOf(r).includes(pokemon)) &&
    (status === 'all' || (status === 'done') === isCopied(r))
  );
  // Dòng đã copy xuống cuối, các dòng còn lại giữ nguyên thứ tự
  return rows.sort((a, b) => isCopied(a) - isCopied(b));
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
      const avatar = el('span', 'mini', [...a.name][0].toUpperCase());
      avatar.style.background = colorOf(a.name);
      const info = el('span', 'acc-info');
      const bar = el('span', 'mini-bar');
      const fill = el('i');
      fill.style.width = (state.rows.length ? a.done / state.rows.length * 100 : 0) + '%';
      bar.append(fill);
      info.append(el('span', 'acc-name', a.name), bar);
      b.append(avatar, info, el('span', 'acc-count', `${a.done}/${state.rows.length}`));
      b.onclick = () => selectAccount(a.name);
      const li = el('li', 'acc-row');
      const rename = el('button', 'icon-btn rename');
      const remove = el('button', 'icon-btn remove');
      rename.type = remove.type = 'button';
      rename.title = 'Đổi tên';
      remove.title = 'Xoá account';
      rename.setAttribute('aria-label', 'Đổi tên ' + a.name);
      remove.setAttribute('aria-label', 'Xoá ' + a.name);
      rename.onclick = () => renameAccount(a.name);
      remove.onclick = () => deleteAccount(a.name);
      li.append(b, rename, remove);
      return li;
    });
  $('accountList').replaceChildren(...(items.length ? items : [el('li', 'empty', 'Không có account phù hợp')]));
}

function openPanel(open) {
  if (open) closeDropdowns();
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

// Thay giao diện <select> bằng dropdown riêng có ô tìm kiếm
const dropdowns = [];
function enhanceSelect(select, onChange) {
  const box = el('div', 'dd');
  const btn = el('button', 'dd-btn');
  const menu = el('div', 'dd-menu');
  const search = el('input');
  const list = el('ul');
  btn.type = 'button';
  btn.setAttribute('aria-label', select.getAttribute('aria-label'));
  search.type = 'search';
  search.placeholder = 'Tìm...';
  menu.hidden = true;
  menu.append(search, list);
  select.hidden = true;
  select.after(box);
  box.append(btn, menu);

  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const options = [...select.options].filter(o => o.text.toLowerCase().includes(q));
    list.replaceChildren(...(options.length ? options.map(o => {
      const item = el('button', o.value === select.value ? 'active' : '', o.text);
      item.type = 'button';
      item.onclick = () => {
        select.value = o.value;
        menu.hidden = true;
        sync();
        onChange();
      };
      const li = el('li');
      li.append(item);
      return li;
    }) : [el('li', 'empty', 'Không tìm thấy')]));
  };
  const sync = () => {
    btn.textContent = select.selectedOptions[0]?.text || '';
    btn.classList.toggle('filtered', !!select.value);
  };
  btn.onclick = () => {
    const open = menu.hidden;
    closeDropdowns();
    openPanel(false);
    menu.hidden = !open;
    if (open) {
      search.value = '';
      draw();
      search.focus();
    }
  };
  search.oninput = draw;
  search.onkeydown = e => {
    if (e.key === 'Enter') list.querySelector('button')?.click();
  };
  dropdowns.push({ box, menu, sync });
}

function closeDropdowns(except) {
  dropdowns.forEach(d => { if (d.box !== except) d.menu.hidden = true; });
}

async function renameAccount(account) {
  const newName = (prompt('Tên mới cho ' + account + ':', account) || '').trim();
  if (!newName || newName === account) return;
  try {
    writeSeq++;
    const out = await api('renameAccount', { account, newName });
    if (localStorage.getItem('pl_account') === account) localStorage.setItem('pl_account', out.account);
    await load({ silent: true });
    toast('Đã đổi tên thành ' + out.account);
  } catch (err) {
    toast('Lỗi: ' + err.message);
  }
}

async function deleteAccount(account) {
  const typed = prompt('Xoá account sẽ mất toàn bộ dữ liệu copy của nó.\nGõ lại "' + account + '" để xác nhận:');
  if (typed === null) return;
  if (typed !== account) return toast('Tên không khớp, chưa xoá gì');
  try {
    writeSeq++;
    await api('deleteAccount', { account, confirm: typed });
    await load({ silent: true });
    toast('Đã xoá account ' + account);
  } catch (err) {
    toast('Lỗi: ' + err.message);
  }
}

// Ưu tiên giá trị đang chọn, lần đầu thì lấy giá trị đã nhớ trên thiết bị
function fillSelect(id, label, values) {
  const select = $(id);
  const selected = select.value || savedFilters[id] || '';
  select.replaceChildren(new Option(label, ''), ...values.map(v => new Option(v, v)));
  select.value = values.includes(selected) ? selected : '';
}

function renderPrefectureFilter() {
  fillSelect('prefectureFilter', 'Mọi tỉnh', [...new Set(state.rows.map(r => r.prefecture))].filter(Boolean).sort());
}

function renderPokemonFilter() {
  fillSelect('pokemonFilter', 'Mọi pokemon', [...new Set(state.rows.flatMap(pokemonOf))].sort());
}

function renderStampFilter() {
  fillSelect('stampFilter', 'Mọi stampName', [...new Set(state.rows.map(r => r.stampName))].filter(Boolean));
}

function card(r) {
  const done = isCopied(r);
  const node = el('article', 'card' + (done ? ' done' : ''));
  const head = el('div', 'head');
  head.append(el('span', '', `#${r.id} · ${r.prefecture}`), el('span', 'status', done ? '✓ ĐÃ COPY' : 'CHƯA COPY'));
  const tags = el('div', 'tags');
  r.pokemon.split(',').forEach(p => tags.append(el('span', 'tag pokemon', p.trim())));
  tags.append(el('span', 'tag', r.stampName));
  const btn = el('button', done ? 'danger' : 'primary', done ? 'Reset' : 'Copy toạ độ');
  btn.disabled = accountIndex() < 0;
  btn.onclick = () => done ? setStatus([r], false) : copy([r]);
  const map = el('a', 'map-link', 'Bản đồ');
  map.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(r.coordinates);
  map.target = '_blank';
  map.rel = 'noopener';
  const actions = el('div', 'card-actions');
  actions.append(btn, map);
  node.append(head, el('div', 'title', r.name), el('div', 'coords', r.coordinates), tags, actions);
  return node;
}

function render() {
  const rows = visibleRows();
  const hasAccount = accountIndex() >= 0;

  document.documentElement.style.setProperty('--accent', colorOf(state.current));
  $('accountName').textContent = state.current || 'Chọn hoặc tạo account';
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

  const next = hasAccount ? rows.find(r => !isCopied(r)) : null;
  $('nextBtn').disabled = !next;
  $('nextTitle').textContent = next ? `Copy điểm tiếp theo (còn ${todo})` : 'Không còn điểm cần copy';
  $('nextName').textContent = next ? next.name : '';

  const filtering = $('search').value || status !== 'all' ||
    ['pokemonFilter', 'stampFilter', 'prefectureFilter'].some(id => $(id).value);
  $('clearBtn').hidden = !filtering;
}

async function copy(rows) {
  const account = state.current;
  try {
    // Chỉ copy coordinates, mỗi dòng 1 toạ độ
    await navigator.clipboard.writeText(rows.map(r => r.coordinates).join('\n'));
  } catch {
    return toast('Trình duyệt không cho copy. Hãy mở trang qua https hoặc localhost.');
  }
  const message = rows.length === 1 ? `Đã copy: ${rows[0].name}` : `Đã copy ${rows.length} toạ độ`;
  await setStatus(rows, true, account, `${message} (${account})`);
}

// Ghi trạng thái cho đúng account, kể cả khi người dùng đã chuyển account hoặc dữ liệu vừa đồng bộ lại
function markLocal(account, ids, value) {
  const i = state.accounts.indexOf(account);
  if (i < 0) return;
  const wanted = new Set(ids);
  state.rows.forEach(r => { if (wanted.has(r.id)) r.copied[i] = value; });
  render();
}

async function setStatus(rows, value, account = state.current, message) {
  const ids = rows.map(r => r.id);
  writeSeq++;
  markLocal(account, ids, value); // cập nhật giao diện ngay, lưu vào sheet phía sau
  if (message !== null) {
    toast(message || `Đã reset ${ids.length} dòng (${account})`, 'Hoàn tác',
      () => setStatus(rows, !value, account, null));
  }
  try {
    await api('setStatus', { account, ids, value });
    saveCache();
  } catch (err) {
    markLocal(account, ids, !value);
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
  if (!e.target.isConnected) return;
  if (!e.target.closest('.picker')) openPanel(false);
  closeDropdowns(e.target.closest('.dd'));
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { openPanel(false); closeDropdowns(); } });

$('copyAllBtn').onclick = () => copy(visibleRows().filter(r => !isCopied(r)));
$('resetAllBtn').onclick = () => {
  const rows = visibleRows().filter(isCopied);
  if (confirm(`Reset ${rows.length} dòng của ${state.current}?`)) setStatus(rows, false);
};
$('reloadBtn').onclick = () => load();

$('nextBtn').onclick = () => {
  const next = visibleRows().find(r => !isCopied(r));
  if (next) copy([next]);
};

// Tự đồng bộ khi quay lại tab
function syncOnReturn() {
  if (document.visibilityState === 'visible' && Date.now() - lastSync > 15000) load({ silent: true });
}
document.addEventListener('visibilitychange', syncOnReturn);
window.addEventListener('focus', syncOnReturn);

// Thống kê tiến độ
let statsTab = 'account';
function renderStats() {
  const done = list => list.filter(isCopied).length;
  let groups;
  if (statsTab === 'account') {
    groups = state.accounts
      .map((name, i) => [name, state.rows.filter(r => r.copied[i]).length, state.rows.length])
      .sort((a, b) => b[1] - a[1]);
  } else {
    const map = new Map();
    state.rows.forEach(r => {
      const keys = statsTab === 'pokemon' ? pokemonOf(r) : [r[statsTab]];
      keys.forEach(k => map.set(k, [...(map.get(k) || []), r]));
    });
    groups = [...map].map(([name, list]) => [name, done(list), list.length]);
  }
  $('statsNote').textContent = statsTab === 'account'
    ? `${state.accounts.length} account · ${state.rows.length} địa điểm`
    : state.current ? 'Account: ' + state.current : 'Chưa chọn account';
  $('statsList').replaceChildren(...groups.map(([name, n, total]) => {
    const li = el('li');
    const bar = el('span', 'mini-bar');
    const fill = el('i');
    fill.style.width = (total ? n / total * 100 : 0) + '%';
    bar.append(fill);
    li.append(el('span', 'acc-name', name), el('span', 'acc-count', `${n}/${total}`), bar);
    return li;
  }));
  [...$('statsTabs').children].forEach(b => b.classList.toggle('active', b.dataset.tab === statsTab));
}
$('statsBtn').onclick = () => { renderStats(); $('statsDialog').showModal(); };
$('statsClose').onclick = () => $('statsDialog').close();
$('statsTabs').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  statsTab = b.dataset.tab;
  renderStats();
};

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('themeBtn').textContent = theme === 'dark' ? '☀' : '☾';
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#0a0d14' : '#172033';
  localStorage.setItem('pl_theme', theme);
}
$('themeBtn').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
setTheme(localStorage.getItem('pl_theme') || 'dark');
function saveFilters() {
  if (!state.rows.length) return;
  ['pokemonFilter', 'stampFilter', 'prefectureFilter'].forEach(id => savedFilters[id] = $(id).value);
  savedFilters.status = status;
  localStorage.setItem('pl_filters', JSON.stringify(savedFilters));
}
function showStatusTab() {
  [...$('statusFilter').children].forEach(x => x.classList.toggle('active', x.dataset.value === status));
}
const refilter = () => { limit = PAGE; saveFilters(); render(); };
$('clearBtn').onclick = () => {
  ['search', 'pokemonFilter', 'stampFilter', 'prefectureFilter'].forEach(id => $(id).value = '');
  status = 'all';
  showStatusTab();
  dropdowns.forEach(d => d.sync());
  refilter();
};
$('search').oninput = refilter;
enhanceSelect($('pokemonFilter'), refilter);
enhanceSelect($('stampFilter'), refilter);
enhanceSelect($('prefectureFilter'), refilter);
$('statusFilter').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  status = b.dataset.value;
  showStatusTab();
  refilter();
};
$('moreBtn').onclick = () => { limit += PAGE; render(); };

showStatusTab();
const cache = readJson('pl_cache');
if (apiKey && cache && cache.url === API_URL) applyData(cache);
load();
