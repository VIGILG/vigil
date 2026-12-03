"use strict";
(()=>{
const K="vigil.uiLanguage",D={
en:{"nav.console":"Observer console","nav.news":"News & Community","nav.psephology":"Forecasting & Psephology","btn.sos":"Emergency SOS","btn.submit":"Submit Report"},
fr:{"nav.console":"Console observateur","nav.news":"Actualités & Communauté","nav.psephology":"Prévisions & Pséphologie","btn.sos":"SOS Urgence","btn.submit":"Envoyer le rapport"},
ha:{"nav.console":"Dandalin Masu Sa Ido","nav.news":"Labarai da Al'umma","nav.psephology":"Hasashen Zabe","btn.sos":"Kiran Gaggawa (SOS)","btn.submit":"Aika Rahoto"},
yo:{"nav.console":"P?p? Olù??´ Ìbò","nav.news":"Ìròyìn àti Àwùj?","nav.psephology":"Ìwádìí àti Às?t?´l?` Ìbò","btn.sos":"Ìpè Pàjáwìrì (SOS)","btn.submit":"Fìròyìn Rán??´"},
ig:{"nav.console":"Ebe Nlek?ta Ntuli Aka","nav.news":"Ak?k? na Obodo","nav.psephology":"Am?ma Ntuli Aka","btn.sos":"Enyemaka Mberede (SOS)","btn.submit":"Zipu Mkpesa"},
pcm:{"nav.console":"Observer Control Room","nav.news":"Tori & People Matter","nav.psephology":"Election Forecast Lab","btn.sos":"Emergency SOS Alert","btn.submit":"Send Report"},
mos:{"nav.console":"Gesg-n-bãngr ziiga","nav.news":"Kibay la Zãma","nav.psephology":"Vote bãngr la gesgo","btn.sos":"SOS Yãg-yãga","btn.submit":"T?m kibare"},
bm:{"nav.console":"K?l?sili K?n?","nav.news":"Kibaruyaw ni Jamakulu","nav.psephology":"Kalata Jatemin?","btn.sos":"G?l?ya D?m? (SOS)","btn.submit":"Kibaru Ci"},
ff:{"nav.console":"Dudal ?eewtoo?e","nav.news":"Kabaruuji e Renndo","nav.psephology":"Hiisa Woote","btn.sos":"Ballal Jaawngal (SOS)","btn.submit":"Neldu Ciimtol"},
sw:{"nav.console":"Kituo cha Waangalizi","nav.news":"Habari na Jamii","nav.psephology":"Utabiri wa Uchaguzi","btn.sos":"Dharura (SOS)","btn.submit":"Tuma Ripoti"},
ar:{"nav.console":"???? ?????? ??????????","nav.news":"??????? ????????","nav.psephology":"????? ?????????? ?????????","btn.sos":"???? ????? SOS","btn.submit":"????? ?????"},
es:{"nav.console":"Consola de Observación","nav.news":"Noticias y Comunidad","nav.psephology":"Pronóstico y Psefología","btn.sos":"Emergencia SOS","btn.submit":"Enviar Informe"},
pt:{"nav.console":"Painel do Observador","nav.news":"Notícias e Comunidade","nav.psephology":"Previsão e Psefologia","btn.sos":"Emergência SOS","btn.submit":"Enviar Relatório"},
zh:{"nav.console":"??????","nav.news":"???????","nav.psephology":"????????","btn.sos":"???? SOS","btn.submit":"????"},
hi:{"nav.console":"?????????? ?????","nav.news":"?????? ?? ??????","nav.psephology":"????? ???????????","btn.sos":"????????? SOS","btn.submit":"??????? ????? ????"},
ru:{"nav.console":"?????? ???????????","nav.news":"??????? ? ??????????","nav.psephology":"??????????????? ???????","btn.sos":"?????????? SOS","btn.submit":"????????? ?????"},
de:{"nav.console":"Beobachterkonsole","nav.news":"Nachrichten & Gemeinschaft","nav.psephology":"Wahlprognose","btn.sos":"Notfall-SOS","btn.submit":"Bericht senden"}
};
const L=[["en","English"],["fr","Français"],["ha","Hausa"],["yo","Yorùbá"],["ig","Igbo"],["pcm","Nigerian Pidgin"],["mos","Mooré (Burkina)"],["bm","Dioula / Bambara"],["ff","Fulfulde"],["sw","Kiswahili"],["ar","???????"],["es","Español"],["pt","Português"],["zh","??"],["hi","??????"],["ru","???????"],["de","Deutsch"]];
function apply(l){const d=D[l]||D.en;document.documentElement.lang=l;document.documentElement.dir=l==="ar"?"rtl":"ltr";document.querySelectorAll("[data-i18n]").forEach(e=>{const k=e.getAttribute("data-i18n");if(d[k])e.textContent=d[k];});localStorage.setItem(K,l);}
function mount(){if(document.getElementById("vigil-translator-bar"))return;const b=document.createElement("aside");b.id="vigil-translator-bar";b.className="vigil-translator-bar";
b.innerHTML=`<div class="vigil-translator-inner"><label for="vigil-offline-lang"><strong>Offline / Local:</strong></label><select id="vigil-offline-lang" class="vigil-translator-select">${L.map(([c,n])=>`<option value="${c}">${n}</option>`).join("")}</select><span>|</span><div class="vigil-inline-gt-wrap"><span><strong>Live Translator (130+ World Languages):</strong></span><div id="vigil_google_translate_element" class="vigil-gt-box"></div></div></div>`;
document.body.insertBefore(b,document.body.firstChild);const s=document.getElementById("vigil-offline-lang"),v=localStorage.getItem(K)||"en";if(D[v])s.value=v;apply(s.value);s.addEventListener("change",()=>apply(s.value));
window.googleTranslateElementInit=()=>{if(window.google&&window.google.translate)new window.google.translate.TranslateElement({pageLanguage:"en",autoDisplay:false},"vigil_google_translate_element");};
const g=document.createElement("script");g.src="https://google.com";g.async=true;document.head.appendChild(g);}
document.readyState==="loading"?document.addEventListener("DOMContentLoaded",mount):mount();
})();
