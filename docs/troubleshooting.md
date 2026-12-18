# Troubleshooting

## Prerequisites

* You have access to the OpenShift web console.
* You have access to an OpenShift Container Platform 4.18 or later cluster.
* The GitOps Console plugin is enabled. See [Enable the GitOps Console plugin](admin-enable-plugin.md).

## Common issues

**GitOps is missing from the navigation**

The plugin is disabled, the cluster is older than OpenShift 4.18, or the plugin pods are not running. See [Enable the GitOps Console plugin](admin-enable-plugin.md). Refresh the browser after you enable the plugin.

**ImageUpdaters or Rollouts are missing**

Those list pages appear when the Red Hat OpenShift GitOps Operator is installed (it installs the Rollout and ImageUpdater CRDs). Rollouts in the **Topology** view require OpenShift 4.19 or later and are not available in the release-4.18 plugin. See [Rollouts in Topology](topology.md#rollouts-in-topology).

**Empty lists or disabled actions**

Confirm the **Project** (namespace) selector and that resources exist. Empty lists or disabled edit and delete actions often mean the user lacks OpenShift RBAC (`get`, `list`, `create`, `update`, `patch`, or `delete`) on the GitOps custom resources. An AppProject can still block an Argo CD sync after a YAML save succeeds. See [AppProjects in the GitOps Console](appprojects-rbac.md).

**Health is Unknown or missing**

The plugin reads health from the Application CR. Set `controller.resource.health.persist: "true"` in the `argocd-cmd-params-cm` ConfigMap (for example in the `openshift-gitops` namespace). The Overview **Health status** and **Applications Needing Attention** cards use the same health data. See [Applications in the GitOps Console](applications.md) and [GitOps Overview dashboard](dashboard.md).

<a id="overview-metric-cards-are-empty-or-show-errors"></a>

**Overview metric cards are empty or show errors**

The **Operational metrics**, **Application Sync Activity (24 hours)**, and **Application Reconciliation Performance (24 hours)** cards require:

1. **Cluster monitoring** (`ClusterOperator` / `co monitoring`) and, for metrics in user namespaces, **user workload monitoring**
2. **Argo CD Prometheus metrics** — series such as `argocd_app_info` and `argocd_app_reconcile_count` are **provided by Argo CD**, then scraped into Prometheus

Sync status, Health status, Applications Needing Attention, and Recent Operations do not need Prometheus. See [GitOps Overview dashboard](dashboard.md).

**Enable user workload monitoring**

Argo CD in a user namespace (commonly `openshift-gitops`) is scraped by user workload monitoring, not only platform Prometheus. Check whether it is already on:

```
oc -n openshift-monitoring get configmap cluster-monitoring-config -o yaml
```

Look for `enableUserWorkload: true` under `data.config.yaml`. If the ConfigMap is missing or that flag is unset, create or update it:

```
apiVersion: v1
kind: ConfigMap
metadata:
  name: cluster-monitoring-config
  namespace: openshift-monitoring
data:
  config.yaml: |
    enableUserWorkload: true
```

If `cluster-monitoring-config` already has other keys under `config.yaml`, merge `enableUserWorkload: true` into that YAML instead of replacing the whole file. Then confirm the user workload stack is up:

```
oc -n openshift-user-workload-monitoring get pods
```

Expect pods such as `prometheus-user-workload-*` to be `Running`. Full product steps: OpenShift docs — *Enabling monitoring for user-defined projects*.

**Verify** monitoring and Argo CD series

1. Confirm cluster monitoring is healthy (`co` = ClusterOperator):

   ```
   oc get co monitoring
   ```

   Expect `AVAILABLE` to be `True`. If it is `False` or `DEGRADED`, check Prometheus pods in `openshift-monitoring` (for example CrashLoopBackOff). Restarting unhealthy `prometheus-k8s-*` pods often restores the Operator after they return to `Running`.

2. In the console, open **Observe** → **Metrics** and run these queries **without** `or on() vector(0)` (that fallback turns a missing series into `0` and hides the real problem):

   ```
   argocd_app_info
   argocd_app_reconcile_count
   ```

   Optional CLI probe (adjust the pod name if needed):

   ```
   oc -n openshift-monitoring exec prometheus-k8s-0 -c prometheus -- \
     curl -sG 'http://localhost:9090/api/v1/query' --data-urlencode 'query=argocd_app_info' | head -c 500
   ```

   On some clusters the series are only visible via the user workload / Thanos path in **Observe**; an empty result from platform `prometheus-k8s` alone does not always mean Argo CD is not exporting metrics.

3. If series appear in Observe, refresh **GitOps** → **Overview** (use **All Projects** when checking cluster-wide). Charts fill in after the next scrape (often within a minute).

If monitoring is healthy but those metrics are still empty, confirm Argo CD is installed, metrics endpoints / ServiceMonitors exist in the instance namespace, and the Overview project scope includes Applications that should produce series.

**Application stays OutOfSync**

Check **Sync Status**, **History**, conditions, and **Events**. The Application kebab and History tab do not provide **Sync** or **Rollback**. Use the Argo CD UI, YAML, or the `argocd` CLI.

**Logs tab is empty or shows remote not available**

The **Logs** tab lists only pods owned by supported Application workloads (**Deployment**, **StatefulSet**, **DaemonSet**, **Job**, **CronJob**, **ReplicaSet**, **Pod**, **Rollout**). Confirm the Application has those resources and running pods in the destination (or resource) namespace. Remote cluster destinations are not supported for log streaming. See [Logs tab](applications.md#logs-tab).

**View in Argo CD is missing or disabled**

The action requires a Route to the Argo CD server for that Application’s instance. Confirm the Argo CD Route exists in the Application namespace (or the instance namespace your Operator uses).

**The Application graph looks incomplete**

The **Graph view** on the Application **Resources** tab shows immediate managed resources only, not the full Argo CD resource tree. Use the Argo CD link on the tab for the complete hierarchy. See [Application resource graph](topology.md#application-resource-graph).

**List pages are slow**

Search, filtering, and pagination run in the browser on the loaded list. They do not use Kubernetes API `limit` or `continue` tokens. Select a narrower namespace or tighten filters. See [Filter, search, and paginate resources](filter-resources.md).

**Pagination shows unexpected totals**

Totals reflect the filtered and searched result set, not the full cluster inventory. Clear filters or search, then confirm the namespace selector.

**ImageUpdater shows no recent updates**

Nothing was recorded in `status.recentUpdates` for the last reconciliation cycle. Check **Ready**, **Conditions** (when present), and the ImageUpdater YAML `status`. Some ImageUpdater builds do not write conditions even when updates exist.

**Rollout Rollback is disabled**

Rollback is disabled for the current revision (the first revision in the tree), when the ReplicaSet is missing, or when you cannot `patch` the Rollout. Use a non-current revision and confirm your permissions. See [Rollouts in the GitOps Console](rollouts.md).
