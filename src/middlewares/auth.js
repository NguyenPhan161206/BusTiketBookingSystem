const createError = require('http-errors');
const User = require('../modules/auth/users/users.model');
const { fail } = require('../utils/apiResponse');

/**
 * Kiểm tra xem request có phải yêu cầu JSON/AJAX hay không.
 */
function isApiOrAjaxRequest(req) {
  return (
    req.xhr ||
    req.path.startsWith('/api') ||
    (req.headers.accept && req.headers.accept.includes('application/json'))
  );
}

/**
 * Đồng bộ quyền trong session trước khi xử lý các route của module.
 */
async function refreshSessionUser(req, res, next) {
  const sessionUser = req.session?.user;
  if (!sessionUser) return next();

  const user = await User.findById(sessionUser.id);
  if (!user?.is_active || !user.email_verified_at) {
    delete req.session.user;
    delete req.session.returnTo;
    res.locals.currentUser = null;
    return next();
  }

  sessionUser.fullName = user.full_name;
  sessionUser.email = user.email;
  sessionUser.role = user.role;
  sessionUser.emailVerified = true;
  res.locals.currentUser = sessionUser;
  return next();
}

/**
 * Middleware bắt buộc phải đăng nhập và đã xác thực email.
 */
function requireAuth(req, res, next) {
  if (req.session && req.session.user) {
    if (req.session.user.emailVerified === false) {
      if (isApiOrAjaxRequest(req)) {
        return fail(res, 'Vui lòng xác thực email trước khi tiếp tục', 403);
      }
      req.flash('warning', 'Vui lòng xác thực email trước khi tiếp tục.');
      return req.session.destroy(() => {
        res.clearCookie('bts.sid');
        return res.redirect('/auth/login');
      });
    }
    return next();
  }

  if (isApiOrAjaxRequest(req)) {
    return fail(res, 'Vui lòng đăng nhập để tiếp tục', 401);
  }

  if (req.session && req.method === 'GET') {
    req.session.returnTo = req.originalUrl;
  }
  req.flash('warning', 'Vui lòng đăng nhập để tiếp tục');
  return res.redirect('/auth/login');
}

/**
 * Middleware bắt buộc vai trò người dùng (vd: 'admin', 'staff').
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      if (isApiOrAjaxRequest(req)) {
        return fail(res, 'Vui lòng đăng nhập để tiếp tục', 401);
      }
      if (req.session) {
        req.session.returnTo = req.originalUrl;
      }
      req.flash('warning', 'Vui lòng đăng nhập để tiếp tục');
      return res.redirect('/auth/login');
    }

    if (req.session.user.emailVerified === false) {
      if (isApiOrAjaxRequest(req)) {
        return fail(res, 'Vui lòng xác thực email trước khi tiếp tục', 403);
      }
      return req.session.destroy(() => {
        res.clearCookie('bts.sid');
        return res.redirect('/auth/login');
      });
    }

    if (!roles.includes(req.session.user.role)) {
      if (isApiOrAjaxRequest(req)) {
        return fail(res, 'Bạn không có quyền truy cập chức năng này', 403);
      }
      return next(createError(403, 'Bạn không có quyền truy cập chức năng này'));
    }

    return next();
  };
}

/**
 * Middleware điều hướng người dùng đã đăng nhập (tránh truy cập lại trang login/register).
 */
function redirectIfAuth(req, res, next) {
  if (req.session && req.session.user) {
    if (req.session.user.role === 'admin') {
      return res.redirect('/admin');
    }
    if (req.session.user.role === 'staff') return res.redirect('/staff');
    return res.redirect('/');
  }
  return next();
}

module.exports = {
  refreshSessionUser,
  requireAuth,
  requireRole,
  redirectIfAuth,
};
