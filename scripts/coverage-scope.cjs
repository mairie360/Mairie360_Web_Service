// Test environment ownership is declared here, independently of coverage scores.
// Additional React hooks can be listed explicitly after rendered interaction tests exist.
// One page and one loading file per mounted section: server-rendered, measured by the node run.
module.exports = {
  reactSources: ["src/lib/notifications/use-notifications.ts"],
  serverTsxSources: ["src/app/page.tsx", "src/app/loading.tsx", "src/app/projets/page.tsx", "src/app/projets/loading.tsx", "src/app/projets/mes-taches/page.tsx", "src/app/projets/mes-taches/loading.tsx", "src/app/calendrier/page.tsx", "src/app/calendrier/loading.tsx", "src/app/messagerie/page.tsx", "src/app/messagerie/loading.tsx", "src/app/e-learning/page.tsx", "src/app/e-learning/loading.tsx", "src/app/e-learning/lecture/page.tsx", "src/app/parametres/page.tsx", "src/app/parametres/loading.tsx", "src/app/administration/page.tsx", "src/app/administration/loading.tsx"],
  lineThresholdExceptions: [],
};
