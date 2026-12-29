/**
 * Admin panel (admin.html).
 *
 * An admin can manage accounts with full CRUD:
 *   - Create: add a new account (player or admin),
 *   - Read:   see every account,
 *   - Update: edit the username and email, change the role, disable or enable
 *             (disabling also logs that person out),
 *   - Delete: remove an account together with its runs, saved game and badges.
 * An admin can also delete a score from the leaderboard.
 *
 * Security notes:
 *   - The real checks happen on the server (requireAdmin in server/middleware/session.js).
 *     This page only hides the controls; it cannot give anyone extra power.
 *   - Text typed by players (usernames, emails) is always added with textContent,
 *     never innerHTML, so a name like <b>x</b> shows as plain text (no XSS).
 */
import './admin.css';
import * as api from '../services/api.js';
import { ACCOUNT_MESSAGES, EMAIL_PATTERN, USERNAME_PATTERN, checkNewPassword } from '../../shared/accountRules.js';

const root = document.getElementById('admin-app');

const EMPTY_NEW_USER = { username: '', email: '', password: '', role: 'player' };

// What the page knows right now. Filled by loadData().
const state = {
  me: null, // the logged-in admin
  users: [],
  scores: [],
  busy: false, // true while a change is being sent, so buttons cannot be double-clicked
  newUser: { ...EMPTY_NEW_USER }, // what is typed in the "Add an account" form
  editing: null, // { id, username, email } while one row is being edited
};

// ---------- Small helpers ----------

/**
 * Makes an HTML element. Text is set with textContent, so it is always safe.
 * Example: h('button', { class: 'btn', text: 'Save', onclick: save })
 */
function h(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = String(value);
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of [children].flat()) {
    if (child !== null && child !== undefined && child !== false) {
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
  }
  return node;
}

/** Turns minutes after midnight into a clock time, for example 95 -> "1:35 AM". */
function formatClock(minutes) {
  const m = Math.max(0, Math.min(360, Math.floor(minutes)));
  const hour = Math.floor(m / 60) || 12;
  return `${hour}:${String(m % 60).padStart(2, '0')} AM`;
}

/** Shows a date from the database (ISO text or a timestamp) as a short local date. */
function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

const BTN = 'rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40';
const BTN_NEUTRAL = `${BTN} border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400`;
const BTN_DANGER = `${BTN} border-rose-500/50 bg-rose-950/60 text-rose-200 hover:bg-rose-900/70`;
const BTN_GOOD = `${BTN} border-emerald-500/50 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/70`;
const CARD = 'rounded-2xl border border-slate-800 bg-slate-950/70 p-4 sm:p-6';
const TH = 'px-3 py-2 text-left font-mono text-[11px] uppercase tracking-wider text-slate-400';
const TD = 'px-3 py-2.5 align-middle';
const INPUT =
  'w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none';

// ---------- Messages ----------

/** Shows a short message at the top of the page. tone is 'ok' or 'error'. */
function showMessage(text, tone = 'ok') {
  const box = document.getElementById('admin-message');
  if (!box) return;
  box.textContent = text;
  box.className = `mb-4 rounded-xl border px-4 py-3 text-sm ${
    tone === 'error'
      ? 'border-rose-500/40 bg-rose-950/60 text-rose-200'
      : 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200'
  }`;
}

/**
 * Handles an error from the server. If the session ended (401) or the user
 * lost the admin role (403), the whole page switches to the matching screen.
 */
function handleError(err) {
  if (err.status === 401) return renderBlocked('logged-out');
  if (err.status === 403) return renderBlocked('not-admin');
  showMessage(err.message, 'error');
}

// ---------- Screens for people who may not use this page ----------

/** Shown when nobody is logged in, or the user is not an admin. */
function renderBlocked(reason) {
  const texts = {
    'logged-out': ['Please log in first', 'Log in with an admin account in the game, then come back to this page.'],
    'not-admin': ['Access refused', 'Only admins can open this page. Your account is a player account.'],
    offline: ['Cannot reach the server', 'Check that the server is running, then refresh this page.'],
  };
  const [title, body] = texts[reason];
  root.replaceChildren(
    h('main', { class: 'mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-6 text-center' }, [
      h('div', { class: 'font-mono text-xs uppercase tracking-[0.3em] text-rose-300', text: 'Admin Panel' }),
      h('h1', { class: 'mt-2 text-3xl font-bold', text: title }),
      h('p', { class: 'mt-3 text-sm text-slate-300', text: body }),
      h('a', { href: '/', class: `${BTN_NEUTRAL} mt-6 inline-block px-5 py-2.5 text-sm`, text: 'Back to the game' }),
    ])
  );
}

// ---------- Actions ----------

/**
 * Sends one change to the server, then reloads the tables.
 * onSuccess runs only if the server accepted the change (for example, to empty a form).
 */
async function runAction(action, successText, onSuccess) {
  if (state.busy) return;
  state.busy = true;
  render();
  try {
    await action();
    onSuccess?.();
    await loadData();
    showMessage(successText);
  } catch (err) {
    state.busy = false;
    render();
    handleError(err);
  }
}

/**
 * Quick checks in the browser, with the same rules as the server (shared/accountRules.js).
 * They only give fast feedback: the server checks everything again.
 */
function checkAccount({ username, email, password }) {
  if (username !== undefined && !USERNAME_PATTERN.test(username.trim())) return ACCOUNT_MESSAGES.username;
  if (email !== undefined && !EMAIL_PATTERN.test(email.trim())) return ACCOUNT_MESSAGES.email;
  if (password !== undefined) return checkNewPassword(password);
  return null;
}

// ----- Create -----
function createAccount(event) {
  event.preventDefault(); // stop the browser from reloading the page
  const details = { ...state.newUser, username: state.newUser.username.trim(), email: state.newUser.email.trim() };
  const problem = checkAccount(details);
  if (problem) return showMessage(problem, 'error');
  if (details.role === 'admin' && !confirm(`Create ${details.username} as an admin? They will be able to manage every account.`)) return;
  runAction(
    () => api.createUser(details),
    `Created ${details.role === 'admin' ? 'admin' : 'player'} account ${details.username}. Give them the password privately.`,
    () => (state.newUser = { ...EMPTY_NEW_USER })
  );
}

// ----- Update -----
function startEdit(user) {
  state.editing = { id: user.id, username: user.username, email: user.email };
  render();
}

function cancelEdit() {
  state.editing = null;
  render();
}

function saveEdit(user) {
  const username = state.editing.username.trim();
  const email = state.editing.email.trim();
  // Send only what really changed.
  const changes = {};
  if (username !== user.username) changes.username = username;
  if (email.toLowerCase() !== user.email.toLowerCase()) changes.email = email;
  if (Object.keys(changes).length === 0) return cancelEdit();
  const problem = checkAccount(changes);
  if (problem) return showMessage(problem, 'error');
  runAction(
    () => api.updateUser(user.id, changes),
    `Saved the changes to ${username}.`,
    () => {
      state.editing = null;
      if (user.id === state.me.id) state.me = { ...state.me, username };
    }
  );
}

// ----- Delete -----
function removeUser(user) {
  const runs = user.finishedRuns === 1 ? '1 finished run' : `${user.finishedRuns} finished runs`;
  const question =
    `Delete the account ${user.username} (${user.email})?\n\n` +
    `This also deletes their ${runs}, saved game and badges, and removes them from the leaderboard. ` +
    'It cannot be undone. To block someone but keep their data, use Disable instead.';
  if (!confirm(question)) return;
  runAction(() => api.deleteUser(user.id), `Deleted the account ${user.username} and everything that belonged to it.`);
}

function changeRole(user, role) {
  if (role === 'admin' && !confirm(`Make ${user.username} an admin? They will be able to manage every account.`)) {
    render(); // puts the drop-down back to the old value
    return;
  }
  runAction(() => api.updateUser(user.id, { role }), `${user.username} is now ${role === 'admin' ? 'an admin' : 'a player'}.`);
}

function toggleActive(user) {
  const enable = !user.isActive;
  if (!enable && !confirm(`Disable ${user.username}? They will be logged out and cannot log in until enabled again.`)) return;
  runAction(
    () => api.updateUser(user.id, { isActive: enable }),
    enable ? `${user.username} can log in again.` : `${user.username} is disabled and was logged out.`
  );
}

function removeScore(score) {
  const what = `${score.playerName}'s escape at ${formatClock(score.escapeMinutes)}`;
  if (!confirm(`Delete ${what}? This cannot be undone.`)) return;
  runAction(
    () => api.deleteScore(score.runId),
    `Deleted ${what}. If they have another escape, their next best one now shows.`
  );
}

// ---------- Tables ----------

function renderUsersTable() {
  if (state.users.length === 0) {
    return h('p', { class: 'text-sm text-slate-400', text: 'No accounts yet.' });
  }
  const rows = state.users.map((user) => {
    const isMe = user.id === state.me.id;
    const isEditing = state.editing?.id === user.id;
    // The server does not let an admin change their own role or status, or delete
    // themselves, so those controls are switched off on the admin's own row.
    const locked = isMe || state.busy;

    const roleSelect = h(
      'select',
      {
        class: 'rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 disabled:opacity-40',
        'aria-label': `Role of ${user.username}`,
        disabled: locked,
        onchange: (e) => changeRole(user, e.target.value),
      },
      ['player', 'admin'].map((role) => h('option', { value: role, selected: user.role === role, text: role }))
    );

    const statusBadge = h('span', {
      class: `rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        user.isActive ? 'bg-emerald-950 text-emerald-300' : 'bg-rose-950 text-rose-300'
      }`,
      text: user.isActive ? 'Active' : 'Disabled',
    });

    const toggleBtn = h('button', {
      class: user.isActive ? BTN_DANGER : BTN_GOOD,
      disabled: locked || isEditing,
      text: user.isActive ? 'Disable' : 'Enable',
      onclick: () => toggleActive(user),
    });

    // Username and email cells: plain text, or text boxes while this row is being edited.
    const editBox = (field, label) =>
      h('input', {
        class: INPUT,
        value: state.editing[field],
        'aria-label': `${label} of ${user.username}`,
        maxlength: field === 'email' ? 254 : 20,
        oninput: (e) => (state.editing[field] = e.target.value),
        onkeydown: (e) => {
          if (e.key === 'Enter') saveEdit(user);
          if (e.key === 'Escape') cancelEdit();
        },
      });
    const nameCell = isEditing
      ? editBox('username', 'Username')
      : [user.username, isMe ? h('span', { class: 'ml-1 text-xs text-sky-300', text: '(you)' }) : null];
    const emailCell = isEditing ? editBox('email', 'Email') : user.email;

    const actions = isEditing
      ? [
          h('button', { class: BTN_GOOD, disabled: state.busy, text: 'Save', onclick: () => saveEdit(user) }),
          h('button', { class: BTN_NEUTRAL, disabled: state.busy, text: 'Cancel', onclick: cancelEdit }),
        ]
      : [
          h('button', { class: BTN_NEUTRAL, disabled: state.busy || state.editing !== null, text: 'Edit', onclick: () => startEdit(user) }),
          toggleBtn,
          h('button', { class: BTN_DANGER, disabled: locked, text: 'Delete', onclick: () => removeUser(user) }),
        ];

    return h('tr', { class: `border-t border-slate-800 text-sm ${isMe ? 'bg-sky-950/40' : ''} ${isEditing ? 'bg-amber-950/30' : ''}` }, [
      h('td', { class: `${TD} font-mono text-xs text-slate-500`, text: user.id }),
      h('td', { class: `${TD} font-semibold` }, nameCell),
      h('td', { class: `${TD} text-slate-300` }, emailCell),
      h('td', { class: TD }, roleSelect),
      h('td', { class: TD }, statusBadge),
      h('td', { class: `${TD} font-mono text-slate-300`, text: user.finishedRuns }),
      h('td', { class: `${TD} text-xs text-slate-400`, text: formatDate(user.createdAt) }),
      h('td', { class: TD }, h('div', { class: 'flex gap-1.5' }, actions)),
    ]);
  });

  return h('div', { class: 'overflow-x-auto' }, [
    h('table', { class: 'w-full min-w-[960px]' }, [
      h('thead', {}, h('tr', {}, ['ID', 'Username', 'Email', 'Role', 'Status', 'Finished runs', 'Joined', 'Actions'].map((t) => h('th', { class: TH, text: t })))),
      h('tbody', {}, rows),
    ]),
  ]);
}

function renderScoresTable() {
  if (state.scores.length === 0) {
    return h('p', { class: 'text-sm text-slate-400', text: 'The leaderboard is empty. Nobody has escaped yet.' });
  }
  const rows = state.scores.map((score, index) =>
    h('tr', { class: 'border-t border-slate-800 text-sm' }, [
      h('td', { class: `${TD} font-mono text-amber-300`, text: `#${index + 1}` }),
      h('td', { class: `${TD} font-semibold`, text: score.playerName }),
      h('td', { class: `${TD} text-sky-300`, text: score.endingTitle }),
      h('td', { class: `${TD} font-mono`, text: formatClock(score.escapeMinutes) }),
      h('td', { class: `${TD} font-mono text-slate-300`, text: `${Number(score.batteryLeft).toFixed(1)}%` }),
      h('td', { class: `${TD} font-mono text-slate-300`, text: `${score.collectiblesCount}/5` }),
      h('td', { class: `${TD} text-xs text-slate-400`, text: formatDate(score.finishedAt) }),
      h('td', { class: TD }, h('button', { class: BTN_DANGER, disabled: state.busy, text: 'Delete', onclick: () => removeScore(score) })),
    ])
  );

  return h('div', { class: 'overflow-x-auto' }, [
    h('table', { class: 'w-full min-w-[720px]' }, [
      h('thead', {}, h('tr', {}, ['Rank', 'Player', 'Ending', 'Escape time', 'Battery', 'Items', 'Finished', ''].map((t) => h('th', { class: TH, text: t })))),
      h('tbody', {}, rows),
    ]),
  ]);
}

/** The "Add an account" form (the C in CRUD). */
function renderCreateForm() {
  const field = (name, label, props) =>
    h('label', { class: 'flex flex-col gap-1 text-xs font-medium text-slate-300' }, [
      label,
      h('input', {
        class: INPUT,
        name,
        value: state.newUser[name],
        required: true,
        oninput: (e) => (state.newUser[name] = e.target.value),
        ...props,
      }),
    ]);

  return h('form', { class: 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_1fr_auto_auto] lg:items-end', onsubmit: createAccount, novalidate: true }, [
    field('username', 'Username', { maxlength: 20, autocomplete: 'off', placeholder: '3-20 letters, numbers or _' }),
    field('email', 'Email', { type: 'email', maxlength: 254, autocomplete: 'off', placeholder: 'name@example.com' }),
    field('password', 'Temporary password', { type: 'password', maxlength: 72, autocomplete: 'new-password', placeholder: '8+ chars, letter + number' }),
    h('label', { class: 'flex flex-col gap-1 text-xs font-medium text-slate-300' }, [
      'Role',
      h(
        'select',
        { class: INPUT, name: 'role', onchange: (e) => (state.newUser.role = e.target.value) },
        ['player', 'admin'].map((role) => h('option', { value: role, selected: state.newUser.role === role, text: role }))
      ),
    ]),
    h('button', { type: 'submit', class: `${BTN_GOOD} py-2 text-sm`, disabled: state.busy, text: 'Create account' }),
  ]);
}

// ---------- Whole page ----------

/** Small number boxes at the top of the page. */
function renderStats() {
  const stat = (label, value) =>
    h('div', { class: 'rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3' }, [
      h('div', { class: 'font-mono text-[11px] uppercase tracking-wider text-slate-400', text: label }),
      h('div', { class: 'mt-1 font-display text-2xl font-bold', text: value }),
    ]);
  return h('div', { class: 'mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4' }, [
    stat('Accounts', state.users.length),
    stat('Admins', state.users.filter((u) => u.role === 'admin').length),
    stat('Disabled', state.users.filter((u) => !u.isActive).length),
    stat('Leaderboard', state.scores.length),
  ]);
}

/** On a phone the tables are wider than the screen, so tell the admin to swipe. */
const swipeHint = () => h('p', { class: 'mb-2 text-[11px] text-amber-200 sm:hidden', text: 'Swipe the table sideways to see every column and button.' });

/** Draws the full admin page from `state`. */
function render() {
  const oldMessage = document.getElementById('admin-message');

  const header = h('header', { class: 'mb-6 flex flex-wrap items-end justify-between gap-4' }, [
    h('div', {}, [
      h('div', { class: 'font-mono text-xs uppercase tracking-[0.3em] text-sky-300', text: 'Campus Escape UPM · After Dark' }),
      h('h1', { class: 'mt-1 text-3xl font-bold', text: 'Admin Panel' }),
      h('p', { class: 'mt-1 text-sm text-slate-400' }, ['Logged in as ', h('span', { class: 'font-semibold text-slate-200', text: state.me.username })]),
    ]),
    h('div', { class: 'flex flex-wrap gap-2' }, [
      h('button', { class: BTN_NEUTRAL, disabled: state.busy, text: 'Refresh', onclick: refresh }),
      h('a', { href: '/', class: BTN_NEUTRAL, text: 'Back to the game' }),
      h('button', { class: BTN_DANGER, text: 'Log out', onclick: logOut }),
    ]),
  ]);

  // Keep the last message on screen while the page redraws.
  const message = h('div', { id: 'admin-message', role: 'status', 'aria-live': 'polite', class: oldMessage?.className || 'hidden' }, oldMessage?.textContent || '');

  root.replaceChildren(
    h('main', { class: 'mx-auto max-w-6xl p-4 sm:p-8' }, [
      header,
      message,
      renderStats(),
      h('section', { class: `${CARD} mb-6` }, [
        h('h2', { class: 'text-xl font-bold', text: 'Add an account' }),
        h('p', { class: 'mb-4 mt-1 text-xs text-slate-400', text: 'Same rules as the register form. The password is stored only as a bcrypt hash.' }),
        renderCreateForm(),
      ]),
      h('section', { class: `${CARD} mb-6` }, [
        h('h2', { class: 'text-xl font-bold', text: 'Accounts' }),
        h('p', { class: 'mb-4 mt-1 text-xs text-slate-400', text: 'Edit, change the role, disable or delete an account. You cannot change your own role or status, or delete yourself, so there is always at least one admin.' }),
        swipeHint(),
        renderUsersTable(),
      ]),
      h('section', { class: CARD }, [
        h('h2', { class: 'text-xl font-bold', text: 'Leaderboard scores' }),
        h('p', { class: 'mb-4 mt-1 text-xs text-slate-400', text: 'Each player\'s best escape, as players see it. Delete a score that looks fake. Disabled players are hidden from the leaderboard.' }),
        swipeHint(),
        renderScoresTable(),
      ]),
    ])
  );
}

// ---------- Loading ----------

/** Gets the accounts and the leaderboard from the server. */
async function loadData() {
  const [users, scores] = await Promise.all([api.fetchAdminUsers(), api.fetchLeaderboard()]);
  state.users = users;
  state.scores = scores;
  state.busy = false;
  render();
}

async function refresh() {
  try {
    await loadData();
    showMessage('Lists are up to date.');
  } catch (err) {
    handleError(err);
  }
}

async function logOut() {
  try {
    await api.logout();
  } finally {
    window.location.href = '/';
  }
}

/** First thing the page does: check who is logged in, then load the data. */
async function start() {
  try {
    const user = await api.fetchCurrentUser();
    if (!user) return renderBlocked('logged-out');
    if (user.role !== 'admin') return renderBlocked('not-admin');
    state.me = user;
    await loadData();
  } catch (err) {
    if (err.status === 0) return renderBlocked('offline');
    if (err.status === 401 || err.status === 403) return handleError(err);
    root.replaceChildren(h('p', { class: 'p-8 text-sm text-rose-300', text: err.message }));
  }
}

root.replaceChildren(h('p', { class: 'p-8 text-sm text-slate-400', text: 'Loading...' }));
start();
