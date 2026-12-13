const User = require('../users/users.model');
const { verifyPassword } = require('../utils/password');

function renderWithFlash(res, view, type, message, data = {}) {
  const existing = Array.isArray(res.locals.flashMessages) ? res.locals.flashMessages : [];
  return res.render(view, {
    ...data,
    flashMessages: [...existing, { type, message }],
  });
}

module.exports = {
  showLoginForm(req, res) {
    res.render('auth/login/login', {
      title: 'Đăng nhập',
      values: {},
    });
  },

  async handleLogin(req, res) {
    const { email, password } = req.body;
    const values = { email };

    if (!email || !password) {
      return renderWithFlash(
        res,
        'auth/login/login',
        'danger',
        'Vui lòng nhập đầy đủ email và mật khẩu.',
        {
          title: 'Đăng nhập',
          values,
        },
      );
    }

    const user = await User.findByEmail(email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return renderWithFlash(
        res,
        'auth/login/login',
        'danger',
        'Email hoặc mật khẩu không chính xác.',
        {
          title: 'Đăng nhập',
          values,
        },
      );
    }

    if (!user.is_active) {
      return renderWithFlash(
        res,
        'auth/login/login',
        'danger',
        'Tài khoản của bạn đã bị vô hiệu hóa hoặc tạm khóa. Vui lòng liên hệ quản trị viên.',
        {
          title: 'Đăng nhập',
          values,
        },
      );
    }

    if (!user.email_verified_at) {
      return renderWithFlash(
        res,
        'auth/login/login',
        'warning',
        'Tài khoản của bạn chưa được xác thực email. Vui lòng kiểm tra hộp thư và nhấn liên kết xác thực trước khi đăng nhập.',
        {
          title: 'Đăng nhập',
          values,
          unverifiedEmail: user.email,
        },
      );
    }

    const returnTo = req.session.returnTo;

    return req.session.regenerate((err) => {
      if (err) {
        req.flash('danger', 'Đã xảy ra lỗi khi tạo phiên đăng nhập.');
        return res.redirect('/auth/login');
      }

      req.session.user = {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        role: user.role,
        emailVerified: true,
      };

      if (typeof req.csrfToken === 'function') {
        req.csrfToken(true);
      }

      req.flash('success', `Chào mừng trở lại, ${user.full_name}!`);

      if (user.role === 'staff') {
        return res.redirect('/staff');
      }

      if (returnTo) {
        return res.redirect(returnTo);
      }

      if (user.role === 'admin') {
        return res.redirect('/admin');
      }

      return res.redirect('/');
    });
  },

  handleLogout(req, res) {
    req.session.destroy(() => {
      res.clearCookie('bts.sid');
      res.redirect('/');
    });
  },
};
