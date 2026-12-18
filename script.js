(() => {
"use strict";
const rates={BTC:87420,ETH:2940,USDT:1,SOL:145};
const amount=document.getElementById("amount"),from=document.getElementById("from"),to=document.getElementById("to"),result=document.getElementById("result"),rate=document.getElementById("rate");
function calculate(e){if(e)e.preventDefault();const n=Number(amount.value);if(!Number.isFinite(n)||n<0){result.textContent="Введите сумму";rate.textContent="Укажите корректное неотрицательное число.";return;}const v=n*rates[from.value]/rates[to.value];result.textContent=v.toLocaleString("ru-RU",{maximumFractionDigits:8});rate.textContent="Условный курс: 1 "+from.value+" = "+(rates[from.value]/rates[to.value]).toLocaleString("ru-RU",{maximumFractionDigits:8})+" "+to.value;}
document.getElementById("exchangeForm").addEventListener("submit",calculate);
[amount,from,to].forEach(x=>x.addEventListener("input",calculate));
document.getElementById("swap").addEventListener("click",()=>{const v=from.value;from.value=to.value;to.value=v;calculate();});
const nav=document.getElementById("nav"),toggle=document.getElementById("menuToggle");
toggle.addEventListener("click",()=>nav.classList.toggle("open"));
nav.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>nav.classList.remove("open")));
calculate();
})();