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
names = ['01 Opening.wav', '02 Closer.wav']
if subprocess.run('sudo apt-get install -y -q ffmpeg > /dev/null 2>&1 || (sudo apt-get update -q > /dev/null 2>&1; sudo apt-get install -y -q ffmpeg > /dev/null 2>&1); which ffmpeg', shell=True).returncode == 0:
    for f in names:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-ar', '44100', '-ac', '2', '-b:a', '192k', f.replace('.wav', '.mp3')], check=True); adb('push', f.replace('.wav', '.mp3'), '/sdcard/Download/' + f.replace('.wav', '.mp3')); adb('shell', 'rm', f'"/sdcard/Download/{f}"')
    names = [f.replace('.wav', '.mp3') for f in names]; adb('shell', 'content', 'call', '--uri', 'content://media/', '--method', 'scan_volume', '--arg', 'external_primary')
print('files:', names, flush=True); results = {}
for version in ('old', 'new'):
    adb('uninstall', PKG); print(version, adb('install', f'apk/{version}/show-control-x86_64.apk', timeout=300).strip()); start(); time.sleep(7)
    if version == 'old': tap('Start building'); time.sleep(2); tap('Import local audio', exact=True)
    else: tap('Add songs', exact=True)
    pick(names); time.sleep(4)
    if version == 'old': tap('Run', exact=True); time.sleep(3); tap('Yes, I rehearsed it'); time.sleep(1); tap('Start show mode', exact=True)
    else: tap('Start show', exact=True); time.sleep(2); tap('Yes, go to the stage', exact=True)
    time.sleep(5); go = place('GO · 01'); back = place('Back'); times = []
    for turn in range(20):
        pressed = go_press(go); time.sleep(1.6); at = began(); times.append(round(at - pressed) if at else None); press(back, 'Back'); time.sleep(2)
    results[version] = [v for v in times if v is not None]; print(version, 'GO, ms after the press:', times, flush=True); check(version + ' plays every time', None not in times)
if all(results.values()): print('RESULT GO median ms, before and now:', *(statistics.median(results[v]) for v in ('old', 'new')), '| slowest:', *(max(results[v]) for v in ('old', 'new')), flush=True)
done()
