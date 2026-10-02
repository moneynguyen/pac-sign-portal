export type UserSourceFilter = 'ALL' | 'local' | 'ldap';

export function filterUsersBySource<T extends { authSource?: string }>(users: T[], source: UserSourceFilter): T[] {
  return users.filter(user => source === 'ALL' || (user.authSource || 'local') === source);
}

export type UserSortKey = 'displayName' | 'department';
export type SortDirection = 'asc' | 'desc';
export function sortAdminUsers<T extends { displayName: string; department?: string; username: string }>(users: T[], key: UserSortKey, direction: SortDirection): T[] {
  const compare = new Intl.Collator('vi', { sensitivity: 'base', numeric: true }).compare;
  return [...users].sort((a,b) => (compare(a[key] || '', b[key] || '') || compare(a.username,b.username)) * (direction === 'asc' ? 1 : -1));
}
