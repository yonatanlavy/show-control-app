import sys, time; sys.path.insert(0, 'try')
from drive import *
print(adb('install', '-r', 'apk/new/show-control-x86_64.apk', timeout=300).strip())
def now():
    """state and place of the show's own session, with the time since its last report added."""
    text = adb('shell', 'dumpsys', 'media_session'); up = float(adb('shell', 'cat', '/proc/uptime').split()[0]) * 1000
    for m in re.finditer(r'PlaybackState \{state=(\w+)\(\d+\), position=(\d+), buffered position=\d+, speed=([\d.]+), updated=(\d+)', text):
        if m.group(1) != 'NONE': return m.group(1), int(int(m.group(2)) + (up - int(m.group(4))) * float(m.group(3)))
    return 'NONE', 0
checks = []
def check(name, ok, *facts): checks.append(ok); print('OK  ' if ok else 'BAD ', name, *facts, flush=True)
start(); time.sleep(6); tap('Start building'); time.sleep(2)
tap('Import local audio', exact=True); pick(['01 Opening.wav', '02 Closer.wav'])
tap('Run', exact=True); time.sleep(3); tap('Yes, I rehearsed it'); time.sleep(1); tap('Start show mode', exact=True); time.sleep(4)
go = place('GO · 01'); pause = place('Pause'); back = place('Back'); fade = place('Fade out all')
press(go, 'GO'); time.sleep(4); a = now(); check('GO starts the first song', a[0] == 'PLAYING' and a[1] > 1000, a)
press(pause, 'Pause'); time.sleep(1.5); b = now(); time.sleep(4); c = now(); check('Pause holds the place', b[0] == c[0] == 'PAUSED' and b[1] == c[1], b, c)
press(pause, 'Resume'); time.sleep(2); d = now(); check('Resume goes on from there', d[0] == 'PLAYING' and c[1] <= d[1] < c[1] + 4000, d)
while now()[0] == 'PLAYING' and now()[1] < 38300: time.sleep(.2)
e = now(); press(go, 'GO near the end of the song'); time.sleep(3.2); f = now(); check('the next song follows a GO near the end at once', e[1] > 38000 and f[0] == 'PLAYING' and 300 < f[1] < 4500, e, f)
press(back, 'Back'); time.sleep(2.5); g = now(); print('after Back:', g)
press(fade, 'Fade out all'); time.sleep(4); h = now(); check('Fade out all ends in silence', h[0] != 'PLAYING', h, len(sound()), 'outputs'); see('end')
print(sum(checks), 'of', len(checks), 'checks passed'); finish(0 if all(checks) else 1)
