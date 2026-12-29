(function () {
  'use strict';

  const { apiFetch } = window.PPA_API;
  const { clearFieldErrors, applyFieldErrors } = window.PPA_UI;

  const tabLogin = document.getElementById('tab-login');
  const tabSignup = document.getElementById('tab-signup');
  const loginForm = document.getElementById('login-form');
  const signupForm = document.getElementById('signup-form');
  const loginAlert = document.getElementById('login-alert');
  const signupAlert = document.getElementById('signup-alert');
  const signupPassword = document.getElementById('signup-password');
  const strengthMeter = document.getElementById('strength-meter');
  const strengthLabel = document.getElementById('strength-label');

  function setMode(mode) {
    const isLogin = mode === 'login';
    tabLogin.setAttribute('aria-selected', String(isLogin));
    tabSignup.setAttribute('aria-selected', String(!isLogin));
    loginForm.hidden = !isLogin;
    signupForm.hidden = isLogin;
    loginAlert.hidden = true;
    signupAlert.hidden = true;
    clearFieldErrors(loginForm);
    clearFieldErrors(signupForm);

    const firstInput = isLogin
      ? document.getElementById('login-email')
      : document.getElementById('signup-name');
    if (firstInput) firstInput.focus();
  }

  tabLogin.addEventListener('click', () => setMode('login'));
  tabSignup.addEventListener('click', () => setMode('signup'));

  // Support deep linking via #signup
  if (window.location.hash === '#signup') {
    setMode('signup');
  }

  // Show/hide password toggles
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-password');
      const input = document.getElementById(targetId);
      if (!input) return;
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      btn.textContent = showing ? 'Show' : 'Hide';
      btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      input.focus();
    });
  });

  // Password strength hint
  function scorePassword(value) {
    if (!value) return { level: 0, label: 'Min 8 characters' };
    if (value.length < 8) return { level: 1, label: 'Too short (min 8)' };
    let score = 1;
    if (value.length >= 12) score += 1;
    if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
    if (/\d/.test(value) || /[^A-Za-z0-9]/.test(value)) score += 1;
    const labels = ['', 'Weak', 'Fair', 'Good', 'Strong'];
    return { level: Math.min(4, score), label: labels[Math.min(4, score)] };
  }

  if (signupPassword && strengthMeter && strengthLabel) {
    signupPassword.addEventListener('input', () => {
      const result = scorePassword(signupPassword.value);
      strengthMeter.setAttribute('data-level', String(result.level));
      strengthLabel.textContent = result.label;
    });
  }

  function showAlert(el, message) {
    el.textContent = message;
    el.hidden = false;
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginAlert.hidden = true;
    clearFieldErrors(loginForm);

    const submitBtn = document.getElementById('login-submit');
    const email = loginForm.email.value.trim();
    const password = loginForm.password.value;
    const rememberMe = Boolean(loginForm.rememberMe.checked);

    const localErrors = {};
    if (!email) localErrors.email = ['Please enter your email address.'];
    if (!password) localErrors.password = ['Please enter your password.'];
    if (Object.keys(localErrors).length > 0) {
      applyFieldErrors(loginForm, localErrors);
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in...';
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: { email, password, rememberMe },
        skipAuthRedirect: true,
      });
      window.location.replace('/');
    } catch (err) {
      if (err.fieldErrors) applyFieldErrors(loginForm, err.fieldErrors);
      showAlert(loginAlert, err.message);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In';
    }
  });

  signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    signupAlert.hidden = true;
    clearFieldErrors(signupForm);

    const submitBtn = document.getElementById('signup-submit');
    const name = signupForm.name.value.trim();
    const email = signupForm.email.value.trim();
    const password = signupForm.password.value;
    const ppaName = signupForm.ppaName.value.trim();
    const rememberMe = Boolean(signupForm.rememberMe.checked);

    const localErrors = {};
    if (!name) localErrors.name = ['Please enter your full name.'];
    if (!email) localErrors.email = ['Please enter a valid email address.'];
    if (password.length < 8) localErrors.password = ['Password must be at least 8 characters.'];
    if (Object.keys(localErrors).length > 0) {
      applyFieldErrors(signupForm, localErrors);
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating account...';
    try {
      const data = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: { name, email, password, ppaName, rememberMe },
        skipAuthRedirect: true,
      });
      try {
        window.sessionStorage.setItem('ppa_show_privacy_note', data?.user?.id || '1');
      } catch {
        // ignore storage restrictions
      }
      window.location.replace('/');
    } catch (err) {
      if (err.fieldErrors) applyFieldErrors(signupForm, err.fieldErrors);
      showAlert(signupAlert, err.message);
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Account';
    }
  });
})();
