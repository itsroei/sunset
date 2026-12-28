<?php
/**
 * lib_spots.php: נקודות התצפית.
 *   assets/spots.json         הנקודות שבאות עם האפליקציה (נבנה ב-tools/build_spots.py)
 *   data/spots/<id>.json      מה שאנשים שלחו. status: pending / approved / rejected. רק approved יוצא החוצה
 */
declare(strict_types=1);

function spots_builtin(): array { static $s; return $s ??= json_load(__DIR__ . '/assets/spots.json') ?? []; }
function spot_path(string $id): ?string { return preg_match('/^u[a-f0-9]{14}$/', $id) ? dir_of('spots') . "/$id.json" : null; }
function spot_load(string $id): ?array { $f = spot_path($id); return $f ? json_load($f) : null; }
function spot_save(array $s): bool { return json_save(spot_path($s['id']), $s); }
/** @return list<array> מהחדש לישן */
function submissions(): array {
    $l = array_values(array_filter(array_map('json_load', glob(DATA . '/spots/u*.json') ?: [])));
    usort($l, fn($a, $b) => $b['at'] <=> $a['at']);
    return $l;
}
function spot_photo(string $n, string $by, string $id): array { return ['f' => "api.php?a=img&s=$id&n=$n", 'by' => $by]; }

/** מה שהאפליקציה רואה: נקודות שאושרו, תמונות שאושרו לנקודות קיימות, נקודות שהוסתרו, קבוצות */
function spots_public(): array {
    $new = []; $more = []; $set = settings(); $owner = $set['owner'] ?: 'צוות האפליקציה';
    foreach (array_reverse(submissions()) as $s) {
        if ($s['status'] !== 'approved') continue;
        $by = $s['credit'] ?: (!empty($s['own']) ? $owner : 'אורח'); $ph = array_map(fn($n) => spot_photo($n, $by, $s['id']), $s['photos']);
        if ($s['type'] === 'new') $new[] = ['id' => $s['id'], 'r' => region($s['lat']), 'k' => $s['kind'], 'n' => $s['name'], 't' => $s['town'], 'lat' => $s['lat'], 'lon' => $s['lon'],
            'w' => $s['walk'], 'd' => $s['desc'], 'h' => $s['how'], 'x' => $s['note'], 'by' => $by, 'p' => $ph];
        elseif ($ph) $more[$s['spot']] = array_merge($more[$s['spot']] ?? [], $ph);
    }
    return ['spots' => $new, 'photos' => (object)$more, 'hidden' => array_values($set['hidden']), 'groups' => array_filter($set['groups']), 'owner' => $owner];
}
function region(float $lat): string { return $lat > 32.45 ? 'n' : ($lat > 31.86 ? 'c' : ($lat > 31.6 ? 'j' : 's')); }
/** תמונה יוצאת החוצה רק אם היא שייכת לשליחה שאושרה */
function spot_photo_ok(string $id, string $n): bool { $s = spot_load($id); return $s && $s['status'] === 'approved' && in_array($n, $s['photos'], true); }

function flat_km(float $a, float $b, float $c, float $d): float { return hypot(($a - $c) * 111.2, ($b - $d) * 111.2 * cos(deg2rad($a))); }
/** אזימוט השקיעה, מעוגל ל-5 מעלות כמו בטלפון */
function sunset_az(int $t, float $lat): int {
    $dec = deg2rad(-23.44) * cos(2 * M_PI / 365.24 * ((int)gmdate('z', $t) + 10));
    return (int)(round((360 - rad2deg(acos(max(-1, min(1, sin($dec) / cos(deg2rad($lat))))))) / 5) * 5);
}
/**
 * התחזית של הערב לכל הנקודות, בבקשה אחת לכל שירות. נקודות קרובות (עד 14 ק"מ) חולקות אותם שמיים,
 * ונקודות רחוקות במסלול האור (100 ק"מ ומעלה) מעוגלות לרשת של רבע מעלה כדי שכמה אזורים יחלקו אותן.
 * הציון עצמו מחושב בטלפון, באותה נוסחה של המסך הראשי (assets/engine.js).
 */
function tonight(): ?array {
    $t = fn($d) => date_sun_info(strtotime($d), 32.08, 34.78)['sunset'];
    $sun = $t('today 12:00'); if (time() > $sun + 45 * 60) $sun = $t('tomorrow 12:00');
    $ttl = $sun - time() < 3 * 3600 ? 5400 : 3 * 3600;
    $all = array_merge(spots_builtin(), array_filter(submissions(), fn($s) => $s['status'] === 'approved' && $s['type'] === 'new' && $s['lat'] > 29 && $s['lat'] < 33.6 && $s['lon'] > 34 && $s['lon'] < 36));
    $cl = []; $map = [];
    foreach ($all as $s) {
        $best = null; $bd = 14;
        foreach ($cl as $i => $c) if (($d = flat_km($s['lat'], $s['lon'], $c[0], $c[1])) < $bd) { $bd = $d; $best = $i; }
        if ($best === null) { $best = count($cl); $cl[] = [round($s['lat'], 2), round($s['lon'], 2)]; }
        $map[$s['id']] = $best;
    }
    if (!$cl) return null;
    $key = 'tonight2_' . date('Ymd', $sun) . '_' . substr(md5(json_encode($cl)), 0, 8);
    $w = json_decode(cache_get($key, $ttl) ?? '', true);
    if (!$w) {
        $lock = fopen(cache_file("$key.lock"), 'c');
        $stale = json_decode(cache_get($key, 86400) ?? '', true);
        if (!flock($lock, $stale ? LOCK_EX | LOCK_NB : LOCK_EX)) $w = $stale;     // מישהו כבר מרענן: בינתיים הקודם
        else {
            $w = json_decode(cache_get($key, $ttl) ?? '', true);
            if (!$w && is_file(cache_file("$key.fail")) && time() - filemtime(cache_file("$key.fail")) < 300) $w = $stale;
            elseif (!$w) {
                $w = tonight_fetch($cl, $sun);
                if ($w) cache_put($key, json_encode($w)); else { @touch(cache_file("$key.fail")); $w = $stale; }
            }
        }
    }
    if (!$w) return null;
    foreach ($w['c'] as &$c) $c['sat'] = satellite($c['lat'], $c['lon'], $c['az']);
    return $w + ['map' => $map, 'sunset' => $sun];
}
function tonight_fetch(array $cl, int $sun): ?array {
    $ids = array_keys(json_load(__DIR__ . '/assets/sources.json')['models']); $models = implode(',', $ids);
    $k = envv('OPENMETEO_KEY'); $pre = $k ? 'customer-' : ''; $h0 = intdiv($sun, 3600) * 3600 - 3 * 3600;
    $q = 'timezone=GMT&timeformat=unixtime&start_hour=' . gmdate('Y-m-d\TH:i', $h0) . '&end_hour=' . gmdate('Y-m-d\TH:i', $h0 + 5 * 3600) . ($k ? "&apikey=$k" : '');
    $pts = []; $use = [];
    foreach ($cl as $i => [$la, $lo]) foreach (KM as $n => $km) {
        [$a, $o] = dest($la, $lo, sunset_az($sun, $la), $km); $g = $km >= 100 ? .25 : .1;
        $a = round(round($a / $g) * $g, 2); $o = round(round($o / $g) * $g, 2); $id = "$a,$o";
        $pts[$id] ??= count($pts); $use[$i][$n] = $pts[$id];
    }
    $ll = fn($list) => 'latitude=' . implode(',', array_column($list, 0)) . '&longitude=' . implode(',', array_column($list, 1));
    $r = fetch_all([
        'path' => "https://{$pre}api.open-meteo.com/v1/forecast?" . $ll(array_map(fn($x) => explode(',', $x), array_keys($pts))) . "&hourly=cloud_cover_low,cloud_cover_mid,cloud_cover_high&models=$models&$q",
        'here' => "https://{$pre}api.open-meteo.com/v1/forecast?" . $ll($cl) . "&hourly=relative_humidity_2m,precipitation&models=$models&$q",
        'air' => "https://{$pre}air-quality-api.open-meteo.com/v1/air-quality?" . $ll($cl) . "&hourly=aerosol_optical_depth&$q",
    ], 25);
    $list = function (?string $b) { $j = json_decode($b ?? '', true); return !$j ? [] : (isset($j[0]) ? $j : [$j]); };
    $P = $list($r['path']); $H = $list($r['here']); $A = $list($r['air']);
    if (count($P) !== count($pts)) return null;
    $int = fn($a) => $a === null ? null : array_map(fn($v) => $v === null ? null : (int)round($v), $a);
    $out = [];
    foreach ($cl as $i => [$la, $lo]) {
        $m = [];
        foreach ($ids as $id) {
            $rows = array_map(fn($p) => [$int($P[$p]['hourly']["cloud_cover_low_$id"] ?? null), $int($P[$p]['hourly']["cloud_cover_mid_$id"] ?? null), $int($P[$p]['hourly']["cloud_cover_high_$id"] ?? null)], $use[$i]);
            $m[$id] = ['p' => $rows, 'rh' => $int($H[$i]['hourly']["relative_humidity_2m_$id"] ?? null), 'rain' => $H[$i]['hourly']["precipitation_$id"] ?? null];
        }
        $out[] = ['lat' => $la, 'lon' => $lo, 'az' => sunset_az($sun, $la), 'm' => $m, 'aod' => $A[$i]['hourly']['aerosol_optical_depth'] ?? null];
    }
    return ['fetched' => time(), 'time' => $P[0]['hourly']['time'], 'c' => $out];
}
