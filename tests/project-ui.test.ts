import { expect, it } from 'vitest';
import { mergeProjectDraft } from '@/lib/client/diagnostic';
import { projectMissingFields } from '@/shared/project-fields';
import { chatResponseSchema } from '@/lib/client/schemas';
import { EMPTY_DRAFT } from '@/shared/contracts';

it('keeps edits and ignores a late metric for another task', () => {
  expect(mergeProjectDraft({ task:'inspection', sites:2 }, {task:'requests'}, {
    task:'requests', target:{metric:'timeReduction',percent:50}, sites:3, critical:false,
  })).toEqual({task:'inspection',sites:2,critical:false});
});
it('retains explicit negative and unrestricted answers through the browser decoder', () => {
  const projectDraft = {critical:false, allowedFormats:[], deadlineDays:null};
  const reply = chatResponseSchema.parse({mode:'guided',draft:EMPTY_DRAFT,reply:'OK',missing:[],projectDraft});
  expect(reply.projectDraft).toEqual(projectDraft);
  const missing = projectMissingFields(reply.projectDraft!);
  for (const key of Object.keys(projectDraft)) expect(missing).not.toContain(key);
  expect(missing).toContain('sites');
});
