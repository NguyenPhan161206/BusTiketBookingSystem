/**
 * Mỗi tài khoản có đúng một trong ba vai trò của hệ thống.
 * PostgreSQL kiểm tra dữ liệu hiện có khi thêm ràng buộc; migration sẽ thất bại
 * nếu có vai trò ngoài danh sách, không tự thay đổi tài khoản của người dùng.
 */
exports.up = async function (knex) {
  await knex.raw(`
    ALTER TABLE users
    ADD CONSTRAINT users_role_allowed_check
    CHECK (role IN ('admin', 'staff', 'customer'))
  `);
};

exports.down = async function (knex) {
  await knex.raw('ALTER TABLE users DROP CONSTRAINT users_role_allowed_check');
};
