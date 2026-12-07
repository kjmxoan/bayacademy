import * as migration_20261207_080554_add_user_roles from './20261207_080554_add_user_roles';

export const migrations = [
  {
    up: migration_20261207_080554_add_user_roles.up,
    down: migration_20261207_080554_add_user_roles.down,
    name: '20261207_080554_add_user_roles'
  },
];
