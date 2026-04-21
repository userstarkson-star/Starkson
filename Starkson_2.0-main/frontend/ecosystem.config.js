// frontend/ecosystem.config.js
module.exports = {
  apps: [{
    name: 'nextjs-frontend',
    script: 'node_modules/next/dist/bin/next',
    args: 'start',
    cwd: '/path/to/your/frontend',
    instances: 1,
    exec_mode: 'fork',
    watch: false,
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    },
    env_development: {
      NODE_ENV: 'development',
      PORT: 3000
    },
    error_file: './logs/frontend-error.log',
    out_file: './logs/frontend-out.log',
    log_file: './logs/frontend-combined.log',
    time: true,
    max_memory_restart: '1G',
    autorestart: true
  }]
};