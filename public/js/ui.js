(function () {
  'use strict';

  const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');

  function showToast(message, options = {}) {
    const region = document.getElementById('toast-region');
    if (!region) return null;

    const { type = 'info', duration = 4500, actionLabel, onAction } = options;
    const toast = document.createElement('div');
    toast.className = `toast${type === 'error' ? ' toast-error' : type === 'success' ? ' toast-success' : ''}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

    const text = document.createElement('span');
    text.textContent = message;
    toast.appendChild(text);

    let timerId = null;
    const dismiss = () => {
      if (timerId) window.clearTimeout(timerId);
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    };

    if (actionLabel && typeof onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action';
      btn.textContent = actionLabel;
      btn.addEventListener('click', () => {
        dismiss();
        onAction();
      });
      toast.appendChild(btn);
    }

    region.appendChild(toast);
    if (duration > 0) {
      timerId = window.setTimeout(dismiss, duration);
    }

    return { dismiss };
  }

  function createModalController(backdropEl, options = {}) {
    if (!backdropEl) return null;
    const dialogEl = backdropEl.querySelector('.modal-dialog');
    let previousFocus = null;
    let isOpen = false;

    function getFocusable() {
      if (!dialogEl) return [];
      return Array.from(dialogEl.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null
      );
    }

    function onKeyDown(e) {
      if (!isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.key === 'Tab') {
        const focusable = getFocusable();
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    function onBackdropClick(e) {
      if (e.target === backdropEl) {
        close();
      }
    }

    function open() {
      if (isOpen) return;
      isOpen = true;
      previousFocus = document.activeElement;
      backdropEl.hidden = false;
      document.body.classList.add('modal-open');
      document.addEventListener('keydown', onKeyDown);
      backdropEl.addEventListener('click', onBackdropClick);

      if (typeof options.onOpen === 'function') {
        options.onOpen();
      }

      const focusable = getFocusable();
      if (focusable.length > 0) {
        window.requestAnimationFrame(() => focusable[0].focus());
      }
    }

    function close() {
      if (!isOpen) return;
      isOpen = false;
      backdropEl.hidden = true;
      document.body.classList.remove('modal-open');
      document.removeEventListener('keydown', onKeyDown);
      backdropEl.removeEventListener('click', onBackdropClick);

      if (typeof options.onClose === 'function') {
        options.onClose();
      }

      if (previousFocus && typeof previousFocus.focus === 'function') {
        previousFocus.focus();
      }
    }

    backdropEl.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', close);
    });

    return { open, close, isOpen: () => isOpen };
  }

  function clearFieldErrors(form) {
    form.querySelectorAll('.field-error').forEach((el) => {
      el.textContent = '';
    });
    form.querySelectorAll('[aria-invalid="true"]').forEach((el) => {
      el.removeAttribute('aria-invalid');
    });
  }

  function applyFieldErrors(form, fieldErrors) {
    if (!fieldErrors) return;
    Object.entries(fieldErrors).forEach(([field, messages]) => {
      const msg = Array.isArray(messages) ? messages[0] : String(messages);
      const input = form.querySelector(`[name="${field}"]`);
      const errEl = form.querySelector(`[data-error-for="${field}"]`);
      if (input) input.setAttribute('aria-invalid', 'true');
      if (errEl) errEl.textContent = msg;
    });
  }

  function formatDisplayDate(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '—';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return new Intl.DateTimeFormat('en-NG', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(dt);
  }

  window.PPA_UI = {
    showToast,
    createModalController,
    clearFieldErrors,
    applyFieldErrors,
    formatDisplayDate,
  };
})();
