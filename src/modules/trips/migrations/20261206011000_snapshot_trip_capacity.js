exports.up = async function (knex) {
  await knex.schema.alterTable('trips', (table) => {
    table.integer('seat_capacity_at_publish');
  });
  await knex.raw(`
    UPDATE trips t SET seat_capacity_at_publish = c.capacity
    FROM buses b JOIN seat_layouts sl ON sl.id = b.seat_layout_id
    CROSS JOIN LATERAL (
      SELECT count(*)::integer AS capacity
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(sl.layout_data::jsonb) = 'array' THEN sl.layout_data::jsonb ELSE '[]'::jsonb END
      ) AS seat
      WHERE seat->>'code' IS NOT NULL AND seat->'isActive' IS DISTINCT FROM 'false'::jsonb
    ) c
    WHERE t.bus_id = b.id AND t.status IN ('active', 'departed', 'completed') AND c.capacity > 0
  `);
};

exports.down = (knex) =>
  knex.schema.alterTable('trips', (table) => table.dropColumn('seat_capacity_at_publish'));
