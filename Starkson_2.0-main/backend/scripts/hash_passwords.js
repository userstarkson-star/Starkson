const fs = require('fs');
const bcrypt = require('bcrypt');

// Configuration
const INPUT_FILE = 'deepseek_sql_20260317_a7a91b.sql';
const OUTPUT_FILE = 'users_insert_hashed.sql';
const SALT_ROUNDS = 10;

async function processSQLFile() {
    try {
        console.log('📖 Reading SQL file...');
        const fileContent = fs.readFileSync(INPUT_FILE, 'utf8');
        
        // Extract all users from the INSERT statements
        const users = extractUsers(fileContent);
        
        console.log(`✅ Found ${users.length} users to process`);
        
        if (users.length === 0) {
            console.log('⚠️  No users found. Please check the SQL file format.');
            return;
        }
        
        // Show first few users as sample
        console.log('\n📋 Sample users (first 3):');
        users.slice(0, 3).forEach((user, idx) => {
            console.log(`  ${idx + 1}. ${user.username} - ${user.fullname}`);
        });
        
        // Hash all passwords
        console.log('\n🔒 Hashing passwords...');
        const hashedUsers = [];
        let processedCount = 0;
        
        for (const user of users) {
            try {
                const hashedPassword = await bcrypt.hash(user.password, SALT_ROUNDS);
                hashedUsers.push({
                    ...user,
                    hashedPassword
                });
                processedCount++;
                
                if (processedCount % 100 === 0) {
                    console.log(`  Processed ${processedCount}/${users.length} users...`);
                }
            } catch (error) {
                console.error(`Error hashing password for user ${user.username}:`, error);
                throw error;
            }
        }
        
        console.log(`✅ Successfully hashed ${processedCount} passwords`);
        
        // Generate new SQL file
        generateSQLFile(hashedUsers);
        
        console.log(`\n✨ New SQL file generated: ${OUTPUT_FILE}`);
        console.log(`📊 Total users: ${hashedUsers.length}`);
        console.log(`🔑 All passwords are hashed with bcrypt (${SALT_ROUNDS} rounds)`);
        
        // Show a sample of the output
        if (hashedUsers.length > 0) {
            console.log('\n🔍 Sample output (first user):');
            console.log(`  Username: ${hashedUsers[0].username}`);
            console.log(`  Hashed password: ${hashedUsers[0].hashedPassword.substring(0, 50)}...`);
            console.log(`  Full name: ${hashedUsers[0].fullname}`);
        }
        
    } catch (error) {
        console.error('❌ Error processing SQL file:', error);
    }
}

// Extract users from the SQL file content
function extractUsers(content) {
    const users = [];
    
    // Find the INSERT statement
    const insertMatch = content.match(/INSERT\s+INTO\s+`users`\s*\([^)]+\)\s*VALUES\s*(.*?);/s);
    if (!insertMatch) {
        console.log('No INSERT statement found');
        return users;
    }
    
    const valuesSection = insertMatch[1];
    
    // Parse each row between parentheses
    let currentRow = '';
    let inString = false;
    let stringChar = '';
    let parenthesesCount = 0;
    
    for (let i = 0; i < valuesSection.length; i++) {
        const char = valuesSection[i];
        
        // Handle string boundaries
        if ((char === "'" || char === '"') && (i === 0 || valuesSection[i-1] !== '\\')) {
            if (!inString) {
                inString = true;
                stringChar = char;
            } else if (char === stringChar) {
                inString = false;
            }
        }
        
        if (!inString) {
            if (char === '(') {
                parenthesesCount++;
                if (parenthesesCount === 1) {
                    currentRow = '';
                } else {
                    currentRow += char;
                }
            } 
            else if (char === ')') {
                parenthesesCount--;
                if (parenthesesCount === 0) {
                    // Complete row found
                    const user = parseRow(currentRow);
                    if (user) {
                        users.push(user);
                    }
                    currentRow = '';
                } else {
                    currentRow += char;
                }
            } 
            else if (parenthesesCount > 0) {
                currentRow += char;
            }
        } 
        else {
            currentRow += char;
        }
    }
    
    return users;
}

// Parse a single row of values
function parseRow(row) {
    const values = [];
    let currentValue = '';
    let inString = false;
    let stringChar = '';
    
    for (let i = 0; i < row.length; i++) {
        const char = row[i];
        
        // Handle string boundaries
        if ((char === "'" || char === '"') && (i === 0 || row[i-1] !== '\\')) {
            if (!inString) {
                inString = true;
                stringChar = char;
                currentValue += char;
            } else if (char === stringChar) {
                inString = false;
                currentValue += char;
            } else {
                currentValue += char;
            }
        }
        // Handle commas as field separators
        else if (!inString && char === ',') {
            values.push(currentValue.trim());
            currentValue = '';
        }
        // Regular characters
        else {
            currentValue += char;
        }
    }
    
    // Add the last value
    if (currentValue) {
        values.push(currentValue.trim());
    }
    
    // We should have at least 8 values (username, password, fullname, role, status, branch_acronyms, created_at, updated_at)
    if (values.length >= 8) {
        return {
            username: cleanValue(values[0]),
            password: cleanValue(values[1]),
            fullname: cleanValue(values[2]),
            role: cleanValue(values[3]),
            status: cleanValue(values[4]),
            branch_acronyms: cleanValue(values[5]),
            created_at: values[6] ? values[6].trim() : 'NOW()',
            updated_at: values[7] ? values[7].trim() : 'NOW()'
        };
    }
    
    return null;
}

// Clean a field value (remove quotes, handle NULL)
function cleanValue(value) {
    if (!value) return null;
    
    value = value.trim();
    
    // Check for NULL
    if (value.toUpperCase() === 'NULL') {
        return null;
    }
    
    // Remove surrounding quotes
    if ((value.startsWith("'") && value.endsWith("'")) || 
        (value.startsWith('"') && value.endsWith('"'))) {
        value = value.substring(1, value.length - 1);
        // Handle escaped quotes inside the string
        value = value.replace(/\\'/g, "'").replace(/\\"/g, '"');
    }
    
    return value;
}

// Generate the new SQL file with hashed passwords
function generateSQLFile(users) {
    const header = `-- Generated SQL file with bcrypt hashed passwords
-- Generated on: ${new Date().toISOString()}
-- Total users: ${users.length}
-- Hash algorithm: bcrypt with ${SALT_ROUNDS} rounds

-- Drop table if exists (optional - uncomment if needed)
-- DROP TABLE IF EXISTS \`users\`;

-- Create users table (if it doesn't exist)
CREATE TABLE IF NOT EXISTS \`users\` (
    \`id\` INT NOT NULL AUTO_INCREMENT,
    \`username\` VARCHAR(255) NOT NULL,
    \`password\` VARCHAR(255) NOT NULL,
    \`fullname\` VARCHAR(255),
    \`role\` VARCHAR(50) DEFAULT 'user',
    \`status\` VARCHAR(20) DEFAULT 'active',
    \`branch_acronyms\` VARCHAR(255),
    \`created_at\` DATETIME,
    \`updated_at\` DATETIME,
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`username\` (\`username\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

`;

    let sqlContent = header;
    
    // Generate INSERT statements in batches of 100 for better performance
    const BATCH_SIZE = 100;
    const totalBatches = Math.ceil(users.length / BATCH_SIZE);
    
    for (let i = 0; i < users.length; i += BATCH_SIZE) {
        const batch = users.slice(i, Math.min(i + BATCH_SIZE, users.length));
        const batchNum = Math.floor(i / BATCH_SIZE) + 1;
        
        sqlContent += `\n-- Batch ${batchNum}/${totalBatches}\n`;
        sqlContent += `INSERT INTO \`users\` (\`username\`, \`password\`, \`fullname\`, \`role\`, \`status\`, \`branch_acronyms\`, \`created_at\`, \`updated_at\`) VALUES\n`;
        
        const values = batch.map((user, idx) => {
            const username = escapeSQLString(user.username);
            const password = escapeSQLString(user.hashedPassword);
            const fullname = escapeSQLString(user.fullname);
            const role = escapeSQLString(user.role);
            const status = escapeSQLString(user.status);
            const branchAcronyms = user.branch_acronyms ? escapeSQLString(user.branch_acronyms) : 'NULL';
            const createdAt = user.created_at || 'NOW()';
            const updatedAt = user.updated_at || 'NOW()';
            
            return `(${username}, ${password}, ${fullname}, ${role}, ${status}, ${branchAcronyms}, ${createdAt}, ${updatedAt})`;
        });
        
        sqlContent += values.join(',\n');
        sqlContent += ';\n';
    }
    
    sqlContent += `\n-- Verification queries (optional)
-- SELECT COUNT(*) as total_users FROM users;
-- SELECT username, fullname, role, status FROM users LIMIT 5;

-- To verify a password in your application:
-- const bcrypt = require('bcrypt');
-- const isValid = await bcrypt.compare('plaintext_password', hashed_password_from_db);
`;
    
    // Write to file
    fs.writeFileSync(OUTPUT_FILE, sqlContent, 'utf8');
    
    console.log(`\n📝 Generated SQL file with ${users.length} users`);
}

// Helper function to escape SQL strings
function escapeSQLString(str) {
    if (!str) return 'NULL';
    // Escape backslashes and single quotes
    const escaped = str.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    return `'${escaped}'`;
}

// Run the script
console.log('🚀 Starting password hashing process...\n');
processSQLFile();