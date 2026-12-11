import { checkDefinition, definitionSchema, ProcessDefinition } from './definition';

const good: ProcessDefinition = definitionSchema.parse({
  initialStage: 'review',
  stages: [
    {
      key: 'review', name: 'Review', type: 'WORK', next: 'approval',
      tasks: [{ key: 'check', name: 'Check documents', queue: 'licensing', slaHours: 4, actions: [
        { key: 'ok', label: 'Documents OK' },
        { key: 'more', label: 'Need more info', returnToApplicant: true, requiresComment: true },
        { key: 'reject', label: 'Reject', to: 'rejected', requiresComment: true },
      ] }],
    },
    { key: 'approval', name: 'Approval', type: 'WORK', tasks: [{ key: 'approve', name: 'Approve', queue: 'managers', actions: [{ key: 'approve', label: 'Approve', to: 'done' }, { key: 'reject', label: 'Reject', to: 'rejected' }] }] },
    { key: 'done', name: 'Done', type: 'END', outcome: 'COMPLETED' },
    { key: 'rejected', name: 'Rejected', type: 'END', outcome: 'REJECTED' },
  ],
});

describe('checkDefinition', () => {
  it('accepts a sound process', () => {
    expect(checkDefinition(good)).toEqual({ errors: [], warnings: [] });
  });

  it('finds broken references, missing next and dead ends', () => {
    const def: ProcessDefinition = structuredClone(good);
    def.stages[0].next = undefined;
    def.stages[1].tasks[0].actions[0].to = 'nowhere';
    const { errors } = checkDefinition(def);
    expect(errors.join('\n')).toMatch(/choose where the request goes/);
    expect(errors.join('\n')).toMatch(/does not exist/);
  });

  it('warns about unreachable stages and needs a reachable end', () => {
    const def: ProcessDefinition = structuredClone(good);
    def.stages.push({ key: 'orphan', name: 'Orphan', type: 'END', outcome: 'CANCELLED', tasks: [] });
    expect(checkDefinition(def).warnings).toContain('Stage "Orphan" can never be reached');

    const loop: ProcessDefinition = definitionSchema.parse({
      initialStage: 'a',
      stages: [
        { key: 'a', name: 'A', type: 'WORK', next: 'b', tasks: [{ key: 't', name: 'T', queue: 'q1', actions: [{ key: 'x', label: 'X' }] }] },
        { key: 'b', name: 'B', type: 'WORK', next: 'a', tasks: [{ key: 't', name: 'T', queue: 'q1', actions: [{ key: 'x', label: 'X' }] }] },
      ],
    });
    expect(checkDefinition(loop).errors).toContain('No end stage can be reached, so requests could never finish');
  });

  it('needs a finishing action on every task', () => {
    const def: ProcessDefinition = structuredClone(good);
    def.stages[0].tasks[0].actions = [{ key: 'more', label: 'More', returnToApplicant: true, requiresComment: true }];
    expect(checkDefinition(def).errors.join('\n')).toMatch(/add an action that finishes the task/);
  });
});
