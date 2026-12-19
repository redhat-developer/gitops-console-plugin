import * as React from 'react';

import { ApplicationKind } from '@gitops/models/ApplicationModel';
import { K8sResourceCommon, useK8sWatchResources } from '@openshift-console/dynamic-plugin-sdk';

import {
  ApplicationPodInfo,
  getApplicationLogNamespaces,
  getApplicationLogWorkloads,
  getApplicationPodsNamespace,
  isLocalClusterDestination,
  selectPodsForApplication,
} from './applicationPodDiscovery';

export type UseApplicationPodsResult = {
  pods: ApplicationPodInfo[];
  loaded: boolean;
  loadError?: string;
  isRemoteDestination: boolean;
  namespace?: string;
  watchNamespaces: string[];
};

type WatchSpec = {
  isList: true;
  kind: string;
  namespace: string;
};

type WorkloadWatchNeeds = {
  watchReplicaSets: boolean;
  watchJobs: boolean;
};

const getWorkloadWatchNeeds = (application?: ApplicationKind): WorkloadWatchNeeds => {
  const workloads = getApplicationLogWorkloads(application?.status?.resources);
  const kinds = new Set(workloads.map((workload) => workload.kind));
  return {
    watchReplicaSets: kinds.has('Deployment') || kinds.has('Rollout'),
    watchJobs: kinds.has('CronJob'),
  };
};

const buildWatchedResources = (
  namespaces: string[],
  needs: WorkloadWatchNeeds,
): Record<string, WatchSpec> => {
  const watched: Record<string, WatchSpec> = {};
  namespaces.forEach((ns) => {
    watched[`pods:${ns}`] = { isList: true, kind: 'Pod', namespace: ns };
    if (needs.watchReplicaSets) {
      watched[`replicaSets:${ns}`] = { isList: true, kind: 'ReplicaSet', namespace: ns };
    }
    if (needs.watchJobs) {
      watched[`jobs:${ns}`] = { isList: true, kind: 'Job', namespace: ns };
    }
  });
  return watched;
};

const collectByKindPrefix = (
  resources: { [key: string]: { data?: K8sResourceCommon[]; loaded?: boolean; loadError?: Error } },
  prefix: string,
): K8sResourceCommon[] => {
  const items: K8sResourceCommon[] = [];
  Object.keys(resources).forEach((key) => {
    if (!key.startsWith(prefix)) {
      return;
    }
    items.push(...((resources[key]?.data || []) as K8sResourceCommon[]));
  });
  return items;
};

/**
 * Discover pods for an Application's workloads (in-cluster destination).
 * Remote destinations return an empty list with isRemoteDestination=true.
 */
export const useApplicationPods = (application?: ApplicationKind): UseApplicationPodsResult => {
  const namespace = getApplicationPodsNamespace(application);
  const watchNamespaces = React.useMemo(
    () => getApplicationLogNamespaces(application),
    [application],
  );
  const watchNeeds = React.useMemo(() => getWorkloadWatchNeeds(application), [application]);
  const isRemoteDestination = Boolean(application && !isLocalClusterDestination(application));
  const canWatch = Boolean(application && watchNamespaces.length > 0 && !isRemoteDestination);

  const watchedResources = React.useMemo(
    () => (canWatch ? buildWatchedResources(watchNamespaces, watchNeeds) : {}),
    [canWatch, watchNamespaces, watchNeeds],
  );

  const resources = useK8sWatchResources<{ [key: string]: K8sResourceCommon[] }>(watchedResources);

  return React.useMemo(() => {
    if (!application) {
      return {
        pods: [],
        loaded: false,
        isRemoteDestination: false,
        namespace,
        watchNamespaces,
      };
    }

    if (isRemoteDestination) {
      return {
        pods: [],
        loaded: true,
        isRemoteDestination: true,
        namespace,
        watchNamespaces,
      };
    }

    if (!canWatch) {
      return {
        pods: [],
        loaded: true,
        isRemoteDestination: false,
        namespace,
        watchNamespaces,
      };
    }

    const watchKeys = Object.keys(resources);
    if (watchKeys.length === 0) {
      return {
        pods: [],
        loaded: false,
        isRemoteDestination: false,
        namespace,
        watchNamespaces,
      };
    }

    const errorKey = watchKeys.find((key) => resources[key]?.loadError);
    if (errorKey) {
      const loadError = resources[errorKey].loadError;
      return {
        pods: [],
        loaded: true,
        loadError: loadError?.message || String(loadError),
        isRemoteDestination: false,
        namespace,
        watchNamespaces,
      };
    }

    if (!watchKeys.every((key) => resources[key]?.loaded)) {
      return {
        pods: [],
        loaded: false,
        isRemoteDestination: false,
        namespace,
        watchNamespaces,
      };
    }

    const workloads = getApplicationLogWorkloads(application.status?.resources);
    const defaultNamespace = namespace || watchNamespaces[0];
    const pods = selectPodsForApplication(
      collectByKindPrefix(resources, 'pods:') as Parameters<typeof selectPodsForApplication>[0],
      collectByKindPrefix(resources, 'replicaSets:'),
      collectByKindPrefix(resources, 'jobs:'),
      workloads,
      defaultNamespace,
    );

    return {
      pods,
      loaded: true,
      isRemoteDestination: false,
      namespace,
      watchNamespaces,
    };
  }, [application, canWatch, isRemoteDestination, namespace, resources, watchNamespaces]);
};
