const { withAndroidManifest } = require('expo/config-plugins');

// Android closes and reopens the whole screen for every change it is not told about.
// Pedals, remotes and keyboards with arrow keys add a way to "navigate" when they connect or drop.
const HANDLED = ['navigation'];

function keepStageThroughRemotes(manifest) {
  for (const application of manifest.manifest.application ?? []) {
    for (const activity of application.activity ?? []) {
      if (activity.$?.['android:name'] !== '.MainActivity') continue;
      const known = (activity.$['android:configChanges'] ?? '').split('|').filter(Boolean);
      activity.$['android:configChanges'] = [...new Set([...known, ...HANDLED])].join('|');
    }
  }
  return manifest;
}

module.exports = (config) => withAndroidManifest(config, (result) => {
  result.modResults = keepStageThroughRemotes(result.modResults);
  return result;
});
module.exports.keepStageThroughRemotes = keepStageThroughRemotes;
