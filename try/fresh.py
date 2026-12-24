import sys, time; sys.path.insert(0, 'try')
from drive import *
print(adb('install', '-r', 'apk/new/show-control-x86_64.apk', timeout=300).strip())
print('network:', adb('shell', 'cmd', 'connectivity', 'airplane-mode').strip(), adb('shell', 'ping', '-c', '1', '-W', '2', '8.8.8.8').strip().split('\n')[-1])
start(); time.sleep(8); shot('opened'); print('ON SCREEN:', says(), flush=True)
tap('Start building'); time.sleep(2); shot('playlist'); print('ON SCREEN:', says(), flush=True)
tap('Import'); time.sleep(4); shot('import'); print('ON SCREEN:', says(), flush=True)
finish(0)
