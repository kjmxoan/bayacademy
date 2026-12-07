import * as migration_20261207_080554_add_user_roles from './20261207_080554_add_user_roles';
import * as migration_20261207_083832_add_site_settings from './20261207_083832_add_site_settings';

export const migrations = [
  {
    up: migration_20261207_080554_add_user_roles.up,
    down: migration_20261207_080554_add_user_roles.down,
    name: '20261207_080554_add_user_roles',
  },
  {
    up: migration_20261207_083832_add_site_settings.up,
    down: migration_20261207_083832_add_site_settings.down,
    name: '20261207_083832_add_site_settings'
  },
];
