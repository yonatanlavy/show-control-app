import sys, time; sys.path.insert(0, 'try')
from drive import *
exec(open('try/keys.py').read().split("start(); time.sleep(6)")[0])
start(); time.sleep(6); tap('Start building'); time.sleep(2)
tap('Import local audio', exact=True); pick(['01 Opening.wav', '02 Closer.wav'])
# The song editor: play, stop, and at once play again.
tap('Edit song · 01 Opening', exact=True); time.sleep(2); see('editor')
play = place('Play')
if play:
    before = len(sound()); press(play, 'Play'); time.sleep(2.5); one = len(sound()); press(play, 'Stop or pause'); time.sleep(.15); press(play, 'Play again'); time.sleep(2.5); two = len(sound())
    check('the editor plays, stops and plays again', two >= 1 and one >= 1, before, one, two); press(play, 'Stop'); time.sleep(2)
text = says(); check('no error is shown in the editor', not re.search(r'needs attention|try again|went wrong', text, re.I), text[:500])
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); time.sleep(2)
# Rehearsal with a jump.
tap('Rehearse', exact=True); time.sleep(3); see('rehearsal-start')
go = place('GO')
if go:
    press(go, 'GO'); time.sleep(3); a = now(); check('a rehearsal starts the song', a[0] == 'PLAYING', a)
    print('moving screen:', says()[:200]); shot('rehearsal')
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); time.sleep(3); see('after-back')
b = now(); print('after leaving:', b)
adb('shell', 'am', 'force-stop', PKG); start(); time.sleep(6); see('opened-again')
check('the show is there after the app was closed hard', 'My show' in says())
# Hebrew.
tap('More', exact=True); time.sleep(2); see('more')
if tap('Settings', 4, must=False) or tap('Language', 4, must=False): time.sleep(2); see('settings')
if tap('עברית', 4, must=False) or (tap('Language', 4, must=False) and tap('עברית', 6, must=False)): time.sleep(2); see('hebrew')
print(sum(checks), 'of', len(checks), 'checks passed'); finish(0 if all(checks) else 1)
