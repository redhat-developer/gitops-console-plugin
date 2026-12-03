import { renderToStaticMarkup } from 'react-dom/server';

import { ArgoCDKind } from '../../models/ArgoCDModel';

import { getArgoCDSsoLabel, ManagedComponentsList } from './ArgoCDDetailsTab';

const t = (key: string) => key;

const argocd = (spec?: ArgoCDKind['spec'], status?: ArgoCDKind['status']) =>
  ({
    metadata: { name: 'my-argocd' },
    spec,
    status,
  } as unknown as ArgoCDKind);

describe('getArgoCDSsoLabel', () => {
  it('reports SSO degraded when the sso controller status is Failed', () => {
    expect(
      getArgoCDSsoLabel(argocd({ sso: { provider: 'keycloak' } }, { sso: 'Failed' } as any), t),
    ).toBe('SSO degraded');
  });

  it('labels Keycloak regardless of case', () => {
    expect(getArgoCDSsoLabel(argocd({ sso: { provider: 'Keycloak' } }), t)).toBe('Keycloak');
  });

  it('labels Dex with OpenShift OAuth', () => {
    expect(
      getArgoCDSsoLabel(argocd({ sso: { provider: 'dex', dex: { openShiftOAuth: true } } }), t),
    ).toBe('Dex / OpenShift OAuth');
  });

  it('labels plain Dex without OpenShift OAuth', () => {
    expect(
      getArgoCDSsoLabel(argocd({ sso: { provider: 'dex', dex: { openShiftOAuth: false } } }), t),
    ).toBe('Dex');
  });

  it('falls back to "-" when no provider is configured', () => {
    expect(getArgoCDSsoLabel(argocd(), t)).toBe('-');
    expect(getArgoCDSsoLabel(argocd({ sso: { provider: 'unknown-provider' } }), t)).toBe('-');
  });
});

describe('ManagedComponentsList', () => {
  it('renders nothing when no component statuses are reported', () => {
    const markup = renderToStaticMarkup(<ManagedComponentsList obj={argocd()} />);
    expect(markup).not.toContain('applicationController');
  });

  it('only lists components that report a status', () => {
    const markup = renderToStaticMarkup(
      <ManagedComponentsList
        obj={argocd(undefined, {
          applicationController: 'Running',
          server: 'Running',
        } as any)}
      />,
    );

    expect(markup).toContain('applicationController');
    expect(markup).toContain('server');
    expect(markup).not.toContain('redis');
    expect(markup).not.toContain('sso');
  });

  it('renders the mapped ArgoCD status for each component', () => {
    const markup = renderToStaticMarkup(
      <ManagedComponentsList
        obj={argocd(undefined, {
          applicationController: 'Failed',
          redis: 'Pending',
        } as any)}
      />,
    );

    expect(markup).toContain('Degraded');
    expect(markup).toContain('Progressing');
  });

  it('picks up components the plugin does not know about ahead of time', () => {
    const markup = renderToStaticMarkup(
      <ManagedComponentsList
        obj={argocd(undefined, {
          applicationController: 'Running',
          imageUpdater: 'Running',
          promoter: 'Pending',
        } as any)}
      />,
    );

    expect(markup).toContain('imageUpdater');
    expect(markup).toContain('promoter');
  });

  it('excludes status fields that are not per-component health', () => {
    const markup = renderToStaticMarkup(
      <ManagedComponentsList
        obj={argocd(undefined, {
          applicationController: 'Running',
          host: 'argocd.example.com',
          phase: 'Available',
          conditions: [{ type: 'Ready', status: 'True' }],
        } as any)}
      />,
    );

    expect(markup).toContain('applicationController');
    expect(markup).not.toContain('host');
    expect(markup).not.toContain('phase');
    expect(markup).not.toContain('conditions');
  });
});
