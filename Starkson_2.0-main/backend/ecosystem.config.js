// backend/ecosystem.config.js
module.exports = {
  apps: [{
    name: 'express-backend',
    script: 'server.js', // or 'app.js', 'index.js' depending on your entry file
    cwd: '/path/to/your/backend', // absolute path or relative path
    instances: 1, // or 'max' for cluster mode
    exec_mode: 'fork', // or 'cluster' for load balancing
    watch: false, // set to true for development
    ignore_watch: ['node_modules', 'logs'],
    watch_options: {
      followSymlinks: false
    },
    env: {
      NODE_ENV: 'production',
      PORT: 5000,
      
      // Add other environment variables here
    },
    env_development: {
      NODE_ENV: 'development',
      PORT: 5000
    },
    error_file: './logs/backend-error.log',
    out_file: './logs/backend-out.log',
    log_file: './logs/backend-combined.log',
    time: true,
    max_memory_restart: '1G',
    restart_delay: 4000,
    autorestart: true
  }]
};