// Stand-in for `next/navigation` in the component tests: the pathname is set by the test, the router records.
export const navigation = { pathname: "/", pushes: [], replaces: [] };

export function resetNavigation(pathname = "/") {
  navigation.pathname = pathname;
  navigation.pushes.length = 0;
  navigation.replaces.length = 0;
}

const router = {
  push: (href) => { navigation.pushes.push(href); },
  replace: (href) => { navigation.replaces.push(href); },
  refresh: () => undefined,
  back: () => undefined,
  forward: () => undefined,
  prefetch: () => undefined,
};

export const usePathname = () => navigation.pathname;
export const useRouter = () => router;
export const useSearchParams = () => new URLSearchParams();
export const redirect = (href) => { throw Object.assign(new Error(`NEXT_REDIRECT ${href}`), { digest: `NEXT_REDIRECT;${href}` }); };
// Next's 404 of a page (`requireFeature` of a disabled feature): thrown with the digest Next reads.
export const notFound = () => { throw Object.assign(new Error('NEXT_HTTP_ERROR_FALLBACK;404'), { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }); };
