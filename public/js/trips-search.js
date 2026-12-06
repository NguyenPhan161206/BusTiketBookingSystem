/**
 * JavaScript cho Trang tìm kiếm chuyến xe (Module Trips):
 * - Algolia Autocomplete từ /api/locations
 * - Lọc, sắp xếp, chuyển tab ngày và phân trang bằng AJAX (/api/trips/search)
 */
(function () {
  'use strict';

  var autocompleteLib = window['@algolia/autocomplete-js'];
  var fromHidden = document.getElementById('searchFromValue');
  var toHidden = document.getElementById('searchToValue');
  var dateInput = document.getElementById('searchDateInput');
  var sortSelect = document.getElementById('searchSortSelect');
  var filterForm = document.getElementById('searchFilterForm');
  var topForm = document.getElementById('searchTopForm');
  var resetBtn = document.getElementById('resetFiltersBtn');
  var swapBtn = document.getElementById('searchSwapLocationsBtn');
  var resultsContainer = document.getElementById('tripsResultsContainer');
  var paginationContainer = document.getElementById('tripsPaginationContainer');
  var totalBadge = document.getElementById('searchTotalBadge');
  var loadingBar = document.getElementById('searchLoadingBar');

  function escapeHtml(text) {
    return String(text === null || text === undefined ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatCurrency(value) {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(
      Number(value) || 0,
    );
  }

  function formatDatePart(value, mode) {
    if (!value) return '';
    var d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    if (mode === 'time') {
      return new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(d);
    }
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(d);
  }

  function initAutocomplete(containerSelector, hiddenInput, placeholder) {
    if (!autocompleteLib || typeof autocompleteLib.autocomplete !== 'function') return null;
    if (!document.querySelector(containerSelector) || !hiddenInput) return null;

    return autocompleteLib.autocomplete({
      container: containerSelector,
      placeholder: placeholder,
      openOnFocus: true,
      initialState: { query: hiddenInput.value || '' },
      onStateChange: function (props) {
        hiddenInput.value = props.state.query || '';
      },
      getSources: function () {
        return [
          {
            sourceId: 'locations',
            getItems: async function (params) {
              var res = await window.api(
                '/api/locations?q=' + encodeURIComponent(params.query || ''),
              );
              return res.success && Array.isArray(res.data) ? res.data : [];
            },
            getItemInputValue: function (params) {
              return params.item.value;
            },
            onSelect: function (params) {
              hiddenInput.value = params.item.value;
            },
            templates: {
              item: function (params) {
                var item = params.item;
                return params.html`<div class="py-1">
                  <div class="d-flex justify-content-between align-items-center gap-2">
                    <span class="fw-semibold">${item.name}</span>
                    <span class="badge text-bg-light border text-secondary">${item.typeLabel}</span>
                  </div>
                  <div class="small text-muted">${item.subtitle || ''}</div>
                </div>`;
              },
            },
          },
        ];
      },
    });
  }

  var fromInstance = initAutocomplete('#searchFromAutocomplete', fromHidden, 'Điểm đi...');
  var toInstance = initAutocomplete('#searchToAutocomplete', toHidden, 'Điểm đến...');

  function collectParams(page) {
    var params = new URLSearchParams();
    if (fromHidden && fromHidden.value.trim()) params.set('from', fromHidden.value.trim());
    if (toHidden && toHidden.value.trim()) params.set('to', toHidden.value.trim());
    if (dateInput && dateInput.value.trim()) params.set('date', dateInput.value.trim());

    if (filterForm) {
      var timeSlot = filterForm.querySelector('[name="timeSlot"]');
      var busType = filterForm.querySelector('[name="busType"]');
      var minPrice = filterForm.querySelector('[name="minPrice"]');
      var maxPrice = filterForm.querySelector('[name="maxPrice"]');
      var minSeats = filterForm.querySelector('[name="minSeats"]');

      if (timeSlot && timeSlot.value) params.set('timeSlot', timeSlot.value);
      if (busType && busType.value) params.set('busType', busType.value);
      if (minPrice && minPrice.value.trim()) params.set('minPrice', minPrice.value.trim());
      if (maxPrice && maxPrice.value.trim()) params.set('maxPrice', maxPrice.value.trim());
      if (minSeats && minSeats.value.trim()) params.set('minSeats', minSeats.value.trim());
    }

    if (sortSelect && sortSelect.value) params.set('sort', sortSelect.value);
    if (page && page > 1) params.set('page', String(page));
    return params;
  }

  function renderTripsHtml(trips) {
    if (!trips || !trips.length) {
      return (
        '<div class="card border-0 shadow-sm rounded-4">' +
        '<div class="card-body text-center py-5">' +
        '<div class="fs-1 mb-2">🚌</div>' +
        '<h3 class="h5 fw-bold">Không tìm thấy chuyến xe phù hợp</h3>' +
        '<p class="text-muted mb-3">Hãy thử chọn ngày khác, mở rộng khoảng giá hoặc bỏ bớt điều kiện lọc.</p>' +
        '<a href="/trips" class="btn btn-outline-primary">Xem tất cả chuyến sắp chạy</a>' +
        '</div></div>'
      );
    }

    return trips
      .map(function (trip) {
        var amenitiesHtml = (trip.amenitiesList || [])
          .map(function (a) {
            return (
              '<span class="badge rounded-pill text-bg-light border text-dark fw-normal">' +
              escapeHtml(a.icon) +
              ' ' +
              escapeHtml(a.label) +
              '</span>'
            );
          })
          .join('');

        return (
          '<article class="card border-0 shadow-sm rounded-4 trips-result-card">' +
          '<div class="card-body p-4">' +
          '<div class="row align-items-center g-3">' +
          '<div class="col-md-8">' +
          '<div class="d-flex flex-wrap align-items-center gap-2 mb-2">' +
          '<span class="badge text-bg-primary">' +
          escapeHtml(trip.busTypeLabel) +
          '</span>' +
          '<span class="small text-muted fw-semibold">' +
          escapeHtml(trip.bus_name || '') +
          ' (' +
          escapeHtml(trip.plate_number || '') +
          ')</span>' +
          '<span class="small text-muted">&bull; ' +
          escapeHtml(formatDatePart(trip.departure_time, 'date')) +
          '</span>' +
          '</div>' +
          '<div class="d-flex align-items-center gap-3 mb-3">' +
          '<div>' +
          '<div class="fs-4 fw-bold">' +
          escapeHtml(formatDatePart(trip.departure_time, 'time')) +
          '</div>' +
          '<div class="small fw-semibold">' +
          escapeHtml(trip.origin_station_name) +
          '</div>' +
          '<div class="small text-muted">' +
          escapeHtml(trip.origin_province) +
          '</div>' +
          '</div>' +
          '<div class="flex-grow-1 text-center px-2">' +
          '<div class="small text-muted mb-1">' +
          escapeHtml(trip.durationText) +
          '</div>' +
          '<div class="trips-timeline-bar"></div>' +
          '<div class="small text-muted mt-1">' +
          escapeHtml(trip.distance_km) +
          ' km</div>' +
          '</div>' +
          '<div class="text-end">' +
          '<div class="fs-4 fw-bold">' +
          escapeHtml(formatDatePart(trip.arrival_time, 'time')) +
          '</div>' +
          '<div class="small fw-semibold">' +
          escapeHtml(trip.destination_station_name) +
          '</div>' +
          '<div class="small text-muted">' +
          escapeHtml(trip.destination_province) +
          '</div>' +
          '</div>' +
          '</div>' +
          '<div class="d-flex flex-wrap gap-2">' +
          amenitiesHtml +
          '</div>' +
          '</div>' +
          '<div class="col-md-4 border-md-start text-md-end d-flex flex-column justify-content-between gap-2">' +
          '<div>' +
          '<div class="small text-muted">Giá vé</div>' +
          '<div class="fs-3 fw-bold text-primary">' +
          escapeHtml(formatCurrency(trip.price)) +
          '</div>' +
          '<div class="small text-success fw-semibold">Còn ' +
          escapeHtml(trip.availableSeats) +
          '/' +
          escapeHtml(trip.totalSeats) +
          ' chỗ trống</div>' +
          '</div>' +
          '<div class="d-flex d-md-grid gap-2 mt-2">' +
          (trip.isBookable
            ? '<a href="/booking/' +
              encodeURIComponent(trip.id) +
              '" class="btn btn-primary fw-semibold flex-grow-1">Chọn ghế &amp; Đặt vé</a>'
            : '') +
          '<a href="/trips/' +
          encodeURIComponent(trip.id) +
          '" class="btn btn-outline-secondary btn-sm">Xem chi tiết chuyến</a>' +
          '</div></div></div></div></article>'
        );
      })
      .join('');
  }

  function renderPaginationHtml(pagination) {
    if (!pagination || pagination.totalPages <= 1) return '';

    var items = [];
    items.push(
      '<li class="page-item ' +
        (pagination.hasPrev ? '' : 'disabled') +
        '"><button type="button" class="page-link js-ajax-page" data-page="' +
        (pagination.prevPage || 1) +
        '">&laquo;</button></li>',
    );

    for (var p = 1; p <= pagination.totalPages; p += 1) {
      items.push(
        '<li class="page-item ' +
          (p === pagination.page ? 'active' : '') +
          '"><button type="button" class="page-link js-ajax-page" data-page="' +
          p +
          '">' +
          p +
          '</button></li>',
      );
    }

    items.push(
      '<li class="page-item ' +
        (pagination.hasNext ? '' : 'disabled') +
        '"><button type="button" class="page-link js-ajax-page" data-page="' +
        (pagination.nextPage || pagination.totalPages) +
        '">&raquo;</button></li>',
    );

    return (
      '<nav aria-label="Phân trang"><ul class="pagination justify-content-center mb-0">' +
      items.join('') +
      '</ul></nav>'
    );
  }

  function syncDayTabsActiveState() {
    var currentDate = dateInput ? dateInput.value.trim() : '';
    document.querySelectorAll('.js-day-tab').forEach(function (btn) {
      var btnDate = btn.getAttribute('data-date') || '';
      if (btnDate === currentDate) {
        btn.classList.remove('btn-outline-secondary');
        btn.classList.add('btn-primary');
      } else {
        btn.classList.remove('btn-primary');
        btn.classList.add('btn-outline-secondary');
      }
    });
  }

  async function fetchTripsAjax(page) {
    var params = collectParams(page || 1);
    var queryStr = params.toString();

    if (loadingBar) loadingBar.classList.remove('d-none');
    var res = await window.api('/api/trips/search' + (queryStr ? '?' + queryStr : ''));
    if (loadingBar) loadingBar.classList.add('d-none');

    if (!res.success || !res.data) return;

    if (resultsContainer) {
      resultsContainer.innerHTML = renderTripsHtml(res.data.trips);
    }
    if (paginationContainer) {
      paginationContainer.innerHTML = renderPaginationHtml(res.data.pagination);
    }
    if (totalBadge && res.data.pagination) {
      totalBadge.textContent = res.data.pagination.total + ' chuyến';
    }

    syncDayTabsActiveState();

    var newUrl = '/trips' + (queryStr ? '?' + queryStr : '');
    if (window.history && typeof window.history.pushState === 'function') {
      window.history.pushState({}, '', newUrl);
    }
  }

  if (swapBtn && fromHidden && toHidden) {
    swapBtn.addEventListener('click', function () {
      var temp = fromHidden.value;
      fromHidden.value = toHidden.value;
      toHidden.value = temp;
      if (fromInstance && typeof fromInstance.setQuery === 'function') {
        fromInstance.setQuery(fromHidden.value);
      }
      if (toInstance && typeof toInstance.setQuery === 'function') {
        toInstance.setQuery(toHidden.value);
      }
    });
  }

  if (topForm) {
    topForm.addEventListener('submit', function (e) {
      e.preventDefault();
      fetchTripsAjax(1);
    });
  }

  if (filterForm) {
    filterForm.addEventListener('submit', function (e) {
      e.preventDefault();
      fetchTripsAjax(1);
    });
  }

  document.querySelectorAll('.js-ajax-filter').forEach(function (el) {
    el.addEventListener('change', function () {
      fetchTripsAjax(1);
    });
  });

  if (dateInput) {
    dateInput.addEventListener('change', function () {
      fetchTripsAjax(1);
    });
  }

  document.querySelectorAll('.js-day-tab').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (dateInput) {
        dateInput.value = btn.getAttribute('data-date') || '';
      }
      fetchTripsAjax(1);
    });
  });

  if (resetBtn && filterForm) {
    resetBtn.addEventListener('click', function () {
      filterForm.reset();
      if (sortSelect) sortSelect.value = 'time_asc';
      fetchTripsAjax(1);
    });
  }

  if (paginationContainer) {
    paginationContainer.addEventListener('click', function (e) {
      var target = e.target.closest('.js-ajax-page');
      if (!target) return;
      var pageNum = Number(target.getAttribute('data-page')) || 1;
      fetchTripsAjax(pageNum);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
})();
