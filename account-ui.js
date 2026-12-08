'use strict';

(() => {
  const el = id => document.getElementById(id);
  const status = el('account-status');
  const signedIn = el('account-signed-in');
  const signedOut = el('account-signed-out');
  const googleStatus = el('google-status');
  let googleSetup;
  let refreshVersion = 0;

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
  async function setupGoogle() {
    try {
      const { googleClientId } = await request('/api/auth/config');
      if (!googleClientId) throw new Error('El acceso con Google no está configurado.');
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.onload = resolve;
        script.onerror = () => reject(new Error('No se pudo cargar el acceso con Google.'));
        document.head.appendChild(script);
      });
      if (!window.google || !window.google.accounts || !window.google.accounts.id) {
        throw new Error('No se pudo iniciar el acceso con Google.');
      }
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async response => {
          try {
            await post('/api/auth/google', { credential: response.credential });
            await refresh();
          } catch (error) {
            status.textContent = 'Error: ' + error.message;
          }
        }
      });
      window.google.accounts.id.renderButton(el('google-button'), { theme: 'outline', size: 'large', text: 'signin_with' });
    } catch (error) {
      googleStatus.textContent = 'Error: ' + error.message;
    }
  }
  async function refresh() {
    const version = ++refreshVersion;
    try {
      const { user } = await request('/api/me');
      if (version !== refreshVersion) return;
      signedIn.hidden = false;
      signedOut.hidden = true;
      status.textContent = 'Sesión iniciada: ' + user.nickname;
      el('account-balance').textContent = '—';
      const wallet = await request('/api/profile/wallet');
      if (version !== refreshVersion) return;
      el('account-balance').textContent = wallet.balance;
    } catch (error) {
      if (version !== refreshVersion) return;
      if (error.status === 401) {
        signedIn.hidden = true;
        signedOut.hidden = false;
        status.textContent = 'Inicia sesión con tu cuenta OMEGANETICS.';
        if (!googleSetup) googleSetup = setupGoogle();
      } else {
        status.textContent = 'Error: ' + error.message;
      }
    }
  }
  el('login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await post('/api/auth/login', Object.fromEntries(new FormData(form)));
      form.reset();
      await refresh();
    } catch (error) {
      status.textContent = 'Error: ' + error.message;
    } finally {
      button.disabled = false;
    }
  });
  el('account-refresh').addEventListener('click', refresh);
  window.addEventListener('spark-wallet-updated', refresh);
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
