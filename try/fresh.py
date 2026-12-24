import sys, time; sys.path.insert(0, 'try')
from drive import *
print(adb('install', '-r', 'apk/new/show-control-x86_64.apk', timeout=300).strip())
print('network:', adb('shell', 'cmd', 'connectivity', 'airplane-mode').strip(), adb('shell', 'ping', '-c', '1', '-W', '2', '8.8.8.8').strip().split('\n')[-1])
start(); time.sleep(6); see('opened')
tap('Start building'); time.sleep(2)
tap('Import local audio', exact=True); pick(['01 Opening.wav', '02 Closer.wav']); see('songs')
tap('Run', exact=True); time.sleep(3); see('run')
for label in ('Start show', 'Start the show', 'Prepare', 'Get ready', 'Allow', 'Start show'):
    if tap(label, 4, must=False): time.sleep(3); see('after-' + label.replace(' ', '-'))
if tap('GO', 6, exact=True, must=False) or tap('GO', 4, must=False):
    time.sleep(3); see('playing'); print('SOUND PLAYING:', sound()); time.sleep(4); see('playing-later')
finish(0)
