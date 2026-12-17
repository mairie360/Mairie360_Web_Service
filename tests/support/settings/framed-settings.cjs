const { inertNotifications } = require('../inert-notifications.cjs');
const { requireSrc } = require('./load-ts.cjs');

/**
 * The settings section as the root layout mounts it: its client page inside the one shared shell, whose header shows
 * the account of the profile. Call it after `installReactRuntime({ pathname: '/parametres' })`.
 */
function framedSettings() {
  const React = require('react');
  const Section = requireSrc('components/SettingsPage/index.ts').default;
  const { AppFrame } = requireSrc('components/AppFrame/index.ts');
  return function FramedSettings(props) {
    return React.createElement(AppFrame, { notifications: inertNotifications }, React.createElement(Section, props));
  };
}

module.exports = { framedSettings };
