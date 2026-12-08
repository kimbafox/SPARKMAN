'use strict';

(() => {
  const el = id => document.getElementById(id);
  const status = el('account-status');
  const signedIn = el('account-signed-in');
  const signedOut = el('account-signed-out');

  async function request(url, options = {}) {
    const response = await fetch(url, { credentials: 'same-origin', ...options });
    const data = await response.json();
    if (!response.ok) {
      const error = new Error(data.error || 'No se pudo completar la solicitud.');
      error.status = response.status;
      throw error;
    }
    return data;
  }
  function post(url, data) {
    return request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  }
  async function refresh() {
    try {
      const { user } = await request('/api/me');
      signedIn.hidden = false;
      signedOut.hidden = true;
      status.textContent = 'Sesión iniciada: ' + user.nickname;
      el('account-balance').textContent = '—';
      const wallet = await request('/api/profile/wallet');
      el('account-balance').textContent = wallet.balance;
    } catch (error) {
      if (error.status === 401) {
        signedIn.hidden = true;
        signedOut.hidden = false;
        status.textContent = 'Inicia sesión o crea una cuenta.';
      } else {
        status.textContent = 'Error: ' + error.message;
      }
    }
  }
  for (const [id, route] of [['login-form', '/api/auth/login'], ['register-form', '/api/auth/register']]) {
    el(id).addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('button');
      button.disabled = true;
      try {
        const data = await post(route, Object.fromEntries(new FormData(form)));
        form.reset();
        if (id === 'login-form') await refresh();
        else status.textContent = data.message;
      } catch (error) {
        status.textContent = 'Error: ' + error.message;
      } finally {
        button.disabled = false;
      }
    });
  }
  el('account-refresh').addEventListener('click', refresh);
  el('account-logout').addEventListener('click', async () => {
    try {
      await post('/api/auth/logout', {});
      await refresh();
    } catch (error) {
      status.textContent = 'Error: ' + error.message;
    }
  });
  refresh();
})();
