const createError = require('http-errors');
const User = require('../auth/users/users.model');
const { hashPassword } = require('../auth/utils/password');
const { authenticate, startSession } = require('../auth/login/login.service');
const { requireAuth, requireRole } = require('../../middlewares/auth');
const { ok, fail } = require('../../utils/apiResponse');
const { integer, string, boolean, choice, pagination, databaseError, invalid } = require('./input');

const roles = ['admin', 'staff', 'customer'];

function serialize(user) {
  const {
    id,
    email,
    full_name,
    phone,
    role,
    is_active,
    email_verified_at,
    created_at,
    updated_at,
  } = user;
  return {
    id,
    email,
    full_name,
    phone,
    role,
    is_active,
    email_verified_at,
    created_at,
    updated_at,
  };
}

async function findUser(rawId) {
  const user = await User.findById(integer(rawId, 'id'));
  if (!user) throw createError(404, 'Không tìm thấy người dùng.');
  return user;
}

function accountRoutes(router) {
  router.get('/api/auth/csrf', (req, res) => ok(res, { csrfToken: req.csrfToken() }));
  router.post('/api/auth/login', async (req, res) => {
    const email = string(req.body?.email, 'email', 254, true);
    const password = req.body?.password;
    if (typeof password !== 'string' || !password.length || password.length > 256) {
      invalid('password');
    }
    let user;
    try {
      user = await authenticate(email, password);
    } catch (error) {
      if (error.unverified) return fail(res, error.message, 403, { unverified: true });
      throw error;
    }
    const returnTo = req.session.returnTo;
    const csrfToken = await startSession(req, user);
    const redirectTo =
      user.role === 'staff' ? '/staff' : returnTo || (user.role === 'admin' ? '/admin' : '/');
    return ok(res, { user, csrfToken, redirectTo });
  });
  router.post('/api/auth/logout', requireAuth, async (req, res) => {
    await new Promise((resolve, reject) =>
      req.session.destroy((error) => (error ? reject(error) : resolve())),
    );
    res.clearCookie('bts.sid');
    return ok(res, null, 'Đã đăng xuất.');
  });

  const admin = requireRole('admin');
  router.get('/api/users', admin, async (req, res) => {
    const query = req.query;
    const { data, pagination: page } = await User.list({
      ...pagination(query),
      search: string(query.search, 'search', 120),
      role: choice(query.role, 'role', ['all', ...roles], 'all'),
      status: choice(query.status, 'status', ['all', 'active', 'inactive'], 'all'),
      sort: choice(query.sort, 'sort', ['newest', 'oldest', 'name'], 'newest'),
    });
    return ok(res, { items: data.map(serialize), pagination: page });
  });
  router.get('/api/users/:id', admin, async (req, res) =>
    ok(res, serialize(await findUser(req.params.id))),
  );
  router.post('/api/users', admin, async (req, res) => {
    const body = req.body || {};
    const email = string(body.email, 'email', 254, true).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) invalid('email');
    const password = body.password;
    if (typeof password !== 'string' || password.length < 6 || password.length > 256)
      invalid('password');
    const fullName = string(body.fullName ?? body.full_name, 'fullName', 120, true);
    try {
      const user = await User.create({
        email,
        full_name: fullName,
        phone: string(body.phone, 'phone', 32) || null,
        role: choice(body.role, 'role', roles, 'customer'),
        password_hash: hashPassword(password),
        is_active: true,
        email_verified_at: new Date(),
      });
      return ok(res, serialize(user), 'Đã tạo tài khoản.', 201);
    } catch (error) {
      databaseError(error);
    }
  });
  router.put('/api/users/:id', admin, async (req, res) => {
    const user = await findUser(req.params.id);
    const body = req.body || {};
    const role = choice(body.role, 'role', roles, user.role);
    const rawActive = body.isActive ?? body.is_active;
    const active = rawActive === undefined ? user.is_active : boolean(rawActive, 'isActive');
    if (user.id === req.session.user.id && (role !== user.role || !active)) {
      throw createError(409, 'Không thể tự hạ quyền hoặc vô hiệu hóa tài khoản.');
    }
    const name = body.fullName ?? body.full_name;
    const updated = await User.update(user.id, {
      full_name: name === undefined ? user.full_name : string(name, 'fullName', 120, true),
      phone: body.phone === undefined ? user.phone : string(body.phone, 'phone', 32) || null,
      role,
      is_active: active,
    });
    return ok(res, serialize(updated), 'Đã cập nhật tài khoản.');
  });
  router.delete('/api/users/:id', admin, async (req, res) => {
    const user = await findUser(req.params.id);
    if (user.id === req.session.user.id) {
      throw createError(409, 'Không thể tự vô hiệu hóa tài khoản.');
    }
    const updated = await User.update(user.id, { is_active: false });
    return ok(res, serialize(updated), 'Đã vô hiệu hóa tài khoản.');
  });
}

module.exports = accountRoutes;
