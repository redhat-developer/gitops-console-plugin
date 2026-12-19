import {
  containerToLogSourceStatus,
  getApplicationLogNamespaces,
  getApplicationLogWorkloads,
  getApplicationPodsNamespace,
  isLocalClusterDestination,
  LOG_SOURCE_RESTARTING,
  LOG_SOURCE_RUNNING,
  LOG_SOURCE_TERMINATED,
  LOG_SOURCE_WAITING,
  selectPodsForApplication,
  toApplicationPodInfo,
} from './applicationPodDiscovery';

describe('applicationPodDiscovery', () => {
  describe('getApplicationPodsNamespace', () => {
    it('reads destination namespace', () => {
      expect(
        getApplicationPodsNamespace({
          spec: { destination: { namespace: 'guestbook' } },
        } as any),
      ).toBe('guestbook');
    });
  });

  describe('getApplicationLogNamespaces', () => {
    it('includes destination and explicit workload namespaces', () => {
      expect(
        getApplicationLogNamespaces({
          spec: { destination: { namespace: 'apps' } },
          status: {
            resources: [
              { kind: 'Deployment', name: 'web', namespace: 'workers' },
              { kind: 'Deployment', name: 'api' },
            ],
          },
        } as any),
      ).toEqual(['apps', 'workers']);
    });

    it('returns namespaces sorted alphabetically', () => {
      expect(
        getApplicationLogNamespaces({
          spec: { destination: { namespace: 'zeta' } },
          status: {
            resources: [
              { kind: 'Deployment', name: 'web', namespace: 'delta' },
              { kind: 'StatefulSet', name: 'db', namespace: 'alpha' },
              { kind: 'Deployment', name: 'api' },
            ],
          },
        } as any),
      ).toEqual(['alpha', 'delta', 'zeta']);
    });
  });

  describe('isLocalClusterDestination', () => {
    it('treats missing server and name as local', () => {
      expect(isLocalClusterDestination({ spec: { destination: { namespace: 'ns' } } } as any)).toBe(
        true,
      );
    });

    it('treats kubernetes.default.svc as local', () => {
      expect(
        isLocalClusterDestination({
          spec: {
            destination: { server: 'https://kubernetes.default.svc', namespace: 'ns' },
          },
        } as any),
      ).toBe(true);
    });

    it('treats other servers as remote', () => {
      expect(
        isLocalClusterDestination({
          spec: {
            destination: { server: 'https://other.cluster.example', namespace: 'ns' },
          },
        } as any),
      ).toBe(false);
    });

    it('treats the Console kube API URL as local', () => {
      const original = window.SERVER_FLAGS;
      window.SERVER_FLAGS = {
        ...original,
        kubeAPIServerURL: 'https://api.foo.example.com:6443',
      };
      expect(
        isLocalClusterDestination({
          spec: {
            destination: { server: 'https://api.foo.example.com:6443', namespace: 'ns' },
          },
        } as any),
      ).toBe(true);
      window.SERVER_FLAGS = original;
    });

    it('ignores trailing slashes when matching the Console kube API URL', () => {
      const original = window.SERVER_FLAGS;
      window.SERVER_FLAGS = {
        ...original,
        kubeAPIServerURL: 'https://api.foo.example.com:6443/',
      };
      expect(
        isLocalClusterDestination({
          spec: {
            destination: { server: 'https://api.foo.example.com:6443///', namespace: 'ns' },
          },
        } as any),
      ).toBe(true);
      window.SERVER_FLAGS = original;
    });

    it('treats named destinations other than in-cluster as remote', () => {
      expect(
        isLocalClusterDestination({
          spec: { destination: { name: 'production', namespace: 'apps' } },
        } as any),
      ).toBe(false);
    });

    it('treats in-cluster name as local', () => {
      expect(
        isLocalClusterDestination({
          spec: { destination: { name: 'in-cluster', namespace: 'apps' } },
        } as any),
      ).toBe(true);
    });
  });

  describe('getApplicationLogWorkloads', () => {
    it('keeps supported workload kinds only', () => {
      const workloads = getApplicationLogWorkloads([
        { kind: 'Deployment', name: 'web', namespace: 'ns' },
        { kind: 'Service', name: 'web', namespace: 'ns' },
        { kind: 'Pod', name: 'web-1', namespace: 'ns' },
      ]);
      expect(workloads.map((w) => w.kind)).toEqual(['Deployment', 'Pod']);
    });
  });

  describe('selectPodsForApplication', () => {
    const ns = 'guestbook';
    const deployment = { kind: 'Deployment', name: 'web', namespace: ns };
    const replicaSet = {
      metadata: {
        name: 'web-abc',
        namespace: ns,
        uid: 'rs-uid',
        ownerReferences: [{ kind: 'Deployment', name: 'web', uid: 'dep-uid', controller: true }],
      },
    };
    const pod = {
      metadata: {
        name: 'web-abc-pod',
        namespace: ns,
        uid: 'pod-uid',
        ownerReferences: [{ kind: 'ReplicaSet', name: 'web-abc', uid: 'rs-uid', controller: true }],
      },
      status: { phase: 'Running' },
      spec: {
        containers: [{ name: 'web' }],
        initContainers: [{ name: 'init' }],
      },
    };
    const otherPod = {
      metadata: {
        name: 'other',
        namespace: ns,
        uid: 'other-uid',
        ownerReferences: [
          { kind: 'ReplicaSet', name: 'other-rs', uid: 'other-rs', controller: true },
        ],
      },
      spec: { containers: [{ name: 'c' }] },
    };

    it('includes pods owned by ReplicaSets of listed Deployments', () => {
      const result = selectPodsForApplication(
        [pod, otherPod] as any,
        [replicaSet] as any,
        [],
        [deployment],
        ns,
      );
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        name: 'web-abc-pod',
        namespace: ns,
        containers: ['web'],
        initContainers: ['init'],
      });
    });

    it('includes pods owned by StatefulSets listed in resources', () => {
      const stsPod = {
        metadata: {
          name: 'db-0',
          namespace: ns,
          ownerReferences: [{ kind: 'StatefulSet', name: 'db', controller: true }],
        },
        spec: { containers: [{ name: 'db' }] },
      };
      const result = selectPodsForApplication(
        [stsPod] as any,
        [],
        [],
        [{ kind: 'StatefulSet', name: 'db', namespace: ns }],
        ns,
      );
      expect(result.map((p) => p.name)).toEqual(['db-0']);
    });

    it('includes CronJob pods via Job ownership', () => {
      const job = {
        metadata: {
          name: 'backup-1',
          namespace: ns,
          uid: 'job-uid',
          ownerReferences: [{ kind: 'CronJob', name: 'backup', controller: true }],
        },
      };
      const jobPod = {
        metadata: {
          name: 'backup-1-pod',
          namespace: ns,
          ownerReferences: [{ kind: 'Job', name: 'backup-1', uid: 'job-uid', controller: true }],
        },
        spec: { containers: [{ name: 'job' }] },
      };
      const result = selectPodsForApplication(
        [jobPod] as any,
        [],
        [job] as any,
        [{ kind: 'CronJob', name: 'backup', namespace: ns }],
        ns,
      );
      expect(result.map((p) => p.name)).toEqual(['backup-1-pod']);
    });

    it('returns empty when no workloads', () => {
      expect(selectPodsForApplication([pod] as any, [replicaSet] as any, [], [], ns)).toEqual([]);
    });
  });

  describe('toApplicationPodInfo', () => {
    it('maps containers', () => {
      expect(
        toApplicationPodInfo({
          metadata: {
            name: 'p',
            namespace: 'ns',
            uid: 'u',
            ownerReferences: [{ kind: 'ReplicaSet', name: 'rs', controller: true }],
          },
          status: { phase: 'Pending' },
          spec: { containers: [{ name: 'c1' }, { name: 'c2' }] },
        } as any),
      ).toEqual({
        name: 'p',
        namespace: 'ns',
        containers: ['c1', 'c2'],
        initContainers: [],
        containerStatuses: [],
      });
    });
  });

  describe('containerToLogSourceStatus', () => {
    it('maps waiting, restarting, terminated, and running', () => {
      expect(containerToLogSourceStatus()).toBe(LOG_SOURCE_WAITING);
      expect(
        containerToLogSourceStatus({
          name: 'c',
          state: { waiting: { reason: 'PodInitializing' } },
        }),
      ).toBe(LOG_SOURCE_WAITING);
      expect(
        containerToLogSourceStatus({
          name: 'c',
          state: { waiting: { reason: 'CrashLoopBackOff' } },
          lastState: { terminated: { exitCode: 1 } },
        }),
      ).toBe(LOG_SOURCE_RESTARTING);
      expect(
        containerToLogSourceStatus({ name: 'c', state: { terminated: { exitCode: 0 } } }),
      ).toBe(LOG_SOURCE_TERMINATED);
      expect(containerToLogSourceStatus({ name: 'c', state: { running: {} } })).toBe(
        LOG_SOURCE_RUNNING,
      );
    });
  });
});
