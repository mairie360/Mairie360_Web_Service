import { createAuthGuard } from '@mairie360/lib-components/guard';
import { publicOrigin } from '@mairie360/lib-components/shared';
import contractPaths from '../contracts/contract-paths.json';
export const middleware = createAuthGuard({
  paths: contractPaths,
  frontUrl: () => process.env.MAIRIE360_FRONT_URL?.trim() ?? '',
  loginUrl: () => process.env.LOGIN_FRONT_URL?.trim() ?? '',
  // The access cookie is a session only once its signature checks out against the authentication service's key.
  publicKey: () => process.env.JWT_PUBLIC_KEY,
  // Legacy `/profile` bookmarks open the settings section of this front.
  profileUrl: () => {
    const origin = publicOrigin(process.env.MAIRIE360_FRONT_URL);
    return origin ? `${origin}/parametres` : undefined;
  },
  // The e-learning administration sends course files straight to the object storage (presigned PUT): its
  // origin, read at each request, is the only other origin the page may connect to.
  contentSecurityPolicy: () => ({ connectSources: [process.env.ELEARNING_STORAGE_ORIGIN] }),
});
export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)", "/openapi.json", "/swagger.json"],
};
