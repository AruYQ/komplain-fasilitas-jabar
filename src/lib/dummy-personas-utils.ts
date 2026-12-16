import type { DummyRole } from './dummy-personas';
import { DUMMY_PERSONAS } from './dummy-personas';

export { DUMMY_PERSONAS, type DummyRole, type DummyUser } from './dummy-personas';

export const DUMMY_AUTH_COOKIE_NAME = 'kfj-dummy-user-id';

export function findDummyPersonaById(id: string | null | undefined) {
  if (!id) return null;
  return DUMMY_PERSONAS.find((persona) => persona.id === id) ?? null;
}

export function isModeratorRole(role: DummyRole | undefined | null): boolean {
  return role === 'moderator' || role === 'admin';
}
