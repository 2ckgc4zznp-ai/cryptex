(() => {
  "use strict";

  const ASSETS = Object.freeze({
    BTC: Object.freeze({ name: "Bitcoin", sampleUsd: 67420 }),
    ETH: Object.freeze({ name: "Ethereum", sampleUsd: 3240 }),
    USDT: Object.freeze({ name: "Tether", sampleUsd: 1 }),
    SOL: Object.freeze({ name: "Solana", sampleUsd: 145 })
  });
  const MAX_AMOUNT = 1_000_000_000_000;

  const form = document.getElementById("exchangeForm");
  const amountInput = document.getElementById("amount");
  const fromSelect = document.getElementById("from");
  const toSelect = document.getElementById("to");
  const resultOutput = document.getElementById("result");
  const rateText = document.getElementById("rateText");
  const message = document.getElementById("converterMessage");
  const amountField = document.getElementById("amountField");
  const amountHelp = document.getElementById("amountHelp");

  if (!form || !amountInput || !fromSelect || !toSelect || !resultOutput) return;

  const numberFormat = new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 8
  });

  function formatNumber(value) {
    if (!Number.isFinite(value)) return "—";
    if (value !== 0 && Math.abs(value) < 0.00000001) {
      return new Intl.NumberFormat("ru-RU", { maximumSignificantDigits: 8 }).format(value);
    }
    return numberFormat.format(value);
  }

  function showInvalid(messageText) {
    amountField.classList.add("invalid");
    amountInput.setAttribute("aria-invalid", "true");
    amountHelp.textContent = messageText;
    resultOutput.textContent = "—";
    rateText.textContent = "Расчёт недоступен";
    message.textContent = messageText;
    message.classList.add("message-error");
  }

  function showValid() {
    amountField.classList.remove("invalid");
    amountInput.setAttribute("aria-invalid", "false");
    amountHelp.textContent = "Можно ввести сумму вручную или выбрать пример ниже.";
    message.textContent = "Демонстрационный расчёт. Реальный обмен не выполняется.";
    message.classList.remove("message-error");
  }

  function calculate(event) {
    if (event) event.preventDefault();

    const rawAmount = amountInput.value.trim();
    const amount = Number(rawAmount);

    if (rawAmount === "" || !Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT) {
      showInvalid("Введите число от 0 до 1 000 000 000 000.");
      return;
    }

    const from = fromSelect.value;
    const to = toSelect.value;
    const sourceAsset = ASSETS[from];
    const targetAsset = ASSETS[to];

    if (!sourceAsset || !targetAsset) {
      showInvalid("Не удалось распознать выбранный актив. Обновите страницу.");
      return;
    }

    const exchangeRate = sourceAsset.sampleUsd / targetAsset.sampleUsd;
    const convertedAmount = amount * exchangeRate;

    if (!Number.isFinite(convertedAmount)) {
      showInvalid("Слишком большое значение для расчёта. Уменьшите сумму.");
      return;
    }

    showValid();
    resultOutput.textContent = formatNumber(convertedAmount);
    rateText.textContent = "1 " + from + " = " + formatNumber(exchangeRate) + " " + to;
  }

  form.addEventListener("submit", calculate);
  amountInput.addEventListener("input", calculate);

  // Let visitors move an example asset directly into the converter.
  document.querySelectorAll("[data-use-asset]").forEach((link) => {
    link.addEventListener("click", () => {
      const ticker = link.dataset.useAsset;
      if (!ASSETS[ticker]) return;
      fromSelect.value = ticker;
      toSelect.value = ticker === "USDT" ? "BTC" : "USDT";
      calculate();
    });
  });

  // Copy only the locally calculated demo result; no transaction is created.
  const copyButton = document.getElementById("copyResult");
  copyButton?.addEventListener("click", async () => {
    if (amountField.classList.contains("invalid") || resultOutput.textContent === "—") {
      message.textContent = "Сначала введите корректную сумму для расчёта.";
      return;
    }
    const value = resultOutput.textContent + " " + toSelect.value;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(value);
      message.textContent = "Результат скопирован: " + value;
      message.classList.remove("message-error");
    } catch (error) {
      message.textContent = "Не удалось скопировать автоматически. Выделите результат и скопируйте вручную.";
    }
  });
  fromSelect.addEventListener("change", calculate);
  toSelect.addEventListener("change", calculate);

  document.querySelectorAll("[data-amount]").forEach((button) => {
    button.addEventListener("click", () => {
      amountInput.value = button.dataset.amount || "";
      calculate();
      amountInput.focus();
    });
  });

  const swapButton = document.getElementById("swap");
  swapButton?.addEventListener("click", () => {
    const previousFrom = fromSelect.value;
    fromSelect.value = toSelect.value;
    toSelect.value = previousFrom;
    calculate();
  });

  const nav = document.getElementById("primaryNav");
  const menuToggle = document.getElementById("menuToggle");

  function closeMenu() {
    if (!nav || !menuToggle) return;
    nav.classList.remove("open");
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "Открыть меню");
  }

  menuToggle?.addEventListener("click", () => {
    const isOpen = nav.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuToggle.setAttribute("aria-label", isOpen ? "Закрыть меню" : "Открыть меню");
  });

  nav?.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", closeMenu);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });

  document.addEventListener("click", (event) => {
    if (!nav || !menuToggle || !nav.classList.contains("open")) return;
    if (!nav.contains(event.target) && !menuToggle.contains(event.target)) closeMenu();
  });

  calculate();
})();