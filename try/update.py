import sys, time; sys.path.insert(0, 'try')
from drive import *
print('remove the first copy:', adb('uninstall', PKG).strip())
print('old:', adb('install', 'apk/old/show-control-x86_64.apk', timeout=300).strip())
adb('logcat', '-c'); start(); time.sleep(6)
tap('Start building'); time.sleep(3); see('old-start')
for label in ('New show', 'Create show'):
    if tap(label, 4, must=False): see('old-' + label.replace(' ', '-'))
if tap('Import local audio', 6, must=False) or tap('Import', 4, must=False):
    pick(['01 Opening.wav', '02 Closer.wav']); see('old-songs')
adb('shell', 'am', 'force-stop', PKG)
print('new over old:', adb('install', '-r', 'apk/new/show-control-x86_64.apk', timeout=300).strip())
start(); time.sleep(8); see('after-update')
if tap('Playlist', 4, exact=True, must=False): see('after-update-playlist')
finish(0)
