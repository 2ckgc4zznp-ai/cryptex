(() => {
  "use strict";

  // GitHub Pages is the static mirror. Move visitors to the deployed app so
  // account sessions and OAuth callbacks stay on the same origin.
  const APP_ORIGIN = "https://cryptex-app-production.up.railway.app";
  if (window.location.hostname.endsWith(".github.io")) {
    window.location.replace(APP_ORIGIN + "/");
    return;
  }

  const overlay = document.getElementById("authOverlay");
  const accountButton = document.getElementById("accountButton");
  const closeButton = document.getElementById("authClose");
  const signInPanel = document.getElementById("signInPanel");
  const profilePanel = document.getElementById("profilePanel");
  const authStatus = document.getElementById("authStatus");
  const profileStatus = document.getElementById("profileStatus");
  const googleButton = document.getElementById("googleLogin");
  const yandexButton = document.getElementById("yandexLogin");
  const profileForm = document.getElementById("profileForm");
  const logoutButton = document.getElementById("logoutButton");
  const profileName = document.getElementById("profileDisplayName");
  const profileEmail = document.getElementById("profileEmail");
  const profileHeading = document.getElementById("profileHeading");
  const profileProvider = document.getElementById("profileProvider");
  const profileAvatar = document.getElementById("profileAvatar");

  if (!overlay || !accountButton) return;

  let currentUser = null;
  let csrfToken = "";
  let previousFocus = null;
  let providers = { google: false, yandex: false };
  let apiAvailable = false;

  function setStatus(element, text, isError = false) {
    if (!element) return;
    element.textContent = text;
    element.classList.toggle("status-error", Boolean(isError));
  }

  function showPanel(panel) {
    const isProfile = panel === "profile";
    signInPanel.hidden = isProfile;
    profilePanel.hidden = !isProfile;
    const dialog = overlay.querySelector(".auth-dialog");
    dialog?.setAttribute("aria-labelledby", isProfile ? "profileHeading" : "authTitle");
    if (isProfile) {
      profileName?.focus();
    } else {
      googleButton?.focus();
    }
  }

  function openDialog(panel = "login") {
    previousFocus = document.activeElement;
    overlay.hidden = false;
    document.body.classList.add("modal-open");
    showPanel(panel);
    closeButton?.focus();
  }

  function closeDialog() {
    overlay.hidden = true;
    document.body.classList.remove("modal-open");
    previousFocus?.focus?.();
  }

  function renderAvatar(user) {
    profileAvatar.replaceChildren();
    const imageUrl = user.avatarUrl;
    let validImageUrl = null;
    if (typeof imageUrl === "string") {
      try {
        const parsed = new URL(imageUrl);
        const allowed = parsed.protocol === "https:" &&
          (parsed.hostname === "avatars.yandex.net" ||
           parsed.hostname.endsWith(".googleusercontent.com"));
        if (allowed) validImageUrl = parsed.href;
      } catch (_) {
        validImageUrl = null;
      }
    }

    if (validImageUrl) {
      const img = document.createElement("img");
      img.src = validImageUrl;
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => {
        profileAvatar.textContent = (user.displayName || "C").slice(0, 1).toUpperCase();
      }, { once: true });
      profileAvatar.append(img);
    } else {
      profileAvatar.textContent = (user.displayName || "C").trim().slice(0, 1).toUpperCase();
    }
  }

  function renderUser(user) {
    currentUser = user;
    if (!user) {
      accountButton.textContent = "Войти";
      csrfToken = "";
      return;
    }
    accountButton.textContent = "Мой профиль";
    profileHeading.textContent = user.displayName || "Личный кабинет";
    profileName.value = user.displayName || "";
    profileEmail.value = user.email || "";
    profileProvider.textContent = user.provider === "google" ? "Вход через Google" : "Вход через Яндекс ID";
    renderAvatar(user);
  }

  async function requestJson(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      }
    });
    let payload = {};
    try { payload = await response.json(); } catch (_) { /* A non-JSON response is treated as an API error. */ }
    if (!response.ok) {
      const error = new Error(payload.error || "Не удалось выполнить запрос.");
      error.status = response.status;
      throw error;
    }
    return payload;
  }

  async function refreshBackendState() {
    try {
      const health = await requestJson("/api/health");
      apiAvailable = Boolean(health && health.database);
      providers = {
        google: Boolean(health?.providers?.google),
        yandex: Boolean(health?.providers?.yandex)
      };
      googleButton.disabled = !providers.google;
      yandexButton.disabled = !providers.yandex;

      if (!apiAvailable) {
        setStatus(authStatus, "Сервер авторизации ещё не настроен. Вход временно недоступен.");
      } else if (!providers.google && !providers.yandex) {
        setStatus(authStatus, "Сервер работает, но вход через провайдеров ещё не настроен.");
      } else {
        const available = [
          providers.google ? "Google" : null,
          providers.yandex ? "Яндекс" : null
        ].filter(Boolean).join(" и ");
        setStatus(authStatus, "Доступен вход: " + available + ".");
      }
    } catch (_) {
      apiAvailable = false;
      providers = { google: false, yandex: false };
      googleButton.disabled = true;
      yandexButton.disabled = true;
      setStatus(authStatus, "Сейчас открыта статическая версия сайта. Для реального входа нужен запущенный сервер CRYPTEX.");
    }

    try {
      const session = await requestJson("/api/me");
      if (session.user) {
        csrfToken = session.csrfToken || "";
        renderUser(session.user);
      } else {
        renderUser(null);
      }
    } catch (_) {
      renderUser(null);
    }
  }

  googleButton?.addEventListener("click", () => {
    if (providers.google) window.location.assign("/auth/google");
  });
  yandexButton?.addEventListener("click", () => {
    if (providers.yandex) window.location.assign("/auth/yandex");
  });

  accountButton.addEventListener("click", () => {
    openDialog(currentUser ? "profile" : "login");
  });
  closeButton?.addEventListener("click", closeDialog);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) closeDialog();
  });

  document.addEventListener("keydown", (event) => {
    if (overlay.hidden) return;
    if (event.key === "Escape") {
      closeDialog();
      return;
    }
    if (event.key === "Tab") {
      const focusable = [...overlay.querySelectorAll('button:not(:disabled), input:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])')];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  profileForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!currentUser || !csrfToken) return;
    const displayName = profileName.value.trim();
    if (!displayName || displayName.length > 60) {
      setStatus(profileStatus, "Имя должно содержать от 1 до 60 символов.", true);
      return;
    }
    const saveButton = profileForm.querySelector('button[type="submit"]');
    saveButton.disabled = true;
    try {
      const result = await requestJson("/api/profile", {
        method: "PATCH",
        headers: { "X-CSRF-Token": csrfToken },
        body: JSON.stringify({ displayName })
      });
      renderUser(result.user);
      setStatus(profileStatus, "Имя профиля сохранено.");
    } catch (error) {
      setStatus(profileStatus, error.message || "Не удалось сохранить имя.", true);
    } finally {
      saveButton.disabled = false;
    }
  });

  logoutButton?.addEventListener("click", async () => {
    if (!csrfToken) return;
    logoutButton.disabled = true;
    try {
      await requestJson("/api/logout", {
        method: "POST",
        headers: { "X-CSRF-Token": csrfToken }
      });
      renderUser(null);
      closeDialog();
      setStatus(authStatus, "Вы вышли из аккаунта.");
    } catch (error) {
      setStatus(profileStatus, error.message || "Не удалось выйти из аккаунта.", true);
    } finally {
      logoutButton.disabled = false;
    }
  });

  const query = new URLSearchParams(window.location.search);
  if (query.get("auth") === "success") {
    window.history.replaceState({}, "", window.location.pathname + window.location.hash);
    refreshBackendState().then(() => {
      if (currentUser) openDialog("profile");
    });
  } else if (query.get("auth") === "error") {
    const reason = query.get("reason");
    window.history.replaceState({}, "", window.location.pathname + window.location.hash);
    setStatus(authStatus, reason === "cancelled" ? "Вход отменён." : "Не удалось выполнить вход. Попробуйте ещё раз.", true);
    openDialog("login");
  } else {
    refreshBackendState();
  }
})();