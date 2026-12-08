exports.up = async function (knex) {
  await knex.schema.alterTable('booking_seats', (table) => {
    table.string('ticket_token', 32).unique();
  });
  await knex.schema.createTable('ticket_emails', (table) => {
    table.increments('id');
    table.integer('booking_id').notNullable().references('bookings.id').onDelete('CASCADE');
    table.string('delivery_key', 32);
    table.unique(['booking_id', 'delivery_key']);
    table.string('status', 12).notNullable().defaultTo('pending');
    table.integer('attempts').notNullable().defaultTo(0);
    table.string('claim_token', 32);
    table.timestamp('claimed_until', { useTz: true });
    table.timestamp('available_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('sent_at', { useTz: true });
    table.timestamps(true, true);
    table.index(['status', 'available_at']);
  });
};

exports.down = async function (knex) {
  await knex.schema.dropTable('ticket_emails');
  await knex.schema.alterTable('booking_seats', (table) => table.dropColumn('ticket_token'));
};
