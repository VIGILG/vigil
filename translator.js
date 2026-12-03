"use strict";

(() => {
  const LANGUAGES = [
    ["en", "English"], ["fr", "Français"], ["ha", "Hausa"], ["yo", "Yorùbá"],
    ["ig", "Igbo"], ["pcm", "Nigerian Pidgin"], ["mos", "Mooré"], ["bm", "Dioula / Bambara"],
    ["ff", "Fulfulde"], ["sw", "Kiswahili"], ["ar", "العربية"], ["es", "Español"],
    ["pt", "Português"], ["hi", "हिन्दी"], ["zh", "中文"], ["de", "Deutsch"],
    ["ru", "Русский"], ["ja", "日本語"], ["ko", "한국어"], ["tr", "Türkçe"],
    ["id", "Bahasa Indonesia"], ["am", "አማርኛ"],
  ];

  const LABELS = {
    "nav.observer": ["Observer console", "Console d’observation", "Dandalin masu sa ido", "Ibi ìṣọ́", "Ogwe ndị na-ekiri", "Observer console", "Bureau d’observation", "Kanfɛlɔw ka biro", "Office observers", "Kituo cha waangalizi", "لوحة المراقبين", "Consola de observación", "Console de observação", "पर्यवेक्षक कंसोल", "观察控制台", "Beobachterkonsole", "Панель наблюдателя", "監視員コンソール", "관찰자 콘솔", "Gözlemci konsolu", "Konsol pengamat", "የታዛቢ መቆጣጠሪያ"],
    "nav.news": ["News & community", "Actualités et communauté", "Labarai da al'umma", "Ìròyìn àti àwùjọ", "Akụkọ na obodo", "News and community", "Actualités et communauté", "Kibaru ni kaɲɔgɔn", "Kabaaru e renndo", "Habari na jamii", "الأخبار والمجتمع", "Noticias y comunidad", "Notícias e comunidade", "समाचार और समुदाय", "新闻与社区", "Nachrichten & Gemeinschaft", "Новости и сообщество", "ニュースとコミュニティ", "뉴스 및 커뮤니티", "Haberler ve topluluk", "Berita & komunitas", "ዜና እና ማህበረሰብ"],
    "nav.psephology": ["Forecasting & Psephology", "Prévisions et étude électorale", "Hasashen zaɓe", "Àsọtẹ́lẹ̀ ìdìbò", "Amụma ntuliaka", "Election forecast lab", "Prévisions électorales", "Kɔnɔni ɲɛnabɔli", "Ɓeynguɗe suɓaade", "Utabiri wa uchaguzi", "التوقعات ودراسة الانتخابات", "Pronósticos electorales", "Previsões eleitorais", "चुनाव पूर्वानुमान", "选举预测与研究", "Wahlprognosen", "Прогнозирование выборов", "選挙予測", "선거 예측", "Seçim tahminleri", "Prediksi pemilu", "የምርጫ ትንበያ"],
    "nav.submit": ["Submit result", "Soumettre un résultat", "Aika sakamako", "Fi àbájáde ránṣẹ́", "Nyefee nsonaazụ", "Send result", "Soumettre un résultat", "Yɛrɛ fila", "Naatnu njaltudi", "Wasilisha matokeo", "إرسال النتيجة", "Enviar resultado", "Enviar resultado", "परिणाम भेजें", "提交结果", "Ergebnis senden", "Отправить результат", "結果を送信", "결과 제출", "Sonuç gönder", "Kirim hasil", "ውጤት አስገባ"],
    "nav.security": ["Security alert", "Alerte de sécurité", "Gargadin tsaro", "Ìkìlọ̀ ààbò", "Ịdọ aka na ntị nchekwa", "Security alert", "Alerte de sécurité", "Kunna kɔlɔsili", "Tintinol kisal", "Tahadhari ya usalama", "تنبيه أمني", "Alerta de seguridad", "Alerta de segurança", "सुरक्षा चेतावनी", "安全警报", "Sicherheitswarnung", "Предупреждение безопасности", "安全警報", "안전 경보", "Güvenlik uyarısı", "Peringatan keamanan", "የደህንነት ማስጠንቀቂያ"],
    "nav.dashboard": ["Live dashboard", "Tableau de bord en direct", "Allon bayanai kai tsaye", "Pánẹ́lì àkótán", "Dashboard ozugbo", "Live dashboard", "Tableau de bord en direct", "Yɛlɛma ɲɛnabɔli", "Dashboard jooni", "Dashibodi ya moja kwa moja", "لوحة المتابعة المباشرة", "Panel en vivo", "Painel ao vivo", "लाइव डैशबोर्ड", "实时面板", "Live-Dashboard", "Текущая панель", "ライブダッシュボード", "실시간 대시보드", "Canlı gösterge paneli", "Dasbor langsung", "የቀጥታ ዳሽቦርድ"],
    "sos.emergency": ["Emergency SOS", "SOS d’urgence", "SOS na gaggawa", "SOS pàjáwìrì", "SOS mberede", "Emergency SOS", "SOS d’urgence", "SOS caya", "SOS e nder tampere", "SOS ya dharura", "استغاثة طارئة", "SOS de emergencia", "SOS de emergência", "आपातकालीन SOS", "紧急求助", "Notruf-SOS", "Экстренный SOS", "緊急SOS", "긴급 SOS", "Acil SOS", "SOS darurat", "የአደጋ SOS"],
    "sos.call": ["Call emergency line", "Appeler les secours", "Kira lambar gaggawa", "Pe nọ́mbà pajawiri", "Kpọọ ahịrị mberede", "Call emergency line", "Appeler les secours", "Wele kɛnɛya", "Noddu laawol tampere", "Piga simu ya dharura", "اتصل بخط الطوارئ", "Llamar a emergencias", "Ligar para emergência", "आपातकालीन नंबर पर कॉल करें", "拨打紧急电话", "Notruf wählen", "Позвонить в экстренную службу", "緊急電話をかける", "긴급 전화 걸기", "Acil hattı ara", "Hubungi layanan darurat", "የአደጋ መስመር ይደውሉ"],
    "sos.share": ["Share alert", "Partager l’alerte", "Raba gargadi", "Pín ìkìlọ̀", "Kesaa ịdọ aka na ntị", "Share alert", "Partager l’alerte", "Bɔ kɔlɔsili ɲɛ", "Lollin tintinol", "Shiriki tahadhari", "مشاركة التنبيه", "Compartir alerta", "Partilhar alerta", "चेतावनी साझा करें", "分享警报", "Warnung teilen", "Поделиться предупреждением", "警報を共有", "경보 공유", "Uyarıyı paylaş", "Bagikan peringatan", "ማስጠንቀቂያውን አጋራ"],
    "safety.first": ["Safety first", "La sécurité d’abord", "Tsaro shi ne na farko", "Ààbò kọ́kọ́", "Nchekwa buru ụzọ", "Safety first", "La sécurité d’abord", "Kɛnɛya fɔlɔ", "Kisal ko adii", "Usalama kwanza", "السلامة أولاً", "La seguridad primero", "Segurança em primeiro lugar", "सुरक्षा पहले", "安全第一", "Sicherheit zuerst", "Безопасность прежде всего", "安全第一", "안전이 우선입니다", "Önce güvenlik", "Utamakan keselamatan", "ደህንነት ቅድሚያ ነው"],
    "journalism.create": ["Create post", "Créer une publication", "Ƙirƙiri rubutu", "Ṣẹ̀dá àkọsílẹ̀", "Mepụta mbipụta", "Make post", "Créer une publication", "Da yɔrɔ kɛ", "Winndu konngol", "Unda chapisho", "إنشاء منشور", "Crear publicación", "Criar publicação", "पोस्ट बनाएँ", "创建帖子", "Beitrag erstellen", "Создать публикацию", "投稿を作成", "게시물 작성", "Gönderi oluştur", "Buat postingan", "ልጥፍ ፍጠር"],
    "journalism.verified": ["Verified citizen reports", "Témoignages citoyens vérifiés", "Rahotannin jama'a da aka tantance", "Àwọn ìròyìn aráàlú tí a ṣàyẹ̀wò", "Akụkọ ụmụ amaala enyochara", "Verified community reports", "Témoignages citoyens vérifiés", "Kɔlɔsili kɛnɛlenw", "Kabaaruuɗe renndo ƴeewtaande", "Ripoti za jamii zilizothibitishwa", "تقارير المواطنين الموثقة", "Informes ciudadanos verificados", "Relatos cidadãos verificados", "सत्यापित नागरिक रिपोर्ट", "已核实的公民报告", "Geprüfte Bürgerberichte", "Проверенные сообщения граждан", "確認済み市民レポート", "확인된 시민 제보", "Doğrulanmış yurttaş haberleri", "Laporan warga terverifikasi", "የተረጋገጡ የዜጎች ሪፖርቶች"],
    "journalism.submitReview": ["Submit privately for review", "Soumettre en privé pour examen", "Aika a tantance cikin sirri", "Fi ránṣẹ́ ní ìkọ̀kọ̀ fún àyẹ̀wò", "Nyefee na nzuzo ka e nyochaa", "Send private for review", "Soumettre en privé pour examen", "Yɛrɛ fila ka ɲɛnabɔ", "Naatnu e suuɗi ngam ƴeewtaade", "Wasilisha kwa ukaguzi wa faragha", "إرسال للمراجعة بشكل خاص", "Enviar de forma privada para revisión", "Enviar em privado para análise", "समीक्षा के लिए निजी रूप से भेजें", "私下提交审核", "Privat zur Prüfung einreichen", "Отправить на закрытую проверку", "非公開で審査に提出", "비공개 검토 제출", "Özel incelemeye gönder", "Kirim privat untuk ditinjau", "ለግምገማ በግል አስገባ"],
    "translate.page": ["Translate full page", "Traduire toute la page", "Fassara duk shafin", "Túmọ̀ gbogbo ojúewé", "Tụgharịa ibe niile", "Translate whole page", "Traduire toute la page", "Bamanankan bɛ sɛbɛn", "Firo hello hello", "Tafsiri ukurasa mzima", "ترجمة الصفحة بالكامل", "Traducir toda la página", "Traduzir a página inteira", "पूरा पृष्ठ अनुवाद करें", "翻译整个页面", "Ganze Seite übersetzen", "Перевести страницу целиком", "ページ全体を翻訳", "페이지 전체 번역", "Tüm sayfayı çevir", "Terjemahkan seluruh halaman", "ሙሉ ገጹን ተርጉም"],
    "language.label": ["Language & AI translation", "Langue et traduction IA", "Harshe da fassarar AI", "Èdè àti ìtumọ̀ AI", "Asụsụ na ntụgharị AI", "Language and AI translation", "Langue et traduction IA", "Kan ni AI bamanankan", "Ɗemngal e firo AI", "Lugha na tafsiri ya AI", "اللغة والترجمة بالذكاء الاصطناعي", "Idioma y traducción con IA", "Idioma e tradução por IA", "भाषा और AI अनुवाद", "语言与 AI 翻译", "Sprache & KI-Übersetzung", "Язык и перевод ИИ", "言語とAI翻訳", "언어 및 AI 번역", "Dil ve yapay zekâ çevirisi", "Bahasa & terjemahan AI", "ቋንቋ እና የAI ትርጉም"],
  };

  const LANGUAGE_BY_CODE = new Map(LANGUAGES.map(([code]) => [code, code]));

  function getLanguage() {
    const saved = localStorage.getItem("vigil.language");
    if (LANGUAGE_BY_CODE.has(saved)) return saved;
    return navigator.language || "en";
  }

  function updateLabels(language) {
    const index = LANGUAGES.findIndex(([code]) => code === language.toLowerCase().split("-")[0]);
    for (const node of document.querySelectorAll("[data-i18n]")) {
      const translations = LABELS[node.dataset.i18n];
      if (translations) {
        node.textContent = translations[index >= 0 ? index : 0];
        node.lang = language || "en";
      }
    }
  }

  function pageUrlForTranslation() {
    const safeUrl = new URL(location.href);
    safeUrl.search = "";
    safeUrl.hash = "";
    return safeUrl.href;
  }

  function init() {
    const select = document.querySelector("#vigil-language");
    const translateButton = document.querySelector("#vigil-translate-page");
    const status = document.querySelector("#vigil-language-status");
    if (!select || !translateButton || !status) return;

    const automatic = document.createElement("option");
    automatic.value = "auto";
    automatic.textContent = `Browser language (${navigator.language || "auto"})`;
    select.append(automatic);
    for (const [code, name] of LANGUAGES) {
      const option = document.createElement("option");
      option.value = code;
      option.textContent = name;
      select.append(option);
    }
    select.value = LANGUAGE_BY_CODE.has(localStorage.getItem("vigil.language"))
      ? localStorage.getItem("vigil.language")
      : "auto";
    updateLabels(getLanguage());
    select.addEventListener("change", () => {
      if (select.value === "auto") {
        localStorage.removeItem("vigil.language");
      } else {
        localStorage.setItem("vigil.language", select.value);
      }
      const language = getLanguage();
      updateLabels(language);
      status.textContent = "Offline labels are an aid, not certified translations. Confirm urgent safety details with trusted local speakers.";
      document.dispatchEvent(new CustomEvent("vigil:languagechange", { detail: { language } }));
    });
    translateButton.addEventListener("click", () => {
      if (!navigator.onLine) {
        status.textContent = "Full-page translation needs an internet connection. Offline interface labels remain available.";
        return;
      }
      const target = new URL("https://translate.google.com/translate");
      target.searchParams.set("sl", "auto");
      target.searchParams.set("tl", select.value === "auto"
        ? (navigator.language || "en").split("-")[0].toLowerCase()
        : select.value);
      target.searchParams.set("u", pageUrlForTranslation());
      const link = document.createElement("a");
      link.href = target.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      status.textContent = "Opening Google Translate. The page URL is shared with Google; page text is not sent by VIGIL.";
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
