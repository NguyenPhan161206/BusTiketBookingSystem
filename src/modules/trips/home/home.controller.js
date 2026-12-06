const Station = require('../../catalog/stations/stations.model');
const News = require('../../catalog/news/news.model');
const Trip = require('../trips/trips.model');
const { ok } = require('../../../utils/apiResponse');
const {
  enrichTripForView,
  formatDuration,
  getTodayDateStr,
  removeVietnameseTones,
} = require('../utils/trip-formatters');

module.exports = {
  /**
   * Trang chủ hệ thống đặt vé xe khách.
   */
  async index(_req, res) {
    const [popularRoutesRaw, upcomingTripsRaw, latestNews] = await Promise.all([
      Trip.getPopularRoutes(6),
      Trip.getUpcomingPublic(6),
      News.getLatest(3),
    ]);

    const popularRoutes = popularRoutesRaw.map((route) => ({
      ...route,
      durationText: formatDuration(route.duration_minutes),
    }));

    const upcomingTrips = upcomingTripsRaw.map(enrichTripForView);
    const todayDate = getTodayDateStr(0);

    res.render('trips/home/home', {
      title: 'Trang chủ - Đặt vé xe khách liên tỉnh',
      todayDate,
      popularRoutes,
      upcomingTrips,
      latestNews,
    });
  },

  /**
   * API gợi ý địa điểm (Tỉnh/Thành phố & Bến xe) cho Algolia Autocomplete.
   */
  async apiLocations(req, res) {
    const qRaw = String(req.query.q || '').trim();
    const qNorm = removeVietnameseTones(qRaw);
    const stations = await Station.getAllActive();

    const provinceSeen = new Set();
    const locations = [];

    stations.forEach((station) => {
      if (station.province && !provinceSeen.has(station.province)) {
        provinceSeen.add(station.province);
        locations.push({
          type: 'province',
          typeLabel: 'Tỉnh / Thành phố',
          name: station.province,
          value: station.province,
          subtitle: 'Tất cả bến xe trong khu vực',
          searchText: removeVietnameseTones(
            `${station.province} ${station.province.includes('Hồ Chí Minh') ? 'sai gon hcm' : ''}`,
          ),
        });
      }
    });

    stations.forEach((station) => {
      locations.push({
        type: 'station',
        typeLabel: 'Bến xe',
        id: station.id,
        code: station.code,
        name: station.name,
        province: station.province,
        value: station.name,
        subtitle: `${station.province} · ${station.address}`,
        searchText: removeVietnameseTones(
          `${station.name} ${station.code} ${station.province} ${station.address} ${
            station.province && station.province.includes('Hồ Chí Minh') ? 'sai gon hcm' : ''
          }`,
        ),
      });
    });

    const filtered = qNorm
      ? locations.filter((item) => item.searchText.includes(qNorm))
      : locations;

    return ok(
      res,
      filtered.slice(0, 12).map(({ searchText: _ignored, ...item }) => item),
    );
  },
};
