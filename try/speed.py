"""From the press on GO to the song: the same way for the version of 25 December and for this one. Real Android player, no real loudspeaker."""
import sys, time, statistics; sys.path.insert(0, 'try')
from common import *
def began():
    text = adb('shell', 'dumpsys', 'media_session')
    for m in re.finditer(r'PlaybackState \{state=(\w+)\(\d+\), position=(\d+), buffered position=\d+, speed=([\d.]+), updated=(\d+)', text):
        if m.group(1) == 'PLAYING': return int(m.group(4)) - int(m.group(2))
def go_press(spot):
    # The tap returns when the app has taken it, so the time right after it is the time of the press.
    return float(adb('shell', f'input tap {spot[0]} {spot[1]}; cat /proc/uptime').split()[0]) * 1000
results = {}
for version in ('old', 'new'):
    adb('uninstall', PKG); print(version, adb('install', f'apk/{version}/show-control-x86_64.apk', timeout=300).strip()); start(); time.sleep(7)
    if version == 'old': tap('Start building'); time.sleep(2); tap('Import local audio', exact=True)
    else: tap('Add songs', exact=True)
    pick(['01 Opening.wav', '02 Closer.wav']); time.sleep(3)
    if version == 'old': tap('Run', exact=True); time.sleep(3); tap('Yes, I rehearsed it'); time.sleep(1); tap('Start show mode', exact=True)
    else: tap('Start show', exact=True); time.sleep(2); tap('Yes, go to the stage', exact=True)
    time.sleep(5); go = place('GO · 01'); fade = place('Fade out all'); first, second = [], []
    for turn in range(6):
        for kept in (first, second):
            pressed = go_press(go); time.sleep(2.5); at = began(); kept.append(round(at - pressed) if at else None)
        press(fade, 'Fade out'); time.sleep(4.5)
    results[version] = (first, second); print(version, 'first GO, ms after the press:', first, '| next song:', second, flush=True)
    check(version + ' plays every time', None not in first + second)
for index, name in enumerate(('first GO', 'next song')):
    print('RESULT', name, 'median ms, before and now:', *(statistics.median([v for v in results[version][index] if v is not None]) for version in ('old', 'new')), flush=True)
done()
