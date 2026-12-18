/**
 * JavaScript cho Trang tìm kiếm chuyến xe (Module Trips):
 * - Algolia Autocomplete từ /api/locations
 * - Lọc, sắp xếp, chuyển tab ngày và phân trang bằng AJAX (/trips)
 */
(function () {
  'use strict';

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

  var locationPanelClassNames = { panel: 'z-3' };
  var fromInstance = window.initTripLocationAutocomplete('#searchFromAutocomplete', fromHidden, {
    placeholder: 'Điểm đi...',
    classNames: locationPanelClassNames,
  });
  var toInstance = window.initTripLocationAutocomplete('#searchToAutocomplete', toHidden, {
    placeholder: 'Điểm đến...',
    classNames: locationPanelClassNames,
  });

  function collectParams() {
    var params = new URLSearchParams();
    var perPage = new URLSearchParams(window.location.search).get('perPage');
    if (perPage) params.set('perPage', perPage);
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
    return params;
  }

  var currentRequest;
  async function fetchTripsAjax(url = '/trips?' + collectParams()) {
    currentRequest?.abort();
    var controller = new AbortController();
    currentRequest = controller;
    loadingBar?.classList.remove('d-none');
    loadingBar?.classList.remove('alert-danger');
    if (loadingBar) loadingBar.textContent = 'Đang cập nhật danh sách chuyến xe...';
    try {
      var params = new URL(url, window.location.origin).searchParams;
      params.set('view', 'cards');
      var response = await fetch('/api/trips/search?' + params, { signal: controller.signal });
      var result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể tải kết quả tìm chuyến.');
      var documentResult = new DOMParser().parseFromString(result.data.html, 'text/html');
      if (controller.signal.aborted) return;
      for (var target of [
        resultsContainer,
        paginationContainer,
        totalBadge,
        document.getElementById('searchDayTabs'),
      ]) {
        var updated = target && documentResult.getElementById(target.id);
        if (updated) target.replaceChildren(...updated.childNodes);
      }
      if (window.location.pathname + window.location.search !== url)
        window.history.pushState({}, '', url);
    } catch (error) {
      if (error.name !== 'AbortError' && loadingBar) {
        loadingBar.textContent = error.message || 'Không thể tải kết quả tìm chuyến.';
        loadingBar.classList.add('alert-danger');
      }
    } finally {
      if (currentRequest === controller && !loadingBar?.classList.contains('alert-danger')) {
        loadingBar?.classList.add('d-none');
      }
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
      fetchTripsAjax();
    });
  }

  if (filterForm) {
    filterForm.addEventListener('submit', function (e) {
      e.preventDefault();
      window.bootstrap.Offcanvas.getInstance(document.getElementById('tripSearchFilters'))?.hide();
      fetchTripsAjax();
    });
  }

  document.querySelectorAll('.js-ajax-filter').forEach(function (el) {
    el.addEventListener('change', function () {
      fetchTripsAjax();
    });
  });

  if (dateInput) {
    dateInput.addEventListener('change', function () {
      fetchTripsAjax();
    });
  }

  document.getElementById('searchDayTabs')?.addEventListener('click', function (event) {
    var btn = event.target.closest('.js-day-tab');
    if (!btn) return;
    if (dateInput) dateInput.value = btn.getAttribute('data-date') || '';
    fetchTripsAjax();
  });

  if (resetBtn && filterForm) {
    resetBtn.addEventListener('click', function () {
      for (var input of filterForm.querySelectorAll('input[name], select[name]')) input.value = '';
      if (sortSelect) sortSelect.value = 'time_asc';
      fetchTripsAjax();
    });
  }

  paginationContainer?.addEventListener('click', function (event) {
    var link = event.target.closest('a.page-link');
    if (
      !link ||
      link.closest('.disabled') ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    fetchTripsAjax(link.pathname + link.search);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  fetchTripsAjax(window.location.pathname + window.location.search);
  window.addEventListener('popstate', function () {
    window.location.reload();
  });
})();
