import { entityName, linkedIds, type Entity, type LinkKind } from '../../lib/ops';
import type { CommonplaceYear, UUID } from '../../types/commonplace';

export const KIND_WORDS: Record<LinkKind, { title: string; one: string; add: string }> = {
  sources: { title: 'Who', one: 'person', add: 'Add a name' },
  themes: { title: 'Themes', one: 'theme', add: 'Add a theme' },
  references: { title: 'From', one: 'book', add: 'Add a book' },
};

/** The entries of a kind, the most used first. */
export function byUse(data: CommonplaceYear, kind: LinkKind): Array<{ entity: Entity; count: number }> {
  const counts = new Map<UUID, number>();
  for (const l of data.lessons) for (const id of linkedIds(l, kind)) counts.set(id, (counts.get(id) ?? 0) + 1);
  return (data[kind] as Entity[])
    .map((entity) => ({ entity, count: counts.get(entity.id) ?? 0 }))
    .sort((a, b) => b.count - a.count || entityName(a.entity).localeCompare(entityName(b.entity)));
}
