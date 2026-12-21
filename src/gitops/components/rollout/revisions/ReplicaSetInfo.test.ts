import { getAnalysisRunSelector, getReplicaSetInfo } from './ReplicaSetInfo';

describe('getAnalysisRunSelector', () => {
  it('builds selector from replica set labels', () => {
    const replicaSets: any[] = [
      { metadata: { labels: { 'rollouts-pod-template-hash': 'abc123' } } },
      { metadata: { labels: { 'rollouts-pod-template-hash': 'def456' } } },
    ];
    expect(getAnalysisRunSelector(replicaSets)).toMatchInlineSnapshot(`
      {
        "matchExpressions": [
          {
            "key": "rollouts-pod-template-hash",
            "operator": "In",
            "values": [
              "abc123",
              "def456",
            ],
          },
        ],
      }
    `);
  });

  it('skips replica sets without hash label', () => {
    const replicaSets: any[] = [
      { metadata: { labels: {} } },
      { metadata: { labels: { 'rollouts-pod-template-hash': 'abc123' } } },
    ];
    expect(getAnalysisRunSelector(replicaSets)).toMatchInlineSnapshot(`
      {
        "matchExpressions": [
          {
            "key": "rollouts-pod-template-hash",
            "operator": "In",
            "values": [
              "abc123",
            ],
          },
        ],
      }
    `);
  });

  it('handles empty list', () => {
    expect(getAnalysisRunSelector([])).toMatchInlineSnapshot(`
      {
        "matchExpressions": [
          {
            "key": "rollouts-pod-template-hash",
            "operator": "In",
            "values": [],
          },
        ],
      }
    `);
  });
});

describe('getReplicaSetInfo', () => {
  const makeRollout = (overrides: any = {}): any => ({
    metadata: { name: 'my-rollout', namespace: 'default' },
    spec: {
      strategy: {
        canary: {
          steps: [{ setWeight: 20 }],
          canaryService: 'canary-svc',
          stableService: 'stable-svc',
        },
      },
    },
    status: {
      stableRS: 'stable-hash',
      currentPodHash: 'canary-hash',
    },
    ...overrides,
  });

  const makeRS = (name: string, hash: string, revision: string, replicas = 1) => ({
    metadata: {
      name,
      namespace: 'default',
      labels: { 'rollouts-pod-template-hash': hash },
      annotations: { 'rollout.argoproj.io/revision': revision },
      ownerReferences: [{ name: 'my-rollout' }],
    },
    spec: {
      replicas,
      template: { spec: { containers: [{ name: 'app', image: 'nginx:1.0' }] } },
    },
    status: {
      replicas,
      availableReplicas: replicas,
      readyReplicas: replicas,
    },
  });

  it('returns empty for null inputs', async () => {
    expect(await getReplicaSetInfo(null as any, [], [], [])).toMatchInlineSnapshot(`[]`);
    expect(await getReplicaSetInfo(makeRollout(), null as any, [], [])).toMatchInlineSnapshot(`[]`);
  });

  it('identifies canary and stable statuses', async () => {
    const rollout = makeRollout();
    const stableRS = makeRS('rs-stable', 'stable-hash', '1');
    const canaryRS = makeRS('rs-canary', 'canary-hash', '2');
    const result = await getReplicaSetInfo(rollout, [stableRS, canaryRS], [], []);
    expect(result.map((r) => ({ name: r.name, statuses: r.statuses }))).toMatchInlineSnapshot(`
      [
        {
          "name": "rs-stable",
          "statuses": [
            3,
          ],
        },
        {
          "name": "rs-canary",
          "statuses": [
            1,
          ],
        },
      ]
    `);
  });

  it('computes ScaledDown status for zero-replica RS', async () => {
    const rollout = makeRollout();
    const rs = makeRS('rs-old', 'old-hash', '0', 0);
    rs.status.replicas = 0;
    rs.status.availableReplicas = 0;
    const result = await getReplicaSetInfo(rollout, [rs], [], []);
    expect(result[0].status).toMatchInlineSnapshot(`"ScaledDown"`);
  });

  it('marks the replica set Progressing when replicas are still catching up', async () => {
    const rollout = makeRollout();
    const rs = makeRS('rs-scaling', 'scaling-hash', '3', 3);
    rs.status.availableReplicas = 1;
    rs.status.readyReplicas = 1;
    rs.status.replicas = 2;
    const result = await getReplicaSetInfo(rollout, [rs], [], []);
    expect(result[0].status).toMatchInlineSnapshot(`"Progressing"`);
  });

  it('picks up the scale-down deadline from the annotation', async () => {
    const rollout = makeRollout();
    const rs = makeRS('rs-old', 'old-hash', '0', 0);
    rs.status.replicas = 0;
    rs.status.availableReplicas = 0;
    rs.metadata.annotations['scale-down-deadline'] = '2026-10-22T12:00:00Z';
    const result = await getReplicaSetInfo(rollout, [rs], [], []);
    expect(result[0].replicaSetScaleDownDeadline).toMatchInlineSnapshot(`"2026-10-22T12:00:00Z"`);
  });

  it('assigns pods to their owning RS', async () => {
    const rollout = makeRollout();
    const rs = makeRS('rs-1', 'hash-1', '1');
    const pod: any = {
      metadata: { name: 'pod-1', ownerReferences: [{ name: 'rs-1' }] },
      status: { phase: 'Running' },
    };
    const orphanPod: any = {
      metadata: { name: 'pod-2', ownerReferences: [{ name: 'rs-other' }] },
      status: { phase: 'Running' },
    };
    const result = await getReplicaSetInfo(rollout, [rs], [pod, orphanPod], []);
    expect(result[0].pods.pods.length).toMatchInlineSnapshot(`1`);
  });

  it('extracts images from containers', async () => {
    const rollout = makeRollout();
    const rs = makeRS('rs-1', 'hash-1', '1');
    const result = await getReplicaSetInfo(rollout, [rs], [], []);
    expect(result[0].images).toMatchInlineSnapshot(`
      [
        {
          "image": "nginx:1.0",
          "name": "app",
        },
      ]
    `);
  });

  it('includes the replica set when the revision annotation is defined', async () => {
    const rollout = makeRollout();
    const rs = makeRS('rs-1', 'hash-1', '4');
    const result = await getReplicaSetInfo(rollout, [rs], [], []);
    expect(result.map((r) => ({ name: r.name, revision: r.revision }))).toMatchInlineSnapshot(`
      [
        {
          "name": "rs-1",
          "revision": 4,
        },
      ]
    `);
  });

  it('skips the replica set when the revision annotation is not defined', async () => {
    const rollout = makeRollout();
    const withRevision = makeRS('rs-with-revision', 'hash-1', '2');
    const withoutRevision = makeRS('rs-no-revision', 'hash-2', '1');
    delete withoutRevision.metadata.annotations['rollout.argoproj.io/revision'];
    const emptyRevision = makeRS('rs-empty-revision', 'hash-3', '');
    const result = await getReplicaSetInfo(
      rollout,
      [withRevision, withoutRevision, emptyRevision],
      [],
      [],
    );
    expect(result.map((r) => ({ name: r.name, revision: r.revision }))).toMatchInlineSnapshot(`
      [
        {
          "name": "rs-with-revision",
          "revision": 2,
        },
      ]
    `);
  });
});
