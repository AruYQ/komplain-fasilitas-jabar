export type DummyRole = 'user' | 'moderator' | 'admin';

export interface DummyUser {
  id: string;
  username: string;
  displayName: string;
  initials: string;
  role: DummyRole;
  regionHint: string;
}

export const DUMMY_PERSONAS: readonly DummyUser[] = [
  {
    id: 'dummy-warga-1',
    username: 'raka.bandung',
    displayName: 'Raka Pratama',
    initials: 'RP',
    role: 'user',
    regionHint: 'Kota Bandung',
  },
  {
    id: 'dummy-warga-2',
    username: 'siti.bekasi',
    displayName: 'Siti Nurhaliza',
    initials: 'SN',
    role: 'user',
    regionHint: 'Kota Bekasi',
  },
  {
    id: 'dummy-mod-1',
    username: 'mod.jabar',
    displayName: 'Moderator Jabar',
    initials: 'MJ',
    role: 'moderator',
    regionHint: 'Jawa Barat',
  },
  {
    id: 'dummy-admin-1',
    username: 'admin.jabar',
    displayName: 'Admin Provinsi',
    initials: 'AP',
    role: 'admin',
    regionHint: 'Jawa Barat',
  },
] as const;
