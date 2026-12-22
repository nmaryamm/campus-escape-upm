/**
 * Account rules used by BOTH the login form and the server.
 * The browser check is only for quick feedback; the server check is the real one.
 */
export const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX_BYTES = 72; // bcrypt ignores everything after 72 bytes

export const ACCOUNT_MESSAGES = {
  username: 'Username must be 3-20 letters, numbers or underscores.',
  email: 'Please enter a valid email address.',
  password: `Password must be at least ${PASSWORD_MIN} characters and include a letter and a number.`,
  passwordTooLong: 'Password is too long.',
};

/** Returns an error message, or null when the password is acceptable. */
export function checkNewPassword(password) {
  if (password.length < PASSWORD_MIN || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return ACCOUNT_MESSAGES.password;
  }
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return ACCOUNT_MESSAGES.passwordTooLong;
  }
  return null;
}
