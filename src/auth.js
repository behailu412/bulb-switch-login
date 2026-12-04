/**
 * Streamlined Authentication Console controller for the 3D circular portal.
 * Supports Sign In (front face), Sign Up (back face via 3D diameter flip),
 * salted Web Crypto SHA-256 local demo account storage, and authenticated state.
 */

const STORAGE_KEY = 'lumen_atelier_accounts_v2';

function loadAccounts() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage parse failure
  }
  return [];
}

function saveAccounts(accounts) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // ignore private mode write error
  }
}

function randomHex(byteLength = 16) {
  const bytes = new Uint8Array(byteLength);
  if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password, salt) {
  const material = `${salt}:${password}`;
  if (window.crypto && window.crypto.subtle) {
    const encoded = new TextEncoder().encode(material);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic fallback when accessed over non-secure HTTP LAN contexts without crypto.subtle
  let hash = 2166136261;
  for (let i = 0; i < material.length; i++) {
    hash ^= material.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv-${(hash >>> 0).toString(16)}`;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function makeInitials(name) {
  const parts = String(name || 'U').trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return String(name || 'U').slice(0, 2).toUpperCase();
}

export class AuthController {
  constructor(options) {
    this.audio = options.audio;
    this.onBrownout = options.onBrownout || (() => {});
    this.onSuccess = options.onSuccess || (() => {});
    this.onFocusChange = options.onFocusChange || (() => {});
    this.onExtinguish = options.onExtinguish || (() => {});
    this.onFlip = options.onFlip || (() => {});

    this.side = 'front';
    this.activeUser = null;
    this._submitting = false;

    this.portalEl = document.getElementById('auth-portal');
    this.discEl = document.getElementById('circle-disc');
    this.frontFace = document.getElementById('front-face');
    this.backFace = document.getElementById('back-face');

    this.signinContent = document.getElementById('signin-content');
    this.sessionView = document.getElementById('session-view');

    this.loginFeedback = document.getElementById('login-feedback');
    this.signupFeedback = document.getElementById('signup-feedback');

    this.formLogin = document.getElementById('form-login');
    this.formSignup = document.getElementById('form-signup');

    this.loginEmail = document.getElementById('login-email');
    this.loginPass = document.getElementById('login-password');
    this.signupName = document.getElementById('signup-name');
    this.signupEmail = document.getElementById('signup-email');
    this.signupPass = document.getElementById('signup-password');
    this.signupConfirm = document.getElementById('signup-confirm');

    this.sessionAvatar = document.getElementById('session-avatar');
    this.sessionGreeting = document.getElementById('session-greeting');
    this.sessionEmail = document.getElementById('session-email');

    this._bindEvents();
  }

  _bindEvents() {
    document.getElementById('to-signup-btn').addEventListener('click', () => {
      this.flipTo('back');
    });

    document.getElementById('to-login-btn').addEventListener('click', () => {
      this.flipTo('front');
    });

    this.portalEl.querySelectorAll('.peek-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById(btn.dataset.peekFor);
        if (!input) return;
        const reveal = input.type === 'password';
        input.type = reveal ? 'text' : 'password';
        btn.classList.toggle('is-revealed', reveal);
        btn.setAttribute('aria-label', reveal ? 'Hide password' : 'Show password');
        this.audio.playUiTick(reveal ? 1.24 : 0.88);
      });
    });

    this.portalEl.querySelectorAll('input').forEach((input) => {
      input.addEventListener('focus', () => {
        this.onFocusChange(true);
      });
      input.addEventListener('blur', () => {
        setTimeout(() => {
          const active = document.activeElement;
          this.onFocusChange(
            Boolean(active && this.portalEl.contains(active) && active.tagName === 'INPUT')
          );
        }, 40);
      });
      input.addEventListener('input', () => {
        const shell = input.closest('.input-shell');
        if (shell) shell.classList.remove('has-error');
        this._clearFeedback(this.loginFeedback);
        this._clearFeedback(this.signupFeedback);
      });
    });

    this.formLogin.addEventListener('submit', (e) => {
      e.preventDefault();
      void this._handleLogin();
    });

    this.formSignup.addEventListener('submit', (e) => {
      e.preventDefault();
      void this._handleSignup();
    });

    document.getElementById('signout-btn').addEventListener('click', () => {
      this.audio.playUiTick(0.92);
      this.activeUser = null;
      this.sessionView.hidden = true;
      this.signinContent.hidden = false;
      this._clearFeedback(this.loginFeedback);
    });

    document.getElementById('extinguish-btn').addEventListener('click', () => {
      this.activeUser = null;
      this.onExtinguish();
      setTimeout(() => {
        this.sessionView.hidden = true;
        this.signinContent.hidden = false;
        this._clearFeedback(this.loginFeedback);
        this._clearFeedback(this.signupFeedback);
      }, 420);
    });
  }

  flipTo(targetSide) {
    if (this.side === targetSide) return;
    this.side = targetSide;

    this._clearErrors();
    this._clearFeedback(this.loginFeedback);
    this._clearFeedback(this.signupFeedback);

    if (this.portalEl.contains(document.activeElement)) {
      document.activeElement.blur();
    }

    this.discEl.dataset.side = targetSide;
    this.discEl.dataset.anim = targetSide === 'back' ? 'to-back' : 'to-front';

    const showBack = targetSide === 'back';
    this.frontFace.setAttribute('aria-hidden', String(showBack));
    this.frontFace.inert = showBack;
    this.backFace.setAttribute('aria-hidden', String(!showBack));
    this.backFace.inert = !showBack;

    this.audio.playDiscFlip();
    this.onFlip(targetSide);
  }

  _clearErrors() {
    this.portalEl.querySelectorAll('.input-shell.has-error').forEach((el) => {
      el.classList.remove('has-error');
    });
  }

  _clearFeedback(el) {
    el.className = 'auth-feedback';
    el.textContent = '';
  }

  _showFeedback(el, message, type) {
    el.textContent = message;
    el.className = `auth-feedback is-visible ${type === 'error' ? 'is-error' : 'is-success'}`;
  }

  _failValidation(feedbackEl, input, message) {
    if (input) {
      const shell = input.closest('.input-shell');
      if (shell) shell.classList.add('has-error');
      input.focus();
    }
    this._showFeedback(feedbackEl, message, 'error');
    this.onBrownout();
  }

  async _handleLogin() {
    if (this._submitting) return;
    this._clearErrors();

    const email = this.loginEmail.value.trim().toLowerCase();
    const password = this.loginPass.value;

    if (!isValidEmail(email)) {
      this._failValidation(this.loginFeedback, this.loginEmail, 'Enter a valid email address.');
      return;
    }
    if (!password) {
      this._failValidation(this.loginFeedback, this.loginPass, 'Enter your password.');
      return;
    }

    this._submitting = true;
    try {
      const accounts = loadAccounts();
      const found = accounts.find((u) => u.email.toLowerCase() === email);
      if (!found || !found.salt || !found.hash) {
        this._failValidation(this.loginFeedback, this.loginPass, 'Invalid email or password.');
        return;
      }

      const candidateHash = await hashPassword(password, found.salt);
      if (candidateHash !== found.hash) {
        this._failValidation(this.loginFeedback, this.loginPass, 'Invalid email or password.');
        return;
      }

      this.loginPass.value = '';
      this._enterSession({ name: found.name, email: found.email });
    } finally {
      this._submitting = false;
    }
  }

  async _handleSignup() {
    if (this._submitting) return;
    this._clearErrors();

    const name = this.signupName.value.trim();
    const email = this.signupEmail.value.trim().toLowerCase();
    const password = this.signupPass.value;
    const confirm = this.signupConfirm.value;

    if (name.length < 2) {
      this._failValidation(this.signupFeedback, this.signupName, 'Enter your full name.');
      return;
    }
    if (!isValidEmail(email)) {
      this._failValidation(this.signupFeedback, this.signupEmail, 'Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      this._failValidation(this.signupFeedback, this.signupPass, 'Use at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      this._failValidation(this.signupFeedback, this.signupConfirm, 'Passwords do not match.');
      return;
    }

    this._submitting = true;
    try {
      const accounts = loadAccounts();
      if (accounts.some((u) => u.email.toLowerCase() === email)) {
        this._failValidation(this.signupFeedback, this.signupEmail, 'Email already registered.');
        return;
      }

      const salt = randomHex(16);
      const hash = await hashPassword(password, salt);
      const record = { name, email, salt, hash };
      accounts.push(record);
      saveAccounts(accounts);

      this.signupPass.value = '';
      this.signupConfirm.value = '';

      this._enterSession({ name, email });
    } finally {
      this._submitting = false;
    }
  }

  _enterSession(user) {
    this.activeUser = user;
    const first = String(user.name || 'Friend').trim().split(/\s+/)[0];
    this.sessionAvatar.textContent = makeInitials(user.name);
    this.sessionGreeting.textContent = `Welcome, ${first}`;
    this.sessionEmail.textContent = user.email;
    this.signinContent.hidden = true;
    this.sessionView.hidden = false;

    if (this.side !== 'front') {
      this.flipTo('front');
    }

    this.onSuccess();
  }
}
