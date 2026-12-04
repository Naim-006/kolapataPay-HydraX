export default async function IncidentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-900">Incident Workspace: {id}</h1>
      <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
        Unified Incident Workspace for <code>{id}</code> (Evidence &amp; Correlation, Attribution &amp; Override, Recovery Plan &amp; Approvals, Execution &amp; Verification, Agent Trajectory, Audit Timeline) will be wired in <strong>Milestone 3–4</strong>.
      </div>
    </div>
  );
}
