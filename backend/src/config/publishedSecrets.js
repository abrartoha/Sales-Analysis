/**
 * Token secrets that have appeared in this repository's history or documents.
 *
 * They are public, so a token signed with one proves nothing. The server
 * refuses to start with them and `npm run env:init` replaces them. This file
 * has no imports so the set-up script can read it before a configuration exists.
 */
export const PUBLISHED_SECRETS = Object.freeze([
  "insightbrew_access_super_secret_change_in_production_2024",
  "insightbrew_refresh_super_secret_change_in_production_2024",
  "replace-with-a-long-random-string",
]);
