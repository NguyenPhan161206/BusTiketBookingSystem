(() => {
  'use strict';

  const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
  const date = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
  const formatMoney = (value) => money.format(value || 0);
  const formatDate = (value) => (value ? date.format(new Date(value)) : '—');
  const tripStatuses = {
    draft: 'Bản nháp',
    active: 'Đang mở bán',
    departed: 'Đã xuất bến',
    completed: 'Hoàn thành',
    cancelled: 'Đã hủy',
  };

  function link(label, href) {
    const element = document.createElement('a');
    element.textContent = label;
    element.href = href;
    return element;
  }

  function actions(href, action) {
    const box = document.createElement('div');
    box.className = 'd-inline-flex flex-wrap gap-2';
    const edit = link('Chi tiết', href);
    edit.className = 'btn btn-sm btn-outline-secondary';
    box.append(edit);
    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-sm btn-outline-danger';
      button.textContent = action.label;
      button.addEventListener('click', async () => {
        if (!window.confirm(action.prompt || 'Bạn có muốn thực hiện thao tác này?')) return;
        button.disabled = true;
        const result = await window.api(action.url, {
          method: action.method || 'DELETE',
          body: action.body,
        });
        if (result.success) window.location.reload();
        else {
          window.alert(result.message || 'Thao tác chưa hoàn tất.');
          button.disabled = false;
        }
      });
      box.append(button);
    }
    return box;
  }

  function fill(tbody, items, columns, emptyLabel = 'Không tìm thấy dữ liệu phù hợp.') {
    const rows = document.createDocumentFragment();
    for (const item of items) {
      const row = document.createElement('tr');
      for (const value of columns(item)) {
        const cell = row.insertCell();
        if (value instanceof Node) cell.append(value);
        else cell.textContent = value ?? '—';
      }
      rows.append(row);
    }
    tbody.replaceChildren(rows);
    if (!items.length) {
      const cell = tbody.insertRow().insertCell();
      cell.colSpan = tbody.closest('table').querySelectorAll('thead th').length;
      cell.textContent = emptyLabel;
    }
  }

  const views = {
    users: {
      url: '/api/users',
      columns: (row) => [
        '#' + row.id,
        row.full_name,
        row.email,
        row.phone,
        row.role,
        row.is_active ? 'Hoạt động' : 'Bị khóa',
        formatDate(row.created_at),
        actions('/admin/users/' + row.id, {
          label: row.is_active ? 'Khóa' : 'Mở khóa',
          url: '/api/users/' + row.id,
          method: row.is_active ? 'DELETE' : 'PUT',
          body: row.is_active ? undefined : { isActive: true },
        }),
      ],
    },
    routes: {
      url: '/api/routes',
      defaults: { status: 'all' },
      columns: (row) => [
        '#' + row.id,
        row.name,
        row.origin_name,
        row.destination_name,
        row.distance_km + ' km',
        row.duration_minutes + ' phút',
        formatMoney(row.base_price),
        row.status === 'active' ? 'Hoạt động' : 'Ngừng hoạt động',
        actions('/admin/routes/' + row.id + '/edit', {
          label: 'Xóa',
          url: '/api/routes/' + row.id,
        }),
      ],
    },
    trips: {
      url: '/api/trips/search',
      defaults: { scope: 'admin' },
      columns: (row) => [
        '#' + row.id,
        row.route_name,
        formatDate(row.departure_time) + ' → ' + formatDate(row.arrival_time),
        row.plate_number,
        row.stops_count,
        formatMoney(row.price),
        tripStatuses[row.status],
        actions(
          '/admin/trips/' + row.id,
          ['draft', 'cancelled'].includes(row.status)
            ? { label: 'Xóa', url: '/api/trips/' + row.id }
            : null,
        ),
      ],
    },
    bookings: {
      url: '/api/bookings',
      columns: (row) => [
        link(row.code, '/admin/bookings/' + encodeURIComponent(row.code)),
        row.trip_name + ' · ' + formatDate(row.departure_time),
        row.contact_name,
        row.label,
        formatMoney(row.total_amount),
      ],
    },
    history: {
      url: '/api/bookings',
      columns: (row) => [
        '#' + row.code,
        row.trip_name,
        formatDate(row.departure_time),
        formatMoney(row.total_amount),
        row.label,
        link('Chi tiết', '/bookings/' + encodeURIComponent(row.code)),
      ],
    },
  };

  function setError(container, message) {
    let error = container.parentElement.querySelector('[data-rest-list-error]');
    if (!error) {
      error = document.createElement('p');
      error.className = 'alert alert-warning';
      error.dataset.restListError = '';
      error.setAttribute('role', 'alert');
      container.before(error);
    }
    error.hidden = !message;
    error.textContent = message || '';
  }

  function showPages(container, pagination, params) {
    if (!container) return;
    container.replaceChildren();
    if (pagination.totalPages <= 1) return;
    for (const [label, value] of [
      ['Trang trước', pagination.prevPage],
      ['Trang sau', pagination.nextPage],
    ]) {
      if (!value) continue;
      const target = new URLSearchParams(params);
      target.set('page', value);
      const anchor = link(label, window.location.pathname + '?' + target);
      anchor.className = 'btn btn-outline-secondary btn-sm me-2';
      container.append(anchor);
    }
    const stat = document.createElement('span');
    stat.textContent = 'Trang ' + pagination.page + ' / ' + pagination.totalPages;
    container.append(stat);
  }

  async function initializeList(tbody) {
    const view = views[tbody.dataset.restList];
    const params = new URLSearchParams(window.location.search);
    const apiParams = new URLSearchParams(params);
    for (const [key, value] of Object.entries(view.defaults || {})) apiParams.set(key, value);
    tbody.setAttribute('aria-busy', 'true');
    const response = await window.api(view.url + '?' + apiParams);
    tbody.removeAttribute('aria-busy');
    if (!response.success) {
      setError(tbody.closest('.table-responsive'), response.message);
      return;
    }
    fill(tbody, response.data.items || response.data.trips, view.columns);
    const pages = document.querySelector('[data-rest-pagination="' + tbody.dataset.restList + '"]');
    showPages(pages, response.data.pagination, params);
  }

  function mergeGroups(revenue, occupancy, group) {
    const rows = new Map(revenue[group].map((row) => [row.name, row]));
    for (const row of occupancy[group]) rows.set(row.name, { ...rows.get(row.name), ...row });
    return [...rows.values()];
  }

  const reportForm = document.querySelector('[data-rest-report]');
  if (reportForm) {
    let latest = 0;
    async function refreshReport() {
      const request = ++latest;
      const params = new URLSearchParams(new FormData(reportForm));
      const results = await Promise.all(
        ['revenue', 'occupancy', 'customers'].map((name) =>
          window.api('/api/reports/' + name + '?' + params),
        ),
      );
      if (request !== latest) return;
      const failure = results.find((result) => !result.success);
      setError(reportForm, failure?.message);
      if (failure) return;
      const [revenue, occupancy, customers] = results.map((result) => result.data);
      const values = {
        net: formatMoney(revenue.total.net),
        payment:
          'Thu ' +
          formatMoney(revenue.total.collected) +
          ' · Hoàn ' +
          formatMoney(revenue.total.refunded),
        sold: revenue.total.sold,
        occupancy: occupancy.total.occupancy,
        capacity:
          occupancy.total.occupied + ' / ' + occupancy.total.capacity + ' ghế theo ngày khởi hành',
        unknown: occupancy.total.unknown
          ? occupancy.total.unknown + ' chuyến thiếu dữ liệu sức chứa.'
          : '',
      };
      for (const [key, value] of Object.entries(values)) {
        document.querySelector('[data-report-total="' + key + '"]').textContent = value;
      }
      for (const group of ['byRoute', 'byDate']) {
        fill(
          document.querySelector('[data-report-group="' + group + '"]'),
          mergeGroups(revenue, occupancy, group),
          (row) => [
            row.name,
            formatMoney(row.collected),
            formatMoney(row.refunded),
            formatMoney(row.net),
            row.sold || 0,
            row.occupancy ?? '—',
          ],
        );
      }
      fill(document.querySelector('[data-report-group="customers"]'), customers.items, (row) => [
        row.full_name,
        row.orders,
        row.seats,
        formatMoney(row.net),
      ]);
      window.history.replaceState(null, '', window.location.pathname + '?' + params);
    }
    reportForm.addEventListener('submit', (event) => {
      event.preventDefault();
      refreshReport();
    });
    refreshReport();
  }

  document.querySelectorAll('[data-rest-list]').forEach(initializeList);
})();
