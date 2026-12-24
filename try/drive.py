"""Drives the finished app on an emulator without internet: open, add songs, play, stop. Prints what it sees."""
import re, subprocess, sys, time, html, os
OUT = os.environ.get('OUT', 'shots'); os.makedirs(OUT, exist_ok=True); PKG = 'app.showcontrol.working'; count = [0]
def adb(*a, timeout=60, binary=False):
    p = subprocess.run(['adb', *a], capture_output=True, timeout=timeout); return p.stdout if binary else p.stdout.decode(errors='replace') + p.stderr.decode(errors='replace')
def shot(name):
    count[0] += 1; data = adb('exec-out', 'screencap', '-p', binary=True); open(f'{OUT}/{count[0]:02d}-{name}.png', 'wb').write(data)
def nodes():
    for _ in range(2):
        adb('shell', 'rm', '-f', '/sdcard/ui.xml'); adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml'); xml = adb('shell', 'cat', '/sdcard/ui.xml')
        found = []
        for m in re.finditer(r'<node ([^>]*)', xml):
            a = dict(re.findall(r'([\w-]+)="([^"]*)"', m.group(1))); b = re.findall(r'\d+', a.get('bounds', ''))
            if len(b) == 4: found.append({'text': html.unescape(a.get('text', '')), 'desc': html.unescape(a.get('content-desc', '')), 'box': list(map(int, b)), 'on': a.get('enabled') == 'true', 'pkg': a.get('package', '')})
        if found: return found
        time.sleep(1)
    return []
def says(): return ' | '.join(dict.fromkeys(t for n in nodes() for t in (n['text'], n['desc']) if t))
def find(label, exact=False, last=False):
    for n in (reversed(nodes()) if last else nodes()):
        for t in (n['text'], n['desc']):
            if t and n['on'] and (t == label if exact else label.lower() in t.lower()): return n
def wait(label, seconds=30, exact=False, last=False):
    end = time.time() + seconds
    while time.time() < end:
        n = find(label, exact, last)
        if n: return n
        time.sleep(1)
def tap(label, seconds=30, exact=False, must=True, hold=0, last=False):
    n = wait(label, seconds, exact, last)
    if not n:
        shot('missing'); print(f'NOT FOUND "{label}". On screen: {says()}', flush=True)
        if must: finish(1)
        return False
    x = (n['box'][0] + n['box'][2]) // 2; y = (n['box'][1] + n['box'][3]) // 2
    if hold: adb('shell', 'input', 'swipe', str(x), str(y), str(x), str(y), str(hold))
    else: adb('shell', 'input', 'tap', str(x), str(y))
    print(f'tapped "{label}"', flush=True); time.sleep(1.5); return True
def see(name):
    shot(name); print(f'[{name}] ON SCREEN:', says(), flush=True)
def pick(files):
    """In the phone's own file list: hold the first file, tap the others, open them."""
    for _ in range(3):
        if wait(files[0], 15): break
        if tap('Show roots', 3, must=False): tap('Downloads', 5, must=False)
    see('file-list'); tap(files[0], 10, hold=900)
    for f in files[1:]: tap(f, 10)
    if not (tap('Select', 5, exact=True, must=False) or tap('Open', 5, exact=True, must=False)): see('no-select')
    time.sleep(4)
def session():
    text = adb('shell', 'dumpsys', 'media_session'); lines = [l.strip() for l in text.split('\n')]
    keep = [l for l in lines if l.startswith('state=PlaybackState') or l.startswith('metadata:')]
    return ' || '.join(re.sub(r'actions=.*', '', l)[:220] for l in keep) or 'no session'
def place(label, exact=False):
    """Where a key is, also while it is not open yet."""
    for _ in range(8):
        for n in nodes():
            for t in (n['text'], n['desc']):
                if t and (t == label if exact else label.lower() in t.lower()): return ((n['box'][0] + n['box'][2]) // 2, (n['box'][1] + n['box'][3]) // 2)
        time.sleep(1)
def press(spot, name):
    adb('shell', 'input', 'tap', str(spot[0]), str(spot[1])); print('pressed', name, flush=True)
def crashed():
    log = adb('logcat', '-d', '-v', 'time', timeout=120); open(f'{OUT}/log.txt', 'a').write(log)
    bad = [l for l in log.split('\n') if re.search(r'FATAL EXCEPTION|Fatal signal|ReactNativeJS.*(Error|Unhandled)|ANR in ' + PKG, l)]
    return bad
def finish(code):
    bad = crashed(); print('CRASHES AND ERRORS:', len(bad)); print('\n'.join(bad[:30])); print('process:', adb('shell', 'pidof', PKG).strip() or 'NOT RUNNING'); sys.exit(code)
def start():
    print(adb('shell', 'am', 'start', '-W', '-n', PKG + '/.MainActivity').strip(), flush=True)
def sound():
    s = adb('shell', 'dumpsys', 'audio'); players = [l.strip() for l in s.split('\n') if 'AudioPlaybackConfiguration' in l and 'state:started' in l]
    return players
