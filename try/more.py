import sys, time; sys.path.insert(0, 'try')
from common import *
print(adb('install', '-r', 'apk/new/show-control-x86_64.apk', timeout=300).strip())
start(); time.sleep(6); tap('Add songs', exact=True); pick(['01 Opening.wav', '02 Closer.wav']); time.sleep(6)
kept = adb('shell', 'run-as', PKG, 'ls', 'cache/show-control-waves').strip(); print('waves kept (only readable in a debug build):', kept[:120])
tap('Edit song · 01 Opening'); time.sleep(3); see('song'); play = place('Play', exact=True)
if play:
    press(play, 'Play'); time.sleep(2.5); one = len(sound()); press(play, 'Stop or pause'); time.sleep(.15); press(play, 'Play again'); time.sleep(2.5); two = len(sound()); check('the song page plays, stops and plays again', two >= 1 and one >= 1, one, two); press(play, 'Stop'); time.sleep(1)
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); time.sleep(1.5); see('back-in-the-list'); text = says(); check('Back shows the playlist', 'Opening' in text and 'Closer' in text and 'Start show' in text and 'Song 1 of 2' not in text)
tap('Edit song · 02 Closer'); time.sleep(2); text = says(); check('the other song opens', 'Song 2 of 2' in text, text[-420:]); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); time.sleep(1.5); text = says(); check('and Back again shows the playlist', 'Start show' in text and 'Song 2 of 2' not in text)
tap('Rehearse', exact=True); time.sleep(3); see('rehearsal'); go = place('GO')
if go:
    press(go, 'GO'); time.sleep(3); a = now(); check('a rehearsal starts the song', a[0] == 'PLAYING', a); shot('rehearsing'); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); time.sleep(3); see('after-rehearsal')
adb('shell', 'am', 'force-stop', PKG); start(); time.sleep(6); see('opened-again'); check('the show is there after the app was closed hard', 'My show' in says() or 'Opening' in says()); done()
