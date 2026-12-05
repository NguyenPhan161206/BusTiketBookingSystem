exports.seed = async function (knex) {
  if ((await knex.schema.hasTable('bookings')) && (await knex('bookings').first('id'))) {
    throw new Error('Đã có lịch sử đặt vé. Chỉ nạp lại seed trên cơ sở dữ liệu demo trống.');
  }
};
