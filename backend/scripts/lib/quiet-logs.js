/**
 * Imported first by scripts that print their own progress. It keeps the
 * server's request and job logging out of that output, and stops bulk loads
 * (which are slow by design) from being reported as slow queries. Either can
 * be overridden by setting the variable on the command line.
 */
process.env.LOG_LEVEL ??= "warn";
process.env.SLOW_QUERY_MS ??= "0";
