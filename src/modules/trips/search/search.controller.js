const Trip = require('../trips/trips.model');
const { ok } = require('../../../utils/apiResponse');
const { parsePageParams } = require('../../../utils/paginate');
const {
  buildNextDaysStrip,
  enrichTripForView,
  getTodayDateStr,
} = require('../utils/trip-formatters');

/**
 * Chuẩn hóa các tham số tìm kiếm từ req.query.
 */
function parseSearchFilters(rawQuery = {}) {
  return {
    from: String(rawQuery.from || '').trim(),
    to: String(rawQuery.to || '').trim(),
    date: String(rawQuery.date || '').trim(),
    timeSlot: String(rawQuery.timeSlot || '').trim(),
    busType: String(rawQuery.busType || '').trim(),
    minPrice: String(rawQuery.minPrice || '').trim(),
    maxPrice: String(rawQuery.maxPrice || '').trim(),
    minSeats: String(rawQuery.minSeats || '').trim(),
    sort: String(rawQuery.sort || 'time_asc').trim(),
  };
}

module.exports = {
  /**
   * Render trang tìm kiếm chuyến xe (SSR).
   */
  async index(req, res) {
    const filters = parseSearchFilters(req.query);
    const { page, perPage } = parsePageParams(req.query, 8);

    const { data, pagination } = await Trip.searchPublic({
      ...filters,
      page,
      perPage,
    });

    const trips = data.map(enrichTripForView);
    const todayDate = getTodayDateStr(0);
    const dayTabs = buildNextDaysStrip(filters.date, 7);

    res.render('trips/search/search', {
      title: 'Tìm kiếm chuyến xe',
      trips,
      pagination,
      query: filters,
      todayDate,
      dayTabs,
      totalFound: pagination.total,
    });
  },

  /**
   * API JSON tìm kiếm, lọc và sắp xếp chuyến xe cho AJAX.
   */
  async apiSearch(req, res) {
    const filters = parseSearchFilters(req.query);
    const { page, perPage } = parsePageParams(req.query, 8);

    const { data, pagination } = await Trip.searchPublic({
      ...filters,
      page,
      perPage,
    });

    const trips = data.map(enrichTripForView);

    const payload = { trips, pagination, query: filters };
    if (req.query.view === 'cards') {
      const currentQuery = { ...req.query };
      delete currentQuery.view;
      payload.html = await new Promise((resolve, reject) => {
        res.render('trips/search/fragment', {
          layout: false,
          currentPath: '/trips',
          currentQuery,
          trips,
          pagination,
          query: filters,
          dayTabs: buildNextDaysStrip(filters.date, 7),
        }, (error, html) => error ? reject(error) : resolve(html));
      });
    }
    return ok(res, payload);
  },
};
