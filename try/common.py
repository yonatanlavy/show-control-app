from drive import *
def now():
    """state and place of the show's own session, with the time since its last report added."""
    text = adb('shell', 'dumpsys', 'media_session'); up = float(adb('shell', 'cat', '/proc/uptime').split()[0]) * 1000
    for m in re.finditer(r'PlaybackState \{state=(\w+)\(\d+\), position=(\d+), buffered position=\d+, speed=([\d.]+), updated=(\d+)', text):
        if m.group(1) != 'NONE': return m.group(1), int(int(m.group(2)) + (up - int(m.group(4))) * float(m.group(3)))
    return 'NONE', 0
checks = []
def check(name, ok, *facts): checks.append(bool(ok)); print('OK  ' if ok else 'BAD ', name, *facts, flush=True)
def done():
    print(sum(checks), 'of', len(checks), 'checks passed'); finish(0 if all(checks) else 1)
def memory():
    m = re.search(r'TOTAL PSS:\s+(\d+)', adb('shell', 'dumpsys', 'meminfo', PKG)); return round(int(m.group(1)) / 1024) if m else None
