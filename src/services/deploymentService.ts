import type { DeploymentRecord, Project } from '../types';

/**
 * Modular Deployment Service.
 * Creates transparent sandbox deployment previews and build log sequences
 * without claiming live cloud edge provisioning.
 */
export async function triggerPreviewDeployment(
  project: Project,
  environment: 'Production' | 'Preview'
): Promise<DeploymentRecord> {
  await new Promise((resolve) => setTimeout(resolve, 550));
  const sha = Math.random().toString(16).slice(2, 9);
  const now = new Date();
  const stamp = now.toTimeString().slice(0, 8);

  return {
    id: `dep_${Date.now()}`,
    projectId: project.id,
    projectName: project.name,
    environment,
    branch: project.branch,
    commitSha: sha,
    status: 'Queued',
    duration: '0.0s',
    url: project.previewUrl,
    createdAt: 'Just now',
    logs: [
      `[${stamp}] Queued ${environment.toLowerCase()} preview manifest for ${project.name}`,
      `[${stamp}] Verified ${project.files.length} workspace source files`,
      `[${stamp}] Sandbox mode: connect a hosting provider (Cloud Run / Vercel / Cloudflare) to run remote builds`,
    ],
  };
}
