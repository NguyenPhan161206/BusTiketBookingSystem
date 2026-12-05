/**
 * Migration tạo các bảng cho Module Trips (Thành viên 3):
 * 1. trips: Lịch chạy các chuyến xe (gắn tuyến, xe, giờ chạy, giá vé, trạng thái vòng đời)
 * 2. trip_stops: Các điểm đón/trả cụ thể và giờ dự kiến cho từng chuyến
 */

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  await knex.schema.createTable('trips', (table) => {
    table.increments('id').primary();
    table
      .integer('route_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('routes')
      .onDelete('CASCADE')
      .index();
    table
      .integer('bus_id')
      .unsigned()
      .nullable()
      .references('id')
      .inTable('buses')
      .onDelete('SET NULL')
      .index();
    table.timestamp('departure_time', { useTz: true }).notNullable().index();
    table.timestamp('arrival_time', { useTz: true }).notNullable();
    table.integer('price').unsigned().notNullable();
    table.string('status', 20).notNullable().defaultTo('draft').index(); // draft | active | departed | completed | cancelled
    table.text('notes').nullable();
    table.timestamps(true, true);
  });

  await knex.schema.createTable('trip_stops', (table) => {
    table.increments('id').primary();
    table
      .integer('trip_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('trips')
      .onDelete('CASCADE')
      .index();
    table
      .integer('station_point_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('station_points')
      .onDelete('CASCADE');
    table.string('stop_type', 20).notNullable().defaultTo('pickup'); // pickup | dropoff | both
    table.integer('stop_order').unsigned().notNullable().defaultTo(1);
    table.timestamp('scheduled_time', { useTz: true }).nullable();
    table.string('note', 255).nullable();
    table.timestamps(true, true);

    table.unique(['trip_id', 'station_point_id', 'stop_type']);
  });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('trip_stops');
  await knex.schema.dropTableIfExists('trips');
};
