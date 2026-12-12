require("dotenv").config();
const bcrypt = require("bcryptjs");

async function testLogin() {
    const password = "admin123"; // Ganti dengan password yang kamu pakai
    const hash = process.env.ADMIN_PASSWORD_HASH;
    
    if (!hash) {
        console.log("ERROR: Hash tidak ditemukan di .env");
        return;
    }

    const match = await bcrypt.compare(password, hash);
    console.log("Password Cocok?", match);
}

testLogin();