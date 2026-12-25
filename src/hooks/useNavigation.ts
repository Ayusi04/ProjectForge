import { useCallback, useEffect, useState } from 'react';
import type { AppRoute } from '../types';

function decodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

function parseHashToRoute(hash: string): AppRoute {
  const raw = hash.replace(/^#/, '').trim();
  const [cleaned, queryStr = ''] = raw.split('?');
  const params = new URLSearchParams(queryStr);

  if (!cleaned || cleaned === '/') return { name: 'landing' };
  if (cleaned === '/login') return { name: 'login' };
  if (cleaned === '/register') return { name: 'register' };
  if (cleaned === '/dashboard') return { name: 'dashboard' };
  if (cleaned === '/projects') return { name: 'projects' };
  if (cleaned === '/ai-builder') {
    const pid = params.get('project');
    return { name: 'ai-builder', projectId: pid ? decodeSegment(pid) : undefined };
  }
  if (cleaned.startsWith('/ai-builder/')) {
    const pid = decodeSegment(cleaned.slice('/ai-builder/'.length));
    return { name: 'ai-builder', projectId: pid || undefined };
  }
  if (cleaned === '/code-editor') {
    const pid = params.get('project');
    const showTerminal = params.get('terminal') === '1' || params.get('panel') === 'terminal';
    return {
      name: 'code-editor',
      projectId: pid ? decodeSegment(pid) : undefined,
      showTerminal: showTerminal || undefined,
    };
  }
  if (cleaned.startsWith('/code-editor/')) {
    const pid = decodeSegment(cleaned.slice('/code-editor/'.length));
    const showTerminal = params.get('terminal') === '1' || params.get('panel') === 'terminal';
    return {
      name: 'code-editor',
      projectId: pid || undefined,
      showTerminal: showTerminal || undefined,
    };
  }
  if (cleaned === '/live-preview') {
    const pid = params.get('project');
    return { name: 'live-preview', projectId: pid ? decodeSegment(pid) : undefined };
  }
  if (cleaned.startsWith('/live-preview/')) {
    const pid = decodeSegment(cleaned.slice('/live-preview/'.length));
    return { name: 'live-preview', projectId: pid || undefined };
  }
  if (cleaned === '/templates') return { name: 'templates' };
  if (cleaned === '/database') return { name: 'database' };
  if (cleaned === '/github') return { name: 'github' };
  if (cleaned === '/integrations') return { name: 'integrations' };
  if (cleaned === '/deployments') {
    const tab = params.get('tab');
    const initialTab =
      tab === 'history' || tab === 'logs' || tab === 'env' || tab === 'domains' ? tab : undefined;
    return { name: 'deployments', initialTab };
  }
  if (cleaned === '/pricing') return { name: 'pricing' };
  if (cleaned === '/billing') return { name: 'billing' };
  if (cleaned === '/admin') return { name: 'admin' };
  if (cleaned === '/settings') return { name: 'settings' };
  if (cleaned.startsWith('/builder/')) {
    const projectId = decodeSegment(cleaned.slice('/builder/'.length));
    const panel = params.get('panel');
    const focusPanel =
      panel === 'ai' || panel === 'code' || panel === 'preview' || panel === 'terminal'
        ? panel
        : undefined;
    return { name: 'builder', projectId, focusPanel };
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
    case 'ai-builder':
      return route.projectId
        ? `#/ai-builder/${encodeURIComponent(route.projectId)}`
        : '#/ai-builder';
    case 'code-editor': {
      const base = route.projectId
        ? `#/code-editor/${encodeURIComponent(route.projectId)}`
        : '#/code-editor';
      return route.showTerminal ? `${base}?terminal=1` : base;
    }
    case 'live-preview':
      return route.projectId
        ? `#/live-preview/${encodeURIComponent(route.projectId)}`
        : '#/live-preview';
    case 'builder': {
      const encodedId = route.projectId ? encodeURIComponent(route.projectId) : '';
      return route.focusPanel
        ? `#/builder/${encodedId}?panel=${route.focusPanel}`
        : `#/builder/${encodedId}`;
    }
    case 'templates':
      return '#/templates';
    case 'database':
      return '#/database';
    case 'github':
      return '#/github';
    case 'integrations':
      return '#/integrations';
    case 'deployments':
      return route.initialTab
        ? `#/deployments?tab=${route.initialTab}`
        : '#/deployments';
    case 'pricing':
      return '#/pricing';
    case 'billing':
      return '#/billing';
    case 'admin':
      return '#/admin';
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
