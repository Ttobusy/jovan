import { adminClient } from './supabase.js';
import { clientIp, userAgent } from './http.js';

export async function audit(req, actorId, action, { entity, entityId, before, after } = {}) {
  try {
    await adminClient().from('audit_logs').insert({
      actor_id: actorId,
      action,
      entity: entity || null,
      entity_id: entityId ? String(entityId) : null,
      before: before ?? null,
      after: after ?? null,
      ip: clientIp(req),
      user_agent: userAgent(req)
    });
  } catch (err) {
    // Auditing must never break the action, but it must be visible in logs.
    console.error('Audit log failed:', err.message);
  }
}
