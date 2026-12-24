import sys, time; sys.path.insert(0, 'try')
from drive import *
print(adb('install', '-r', 'apk/new/show-control-x86_64.apk', timeout=300).strip())
print('network:', adb('shell', 'cmd', 'connectivity', 'airplane-mode').strip(), adb('shell', 'ping', '-c', '1', '-W', '2', '8.8.8.8').strip().split('\n')[-1])
start(); time.sleep(6); see('opened')
tap('Start building'); time.sleep(2)
tap('Import local audio', exact=True); pick(['01 Opening.wav', '02 Closer.wav']); see('songs')
tap('Run', exact=True); time.sleep(3); see('run')
tap('Yes, I rehearsed it'); time.sleep(1); tap('Start show mode', exact=True); time.sleep(4); see('ready')
for label in ('Allow', 'While using the app'): tap(label, 2, must=False)
if tap('GO', 8, must=False):
    time.sleep(2); print('SOUND PLAYING:', sound()); see('playing'); tap('GO', 8, must=False); time.sleep(3); print('SOUND AFTER THE NEXT GO:', sound()); see('second-song')
    tap('Stop all', 6, must=False, hold=1200); time.sleep(2); print('SOUND AFTER STOP:', sound()); see('stopped')
finish(0)
