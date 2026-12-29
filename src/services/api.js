/**
 * Talks to the Express backend. Every function returns the response body,
 * or throws an ApiError whose message can be shown to the player.
 */
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status; // 0 = the server could not be reached
  }
}

async function request(method, path, body, options = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        'X-Requested-With': 'campus-escape', // required by the server (CSRF protection)
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      ...options,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check that it is running.');
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Something went wrong. Please try again.');
  return data;
}

// Accounts
export const fetchCurrentUser = async () => (await request('GET', '/auth/me')).user;
export const login = async (details) => (await request('POST', '/auth/login', details)).user;
export const register = async (details) => (await request('POST', '/auth/register', details)).user;
export const logout = () => request('POST', '/auth/logout');

// Progress and leaderboard
export const fetchProgress = () => request('GET', '/progress');
export const fetchLeaderboard = async () => (await request('GET', '/leaderboard')).entries;

// Admin panel (the server refuses these unless the user is an admin)
// Accounts: Create, Read, Update, Delete
export const createUser = async (details) => (await request('POST', '/admin/users', details)).user;
export const fetchAdminUsers = async () => (await request('GET', '/admin/users')).users;
/** changes can hold username, email, role ('player' | 'admin') and isActive (true | false). */
export const updateUser = (userId, changes) => request('PATCH', `/admin/users/${userId}`, changes);
/** Also deletes the player's runs, saved game and badges (ON DELETE CASCADE). */
export const deleteUser = (userId) => request('DELETE', `/admin/users/${userId}`);
/** Removes a finished run, which takes its score off the leaderboard. */
export const deleteScore = (runId) => request('DELETE', `/admin/runs/${runId}`);

// Story Mode runs
export const startRun = () => request('POST', '/runs');
export const finishRun = (runId, result) => request('POST', `/runs/${runId}/finish`, result);
/** Random puzzles for a game that is not recorded. */
export const createGuestPuzzles = async () => (await request('POST', '/puzzles')).puzzles;
export const attemptPuzzle = (puzzleId, { runId, seed, answer }) =>
  request('POST', `/puzzles/${puzzleId}/attempts`, { runId, seed, answer });

export const recordChoice = (runId, sceneId, choiceId) =>
  request('POST', `/runs/${runId}/choices`, { sceneId, choiceId });

// Saved game
export const fetchSave = async () => (await request('GET', '/save')).save;
/** keepalive lets the request finish even while the page is closing. */
export const writeSave = (runId, state, { keepalive = false } = {}) =>
  request('PUT', `/runs/${runId}/save`, state, { keepalive });
