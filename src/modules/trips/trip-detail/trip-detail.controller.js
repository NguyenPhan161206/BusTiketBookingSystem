const createError = require('http-errors');
const Trip = require('../trips/trips.model');
const TripStop = require('../trips/trip-stops.model');
const { getOccupiedSeats } = require('../../bookings/booking-availability');
const { ok } = require('../../../utils/apiResponse');
const { buildSeatDeckViewModel, enrichTripForView } = require('../utils/trip-formatters');

/**
 * Nạp chi tiết chuyến xe, kiểm tra quyền xem nếu chuyến đang ở trạng thái draft.
 */
async function loadPublicTripBundle(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) {
    throw createError(404, 'Không tìm thấy chuyến xe yêu cầu.');
  }

  const tripRaw = await Trip.findById(id);
  const currentUser = req.session && req.session.user;
  const isOperator = currentUser && ['admin', 'staff'].includes(currentUser.role);

  if (!tripRaw || (tripRaw.status === 'draft' && !isOperator)) {
    throw createError(404, 'Không tìm thấy chuyến xe yêu cầu.');
  }

  const stops = await TripStop.getByTripId(tripRaw.id);
  const pickupStops = stops.filter((s) => s.stop_type === 'pickup' || s.stop_type === 'both');
  const dropoffStops = stops.filter((s) => s.stop_type === 'dropoff' || s.stop_type === 'both');
  const occupied = await getOccupiedSeats(tripRaw.id);
  const seatDecks = buildSeatDeckViewModel(
    tripRaw.layout_data,
    occupied.map((seat) => seat.seat_code),
  );
  const trip = enrichTripForView(tripRaw);

  return { trip, stops, pickupStops, dropoffStops, seatDecks };
}

module.exports = {
  /**
   * Render trang chi tiết chuyến xe cho khách hàng.
   */
  async detail(req, res) {
    const bundle = await loadPublicTripBundle(req);
    res.render('trips/trip-detail/detail', {
      title: `${bundle.trip.route_name} - Chi tiết chuyến`,
      trip: bundle.trip,
      pickupStops: bundle.pickupStops,
      dropoffStops: bundle.dropoffStops,
      seatDecks: bundle.seatDecks,
    });
  },

  /**
   * API JSON trả chi tiết chuyến xe + điểm đón/trả + sơ đồ ghế.
   */
  async apiDetail(req, res) {
    const bundle = await loadPublicTripBundle(req);
    return ok(res, {
      trip: bundle.trip,
      stops: bundle.stops,
      seatDecks: bundle.seatDecks,
    });
  },
};
