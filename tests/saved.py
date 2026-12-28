"""The saved forecast of 24.12.2026, moved to today, so that screen tests never wait for a weather service."""
import copy, json, os, time
RAW = json.load(open(os.path.dirname(os.path.abspath(__file__)) + '/fixtures/wx.json', encoding='utf8'))
def weather(cover=None, sea=True):
    """cover: (low, mid, high) in percent, the same everywhere. None: the clouds as they were saved."""
    d = copy.deepcopy(RAW); move = (int(time.time()) - d['path'][0]['hourly']['time'][0]) // 86400 * 86400; d['fetched'] = int(time.time()); d['sea'] = sea; d['sat'] = None
    for p in d['path'] + [d['here'], d['air']]:
        if not p: continue
        p['hourly']['time'] = [t + move for t in p['hourly']['time']]
        for k, v in p['hourly'].items():
            for i, n in enumerate(('low', 'mid', 'high')):
                if cover and k.startswith('cloud_cover_' + n): p['hourly'][k] = [cover[i]] * len(v)
    return d
