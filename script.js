(() => {
  "use strict";
  const rates = { BTC: 67420, ETH: 3240, USDT: 1, SOL: 145 };
  const amount = document.getElementById("amount");
  const from = document.getElementById("from");
  const to = document.getElementById("to");
  const result = document.getElementById("result");
  const rate = document.getElementById("rate");
  const form = document.getElementById("exchangeForm");
  const format = (value, digits = 8) => value.toLocaleString("ru-RU", { maximumFractionDigits: digits });
  function calculate(event) {
    if (event) event.preventDefault();
    const n = Number(amount.value);
    if (amount.value.trim() === "" || !Number.isFinite(n) || n < 0) {
      result.textContent = "Проверьте сумму";
      rate.textContent = "Введите корректное неотрицательное число";
      return;
    }
    const ratio = rates[from.value] / rates[to.value];
    result.textContent = format(n * ratio);
    rate.textContent = "1 " + from.value + " = " + format(ratio) + " " + to.value;
  }
  form.addEventListener("submit", calculate);
  [amount, from, to].forEach(el => el.addEventListener("input", calculate));
  document.getElementById("swap").addEventListener("click", () => {
    const previous = from.value;
    from.value = to.value;
    to.value = previous;
    calculate();
  });
  const nav = document.getElementById("nav");
  const toggle = document.getElementById("menuToggle");
  toggle.addEventListener("click", () => {
    const isOpen = nav.classList.toggle("open");
    toggle.setAttribute("aria-expanded", String(isOpen));
    toggle.setAttribute("aria-label", isOpen ? "Закрыть меню" : "Открыть меню");
  });
  nav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
    nav.classList.remove("open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Открыть меню");
  }));
  calculate();
})();