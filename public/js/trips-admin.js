/**
 * JavaScript cho các trang Quản trị chuyến xe (/admin/trips/*):
 * - Tự điền giá sàn & tính giờ đến dự kiến theo thời lượng tuyến
 * - Chọn/bỏ chọn tất cả thứ trong tuần khi lập lịch hàng loạt
 * - Xác nhận các thao tác nhạy cảm thông qua data-confirm (tuân thủ CSP)
 */
(function () {
  'use strict';

  var routeSelect = document.getElementById('tripRouteSelect');
  var departureInput = document.getElementById('tripDepartureInput');
  var arrivalInput = document.getElementById('tripArrivalInput');
  var priceInput = document.getElementById('tripPriceInput');

  function formatVnLocalDateTime(date) {
    var vnDate = new Date(date.getTime() + 7 * 60 * 60 * 1000);
    return vnDate.toISOString().slice(0, 16);
  }

  function autoFillFromRoute(forcePrice) {
    if (!routeSelect) return;
    var selected = routeSelect.options[routeSelect.selectedIndex];
    if (!selected || !selected.value) return;

    var basePrice = selected.getAttribute('data-price');
    var durationMinutes = Number(selected.getAttribute('data-duration')) || 0;

    if (priceInput && basePrice && (forcePrice || !priceInput.value)) {
      priceInput.value = basePrice;
    }

    if (departureInput && arrivalInput && departureInput.value && durationMinutes > 0) {
      var depDate = new Date(departureInput.value + ':00+07:00');
      if (!Number.isNaN(depDate.getTime())) {
        var arrDate = new Date(depDate.getTime() + durationMinutes * 60 * 1000);
        arrivalInput.value = formatVnLocalDateTime(arrDate);
      }
    }
  }

  if (routeSelect) {
    routeSelect.addEventListener('change', function () {
      autoFillFromRoute(true);
    });
  }

  if (departureInput) {
    departureInput.addEventListener('change', function () {
      autoFillFromRoute(false);
    });
  }

  var toggleWeekdaysBtn = document.getElementById('toggleAllWeekdaysBtn');
  if (toggleWeekdaysBtn) {
    toggleWeekdaysBtn.addEventListener('click', function () {
      var checkboxes = document.querySelectorAll('.js-weekday-check');
      var allChecked = Array.from(checkboxes).every(function (cb) {
        return cb.checked;
      });
      checkboxes.forEach(function (cb) {
        cb.checked = !allChecked;
      });
    });
  }

  document.querySelectorAll('.js-confirm-form').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      var message =
        form.getAttribute('data-confirm') || 'Bạn chắc chắn muốn thực hiện thao tác này?';
      if (!window.confirm(message)) {
        e.preventDefault();
      }
    });
  });
})();
