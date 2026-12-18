const createError = require('http-errors');
const User = require('../users/users.model');
const { verifyPassword } = require('../utils/password');

async function authenticate(email, password) {
  const user = await User.findByEmail(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw createError(401, 'Email hoặc mật khẩu không chính xác.');
  }
  if (!user.is_active) {
    throw createError(403, 'Tài khoản của bạn đã bị vô hiệu hóa hoặc tạm khóa.');
  }
  if (!user.email_verified_at) {
    throw createError(403, 'Tài khoản của bạn chưa được xác thực email.', { unverified: true });
  }
  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    role: user.role,
    emailVerified: true,
  };
}

async function startSession(req, user) {
  await new Promise((resolve, reject) =>
    req.session.regenerate((error) => (error ? reject(error) : resolve())),
  );
  req.session.user = user;
  return req.csrfToken(true);
}

module.exports = { authenticate, startSession };
