// Compare pre-existing project fields during upgrade proofs. New lifecycle
// fields are nullable so a historical project never acquires an invented event.
export function projectBaselineProjection(table, expression = 'to_jsonb(t)') {
  if (table === 'RdProject') return `(${expression})-'deletedAt'`;
  if (table === 'EngineeringProject') return `(${expression})-ARRAY['completedAt','deletedAt']`;
  return expression;
}
