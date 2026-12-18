const { inertNotifications } = require('../inert-notifications.cjs');
const { loadTs } = require('./load-ts.cjs');

/**
 * The calendar section as the root layout mounts it: its client page inside the one shared shell. The calendar
 * drives its own search from the header field of the shell, so its page tests always mount it framed.
 * Call it after `installReactRuntime({ pathname: '/calendrier' })`.
 */
function framedCalendar() {
  const React = require('react');
  const Section = loadTs('components/CalendarPage/CalendarPage').default;
  const { AppFrame } = loadTs('components/AppFrame/index');
  return function FramedCalendar(props) {
    return React.createElement(AppFrame, { notifications: inertNotifications }, React.createElement(Section, props));
  };
}

module.exports = { framedCalendar };
