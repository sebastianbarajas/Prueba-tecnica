import { spawn } from 'node:child_process';

const children = [
  spawn('npm', ['run', 'dev', '--workspace', 'backend'], {
    stdio: 'inherit',
    env: process.env,
  }),
  spawn('npm', ['run', 'dev', '--workspace', 'frontend'], {
    stdio: 'inherit',
    env: process.env,
  }),
];

let shuttingDown = false;

function shutdown(code) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
    }
  }
  setTimeout(() => {
    process.exit(code);
  }, 200);
}

process.on('SIGINT', () => {
  shutdown(0);
});
process.on('SIGTERM', () => {
  shutdown(0);
});

for (const child of children) {
  child.on('exit', (code, signal) => {
    if (shuttingDown) {
      return;
    }
    if (signal !== null || code !== 0) {
      shutdown(code ?? 1);
    }
  });
}
