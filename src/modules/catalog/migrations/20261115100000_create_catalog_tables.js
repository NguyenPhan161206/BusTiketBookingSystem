/**
 * Migration tạo các bảng dữ liệu cho Module Catalog (Thành viên 2)
 * Bao gồm:
 * 1. stations: Bến xe
 * 2. station_points: Điểm đón/trả
 * 3. routes: Tuyến xe
 * 4. seat_layouts: Sơ đồ ghế
 * 5. buses: Xe khách
 * 6. news: Tin tức & khuyến mãi
 * 7. faqs: Câu hỏi thường gặp & chính sách
 */

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  // 1. Bến xe (stations)
  await knex.schema.createTable('stations', (table) => {
    table.increments('id').primary();
    table.string('code', 30).notNullable().unique(); // vd: BX-MIENDONG, BX-MYDINH
    table.string('name', 255).notNullable(); // Bến xe Miền Đông Mới
    table.string('province', 100).notNullable(); // TP. Hồ Chí Minh
    table.string('address', 255).notNullable();
    table.string('phone', 20);
    table.string('status', 20).notNullable().defaultTo('active'); // active, inactive
    table.timestamps(true, true);
  });

  // 2. Điểm đón / trả (station_points)
  await knex.schema.createTable('station_points', (table) => {
    table.increments('id').primary();
    table
      .integer('station_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('stations')
      .onDelete('CASCADE');
    table.string('name', 255).notNullable(); // Văn phòng Quận 1, Cổng 2 Bến xe
    table.string('address', 255).notNullable();
    table.string('point_type', 20).notNullable().defaultTo('both'); // pickup, dropoff, both
    table.string('status', 20).notNullable().defaultTo('active');
    table.timestamps(true, true);
  });

  // 3. Tuyến xe (routes)
  await knex.schema.createTable('routes', (table) => {
    table.increments('id').primary();
    table.string('name', 255).notNullable(); // Sài Gòn - Đà Lạt
    table
      .integer('origin_station_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('stations')
      .onDelete('RESTRICT');
    table
      .integer('destination_station_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('stations')
      .onDelete('RESTRICT');
    table.integer('distance_km').unsigned().defaultTo(0); // Khoảng cách km
    table.integer('duration_minutes').unsigned().defaultTo(0); // Thời gian hành trình (phút)
    table.integer('base_price').unsigned().notNullable().defaultTo(0); // Giá sàn tham khảo (VND)
    table.string('status', 20).notNullable().defaultTo('active'); // active, inactive
    table.timestamps(true, true);
  });

  // 4. Sơ đồ ghế (seat_layouts)
  await knex.schema.createTable('seat_layouts', (table) => {
    table.increments('id').primary();
    table.string('name', 100).notNullable(); // vd: Giường nằm 36 chỗ, Limousine 22 phòng
    table.string('seat_type', 50).notNullable().defaultTo('sleeper'); // sleeper, seat, limousine
    table.integer('total_seats').unsigned().notNullable(); // 36
    table.integer('total_floors').unsigned().notNullable().defaultTo(1); // 1 hoặc 2 tầng
    table.jsonb('layout_data').notNullable(); // Ma trận ghế [{ code: 'A01', floor: 1, row: 1, col: 1, type: 'standard' }]
    table.timestamps(true, true);
  });

  // 5. Xe khách (buses)
  await knex.schema.createTable('buses', (table) => {
    table.increments('id').primary();
    table.string('plate_number', 20).notNullable().unique(); // vd: 51B-123.45
    table.string('name', 100); // Xe VIP 01
    table.string('bus_type', 50).notNullable().defaultTo('sleeper'); // sleeper, seat, limousine
    table
      .integer('seat_layout_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('seat_layouts')
      .onDelete('RESTRICT');
    table.jsonb('amenities').defaultTo('["wifi", "air_conditioner", "water"]'); // Tiện ích
    table.string('status', 20).notNullable().defaultTo('active'); // active, maintenance, retired
    table.timestamps(true, true);
  });

  // 6. Tin tức & Khuyến mãi (news)
  await knex.schema.createTable('news', (table) => {
    table.increments('id').primary();
    table.string('title', 255).notNullable();
    table.string('slug', 255).notNullable().unique();
    table.text('summary');
    table.text('content').notNullable();
    table.string('thumbnail', 255);
    table.string('category', 50).notNullable().defaultTo('news'); // news, promotion
    table.string('status', 20).notNullable().defaultTo('published'); // draft, published, archived
    table.timestamp('published_at').defaultTo(knex.fn.now());
    table.timestamps(true, true);
  });

  // 7. Câu hỏi thường gặp & Chính sách (faqs)
  await knex.schema.createTable('faqs', (table) => {
    table.increments('id').primary();
    table.string('question', 500).notNullable();
    table.text('answer').notNullable();
    table.string('category', 50).notNullable().defaultTo('general'); // general, booking, cancellation, payment, luggage
    table.integer('sort_order').notNullable().defaultTo(0);
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamps(true, true);
  });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  // Xóa theo thứ tự ngược lại để tránh lỗi khóa ngoại (Foreign key constraint)
  await knex.schema.dropTableIfExists('faqs');
  await knex.schema.dropTableIfExists('news');
  await knex.schema.dropTableIfExists('buses');
  await knex.schema.dropTableIfExists('seat_layouts');
  await knex.schema.dropTableIfExists('routes');
  await knex.schema.dropTableIfExists('station_points');
  await knex.schema.dropTableIfExists('stations');
};
