(function () {
  'use strict';

  async function apiFetch(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = Object.assign(
      {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      options.headers || {}
    );

    let body = options.body;
    if (body !== undefined && body !== null && typeof body === 'object' && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }

    const res = await fetch(url, {
      method,
      headers,
      body,
      credentials: 'same-origin',
    });

    const contentType = res.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const data = isJson ? await res.json().catch(() => null) : null;

    if (res.status === 401 && !options.skipAuthRedirect) {
      if (!window.location.pathname.endsWith('/login.html') && window.location.pathname !== '/login') {
        window.location.replace('/login.html');
      }
    }

    if (!res.ok) {
      const err = new Error(data?.message || 'Request failed. Please try again.');
      err.status = res.status;
      err.code = data?.code || 'REQUEST_ERROR';
      err.fieldErrors = data?.fieldErrors || null;
      err.requestId = data?.requestId || null;
      throw err;
    }

    return data;
  }

  window.PPA_API = { apiFetch };
})();
