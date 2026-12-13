const User = require('../users/users.model');
const { hashPassword, generateToken } = require('../utils/password');
const { isValidEmailFormat, hasValidMailDomain, sendVerificationEmail } = require('../utils/email');
const logger = require('../../../utils/logger');

function renderWithFlash(res, view, type, message, data = {}) {
  const existing = Array.isArray(res.locals.flashMessages) ? res.locals.flashMessages : [];
  return res.render(view, {
    ...data,
    flashMessages: [...existing, { type, message }],
  });
}

module.exports = {
  showRegisterForm(req, res) {
    res.render('auth/register/register', {
      title: 'Đăng ký tài khoản',
      values: {},
    });
  },

  async handleRegister(req, res) {
    const rawFullName = req.body.fullName || '';
    const rawEmail = req.body.email || '';
    const rawPhone = req.body.phone || '';
    const { password, confirmPassword } = req.body;

    const fullName = rawFullName.trim();
    const email = rawEmail.trim().toLowerCase();
    const phone = rawPhone.trim();
    const values = { fullName, email, phone };

    if (!fullName || !email || !password || !confirmPassword) {
      return renderWithFlash(
        res,
        'auth/register/register',
        'danger',
        'Vui lòng điền đầy đủ các trường thông tin bắt buộc.',
        {
          title: 'Đăng ký tài khoản',
          values,
        },
      );
    }

    if (!isValidEmailFormat(email)) {
      return renderWithFlash(
        res,
        'auth/register/register',
        'danger',
        'Địa chỉ email không đúng định dạng.',
        {
          title: 'Đăng ký tài khoản',
          values,
        },
      );
    }

    if (password.length < 6) {
      return renderWithFlash(
        res,
        'auth/register/register',
        'danger',
        'Mật khẩu phải có ít nhất 6 ký tự.',
        {
          title: 'Đăng ký tài khoản',
          values,
        },
      );
    }

    if (password !== confirmPassword) {
      return renderWithFlash(
        res,
        'auth/register/register',
        'danger',
        'Mật khẩu xác nhận không khớp.',
        {
          title: 'Đăng ký tài khoản',
          values,
        },
      );
    }

    const domainCheck = await hasValidMailDomain(email);
    if (!domainCheck.valid) {
      return renderWithFlash(res, 'auth/register/register', 'danger', domainCheck.reason, {
        title: 'Đăng ký tài khoản',
        values,
      });
    }

    const existingUser = await User.findByEmail(email);
    if (existingUser) {
      if (!existingUser.email_verified_at) {
        return renderWithFlash(
          res,
          'auth/login/login',
          'warning',
          'Email này đã được đăng ký nhưng chưa xác thực. Vui lòng kiểm tra hộp thư hoặc gửi lại liên kết xác thực tại trang Đăng nhập.',
          {
            title: 'Đăng nhập',
            values: { email },
            unverifiedEmail: email,
          },
        );
      }

      return renderWithFlash(
        res,
        'auth/register/register',
        'danger',
        'Email này đã được đăng ký trong hệ thống.',
        {
          title: 'Đăng ký tài khoản',
          values,
        },
      );
    }

    const verificationToken = generateToken(32);
    const passwordHash = hashPassword(password);

    const createdUser = await User.create({
      full_name: fullName,
      email,
      phone: phone || null,
      password_hash: passwordHash,
      role: 'customer',
      is_active: true,
      email_verification_token: verificationToken,
      email_verified_at: null,
    });

    try {
      await sendVerificationEmail({
        to: email,
        fullName,
        token: verificationToken,
      });
    } catch (err) {
      logger.error(`Lỗi khi gửi email xác thực tới ${email}: ${err.message}`);
      try {
        await User.deleteById(createdUser.id);
      } catch (deleteErr) {
        logger.error(
          `Không thể hoàn tác tài khoản ${createdUser.id} sau khi gửi email thất bại: ${deleteErr.message}`,
        );
      }
      return renderWithFlash(
        res,
        'auth/register/register',
        'danger',
        'Không thể gửi email xác thực đến địa chỉ này. Vui lòng kiểm tra lại email thật và cấu hình gửi email rồi thử đăng ký lại.',
        {
          title: 'Đăng ký tài khoản',
          values,
        },
      );
    }

    return res.render('auth/register/verify-notice', {
      title: 'Xác thực email',
      email,
    });
  },

  async resendVerification(req, res) {
    const email = (req.body.email || '').trim().toLowerCase();

    if (!isValidEmailFormat(email)) {
      req.flash('danger', 'Địa chỉ email không đúng định dạng.');
      return res.redirect('/auth/login');
    }

    const user = await User.findByEmail(email);
    if (!user || !user.is_active) {
      req.flash(
        'info',
        'Nếu địa chỉ email tồn tại và chưa được xác thực, liên kết xác thực mới đã được gửi đến hộp thư của bạn.',
      );
      return res.redirect('/auth/login');
    }

    if (user.email_verified_at) {
      req.flash('info', 'Tài khoản này đã được xác thực email. Bạn có thể đăng nhập ngay.');
      return res.redirect('/auth/login');
    }

    const domainCheck = await hasValidMailDomain(user.email);
    if (!domainCheck.valid) {
      req.flash('danger', domainCheck.reason);
      return res.redirect('/auth/login');
    }

    const verificationToken = generateToken(32);
    await User.update(user.id, {
      email_verification_token: verificationToken,
    });

    try {
      await sendVerificationEmail({
        to: user.email,
        fullName: user.full_name,
        token: verificationToken,
      });
    } catch (err) {
      logger.error(`Lỗi khi gửi lại email xác thực tới ${user.email}: ${err.message}`);
      req.flash(
        'danger',
        'Không thể gửi lại email xác thực lúc này. Vui lòng kiểm tra cấu hình gửi email và thử lại sau.',
      );
      return res.redirect('/auth/login');
    }

    return renderWithFlash(
      res,
      'auth/register/verify-notice',
      'success',
      'Đã gửi lại liên kết xác thực. Vui lòng kiểm tra hộp thư của bạn.',
      {
        title: 'Xác thực email',
        email: user.email,
      },
    );
  },

  async verifyEmail(req, res) {
    const { token } = req.query;
    if (!token) {
      req.flash('danger', 'Mã xác thực không hợp lệ.');
      return res.redirect('/auth/login');
    }

    const user = await User.findByVerificationToken(token);
    if (!user) {
      req.flash('danger', 'Liên kết xác thực không hợp lệ hoặc đã được sử dụng.');
      return res.redirect('/auth/login');
    }

    await User.update(user.id, {
      email_verified_at: new Date(),
      email_verification_token: null,
    });

    req.flash('success', 'Xác thực email thành công! Bạn có thể đăng nhập ngay bây giờ.');
    return res.redirect('/auth/login');
  },
};
