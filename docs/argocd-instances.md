# ArgoCD Instances in the GitOps Console

The GitOps Console plugin provides list and details pages for Argo CD custom resources (ArgoCD instances) in the OpenShift web console. You can search and filter instances, create them from a YAML template, and review component health and SSO configuration.

The **ArgoCD Instances** page is available when the ArgoCD custom resource definition is installed on the cluster.

## Prerequisites

* You have access to the OpenShift web console.
* The GitOps Console plugin is enabled. See [Enable the GitOps Console plugin](admin-enable-plugin.md).
* The ArgoCD CRD is installed on the cluster.
* You can list ArgoCD instances in the selected namespace (or across namespaces, depending on your permissions).

## List page

1. In the **Administrator** or **Core platform** perspective, navigate to **GitOps** → **ArgoCD Instances**.

2. Optional: Use the **Project** dropdown to limit the list to one project (namespace), or choose all projects.

The ArgoCD Instances list page includes:

* **Filtering**: Filter by **Status**: Healthy, Progressing, Degraded, Unknown. Status is derived from the operator-reported lifecycle phase (Available, Pending, Failed, Unknown) of the ArgoCD resource.
* **Search**: Use the search field to match by **Name** or **Label**. Choose the mode from the dropdown next to the field.
* **Create action**: Click **Create ArgoCD** to open the YAML editor with a default ArgoCD template.
* **Pagination**: Browse results in pages of 10, 20, 50, or 100 items (default 50). Search and filters change which rows are included. See [Filter, search, and paginate resources](filter-resources.md).

### Table columns

| Column        | Default                                    | Description                                                                 |
|---------------|--------------------------------------------|-----------------------------------------------------------------------------|
| **Name**      | Always shown                               | ArgoCD instance name, with a link to the details page.                      |
| **Namespace** | Shown by default when viewing all projects | Namespace of the ArgoCD instance. Available only when viewing all projects. |
| **Status**    | Shown by default                           | Overall health, derived from the resource's lifecycle phase.                |
| **Version**   | Shown by default                           | Requested Argo CD version.                                                  |
| **Age**       | Shown by default                           | Time since the resource was created.                                        |
| **Actions**   | Always shown                               | Row kebab menu.                                                             |

For more details on how to show or hide columns, restore defaults, or reset column widths, see [Manage table columns](manage-columns.md).

### Row actions

From the row kebab, you can:

* **Edit labels**
* **Edit annotations**
* **Edit ArgoCD** (opens the YAML editor)
* **Delete ArgoCD**

## ArgoCD instance details page

1. From the ArgoCD Instances list, click an instance name.

2. Use the page header **Actions** menu for the same edit and delete actions as the list.

The details page includes the following tabs.

### Details tab

**Summary**

* **Name**
* **Namespace**
* **Server**: Link to the Argo CD server host, once provisioned.
* **Version**: Requested Argo CD version.
* **SSO**: Configured provider (**Keycloak**, **Dex**, or **Dex / OpenShift OAuth**), or **SSO degraded** if the SSO component is unhealthy.
* **RBAC**: Link to the `argocd-rbac-cm` ConfigMap.
* **Notifications**: Link to the `argocd-notifications-cm` ConfigMap, when notifications are enabled.
* **Created at**

**Managed components**

Lists the health status (Healthy, Progressing, Degraded, Unknown) of each Argo CD component reported on the resource status (for example server, repo, redis, applicationController, applicationSetController, sso, notificationsController, commitServer). The list is built from whatever components the operator reports, so newly added components show up automatically.

### YAML tab

The **YAML** tab provides a live editor for the ArgoCD manifest. Use it to inspect or update the full resource definition.

## Related information

* [Filter, search, and paginate resources](filter-resources.md)
* [Manage table columns](manage-columns.md)
* [Applications in the GitOps Console](applications.md)
* [Troubleshooting](troubleshooting.md)
