import type { AnalysisInput, AnalysisResult } from './contracts';
import type { ProjectProfile } from './matching';

export type Role = 'owner' | 'editor' | 'viewer';
export type Member = { id: string; email: string; name: string; role: Role };
export type SavedReport = {
  id: string;
  processId: string;
  version: number;
  createdAt: string;
  input: AnalysisInput;
  result: AnalysisResult;
  project?: ProjectProfile;
};
export type Company = {
  id: string;
  name: string;
  industry: string;
  role: Role;
  members: Member[];
  reports: SavedReport[];
};
export type WorkspaceResponse = {
  companies: Company[];
  companyId?: string;
  reportId?: string;
  token?: string;
};
