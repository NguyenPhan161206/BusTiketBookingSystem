\set ON_ERROR_STOP on
DO $$
DECLARE d int; r int;
BEGIN
 FOR r IN SELECT unnest(ARRAY[NULL::integer,1,2,999]) LOOP
 FOR d IN SELECT unnest(ARRAY[1,365,3000]) LOOP
  IF EXISTS (WITH original AS (
   SELECT to_char(p.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY-MM-DD') AS "day",t.route_id,
    SUM(CASE WHEN p.kind='charge' THEN p.amount ELSE 0 END) collected,
    SUM(CASE WHEN p.kind='refund' THEN p.amount ELSE 0 END) refunded,
    SUM(CASE WHEN p.kind='charge' THEN (SELECT count(*) FROM booking_seats s WHERE s.booking_id=b.id) ELSE 0 END) sold
   FROM booking_payments p JOIN bookings b ON b.id=p.booking_id JOIN trips t ON t.id=b.trip_id
   WHERE p.created_at >= now()-make_interval(days=>d) AND p.created_at < now()+interval '1 day' AND (r IS NULL OR t.route_id=r) GROUP BY 1,t.route_id),
   fresh AS (SELECT * FROM fn_report_revenue(now()-make_interval(days=>d),now()+interval '1 day',r))
   SELECT * FROM ((SELECT * FROM original EXCEPT SELECT * FROM fresh) UNION ALL (SELECT * FROM fresh EXCEPT SELECT * FROM original)) delta) THEN RAISE EXCEPTION 'Revenue mismatch route %, days %',r,d; END IF;
  IF EXISTS (WITH payments AS (SELECT booking_id,SUM(CASE WHEN kind='charge' THEN amount ELSE -amount END) net,BOOL_OR(kind='charge') purchased FROM booking_payments WHERE created_at>=now()-make_interval(days=>d) AND created_at<now()+interval '1 day' GROUP BY booking_id), seats AS (SELECT booking_id,count(*) seat_count FROM booking_seats GROUP BY booking_id), original AS (SELECT u.id,u.full_name,count(*) FILTER (WHERE p.purchased) orders,coalesce(sum(s.seat_count) FILTER (WHERE p.purchased),0) seats,sum(p.net) net FROM bookings b JOIN users u ON u.id=b.user_id JOIN trips t ON t.id=b.trip_id JOIN payments p ON p.booking_id=b.id LEFT JOIN seats s ON s.booking_id=b.id WHERE (r IS NULL OR t.route_id=r) GROUP BY u.id,u.full_name ORDER BY net DESC,u.id LIMIT 100), fresh AS (SELECT * FROM fn_report_customers(now()-make_interval(days=>d),now()+interval '1 day',r,100)) SELECT * FROM ((SELECT * FROM original EXCEPT SELECT * FROM fresh) UNION ALL (SELECT * FROM fresh EXCEPT SELECT * FROM original)) delta) THEN RAISE EXCEPTION 'Customer mismatch route %, days %',r,d; END IF;
 END LOOP; END LOOP;
 RAISE NOTICE 'Both report functions match previous queries for 12 filter combinations';
END $$;
BEGIN;
DO $$ DECLARE bid integer; prev timestamptz; got timestamptz; BEGIN
 SELECT id,updated_at INTO bid,prev FROM bookings LIMIT 1;
 UPDATE bookings SET status=CASE WHEN status='paid' THEN 'cancelled' ELSE 'paid' END WHERE id=bid RETURNING updated_at INTO got;
 IF got IS NOT DISTINCT FROM prev THEN RAISE EXCEPTION 'Trigger did not update timestamp'; END IF;
 UPDATE bookings SET status=CASE WHEN status='paid' THEN 'cancelled' ELSE 'paid' END,updated_at='2020-01-01 00:00:00+00' WHERE id=bid RETURNING updated_at INTO got;
 IF got <> '2020-01-01 00:00:00+00'::timestamptz THEN RAISE EXCEPTION 'Trigger overwrote application timestamp'; END IF;
 RAISE NOTICE 'Trigger updated missing timestamp and preserved explicit timestamp';
END $$;
ROLLBACK;
