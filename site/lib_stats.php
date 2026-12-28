<?php
/**
 * lib_stats.php: מי נכנס ומה עשו. שורה לכל שליחה בקובץ data/stats/YYYY-MM-DD.jsonl.
 * כתובת ה-IP והמכשיר נשמרים רק כטביעה חד-כיוונית: אפשר לספור מבקרים שונים, ואי אפשר לדעת מי הם.
 */
declare(strict_types=1);

const EVENTS = [   // כל מה שהטלפון רשאי לדווח, והמילים שרואים בדף המנהל
    'view' => 'ראו תחזית', 'day' => 'החליפו ערב', 'drag' => 'הזיזו את השמש', 'more' => 'גללו לפרטים', 'sources' => 'בדקו את המקורות', 'search' => 'חיפשו מקום', 'gps' => 'נתנו מיקום', 'nogps' => 'לא נתנו מיקום',
    'map' => 'פתחו את המפה', 'near' => 'חיפשו קרוב אליהם', 'spot' => 'פתחו נקודה', 'nav' => 'ניווטו לנקודה', 'spotadd' => 'שלחו נקודה', 'spotphoto' => 'שלחו תמונה לנקודה',
    'share' => 'שיתפו קישור', 'card' => 'שיתפו תמונה', 'spotshare' => 'שיתפו נקודה', 'rate' => 'דירגו שקיעה', 'photo' => 'הוסיפו תמונה לדירוג', 'install' => 'הוסיפו למסך הבית', 'group' => 'נכנסו לקבוצה',
    'nowx' => 'התחזית לא נטענה', 'err' => 'תקלה בדף',
];
const SOURCES = ['share' => 'קישור ששותף', 'app' => 'ממסך הבית', 'whatsapp' => 'וואטסאפ', 'instagram' => 'אינסטגרם', 'facebook' => 'פייסבוק', 'tiktok' => 'טיקטוק', 'telegram' => 'טלגרם', 'google' => 'גוגל', 'direct' => 'ישר לכתובת'];

function mark(string $what, string $v): string { return substr(hash_hmac('sha256', "$what|$v", envv('REVIEWS_KEY', 'x')), 0, 12); }
function is_bot(string $ua): bool { return $ua === '' || (bool)preg_match('/bot|crawl|spider|slurp|preview|headless|facebookexternalhit|whatsapp\/|curl|python|monitor|lighthouse/i', $ua); }
function device_of(string $ua): string {
    return preg_match('/iPhone|iPod/', $ua) ? 'אייפון' : (preg_match('/Android/', $ua) ? 'אנדרואיד' : (preg_match('/iPad|Macintosh.*Mobile/', $ua) ? 'אייפד' : 'מחשב'));
}
function stats_add(array $in): bool {
    $ua = (string)($_SERVER['HTTP_USER_AGENT'] ?? ''); $dev = str($in['d'] ?? '', 40);
    if (is_bot($ua) || !preg_match('/^[a-z0-9\-]{16,40}$/i', $dev) || !preg_match('/^[a-z0-9]{6,16}$/', (string)($in['s'] ?? ''))) return false;
    $ev = [];
    foreach (array_slice((array)($in['ev'] ?? []), 0, 60) as $e) if (is_array($e) && isset(EVENTS[$e[0] ?? ''])) $ev[] = [$e[0], str($e[1] ?? '', $e[0] === 'err' ? 160 : 60)];
    $src = strtolower(str($in['src'] ?? '', 24));
    $r = ['at' => time(), 'ip' => mark('ip', (string)($_SERVER['REMOTE_ADDR'] ?? '')), 'd' => mark('dev', $dev), 's' => $in['s'], 'n' => max(1, min(9999, (int)($in['n'] ?? 1))),
        'os' => device_of($ua), 'src' => preg_match('/^[a-z0-9_\-]{2,24}$/', $src) ? $src : 'direct', 'dur' => max(0, min(7200, (int)($in['dur'] ?? 0))), 'ms' => max(0, min(60000, (int)($in['ms'] ?? 0))), 'ev' => $ev];
    return @file_put_contents(dir_of('stats') . '/' . date('Y-m-d') . '.jsonl', json_encode($r, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE) . "\n", FILE_APPEND | LOCK_EX) !== false;
}
/** ביקורים: כל השליחות של אותו ביקור מאוחדות לאחת. מהישן לחדש */
function visits(int $from, int $to): array {
    $v = [];
    for ($d = strtotime(date('Y-m-d 12:00', $from)); $d <= $to + 43200; $d += 86400) {
        $h = @fopen(DATA . '/stats/' . date('Y-m-d', $d) . '.jsonl', 'r'); if (!$h) continue;
        while (($l = fgets($h)) !== false) {
            $r = json_decode($l, true); if (!$r || $r['at'] < $from || $r['at'] > $to) continue;
            $k = $r['d'] . $r['s'];
            if (!isset($v[$k])) $v[$k] = $r;
            else { array_push($v[$k]['ev'], ...$r['ev']); $v[$k]['dur'] = max($v[$k]['dur'], $r['dur']); $v[$k]['ms'] = $v[$k]['ms'] ?: $r['ms']; }
        }
        fclose($h);
    }
    return array_values($v);
}
