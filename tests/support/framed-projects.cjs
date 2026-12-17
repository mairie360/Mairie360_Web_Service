const { inertNotifications } = require('./inert-notifications.cjs');
const { requireTs } = require('./typescript.cjs');

/**
 * The projects section as the root layout mounts it: its client page inside the one shared shell.
 * Call it after `installReactRuntime({ pathname: '/projets' })`, so the shell marks the projects entry current.
 */
function framedProjects() {
  const React = require('react');
  const ProjectsClient = requireTs('src/app/projets/projects-client.tsx').default;
  const { AppFrame } = requireTs('src/components/AppFrame/index.ts');
  return function FramedProjects(props) {
    return React.createElement(AppFrame, { notifications: inertNotifications }, React.createElement(ProjectsClient, props));
  };
}

/**
 * The projects section alone, without the shell: what its own page tests mount, so that a control of the
 * shell (« Tableau de bord », the header search) is never taken for a control of the section.
 */
function projectsSection() {
  return requireTs('src/app/projets/projects-client.tsx').default;
}

module.exports = { framedProjects, projectsSection };
