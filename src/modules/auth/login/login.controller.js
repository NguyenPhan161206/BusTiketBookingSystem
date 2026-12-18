const { authenticate, startSession } = require('./login.service');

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
    if (typeof email !== 'string' || !email || typeof password !== 'string' || !password) {
      req.flash('danger', 'Vui lòng nhập đầy đủ email và mật khẩu.');
      return res.render('auth/login/login', { title: 'Đăng nhập', values });
    }

    let user;
    try {
      user = await authenticate(email, password);
    } catch (error) {
      if (![401, 403].includes(error.status)) throw error;
      req.flash(error.unverified ? 'warning' : 'danger', error.message);
      return res.render('auth/login/login', {
        title: 'Đăng nhập',
        values,
        unverifiedEmail: error.unverified ? email : undefined,
      });
    }

    const returnTo = req.session.returnTo;
    try {
      await startSession(req, user);
    } catch {
      req.flash('danger', 'Đã xảy ra lỗi khi tạo phiên đăng nhập.');
      return res.redirect('/auth/login');
    }
    req.flash('success', `Chào mừng trở lại, ${user.fullName}!`);
    if (user.role === 'staff') return res.redirect('/staff');
    return res.redirect(returnTo || (user.role === 'admin' ? '/admin' : '/'));
  },

  handleLogout(req, res, next) {
    req.session.destroy((error) => {
      if (error) return next(error);
      res.clearCookie('bts.sid');
      res.redirect('/');
    });
  },
};
