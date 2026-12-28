<?php
/**
 * api.php
 *   GET  ?a=wx&lat&lon&az     נתוני מזג אוויר גולמיים לחישוב בטלפון
 *                             (short=1: רק 30 השעות הקרובות, ל"איפה הכי יפה הערב")
 *   GET  ?a=geo&q             חיפוש מקום בעולם
 *   GET  ?a=spots             נקודות ותמונות שאנשים שלחו ואושרו, נקודות מוסתרות, קבוצות
 *   GET  ?a=tonight           נתוני הערב לכל נקודות התצפית יחד
 *   GET  ?a=img&s&n           תמונה של שליחה שאושרה
 *   POST ?a=rate              דירוג בלחיצה אחת → {id, token}
 *   POST ?a=more              תוספת לדירוג: טקסט, שם, תמונה, מה היה שונה (multipart)
 *   POST ?a=spot              נקודה חדשה, תמונה לנקודה קיימת או הערה עליה (multipart). מחכה לאישור
 *   GET/POST ?a=me           מה שהדפדפן הזה זוכר. POST ?a=forget מוחק
 *   POST ?a=ev                מה קרה בביקור (lib_stats.php)
 */
declare(strict_types=1);
require __DIR__ . '/lib.php'; require __DIR__ . '/lib_spots.php'; require __DIR__ . '/lib_stats.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
set_time_limit(60);
if (!ini_get('zlib.output_compression') && extension_loaded('zlib')) ob_start('ob_gzhandler');

function coord(string $k, float $max): float {
    $v = $_GET[$k] ?? null;
    if (!is_numeric($v) || abs((float)$v) > $max) fail('מיקום לא תקין');
    return (float)$v;
}
function post_guard(): void {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('POST only', 405);
    $o = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($o !== '' && parse_url($o, PHP_URL_HOST) !== parse_url('http://' . ($_SERVER['HTTP_HOST'] ?? ''), PHP_URL_HOST)) fail('מקור לא מוכר', 403);
}

switch ((string)($_GET['a'] ?? '')) {
    case 'wx':
        $lat = coord('lat', 90); $lon = coord('lon', 180); $az = (int)coord('az', 360);
        $w = weather($lat, $lon, $az, !empty($_GET['backup']));
        if (!$w) fail('שירות מזג האוויר לא זמין כרגע', 503);
        if (!empty($_GET['short']) && $w['path']) {
            $i0 = max(0, intdiv(time() - $w['path'][0]['hourly']['time'][0], 3600) - 1);
            $cut = fn($p) => ['hourly' => array_map(fn($v) => array_slice($v, $i0, 30), $p['hourly'])];
            $w['path'] = array_map($cut, $w['path']);
            foreach (['here', 'air'] as $k) if ($w[$k]) $w[$k] = $cut($w[$k]);
        }
        out($w + ['sat' => satellite($lat, $lon, $az)]);

    case 'geo':
        $q = str($_GET['q'] ?? '', 60);
        out(['r' => mb_strlen($q) < 2 ? [] : geocode($q)]);

    case 'spots': out(spots_public());

    case 'tonight': out(tonight() ?? fail('שירות מזג האוויר לא זמין כרגע', 503));

    case 'img':
        $n = (string)($_GET['n'] ?? ''); $f = DATA . "/photos/$n";
        if (!preg_match('/^[a-f0-9]{24}\.jpg$/', $n) || !spot_photo_ok((string)($_GET['s'] ?? ''), $n) || !is_file($f)) fail('לא נמצא', 404);
        header('Content-Type: image/jpeg'); header('Cache-Control: public, max-age=604800'); if (ob_get_level()) ob_end_clean(); readfile($f); exit;

    case 'rate':
        post_guard();
        $in = json_decode((string)file_get_contents('php://input', false, null, 0, 20000), true);
        if (!is_array($in) || !empty($in['website'])) fail('בקשה לא תקינה');
        $rating = (int)($in['rating'] ?? 0); $lat = $in['lat'] ?? null; $lon = $in['lon'] ?? null; $sunset = (int)($in['sunset'] ?? 0);
        $dev = str($in['device'] ?? '', 40);
        if ($rating < 1 || $rating > 5 || !is_numeric($lat) || !is_numeric($lon) || abs($lat) > 90 || abs($lon) > 180 || !preg_match('/^[a-z0-9\-]{16,40}$/i', $dev)) fail('בקשה לא תקינה');
        if ($sunset > time() + 600 || $sunset < time() - 3 * 86400) fail('אפשר לדרג רק שקיעה שכבר הייתה');
        if (!allow('rate', 30, 86400)) fail('הגיעו הרבה דירוגים מהחיבור הזה היום. אפשר לנסות שוב מחר.', 429);
        $f = is_array($in['forecast'] ?? null) ? $in['forecast'] : [];
        $num = fn($v) => is_numeric($v) ? round(max(-1000, min(1000, (float)$v)), 2) : null;
        $snap = null;
        if (is_numeric($f['score'] ?? null) && is_numeric($f['raw'] ?? null)) {
            $snap = ['score' => max(0, min(100, $num($f['score']))), 'raw' => max(0, min(100, $num($f['raw']))), 'v' => (int)($f['v'] ?? 0), 'lead' => $num($f['lead'] ?? null)];
            foreach (['high', 'mid', 'low', 'path', 'view', 'air', 'aod', 'conf'] as $k) $snap[$k] = $num($f[$k] ?? null);
            foreach (array_slice((array)($f['models'] ?? []), 0, 12, true) as $id => $s) if (is_string($id) && preg_match('/^[a-z0-9_]{2,40}$/', $id)) $snap['models'][$id] = $num($s);
        }
        if ($snap) foreach (array_slice((array)($f['in'] ?? []), 0, 12, true) as $id => $rows) {      // העננים שכל מודל חזה בכל נקודה, ללמידה בהמשך
            if (!is_string($id) || !preg_match('/^[a-z0-9_]{2,40}$/', $id) || !is_array($rows) || count($rows) !== 3) continue;
            $snap['in'][$id] = array_map(fn($a) => array_map(fn($v) => is_numeric($v) ? max(0, min(100, (int)$v)) : null, array_slice(array_values((array)$a), 0, 8)), array_values($rows));
        }
        $lat = round((float)$lat, 2); $lon = round((float)$lon, 2); $date = (string)($in['date'] ?? '');
        // התאריך המקומי של השקיעה (במקום אחר בעולם הוא יכול להיות שונה מהתאריך בישראל)
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) || abs(strtotime("$date 18:00") - $sunset) > 86400) $date = date('Y-m-d', $sunset);
        // אותו מכשיר, אותו ערב, אותו מקום: מעדכנים את הדירוג הקיים
        $id = substr($date, 0, 7) . '-' . substr(hash_hmac('sha256', "$dev|$date|$lat|$lon", envv('REVIEWS_KEY', 'x')), 0, 16);
        $old = review_load($id);
        $token = hash_hmac('sha256', "$id|$dev", envv('REVIEWS_KEY', 'x'));
        $r = array_merge($old ?? ['text' => '', 'nick' => '', 'diff' => '', 'photo' => ''], ['id' => $id, 'at' => $old['at'] ?? time(), 'date' => $date, 'sunset' => $sunset,
            'rating' => $rating, 'place' => str($in['place'] ?? '', 60), 'lat' => $lat, 'lon' => $lon, 'forecast' => $old['forecast'] ?? $snap]);
        if (!review_save($r)) { logmsg('review save failed'); fail('הדירוג לא נשמר. אפשר לנסות שוב.', 500); }
        out(['id' => $id, 'token' => $token]);

    case 'more':
        post_guard();
        $id = str($_POST['id'] ?? '', 40); $dev = str($_POST['device'] ?? '', 40);
        $r = review_load($id);
        if (!$r || !hash_equals(hash_hmac('sha256', "$id|$dev", envv('REVIEWS_KEY', 'x')), (string)($_POST['token'] ?? ''))) fail('הדירוג לא נמצא', 404);
        if (!allow('more', 40, 86400)) fail('הגיעו הרבה הודעות מהחיבור הזה היום.', 429);
        $r['text'] = str($_POST['text'] ?? '', 500); $r['nick'] = str($_POST['nick'] ?? '', 30);
        $r['diff'] = in_array($_POST['diff'] ?? '', ['same', 'more', 'less', 'haze'], true) ? $_POST['diff'] : '';
        $up = $_FILES['photo'] ?? null;
        if ($up && $up['error'] !== UPLOAD_ERR_NO_FILE) {
            $n = $up['error'] === UPLOAD_ERR_OK && is_uploaded_file($up['tmp_name']) ? save_photo((string)file_get_contents($up['tmp_name'])) : null;
            if (!$n) fail('התמונה לא עלתה. אפשר לנסות תמונה אחרת.');
            if ($r['photo']) @unlink(DATA . '/photos/' . basename($r['photo']));
            $r['photo'] = $n;
        }
        if (!review_save($r)) fail('לא נשמר. אפשר לנסות שוב.', 500);
        out(['ok' => true]);

    case 'spot':
        post_guard();
        if (!empty($_POST['website'])) fail('בקשה לא תקינה');
        if (!is_admin() && !allow('spot', 12, 86400)) fail('הגיעו הרבה שליחות מהחיבור הזה היום. אפשר להמשיך מחר.', 429);
        $type = (string)($_POST['type'] ?? ''); $lat = $_POST['lat'] ?? null; $lon = $_POST['lon'] ?? null; $spot = str($_POST['spot'] ?? '', 40);
        $s = ['id' => 'u' . bin2hex(random_bytes(7)), 'at' => time(), 'status' => is_admin() && $type !== 'report' ? 'approved' : 'pending', 'own' => is_admin(), 'type' => $type, 'spot' => '', 'name' => str($_POST['name'] ?? '', 50), 'town' => str($_POST['town'] ?? '', 40), 'lat' => 0.0, 'lon' => 0.0,
            'kind' => in_array($_POST['kind'] ?? '', ['sea', 'hill', 'lake', 'desert', 'city'], true) ? $_POST['kind'] : 'hill', 'walk' => max(0, min(180, (int)($_POST['walk'] ?? 0))),
            'desc' => str($_POST['desc'] ?? '', 300), 'how' => str($_POST['how'] ?? '', 300), 'note' => str($_POST['note'] ?? '', 200), 'credit' => str($_POST['credit'] ?? '', 40), 'photos' => []];
        if ($type === 'new') {
            if (!is_numeric($lat) || !is_numeric($lon) || abs((float)$lat) > 85 || abs((float)$lon) > 180) fail('צריך לבחור מקום על המפה');
            $s['lat'] = round((float)$lat, 5); $s['lon'] = round((float)$lon, 5);
            if (mb_strlen($s['name']) < 2) fail('חסר שם לנקודה');
        } elseif ($type === 'photo' || $type === 'report') {
            $known = array_merge(array_column(spots_builtin(), 'n', 'id'), array_column(array_filter(submissions(), fn($x) => $x['type'] === 'new' && $x['status'] === 'approved'), 'name', 'id'));
            if (!isset($known[$spot])) fail('הנקודה לא נמצאה', 404);
            $s['spot'] = $spot; $s['name'] = $known[$spot];
        } else fail('בקשה לא תקינה');
        $up = $_FILES['photos'] ?? null;
        foreach (array_slice((array)($up['tmp_name'] ?? []), 0, 4) as $i => $tmp) {
            if (($up['error'][$i] ?? 4) === UPLOAD_ERR_NO_FILE) continue;
            $n = $up['error'][$i] === UPLOAD_ERR_OK && is_uploaded_file($tmp) ? save_photo((string)file_get_contents($tmp)) : null;
            if (!$n) { foreach ($s['photos'] as $x) @unlink(DATA . "/photos/$x"); fail('אחת התמונות לא עלתה. אפשר לנסות תמונה אחרת.'); }
            $s['photos'][] = $n;
        }
        if ($type === 'photo' && !$s['photos']) fail('לא נבחרה תמונה');
        if ($type === 'report' && $s['desc'] === '') fail('לא נכתב כלום');
        if (!spot_save($s)) { logmsg('spot save failed'); fail('לא נשמר. אפשר לנסות שוב.', 500); }
        out(['ok' => true, 'live' => $s['status'] === 'approved']);

    case 'me':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') { $f = person_file(); if ($f && is_file($f)) @touch($f); out(['v' => $f ? json_load($f)['v'] ?? null : null, 'admin' => is_admin()]); }
        post_guard(); $raw = (string)file_get_contents('php://input', false, null, 0, 20001); $in = json_decode($raw, true);
        if (!is_array($in) || strlen($raw) > 20000 || !allow('me', 300, 86400)) fail('בקשה לא תקינה');
        $v = array_intersect_key($in, array_flip(['device', 'place', 'recent', 'name', 'log', 'hint', 'visits'])); if (isset($v['name'])) $v['name'] = str($v['name'], 40);
        json_save(person_file(true), ['at' => time(), 'v' => $v]); if (random_int(1, 300) === 1) sweep('people', 400 * 86400);
        http_response_code(204); exit;

    case 'forget':
        post_guard(); if ($f = person_file()) @unlink($f);
        setcookie('sky_id', '', ['expires' => 1, 'path' => app_path()]); http_response_code(204); exit;

    case 'ev':
        post_guard();
        $in = json_decode((string)file_get_contents('php://input', false, null, 0, 12000), true);
        if (is_array($in) && allow('ev', 600, 86400)) stats_add($in);
        http_response_code(204); exit;

    default: fail('לא נמצא', 404);
}
