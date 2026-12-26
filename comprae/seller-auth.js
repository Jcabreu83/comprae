(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const forms = ['signup', 'login', 'reset', 'newPassword'];
  let client = null;
  let recovery = false;

  function setMessage(text) {
    $('message').textContent = text;
  }

  function showForm(id) {
    forms.forEach(formId => $(formId).classList.toggle('hidden', formId !== id));
    setMessage('');
  }

  function setBusy(form, busy) {
    form.querySelector('button[type=submit]').disabled = busy;
  }

  function errorText(error) {
    return error?.message || 'Não foi possível concluir. Tente novamente.';
  }

  function ready() {
    if (!client) {
      setMessage('Configuração pendente. Entre em contato com o administrador do Compraê.');
      return false;
    }
    return true;
  }

  function showAccount(user) {
    $('loggedOut').classList.toggle('hidden', !!user);
    $('loggedIn').classList.toggle('hidden', !user);
    if (user) {
      const metadata = user.user_metadata || {};
      $('userInfo').textContent =
        'Loja: ' +
        (metadata.loja || 'Não informada') +
        ' | E-mail: ' +
        user.email +
        ' | Tipo: ' +
        (metadata.tipo || 'Não informado');
    }
  }

  const config = window.COMPRAE_CONFIG || {};
  if (
    config.url &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url) &&
    config.publishableKey?.startsWith('sb_publishable_') &&
    window.supabase?.createClient
  ) {
    client = window.COMPRAE_SUPABASE_CLIENT = window.supabase.createClient(
      config.url,
      config.publishableKey
    );
  } else {
    $('setup').classList.remove('hidden');
  }

  $('showSignup').addEventListener('click', () => showForm('signup'));
  $('showLogin').addEventListener('click', () => showForm('login'));
  $('showReset').addEventListener('click', () => showForm('reset'));

  $('signup').addEventListener('submit', async event => {
    event.preventDefault();
    if (!ready()) {
      return;
    }
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(form, true);
    try {
      const { data, error } = await client.auth.signUp({
        email: String(values.get('email')).trim(),
        password: String(values.get('senha')),
        options: {
          data: {
            loja: String(values.get('loja')).trim(),
            tipo: String(values.get('tipo'))
          },
          emailRedirectTo: location.origin + location.pathname
        }
      });
      if (error) {
        throw error;
      }
      form.reset();
      setMessage(
        data.session
          ? 'Conta criada. Você já está conectado.'
          : 'Solicitação recebida. Confira seu e-mail para confirmar a conta. Se já houver cadastro, use a recuperação de senha.'
      );
    } catch (error) {
      setMessage('Erro: ' + errorText(error));
    } finally {
      setBusy(form, false);
    }
  });

  $('login').addEventListener('submit', async event => {
    event.preventDefault();
    if (!ready()) {
      return;
    }
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(form, true);
    try {
      const { error } = await client.auth.signInWithPassword({
        email: String(values.get('email')).trim(),
        password: String(values.get('senha'))
      });
      if (error) {
        throw error;
      }
      form.reset();
      setMessage('Login realizado com sucesso.');
    } catch (error) {
      setMessage('Não foi possível entrar: ' + errorText(error));
    } finally {
      setBusy(form, false);
    }
  });

  $('reset').addEventListener('submit', async event => {
    event.preventDefault();
    if (!ready()) {
      return;
    }
    const form = event.currentTarget;
    setBusy(form, true);
    try {
      const { error } = await client.auth.resetPasswordForEmail(
        form.elements.email.value.trim(),
        { redirectTo: location.origin + location.pathname }
      );
      if (error) {
        throw error;
      }
      form.reset();
      setMessage('Se o e-mail estiver cadastrado, você receberá instruções para redefinir a senha.');
    } catch (error) {
      setMessage('Erro: ' + errorText(error));
    } finally {
      setBusy(form, false);
    }
  });

  $('newPassword').addEventListener('submit', async event => {
    event.preventDefault();
    if (!ready()) {
      return;
    }
    const form = event.currentTarget;
    setBusy(form, true);
    try {
      const { error } = await client.auth.updateUser({ password: form.elements.senha.value });
      if (error) {
        throw error;
      }
      recovery = false;
      form.reset();
      setMessage('Senha atualizada. Você pode acessar sua conta.');
      const { data } = await client.auth.getUser();
      showAccount(data.user);
    } catch (error) {
      setMessage('Erro: ' + errorText(error));
    } finally {
      setBusy(form, false);
    }
  });

  $('logout').addEventListener('click', async () => {
    if (!ready()) {
      return;
    }
    const { error } = await client.auth.signOut();
    setMessage(error ? errorText(error) : 'Você saiu da conta.');
    if (!error) {
      showAccount(null);
      showForm('login');
      setMessage('Você saiu da conta.');
    }
  });

  if (client) {
    client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        recovery = true;
        showAccount(null);
        showForm('newPassword');
        setMessage('Defina sua nova senha.');
      } else if (!recovery) {
        showAccount(session?.user || null);
      }
    });
    client.auth.getUser()
      .then(({ data, error }) => {
        if (!error && !recovery) {
          showAccount(data.user);
        }
      })
      .catch(() => {
        setMessage('Não foi possível verificar sua sessão.');
      });
  }
})();
