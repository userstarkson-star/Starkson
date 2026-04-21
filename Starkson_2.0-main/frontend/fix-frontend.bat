@echo off
echo ========================================
echo Fixing Next.js Frontend with PM2
echo ========================================

echo.
echo Step 1: Navigate to frontend directory
cd /d "C:\Users\ojt\Downloads\Starkson_2.0-main\Starkson_2.0-main\frontend"
echo Current directory: %cd%

echo.
echo Step 2: Check if .next folder exists
if exist ".next" (
    echo .next folder exists
    dir .next
) else (
    echo .next folder does NOT exist
)

echo.
echo Step 3: Building Next.js application
echo Running: npm run build
call npm run build

if %errorlevel% neq 0 (
    echo.
    echo Build failed! Check for errors above.
    pause
    exit /b %errorlevel%
)

echo.
echo Step 4: Build successful! Checking .next folder
if exist ".next" (
    echo .next folder created successfully
    dir .next
) else (
    echo ERROR: .next folder still not created!
    pause
    exit /b 1
)

echo.
echo Step 5: Stopping and deleting old PM2 process
cd /d "C:\Users\ojt\Downloads\Starkson_2.0-main\Starkson_2.0-main"
pm2 delete nextjs-frontend

echo.
echo Step 6: Starting Next.js with PM2
pm2 start npm --name "nextjs-frontend" --cwd "%cd%\frontend" -- start

echo.
echo Step 7: Checking PM2 status
pm2 status

echo.
echo Step 8: Saving PM2 configuration
pm2 save

echo.
echo Step 9: Showing recent logs
timeout /t 2 /nobreak >nul
pm2 logs nextjs-frontend --lines 20

echo.
echo ========================================
echo Fix completed! Check logs above.
echo ========================================
pause