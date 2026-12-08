/**
 * JavaScript cho Trang chủ (Module Trips):
 * - Khởi tạo Algolia Autocomplete cho ô Điểm đi và Điểm đến từ /api/locations
 * - Xử lý đảo chiều địa điểm
 */
(function () {
  'use strict';

  var swapBtn = document.getElementById('homeSwapLocationsBtn');
  var fromHidden = document.getElementById('homeFromValue');
  var toHidden = document.getElementById('homeToValue');
  var noResultsText = 'Không tìm thấy bến xe hoặc tỉnh/thành phù hợp';

  var fromInstance = window.initTripLocationAutocomplete('#homeFromAutocomplete', fromHidden, {
    placeholder: 'Nhập tỉnh/thành hoặc bến đi...',
    noResultsText: noResultsText,
  });
  var toInstance = window.initTripLocationAutocomplete('#homeToAutocomplete', toHidden, {
    placeholder: 'Nhập tỉnh/thành hoặc bến đến...',
    noResultsText: noResultsText,
  });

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
})();
