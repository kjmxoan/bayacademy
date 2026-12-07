import * as migration_20261207_080554_add_user_roles from './20261207_080554_add_user_roles';
import * as migration_20261207_083832_add_site_settings from './20261207_083832_add_site_settings';
import * as migration_20261207_092512_add_media_sizes_locations_people from './20261207_092512_add_media_sizes_locations_people';
import * as migration_20261207_095343_add_courses_and_seo from './20261207_095343_add_courses_and_seo';
import * as migration_20261207_101749_add_slug_locked from './20261207_101749_add_slug_locked';
import * as migration_20261207_150416_add_classes from './20261207_150416_add_classes';

export const migrations = [
  {
    up: migration_20261207_080554_add_user_roles.up,
    down: migration_20261207_080554_add_user_roles.down,
    name: '20261207_080554_add_user_roles',
  },
  {
    up: migration_20261207_083832_add_site_settings.up,
    down: migration_20261207_083832_add_site_settings.down,
    name: '20261207_083832_add_site_settings',
  },
  {
    up: migration_20261207_092512_add_media_sizes_locations_people.up,
    down: migration_20261207_092512_add_media_sizes_locations_people.down,
    name: '20261207_092512_add_media_sizes_locations_people',
  },
  {
    up: migration_20261207_095343_add_courses_and_seo.up,
    down: migration_20261207_095343_add_courses_and_seo.down,
    name: '20261207_095343_add_courses_and_seo',
  },
  {
    up: migration_20261207_101749_add_slug_locked.up,
    down: migration_20261207_101749_add_slug_locked.down,
    name: '20261207_101749_add_slug_locked',
  },
  {
    up: migration_20261207_150416_add_classes.up,
    down: migration_20261207_150416_add_classes.down,
    name: '20261207_150416_add_classes'
  },
];
