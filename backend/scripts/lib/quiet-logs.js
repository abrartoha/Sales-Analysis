/**
 * Imported first by scripts that print their own progress. It keeps the
 * server's request and job logging out of that output unless LOG_LEVEL has
 * been set explicitly on the command line.
 */
process.env.LOG_LEVEL ??= "warn";
