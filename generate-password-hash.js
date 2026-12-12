// generate-password-hash.js
// Run this once to generate a bcrypt hash for your admin password.
//
// Usage:
//   node generate-password-hash.js "yourStrongPassword"
//
// Copy the printed hash into your .env file as ADMIN_PASSWORD_HASH.

const bcrypt = require('bcryptjs');

const password = process.argv[2];

if (!password) {
  console.log('Usage: node generate-password-hash.js "yourStrongPassword"');
  process.exit(1);
}

const hash = bcrypt.hashSync(password, 10);

console.log('\nAdd this line to your backend/.env file:\n');
console.log(`ADMIN_PASSWORD_HASH=${hash}\n`);