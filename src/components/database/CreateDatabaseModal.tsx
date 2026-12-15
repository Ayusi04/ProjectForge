import { useState, type FormEvent } from 'react';
import type { DatabaseProviderId, Project } from '../../types';
import { Modal } from '../ui/Modal';

interface CreateDatabaseModalProps {
  open: boolean;
  projects: Project[];
  onClose: () => void;
  onCreateDatabase: (input: {
    projectId: string;
    name: string;
    schemaName: string;
    provider: DatabaseProviderId;
    region: string;
  }) => void;
}

export function CreateDatabaseModal({
  open,
  projects,
  onClose,
  onCreateDatabase,
}: CreateDatabaseModalProps) {
  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const [name, setName] = useState('');
  const [schemaName, setSchemaName] = useState('');
  const [region, setRegion] = useState('ap-northeast-1');

  const selectedProject = projects.find((p) => p.id === projectId) ?? projects[0];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProject) return;
    const dbName = name.trim() || `${selectedProject.name} Database`;
    const dbSchema =
      schemaName.trim() ||
      `proj_${selectedProject.slug.replace(/[^a-z0-9]/gi, '_').slice(0, 20)}`;

    onCreateDatabase({
      projectId: selectedProject.id,
      name: dbName,
      schemaName: dbSchema,
      provider: 'supabase',
      region,
    });
    setName('');
    setSchemaName('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Project Database"
      subtitle="Provision an isolated schema workspace for a specific ProjectForge application, separate from platform infrastructure."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="db-project" className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
            Target Project
          </label>
          <select
            id="db-project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="w-full px-3.5 py-2 text-sm rounded-xl bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.framework})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="db-name" className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
            Database Name
          </label>
          <input
            id="db-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={selectedProject ? `${selectedProject.name} Production DB` : 'App Database'}
            className="w-full px-3.5 py-2 text-sm rounded-xl bg-[#080817] border border-white/10 text-white placeholder:text-[#B6A8D9]/60 focus:outline-none focus:border-[#8257FF]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="db-schema" className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
              PostgreSQL Schema
            </label>
            <input
              id="db-schema"
              type="text"
              value={schemaName}
              onChange={(e) => setSchemaName(e.target.value)}
              placeholder={
                selectedProject
                  ? `proj_${selectedProject.slug.replace(/[^a-z0-9]/gi, '_').slice(0, 16)}`
                  : 'proj_app'
              }
              className="w-full px-3.5 py-2 text-sm font-mono rounded-xl bg-[#080817] border border-white/10 text-white placeholder:text-[#B6A8D9]/60 focus:outline-none focus:border-[#8257FF]"
            />
          </div>

          <div>
            <label htmlFor="db-region" className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
              Region
            </label>
            <select
              id="db-region"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-xl bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
            >
              <option value="ap-northeast-1">Tokyo (ap-northeast-1)</option>
              <option value="us-east-1">Virginia (us-east-1)</option>
              <option value="eu-central-1">Frankfurt (eu-central-1)</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#DDD6FE] rounded-xl border border-white/10 hover:bg-white/5 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-medium text-white rounded-xl btn-purple-gradient"
          >
            Create Project Database
          </button>
        </div>
      </form>
    </Modal>
  );
}
