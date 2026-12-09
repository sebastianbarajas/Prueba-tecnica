-- Integration and concurrency database (tickets_test).
-- Docker runs this file from docker-entrypoint-initdb.d only when the data
-- directory is empty. The Jest global setup runs the same file when the
-- database is missing, because an existing volume does not replay init scripts.
SELECT 'CREATE DATABASE tickets_test'
WHERE NOT EXISTS (
  SELECT FROM pg_database WHERE datname = 'tickets_test'
)\gexec
