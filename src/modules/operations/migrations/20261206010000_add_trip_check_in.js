const seatConstraint = 'booking_seats_booking_id_seat_code_unique';

exports.up = async function (knex) {
  await knex.schema.createTable('trip_staff', (table) => {
    table.integer('trip_id').references('trips.id').onDelete('CASCADE').notNullable();
    table.integer('user_id').references('users.id').onDelete('CASCADE').notNullable();
    table.primary(['trip_id', 'user_id']);
    table.index('user_id');
  });

  await knex.schema.alterTable('booking_seats', (table) => {
    table.timestamp('checked_in_at', { useTz: true });
    table.integer('checked_in_by').references('users.id').onDelete('SET NULL');
    table.dropUnique(['booking_id', 'seat_code'], seatConstraint);
  });
  await knex.raw(
    'ALTER TABLE booking_seats ADD CONSTRAINT ?? UNIQUE (booking_id, seat_code) DEFERRABLE INITIALLY IMMEDIATE',
    [seatConstraint],
  );

  await knex.schema.createTable('booking_seat_changes', (table) => {
    table.increments('id');
    table
      .integer('booking_seat_id')
      .references('booking_seats.id')
      .onDelete('CASCADE')
      .notNullable()
      .index();
    table.integer('changed_by').references('users.id').onDelete('SET NULL');
    table.string('from_code', 50).notNullable();
    table.string('to_code', 50).notNullable();
    table.timestamp('changed_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
};

exports.down = async function (knex) {
  await knex.schema.dropTable('booking_seat_changes');
  await knex.schema.alterTable('booking_seats', (table) => {
    table.dropUnique(['booking_id', 'seat_code'], seatConstraint);
    table.dropColumns('checked_in_at', 'checked_in_by');
  });
  await knex.schema.alterTable('booking_seats', (table) => {
    table.unique(['booking_id', 'seat_code'], seatConstraint);
  });
  await knex.schema.dropTable('trip_staff');
};
