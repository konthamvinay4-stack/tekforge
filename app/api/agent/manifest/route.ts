import { NextResponse } from "next/server";
import { authenticateAgent } from "@/lib/agent/auth";

export async function POST(request: Request) {
  const agent = await authenticateAgent(request);
  if (!agent) return NextResponse.json({ error: "Invalid, expired or revoked agent credential." }, { status: 401 });
  const controlPlane = new URL(request.url).origin;
  const image = process.env.TEKFORGE_AGENT_IMAGE || "ghcr.io/konthamvinay4-stack/tekforge-agent:latest";
  if (!/^[a-zA-Z0-9./:_-]+$/.test(image)) return NextResponse.json({ error: "Invalid agent image configuration." }, { status: 500 });
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const lines = [
    "apiVersion: v1", "kind: Namespace", "metadata:", "  name: tekforge-system", "---",
    "apiVersion: v1", "kind: ServiceAccount", "metadata:", "  name: tekforge-agent", "  namespace: tekforge-system", "---",
    "apiVersion: v1", "kind: Secret", "metadata:", "  name: tekforge-agent-credentials", "  namespace: tekforge-system", "type: Opaque", "stringData:", "  token: " + token, "---",
    "apiVersion: rbac.authorization.k8s.io/v1", "kind: ClusterRole", "metadata:", "  name: tekforge-agent-read", "rules:",
    "- apiGroups: [\"\"]", "  resources: [\"nodes\", \"namespaces\", \"pods\", \"services\", \"events\"]", "  verbs: [\"get\", \"list\", \"watch\"]",
    "- apiGroups: [\"apps\"]", "  resources: [\"deployments\", \"replicasets\", \"statefulsets\", \"daemonsets\"]", "  verbs: [\"get\", \"list\", \"watch\"]",
    "- apiGroups: [\"tekton.dev\"]", "  resources: [\"pipelines\", \"pipelineruns\", \"tasks\", \"taskruns\"]", "  verbs: [\"get\", \"list\", \"watch\"]", "---",
    "apiVersion: rbac.authorization.k8s.io/v1", "kind: ClusterRoleBinding", "metadata:", "  name: tekforge-agent-read", "roleRef:", "  apiGroup: rbac.authorization.k8s.io", "  kind: ClusterRole", "  name: tekforge-agent-read", "subjects:", "- kind: ServiceAccount", "  name: tekforge-agent", "  namespace: tekforge-system", "---",
    "apiVersion: v1", "kind: Namespace", "metadata:", "  name: tekforge", "---",
    "apiVersion: rbac.authorization.k8s.io/v1", "kind: Role", "metadata:", "  name: tekforge-agent-executor", "  namespace: tekforge", "rules:", "- apiGroups: [\"tekton.dev\"]", "  resources: [\"pipelines\", \"tasks\", \"pipelineruns\"]", "  verbs: [\"get\", \"create\", \"update\", \"patch\", \"list\", \"watch\"]", "---",
    "apiVersion: rbac.authorization.k8s.io/v1", "kind: RoleBinding", "metadata:", "  name: tekforge-agent-executor", "  namespace: tekforge", "roleRef:", "  apiGroup: rbac.authorization.k8s.io", "  kind: Role", "  name: tekforge-agent-executor", "subjects:", "- kind: ServiceAccount", "  name: tekforge-agent", "  namespace: tekforge-system", "---",
    "apiVersion: apps/v1", "kind: Deployment", "metadata:", "  name: tekforge-agent", "  namespace: tekforge-system", "spec:", "  replicas: 1", "  selector:", "    matchLabels:", "      app: tekforge-agent", "  template:", "    metadata:", "      labels:", "        app: tekforge-agent", "    spec:", "      serviceAccountName: tekforge-agent", "      containers:", "      - name: agent",
    "        image: " + image, "        imagePullPolicy: IfNotPresent", "        env:",
    "        - name: TEKFORGE_CONTROL_PLANE_URL", "          value: " + JSON.stringify(controlPlane),
    "        - name: TEKFORGE_CLUSTER_ID", "          value: " + JSON.stringify(agent.cluster.id),
    "        - name: TEKFORGE_AGENT_TOKEN", "          valueFrom:", "            secretKeyRef:", "              name: tekforge-agent-credentials", "              key: token",
    "        - name: TEKFORGE_HEARTBEAT_INTERVAL_MS", "          value: \"15000\"",
    "        - name: TEKFORGE_EXECUTION_NAMESPACE", "          value: \"tekforge\"",
    "        securityContext:", "          allowPrivilegeEscalation: false", "          readOnlyRootFilesystem: true", "          runAsNonRoot: true", "          runAsUser: 1000", "          runAsGroup: 1000", "          capabilities:", "            drop: [\"ALL\"]"
  ];
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/yaml; charset=utf-8", "Cache-Control": "no-store", "Pragma": "no-cache" } });
}
