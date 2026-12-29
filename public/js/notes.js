(function () {
  'use strict';

  const { apiFetch } = window.PPA_API;

  const AUTO_SAVE_DELAY_MS = 1500;
  const MAX_CHARS = 20000;

  let userId = null;
  let lastSavedValue = '';
  let saveTimer = null;
  let isSaving = false;
  let hasUnsaved = false;

  const textarea = document.getElementById('shift-notes-input');
  const statusEl = document.getElementById('notes-status');
  const retryBtn = document.getElementById('notes-retry-btn');
  const countEl = document.getElementById('notes-char-count');
  const offlineBanner = document.getElementById('offline-banner');

  function draftKey() {
    return userId ? `ppa_notes_draft_${userId}` : null;
  }

  function formatTime(isoOrDate) {
    if (!isoOrDate) return '';
    const dt = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(dt.getTime())) return '';
    return new Intl.DateTimeFormat('en-NG', {
      timeZone: 'Africa/Lagos',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
      .format(dt)
      .toUpperCase();
  }

  function setStatus(text, stateClass = '', showRetry = false) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = `notes-status${stateClass ? ` ${stateClass}` : ''}`;
    if (retryBtn) retryBtn.hidden = !showRetry;
  }

  function updateCount() {
    if (countEl && textarea) {
      countEl.textContent = `${textarea.value.length.toLocaleString()} / ${MAX_CHARS.toLocaleString()}`;
    }
  }

  function saveDraftLocally(value) {
    const key = draftKey();
    if (!key) return;
    try {
      if (value === lastSavedValue) {
        window.localStorage.removeItem(key);
      } else {
        window.localStorage.setItem(key, value);
      }
    } catch {
      // ignore quota/storage errors
    }
  }

  function clearDraftLocally() {
    const key = draftKey();
    if (!key) return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
  }

  async function saveNotes() {
    if (!textarea || isSaving) return;
    window.clearTimeout(saveTimer);
    saveTimer = null;

    const value = textarea.value;
    if (value === lastSavedValue) {
      hasUnsaved = false;
      clearDraftLocally();
      return;
    }

    if (!navigator.onLine) {
      hasUnsaved = true;
      saveDraftLocally(value);
      setStatus('Offline — saved locally, will retry when online', 'is-offline', true);
      return;
    }

    isSaving = true;
    setStatus('Saving...', 'is-saving', false);

    try {
      const data = await apiFetch('/api/user/notes', {
        method: 'PUT',
        body: { shiftNotes: value },
      });
      lastSavedValue = data.shiftNotes ?? value;
      hasUnsaved = textarea.value !== lastSavedValue;
      if (!hasUnsaved) {
        clearDraftLocally();
      } else {
        saveDraftLocally(textarea.value);
      }
      const timeLabel = formatTime(data.shiftNotesUpdatedAt || new Date());
      setStatus(timeLabel ? `Saved ${timeLabel}` : 'Saved', '', false);
    } catch {
      hasUnsaved = true;
      saveDraftLocally(textarea.value);
      if (!navigator.onLine) {
        setStatus('Offline — saved locally, will retry when online', 'is-offline', true);
      } else {
        setStatus('Save failed — tap Retry', 'is-error', true);
      }
    } finally {
      isSaving = false;
      if (textarea.value !== lastSavedValue && !saveTimer && navigator.onLine && !retryBtn?.hidden === false) {
        // leave retry visible on error; only auto-continue if edited mid-save
      }
    }
  }

  function scheduleSave() {
    window.clearTimeout(saveTimer);
    hasUnsaved = textarea.value !== lastSavedValue;
    saveDraftLocally(textarea.value);
    if (!hasUnsaved) return;

    if (!navigator.onLine) {
      setStatus('Offline — saved locally, will retry when online', 'is-offline', true);
      return;
    }
    setStatus('Unsaved changes...', '', false);
    saveTimer = window.setTimeout(saveNotes, AUTO_SAVE_DELAY_MS);
  }

  function syncOnlineState() {
    const online = navigator.onLine;
    if (offlineBanner) {
      offlineBanner.hidden = online;
    }
    if (online && hasUnsaved) {
      saveNotes();
    }
  }

  if (textarea) {
    textarea.addEventListener('input', () => {
      updateCount();
      scheduleSave();
    });

    textarea.addEventListener('blur', () => {
      if (hasUnsaved) {
        saveNotes();
      }
    });

    // Keep textarea visible above mobile software keyboard
    textarea.addEventListener('focus', () => {
      window.setTimeout(() => {
        if (typeof textarea.scrollIntoView === 'function') {
          textarea.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 250);
    });
  }

  if (retryBtn) {
    retryBtn.addEventListener('click', saveNotes);
  }

  window.addEventListener('online', syncOnlineState);
  window.addEventListener('offline', syncOnlineState);

  window.addEventListener('beforeunload', (e) => {
    if (hasUnsaved || isSaving) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  function init(uid, initialNotes, updatedAt) {
    userId = uid;
    lastSavedValue = typeof initialNotes === 'string' ? initialNotes : '';
    let draft = null;
    try {
      const key = draftKey();
      draft = key ? window.localStorage.getItem(key) : null;
    } catch {
      draft = null;
    }

    if (textarea) {
      if (draft !== null && draft !== lastSavedValue) {
        textarea.value = draft;
        hasUnsaved = true;
        setStatus('Restored unsaved draft — syncing...', 'is-offline', true);
        if (navigator.onLine) saveNotes();
      } else {
        textarea.value = lastSavedValue;
        hasUnsaved = false;
        const t = formatTime(updatedAt);
        setStatus(t ? `Saved ${t}` : 'Auto-saves as you type', '', false);
      }
      updateCount();
    }
    syncOnlineState();
  }

  function clearLocalData() {
    clearDraftLocally();
    hasUnsaved = false;
  }

  window.PPA_NOTES = { init, clearLocalData };
})();
