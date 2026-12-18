exports.up = async function (knex) {
  await knex.raw(`
    CREATE FUNCTION fn_report_revenue(p_start timestamptz, p_end timestamptz, p_route integer DEFAULT NULL)
    RETURNS TABLE(day text, route_id integer, collected numeric, refunded numeric, sold numeric)
    LANGUAGE sql STABLE AS $$
      SELECT to_char(p.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD'), t.route_id,
        SUM(CASE WHEN p.kind = 'charge' THEN p.amount ELSE 0 END),
        SUM(CASE WHEN p.kind = 'refund' THEN p.amount ELSE 0 END),
        SUM(CASE WHEN p.kind = 'charge' THEN (SELECT count(*) FROM booking_seats s WHERE s.booking_id = b.id) ELSE 0 END)
      FROM booking_payments p JOIN bookings b ON b.id = p.booking_id JOIN trips t ON t.id = b.trip_id
      WHERE p.created_at >= p_start AND p.created_at < p_end AND (p_route IS NULL OR t.route_id = p_route)
      GROUP BY 1, t.route_id
    $$;

    CREATE FUNCTION fn_report_customers(p_start timestamptz, p_end timestamptz, p_route integer, p_limit integer)
    RETURNS TABLE(id integer, full_name varchar, orders bigint, seats numeric, net numeric)
    LANGUAGE sql STABLE AS $$
      WITH payments AS (
        SELECT payment.booking_id, SUM(CASE WHEN kind = 'charge' THEN amount ELSE -amount END) AS net,
          BOOL_OR(kind = 'charge') AS purchased
        FROM booking_payments payment WHERE payment.created_at >= p_start AND payment.created_at < p_end
        GROUP BY payment.booking_id
      ), seats AS (SELECT booking_id, count(*) AS seat_count FROM booking_seats GROUP BY booking_id)
      SELECT customer.id, customer.full_name, COUNT(*) FILTER (WHERE payments.purchased),
        COALESCE(SUM(seats.seat_count) FILTER (WHERE payments.purchased), 0), SUM(payments.net)
      FROM bookings booking JOIN users customer ON customer.id = booking.user_id
        JOIN trips trip ON trip.id = booking.trip_id JOIN payments ON payments.booking_id = booking.id
        LEFT JOIN seats ON seats.booking_id = booking.id
      WHERE p_route IS NULL OR trip.route_id = p_route
      GROUP BY customer.id, customer.full_name ORDER BY SUM(payments.net) DESC, customer.id LIMIT p_limit
    $$;

    CREATE FUNCTION fn_booking_status_timestamp() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.status IS DISTINCT FROM OLD.status AND NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
        NEW.updated_at := clock_timestamp();
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER trg_booking_status_timestamp BEFORE UPDATE OF status ON bookings
      FOR EACH ROW EXECUTE FUNCTION fn_booking_status_timestamp();
  `);
};

exports.down = async function (knex) {
  await knex.raw(`
    DROP TRIGGER IF EXISTS trg_booking_status_timestamp ON bookings;
    DROP FUNCTION IF EXISTS fn_booking_status_timestamp();
    DROP FUNCTION IF EXISTS fn_report_customers(timestamptz, timestamptz, integer, integer);
    DROP FUNCTION IF EXISTS fn_report_revenue(timestamptz, timestamptz, integer);
  `);
};
