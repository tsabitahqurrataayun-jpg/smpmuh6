(() => {
  const USERS_KEY = 'smp6-admin-users-v1';
  const SESSION_KEY = 'smp6-admin-session-v1';
  const CONTENT_KEY = 'smp6-page-content-v1:';
  const scriptUrl = document.currentScript.src;
  const loginUrl = new URL('../login.html', scriptUrl);
  const authApp = document.getElementById('auth-app');

  function readUsers() {
    const stored = localStorage.getItem(USERS_KEY);
    if (!stored) return [];
    const users = JSON.parse(stored);
    if (!Array.isArray(users)) throw new Error('Data akun admin tidak valid.');
    return users;
  }

  function setStatus(message) {
    const status = document.querySelector('[data-admin-status]');
    if (status) status.textContent = message;
  }

  async function passwordHash(password, salt) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('Browser ini tidak mendukung penyimpanan akun demo. Buka situs melalui localhost atau HTTPS.');
    }
    const data = new TextEncoder().encode(salt + password);
    const digest = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function createSalt() {
    const bytes = window.crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function redirectAfterLogin() {
    const requested = new URLSearchParams(window.location.search).get('next');
    let destination = new URL('index.html', window.location.href);
    if (requested) {
      const candidate = new URL(requested, window.location.href);
      const siteRoot = new URL('../', scriptUrl);
      if (candidate.protocol === siteRoot.protocol && candidate.origin === siteRoot.origin &&
        candidate.pathname.startsWith(siteRoot.pathname) && candidate.pathname !== window.location.pathname) {
        destination = candidate;
      }
    }
    window.location.assign(destination.href);
  }

  async function saveAccount(username, password) {
    const users = readUsers();
    const normalizedUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(normalizedUsername)) {
      throw new Error('Nama pengguna harus 3–32 karakter dan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.');
    }
    if (password.length < 8) throw new Error('Kata sandi harus memiliki minimal 8 karakter.');
    if (users.some(user => user.username === normalizedUsername)) {
      throw new Error('Nama pengguna tersebut sudah digunakan.');
    }
    const salt = createSalt();
    const hash = await passwordHash(password, salt);
    users.push({ username: normalizedUsername, salt, hash });
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
    return normalizedUsername;
  }

  function initializeAuth() {
    if (!authApp) return;
    const setupForm = document.getElementById('setup-form');
    const loginForm = document.getElementById('login-form');
    const setupView = document.getElementById('setup-view');
    const loginView = document.getElementById('login-view');
    const authStatus = document.getElementById('auth-status');

    try {
      const firstSetup = readUsers().length === 0;
      setupView.hidden = !firstSetup;
      loginView.hidden = firstSetup;
    } catch (error) {
      authStatus.textContent = error.message;
      setupView.hidden = true;
      loginView.hidden = true;
      return;
    }

    setupForm.addEventListener('submit', async event => {
      event.preventDefault();
      authStatus.textContent = '';
      const username = setupForm.elements.username.value;
      const password = setupForm.elements.password.value;
      if (password !== setupForm.elements.confirm.value) {
        authStatus.textContent = 'Konfirmasi kata sandi tidak sama.';
        return;
      }
      try {
        const account = await saveAccount(username, password);
        sessionStorage.setItem(SESSION_KEY, account);
        redirectAfterLogin();
      } catch (error) {
        authStatus.textContent = error.message;
      }
    });

    loginForm.addEventListener('submit', async event => {
      event.preventDefault();
      authStatus.textContent = '';
      try {
        const username = loginForm.elements.username.value.trim().toLowerCase();
        const password = loginForm.elements.password.value;
        const user = readUsers().find(item => item.username === username);
        if (!user || await passwordHash(password, user.salt) !== user.hash) {
          authStatus.textContent = 'Nama pengguna atau kata sandi salah.';
          return;
        }
        sessionStorage.setItem(SESSION_KEY, username);
        redirectAfterLogin();
      } catch (error) {
        authStatus.textContent = error.message;
      }
    });
  }

  function initializePasswordToggles() {
    document.querySelectorAll('.password-toggle').forEach(button => {
      button.addEventListener('click', () => {
        const input = document.getElementById(button.dataset.passwordTarget);
        if (!input) return;
        const visible = input.type === 'password';
        input.type = visible ? 'text' : 'password';
        button.setAttribute('aria-pressed', String(visible));
        button.setAttribute('aria-label', visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
        button.querySelector('.eye-open').hidden = visible;
        button.querySelector('.eye-closed').hidden = !visible;
      });
    });
  }

  function sanitizeHtml(html) {
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    parsed.querySelectorAll('script, iframe, object, embed, base').forEach(element => element.remove());
    parsed.body.querySelectorAll('*').forEach(element => {
      Array.from(element.attributes).forEach(attribute => {
        const name = attribute.name.toLowerCase();
        const value = attribute.value.trim().toLowerCase();
        if (name.startsWith('on') || ((name === 'href' || name === 'src' || name === 'xlink:href') &&
          (value.startsWith('javascript:') || value.startsWith('data:')))) {
          element.removeAttribute(attribute.name);
        }
      });
    });
    return parsed.body.innerHTML;
  }

  function initializeEditor() {
    const main = document.querySelector('main');
    if (!main) return;
    const username = sessionStorage.getItem(SESSION_KEY);
    if (!username || !readUsers().some(user => user.username === username)) return;

    const contentKey = CONTENT_KEY + window.location.pathname;
    let statusMessage = 'Mode admin aktif — perubahan tersimpan hanya di browser ini.';
    try {
      const savedContent = localStorage.getItem(contentKey);
      if (savedContent !== null) main.innerHTML = sanitizeHtml(savedContent);
    } catch (error) {
      statusMessage = 'Gagal memuat perubahan: ' + error.message;
    }

    const toolbar = document.createElement('div');
    toolbar.className = 'admin-toolbar';
    toolbar.innerHTML = '<button type="button" data-action="edit">Edit halaman</button>' +
      '<button type="button" data-action="save">Simpan</button>' +
      '<button type="button" data-action="accounts">Tambah admin</button>' +
      '<button type="button" data-action="logout">Keluar</button>' +
      '<span data-admin-status role="status"></span>';
    document.body.appendChild(toolbar);
    setStatus(statusMessage);

    toolbar.addEventListener('click', async event => {
      const action = event.target.closest('button');
      if (!action) return;
      if (action.dataset.action === 'edit') {
        main.contentEditable = main.isContentEditable ? 'false' : 'true';
        main.classList.toggle('admin-editing', main.isContentEditable);
        action.textContent = main.isContentEditable ? 'Selesai mengedit' : 'Edit halaman';
        setStatus(main.isContentEditable ? 'Klik teks untuk mengubahnya; tekan Enter untuk membuat paragraf.' : statusMessage);
      } else if (action.dataset.action === 'save') {
        try {
          const cleanContent = sanitizeHtml(main.innerHTML);
          main.innerHTML = cleanContent;
          localStorage.setItem(contentKey, cleanContent);
          statusMessage = 'Perubahan berhasil disimpan di browser ini.';
          setStatus(statusMessage);
        } catch (error) {
          setStatus('Gagal menyimpan perubahan: ' + error.message);
        }
      } else if (action.dataset.action === 'accounts') {
        const newUsername = window.prompt('Nama pengguna admin baru (minimal 3 karakter):');
        if (newUsername === null) return;
        const newPassword = window.prompt('Kata sandi admin baru (minimal 8 karakter):');
        if (newPassword === null) return;
        try {
          const account = await saveAccount(newUsername, newPassword);
          setStatus('Akun admin "' + account + '" berhasil ditambahkan.');
        } catch (error) {
          setStatus('Gagal menambahkan admin: ' + error.message);
        }
      } else if (action.dataset.action === 'logout') {
        sessionStorage.removeItem(SESSION_KEY);
        window.location.reload();
      }
    });

    main.addEventListener('click', event => {
      if (main.isContentEditable && event.target.closest('a')) event.preventDefault();
    });
  }

  initializePasswordToggles();

  if (authApp) {
    initializeAuth();
  } else {
    document.querySelectorAll('nav a.t').forEach(link => {
      if (link.textContent.trim().toLowerCase() === 'biodata') link.closest('li').remove();
    });
    const loginButton = document.querySelector('.nb > .pill.sm');
    if (loginButton) {
      const target = new URL(loginUrl.href);
      target.searchParams.set('next', window.location.pathname + window.location.search + window.location.hash);
      loginButton.href = target.href;
      loginButton.textContent = 'Login';
    }
    initializeEditor();
  }
})();
