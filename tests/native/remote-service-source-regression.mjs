/* Compiles the whole Android remote module (modules/show-controller) against small doubles of Android, Flic and Expo, and
 * uses it as the app does: arm, press, type, end the show, lose a permission.
 * This is not an Android build, and it says nothing about a real remote.
 *
 *   node tests/native/remote-service-source-regression.mjs [--java=path] [--kotlin-lib=folder of compiler jars]
 */
import fs from 'node:fs';
import path from 'node:path';
import { compileAndRun, doubles, root } from './support/kotlin-run.mjs';

const module = 'modules/show-controller/android/src/main/java/app/showcontrol/controller';
compileAndRun({
  name: 'remote-service', main: 'app.showcontrol.controller.RemoteChecksKt',
  files: [...fs.readdirSync(path.join(root, module)).filter((file) => file.endsWith('.kt')).map((file) => `${module}/${file}`), 'modules/show-audio/android/src/main/java/app/showcontrol/audio/NativeRemoteCoordinator.kt',
    'tests/native/spoken-stop/Json.kt', 'tests/native/remote-service/RemoteChecks.kt'],
  written: doubles('tests/native/remote-service/Doubles.kt'),
});
