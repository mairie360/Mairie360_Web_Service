const { inertNotifications } = require('../inert-notifications.cjs');
require('./load-typescript.cjs');

const COURSE_ROUTE = '/e-learning/lecture';

/**
 * The e-learning section as the root layout mounts it: inside the one shared shell on `/e-learning`, and bare on the
 * course screen route (`/e-learning/lecture`), where the page passes `focus`. `router` is the recording router of
 * `installReactRuntime({ pathname: '/e-learning' })`: set `router.pathname` to the course route to open that page.
 */
function framedElearning(router, moduleProps = {}) {
  const React = require('react');
  const { ElearningModule } = require('../../../src/modules/elearning/components/ElearningModule/index.ts');
  const { AppFrame } = require('../../../src/components/AppFrame/index.ts');
  return function FramedElearning(props) {
    return React.createElement(AppFrame, { notifications: inertNotifications }, React.createElement(ElearningModule, { ...moduleProps, ...props, focus: router.pathname === COURSE_ROUTE }));
  };
}

module.exports = { framedElearning, COURSE_ROUTE };
