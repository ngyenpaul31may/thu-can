import { readSessions, writeSession } from './storage.js';

const nunitoUrl = new URL('./fonts/nunito.woff2', import.meta.url);
const nunito = new FontFace('Nunito', `url("${nunitoUrl}")`, { weight: '200 1000' });
nunito.load().then((font) => document.fonts.add(font)).catch((error) => console.warn(error));

const $ = (selector) => document.querySelector(selector);
const entry = $('#entry-form');
const compare = $('#compare-form');
const opening = $('#session-form');
const editing = $('#edit-form');
const sessionDialog = $('#session-dialog');
const deleteSessionDialog = $('#delete-session-dialog');
const deleting = $('#delete-session-form');
const quantities = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const dated = new Intl.DateTimeFormat('vi-VN', { timeStyle: 'short', dateStyle: 'medium' });
const shortDate = new Intl.DateTimeFormat('vi-VN');
const shortTime = new Intl.DateTimeFormat('vi-VN', { timeStyle: 'short' });
const blankDraft = { gross: '', tare: '', grade: 'Hàng xô', note: '' };
const blankCompare = { count: '', net: '' };
const tareFields = {
  'Hàng xô': 'bulkTare', 'Hàng đẹp': 'premiumTare', 'Hàng dạt': 'rejectTare', 'Khác': 'otherTare'
};
let sessions = new Map();
let activeId;
let editNumber;
let editingSessionId;
let deleteTarget;
let priceInThousands = false;
let saveMessage = 0;
const compactNav = matchMedia('(max-width: 949px)');

const phoneNav = matchMedia('(max-width: 719px), (max-width: 949px) and (max-height: 500px) and (orientation: landscape) and (pointer: coarse)');
const views = [...document.querySelectorAll('.bottom-nav [data-view]')];
const optionsButtons = [...document.querySelectorAll('[data-open-options]')];
const entryOptions = $('#entry-options');
const history = $('#history');
const historyDialog = $('#history-dialog');
const historyHome = document.createComment('history location');
history.before(historyHome);

function placeHistory() {
  if (phoneNav.matches) {
    $('#history-content').append(history);
    history.open = true;
  } else {
    if (historyDialog.open) historyDialog.close();
    historyHome.after(history);
    history.open = !compactNav.matches;
  }
}
phoneNav.addEventListener('change', placeHistory);
compactNav.addEventListener('change', () => {
  if (!phoneNav.matches) history.open = !compactNav.matches;
});
placeHistory();

$('.bottom-nav').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button && !button.disabled) button.focus({ preventScroll: true });
}, { capture: true });

function openDialog(dialog) {
  dialog.showModal();
  dialog.querySelector('[autofocus]')?.focus({ preventScroll: true });
}

$('#open-history').onclick = () => openDialog(historyDialog);
for (const button of optionsButtons) {
  button.onclick = () => {
    if (!$('#add-entry').disabled) openDialog(entryOptions);
  };
}
entryOptions.onkeydown = (event) => {
  if (event.key === 'Enter' && !event.isComposing && event.target.matches('input')) {
    event.preventDefault();
    entryOptions.close();
  }
};

function showView(view) {
  $('.columns').dataset.view = view;
  for (const button of views) button.setAttribute('aria-pressed', String(button.dataset.view === view));
}

for (const button of views) {
  button.onclick = () => showView(button.dataset.view);
}

function el(tag, value, className) {
  const element = document.createElement(tag);
  if (value != null) element.textContent = value;
  if (className) element.className = className;
  return element;
}

function fields(form) {
  return Object.fromEntries(new FormData(form));
}

function fill(form, values) {
  for (const [name, value] of Object.entries(values)) form.elements.namedItem(name).value = value;
}

class InputError extends Error {}

function grams(value, label, { allowZero = true } = {}) {
  const text = String(value).trim();
  if (!/^(?:\d{1,7}(?:[.,]\d{0,3})?|[.,]\d{1,3})$/.test(text)) {
    throw new InputError(label + ' cần là số có tối đa 3 chữ số lẻ.');
  }
  const [whole, fractional = ''] = text.replace(',', '.').split('.');
  const result = Number(whole) * 1000 + Number(fractional.padEnd(3, '0'));
  if (!allowZero && !result) throw new InputError(label + ' phải lớn hơn 0.');
  return result;
}

function integer(value, label) {
  if (!/^\d{1,9}$/.test(value)) throw new InputError(label + ' cần là số nguyên không âm.');
  return Number(value);
}

function parsePrice(value, inThousands) {
  const text = value.trim();
  if (!text) return null;
  if (!inThousands && !/k$/i.test(text)) return integer(text, 'Đơn giá');
  const amount = grams(text.replace(/k$/i, '').trimEnd(), 'Đơn giá theo nghìn đồng');
  if (amount > 999999999) throw new InputError('Đơn giá tối đa là 999.999.999 đ/kg.');
  return amount;
}

const priceInput = $('#session-price');
const priceUnit = $('#price-thousands');

function syncPricePreview() {
  const preview = $('#price-preview');
  priceUnit.setAttribute('aria-pressed', String(priceInThousands || /k$/i.test(priceInput.value.trim())));
  let amount;
  try {
    amount = parsePrice(priceInput.value, priceInThousands);
  } catch {
    amount = null;
  }
  preview.hidden = amount == null;
  preview.textContent = amount == null ? '' : money.format(amount) + '/kg';
}

priceInput.addEventListener('input', syncPricePreview);
priceUnit.onclick = () => {
  const text = priceInput.value.trim();
  if (/k$/i.test(text)) {
    priceInput.value = text.slice(0, -1).trimEnd();
    priceInThousands = false;
  } else {
    priceInThousands = !priceInThousands;
  }
  syncPricePreview();
};

function kg(g) {
  return quantities.format(g / 1000) + ' kg';
}

function code(number) {
  return '#' + String(number).padStart(3, '0');
}

function totals(items) {
  const sum = items.reduce((result, item) => {
    result.gross += item.gross;
    result.tare += item.tare;
    return result;
  }, { gross: 0, tare: 0 });
  return { ...sum, net: sum.gross - sum.tare, count: items.length };
}

function payable(net, price) {
  return (BigInt(net) * BigInt(price) + 500n) / 1000n;
}

function validWeight(values, defaultTare) {
  const gross = grams(values.gross, 'Khối lượng thô', { allowZero: false });
  const tare = values.tare.trim() ? grams(values.tare, 'Bì') : defaultTare;
  if (tare > gross) throw new InputError('Bì không thể lớn hơn khối lượng thô.');
  return { gross, tare, grade: values.grade, note: values.note.trim() };
}

function defaultTare(session, grade) {
  return session.gradeTares?.[grade] ?? session.tare;
}

function report(error, element) {
  if (error instanceof InputError && element) {
    element.textContent = error.message;
    return;
  }
  const warning = $('#storage-error');
  warning.hidden = false;
  warning.textContent = 'Chưa lưu được dữ liệu trên thiết bị. Giữ trang đang mở và thử lại.';
  console.error(error);
}

async function change(id, update, create = false) {
  const updated = await writeSession(id, (current) => {
    if (!current && !create) throw new InputError('Phiên này đã bị xóa. Hãy tải lại danh sách phiên.');
    return update(current);
  });
  if (updated === null) sessions.delete(id);
  else sessions.set(id, updated);
  $('#storage-error').hidden = true;
  return updated;
}

function sortedSessions() {
  return [...sessions.values()].sort((a, b) => b.date.localeCompare(a.date));
}

function renderHistory() {
  const list = el('div', null, 'history-list');
  const search = $('#search');
  search.hidden = sessions.size === 0;
  if (search.hidden) search.value = '';
  const query = search.value.trim().toLocaleLowerCase('vi');
  for (const session of sortedSessions()) {
    const date = shortDate.format(new Date(session.date));
    const key = [session.buyer, session.fruit, session.date, date].join(' ').toLocaleLowerCase('vi');
    if (!key.includes(query)) continue;
    const button = el('button', session.buyer, 'history-item');
    button.setAttribute('aria-current', String(session.id === activeId));
    button.append(el('small', session.fruit + ' · ' + date));
    button.onclick = () => {
      if (historyDialog.open) historyDialog.close();
      showSession(session.id);
      if (compactNav.matches && !phoneNav.matches) history.open = false;
    };
    const edit = el('button', 'Sửa', 'history-edit');
    edit.setAttribute('aria-label', 'Sửa phiên ' + session.buyer + ' · ' + date);
    edit.onclick = () => openSessionForm(session);
    const row = el('div', null, 'history-row');
    row.classList.toggle('is-current', session.id === activeId);
    row.append(button, edit);
    list.append(row);
  }
  if (!list.childElementCount) {
    const empty = el('div', null, 'history-empty');
    if (search.hidden) {
      const icon = el('span', '▥', 'history-empty-icon');
      icon.setAttribute('aria-hidden', 'true');
      empty.append(icon, el('strong', 'Chưa có phiên cân'),
        el('p', 'Tạo phiên đầu tiên để bắt đầu ghi cân.'));
    } else {
      empty.append(el('strong', 'Không tìm thấy phiên'),
        el('p', 'Thử tên thương lái hoặc ngày khác.'));
    }
    list.append(empty);
  }
  $('#sessions').replaceChildren(list);
}

function showSession(id) {
  activeId = id;
  const session = sessions.get(id);
  showView('weigh');
  if (entryOptions.open) entryOptions.close();
  for (const button of [...views, ...optionsButtons]) button.disabled = !session;
  $('#empty').hidden = Boolean(session);
  $('#active').hidden = !session;
  renderHistory();
  try {
    if (session) sessionStorage.setItem('thu-can-session', id);
    else sessionStorage.removeItem('thu-can-session');
  } catch {}
  if (!session) return;
  $('#session-name').textContent = session.buyer;
  const date = new Date(session.date);
  $('#session-date').dateTime = session.date;
  $('#session-day').textContent = shortDate.format(date);
  $('#session-hour').textContent = shortTime.format(date);
  $('#session-meta').textContent = session.fruit + ' · Bì mặc định ' + kg(session.tare)
    + (session.price == null ? '' : ' · ' + money.format(session.price) + '/kg')
    + (session.recorder ? ' · Ghi cân: ' + session.recorder : '');
  fill(entry, session.draft ?? blankDraft);
  fill(compare, session.compare ?? blankCompare);
  $('#entry-message').textContent = '';
  renderSession(session);
}

function metric(label, value, emphasis = false) {
  const item = el('div', null, emphasis ? 'metric emphasis' : 'metric');
  item.style.setProperty('--metric-length', String(value.length));
  item.append(el('span', label), el('strong', value));
  return item;
}

function renderSession(session) {
  const sum = totals(session.items);
  const metrics = $('#metrics');
  const values = [
    quantities.format(sum.count),
    quantities.format(sum.gross / 1000),
    quantities.format(sum.net / 1000),
    quantities.format(session.price == null ? sum.tare / 1000 : payable(sum.net, session.price))
  ];
  metrics.classList.toggle('metrics-wide', values.some((value) => value.length >= 9));
  metrics.replaceChildren(
    metric('Số mã cân', values[0]),
    metric('Ký thô (kg)', values[1]),
    metric('Ký thực (kg)', values[2], true),
    metric(session.price == null ? 'Tổng bì (kg)' : 'Thành tiền (đ)', values[3])
  );
  $('#next-code').textContent = code(session.next);
  $('#undo').disabled = !session.undo;
  updateTare(session);
  renderLedger(session);
  renderComparison(session);
}

function updateTare(session) {
  entry.elements.tare.placeholder = quantities.format(defaultTare(session, entry.elements.grade.value) / 1000);
}

function renderLedger(session) {
  const ledger = $('#ledger');
  const openGroups = new Set(
    [...ledger.querySelectorAll('details[open]')].map((group) => group.dataset.key)
  );
  const numbered = new Map();
  for (const item of session.items) {
    const group = Math.floor((item.number - 1) / 10);
    if (!numbered.has(group)) numbered.set(group, []);
    numbered.get(group).push(item);
  }
  const groups = [...numbered.entries()].sort(([a], [b]) => b - a);
  const content = groups.map(([group, items], index) => {
    const details = el('details');
    details.dataset.key = session.id + ':' + group;
    details.open = index === 0 || openGroups.has(details.dataset.key);
    const start = group * 10 + 1;
    const summary = el('summary', code(start) + ' – ' + code(start + 9));
    summary.append(el('span', kg(totals(items).net) + ' thực'));
    details.append(summary);
    for (const item of [...items].sort((a, b) => b.number - a.number)) {
      const row = el('div', null, 'item');
      const body = el('div', null, 'item-body');
      body.append(
        el('strong', kg(item.gross - item.tare) + ' thực'),
        el('small', kg(item.gross) + ' thô · bì ' + kg(item.tare) + ' · ' + item.grade)
      );
      if (item.recordedAt || item.recorder) {
        const metadata = el('small', null, 'item-recorded');
        if (item.recordedAt) {
          const recorded = new Date(item.recordedAt);
          const time = el('time', shortTime.format(recorded) + ' · ' + shortDate.format(recorded));
          time.dateTime = item.recordedAt;
          metadata.append(time);
        }
        if (item.recorder) metadata.append((item.recordedAt ? ' · ' : '') + item.recorder);
        body.append(metadata);
      }
      if (item.note) body.append(el('small', item.note, 'item-note'));
      const actions = el('div', null, 'item-actions');
      const edit = el('button', 'Sửa', 'text-button');
      edit.setAttribute('aria-label', 'Sửa mã ' + code(item.number));
      edit.onclick = () => openEdit(item);
      const remove = el('button', 'Xóa', 'text-button delete');
      remove.setAttribute('aria-label', 'Xóa mã ' + code(item.number));
      remove.onclick = () => updateLedger(session.id, (current) => {
        const previous = current.items.find((record) => record.number === item.number);
        if (!previous) throw new InputError('Mã cân này đã được xóa.');
        current.items = current.items.filter((record) => record.number !== item.number);
        current.undo = { number: item.number, previous };
        return current;
      }, 'Đã xóa ' + code(item.number) + '. Có thể hoàn tác.');
      actions.append(edit, remove);
      row.append(el('strong', code(item.number), 'item-code'), body, actions);
      details.append(row);
    }
    return details;
  });
  ledger.replaceChildren(...(content.length ? content : [el('p', 'Chưa có mã cân. Nhập số ký để bắt đầu.', 'muted')]));
}

function renderComparison(session) {
  const status = $('#comparison');
  const { count, net } = fields(compare);
  status.classList.remove('mismatch');
  const isEmpty = !count.trim() && !net.trim();
  status.classList.toggle('is-empty', isEmpty);
  if (isEmpty) {
    status.textContent = 'Nhập số bên lái để đối chiếu.';
    return;
  }
  const sum = totals(session.items);
  try {
    const deltas = [];
    if (count.trim()) deltas.push([sum.count - integer(count.trim(), 'Số mã'), (value) => value + ' mã']);
    if (net.trim()) deltas.push([sum.net - grams(net, 'Tổng ký thực'), kg]);
    status.classList.toggle('mismatch', deltas.some(([difference]) => difference !== 0));
    status.textContent = deltas.map(([difference, format]) => (
      difference ? 'Sổ mình ' + (difference > 0 ? 'hơn ' : 'thiếu ') + format(Math.abs(difference))
        : 'Khớp ' + format(0).replace(/^0 /, '')
    )).join(' · ');
  } catch (error) {
    status.textContent = error.message;
    status.classList.add('mismatch');
  }
}

async function updateLedger(id, update, message) {
  try {
    const session = await change(id, update);
    if (id === activeId) {
      renderSession(session);
      $('#entry-message').textContent = message;
    }
  } catch (error) {
    report(error, $('#entry-message'));
  }
}

function localDateTime(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function syncSessionDateDisplay() {
  const { date, time } = fields(opening);
  const [year, month, day] = date.split('-');
  $('#sale-date-label').textContent = date ? day + '/' + month + '/' + year : 'Chọn ngày';
  $('#sale-time-label').textContent = time || 'Chọn giờ';
}

for (const name of ['date', 'time']) {
  const input = opening.elements[name];
  input.addEventListener('input', syncSessionDateDisplay);
  input.addEventListener('change', syncSessionDateDisplay);
}

function openSessionForm(session) {
  if (historyDialog.open) historyDialog.close();
  editingSessionId = session?.id;
  opening.reset();
  priceInThousands = false;
  opening.querySelector('details').open = false;
  opening.querySelector('.form-message').textContent = '';
  $('#session-form-title').textContent = session ? 'Sửa phiên cân' : 'Tạo phiên cân';
  $('#save-session').textContent = session ? 'Lưu thay đổi' : 'Tạo phiên';
  $('#session-delete-action').hidden = !session;
  $('#session-edit-note').hidden = !session;
  const [date, time] = localDateTime(session ? new Date(session.date) : undefined).split('T');
  fill(opening, { date, time });
  syncSessionDateDisplay();
  if (session) {
    fill(opening, {
      buyer: session.buyer, fruit: session.fruit, recorder: session.recorder ?? '',
      price: session.price ?? '', tare: session.tare / 1000
    });
    for (const [grade, field] of Object.entries(tareFields)) {
      const tare = session.gradeTares?.[grade];
      if (tare != null) opening.elements[field].value = tare / 1000;
    }
  }
  syncPricePreview();
  openDialog(sessionDialog);
}

for (const button of document.querySelectorAll('.new-session')) {
  button.disabled = true;
  button.onclick = () => openSessionForm();
}
for (const button of document.querySelectorAll('.close')) {
  button.onclick = () => button.closest('dialog').close();
}

opening.onsubmit = async (event) => {
  event.preventDefault();
  const save = $('#save-session');
  const remove = $('#delete-session');
  if (save.disabled) return;
  const values = fields(opening);
  const existingId = editingSessionId;
  save.disabled = remove.disabled = true;
  try {
    if (!values.buyer.trim() || !values.fruit.trim()) throw new InputError('Nhập thương lái và loại trái cây.');
    const local = values.date + 'T' + values.time;
    const date = new Date(local);
    if (!Number.isFinite(date.getTime())) throw new InputError('Ngày giờ bán không hợp lệ.');
    const gradeTares = {};
    for (const [grade, field] of Object.entries(tareFields)) {
      if (values[field].trim()) gradeTares[grade] = grams(values[field], 'Bì ' + grade);
    }
    const id = existingId ?? crypto.randomUUID();
    const details = {
      buyer: values.buyer.trim(), fruit: values.fruit.trim(), recorder: values.recorder.trim(),
      date: date.toISOString(), gradeTares,
      price: parsePrice(values.price, priceInThousands),
      tare: values.tare.trim() ? grams(values.tare, 'Bì mặc định') : 0
    };
    await change(id, (current) => {
      if (current) {
        if (local === localDateTime(new Date(current.date))) details.date = current.date;
        return { ...current, ...details };
      }
      return {
        id, ...details, items: [], next: 1, draft: { ...blankDraft }, compare: { ...blankCompare }, undo: null
      };
    }, !existingId);
    sessionDialog.close();
    if (!existingId || existingId === activeId) showSession(id);
    else renderHistory();
  } catch (error) {
    report(error, opening.querySelector('.form-message'));
  } finally {
    save.disabled = remove.disabled = false;
  }
};

function showDeleteSummary(session) {
  deleteTarget = { id: session.id, buyer: session.buyer, count: session.items.length };
  $('#delete-session-summary').textContent = 'Phiên «' + session.buyer + '» và '
    + quantities.format(session.items.length) + ' mã cân sẽ bị xóa vĩnh viễn.';
}

$('#delete-session').onclick = () => {
  const session = sessions.get(editingSessionId);
  if (!session) return;
  showDeleteSummary(session);
  deleting.querySelector('.form-message').textContent = '';
  openDialog(deleteSessionDialog);
};

deleting.onsubmit = async (event) => {
  event.preventDefault();
  const button = deleting.querySelector('button[type="submit"]');
  if (button.disabled) return;
  button.disabled = true;
  const target = deleteTarget;
  const feedback = deleting.querySelector('.form-message');
  try {
    await change(target.id, (current) => {
      if (current.items.length !== target.count || current.buyer !== target.buyer) {
        showDeleteSummary(current);
        throw new InputError('Phiên đã thay đổi. Kiểm tra lại trước khi xóa.');
      }
      return null;
    });
    deleteSessionDialog.close();
    sessionDialog.close();
    if (target.id === activeId) showSession(sortedSessions()[0]?.id);
    else renderHistory();
  } catch (error) {
    if (error instanceof InputError) report(error, feedback);
    else {
      feedback.textContent = 'Chưa xóa được phiên. Hãy thử lại.';
      console.error(error);
    }
  } finally {
    button.disabled = false;
  }
};

$('#search').oninput = renderHistory;
async function saveDraft() {
  const id = activeId;
  const draft = fields(entry);
  const version = ++saveMessage;
  updateTare(sessions.get(id));
  try {
    await change(id, (session) => ({ ...session, draft }));
    if (id === activeId && version === saveMessage) $('#entry-message').textContent = 'Đã lưu bản nháp trên thiết bị.';
  } catch (error) {
    report(error, $('#entry-message'));
  }
}
entry.oninput = saveDraft;
entryOptions.oninput = saveDraft;

for (const key of ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫']) {
  const button = el('button', key);
  button.type = 'button';
  if (key === '⌫') button.setAttribute('aria-label', 'Xóa chữ số cuối');
  button.onclick = () => {
    const input = entry.elements.gross;
    if (key === '⌫') input.value = input.value.slice(0, -1);
    else if (input.value.length < input.maxLength && (key !== ',' || !/[.,]/.test(input.value))) input.value += key;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  $('#keypad').append(button);
}

entry.onsubmit = async (event) => {
  event.preventDefault();
  if (entryOptions.open) return;
  const id = activeId;
  const values = fields(entry);
  const recordedAt = new Date().toISOString();
  const controls = [...entry.elements, ...optionsButtons];
  controls.forEach((control) => { control.disabled = true; });
  ++saveMessage;
  let added;
  try {
    const session = await change(id, (current) => {
      added = current.next;
      const item = {
        ...validWeight(values, defaultTare(current, values.grade)),
        number: added,
        recordedAt,
        recorder: current.recorder ?? ''
      };
      current.items.push(item);
      current.next += 1;
      current.draft = { ...blankDraft, grade: item.grade };
      current.undo = { number: added, previous: null };
      return current;
    });
    if (id === activeId) {
      fill(entry, session.draft);
      renderSession(session);
      $('#entry-message').textContent = 'Đã lưu mã ' + code(added) + ' trên thiết bị.';
    }
  } catch (error) {
    report(error, $('#entry-message'));
  } finally {
    controls.forEach((control) => { control.disabled = false; });
  }
};

$('#undo').onclick = () => updateLedger(activeId, (current) => {
  if (!current.undo) throw new InputError('Không có thao tác để hoàn tác.');
  const { number, previous } = current.undo;
  current.items = current.items.filter((item) => item.number !== number);
  if (previous) current.items.push(previous);
  current.undo = null;
  return current;
}, 'Đã hoàn tác thao tác gần nhất.');

function openEdit(item) {
  editNumber = item.number;
  $('#edit-title').textContent = 'Sửa mã ' + code(item.number);
  fill(editing, {
    gross: item.gross / 1000, tare: item.tare / 1000, grade: item.grade,
    recorder: item.recorder ?? '', note: item.note
  });
  editing.querySelector('.form-message').textContent = '';
  openDialog($('#edit-dialog'));
}

editing.onsubmit = async (event) => {
  event.preventDefault();
  const button = event.submitter;
  const id = activeId;
  const number = editNumber;
  const values = fields(editing);
  if (button) button.disabled = true;
  try {
    if (!values.tare.trim()) throw new InputError('Nhập bì hoặc điền 0 nếu không trừ bì.');
    const session = await change(id, (current) => {
      const index = current.items.findIndex((item) => item.number === number);
      if (index < 0) throw new InputError('Mã cân này đã được xóa.');
      current.undo = { number, previous: current.items[index] };
      current.items[index] = {
        ...current.items[index], ...validWeight(values, 0), recorder: values.recorder.trim()
      };
      return current;
    });
    $('#edit-dialog').close();
    if (id === activeId) renderSession(session);
  } catch (error) {
    report(error, editing.querySelector('.form-message'));
  } finally {
    if (button) button.disabled = false;
  }
};

compare.onsubmit = (event) => event.preventDefault();
compare.oninput = async () => {
  const id = activeId;
  const values = fields(compare);
  renderComparison(sessions.get(id));
  try {
    await change(id, (session) => ({ ...session, compare: values }));
  } catch (error) {
    report(error);
  }
};

function summary(session) {
  const sum = totals(session.items);
  return [
    'THU CÂN · BẢNG KÊ',
    session.buyer + ' · ' + session.fruit,
    dated.format(new Date(session.date)),
    'Tổng số mã: ' + sum.count,
    'Ký thô: ' + kg(sum.gross),
    'Tổng bì: ' + kg(sum.tare),
    'Ký thực: ' + kg(sum.net),
    'Đơn giá: ' + (session.price == null ? 'Chưa nhập' : money.format(session.price) + '/kg'),
    'Thành tiền: ' + (session.price == null ? 'Chưa tính' : money.format(payable(sum.net, session.price)))
  ].join('\n');
}

$('#share').onclick = async () => {
  const text = summary(sessions.get(activeId));
  if (navigator.share) {
    try {
      await navigator.share({ title: 'Bảng kê Thu Cân', text });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  $('#summary-text').value = text;
  $('#share-message').textContent = '';
  openDialog($('#share-dialog'));
};

$('#copy').onclick = async () => {
  const output = $('#summary-text');
  try {
    await navigator.clipboard.writeText(output.value);
    $('#share-message').textContent = 'Đã sao chép bảng kê.';
  } catch {
    output.select();
    $('#share-message').textContent = 'Bạn có thể sao chép phần văn bản đang được chọn.';
  }
};

function csvCell(value) {
  let text = String(value);
  if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

$('#export').onclick = () => {
  const session = sessions.get(activeId);
  const sum = totals(session.items);
  const rows = [
    ['Thương lái', session.buyer], ['Loại trái cây', session.fruit], ['Ngày giờ', dated.format(new Date(session.date))],
    ['Tổng mã', sum.count], ['Ký thô', sum.gross / 1000], ['Tổng bì', sum.tare / 1000], ['Ký thực', sum.net / 1000],
    ['Đơn giá (đ/kg)', session.price ?? ''], ['Thành tiền (đ)', session.price == null ? '' : payable(sum.net, session.price)],
    ['Số mã bên lái', session.compare?.count ?? ''], ['Tổng ký thực bên lái', session.compare?.net ?? ''], [],
    ['Mã cân', 'Ký thô', 'Bì', 'Ký thực', 'Phân loại', 'Người ghi', 'Ngày giờ ghi', 'Ghi chú'],
    ...[...session.items].sort((a, b) => a.number - b.number).map((item) => [
      item.number, item.gross / 1000, item.tare / 1000, (item.gross - item.tare) / 1000, item.grade,
      item.recorder ?? '', item.recordedAt ? dated.format(new Date(item.recordedAt)) : '', item.note
    ])
  ];
  const csv = '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = el('a');
  link.href = url;
  link.download = 'thu-can-' + session.date.slice(0, 10) + '-' + session.id.slice(0, 8) + '.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};

function connection() {
  const badge = $('#connection');
  badge.textContent = navigator.onLine ? 'Có mạng' : 'Mất mạng';
  badge.dataset.online = String(navigator.onLine);
  badge.parentElement.dataset.online = badge.dataset.online;
}

async function start() {
  connection();
  addEventListener('online', connection);
  addEventListener('offline', connection);
  try {
    const stored = await readSessions();
    sessions = new Map(stored.map((session) => [session.id, session]));
    let preferred;
    try { preferred = sessionStorage.getItem('thu-can-session'); } catch {}
    showSession(sessions.has(preferred) ? preferred : sortedSessions()[0]?.id);
    document.querySelectorAll('.new-session').forEach((button) => { button.disabled = false; });
  } catch (error) {
    report(error);
  }

  const offline = $('#offline');
  if (!('serviceWorker' in navigator)) {
    offline.textContent = 'Cần HTTPS để chuẩn bị dùng offline.';
    return;
  }
  try {
    let controller = navigator.serviceWorker.controller;
    const ready = () => {
      if (navigator.serviceWorker.controller) {
        offline.textContent = '● Sẵn sàng offline';
        offline.dataset.ready = 'true';
      }
    };
    const reload = $('#reload-app');
    reload.onclick = () => location.reload();
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      const next = navigator.serviceWorker.controller;
      if (next && controller && next !== controller) {
        reload.hidden = false;
        history.dataset.update = 'true';
        const historyButton = $('#open-history');
        historyButton.dataset.update = 'true';
        historyButton.setAttribute('aria-label', 'Phiên, có bản cập nhật');
      }
      controller = next;
      ready();
    });
    await navigator.serviceWorker.register('./sw.js');
    ready();
  } catch (error) {
    offline.textContent = 'Chưa chuẩn bị được offline. Thử tải lại khi có mạng.';
    console.error(error);
  }
}

start();
