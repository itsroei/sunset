<?php
/**
 * lib.php: כל הלוגיקה של השרת. בלי מסד נתונים: הכל בקבצים תחת data/ (חסום מבחוץ).
 *   data/cache/    תשובות של שירותי מזג האוויר, נמחק לבד
 *   data/reviews/  דירוג אחד = קובץ JSON אחד, לפי חודש
 *   data/photos/   תמונות, אחרי קידוד מחדש (בלי מיקום ובלי פרטי מצלמה)
 *   data/spots/    נקודות תצפית ותמונות שאנשים שלחו, עד שמאשרים אותן (lib_spots.php)
 *   data/people/   מה שהדפדפן זוכר (מקום אחרון, שם), לפי עוגייה. נמחק אחרי 400 יום בלי כניסה
 *   data/stats/    כניסות ופעולות, קובץ לכל יום (lib_stats.php)
 */
declare(strict_types=1);
mb_internal_encoding('UTF-8');
date_default_timezone_set('Asia/Jerusalem');

const DATA = __DIR__ . '/data';
const KM = [0, 25, 50, 100, 150, 200, 300, 400];   // כמו ב-assets/engine.js
const RATING_SCORE = [1 => 12, 2 => 35, 3 => 55, 4 => 75, 5 => 93];

function envv(string $k, string $def = ''): string {
    static $env = null;
    if ($env === null) {
        $env = [];
        foreach (@file(__DIR__ . '/.env', FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
            if ($line[0] === '#' || !str_contains($line, '=')) continue;
            [$a, $b] = explode('=', $line, 2);
            $env[trim($a)] = trim(trim($b), "\"'");
        }
    }
    return ($env[$k] ?? '') !== '' ? $env[$k] : $def;
}
function logmsg(string $m): void {
    $f = dir_of('log') . '/app.log';
    if (is_file($f) && filesize($f) > 1_000_000) @rename($f, $f . '.old');
    @file_put_contents($f, date('Y-m-d H:i:s') . ' ' . $m . "\n", FILE_APPEND | LOCK_EX);
}
function dir_of(string $name): string {
    $d = DATA . '/' . $name;
    if (!is_dir($d)) @mkdir($d, 0755, true);
    return $d;
}
/** כתיבה שלמה או כלום: קובץ זמני ואז החלפה */
function json_save(string $f, $data): bool {
    $tmp = "$f." . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE)) === false) return false;
    if (!@rename($tmp, $f)) { @unlink($tmp); return false; }
    return true;
}
function json_load(string $f): ?array { $a = is_file($f) ? json_decode((string)file_get_contents($f), true) : null; return is_array($a) ? $a : null; }
function settings(): array { return (json_load(DATA . '/settings.json') ?? []) + ['groups' => [], 'hidden' => [], 'owner' => '']; }
/** המנהל: נכנס פעם אחת עם הקישור המיוחד, ומאז הדפדפן שלו מזוהה */
function admin_cookie(): string { return hash_hmac('sha256', 'reviews-cookie', envv('REVIEWS_KEY')); }
function is_admin(): bool { return envv('REVIEWS_KEY') !== '' && hash_equals(admin_cookie(), (string)($_COOKIE['rv'] ?? '')); }
function app_path(): string { return rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'])), '/') . '/'; }
/** הדפדפן הזה: עוגייה שרק השרת קורא, וקובץ קטן תחת data/people. בלי שם משתמש ובלי סיסמה */
function person_file(bool $make = false): ?string {
    $id = (string)($_COOKIE['sky_id'] ?? ''); if (!preg_match('/^[a-f0-9]{40}$/', $id)) { if (!$make) return null; $id = bin2hex(random_bytes(20)); }
    setcookie('sky_id', $id, ['expires' => time() + 400 * 86400, 'path' => app_path(), 'httponly' => true, 'samesite' => 'Lax', 'secure' => is_https()]);
    return dir_of('people') . '/' . substr(hash('sha256', $id), 0, 32) . '.json';
}
function is_https(): bool { return !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'; }
function out($data, int $code = 200): never {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}
function fail(string $msg, int $code = 400): never { out(['error' => $msg], $code); }
function str($v, int $max): string {
    $s = is_scalar($v) ? (string)$v : '';
    return mb_substr(trim(preg_replace('/[\x00-\x08\x0B-\x1F\x7F\x{200E}\x{200F}\x{202A}-\x{202E}\x{2066}-\x{2069}]/u', '', $s) ?? ''), 0, $max);
}
function site_url(): string {
    if ($u = envv('SITE_URL')) return rtrim($u, '/');
    return (is_https() ? 'https' : 'http') . '://' . preg_replace('/[^a-zA-Z0-9.:\-\[\]]/', '', $_SERVER['HTTP_HOST'] ?? 'localhost')
        . rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/');
}

// ── הגבלת קצב לפי מקור. הכתובת עצמה לא נשמרת, רק טביעה חד-כיוונית שמתחלפת כל יום ──
function who(): string { return substr(hash_hmac('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . date('Y-m-d'), envv('REVIEWS_KEY', 'x')), 0, 20); }
function allow(string $what, int $max, int $seconds): bool {
    $f = dir_of('limits') . '/' . $what . '-' . who() . '-' . intdiv(time(), $seconds);
    $h = @fopen($f, 'c+'); if (!$h) return true;
    flock($h, LOCK_EX);
    $n = (int)stream_get_contents($h) + 1;
    ftruncate($h, 0); rewind($h); fwrite($h, (string)$n); fclose($h);
    if (random_int(1, 200) === 1) sweep('limits', 86400);
    return $n <= $max;
}
function sweep(string $dir, int $age): void {
    foreach (glob(dir_of($dir) . '/*') ?: [] as $f) if (is_file($f) && time() - filemtime($f) > $age) @unlink($f);
}

// ── רשת ──
/** @param array<string,string> $urls  @return array<string,?string> */
function fetch_all(array $urls, int $timeout = 12, bool $retry = true): array {
    $ua = 'sunset-app/1.0' . (envv('SITE_URL') ? ' (' . envv('SITE_URL') . ')' : '');
    $mh = curl_multi_init(); $hs = []; $res = [];
    curl_multi_setopt($mh, CURLMOPT_MAX_HOST_CONNECTIONS, 1);   // חיבור אחד לכל שירות: כמה חיבורים יחד נחסמים לפעמים
    foreach ($urls as $k => $u) {
        $h = curl_init($u);
        curl_setopt_array($h, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => $timeout, CURLOPT_ENCODING => '',
            CURLOPT_USERAGENT => $ua, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 2, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS]);
        curl_multi_add_handle($mh, $h); $hs[$k] = $h;
    }
    do { $st = curl_multi_exec($mh, $run); if ($run && curl_multi_select($mh, 1.0) === -1) usleep(20000); } while ($run && $st === CURLM_OK);
    $err = []; while ($i = curl_multi_info_read($mh)) $err[spl_object_id($i['handle'])] = $i['result'];
    $again = [];
    foreach ($hs as $k => $h) {
        $code = curl_getinfo($h, CURLINFO_RESPONSE_CODE); $body = curl_multi_getcontent($h);
        $res[$k] = $code === 200 && $body !== '' ? $body : null;
        if ($res[$k] === null) {
            logmsg("fetch $k http=$code curl=" . curl_strerror($err[spl_object_id($h)] ?? 0) . ' ' . substr((string)$body, 0, 120));
            if ($code === 0 || $code >= 500) $again[$k] = $urls[$k];             // נפילה רגעית: עוד ניסיון אחד. 429 לא מנסים שוב
        }
        curl_multi_remove_handle($mh, $h); curl_close($h);
    }
    curl_multi_close($mh);
    return $retry && $again ? array_replace($res, fetch_all($again, $timeout, false)) : $res;
}
function cache_file(string $key): string { return dir_of('cache') . '/' . preg_replace('/[^a-z0-9_.\-]/i', '_', $key); }
function cache_get(string $key, int $ttl): ?string {
    $f = cache_file($key);
    return is_file($f) && time() - filemtime($f) < $ttl ? (file_get_contents($f) ?: null) : null;
}
function cache_put(string $key, string $v): void {
    $f = cache_file($key); $tmp = $f . '.' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, $v) !== false && !@rename($tmp, $f)) @unlink($tmp);
    if (random_int(1, 150) === 1) sweep('cache', 3 * 86400);
}

// ── גאומטריה: הנקודות שדרכן עובר אור השקיעה ──
function dest(float $lat, float $lon, float $az, float $km): array {
    $d = $km / 6371; $f = deg2rad($lat); $a = deg2rad($az);
    $f2 = asin(sin($f) * cos($d) + cos($f) * sin($d) * cos($a));
    $l2 = $lon + rad2deg(atan2(sin($a) * sin($d) * cos($f), cos($d) - sin($f) * sin($f2)));
    return [round(rad2deg($f2), 2), round(fmod($l2 + 540, 360) - 180, 2)];
}

/** תחזית גולמית לנקודה: מודלים, אובך, לוויין וים/יבשה. מהמטמון כשאפשר. */
function weather(float $lat, float $lon, int $az, bool $backup = false): ?array {
    $lat = round($lat, 1); $lon = round($lon, 1); $az = (int)(round($az / 5) * 5) % 360;
    $key = "wx4_{$lat}_{$lon}_$az";
    if ($c = cache_get($key, 2700)) return ['fresh' => true] + json_decode($c, true);

    $lock = fopen(cache_file("$key.lock"), 'c'); flock($lock, LOCK_EX);          // מבקש אחד מביא, השאר מחכים לו
    if ($c = cache_get($key, 2700)) return ['fresh' => true] + json_decode($c, true);
    $stale = cache_get($key, 12 * 3600);
    if (!allow('cold', 60, 3600)) return $stale ? json_decode($stale, true) : null;

    $models = implode(',', array_keys(json_decode(file_get_contents(__DIR__ . '/assets/sources.json'), true)['models']));
    $pts = array_map(fn($k) => dest($lat, $lon, $az, $k), KM);
    $la = implode(',', array_column($pts, 0)); $lo = implode(',', array_column($pts, 1));
    $k = envv('OPENMETEO_KEY'); $pre = $k ? 'customer-' : ''; $q = 'forecast_days=5&timezone=GMT&timeformat=unixtime' . ($k ? "&apikey=$k" : '');
    [$sla, $slo] = dest($lat, $lon, $az, 5);
    $sea = cache_get("sea_{$lat}_{$lon}", 180 * 86400);
    $urls = [
        'path' => "https://{$pre}api.open-meteo.com/v1/forecast?latitude=$la&longitude=$lo&hourly=cloud_cover_low,cloud_cover_mid,cloud_cover_high&models=$models&$q",
        'here' => "https://{$pre}api.open-meteo.com/v1/forecast?latitude=$lat&longitude=$lon&hourly=relative_humidity_2m,precipitation&models=$models&" . str_replace('timezone=GMT', 'timezone=auto', $q),
        'air'  => "https://{$pre}air-quality-api.open-meteo.com/v1/air-quality?latitude=$lat&longitude=$lon&hourly=aerosol_optical_depth&$q",
    ];
    if ($sea === null) $urls['sea'] = "https://{$pre}api.open-meteo.com/v1/elevation?latitude=$sla&longitude=$slo" . ($k ? "&apikey=$k" : '');
    $r = fetch_all($urls);
    if (isset($r['sea'])) { $sea = ((json_decode($r['sea'], true)['elevation'][0] ?? 1) == 0) ? '1' : '0'; cache_put("sea_{$lat}_{$lon}", $sea); }

    $w = ['fetched' => time(), 'sea' => $sea === '1', 'az' => $az,
          'path' => json_decode($r['path'] ?? '', true), 'here' => json_decode($r['here'] ?? '', true), 'air' => json_decode($r['air'] ?? '', true)];
    $w['tz'] = $w['here']['timezone'] ?? null;
    if (!$w['path']) {
        if ($stale) return ['stale' => true] + json_decode($stale, true);
        // קודם הטלפון מנסה בעצמו את כל המודלים. רק אם גם זה נכשל הוא מבקש גיבוי: שירות אחר לגמרי, מקור אחד בלבד
        if (!$backup || !($w['met'] = met_norway($pts))) return null;
    }
    cache_put($key, json_encode($w));
    if (!$w['path'] || !$w['here'] || !$w['air']) @touch(cache_file($key), time() - 2400);   // תשובה חלקית נשמרת 5 דקות בלבד
    return $w;
}

/** MET Norway, רק כשהשירות הראשי לא זמין. מחוץ לסקנדינביה זה המודל האירופי, ולכן זה לא "קול" נוסף. */
function met_norway(array $pts): ?array {
    $urls = [];
    foreach ($pts as $i => [$la, $lo]) $urls["met$i"] = "https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=$la&lon=$lo";
    $res = [];
    foreach (fetch_all($urls) as $b) {
        $s = json_decode($b ?? '', true)['properties']['timeseries'] ?? null;
        if (!$s) return null;
        $res[] = array_map(function ($x) {
            $d = $x['data']['instant']['details'];
            return [strtotime($x['time']), $d['cloud_area_fraction_low'] ?? null, $d['cloud_area_fraction_medium'] ?? null, $d['cloud_area_fraction_high'] ?? null,
                    $d['relative_humidity'] ?? null, $x['data']['next_1_hours']['details']['precipitation_amount'] ?? null];
        }, $s);
    }
    return $res;
}

// ── לוויין: תמונה אחת לכל ישראל והים, משותפת לכולם ──
const SAT = [27, 28, 37, 37, 450, 500];   // lat0, lon0, lat1, lon1, רוחב, גובה
/** כמה ענן גבוה וקר רואה הלוויין עכשיו בכל נקודה (ערך אפור מעל הרקע הנקי). null אם אין תמונה או מחוץ לאזור */
function satellite(float $lat, float $lon, int $az): ?array {
    [$la0, $lo0, $la1, $lo1, $W, $H] = SAT;
    if ($lat < $la0 || $lat > $la1 || $lon < $lo0 || $lon > $lo1 || !function_exists('imagecreatefrompng')) return null;
    $meta = json_decode(cache_get('sat.json', 1200) ?? '', true);
    if (!$meta) {
        $lock = fopen(cache_file('sat.lock'), 'c'); flock($lock, LOCK_EX);
        $meta = json_decode(cache_get('sat.json', 1200) ?? '', true);
    }
    if (!$meta) {
        $t = intdiv(time() - 1900, 600) * 600;                                   // התמונה האחרונה מתפרסמת אחרי כ-25 דקות
        $iso = gmdate('Y-m-d\TH:i:s\Z', $t);
        $r = fetch_all(['sat' => "https://view.eumetsat.int/geoserver/wms?service=WMS&version=1.3.0&request=GetMap&layers=mtg_fd:ir105_hrfi&styles=&crs=EPSG:4326&bbox=$la0,$lo0,$la1,$lo1&width=$W&height=$H&format=image/png&time=$iso"], 6, false);                 // הלוויין הוא תוספת: לא מחכים לו הרבה
        $im = $r['sat'] ? @imagecreatefromstring($r['sat']) : false;
        $meta = ['t' => null];
        if ($im && imagesx($im) === $W && imagesy($im) === $H) {
            $hist = []; for ($y = 0; $y < $H; $y += 5) for ($x = 0; $x < $W; $x += 5) $hist[] = imagecolorsforindex($im, imagecolorat($im, $x, $y))['red'];
            sort($hist);
            if ($hist[count($hist) - 1] - $hist[0] > 25) {                       // תמונה ריקה או אחידה לא נחשבת
                cache_put('sat.png', $r['sat']);
                $meta = ['t' => $t, 'bg' => $hist[(int)(count($hist) * .1)]];
            }
        }
        cache_put('sat.json', json_encode($meta));
    }
    if (empty($meta['t']) || time() - $meta['t'] > 7200) return null;
    $im = @imagecreatefromstring((string)@file_get_contents(cache_file('sat.png'))); if (!$im) return null;
    $vals = [];
    foreach (KM as $k) {
        [$a, $o] = dest($lat, $lon, $az, $k);
        $cx = (int)(($o - $lo0) / ($lo1 - $lo0) * $W); $cy = (int)(($la1 - $a) / ($la1 - $la0) * $H); $s = $n = 0;
        for ($y = $cy - 3; $y <= $cy + 3; $y++) for ($x = $cx - 3; $x <= $cx + 3; $x++)
            if ($x >= 0 && $y >= 0 && $x < $W && $y < $H) { $s += imagecolorsforindex($im, imagecolorat($im, $x, $y))['red']; $n++; }
        $vals[] = $n ? round($s / $n - $meta['bg'], 1) : null;
    }
    return ['t' => $meta['t'], 'v' => $vals];
}

// ── חיפוש מקומות בעולם (בישראל החיפוש קורה בטלפון, מתוך places.json) ──
function geocode(string $q): array {
    $key = 'geo_' . md5(mb_strtolower($q));
    if ($c = cache_get($key, 30 * 86400)) return json_decode($c, true);
    if (!allow('geo', 120, 3600)) return [];
    $e = rawurlencode($q);
    $r = fetch_all([
        'om' => "https://geocoding-api.open-meteo.com/v1/search?name=$e&count=5&language=he",
        'ph' => "https://photon.komoot.io/api/?q=$e&limit=6&layer=city&layer=locality&layer=district&layer=other",
    ], 6);
    $list = [];
    foreach (json_decode($r['om'] ?? '', true)['results'] ?? [] as $x)
        $list[] = [str($x['name'], 60), str(implode(', ', array_unique(array_filter([$x['admin1'] ?? '', $x['country'] ?? '']))), 80), round($x['latitude'], 3), round($x['longitude'], 3)];
    foreach (json_decode($r['ph'] ?? '', true)['features'] ?? [] as $x) {
        $p = $x['properties']; if (empty($p['name']) || !in_array($p['osm_key'] ?? '', ['place', 'natural', 'tourism', 'leisure', 'boundary'], true)) continue;
        $list[] = [str($p['name'], 60), str(implode(', ', array_unique(array_filter([$p['city'] ?? $p['state'] ?? '', $p['country'] ?? '']))), 80),
                   round($x['geometry']['coordinates'][1], 3), round($x['geometry']['coordinates'][0], 3)];
    }
    $uniq = [];
    foreach ($list as $x) {
        foreach ($uniq as $u) if ($u[0] === $x[0] && abs($u[2] - $x[2]) < .15 && abs($u[3] - $x[3]) < .15) continue 2;
        $uniq[] = $x;
    }
    $uniq = array_slice($uniq, 0, 7);
    if ($r['om'] !== null || $r['ph'] !== null) cache_put($key, json_encode($uniq, JSON_UNESCAPED_UNICODE));
    return $uniq;
}
/** שם המקום הקרוב מתוך places.json, לכותרת של קישור ששותף */
function place_name(float $lat, float $lon): ?string {
    $spot = $town = null; $ds = 0.000003; $dt = 0.003;                            // המקום עצמו, ואם אין: היישוב הקרוב
    foreach (json_decode((string)@file_get_contents(__DIR__ . '/assets/places.json'), true) ?: [] as $p) {
        $d = ($p[2] - $lat) ** 2 + ($p[3] - $lon) ** 2;
        if ($d < $ds) { $ds = $d; $spot = $p[0]; }
        if ($d < $dt && $p[4] === 'c' && $p[5] >= 40) { $dt = $d; $town = $p[0]; }
    }
    return $spot ?? $town;
}

// ── דירוגים ──
function review_path(string $id): ?string {
    return preg_match('/^(\d{4}-\d{2})-[a-f0-9]{16}$/', $id, $m) ? dir_of("reviews/$m[1]") . "/$id.json" : null;
}
function review_load(string $id): ?array {
    $f = review_path($id);
    return $f && is_file($f) ? json_decode((string)file_get_contents($f), true) : null;
}
function review_save(array $r): bool { return json_save(review_path($r['id']), $r); }
/** @return list<array> מהחדש לישן */
function reviews_all(): array {
    $list = [];
    foreach (glob(DATA . '/reviews/*/*.json') ?: [] as $f) if (is_array($r = json_decode((string)file_get_contents($f), true))) $list[] = $r;
    usort($list, fn($a, $b) => $b['at'] <=> $a['at']);
    return $list;
}
/** קידוד מחדש: מוריד מיקום ופרטי מצלמה, ומוודא שזו באמת תמונה */
function save_photo(string $bin): ?string {
    if (strlen($bin) > 6_000_000) return null;
    $info = @getimagesizefromstring($bin);
    if (!$info || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true) || $info[0] * $info[1] > 26_000_000) return null;
    $im = @imagecreatefromstring($bin); if (!$im) return null;
    [$w, $h] = $info; $s = min(1, 1600 / max($w, $h));
    $dst = imagecreatetruecolor(max(1, (int)($w * $s)), max(1, (int)($h * $s)));
    imagecopyresampled($dst, $im, 0, 0, 0, 0, imagesx($dst), imagesy($dst), $w, $h);
    $name = bin2hex(random_bytes(12)) . '.jpg';
    return imagejpeg($dst, dir_of('photos') . "/$name", 84) ? $name : null;
}

/** ערבים שונים (יום + אזור של חצי מעלה). כמה דירוגים לאותו ערב נחשבים לאחד */
function evenings(array $reviews): array {
    $g = [];
    foreach ($reviews as $r) {
        if (!isset($r['forecast']['raw'], RATING_SCORE[$r['rating']])) continue;
        $g[$r['date'] . '_' . round($r['lat'] * 2) . '_' . round($r['lon'] * 2)][] = $r;
    }
    return $g;
}
function med(array $a): float { sort($a); $n = count($a); return $n % 2 ? $a[intdiv($n, 2)] : ($a[$n / 2 - 1] + $a[$n / 2]) / 2; }
