/**
 * Script import users từ file CSV
 *
 * ⚙️ KHÔNG CẦN CẤU HÌNH GÌ THÊM!
 * Script sử dụng Ethereal Email (tích hợp sẵn của Nodemailer) để tự tạo hòm thư ảo.
 * Bạn chỉ việc click trực tiếp vào link được in ra màn hình để xem nội dung email!
 */

const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

const userModel = require('./schemas/users');
const roleModel = require('./schemas/roles');

// =====================================================================
const MONGO_URI = 'mongodb://localhost:27017/NNPTUD-S4';
const FROM_EMAIL = '"Hệ thống NNPTUD-S4" <noreply@nnptud-s4.com>';
// =====================================================================

function generatePassword(length = 16) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let password = '';
  for (let i = 0; i < length; i++) {
    password += chars[Math.floor(Math.random() * chars.length)];
  }
  return password;
}

function readCSV(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.trim().split('\n');
  const headers = lines[0].split(',').map(h => h.trim().replace(/\r/g, ''));

  return lines.slice(1).map(line => {
    const values = line.split(',').map(v => v.trim().replace(/\r/g, ''));
    const obj = {};
    headers.forEach((h, i) => { obj[h] = values[i]; });
    return obj;
  });
}

async function sendWelcomeEmail(transporter, { email, username, password }) {
  return transporter.sendMail({
    from: FROM_EMAIL,
    to: email,
    subject: '🎉 Tài khoản của bạn đã được tạo',
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #ccc;border-radius:10px;">
        <h2 style="color:#2c3e50;">Chào mừng đến với hệ thống!</h2>
        <p>Xin chào <strong>${username}</strong>,</p>
        <p>Tài khoản của bạn đã được khởi tạo thành công.</p>
        <div style="background:#f4f8ff;padding:16px;border-radius:6px;margin: 20px 0;">
          <p><strong>Username:</strong> ${username}</p>
          <p><strong>Email:</strong> ${email}</p>
          <p><strong>Mật khẩu:</strong> <code>${password}</code></p>
        </div>
        <p style="color:red;font-size:14px;">Vui lòng đổi mật khẩu sau lần đăng nhập đầu tiên!</p>
      </div>
    `
  });
}

async function main() {
  console.log('🚀 Bắt đầu import users...\n');
  
  // Kết nối DB
  await mongoose.connect(MONGO_URI);
  console.log('✅ Đã kết nối MongoDB');

  let userRole = await roleModel.findOne({ name: 'user' });
  if (!userRole) {
    userRole = await roleModel.create({ name: 'user', description: 'Regular user' });
  }

  // KHÔNG DÙNG Mailtrap nữa -> tự sinh Ethereal account
  console.log('⏳ Đang khởi tạo hòm thư ảo Ethereal để không cần mật khẩu...');
  let testAccount = await nodemailer.createTestAccount();
  const transporter = nodemailer.createTransport({
    host: "smtp.ethereal.email",
    port: 587,
    secure: false,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
  });
  console.log('✅ Hòm thư ảo đã sẵn sàng!\n');

  // Đọc dữ liệu
  const csvPath = path.join(__dirname, 'data', 'users.csv');
  const usersData = readCSV(csvPath);
  console.log(`📋 Sẽ xử lý ${usersData.length} users...\n`);

  let count = 0;
  for (const { username, email } of usersData) {
    try {
      if(!username || !email) continue;
      
      const rawPassword = generatePassword(16);
      const existing = await userModel.findOne({ $or: [{ username }, { email }] });

      if (existing) {
        existing.password = rawPassword;
        await existing.save();
        const info = await sendWelcomeEmail(transporter, { email, username, password: rawPassword });
        console.log(`🔄 Đã reset mật khẩu cho: ${username} (${email})`);
        console.log(`   👉 Xem email tại DÂY: ${nodemailer.getTestMessageUrl(info)}\n`);
      } else {
        const newUser = new userModel({
          username, email, password: rawPassword, role: userRole._id, status: true, loginCount: 0
        });
        await newUser.save();
        const info = await sendWelcomeEmail(transporter, { email, username, password: rawPassword });
        console.log(`✅ Đã tạo mới user: ${username} (${email})`);
        console.log(`   👉 Xem email tại DÂY: ${nodemailer.getTestMessageUrl(info)}\n`);
      }
      count++;
    } catch (err) {
      console.log(`❌ Lỗi [${username}]: ${err.message}`);
    }
  }

  console.log(`\n🔌 Đã xử lý xong toàn bộ ${count} users. Hoàn tất!`);
  await mongoose.disconnect();
}

main().catch(async err => {
  console.error('💥 Lỗi:', err);
  await mongoose.disconnect();
  process.exit(1);
});
