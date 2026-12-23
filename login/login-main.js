// Login-Seite: Start-Skript, am 23.12.2026 unveraendert aus login/index.html ausgelagert,
// weil die Schutzregel (Content-Security-Policy) keine eingebetteten Skripte erlaubt.
  import { supabase, currentUserContext } from '/lib/supabase.js';

  const $ = (id) => document.getElementById(id);
  const errMsg = $('errMsg');
  const okMsg = $('okMsg');
  const submitBtn = $('submitBtn');
  const magicBtn = $('magicBtn');

  function showError(t) { okMsg.classList.remove('show'); errMsg.textContent = t; errMsg.classList.add('show'); }
  function showOk(t) { errMsg.classList.remove('show'); okMsg.textContent = t; okMsg.classList.add('show'); }

  async function routeAfterLogin() {
    const ctx = await currentUserContext();
    if (!ctx) return;
    window.location.href = ctx.isAdmin ? '/hq-4b320813c307/' : '/app/';
  }

  // Auto-Redirect wenn schon eingeloggt
  (async () => {
    const ctx = await currentUserContext();
    if (ctx) {
      showOk('Schon eingeloggt — leite weiter …');
      setTimeout(() => routeAfterLogin(), 400);
    }
  })();

  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('email').value.trim();
    const password = $('password').value;
    if (!email || !password) return;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Einloggen …';
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      showOk('Login erfolgreich — leite weiter …');
      setTimeout(() => routeAfterLogin(), 400);
    } catch (err) {
      showError(err.message || 'Login fehlgeschlagen.');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Einloggen';
    }
  });

  magicBtn.addEventListener('click', async () => {
    const email = $('email').value.trim();
    if (!email) { showError('Bitte zuerst E-Mail eintragen.'); return; }
    magicBtn.disabled = true;
    magicBtn.textContent = 'Sende …';
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: window.location.origin + '/login/' },
      });
      if (error) throw error;
      showOk('Magic Link versendet — check deine Mails.');
    } catch (err) {
      showError(err.message || 'Magic-Link konnte nicht gesendet werden.');
    } finally {
      magicBtn.disabled = false;
      magicBtn.textContent = 'Magic Link an E-Mail senden';
    }
  });
