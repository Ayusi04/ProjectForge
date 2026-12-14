import { useCallback, useEffect, useState } from 'react';
import type { AppRoute } from '../types';

function parseHashToRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#/, '').trim();
  if (!cleaned || cleaned === '/') return { name: 'landing' };
  if (cleaned === '/login') return { name: 'login' };
  if (cleaned === '/register') return { name: 'register' };
  if (cleaned === '/dashboard') return { name: 'dashboard' };
  if (cleaned === '/projects') return { name: 'projects' };
  if (cleaned === '/templates') return { name: 'templates' };
  if (cleaned === '/database') return { name: 'database' };
  if (cleaned === '/github') return { name: 'github' };
  if (cleaned === '/integrations') return { name: 'integrations' };
  if (cleaned === '/deployments') return { name: 'deployments' };
  if (cleaned === '/settings') return { name: 'settings' };
  if (cleaned.startsWith('/builder/')) {
    const projectId = cleaned.slice('/builder/'.length);
    return { name: 'builder', projectId: projectId || 'proj_ledgerflow' };
  }
  return { name: 'landing' };
}

function routeToHash(route: AppRoute): string {
  switch (route.name) {
    case 'landing':
      return '#/';
    case 'login':
      return '#/login';
    case 'register':
      return '#/register';
    case 'dashboard':
      return '#/dashboard';
    case 'projects':
      return '#/projects';
    case 'builder':
      return `#/builder/${route.projectId}`;
    case 'templates':
      return '#/templates';
    case 'database':
      return '#/database';
    case 'github':
      return '#/github';
    case 'integrations':
      return '#/integrations';
    case 'deployments':
      return '#/deployments';
    case 'settings':
      return '#/settings';
  }
}

export function useNavigation() {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined' ? parseHashToRoute(window.location.hash) : { name: 'landing' }
  );

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashToRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((nextRoute: AppRoute) => {
    const nextHash = routeToHash(nextRoute);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  return { route, navigate };
}
