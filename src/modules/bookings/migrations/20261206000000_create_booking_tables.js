exports.up = async function (knex) {
  await knex.schema.createTable('bookings', (table) => {
    table.increments('id');
    table.string('code', 24).notNullable().unique();
    table.integer('trip_id').notNullable().references('trips.id');
    table.integer('user_id').references('users.id').onDelete('SET NULL').index();
    table.string('guest_session_hash', 64);
    table.enum('status', ['pending', 'expired', 'paid', 'cancelled']).notNullable();
    table.timestamp('hold_expires_at', { useTz: true }).notNullable();
    table.string('trip_name', 255).notNullable();
    table.timestamp('departure_time', { useTz: true }).notNullable();
    table.decimal('total_amount', 12, 0).notNullable();
    table.string('contact_name', 120);
    table.string('contact_email', 254);
    table.string('contact_phone', 24);
    table.integer('pickup_stop_id').references('trip_stops.id').onDelete('SET NULL');
    table.integer('dropoff_stop_id').references('trip_stops.id').onDelete('SET NULL');
    table.string('pickup_name', 255);
    table.string('dropoff_name', 255);
    table.timestamp('cancelled_at', { useTz: true });
    table.timestamps(true, true);
    table.index(['trip_id', 'status', 'hold_expires_at']);
  });

  await knex.schema.createTable('booking_seats', (table) => {
    table.increments('id');
    table.integer('booking_id').notNullable().references('bookings.id').onDelete('CASCADE');
    table.string('seat_code', 50).notNullable();
    table.string('passenger_name', 120);
    table.integer('unit_price').notNullable();
    table.unique(['booking_id', 'seat_code']);
  });

  await knex.schema.createTable('booking_payments', (table) => {
    table.increments('id');
    table.integer('booking_id').notNullable().references('bookings.id').onDelete('CASCADE');
    table.enum('kind', ['charge', 'refund']).notNullable();
    table.decimal('amount', 12, 0).notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.unique(['booking_id', 'kind']);
  });
};

exports.down = async function (knex) {
  await knex.schema.dropTable('booking_payments');
  await knex.schema.dropTable('booking_seats');
  await knex.schema.dropTable('bookings');
};
