<?php
/** index.php: המסך. ה-PHP כאן רק בשביל התצוגה המקדימה כשמשתפים קישור (וואטסאפ לא מריץ JavaScript). */
require __DIR__ . '/lib.php';
// בלי https הדפדפן חוסם מיקום, שיתוף והתקנה, ולכן עוברים לכתובת המאובטחת (לא במחשב המקומי)
if (!is_https() && !preg_match('/^(localhost|127\.|192\.168\.|10\.|\[)/', $_SERVER['HTTP_HOST'] ?? '')) { header('Location: https://' . $_SERVER['HTTP_HOST'] . $_SERVER['REQUEST_URI'], true, 301); exit; }
header("Content-Security-Policy: default-src 'self'; connect-src 'self' https://api.open-meteo.com https://air-quality-api.open-meteo.com; img-src 'self' blob: data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
header('Cache-Control: no-cache');
const VERDICTS = ['אפשר לוותר', 'שקיעה רגועה', 'שקיעה יפה', 'שווה לצאת', 'ערב נדיר'];
$base = site_url(); $title = 'מה השקיעה?'; $desc = 'כמה יפה תהיה השקיעה הערב, איפה שאתם.'; $img = 4; $url = "$base/";
if (preg_match('/^(-?\d{1,2}(?:\.\d{1,3})?),(-?\d{1,3}(?:\.\d{1,3})?)$/', (string)($_GET['p'] ?? ''), $m)) {
    $name = str($_GET['n'] ?? '', 60) ?: (place_name((float)$m[1], (float)$m[2]) ?? '');
    $s = (int)($_GET['s'] ?? 0); $d = (string)($_GET['d'] ?? '');
    $url .= '?' . http_build_query(array_filter(['p' => $m[0], 'n' => str($_GET['n'] ?? '', 60), 'd' => preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) ? $d : '', 's' => $s >= 1 && $s <= 10 ? $s : 0]));
    if ($name) $title = "השקיעה ב$name";
    if ($s >= 1 && $s <= 10) {
        $img = (int)ceil($s / 2);
        $day = preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) && ($ts = strtotime($d)) ? ' ' . ['ביום ראשון', 'ביום שני', 'ביום שלישי', 'ביום רביעי', 'ביום חמישי', 'ביום שישי', 'בשבת'][(int)date('w', $ts)] . ', ' . date('j.n', $ts) : '';
        $title .= "$day: $s מתוך 10"; $desc = VERDICTS[$img - 1] . '. לחצו לראות את השמיים הצפויים.';
    }
}
// קישור לנקודת תצפית
if (preg_match('/^[a-z0-9\-]{2,40}$/', (string)($_GET['spot'] ?? ''))) {
    require __DIR__ . '/lib_spots.php';
    foreach (array_merge(spots_builtin(), spots_public()['spots']) as $x) if ($x['id'] === $_GET['spot']) {
        $title = $x['n'] . ', נקודה לשקיעה'; $desc = $x['d'] ?: 'לחצו לראות איך מגיעים ומה הצפי הערב.'; $url = "$base/?spot=" . $x['id'];
        if ($x['p']) $pic = "$base/" . $x['p'][0]['f'];
    }
}
$pic ??= "$base/assets/img/og-$img.jpg";
$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES);
?><!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title><?= $h($title) ?></title>
<meta name="description" content="<?= $h($desc) ?>">
<meta property="og:type" content="website"><meta property="og:locale" content="he_IL"><meta property="og:site_name" content="מה השקיעה?">
<meta property="og:title" content="<?= $h($title) ?>"><meta property="og:description" content="<?= $h($desc) ?>">
<meta property="og:url" content="<?= $h($url) ?>"><meta property="og:image" content="<?= $h($pic) ?>">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#1b2145">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="assets/img/icon-192.png"><link rel="apple-touch-icon" href="assets/img/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="מה השקיעה?"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="mobile-web-app-capable" content="yes">
<link rel="preload" href="assets/fonts/suez-hebrew.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="assets/fonts/assistant-hebrew.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="assets/style.css">
<script type="module" src="assets/app.js"></script>
</head>
<body data-state="boot">
<svg hidden>
  <symbol id="i-pin" viewBox="0 0 24 24"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21Z"/><circle cx="12" cy="9.500" r="2.500"/></symbol>
  <symbol id="i-share" viewBox="0 0 24 24"><path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></symbol>
  <symbol id="i-map" viewBox="0 0 24 24"><path d="m3.500 6 5.500-2 6 2 5.500-2v14l-5.500 2-6-2-5.500 2zM9 4v14m6-12v14"/></symbol>
  <symbol id="i-image" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2.500"/><path d="m4.500 16 4.500-4.500 4 4 2.500-2.500 4 4"/><circle cx="15" cy="8.800" r="1.300"/></symbol>
  <symbol id="i-star" viewBox="0 0 24 24"><path d="M5 19.500V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9z"/><path d="M9 8.500h6m-6 3.500h4"/></symbol>
  <symbol id="i-phone" viewBox="0 0 24 24"><rect x="6.500" y="3" width="11" height="18" rx="2.500"/><path d="M12 8.500v6m-3-3h6"/></symbol>
  <symbol id="i-home" viewBox="0 0 24 24"><path d="M3 18.500h18M6.500 15a5.500 5.500 0 0 1 11 0M12 5v2.500M4.500 8.500l1.800 1.600m13.200-1.600-1.800 1.600"/></symbol>
  <symbol id="i-down" viewBox="0 0 24 24"><path d="m7 10 5 5 5-5"/></symbol>
  <symbol id="i-back" viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></symbol>
  <symbol id="i-sun" viewBox="0 0 24 24"><path d="M3 18.500h18M6.500 15a5.500 5.500 0 0 1 11 0M12 5v2.500M4.500 8.500l1.800 1.600m13.200-1.600-1.800 1.600"/></symbol>
  <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
  <symbol id="i-x" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></symbol>
  <symbol id="i-go" viewBox="0 0 24 24"><path d="m14 6-6 6 6 6"/></symbol>
  <symbol id="i-gps" viewBox="0 0 24 24"><circle cx="12" cy="12" r="6.500"/><circle cx="12" cy="12" r="1.500"/><path d="M12 2.500v3m0 13v3M2.500 12h3m13 0h3"/></symbol>
  <symbol id="i-search" viewBox="0 0 24 24"><circle cx="10.500" cy="10.500" r="6"/><path d="m15 15 5 5"/></symbol>
</svg>
<main id="home" class="view">
  <canvas id="sky" aria-hidden="true"></canvas>
  <section class="stage">
    <header class="top">
      <button id="startBtn" class="bare" aria-label="למסך הפתיחה"><svg><use href="#i-home"/></svg></button>
      <button id="placeBtn" class="bare place" aria-label="להחליף מקום"><span id="placeName">בחירת מקום</span><svg><use href="#i-down"/></svg></button>
      <button id="shareBtn" class="bare" aria-label="לשתף את השקיעה"><svg><use href="#i-share"/></svg></button>
    </header>
    <div id="air" class="air"><p id="hint" class="hint" hidden>אפשר לגרור את השמש</p></div>

    <div class="words" id="words">
      <div class="welcome">
        <h1>מה השקיעה?</h1>
        <p>כמה יפה תהיה השקיעה הערב, ומאיפה הכי כדאי לראות אותה.</p>
        <button id="gpsBtn" class="primary">השקיעה איפה שאני</button>
        <div class="two"><button id="pickBtn" class="second"><svg><use href="#i-search"/></svg>מקום אחר</button><button id="mapBtn" class="second"><svg><use href="#i-map"/></svg>מפת הנקודות</button></div>
        <div id="lastBox" class="last" hidden></div>
      </div>

      <div class="wait"><h1 id="waitText">בודק את השמיים</h1><button id="retry" class="primary" hidden>לנסות שוב</button></div>

      <div class="result">
        <div class="verdict" aria-live="polite"><div><p id="when" class="when"></p><h1 id="verdict"></h1></div><p class="score"><b id="score"></b><small>מתוך 10</small></p></div>
        <p id="reason" class="reason"></p>
        <div class="time" dir="ltr">
          <span id="clock" aria-hidden="true"></span>
          <div class="rail"><i id="glowZone"></i><i id="setMark"></i></div>
          <input id="scrub" type="range" min="-45" max="38" step="0.25" aria-label="זמן ביחס לשקיעה">
          <span id="setLabel"></span><span id="peakLabel"></span>
        </div>
        <div id="ask" class="ask" hidden><p id="askText"></p><div id="askScale" class="scale"></div></div>
        <div id="days" class="days" role="group" aria-label="ימים"></div>
        <button id="whereBtn" class="where"><span id="wherePic" class="ph"></span><span>מאיפה לראות אותה<small id="whereSub">נקודות תצפית לשקיעה, מהקרובה לרחוקה</small></span><svg><use href="#i-go"/></svg></button>
      </div>
    </div>
  </section>

  <section class="more" id="more">
    <h2>למה זה הציון</h2>
    <dl id="factors" class="factors"></dl>

    <h2>כמה אפשר לסמוך על זה</h2>
    <p id="conf" class="conf"></p>
    <p class="note">שבעה שירותי מזג אוויר בעולם חוזים את העננים, כל אחד בדרך שלו. כל נקודה היא הציון שהיה יוצא אם מקשיבים רק לאחד מהם. כשהן צפופות, הם מסכימים.</p>
    <div id="strip" class="strip" dir="ltr"></div>
    <details id="srcBox"><summary>מה חוזה כל שירות</summary><ul id="sources" class="sources"></ul><p id="srcNote" class="note"></p></details>

    <div id="groupBox" hidden><h2>חובבי שקיעות</h2><p class="note">קבוצות וואטסאפ קטנות, לפי אזור. מי שראה משהו יפה מספר.</p><div id="groups" class="groups"></div></div>

    <div class="rows">
      <button id="rateBtn" class="row" hidden><svg><use href="#i-star"/></svg><span>איך הייתה השקיעה?<small id="rateSub"></small></span></button>
      <button id="installBtn" class="row" hidden><svg><use href="#i-phone"/></svg><span>להוסיף למסך הבית<small id="installSub">נפתח בלחיצה, כמו אפליקציה</small></span></button>
      <button id="cardBtn" class="row"><svg><use href="#i-image"/></svg><span>לשתף כתמונה<small>השמיים הצפויים, לסטורי או לוואטסאפ</small></span></button>
    </div>
    <footer>
      <p>זו תחזית, לא הבטחה. בשלוש השעות האחרונות היא מתעדכנת גם לפי תמונת לוויין, ולכן כדאי לבדוק שוב כשעה לפני השקיעה.</p>
      <p id="updated"></p>
      <p>אנחנו סופרים כניסות ופעולות כדי לשפר את האפליקציה. בלי שמות, ובלי לשמור כתובת IP או מיקום מדויק. המקום האחרון שלכם נשמר לדפדפן הזה, כדי שלא תצטרכו לבחור שוב. <button id="forget" class="link">למחוק את מה שנשמר</button></p>
      <p>נתונים: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (שירותי מזג האוויר של אירופה, גרמניה, בריטניה, צרפת, ארה"ב ויפן), CAMS, <span dir="ltr">MET Norway</span>. לוויין: © EUMETSAT <?= date('Y') ?>. מקומות ומפה: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>. תמונות: ויקישיתוף, עם קרדיט ליד כל תמונה.</p>
    </footer>
  </section>
</main>

<main id="map" class="view" hidden aria-label="מפת נקודות תצפית">
  <div class="mhead">
    <div class="mbar"><button id="mapBack" class="icon" aria-label="חזרה"><svg><use href="#i-back"/></svg></button><h1>מאיפה לראות</h1></div>
    <div class="mfield"><svg><use href="#i-search"/></svg><input id="mq" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="שם של נקודה או של עיר" aria-label="חיפוש נקודת תצפית"><button id="mqx" class="icon" aria-label="לנקות" hidden><svg><use href="#i-x"/></svg></button></div>
    <div class="pills" id="pills" role="group" aria-label="סינון">
      <button data-sort="near" aria-pressed="true">הכי קרוב אליי</button><button data-sort="best" aria-pressed="false">הכי יפה הערב</button><i></i><button data-kind="sea" aria-pressed="false">ים</button><button data-kind="hill" aria-pressed="false">הרים</button><button data-kind="lake" aria-pressed="false">כנרת</button><button data-kind="desert" aria-pressed="false">מדבר</button>
    </div>
  </div>
  <div id="lmap" class="lmap"></div>
  <div class="mlist"><p id="mnote" class="note" role="status"></p><ol id="spotList" class="spots"></ol><button id="addSpot" class="row add"><svg><use href="#i-plus"/></svg><span id="addSpotT">יש לכם נקודה יפה?<small>מוסיפים אותה למפה, עם השם שלכם</small></span></button></div>
</main>

<dialog id="search" class="sheet full" aria-label="בחירת מקום">
  <div class="field"><svg><use href="#i-search"/></svg><input id="q" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="עיר, חוף או תצפית" role="combobox" aria-expanded="true" aria-controls="hits" aria-autocomplete="list" aria-label="חיפוש מקום"><button class="icon" data-close aria-label="סגירה"><svg><use href="#i-x"/></svg></button></div>
  <ul id="hits" class="hits" role="listbox" aria-label="מקומות"></ul>
</dialog>

<dialog id="spot" class="sheet" aria-labelledby="spotT">
  <div class="gal" id="gal"></div>
  <div class="head"><h2 id="spotT"></h2><button class="icon" data-close aria-label="סגירה"><svg><use href="#i-x"/></svg></button></div>
  <p id="spotAt" class="note"></p>
  <div id="spotScore" class="tonight" hidden></div>
  <div class="go2"><a id="waze" class="primary" target="_blank" rel="noopener">לנווט ב-Waze</a><a id="gmaps" class="second" target="_blank" rel="noopener">Google Maps</a></div>
  <p id="spotD" class="big"></p>
  <dl class="facts"><div><dt>איך מגיעים</dt><dd id="spotH"></dd></div><div id="spotXBox"><dt>לשים לב</dt><dd id="spotX"></dd></div><div><dt>מי פרסם</dt><dd id="spotBy"></dd></div><div id="spotSBox"><dt>מי ממליץ</dt><dd id="spotS"></dd></div><div><dt>נ"צ</dt><dd><button id="spotCo" class="link" dir="ltr"></button></dd></div></dl>
  <div class="rows">
    <button id="spotSky" class="row"><svg><use href="#i-sun"/></svg><span>השמיים הצפויים מכאן<small>התחזית המלאה לנקודה הזו</small></span></button>
    <button id="spotPhoto" class="row"><svg><use href="#i-image"/></svg><span>הייתם פה? להוסיף תמונה<small>מופיעה עם הקרדיט שלכם</small></span></button>
    <button id="spotShare" class="row"><svg><use href="#i-share"/></svg><span>לשלוח את הנקודה לחברים</span></button>
  </div>
  <button id="spotReport" class="link">משהו לא מדויק?</button>
</dialog>

<dialog id="add" class="sheet full" aria-labelledby="addT">
  <div class="head"><h2 id="addT">נקודה חדשה</h2><button class="icon" data-close aria-label="סגירה"><svg><use href="#i-x"/></svg></button></div>
  <form id="addForm">
    <div id="addWhere"><p class="lbl">איפה זה? מזיזים את המפה עד שהסיכה במקום</p><div class="pick"><div id="pmap"></div><svg class="pin"><use href="#i-pin"/></svg></div><button type="button" id="addGps" class="quiet"><svg><use href="#i-gps"/></svg>המיקום שלי עכשיו</button>
      <label class="lbl" for="aName">שם הנקודה</label><input id="aName" name="name" maxlength="50" autocomplete="off">
      <fieldset class="chips"><legend>מה רואים משם</legend><label><input type="radio" name="kind" value="sea"><span>ים</span></label><label><input type="radio" name="kind" value="hill" checked><span>הרים ונוף</span></label><label><input type="radio" name="kind" value="lake"><span>כנרת</span></label><label><input type="radio" name="kind" value="desert"><span>מדבר</span></label><label><input type="radio" name="kind" value="city"><span>עיר</span></label></fieldset></div>
    <label class="lbl" for="aDesc" id="aDescL">מה מיוחד בה</label><textarea id="aDesc" name="desc" rows="2" maxlength="300"></textarea>
    <div id="addHow"><label class="lbl" for="aHow">איך מגיעים ואיפה חונים</label><textarea id="aHow" name="how" rows="2" maxlength="300"></textarea></div>
    <div class="photo" id="addPhotos"><input id="aPhotos" type="file" accept="image/*" multiple><label for="aPhotos" class="quiet"><svg><use href="#i-image"/></svg><span>להוסיף תמונות (עד 4)</span></label><div id="aPrev" class="prev"></div></div>
    <div id="addBy"><label class="lbl" for="aCredit">מי מפרסם? השם מופיע ליד הנקודה</label><input id="aCredit" name="credit" maxlength="40" placeholder="למשל: דנה מחיפה" autocomplete="off"></div>
    <button id="aSend" class="primary">לשלוח</button>
    <p class="note" id="addNote">כל שליחה נבדקת לפני שהיא עולה. שולחים רק תמונות שצילמתם, ומאשרים להציג אותן כאן עם הקרדיט.</p>
  </form>
  <div id="addDone" hidden><p class="saved" id="addDoneT">קיבלנו, תודה.</p><p class="note" id="addDoneS">נבדוק ונעלה. זה יכול לקחת יום או יומיים.</p><button class="primary" data-close>סגירה</button></div>
</dialog>

<dialog id="rate" class="sheet" aria-labelledby="rateT">
  <div class="head"><h2 id="rateT">איך הייתה השקיעה?</h2><button class="icon" data-close aria-label="סגירה"><svg><use href="#i-x"/></svg></button></div>
  <p id="rateWhat" class="note"></p>
  <div id="rateScale" class="scale"></div>
  <form id="rateForm" hidden>
    <p class="saved" id="savedText" role="status"></p>
    <fieldset class="chips"><legend>ביחס לתחזית, העננים היו</legend>
      <label><input type="radio" name="diff" value="same"><span>כמו שאמרנו</span></label><label><input type="radio" name="diff" value="more"><span>יותר</span></label><label><input type="radio" name="diff" value="less"><span>פחות</span></label><label><input type="radio" name="diff" value="haze"><span>היה אובך</span></label>
    </fieldset>
    <label class="lbl" for="text">רוצים לספר?</label>
    <textarea id="text" name="text" maxlength="500" rows="3" enterkeyhint="done"></textarea>
    <div class="photo"><label class="quiet" for="photo"><svg><use href="#i-image"/></svg><span id="photoText">להוסיף תמונה</span></label><input id="photo" type="file" accept="image/*"><img id="photoPrev" alt="התמונה שבחרת" hidden></div>
    <label class="lbl" for="nick">שם (לא חובה)</label><input id="nick" name="nick" maxlength="30" autocomplete="nickname">
    <button class="primary" id="sendMore">לשלוח</button>
    <p class="note">מה שכתבתם מגיע רק אלינו. מהתמונה נמחקים המיקום ופרטי הצילום.</p>
  </form>
  <div id="rateDone" hidden><p class="saved">תודה. כל דירוג עוזר לכוון את הערבים הבאים.</p><button class="primary" id="rateShare">לשלוח לחברים את השקיעה הבאה</button></div>
</dialog>
<div id="toast" role="status"></div>
</body>
</html>
