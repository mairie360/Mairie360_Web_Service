const { inertNotifications } = require('../inert-notifications.cjs');
const { requireSrc } = require('./load-ts.cjs');

/**
 * The messaging section as the root layout mounts it: its client page inside the one shared shell, whose header
 * shows the agent, the mention bell and the global search the page tests read.
 * Call it after `installReactRuntime({ pathname: '/messagerie' })`. `Section` defaults to the client page.
 */
function framedMessages(Section = requireSrc('components/MessagesPage/MessagesPage.tsx').default) {
  const React = require('react');
  const { AppFrame } = requireSrc('components/AppFrame/index.ts');
  return function FramedMessages(props) {
    return React.createElement(AppFrame, { notifications: inertNotifications }, React.createElement(Section, props));
  };
}

module.exports = { framedMessages };
