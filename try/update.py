import sys, time; sys.path.insert(0, 'try')
from drive import *
print('remove the first copy:', adb('uninstall', PKG).strip())
print('old:', adb('install', 'apk/old/show-control-x86_64.apk', timeout=300).strip())
adb('logcat', '-c'); start(); time.sleep(8); shot('old-opened'); print('OLD, ON SCREEN:', says(), flush=True)
finish(0)
