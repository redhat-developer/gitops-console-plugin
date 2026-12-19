import { ApplicationKind, ApplicationResourceStatus } from '@gitops/models/ApplicationModel';
import { getFriendlyClusterName } from '@gitops/utils/gitops';
import { K8sResourceCommon } from '@openshift-console/dynamic-plugin-sdk';

/** Workload kinds that can own pods for Application Logs. */
export const APPLICATION_LOG_WORKLOAD_KINDS = new Set([
  'Deployment',
  'StatefulSet',
  'DaemonSet',
  'Job',
  'CronJob',
  'ReplicaSet',
  'Pod',
  'Rollout',
]);

export const LOG_SOURCE_RESTARTING = 'restarting';
export const LOG_SOURCE_RUNNING = 'running';
export const LOG_SOURCE_TERMINATED = 'terminated';
export const LOG_SOURCE_WAITING = 'waiting';

export type LogSourceStatus =
  | typeof LOG_SOURCE_RESTARTING
  | typeof LOG_SOURCE_RUNNING
  | typeof LOG_SOURCE_TERMINATED
  | typeof LOG_SOURCE_WAITING;

export type ContainerLogStatus = {
  name: string;
  restartCount?: number;
  state?: {
    waiting?: Record<string, unknown>;
    running?: Record<string, unknown>;
    terminated?: Record<string, unknown>;
  };
  lastState?: {
    waiting?: Record<string, unknown>;
    running?: Record<string, unknown>;
    terminated?: Record<string, unknown>;
  };
};

export type ApplicationPodInfo = {
  name: string;
  namespace: string;
  containers: string[];
  initContainers: string[];
  containerStatuses: ContainerLogStatus[];
};

type OwnerRef = {
  uid?: string;
  kind?: string;
  name?: string;
  controller?: boolean;
};

type PodLike = K8sResourceCommon & {
  spec?: {
    containers?: { name: string }[];
    initContainers?: { name: string }[];
  };
  status?: {
    containerStatuses?: ContainerLogStatus[];
    initContainerStatuses?: ContainerLogStatus[];
  };
};

const hasObjectKeys = (value?: Record<string, unknown>): boolean =>
  Boolean(value && Object.keys(value).length > 0);

export const containerToLogSourceStatus = (container?: ContainerLogStatus): LogSourceStatus => {
  if (!container) {
    return LOG_SOURCE_WAITING;
  }
  if (container.state?.waiting && hasObjectKeys(container.lastState)) {
    return LOG_SOURCE_RESTARTING;
  }
  if (container.state?.waiting) {
    return LOG_SOURCE_WAITING;
  }
  if (container.state?.terminated) {
    return LOG_SOURCE_TERMINATED;
  }
  return LOG_SOURCE_RUNNING;
};

export const getContainerLogStatus = (
  pod: ApplicationPodInfo | undefined,
  containerName: string,
): ContainerLogStatus | undefined =>
  pod?.containerStatuses.find((status) => status.name === containerName);

export const canStreamLogSource = (status: LogSourceStatus): boolean =>
  status === LOG_SOURCE_RUNNING ||
  status === LOG_SOURCE_TERMINATED ||
  status === LOG_SOURCE_RESTARTING;

const resourceKey = (kind: string, name: string, namespace: string): string =>
  `${kind}/${namespace}/${name}`;

export const getApplicationPodsNamespace = (application?: ApplicationKind): string | undefined =>
  application?.spec?.destination?.namespace;

/**
 * Namespaces to watch for Application workloads.
 * Destination namespace is the default; explicit resource namespaces are included.
 */
export const getApplicationLogNamespaces = (application?: ApplicationKind): string[] => {
  const defaultNamespace = getApplicationPodsNamespace(application);
  const namespaces = new Set<string>();
  getApplicationLogWorkloads(application?.status?.resources).forEach((workload) => {
    const ns = workload.namespace || defaultNamespace;
    if (ns) {
      namespaces.add(ns);
    }
  });
  if (namespaces.size === 0 && defaultNamespace) {
    namespaces.add(defaultNamespace);
  }
  return [...namespaces].sort((a, b) => a.localeCompare(b));
};

const normalizeClusterURL = (url: string): string => {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') {
    end -= 1;
  }
  return url.slice(0, end);
};

/** True when `server` is the in-cluster default or the Console's own API URL. */
export const isLocalClusterServer = (server: string): boolean => {
  if (getFriendlyClusterName(server) === 'in-cluster') {
    return true;
  }
  const kubeAPIServerURL =
    typeof window !== 'undefined' ? window.SERVER_FLAGS?.kubeAPIServerURL : undefined;
  if (!kubeAPIServerURL) {
    return false;
  }
  return normalizeClusterURL(server) === normalizeClusterURL(kubeAPIServerURL);
};

/**
 * True when destination is the cluster the Console is talking to.
 * Argo CD destinations use either `server` or `name` (not both).
 * A named destination other than `in-cluster` is treated as remote.
 * A server matching Console `kubeAPIServerURL` is treated as local even when
 * it is not the literal `https://kubernetes.default.svc` URL.
 */
export const isLocalClusterDestination = (application?: ApplicationKind): boolean => {
  const destination = application?.spec?.destination;
  if (!destination) {
    return true;
  }
  const { server, name } = destination;
  if (server) {
    return isLocalClusterServer(server);
  }
  if (name) {
    return name === 'in-cluster';
  }
  // Neither server nor name → in-cluster default destination.
  return true;
};

export const getApplicationLogWorkloads = (
  resources: ApplicationResourceStatus[] | undefined,
): ApplicationResourceStatus[] =>
  (resources || []).filter((resource) => APPLICATION_LOG_WORKLOAD_KINDS.has(resource.kind));

const controllerOwner = (obj: K8sResourceCommon): OwnerRef | undefined =>
  (obj.metadata?.ownerReferences as OwnerRef[] | undefined)?.find((ref) => ref.controller);

/**
 * Select pods belonging to Application workloads listed in status.resources.
 * Walks Deployment/Rollout → ReplicaSet → Pod and CronJob → Job → Pod via live
 * cluster objects; matches StatefulSet/DaemonSet/Job/Pod by owner kind+name.
 */
export const selectPodsForApplication = (
  pods: PodLike[],
  replicaSets: K8sResourceCommon[],
  jobs: K8sResourceCommon[],
  workloads: ApplicationResourceStatus[],
  defaultNamespace: string,
): ApplicationPodInfo[] => {
  if (!defaultNamespace || workloads.length === 0) {
    return [];
  }

  const workloadSet = new Set(
    workloads.map((workload) =>
      resourceKey(workload.kind, workload.name, workload.namespace || defaultNamespace),
    ),
  );
  const hasWorkload = (kind: string, name: string, namespace?: string): boolean =>
    workloadSet.has(resourceKey(kind, name, namespace || defaultNamespace));

  const relevantRsUids = new Set(
    replicaSets
      .filter((rs) => {
        const ns = rs.metadata?.namespace || defaultNamespace;
        const name = rs.metadata?.name;
        if (!name) {
          return false;
        }
        if (hasWorkload('ReplicaSet', name, ns)) {
          return true;
        }
        const owner = controllerOwner(rs);
        return (
          !!owner?.name &&
          (owner.kind === 'Deployment' || owner.kind === 'Rollout') &&
          hasWorkload(owner.kind, owner.name, ns)
        );
      })
      .map((rs) => rs.metadata?.uid)
      .filter(Boolean) as string[],
  );

  const relevantJobUids = new Set(
    jobs
      .filter((job) => {
        const ns = job.metadata?.namespace || defaultNamespace;
        const name = job.metadata?.name;
        if (!name) {
          return false;
        }
        if (hasWorkload('Job', name, ns)) {
          return true;
        }
        const owner = controllerOwner(job);
        return !!owner?.name && owner.kind === 'CronJob' && hasWorkload('CronJob', owner.name, ns);
      })
      .map((job) => job.metadata?.uid)
      .filter(Boolean) as string[],
  );

  const matched = pods.filter((pod) => {
    const ns = pod.metadata?.namespace || defaultNamespace;
    const name = pod.metadata?.name;
    if (!name) {
      return false;
    }
    if (hasWorkload('Pod', name, ns)) {
      return true;
    }

    return ((pod.metadata?.ownerReferences as OwnerRef[] | undefined) || []).some((ref) => {
      if (!ref.name) {
        return false;
      }
      if (ref.kind === 'ReplicaSet') {
        return (ref.uid && relevantRsUids.has(ref.uid)) || hasWorkload('ReplicaSet', ref.name, ns);
      }
      if (ref.kind === 'StatefulSet') {
        return hasWorkload('StatefulSet', ref.name, ns);
      }
      if (ref.kind === 'DaemonSet') {
        return hasWorkload('DaemonSet', ref.name, ns);
      }
      if (ref.kind === 'Job') {
        return (ref.uid && relevantJobUids.has(ref.uid)) || hasWorkload('Job', ref.name, ns);
      }
      return false;
    });
  });

  return matched
    .map((pod) => toApplicationPodInfo(pod, defaultNamespace))
    .sort((a, b) => a.name.localeCompare(b.name));
};

export const toApplicationPodInfo = (pod: PodLike, fallbackNamespace = ''): ApplicationPodInfo => ({
  name: pod.metadata?.name || '',
  namespace: pod.metadata?.namespace || fallbackNamespace,
  containers: (pod.spec?.containers || []).map((container) => container.name).filter(Boolean),
  initContainers: (pod.spec?.initContainers || [])
    .map((container) => container.name)
    .filter(Boolean),
  containerStatuses: [
    ...(pod.status?.containerStatuses || []),
    ...(pod.status?.initContainerStatuses || []),
  ].filter((status) => Boolean(status?.name)),
});
