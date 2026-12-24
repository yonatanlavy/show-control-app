import sys, time; sys.path.insert(0, 'try')
from drive import *
print('remove the first copy:', adb('uninstall', PKG).strip())
print('old:', adb('install', 'apk/old/show-control-x86_64.apk', timeout=300).strip())
adb('logcat', '-c'); start(); time.sleep(6)
tap('Start building'); time.sleep(3); see('old-start')
if not wait('Import local audio', 3, exact=True):
    tap('New show'); see('old-new-show'); tap('New show', 6, exact=True, last=True); time.sleep(2); see('old-after-save')
if not wait('Import local audio', 3, exact=True): tap('Builder', 4, exact=True, must=False); time.sleep(2); see('old-builder')
if tap('Import local audio', 6, exact=True, must=False) or tap('Import', 4, must=False):
    pick(['01 Opening.wav', '02 Closer.wav']); see('old-songs')
adb('shell', 'am', 'force-stop', PKG)
print('new over old:', adb('install', '-r', 'apk/new/show-control-x86_64.apk', timeout=300).strip())
start(); time.sleep(8); see('after-update'); print('KEPT:', [f for f in ('My show', '01 Opening', '02 Closer') if f in says()])
if tap('Playlist', 4, exact=True, must=False): (time.sleep(2), see('after-update-playlist'), print('KEPT:', [f for f in ('My show', 'Opening', 'Closer') if f in says()]))
finish(0)
