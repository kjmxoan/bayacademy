import * as migration_20261207_080554_add_user_roles from './20261207_080554_add_user_roles';
import * as migration_20261207_083832_add_site_settings from './20261207_083832_add_site_settings';
import * as migration_20261207_092512_add_media_sizes_locations_people from './20261207_092512_add_media_sizes_locations_people';
import * as migration_20261207_095343_add_courses_and_seo from './20261207_095343_add_courses_and_seo';
import * as migration_20261207_101749_add_slug_locked from './20261207_101749_add_slug_locked';
import * as migration_20261207_150416_add_classes from './20261207_150416_add_classes';
import * as migration_20261207_155210_add_posts_testimonials_services_pages from './20261207_155210_add_posts_testimonials_services_pages';
import * as migration_20261207_164427_add_videos_projects_student_stories from './20261207_164427_add_videos_projects_student_stories';
import * as migration_20261207_175650_add_vocabularies_and_terms from './20261207_175650_add_vocabularies_and_terms';
import * as migration_20261207_180346_add_redirects_and_slug_change from './20261207_180346_add_redirects_and_slug_change';
import * as migration_20261207_182334_add_navigation_global from './20261207_182334_add_navigation_global';
import * as migration_20261207_182602_add_slots_and_placement_items from './20261207_182602_add_slots_and_placement_items';
import * as migration_20261207_185053_add_site_settings_trust_stats from './20261207_185053_add_site_settings_trust_stats';
import * as migration_20261208_051952_add_placement_items_enabled from './20261208_051952_add_placement_items_enabled';
import * as migration_20261208_103318_add_posts_videos from './20261208_103318_add_posts_videos';
import * as migration_20261208_114046_add_crm_registrations_activities_payments from './20261208_114046_add_crm_registrations_activities_payments';
import * as migration_20261208_132807_add_registrations_last_activity_at_and_dedupe_index from './20261208_132807_add_registrations_last_activity_at_and_dedupe_index';
import * as migration_20261208_162538_add_class_cancellation_and_refund_flag from './20261208_162538_add_class_cancellation_and_refund_flag';
import * as migration_20261209_044612_add_registration_dashboard_alert_indexes from './20261209_044612_add_registration_dashboard_alert_indexes';
import * as migration_20261209_062253_add_registration_source_facebook from './20261209_062253_add_registration_source_facebook';
import * as migration_20261209_074909_add_stats_analytics_indexes from './20261209_074909_add_stats_analytics_indexes';
import * as migration_20261209_091810_add_waitlist_group_indexes from './20261209_091810_add_waitlist_group_indexes';
import * as migration_20261209_101335_add_classes_waitlist_origin from './20261209_101335_add_classes_waitlist_origin';
import * as migration_20261209_144003_add_site_settings_seo from './20261209_144003_add_site_settings_seo';
import * as migration_20261209_151127_add_courses_level_and_duration from './20261209_151127_add_courses_level_and_duration';
import * as migration_20261210_014240_add_privacy_audit_logs_and_data_rights from './20261210_014240_add_privacy_audit_logs_and_data_rights';
import * as migration_20261214_085805_add_site_settings_branding from './20261214_085805_add_site_settings_branding';
import * as migration_20261214_101857_add_background_videos_and_hero_video from './20261214_101857_add_background_videos_and_hero_video';
import * as migration_20261215_101919_add_system_audit_logs from './20261215_101919_add_system_audit_logs';
import * as migration_20261215_163138_add_certificate_number_and_class_complete_audit from './20261215_163138_add_certificate_number_and_class_complete_audit';
import * as migration_20261216_085319_add_site_settings_company_and_map from './20261216_085319_add_site_settings_company_and_map';
import * as migration_20261217_093652_add_site_settings_moit_and_messenger from './20261217_093652_add_site_settings_moit_and_messenger';
import * as migration_20261217_162141_add_contact_requests from './20261217_162141_add_contact_requests';
import * as migration_20261221_025911_add_slots_show_backdrop_media from './20261221_025911_add_slots_show_backdrop_media';
import * as migration_20261222_052220_add_students_and_registration_student from './20261222_052220_add_students_and_registration_student';
import * as migration_20261222_163433_add_navigation_bay_world_zones from './20261222_163433_add_navigation_bay_world_zones';
import * as migration_20261223_031350_add_home_01_blocks_slots from './20261223_031350_add_home_01_blocks_slots';
import * as migration_20261223_072323_add_slots_hero_secondary_cta from './20261223_072323_add_slots_hero_secondary_cta';
import * as migration_20261223_091047_add_google_oauth_fields from './20261223_091047_add_google_oauth_fields';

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
    name: '20261207_150416_add_classes',
  },
  {
    up: migration_20261207_155210_add_posts_testimonials_services_pages.up,
    down: migration_20261207_155210_add_posts_testimonials_services_pages.down,
    name: '20261207_155210_add_posts_testimonials_services_pages',
  },
  {
    up: migration_20261207_164427_add_videos_projects_student_stories.up,
    down: migration_20261207_164427_add_videos_projects_student_stories.down,
    name: '20261207_164427_add_videos_projects_student_stories',
  },
  {
    up: migration_20261207_175650_add_vocabularies_and_terms.up,
    down: migration_20261207_175650_add_vocabularies_and_terms.down,
    name: '20261207_175650_add_vocabularies_and_terms',
  },
  {
    up: migration_20261207_180346_add_redirects_and_slug_change.up,
    down: migration_20261207_180346_add_redirects_and_slug_change.down,
    name: '20261207_180346_add_redirects_and_slug_change',
  },
  {
    up: migration_20261207_182334_add_navigation_global.up,
    down: migration_20261207_182334_add_navigation_global.down,
    name: '20261207_182334_add_navigation_global',
  },
  {
    up: migration_20261207_182602_add_slots_and_placement_items.up,
    down: migration_20261207_182602_add_slots_and_placement_items.down,
    name: '20261207_182602_add_slots_and_placement_items',
  },
  {
    up: migration_20261207_185053_add_site_settings_trust_stats.up,
    down: migration_20261207_185053_add_site_settings_trust_stats.down,
    name: '20261207_185053_add_site_settings_trust_stats',
  },
  {
    up: migration_20261208_051952_add_placement_items_enabled.up,
    down: migration_20261208_051952_add_placement_items_enabled.down,
    name: '20261208_051952_add_placement_items_enabled',
  },
  {
    up: migration_20261208_103318_add_posts_videos.up,
    down: migration_20261208_103318_add_posts_videos.down,
    name: '20261208_103318_add_posts_videos',
  },
  {
    up: migration_20261208_114046_add_crm_registrations_activities_payments.up,
    down: migration_20261208_114046_add_crm_registrations_activities_payments.down,
    name: '20261208_114046_add_crm_registrations_activities_payments',
  },
  {
    up: migration_20261208_132807_add_registrations_last_activity_at_and_dedupe_index.up,
    down: migration_20261208_132807_add_registrations_last_activity_at_and_dedupe_index.down,
    name: '20261208_132807_add_registrations_last_activity_at_and_dedupe_index',
  },
  {
    up: migration_20261208_162538_add_class_cancellation_and_refund_flag.up,
    down: migration_20261208_162538_add_class_cancellation_and_refund_flag.down,
    name: '20261208_162538_add_class_cancellation_and_refund_flag',
  },
  {
    up: migration_20261209_044612_add_registration_dashboard_alert_indexes.up,
    down: migration_20261209_044612_add_registration_dashboard_alert_indexes.down,
    name: '20261209_044612_add_registration_dashboard_alert_indexes',
  },
  {
    up: migration_20261209_062253_add_registration_source_facebook.up,
    down: migration_20261209_062253_add_registration_source_facebook.down,
    name: '20261209_062253_add_registration_source_facebook',
  },
  {
    up: migration_20261209_074909_add_stats_analytics_indexes.up,
    down: migration_20261209_074909_add_stats_analytics_indexes.down,
    name: '20261209_074909_add_stats_analytics_indexes',
  },
  {
    up: migration_20261209_091810_add_waitlist_group_indexes.up,
    down: migration_20261209_091810_add_waitlist_group_indexes.down,
    name: '20261209_091810_add_waitlist_group_indexes',
  },
  {
    up: migration_20261209_101335_add_classes_waitlist_origin.up,
    down: migration_20261209_101335_add_classes_waitlist_origin.down,
    name: '20261209_101335_add_classes_waitlist_origin',
  },
  {
    up: migration_20261209_144003_add_site_settings_seo.up,
    down: migration_20261209_144003_add_site_settings_seo.down,
    name: '20261209_144003_add_site_settings_seo',
  },
  {
    up: migration_20261209_151127_add_courses_level_and_duration.up,
    down: migration_20261209_151127_add_courses_level_and_duration.down,
    name: '20261209_151127_add_courses_level_and_duration',
  },
  {
    up: migration_20261210_014240_add_privacy_audit_logs_and_data_rights.up,
    down: migration_20261210_014240_add_privacy_audit_logs_and_data_rights.down,
    name: '20261210_014240_add_privacy_audit_logs_and_data_rights',
  },
  {
    up: migration_20261214_085805_add_site_settings_branding.up,
    down: migration_20261214_085805_add_site_settings_branding.down,
    name: '20261214_085805_add_site_settings_branding',
  },
  {
    up: migration_20261214_101857_add_background_videos_and_hero_video.up,
    down: migration_20261214_101857_add_background_videos_and_hero_video.down,
    name: '20261214_101857_add_background_videos_and_hero_video',
  },
  {
    up: migration_20261215_101919_add_system_audit_logs.up,
    down: migration_20261215_101919_add_system_audit_logs.down,
    name: '20261215_101919_add_system_audit_logs',
  },
  {
    up: migration_20261215_163138_add_certificate_number_and_class_complete_audit.up,
    down: migration_20261215_163138_add_certificate_number_and_class_complete_audit.down,
    name: '20261215_163138_add_certificate_number_and_class_complete_audit',
  },
  {
    up: migration_20261216_085319_add_site_settings_company_and_map.up,
    down: migration_20261216_085319_add_site_settings_company_and_map.down,
    name: '20261216_085319_add_site_settings_company_and_map',
  },
  {
    up: migration_20261217_093652_add_site_settings_moit_and_messenger.up,
    down: migration_20261217_093652_add_site_settings_moit_and_messenger.down,
    name: '20261217_093652_add_site_settings_moit_and_messenger',
  },
  {
    up: migration_20261217_162141_add_contact_requests.up,
    down: migration_20261217_162141_add_contact_requests.down,
    name: '20261217_162141_add_contact_requests',
  },
  {
    up: migration_20261221_025911_add_slots_show_backdrop_media.up,
    down: migration_20261221_025911_add_slots_show_backdrop_media.down,
    name: '20261221_025911_add_slots_show_backdrop_media',
  },
  {
    up: migration_20261222_052220_add_students_and_registration_student.up,
    down: migration_20261222_052220_add_students_and_registration_student.down,
    name: '20261222_052220_add_students_and_registration_student',
  },
  {
    up: migration_20261222_163433_add_navigation_bay_world_zones.up,
    down: migration_20261222_163433_add_navigation_bay_world_zones.down,
    name: '20261222_163433_add_navigation_bay_world_zones',
  },
  {
    up: migration_20261223_031350_add_home_01_blocks_slots.up,
    down: migration_20261223_031350_add_home_01_blocks_slots.down,
    name: '20261223_031350_add_home_01_blocks_slots',
  },
  {
    up: migration_20261223_072323_add_slots_hero_secondary_cta.up,
    down: migration_20261223_072323_add_slots_hero_secondary_cta.down,
    name: '20261223_072323_add_slots_hero_secondary_cta',
  },
  {
    up: migration_20261223_091047_add_google_oauth_fields.up,
    down: migration_20261223_091047_add_google_oauth_fields.down,
    name: '20261223_091047_add_google_oauth_fields'
  },
];
