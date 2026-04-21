// ecosystem.config.js (in project root)
module.exports = {
  apps: [
    {
      name: 'nextjs-frontend',
      script: 'node_modules/next/dist/bin/next',
      args: 'start',
      cwd: './frontend',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
                DB_HOST: '127.0.0.1',
        DB_PORT: 3306,
        DB_USER: 'root',
        DB_PASSWORD: '',
        DB_NAME: 'starkson_db',

        JWT_SECRET: 'your-secret-key-change-this-in-production',
        JWT_EXPIRES_IN: '7d',

        CLOUDINARY_CLOUD_NAME: 'dgwvdjfin',
        CLOUDINARY_API_KEY: 896639794625233,
        CLOUDINARY_API_SECRET: '3YQe3hFsytDJ2HfHIIRISKu7DeY',

        NEXT_PUBLIC_API_URL: 'http://localhost:5000'
      },
      error_file: './logs/frontend-error.log',
      out_file: './logs/frontend-out.log',
      time: true,
      max_memory_restart: '1G'
    },
    {
      name: 'express-backend',
      script: 'server.js',
      cwd: './backend',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      env: {
        NODE_ENV: 'production',
        PORT: 5000,
        DB_HOST: '127.0.0.1',
        DB_PORT: 3306,
        DB_USER: 'root',
        DB_PASSWORD: '',
        DB_NAME: 'starkson_db',

        JWT_SECRET: 'your-secret-key-change-this-in-production',
        JWT_EXPIRES_IN: '7d',

        CLOUDINARY_CLOUD_NAME: 'dgwvdjfin',
        CLOUDINARY_API_KEY: 896639794625233,
        CLOUDINARY_API_SECRET: '3YQe3hFsytDJ2HfHIIRISKu7DeY',
      },
      error_file: './logs/backend-error.log',
      out_file: './logs/backend-out.log',
      time: true,
      max_memory_restart: '1G'
    }
  ]
};